import { ApiError } from '../../utils/api-error.js';
export const productsErrors = {
    notFound: (id) => ApiError.notFound(id ? `Product ${id} was not found` : 'Product was not found'),
    inactive: (name) => ApiError.badRequest(`Product "${name}" is inactive and cannot be added to a new bill`),
};
