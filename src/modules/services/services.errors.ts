import { ApiError } from '../../utils/api-error.js';

export const servicesErrors = {
  notFound: (id?: string): ApiError =>
    ApiError.notFound(id ? `Service ${id} was not found` : 'Service was not found'),
};
