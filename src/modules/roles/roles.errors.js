import { ApiError } from '../../utils/api-error.js';
export const rolesErrors = {
    notFound: (id) => ApiError.notFound(id ? `Role ${id} was not found` : 'Role was not found'),
    systemRoleProtected: (name) => ApiError.conflict(`Role "${name}" is a system role and cannot be deleted`),
    systemRoleImmutable: (name) => ApiError.conflict(`Role "${name}" is a system role; its name and permissions cannot be changed`),
    roleInUse: (name, customerCount) => ApiError.conflict(`Role "${name}" is assigned to ${customerCount} customer(s); reassign them before deleting it`),
    unknownRole: (name) => ApiError.badRequest(`Role "${name}" does not exist`),
    unknownPermission: (key) => ApiError.badRequest(`Permission "${key}" does not exist`),
    excessivePermissions: () => ApiError.forbidden('You cannot grant permissions you do not hold'),
};
