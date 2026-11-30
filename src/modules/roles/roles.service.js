import { pool, withTransaction } from '../../config/db.js';
import { buildPaginationMeta } from '../../utils/http.js';
import * as roleRepository from './roles.repositories.js';
import { rolesErrors } from './roles.errors.js';
export function toPublicRole(row) {
    return {
        id: row.id,
        name: row.name,
        description: row.description,
        isSystem: row.is_system,
        permissions: row.permissions,
        customerCount: row.customer_count,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
    };
}
async function assertPermissionsExist(keys) {
    if (keys.length === 0)
        return;
    const found = await roleRepository.findPermissionKeys(keys);
    const foundSet = new Set(found);
    const missing = keys.filter((key) => !foundSet.has(key));
    if (missing.length > 0) {
        throw rolesErrors.unknownPermission(missing[0] ?? 'unknown');
    }
}
function assertActorCanGrant(actor, permissions) {
    if (actor.roles.includes('admin'))
        return;
    if (permissions.some((permission) => !actor.permissions.has(permission))) {
        throw rolesErrors.excessivePermissions();
    }
}
export async function listRoles(query) {
    const { rows, total } = await roleRepository.listRoles(query);
    return {
        items: rows.map(toPublicRole),
        meta: buildPaginationMeta(query.page, query.limit, total),
    };
}
export async function getRole(id) {
    const role = await roleRepository.findRoleById(pool, id);
    if (!role)
        throw rolesErrors.notFound(id);
    return toPublicRole(role);
}
export async function createRole(actor, input) {
    assertActorCanGrant(actor, input.permissions);
    await assertPermissionsExist(input.permissions);
    return withTransaction(async (client) => {
        const roleId = await roleRepository.insertRole(client, input.name, input.description ?? null);
        await roleRepository.replaceRolePermissions(client, roleId, input.permissions);
        const role = await roleRepository.findRoleById(client, roleId);
        if (!role)
            throw new Error('Role disappeared after creation');
        return toPublicRole(role);
    });
}
export async function updateRole(id, input, actor) {
    if (input.permissions !== undefined) {
        assertActorCanGrant(actor, input.permissions);
    }
    if (input.permissions)
        await assertPermissionsExist(input.permissions);
    return withTransaction(async (client) => {
        const existing = await roleRepository.findRoleById(client, id);
        if (!existing)
            throw rolesErrors.notFound(id);
        // System roles are seeded and their grants are re-applied on every seed, so
        // renaming one or editing its permissions would either be silently reverted
        // or break name-based guards (e.g. the last-administrator check). Only the
        // description is mutable; custom roles exist for anything else.
        if (existing.is_system &&
            (input.name !== undefined || input.permissions !== undefined)) {
            throw rolesErrors.systemRoleImmutable(existing.name);
        }
        const assignments = [];
        if (input.name !== undefined)
            assignments.push({ column: 'name', value: input.name });
        if (input.description !== undefined) {
            assignments.push({ column: 'description', value: input.description });
        }
        await roleRepository.updateRole(client, id, assignments);
        if (input.permissions !== undefined) {
            await roleRepository.replaceRolePermissions(client, id, input.permissions);
        }
        const role = await roleRepository.findRoleById(client, id);
        if (!role)
            throw rolesErrors.notFound(id);
        return toPublicRole(role);
    });
}
export async function deleteRole(id) {
    await withTransaction(async (client) => {
        const role = await roleRepository.findRoleById(client, id);
        if (!role)
            throw rolesErrors.notFound(id);
        if (role.is_system)
            throw rolesErrors.systemRoleProtected(role.name);
        if (role.customer_count > 0)
            throw rolesErrors.roleInUse(role.name, role.customer_count);
        await roleRepository.deleteRole(client, id);
    });
}
export async function listPermissions() {
    const rows = await roleRepository.listPermissions();
    return rows.map((row) => ({ key: row.key, description: row.description }));
}
/**
 * Used by the customers module when validating role assignments. Returns the
 * resolved roles (with their permissions) so callers can also enforce that an
 * actor never grants more authority than they hold.
 */
export async function assertRoleNamesExist(names) {
    const roles = await roleRepository.findRolesByNames(names);
    const found = new Set(roles.map((role) => role.name));
    const missing = names.filter((name) => !found.has(name));
    if (missing.length > 0)
        throw rolesErrors.unknownRole(missing[0] ?? 'unknown');
    return roles.map((role) => ({ name: role.name, permissions: role.permissions }));
}
