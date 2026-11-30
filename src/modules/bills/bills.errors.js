import { ApiError } from '../../utils/api-error.js';
export const billsErrors = {
    notFound: (id) => ApiError.notFound(id ? `Bill ${id} was not found` : 'Bill was not found'),
    notDraft: (status) => ApiError.conflict(`Only draft bills can be edited or deleted (current status: ${status}). ` +
        'Cancel the bill instead of deleting it.'),
    invalidTransition: (from, to) => ApiError.conflict(`Cannot change bill status from "${from}" to "${to}"`),
    unknownProduct: (id) => ApiError.badRequest(`Product ${id} does not exist`),
    inactiveProduct: (name) => ApiError.badRequest(`Product "${name}" is inactive and cannot be billed`),
    currencyMismatch: (productCurrency, billCurrency) => ApiError.badRequest(
        `Product currency ${productCurrency} does not match bill currency ${billCurrency}`,
    ),
    discountTooLarge: () => ApiError.badRequest('Discount cannot exceed subtotal plus tax'),
};
