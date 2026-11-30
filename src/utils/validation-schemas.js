import { z } from 'zod';
import { dec } from './money.js';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './pagination.js';
import { passwordExceedsBcryptLimit } from './password.js';
import { hasPasswordSymbol, isCompromisedPassword } from './password-policy.js';
/**
 * Shared password policy. Used by signup, reset, change-password and
 * administrator-created accounts so the rule can never drift between flows.
 */
export const passwordSchema = z
    .string()
    .min(12, 'Password must be at least 12 characters')
    .max(128, 'Password must be at most 128 characters')
    .refine((value) => !passwordExceedsBcryptLimit(value), {
    message: 'Password must be at most 72 bytes',
})
    .refine((value) => /[a-z]/.test(value), {
    message: 'Password must contain a lowercase letter',
})
    .refine((value) => /[A-Z]/.test(value), {
    message: 'Password must contain an uppercase letter',
})
    .refine((value) => /[0-9]/.test(value), { message: 'Password must contain a digit' })
    .refine(hasPasswordSymbol, { message: 'Password must contain a symbol' })
    .refine((value) => !isCompromisedPassword(value), {
    message: 'Choose a password that is not commonly compromised',
});
export const uuidSchema = z.string().uuid('Must be a valid UUID');
export const emailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .email('Must be a valid email address');
export const phoneSchema = z
    .string()
    .trim()
    .regex(/^\+?[0-9][0-9 ()\-]{6,19}$/, 'Must be a valid phone number');
export const uuidParamSchema = z.object({ id: uuidSchema });
export const paginationQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
});
export const sortOrderSchema = z.enum(['asc', 'desc']);
export const isoDateSchema = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
    .refine((value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Date is not a valid calendar date');
export const currencySchema = z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO code (e.g. EGP)');
const decimalInputSchema = z.union([z.string(), z.number()]);
function decimalString(label, options) {
    const pattern = new RegExp(`^\\d{1,${options.maxIntegerDigits}}(\\.\\d{1,${options.maxDecimalPlaces}})?$`);
    return decimalInputSchema
        .transform((value) => (typeof value === 'number' ? value.toString() : value.trim()))
        .refine((value) => pattern.test(value), {
        message: `${label} must be a positive decimal with at most ${options.maxDecimalPlaces} decimal place(s)`,
    })
        .refine((value) => {
        if (!pattern.test(value))
            return false;
        try {
            return options.allowZero ? dec(value).gte(0) : dec(value).gt(0);
        }
        catch {
            return false;
        }
    }, {
        message: options.allowZero ? `${label} must not be negative` : `${label} must be greater than 0`,
    });
}
/** Money: NUMERIC(14,2). Always handled as a string end to end. */
export const moneySchema = (label = 'Amount') => decimalString(label, { maxDecimalPlaces: 2, allowZero: false, maxIntegerDigits: 12 });
export const nonNegativeMoneySchema = (label = 'Amount') => decimalString(label, { maxDecimalPlaces: 2, allowZero: true, maxIntegerDigits: 12 });
/** Non-negative money for NUMERIC(16,2) totals and discounts. */
export const wideNonNegativeMoneySchema = (label = 'Amount') => decimalString(label, { maxDecimalPlaces: 2, allowZero: true, maxIntegerDigits: 14 });
/** Quantity: NUMERIC(12,3). */
export const quantitySchema = (label = 'Quantity') => decimalString(label, { maxDecimalPlaces: 3, allowZero: false, maxIntegerDigits: 9 });
export const taxRateSchema = z
    .union([z.string(), z.number()])
    .transform((value) => (typeof value === 'number' ? value.toString() : value.trim()))
    .refine((value) => /^\d{1,3}(\.\d{1,2})?$/.test(value) && dec(value).lte(100), {
    message: 'Tax rate must be a percentage between 0 and 100 with at most 2 decimals',
});
export const trimmedText = (label, min, max) => z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);
