import { describe, expect, it } from 'vitest';
import { buildCorsOrigins, defaultTrustProxyHops, envSchema } from '../../src/config/env.js';
const productionBase = {
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://user:password@localhost:5432/erp_system',
    SESSION_SECRET: 'a-production-session-secret-that-is-long-enough',
    FRONTEND_URL: 'https://erp.example.com',
    EMAIL_DELIVERY: 'smtp',
    SMTP_HOST: 'smtp.example.com',
};
describe('production email delivery', () => {
    it.each(['disabled', 'console'])('rejects EMAIL_DELIVERY=%s in production', (mode) => {
        const result = envSchema.safeParse({ ...productionBase, EMAIL_DELIVERY: mode });
        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues.map((issue) => issue.path.join('.'))).toContain('EMAIL_DELIVERY');
        }
    });
    it('accepts SMTP delivery with a configured host', () => {
        expect(envSchema.safeParse(productionBase).success).toBe(true);
    });
    it('requires a production frontend origin instead of falling back to localhost', () => {
        const { FRONTEND_URL: _frontendUrl, ...withoutFrontend } = productionBase;

        const result = envSchema.safeParse(withoutFrontend);

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues.map((issue) => issue.path.join('.'))).toContain('FRONTEND_URL');
        }
    });
    it('requires HTTPS for the production frontend origin', () => {
        const result = envSchema.safeParse({ ...productionBase, FRONTEND_URL: 'http://erp.example.com' });

        expect(result.success).toBe(false);
    });
});
describe('reverse proxy defaults', () => {
    it('trusts the Vercel proxy by default in production and none locally', () => {
        expect(defaultTrustProxyHops('production')).toBe(1);
        expect(defaultTrustProxyHops('development')).toBe(0);
    });
});
describe('CORS origin configuration', () => {
    it('combines configured and Vercel origins as exact normalized origins', () => {
        const origins = buildCorsOrigins({
            CORS_ORIGIN: ['https://erp.example.com/'],
            CORS_ORIGINS: ['https://admin.example.com'],
            FRONTEND_URL: 'https://erp.example.com',
            VERCEL_URL: 'erp-preview.vercel.app',
            VERCEL_PROJECT_PRODUCTION_URL: 'erp.vercel.app',
        });

        expect(origins).toEqual([
            'https://erp.example.com',
            'https://admin.example.com',
            'https://erp-preview.vercel.app',
            'https://erp.vercel.app',
        ]);
        expect(origins).not.toContain('*');
    });
});
describe('production bootstrap administrator', () => {
    it.each([
        ['admin@erp.local', 'A-very-strong-password-1'],
        ['ops@example.com', 'Admin12345!'],
        ['ops@example.com', 'CHANGE_ME'],
        ['ops@example.com', 'short'],
        ['ops@example.com', 'Password123!'],
        ['ops@example.com', 'StrongPassword123'],
        ['ops@example.com', 'NoDigitsPassword!'],
        ['ops@example.com', 'STRONGPASSWORD123!'],
        ['ops@example.com', 'strongpassword123!'],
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
