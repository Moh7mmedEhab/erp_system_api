import { ApiError } from '../../utils/api-error.js';

export const customersErrors = {
  notFound: (id?: string): ApiError =>
    ApiError.notFound(id ? `Customer ${id} was not found` : 'Customer was not found'),

  emailTaken: (): ApiError => ApiError.conflict('An account with this email already exists'),

  employeeAlreadyLinked: (): ApiError =>
    ApiError.conflict('This employee is already linked to another customer account'),

  cannotDeleteSelf: (): ApiError => ApiError.forbidden('You cannot delete your own account'),

  cannotChangeOwnPrivileges: (): ApiError =>
    ApiError.forbidden('You cannot change your own roles or account status'),

  lastAdmin: (): ApiError =>
    ApiError.conflict('The operation would leave the system without an administrator'),
};
