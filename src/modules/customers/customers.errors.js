import { ApiError } from '../../utils/api-error.js';
export const customersErrors = {
    notFound: (id) => ApiError.notFound(id ? `Customer ${id} was not found` : 'Customer was not found'),
    emailTaken: () => ApiError.conflict('An account with this email already exists'),
    employeeAlreadyLinked: () => ApiError.conflict('This employee is already linked to another customer account'),
    cannotDeleteSelf: () => ApiError.forbidden('You cannot delete your own account'),
    cannotChangeOwnPrivileges: () => ApiError.forbidden('You cannot change your own roles or account status'),
    cannotModifyAdmin: () => ApiError.forbidden('Only administrators can modify or delete administrator accounts'),
    cannotAssignRoles: () => ApiError.forbidden('Assigning roles requires the roles:assign permission'),
    roleExceedsActorPermissions: (roleName) => ApiError.forbidden(`You cannot grant the "${roleName}" role because it has permissions you do not have`),
    lastAdmin: () => ApiError.conflict('The operation would leave the system without an administrator'),
};
