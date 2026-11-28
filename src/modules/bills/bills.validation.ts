import { z } from 'zod';
import {
  currencySchema,
  isoDateSchema,
  nonNegativeMoneySchema,
  paginationQuerySchema,
  quantitySchema,
  taxRateSchema,
  trimmedText,
  uuidSchema,
} from '../../utils/validation-schemas.js';
import {
  BILL_SORT_KEYS,
  BILL_STATUSES,
  BILL_TYPES,
  MAX_BILL_ITEMS,
} from './bills.constants.js';

const billItemSchema = z
  .object({
    product_id: uuidSchema.optional(),
    product_name: trimmedText('Product name', 1, 160).optional(),
    quantity: quantitySchema(),
    // Optional: when omitted and product_id is present the product's current
    // price is used as the snapshot.
    unit_price: nonNegativeMoneySchema('Unit price').optional(),
  })
  .refine((value) => value.product_id !== undefined || value.product_name !== undefined, {
    message: 'Each item requires either product_id or product_name',
  });

export const billPayloadSchema = z
  .object({
    type: z.enum(BILL_TYPES),
    counterparty_name: trimmedText('Counterparty name', 2, 160),
    issue_date: isoDateSchema,
    due_date: isoDateSchema.optional(),
    currency: currencySchema.default('EGP'),
    tax_rate: taxRateSchema.default('0'),
    discount_amount: nonNegativeMoneySchema('Discount').default('0'),
    notes: z.string().trim().max(2000).optional(),
    items: z.array(billItemSchema).min(1).max(MAX_BILL_ITEMS),
  })
  .refine((value) => value.due_date === undefined || value.due_date >= value.issue_date, {
    message: 'Due date cannot be earlier than the issue date',
    path: ['due_date'],
  });

export const createBillSchema = billPayloadSchema;
export const updateBillSchema = billPayloadSchema;

export const changeBillStatusSchema = z.strictObject({
  status: z.enum(BILL_STATUSES),
});

export const listBillsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(BILL_STATUSES).optional(),
  type: z.enum(BILL_TYPES).optional(),
  date_from: isoDateSchema.optional(),
  date_to: isoDateSchema.optional(),
  q: z.string().trim().min(1).max(160).optional(),
  sort_by: z.enum(BILL_SORT_KEYS).default('issue_date'),
  sort_order: z.enum(['asc', 'desc']).default('desc'),
});

export type BillPayloadInput = z.infer<typeof billPayloadSchema>;
export type ChangeBillStatusInput = z.infer<typeof changeBillStatusSchema>;
export type ListBillsQuery = z.infer<typeof listBillsQuerySchema>;
