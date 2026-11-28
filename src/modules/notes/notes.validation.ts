import { z } from 'zod';
import {
  currencySchema,
  isoDateSchema,
  moneySchema,
  paginationQuerySchema,
  trimmedText,
  uuidSchema,
} from '../../utils/validation-schemas.js';
import { NOTE_SORT_KEYS, NOTE_TYPES } from './notes.constants.js';

const categorySchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_-]{1,49}$/, 'Category must be a lowercase slug (a-z, 0-9, _, -)');

const descriptionSchema = z.string().trim().max(2000);

export const createNoteSchema = z.strictObject({
  type: z.enum(NOTE_TYPES),
  title: trimmedText('Title', 2, 160),
  description: descriptionSchema.optional(),
  category: categorySchema,
  amount: moneySchema('Amount'),
  currency: currencySchema.default('EGP'),
  employee_id: uuidSchema.optional(),
  transaction_date: isoDateSchema,
});

export const updateNoteSchema = z
  .object({
    type: z.enum(NOTE_TYPES).optional(),
    title: trimmedText('Title', 2, 160).optional(),
    description: descriptionSchema.nullable().optional(),
    category: categorySchema.optional(),
    amount: moneySchema('Amount').optional(),
    currency: currencySchema.optional(),
    employee_id: uuidSchema.nullable().optional(),
    transaction_date: isoDateSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided',
  });

export const listNotesQuerySchema = paginationQuerySchema.extend({
  type: z.enum(NOTE_TYPES).optional(),
  category: categorySchema.optional(),
  employee_id: uuidSchema.optional(),
  date_from: isoDateSchema.optional(),
  date_to: isoDateSchema.optional(),
  q: z.string().trim().min(1).max(160).optional(),
  sort_by: z.enum(NOTE_SORT_KEYS).default('transaction_date'),
  sort_order: z.enum(['asc', 'desc']).default('desc'),
});

export type CreateNoteInput = z.infer<typeof createNoteSchema>;
export type UpdateNoteInput = z.infer<typeof updateNoteSchema>;
export type ListNotesQuery = z.infer<typeof listNotesQuerySchema>;
