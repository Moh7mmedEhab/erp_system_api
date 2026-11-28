import { z } from 'zod';
import {
  emailSchema,
  paginationQuerySchema,
  passwordSchema,
  trimmedText,
  uuidSchema,
} from '../../utils/validation-schemas.js';
import { roleNameSchema } from '../roles/roles.validation.js';
import { MAX_ROLES_PER_CUSTOMER, CUSTOMER_SORT_KEYS } from './customers.constants.js';
import { CUSTOMER_STATUSES } from './customers.types.js';

const rolesSchema = z
  .array(roleNameSchema)
  .min(1, 'At least one role is required')
  .max(MAX_ROLES_PER_CUSTOMER)
  .refine((values) => new Set(values).size === values.length, {
    message: 'Role list must not contain duplicates',
  });

export const createCustomerSchema = z.strictObject({
  name: trimmedText('Name', 2, 120),
  email: emailSchema,
  password: passwordSchema,
  status: z.enum(CUSTOMER_STATUSES).default('active'),
  employee_id: uuidSchema.nullable().optional(),
  roles: rolesSchema.default(['customer']),
});

export const updateCustomerSchema = z
  .object({
    name: trimmedText('Name', 2, 120).optional(),
    email: emailSchema.optional(),
    status: z.enum(CUSTOMER_STATUSES).optional(),
    employee_id: uuidSchema.nullable().optional(),
    roles: rolesSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided',
  });

/**
 * Self-service profile update. Deliberately excludes email, status, roles,
 * employee_id and password_hash: those are privileged fields.
 */
export const updateProfileSchema = z.strictObject({
  name: trimmedText('Name', 2, 120).optional(),
});

export const listCustomersQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().min(1).max(120).optional(),
  status: z.enum(CUSTOMER_STATUSES).optional(),
  role: roleNameSchema.optional(),
  sort_by: z.enum(CUSTOMER_SORT_KEYS).default('created_at'),
  sort_order: z.enum(['asc', 'desc']).default('desc'),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;
