import { describe, expect, it } from 'vitest';
import { emailSchema, isoDateSchema, moneySchema, nonNegativeMoneySchema, passwordSchema, quantitySchema, taxRateSchema, uuidSchema, wideNonNegativeMoneySchema, } from '../../src/utils/validation-schemas.js';
describe('money validation', () => {
    it('accepts positive decimals with up to 2 places', () => {
        expect(moneySchema().parse('1500.00')).toBe('1500.00');
        expect(moneySchema().parse(1500.5)).toBe('1500.5');
        expect(moneySchema().parse('0.01')).toBe('0.01');
    });
    it('rejects zero, negative and over-precise amounts', () => {
        expect(moneySchema().safeParse('0').success).toBe(false);
        expect(moneySchema().safeParse('-10').success).toBe(false);
        expect(moneySchema().safeParse('10.001').success).toBe(false);
        expect(moneySchema().safeParse('abc').success).toBe(false);
        expect(moneySchema().safeParse('1e5').success).toBe(false);
    });
    it('allows zero for non-negative amounts', () => {
        expect(nonNegativeMoneySchema().parse('0')).toBe('0');
        expect(nonNegativeMoneySchema().safeParse('-0.01').success).toBe(false);
    });
    it('matches the precision of narrow and wide numeric columns', () => {
        expect(nonNegativeMoneySchema().safeParse('999999999999.99').success).toBe(true);
        expect(nonNegativeMoneySchema().safeParse('1000000000000.00').success).toBe(false);
        expect(wideNonNegativeMoneySchema().safeParse('99999999999999.99').success).toBe(true);
    });
    it('validates quantities with 3 decimal places', () => {
        expect(quantitySchema().parse('1.125')).toBe('1.125');
        expect(quantitySchema().safeParse('1.1255').success).toBe(false);
        expect(quantitySchema().safeParse('0').success).toBe(false);
    });
    it('validates tax rates between 0 and 100', () => {
        expect(taxRateSchema.parse('14')).toBe('14');
        expect(taxRateSchema.parse('0')).toBe('0');
        expect(taxRateSchema.safeParse('100.01').success).toBe(false);
        expect(taxRateSchema.safeParse('-1').success).toBe(false);
    });
});
describe('date validation', () => {
    it('accepts real calendar dates', () => {
        expect(isoDateSchema.parse('2026-11-29')).toBe('2026-11-29');
        expect(isoDateSchema.parse('2024-02-29')).toBe('2024-02-29');
    });
    it('rejects impossible or malformed dates', () => {
        expect(isoDateSchema.safeParse('2026-02-30').success).toBe(false);
        expect(isoDateSchema.safeParse('29-11-2026').success).toBe(false);
        expect(isoDateSchema.safeParse('2026-13-01').success).toBe(false);
    });
});
describe('identity validation', () => {
    it('normalizes email addresses', () => {
        expect(emailSchema.parse('  John@Example.COM ')).toBe('john@example.com');
        expect(emailSchema.safeParse('not-an-email').success).toBe(false);
    });
    it('rejects invalid UUIDs', () => {
        expect(uuidSchema.safeParse('not-a-uuid').success).toBe(false);
        expect(uuidSchema.safeParse('8f8aba88-5bcc-4b29-8686-81950948c3f0').success).toBe(true);
    });
});
describe('password policy', () => {
    it('requires 12+ characters, mixed case, a digit and a symbol', () => {
        expect(passwordSchema.safeParse('Str0ngPassword!').success).toBe(true);
        expect(passwordSchema.safeParse('short1A').success).toBe(false);
        expect(passwordSchema.safeParse('alllowercase1').success).toBe(false);
        expect(passwordSchema.safeParse('ALLUPPERCASE1').success).toBe(false);
        expect(passwordSchema.safeParse('NoDigitsHere').success).toBe(false);
        expect(passwordSchema.safeParse('NoSymbol12345').success).toBe(false);
        expect(passwordSchema.safeParse('Password123!').success).toBe(false);
    });
    it('rejects passwords above the bcrypt byte limit', () => {
        expect(passwordSchema.safeParse(`A1${'a'.repeat(71)}`).success).toBe(false);
    });
});
