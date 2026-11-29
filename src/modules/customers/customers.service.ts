import { pool, withTransaction } from '../../config/db.js';
import { ApiError } from '../../utils/api-error.js';
import { buildPaginationMeta, type PaginatedResult } from '../../utils/http.js';
import { hashPassword } from '../../utils/password.js';
import { toPublicCustomer } from '../../utils/serializers.js';
import { assertRoleNamesExist, type AssignableRole } from '../roles/roles.service.js';
import type { AuthContext } from '../auth/auth.types.js';
import type { PermissionKey } from '../roles/roles.constants.js';
import * as customerRepository from './customers.repositories.js';
import { customersErrors } from './customers.errors.js';
import type { PublicCustomer } from './customers.types.js';
import type { ListCustomersQuery } from './customers.validation.js';
import type { CreateCustomerInput, UpdateProfileInput, UpdateCustomerInput } from './customers.validation.js';

/**
 * Role changes are a privileged operation: an actor either administers the
 * system or holds the explicit `roles:assign` permission, and can never grant a
 * role that carries permissions the actor does not have (no privilege
 * escalation through a custom role).
 */
function assertCanAssignRoles(actor: AuthContext, roles: AssignableRole[]): void {
  if (roles.length === 0) return;

  if (actor.roles.includes('admin')) return;
  if (!actor.permissions.has('roles:assign')) throw customersErrors.cannotAssignRoles();

  for (const role of roles) {
    const excessive = role.permissions.some(
      (permission) => !actor.permissions.has(permission as PermissionKey),
    );
    if (excessive) throw customersErrors.roleExceedsActorPermissions(role.name);
  }
}

export async function createCustomer(
  actor: AuthContext,
  input: CreateCustomerInput,
): Promise<PublicCustomer> {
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
    if (!row) throw new Error('Customer disappeared after creation');
    return toPublicCustomer(row);
  });
}

export async function listCustomers(query: ListCustomersQuery): Promise<PaginatedResult<PublicCustomer>> {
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

export async function getCustomer(id: string): Promise<PublicCustomer> {
  const row = await customerRepository.findCustomerById(pool, id);
  if (!row) throw customersErrors.notFound(id);
  return toPublicCustomer(row);
}

export async function updateCustomer(
  actor: AuthContext,
  targetId: string,
  input: UpdateCustomerInput,
): Promise<PublicCustomer> {
  if (actor.customerId === targetId && (input.roles !== undefined || input.status !== undefined)) {
    throw customersErrors.cannotChangeOwnPrivileges();
  }
  if (input.roles !== undefined) {
    const roles = await assertRoleNamesExist(input.roles);
    assertCanAssignRoles(actor, roles);
  }

  return withTransaction(async (client) => {
    // Serialize every role change so two concurrent demotions cannot both see
    // another administrator and leave the system without one.
    if (input.roles !== undefined) {
      await customerRepository.lockAdminGuard(client);
    }

    const existing = await customerRepository.findCustomerById(client, targetId);
    if (!existing) throw customersErrors.notFound(targetId);

    if (input.roles !== undefined && existing.roles.includes('admin') && !input.roles.includes('admin')) {
      const otherAdmins = await customerRepository.countOtherAdmins(client, targetId);
      if (otherAdmins === 0) throw customersErrors.lastAdmin();
    }

    const assignments: Array<{ column: string; value: unknown }> = [];
    if (input.name !== undefined) assignments.push({ column: 'name', value: input.name });
    if (input.email !== undefined) assignments.push({ column: 'email', value: input.email });
    if (input.status !== undefined) {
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

export async function deleteCustomer(actorId: string, targetId: string): Promise<void> {
  if (actorId === targetId) throw customersErrors.cannotDeleteSelf();

  await withTransaction(async (client) => {
    await customerRepository.lockAdminGuard(client);

    const existing = await customerRepository.findCustomerById(client, targetId);
    if (!existing) throw customersErrors.notFound(targetId);

    if (existing.roles.includes('admin')) {
      const otherAdmins = await customerRepository.countOtherAdmins(client, targetId);
      if (otherAdmins === 0) throw customersErrors.lastAdmin();
    }

    await client.query(`DELETE FROM sessions WHERE data->>'customerId' = $1`, [targetId]);
    await customerRepository.deleteCustomer(client, targetId);
  });
}

export async function getProfile(customerId: string): Promise<PublicCustomer> {
  const row = await customerRepository.findCustomerById(pool, customerId);
  if (!row) throw customersErrors.notFound(customerId);
  return toPublicCustomer(row);
}

export async function updateProfile(
  customerId: string,
  input: UpdateProfileInput,
  profileImage: string | null,
): Promise<PublicCustomer> {
  const assignments: Array<{ column: string; value: unknown }> = [];
  if (input.name !== undefined) assignments.push({ column: 'name', value: input.name });
  if (profileImage !== null) assignments.push({ column: 'profile_image', value: profileImage });

  if (assignments.length === 0) {
    throw ApiError.badRequest('No profile changes were provided');
  }

  await customerRepository.updateCustomer(pool, customerId, assignments);
  return getProfile(customerId);
}
