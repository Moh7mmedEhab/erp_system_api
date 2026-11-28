import { z } from 'zod';
import {
  currencySchema,
  nonNegativeMoneySchema,
  paginationQuerySchema,
  trimmedText,
} from '../../utils/validation-schemas.js';
import { PRODUCT_SORT_KEYS } from './products.constants.js';

export const skuSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9._-]{1,63}$/, 'SKU must be 2-64 characters: A-Z, 0-9, dot, dash, underscore');

export const createProductSchema = z.strictObject({
  name: trimmedText('Name', 2, 160),
  sku: skuSchema,
  description: z.string().trim().max(2000).optional(),
  unit_price: nonNegativeMoneySchema('Unit price'),
  currency: currencySchema.default('EGP'),
  is_active: z.boolean().default(true),
});

export const updateProductSchema = z
  .object({
    name: trimmedText('Name', 2, 160).optional(),
    sku: skuSchema.optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    unit_price: nonNegativeMoneySchema('Unit price').optional(),
    currency: currencySchema.optional(),
    is_active: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided',
  });

export const listProductsQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().min(1).max(160).optional(),
  sku: z.string().trim().toUpperCase().max(64).optional(),
  is_active: z.enum(['true', 'false']).optional(),
  currency: currencySchema.optional(),
  sort_by: z.enum(PRODUCT_SORT_KEYS).default('created_at'),
  sort_order: z.enum(['asc', 'desc']).default('desc'),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
