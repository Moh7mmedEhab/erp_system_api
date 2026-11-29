import { describe, expect, it } from 'vitest';
import { envSchema } from '../../src/config/env.js';
const productionBase = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://user:password@localhost:5432/erp_system',
    SESSION_SECRET: 'a-production-session-secret-that-is-long-enough',
    EMAIL_DELIVERY: 'smtp',
    SMTP_HOST: 'smtp.example.com',
    CORS_ORIGINS: 'https://erp.example.com,https://erp.vercel.app',
};
describe('production email delivery', () => {
    it('rejects EMAIL_DELIVERY=console in production', () => {
        const result = envSchema.safeParse({ ...productionBase, EMAIL_DELIVERY: 'console' });
        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues.map((issue) => issue.path.join('.'))).toContain('EMAIL_DELIVERY');
        }
    });
    it('allows EMAIL_DELIVERY=disabled in production', () => {
        expect(envSchema.safeParse({ ...productionBase, EMAIL_DELIVERY: 'disabled' }).success).toBe(true);
    });
    it('accepts SMTP delivery with a configured host', () => {
        expect(envSchema.safeParse(productionBase).success).toBe(true);
    });
});
describe('production CORS configuration', () => {
    it('requires explicit origins outside development', () => {
        const withoutOrigins = { ...productionBase };
        delete withoutOrigins.CORS_ORIGINS;
        expect(envSchema.safeParse(withoutOrigins).success).toBe(false);
    });
    it('parses comma-separated origins without widening exact matches', () => {
        const parsed = envSchema.parse({
            ...productionBase,
            CORS_ORIGINS: 'https://erp.example.com, https://erp.vercel.app',
        });
        expect(parsed.CORS_ORIGINS).toEqual(['https://erp.example.com', 'https://erp.vercel.app']);
    });
});
describe('production bootstrap administrator', () => {
    it.each([
        ['admin@erp.local', 'A-very-strong-password-1'],
        ['ops@example.com', 'Admin12345!'],
        ['ops@example.com', 'CHANGE_ME'],
        ['ops@example.com', 'short'],
    ])('rejects sample or weak credentials (%s / %s)', (email, password) => {
        const result = envSchema.safeParse({
            ...productionBase,
            SEED_ADMIN_EMAIL: email,
            SEED_ADMIN_PASSWORD: password,
        });
        expect(result.success).toBe(false);
    });
    it('accepts a strong, non-sample administrator', () => {
        const result = envSchema.safeParse({
            ...productionBase,
            SEED_ADMIN_EMAIL: 'ops@example.com',
            SEED_ADMIN_PASSWORD: 'A-very-strong-password-1',
        });
        expect(result.success).toBe(true);
    });
    it('allows the example placeholder outside production', () => {
        const result = envSchema.safeParse({
            ...productionBase,
            NODE_ENV: 'development',
            SEED_ADMIN_PASSWORD: 'CHANGE_ME',
        });
        expect(result.success).toBe(true);
    });
});

describe('trusted proxy configuration', () => {
    it('defaults to one trusted hop on Vercel and zero elsewhere', () => {
        const wasSet = Object.hasOwn(process.env, 'VERCEL');
        const previous = process.env.VERCEL;
        const base = {
            NODE_ENV: 'development',
            DATABASE_URL: 'postgresql://user:password@localhost:5432/erp_system',
            SESSION_SECRET: 'a-session-secret-that-is-long-enough-for-tests',
        };
        try {
            process.env.VERCEL = '1';
            expect(envSchema.parse(base).TRUST_PROXY).toBe(1);
            delete process.env.VERCEL;
            expect(envSchema.parse(base).TRUST_PROXY).toBe(0);
        }
        finally {
            if (wasSet)
                process.env.VERCEL = previous;
            else
                delete process.env.VERCEL;
        }
    });
});
