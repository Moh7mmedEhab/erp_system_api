import 'dotenv/config';
import { z } from 'zod';
import { hasPasswordSymbol, isCompromisedPassword } from '../utils/password-policy.js';
const csv = (defaultValue) => z
    .string()
    .default(defaultValue)
    .transform((value) => value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0));
const bool = z
    .enum(['true', 'false', '1', '0'])
    .transform((value) => value === 'true' || value === '1');
const frontendOriginSchema = z.string().url().refine((value) => {
    const url = new URL(value);
    return url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password;
}, 'Frontend URL must be an origin without a path');
/** Values shipped in `.env.example`; never acceptable in production. */
export const SAMPLE_SEED_ADMIN_EMAIL = 'admin@erp.local';
export const SAMPLE_SEED_ADMIN_PASSWORDS = [
    'CHANGE_ME',
    'Admin12345!',
    'change-me',
    'password',
];
export const MIN_PRODUCTION_ADMIN_PASSWORD_LENGTH = 12;
function checkSeedEmailIssue(email, issues) {
    if (email && email.toLowerCase() === SAMPLE_SEED_ADMIN_EMAIL) {
        issues.push({
            field: 'SEED_ADMIN_EMAIL',
            message: 'SEED_ADMIN_EMAIL must not be the sample address in production',
        });
    }
}

function checkSeedPasswordIssues(password, issues) {
    if (!password) return;
    if (SAMPLE_SEED_ADMIN_PASSWORDS.includes(password)) {
        issues.push({
            field: 'SEED_ADMIN_PASSWORD',
            message: 'SEED_ADMIN_PASSWORD must not be a sample value in production',
        });
        return;
    }
    if (password.length < MIN_PRODUCTION_ADMIN_PASSWORD_LENGTH) {
        issues.push({
            field: 'SEED_ADMIN_PASSWORD',
            message: `SEED_ADMIN_PASSWORD must be at least ${MIN_PRODUCTION_ADMIN_PASSWORD_LENGTH} characters in production`,
        });
    }
    if (!/[a-z]/.test(password)) {
        issues.push({ field: 'SEED_ADMIN_PASSWORD', message: 'SEED_ADMIN_PASSWORD must contain a lowercase letter in production' });
    }
    if (!/[A-Z]/.test(password)) {
        issues.push({ field: 'SEED_ADMIN_PASSWORD', message: 'SEED_ADMIN_PASSWORD must contain an uppercase letter in production' });
    }
    if (!/[0-9]/.test(password)) {
        issues.push({ field: 'SEED_ADMIN_PASSWORD', message: 'SEED_ADMIN_PASSWORD must contain a digit in production' });
    }
    if (!hasPasswordSymbol(password)) {
        issues.push({ field: 'SEED_ADMIN_PASSWORD', message: 'SEED_ADMIN_PASSWORD must contain a symbol in production' });
    }
    if (isCompromisedPassword(password)) {
        issues.push({ field: 'SEED_ADMIN_PASSWORD', message: 'SEED_ADMIN_PASSWORD must not be a commonly compromised value' });
    }
}

/**
 * Production-only validation for the bootstrap administrator.
 */
