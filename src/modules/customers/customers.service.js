import { pool, withTransaction } from '../../config/db.js';
import { ApiError } from '../../utils/api-error.js';
import { buildPaginationMeta } from '../../utils/http.js';
import { hashPassword } from '../../utils/password.js';
import { toPublicCustomer } from '../../utils/serializers.js';
import { assertRoleNamesExist } from '../roles/roles.service.js';
import * as customerRepository from './customers.repositories.js';
import { customersErrors } from './customers.errors.js';
/**
 * Role changes are a privileged operation: an actor either administers the
 * system or holds the explicit `roles:assign` permission, and can never grant a
 * role that carries permissions the actor does not have (no privilege
 * escalation through a custom role).
 */
function assertCanAssignRoles(actor, roles) {
    if (roles.length === 0)
        return;
    if (actor.roles.includes('admin'))
        return;
    if (!actor.permissions.has('roles:assign'))
        throw customersErrors.cannotAssignRoles();
    for (const role of roles) {
        const excessive = role.permissions.some((permission) => !actor.permissions.has(permission));
        if (excessive)
            throw customersErrors.roleExceedsActorPermissions(role.name);
    }
}
export async function createCustomer(actor, input) {
    const roles = await assertRoleNamesExist(input.roles);
    assertCanAssignRoles(actor, roles);
    const passwordHash = await hashPassword(input.password);
    return withTransaction(async (client) => {
        const customerId = await customerRepository.insertCustomer(client, {
            name: input.name,
            email: input.email,
            passwordHash,
            status: input.status,
            employeeId: input.employee_id ?? null,
            // An administrator creating an account has verified it out of band.
            emailVerifiedAt: input.status === 'active' ? new Date() : null,
        });
        await customerRepository.replaceCustomerRoles(client, customerId, input.roles);
        const row = await customerRepository.findCustomerById(client, customerId);
        if (!row)
            throw new Error('Customer disappeared after creation');
        return toPublicCustomer(row);
    });
}
export async function listCustomers(query) {
    const { rows, total } = await customerRepository.listCustomers({
        q: query.q ?? null,
        status: query.status ?? null,
        role: query.role ?? null,
        sortBy: query.sort_by,
        sortOrder: query.sort_order,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
    });
    return {
        items: rows.map(toPublicCustomer),
        meta: buildPaginationMeta(query.page, query.limit, total),
    };
}
export async function getCustomer(id) {
    const row = await customerRepository.findCustomerById(pool, id);
    if (!row)
        throw customersErrors.notFound(id);
    return toPublicCustomer(row);
}
function isActiveAdmin(customer) {
    return customer.status === 'active' && customer.roles.includes('admin');
}

function losesActiveAdmin(existing, newRoles, newStatus) {
    if (!isActiveAdmin(existing))
        return false;
    const keepsAdminRole = newRoles === undefined || newRoles.includes('admin');
    const keepsActiveStatus = newStatus === undefined || newStatus === 'active';
    return !keepsAdminRole || !keepsActiveStatus;
}

async function assertAdminRemains(client, targetId, existing, input) {
    if (input.roles === undefined && input.status === undefined)
        return;
    await customerRepository.lockAdminGuard(client);
    if (!losesActiveAdmin(existing, input.roles, input.status))
        return;
    const otherAdmins = await customerRepository.countOtherActiveAdmins(client, targetId);
    if (otherAdmins === 0)
        throw customersErrors.lastAdmin();
}

export async function updateCustomer(actor, targetId, input) {
    if (actor.customerId === targetId && (input.roles !== undefined || input.status !== undefined)) {
        throw customersErrors.cannotChangeOwnPrivileges();
    }
    if (actor.customerId === targetId && input.email !== undefined) {
        throw ApiError.forbidden('You cannot change your own email through administrative update');
    }
    if (input.roles !== undefined) {
        const roles = await assertRoleNamesExist(input.roles);
        assertCanAssignRoles(actor, roles);
    }
    return withTransaction(async (client) => {
        const existing = await customerRepository.findCustomerById(client, targetId);
        if (!existing) throw customersErrors.notFound(targetId);
        if (existing.roles.includes('admin') && !actor.roles.includes('admin')) {
            throw customersErrors.cannotModifyAdmin();
        }
        const emailChanged = input.email !== undefined && input.email.toLowerCase() !== existing.email.toLowerCase();
        const nextStatus = emailChanged ? 'pending' : (input.status !== undefined ? input.status : existing.status);
        await assertAdminRemains(client, targetId, existing, { ...input, status: nextStatus });
        const assignments = [];
        if (input.name !== undefined) assignments.push({ column: 'name', value: input.name });
        if (emailChanged) {
            assignments.push({ column: 'email', value: input.email.toLowerCase() });
            assignments.push({ column: 'email_verified_at', value: null });
            assignments.push({ column: 'status', value: 'pending' });
            await client.query(`DELETE FROM sessions WHERE data->>'customerId' = $1`, [targetId]);
        } else if (input.status !== undefined) {
            assignments.push({ column: 'status', value: input.status });
            if (input.status !== 'active') {
                await client.query(`DELETE FROM sessions WHERE data->>'customerId' = $1`, [targetId]);
            }
        }
        if (input.employee_id !== undefined) {
            assignments.push({ column: 'employee_id', value: input.employee_id });
        }
        await customerRepository.updateCustomer(client, targetId, assignments);
        if (input.roles !== undefined) {
            await customerRepository.replaceCustomerRoles(client, targetId, input.roles);
        }
        const row = await customerRepository.findCustomerById(client, targetId);
        if (!row) throw customersErrors.notFound(targetId);
        return toPublicCustomer(row);
    });
}
export async function deleteCustomer(actor, targetId) {
    const actorId = typeof actor === 'string' ? actor : actor.customerId;
    const actorRoles = typeof actor === 'object' && Array.isArray(actor.roles) ? actor.roles : [];
    if (actorId === targetId)
        throw customersErrors.cannotDeleteSelf();
    await withTransaction(async (client) => {
        await customerRepository.lockAdminGuard(client);
        const existing = await customerRepository.findCustomerById(client, targetId);
        if (!existing)
            throw customersErrors.notFound(targetId);
        if (existing.roles.includes('admin') && !actorRoles.includes('admin')) {
            throw customersErrors.cannotModifyAdmin();
        }
        if (existing.roles.includes('admin')) {
            const otherAdmins = await customerRepository.countOtherAdmins(client, targetId);
            if (otherAdmins === 0)
                throw customersErrors.lastAdmin();
        }
        await client.query(`DELETE FROM sessions WHERE data->>'customerId' = $1`, [targetId]);
        await customerRepository.deleteCustomer(client, targetId);
    });
}
export async function getProfile(customerId) {
    const row = await customerRepository.findCustomerById(pool, customerId);
    if (!row)
        throw customersErrors.notFound(customerId);
    return toPublicCustomer(row);
}
export async function updateProfile(customerId, input, profileImage) {
    const assignments = [];
    if (input.name !== undefined)
        assignments.push({ column: 'name', value: input.name });
    if (profileImage !== null)
        assignments.push({ column: 'profile_image', value: profileImage });
    if (assignments.length === 0) {
        throw ApiError.badRequest('No profile changes were provided');
    }
    await customerRepository.updateCustomer(pool, customerId, assignments);
    return getProfile(customerId);
}
