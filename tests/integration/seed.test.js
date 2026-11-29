import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import pg from 'pg';
import request from 'supertest';
import { resolveDatabaseUrl } from '../../src/config/env.js';
import { hashPassword, verifyPassword } from '../../src/utils/password.js';
import { assertProductionAdminCredentials, seedAdmin } from '../../database/seed.js';
import { resetAdminPassword } from '../../database/admin-reset-password.js';
import { getAdminAccountStatus } from '../../src/modules/auth/auth.repositories.js';
import { pool } from '../../src/config/db.js';
import { resetTestDatabase } from '../setup/test-database.js';
import { app, closeDatabase, createTestCustomer, loginAs } from '../setup/helpers.js';
beforeAll(async () => {
    await resetTestDatabase();
});
afterAll(async () => {
    await closeDatabase();
});
function restoreEnv(key, value) {
    if (value === undefined)
        delete process.env[key];
    else
        process.env[key] = value;
}
const ORIGINAL_PASSWORD = 'ExistingPassword1';
const NEW_PASSWORD = 'NewStrongPassword1';
describe('bootstrap administrator seed', () => {
    it('overwrites an existing administrator password hash when re-seeded', async () => {
        const email = 'existing-admin@example.com';
        const passwordHash = await hashPassword(ORIGINAL_PASSWORD);
        const { rows } = await pool.query(`INSERT INTO customers (name, email, password_hash, status, email_verified_at)
       VALUES ('Existing Admin', $1, $2, 'pending', NULL)
       RETURNING id`, [email, passwordHash]);
        const customerId = rows[0]?.id;
        expect(customerId).toBeTruthy();
        const previous = {
            email: process.env.SEED_ADMIN_EMAIL,
            password: process.env.SEED_ADMIN_PASSWORD,
            name: process.env.SEED_ADMIN_NAME,
        };
        process.env.SEED_ADMIN_EMAIL = email;
        process.env.SEED_ADMIN_PASSWORD = NEW_PASSWORD;
        process.env.SEED_ADMIN_NAME = 'Renamed Admin';
        const client = new pg.Client({ connectionString: resolveDatabaseUrl() });
        await client.connect();
        try {
            await seedAdmin(client);
        }
        finally {
            await client.end();
            restoreEnv('SEED_ADMIN_EMAIL', previous.email);
            restoreEnv('SEED_ADMIN_PASSWORD', previous.password);
            restoreEnv('SEED_ADMIN_NAME', previous.name);
        }
        const result = await pool.query('SELECT name, password_hash, status, email_verified_at FROM customers WHERE id = $1', [
            customerId,
        ]);
        const updated = result.rows[0];
        expect(updated?.name).toBe('Renamed Admin');
        expect(updated?.status).toBe('active');
        expect(updated?.email_verified_at).toBeTruthy();
        expect(await verifyPassword(NEW_PASSWORD, updated?.password_hash ?? '')).toBe(true);
        expect(await verifyPassword(ORIGINAL_PASSWORD, updated?.password_hash ?? '')).toBe(false);
        const roles = await pool.query(`SELECT r.name
       FROM customer_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.customer_id = $1`, [customerId]);
        expect(roles.rows.map((row) => row.name)).toContain('admin');
        const newLogin = await request(app).post('/api/v1/auth/login').send({ email, password: NEW_PASSWORD });
        const oldLogin = await request(app).post('/api/v1/auth/login').send({ email, password: ORIGINAL_PASSWORD });
        expect(newLogin.status).toBe(200);
        expect(oldLogin.status).toBe(401);
    });

    it('creates a verified admin that can log in with the configured seed password', async () => {
        const email = 'clean-seed-admin@example.com';
        const password = 'SeedAdminPassword2';
        const previous = {
            email: process.env.SEED_ADMIN_EMAIL,
            password: process.env.SEED_ADMIN_PASSWORD,
            name: process.env.SEED_ADMIN_NAME,
        };
        process.env.SEED_ADMIN_EMAIL = email;
        process.env.SEED_ADMIN_PASSWORD = password;
        process.env.SEED_ADMIN_NAME = 'Clean Seed Admin';
        const client = new pg.Client({ connectionString: resolveDatabaseUrl() });
        await client.connect();
        try {
            await seedAdmin(client);
        }
        finally {
            await client.end();
            restoreEnv('SEED_ADMIN_EMAIL', previous.email);
            restoreEnv('SEED_ADMIN_PASSWORD', previous.password);
            restoreEnv('SEED_ADMIN_NAME', previous.name);
        }

        await expect(getAdminAccountStatus(email)).resolves.toEqual({
            exists: true,
            configuredEmail: true,
            active: true,
            emailVerified: true,
            emailNormalized: true,
            hasAdminRole: true,
        });
        const login = await request(app).post('/api/v1/auth/login').send({ email, password });
        expect(login.status).toBe(200);
    });

    it('resets an admin password from the one-off command and revokes sessions', async () => {
        const email = 'reset-admin@example.com';
        const oldPassword = 'OldAdminPassword1';
        const newPassword = 'NewAdminPassword2';
        const admin = await createTestCustomer({ email, password: oldPassword, role: 'admin' });
        const session = await loginAs(admin.email, oldPassword);
        const command = spawnSync(process.execPath, ['database/admin-reset-password.js'], {
            cwd: process.cwd(),
            encoding: 'utf8',
            env: {
                ...process.env,
                ADMIN_RESET_EMAIL: email,
                ADMIN_RESET_PASSWORD: newPassword,
            },
        });

        expect(command.status).toBe(0);
        expect(command.stdout).toContain('password updated');
        const oldSession = await session.agent.get('/api/v1/auth/me');
        expect(oldSession.status).toBe(401);
        const oldLogin = await request(app).post('/api/v1/auth/login').send({ email, password: oldPassword });
        const newLogin = await request(app).post('/api/v1/auth/login').send({ email, password: newPassword });
        expect(oldLogin.status).toBe(401);
        expect(newLogin.status).toBe(200);
    });

    it('uses the configured seed password when the reset-specific variable is omitted', async () => {
        const email = 'reset-from-seed-admin@example.com';
        const oldPassword = 'OldSeedAdminPassword1';
        const newPassword = 'ConfiguredSeedPassword2';
        const admin = await createTestCustomer({ email, password: oldPassword, role: 'admin' });
        const childEnv = {
            ...process.env,
            SEED_ADMIN_EMAIL: email,
            SEED_ADMIN_PASSWORD: newPassword,
        };
        delete childEnv.ADMIN_RESET_EMAIL;
        delete childEnv.ADMIN_RESET_PASSWORD;
        const command = spawnSync(process.execPath, ['database/admin-reset-password.js'], {
            cwd: process.cwd(),
            encoding: 'utf8',
            env: childEnv,
        });

        expect(command.status).toBe(0);
        const oldLogin = await request(app).post('/api/v1/auth/login').send({ email, password: oldPassword });
        const newLogin = await request(app).post('/api/v1/auth/login').send({ email, password: newPassword });
        expect(oldLogin.status).toBe(401);
        expect(newLogin.status).toBe(200);
        expect(admin.id).toBeTruthy();
    });

    it('refuses a weak admin reset password', async () => {
        const result = await resetAdminPassword(pool, 'ops@example.com', 'Admin12345!');
        expect(result).toEqual({ updated: false, reason: 'weak_password' });
    });
});
describe('production seed guard', () => {
    it('refuses sample or weak credentials in production', () => {
        const previous = process.env.NODE_ENV;
        process.env.NODE_ENV = 'production';
        try {
            expect(() => assertProductionAdminCredentials('admin@erp.local', 'Admin12345!')).toThrow();
            expect(() => assertProductionAdminCredentials('ops@example.com', 'CHANGE_ME')).toThrow();
            expect(() => assertProductionAdminCredentials('ops@example.com', 'short')).toThrow();
            expect(() => assertProductionAdminCredentials('ops@example.com', 'A-very-strong-password-1')).not.toThrow();
        }
        finally {
            restoreEnv('NODE_ENV', previous);
        }
    });
});
