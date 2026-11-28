import { z } from 'zod';
import { paginationQuerySchema, trimmedText } from '../../utils/validation-schemas.js';
import { PERMISSION_KEYS, ROLE_NAME_PATTERN, ROLE_SORT_KEYS } from './roles.constants.js';

export const roleNameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(50)
  .regex(ROLE_NAME_PATTERN, 'Role name must be a lowercase slug (a-z, 0-9, _, -)');

const permissionKeySchema = z.enum(PERMISSION_KEYS);

const permissionsSchema = z
  .array(permissionKeySchema)
  .max(PERMISSION_KEYS.length)
  .refine((values) => new Set(values).size === values.length, {
    message: 'Permission list must not contain duplicates',
  });

export const createRoleSchema = z.strictObject({
  name: roleNameSchema,
  description: trimmedText('Description', 1, 500).optional(),
  permissions: permissionsSchema.default([]),
});

export const updateRoleSchema = z
  .object({
    name: roleNameSchema.optional(),
    description: trimmedText('Description', 1, 500).nullable().optional(),
    permissions: permissionsSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided',
  });

export const listRolesQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().min(1).max(50).optional(),
  sort_by: z.enum(ROLE_SORT_KEYS).default('name'),
  sort_order: z.enum(['asc', 'desc']).default('asc'),
});

export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
export type ListRolesQuery = z.infer<typeof listRolesQuerySchema>;
