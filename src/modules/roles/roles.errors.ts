import { ApiError } from '../../utils/api-error.js';

export const rolesErrors = {
  notFound: (id?: string): ApiError =>
    ApiError.notFound(id ? `Role ${id} was not found` : 'Role was not found'),

  nameTaken: (name: string): ApiError => ApiError.conflict(`Role "${name}" already exists`),

  systemRoleProtected: (name: string): ApiError =>
    ApiError.conflict(`Role "${name}" is a system role and cannot be deleted`),

  roleInUse: (name: string, customerCount: number): ApiError =>
    ApiError.conflict(
      `Role "${name}" is assigned to ${customerCount} customer(s); reassign them before deleting it`,
    ),

  unknownRole: (name: string): ApiError => ApiError.badRequest(`Role "${name}" does not exist`),

  unknownPermission: (key: string): ApiError =>
    ApiError.badRequest(`Permission "${key}" does not exist`),
};
