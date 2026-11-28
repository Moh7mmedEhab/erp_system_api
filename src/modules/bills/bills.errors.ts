import { ApiError } from '../../utils/api-error.js';
import type { BillStatus } from './bills.constants.js';

export const billsErrors = {
  notFound: (id?: string): ApiError =>
    ApiError.notFound(id ? `Bill ${id} was not found` : 'Bill was not found'),

  notDraft: (status: BillStatus): ApiError =>
    ApiError.conflict(
      `Only draft bills can be edited or deleted (current status: ${status}). ` +
        'Cancel the bill instead of deleting it.',
    ),

  invalidTransition: (from: BillStatus, to: BillStatus): ApiError =>
    ApiError.conflict(`Cannot change bill status from "${from}" to "${to}"`),

  unknownProduct: (id: string): ApiError =>
    ApiError.badRequest(`Product ${id} does not exist`),

  inactiveProduct: (name: string): ApiError =>
    ApiError.badRequest(`Product "${name}" is inactive and cannot be billed`),

  discountTooLarge: (): ApiError =>
    ApiError.badRequest('Discount cannot exceed subtotal plus tax'),
};
