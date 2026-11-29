import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { resolveDatabaseUrl, SAMPLE_SEED_ADMIN_PASSWORDS } from '../src/config/env.js';
import { passwordSchema } from '../src/utils/validation-schemas.js';
import { hashPassword } from '../src/utils/password.js';
const { Client } = pg;
const MIN_ADMIN_PASSWORD_LENGTH = 12;

function resetPasswordAllowed(password) {
    return typeof password === 'string' &&
        password.length >= MIN_ADMIN_PASSWORD_LENGTH &&
        passwordSchema.safeParse(password).success &&
        !SAMPLE_SEED_ADMIN_PASSWORDS.includes(password);
}

export async function resetAdminPassword(client, emailInput, password) {
    if (!resetPasswordAllowed(password)) {
        return { updated: false, reason: 'weak_password' };
    }
    const email = typeof emailInput === 'string' ? emailInput.trim().toLowerCase() : '';
    if (!email) {
        return { updated: false, reason: 'invalid_email' };
    }
    const { rows } = await client.query(`SELECT c.id
     FROM customers c
     WHERE lower(c.email) = $1
       AND EXISTS (
         SELECT 1 FROM customer_roles cr
         JOIN roles r ON r.id = cr.role_id
         WHERE cr.customer_id = c.id AND r.name = 'admin'
       )
     ORDER BY c.email = lower(c.email) DESC
     LIMIT 1`, [email]);
    const customerId = rows[0]?.id;
    if (!customerId) {
        return { updated: false, reason: 'admin_not_found' };
    }
    const passwordHash = await hashPassword(password);
    await client.query('UPDATE customers SET password_hash = $2 WHERE id = $1', [customerId, passwordHash]);
    await client.query("DELETE FROM sessions WHERE data->>'customerId' = $1", [customerId]);
    return { updated: true, reason: null };
}

async function main() {
    const email = process.env.ADMIN_RESET_EMAIL ?? process.env.SEED_ADMIN_EMAIL;
    const password = process.env.ADMIN_RESET_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD;
    if (!email || !password) {
        throw new Error('Set ADMIN_RESET_EMAIL (or SEED_ADMIN_EMAIL) and ADMIN_RESET_PASSWORD (or SEED_ADMIN_PASSWORD)');
    }
    if (!resetPasswordAllowed(password)) {
        throw new Error('ADMIN_RESET_PASSWORD does not meet the administrator password policy');
    }
    const client = new Client({
        connectionString: resolveDatabaseUrl(),
        application_name: 'erp-admin-password-reset',
    });
    await client.connect();
    try {
        await client.query('BEGIN');
        const result = await resetAdminPassword(client, email, password);
        if (!result.updated) {
            throw new Error(result.reason === 'admin_not_found'
                ? 'No administrator account matched the supplied email'
                : 'Administrator password reset was not applied');
        }
        await client.query('COMMIT');
        console.log('[admin-reset] administrator password updated; sessions revoked');
    }
    catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
    finally {
        await client.end();
    }
}

const invokedDirectly = process.argv[1] !== undefined &&
    import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
    main().catch((error) => {
        console.error(`[admin-reset] ${error instanceof Error ? error.message : String(error)}`);
        process.exitCode = 1;
    });
}
