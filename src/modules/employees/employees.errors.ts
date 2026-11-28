import { ApiError } from '../../utils/api-error.js';

export const employeesErrors = {
  notFound: (id?: string): ApiError =>
    ApiError.notFound(id ? `Employee ${id} was not found` : 'Employee was not found'),
};
