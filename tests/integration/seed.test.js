import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { resolveDatabaseUrl } from '../../src/config/env.js';
import { hashPassword, verifyPassword } from '../../src/utils/password.js';
import { assertProductionAdminCredentials, seedAdmin } from '../../database/seed.js';
import { pool } from '../../src/config/db.js';
import { resetTestDatabase } from '../setup/test-database.js';
import { closeDatabase } from '../setup/helpers.js';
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
const ORIGINAL_PASSWORD = 'ExistingPassword1!';
const NEW_PASSWORD = 'NewStrongPassword1!';
describe('bootstrap administrator seed', () => {
    it('overwrites the configured administrator name and password hash when re-seeded', async () => {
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
        const result = await pool.query('SELECT name, password_hash, status FROM customers WHERE id = $1', [customerId]);
        const updated = result.rows[0];
        expect(updated?.status).toBe('active');
        expect(updated?.name).toBe('Renamed Admin');
        expect(await verifyPassword(ORIGINAL_PASSWORD, updated?.password_hash ?? '')).toBe(false);
        expect(await verifyPassword(NEW_PASSWORD, updated?.password_hash ?? '')).toBe(true);
        const roles = await pool.query(`SELECT r.name
       FROM customer_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.customer_id = $1`, [customerId]);
        expect(roles.rows.map((row) => row.name)).toContain('admin');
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
