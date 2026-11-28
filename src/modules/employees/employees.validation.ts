import { z } from 'zod';
import {
  emailSchema,
  isoDateSchema,
  nonNegativeMoneySchema,
  paginationQuerySchema,
  phoneSchema,
  trimmedText,
} from '../../utils/validation-schemas.js';
import { EMPLOYEE_SORT_KEYS } from './employees.constants.js';

function notInTheFuture(value: string): boolean {
  const today = new Date().toISOString().slice(0, 10);
  return value <= today;
}

const contractSinceSchema = isoDateSchema.refine(notInTheFuture, {
  message: 'Contract start date cannot be in the future',
});

export const createEmployeeSchema = z.strictObject({
  name: trimmedText('Name', 2, 120),
  phone: phoneSchema,
  email: emailSchema,
  salary: nonNegativeMoneySchema('Salary'),
  contract_since: contractSinceSchema,
});

export const updateEmployeeSchema = z
  .object({
    name: trimmedText('Name', 2, 120).optional(),
    phone: phoneSchema.optional(),
    email: emailSchema.optional(),
    salary: nonNegativeMoneySchema('Salary').optional(),
    contract_since: contractSinceSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided',
  });

export const listEmployeesQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().min(1).max(120).optional(),
  email: emailSchema.optional(),
  contract_from: isoDateSchema.optional(),
  contract_to: isoDateSchema.optional(),
  sort_by: z.enum(EMPLOYEE_SORT_KEYS).default('created_at'),
  sort_order: z.enum(['asc', 'desc']).default('desc'),
});

export type CreateEmployeeInput = z.infer<typeof createEmployeeSchema>;
export type UpdateEmployeeInput = z.infer<typeof updateEmployeeSchema>;
export type ListEmployeesQuery = z.infer<typeof listEmployeesQuerySchema>;
