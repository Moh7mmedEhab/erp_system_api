import { z } from 'zod';
import {
  currencySchema,
  nonNegativeMoneySchema,
  paginationQuerySchema,
  trimmedText,
} from '../../utils/validation-schemas.js';
import { SERVICE_CATEGORIES, SERVICE_SORT_KEYS } from './services.constants.js';

export const serviceCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^[A-Z0-9][A-Z0-9._-]{1,63}$/,
    'Code must be 2-64 characters: A-Z, 0-9, dot, dash, underscore',
  );

export const createServiceSchema = z.strictObject({
  name: trimmedText('Name', 2, 160),
  code: serviceCodeSchema,
  description: z.string().trim().max(2000).optional(),
  category: z.enum(SERVICE_CATEGORIES),
  unit_price: nonNegativeMoneySchema('Unit price'),
  currency: currencySchema.default('EGP'),
  is_active: z.boolean().default(true),
});

export const updateServiceSchema = z
  .object({
    name: trimmedText('Name', 2, 160).optional(),
    code: serviceCodeSchema.optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    category: z.enum(SERVICE_CATEGORIES).optional(),
    unit_price: nonNegativeMoneySchema('Unit price').optional(),
    currency: currencySchema.optional(),
    is_active: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided',
  });

export const listServicesQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().min(1).max(160).optional(),
  code: z.string().trim().toUpperCase().max(64).optional(),
  category: z.enum(SERVICE_CATEGORIES).optional(),
  is_active: z.enum(['true', 'false']).optional(),
  currency: currencySchema.optional(),
  sort_by: z.enum(SERVICE_SORT_KEYS).default('created_at'),
  sort_order: z.enum(['asc', 'desc']).default('desc'),
});

export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type ListServicesQuery = z.infer<typeof listServicesQuerySchema>;
