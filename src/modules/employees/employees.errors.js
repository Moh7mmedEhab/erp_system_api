import { ApiError } from '../../utils/api-error.js';
export const employeesErrors = {
    notFound: (id) => ApiError.notFound(id ? `Employee ${id} was not found` : 'Employee was not found'),
};