export function productionSeedAdminIssues(email, password) {
    const issues = [];
    checkSeedEmailIssue(email, issues);
    checkSeedPasswordIssues(password, issues);
    return issues;
}
export const envSchema = z
    .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    TEST_DATABASE_URL: z.string().min(1).optional(),
    SESSION_SECRET: z
        .string()
        .min(32, 'SESSION_SECRET must be at least 32 characters long'),
    SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(24 * 30).default(24),
    SESSION_COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
    CORS_ORIGIN: csv(''),
    CORS_ORIGINS: csv(process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3000'),
    FRONTEND_URL: frontendOriginSchema.optional(),
    FRONTEND_ORIGIN: frontendOriginSchema.optional(),
    VERCEL_URL: z.string().optional(),
    VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).optional(),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    AUTH_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).default(15),
    SIGNUP_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(3),
    UPLOAD_DIR: z.string().min(1).default('uploads/profile-images'),
    MAX_IMAGE_SIZE_MB: z.coerce.number().positive().max(20).default(2),
    EMAIL_DELIVERY: z.enum(['disabled', 'console', 'smtp']).default('disabled'),
    EMAIL_FROM: z.string().min(3).default('ERP System <no-reply@erp.local>'),
    EMAIL_BRAND_NAME: z.string().min(1).default('ERP System'),
    EMAIL_BRAND_MARK: z.string().min(1).max(2).default('E'),
    EMAIL_BRAND_SUFFIX: z.string().default(''),
    EMAIL_SUPPORT_ADDRESS: z.string().email().default('support@erp.local'),
    EMAIL_COMPANY_NAME: z.string().default(''),
    EMAIL_COMPANY_ADDRESS: z.string().default(''),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
    SMTP_SECURE: bool.default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    EMAIL_VERIFICATION_TTL_MINUTES: z.coerce.number().int().min(1).default(60),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(1).default(30),
    SEED_ADMIN_EMAIL: z.string().email().optional(),
    SEED_ADMIN_PASSWORD: z.string().min(8).optional(),
    SEED_ADMIN_NAME: z.string().min(1).default('System Administrator'),
})
    .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production' && value.SESSION_SECRET.includes('change-me')) {
        ctx.addIssue({
            code: 'custom',
            path: ['SESSION_SECRET'],
            message: 'SESSION_SECRET must be replaced in production',
        });
    }
    if (value.NODE_ENV === 'production' && value.EMAIL_DELIVERY !== 'smtp') {
        ctx.addIssue({
            code: 'custom',
            path: ['EMAIL_DELIVERY'],
            message: 'EMAIL_DELIVERY must be "smtp" in production',
        });
    }
    if (value.NODE_ENV === 'production') {
        const frontendOrigin = value.FRONTEND_URL ?? value.FRONTEND_ORIGIN;
        if (!frontendOrigin) {
            ctx.addIssue({
                code: 'custom',
                path: ['FRONTEND_URL'],
                message: 'FRONTEND_URL or FRONTEND_ORIGIN is required in production',
            });
        }
        else if (!frontendOrigin.startsWith('https://')) {
            ctx.addIssue({
                code: 'custom',
                path: ['FRONTEND_URL'],
                message: 'The frontend origin must use HTTPS in production',
            });
        }
        for (const issue of productionSeedAdminIssues(value.SEED_ADMIN_EMAIL, value.SEED_ADMIN_PASSWORD)) {
            ctx.addIssue({ code: 'custom', path: [issue.field], message: issue.message });
        }
    }
    if (value.EMAIL_DELIVERY === 'smtp' && !value.SMTP_HOST) {
        ctx.addIssue({
            code: 'custom',
            path: ['SMTP_HOST'],
            message: 'SMTP_HOST is required when EMAIL_DELIVERY=smtp',
        });
    }
    if (value.NODE_ENV === 'test' && !value.TEST_DATABASE_URL) {
        ctx.addIssue({
            code: 'custom',
            path: ['TEST_DATABASE_URL'],
            message: 'TEST_DATABASE_URL is required when NODE_ENV=test',
        });
    }
});
function loadEnv() {
    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
        const details = parsed.error.issues
            .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
            .join('\n');
        // Fail fast, and never print the offending values themselves.
        console.error(`Invalid environment configuration:\n${details}`);
        process.exit(1);
    }
    return parsed.data;
}
export const env = loadEnv();
env.FRONTEND_ORIGIN = env.FRONTEND_URL ?? env.FRONTEND_ORIGIN ?? 'http://localhost:3000';
env.FRONTEND_ORIGIN = new URL(env.FRONTEND_ORIGIN).origin;
export function defaultTrustProxyHops(nodeEnv) {
    return nodeEnv === 'production' ? 0 : 0;
}
env.TRUST_PROXY ??= defaultTrustProxyHops(env.NODE_ENV);
export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
export const isDevelopment = env.NODE_ENV === 'development';
/**
 * The application must never run migrations or seeds against a database that
 * is not clearly the configured target. In test mode we only ever use
 * TEST_DATABASE_URL.
 */
export function resolveDatabaseUrl() {
    if (isTest) {
        if (!env.TEST_DATABASE_URL) {
            throw new Error('TEST_DATABASE_URL is required when NODE_ENV=test');
        }
        return env.TEST_DATABASE_URL;
    }
    return env.DATABASE_URL;
}
function normalizeOrigin(value) {
    try {
        const url = new URL(value);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
            return null;
        }
        return url.origin;
    }
    catch {
        return null;
    }
}
const vercelOrigin = (hostname) => hostname && /^[a-z0-9.-]+(?::\d+)?$/i.test(hostname)
    ? `https://${hostname}`
    : null;
export function buildCorsOrigins(configuration) {
    return [...new Set([
        ...(configuration.CORS_ORIGIN ?? []),
        ...(configuration.CORS_ORIGINS ?? []),
        configuration.FRONTEND_URL,
        configuration.FRONTEND_ORIGIN,
        vercelOrigin(configuration.VERCEL_URL),
        vercelOrigin(configuration.VERCEL_PROJECT_PRODUCTION_URL),
    ].map((value) => value ? normalizeOrigin(value) : null).filter(Boolean))];
}
export const corsOrigins = buildCorsOrigins(env);
