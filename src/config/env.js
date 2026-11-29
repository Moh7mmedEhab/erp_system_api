import 'dotenv/config';
import { z } from 'zod';
import { isCommonPassword, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '../utils/password-policy.js';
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
/** Values shipped in `.env.example`; never acceptable in production. */
export const SAMPLE_SEED_ADMIN_EMAIL = 'admin@erp.local';
export const SAMPLE_SEED_ADMIN_PASSWORDS = [
    'CHANGE_ME',
    'Admin12345!',
    'change-me',
    'password',
];
export const MIN_PRODUCTION_ADMIN_PASSWORD_LENGTH = MIN_PASSWORD_LENGTH;
/**
 * Production-only validation for the bootstrap administrator. The seed keeps
 * an existing password hash, so a weak value here would otherwise only affect a
 * brand-new database.
 */
export function productionSeedAdminIssues(email, password) {
    const issues = [];
    if (email && email.toLowerCase() === SAMPLE_SEED_ADMIN_EMAIL) {
        issues.push({
            field: 'SEED_ADMIN_EMAIL',
            message: 'SEED_ADMIN_EMAIL must not be the sample address in production',
        });
    }
    if (password) {
        if (SAMPLE_SEED_ADMIN_PASSWORDS.includes(password)) {
            issues.push({
                field: 'SEED_ADMIN_PASSWORD',
                message: 'SEED_ADMIN_PASSWORD must not be a sample value in production',
            });
        }
        else if (password.length < MIN_PRODUCTION_ADMIN_PASSWORD_LENGTH) {
            issues.push({
                field: 'SEED_ADMIN_PASSWORD',
                message: `SEED_ADMIN_PASSWORD must be at least ${MIN_PRODUCTION_ADMIN_PASSWORD_LENGTH} characters in production`,
            });
        }
        else if (password.length > MAX_PASSWORD_LENGTH) {
            issues.push({
                field: 'SEED_ADMIN_PASSWORD',
                message: `SEED_ADMIN_PASSWORD must be at most ${MAX_PASSWORD_LENGTH} characters in production`,
            });
        }
        else if (isCommonPassword(password)) {
            issues.push({
                field: 'SEED_ADMIN_PASSWORD',
                message: 'SEED_ADMIN_PASSWORD must not be a common password in production',
            });
        }
    }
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
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
    CORS_ORIGINS: csv(''),
    FRONTEND_ORIGIN: z.string().url().default('http://localhost:3000'),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(() => process.env.VERCEL === '1' ? 1 : 0),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    AUTH_RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().min(1).default(15),
    UPLOAD_DIR: z.string().min(1).default('uploads/profile-images'),
    MAX_IMAGE_SIZE_MB: z.coerce.number().positive().max(20).default(2),
    EMAIL_DELIVERY: z.enum(['disabled', 'console', 'smtp']).default('disabled'),
    EMAIL_FROM: z.string().min(3).default('ERP System <no-reply@erp.local>'),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
    SMTP_SECURE: bool.default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    EMAIL_VERIFICATION_TTL_MINUTES: z.coerce.number().int().min(1).default(60),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(1).default(30),
    SEED_ADMIN_EMAIL: z.string().email().optional(),
    SEED_ADMIN_PASSWORD: z.string().min(8).max(MAX_PASSWORD_LENGTH).optional(),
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
    if (value.NODE_ENV === 'production' && value.EMAIL_DELIVERY === 'console') {
        ctx.addIssue({
            code: 'custom',
            path: ['EMAIL_DELIVERY'],
            message: 'EMAIL_DELIVERY="console" is not allowed in production: it writes verification and reset links to the logs',
        });
    }
    if (value.NODE_ENV === 'production' && value.CORS_ORIGINS.length === 0) {
        ctx.addIssue({
            code: 'custom',
            path: ['CORS_ORIGINS'],
            message: 'CORS_ORIGINS must contain the production frontend and deployment origins',
        });
    }
    if (value.NODE_ENV === 'production') {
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
    if (parsed.data.NODE_ENV === 'production' && parsed.data.EMAIL_DELIVERY === 'disabled') {
        // Booting without a mail provider is allowed, but never silent.
        console.warn('EMAIL_DELIVERY=disabled in production: verification and password-reset emails will not be delivered ' +
            '(attempts are logged without the token).');
    }
    return parsed.data;
}
export const env = loadEnv();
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
export const corsOrigins = env.CORS_ORIGINS.length > 0
    ? env.CORS_ORIGINS
    : isDevelopment ? ['http://localhost:3000'] : [];
