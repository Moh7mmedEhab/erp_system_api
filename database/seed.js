import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pg from 'pg';
import { productionSeedAdminIssues, resolveDatabaseUrl } from '../src/config/env.js';
import { hashPassword } from '../src/utils/password.js';
const { Client } = pg;
const SEEDS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'seeds');
/**
 * Defense in depth: environment validation already rejects these values in
 * production, but the seed must never create a guessable bootstrap account if
 * it is invoked in an unusual way.
 */
export function assertProductionAdminCredentials(email, password) {
    if (process.env.NODE_ENV !== 'production')
        return;
    const issues = productionSeedAdminIssues(email, password);
    if (issues.length > 0) {
        throw new Error(`Refusing to seed a production administrator: ${issues
            .map((issue) => issue.message)
            .join('; ')}`);
    }
}
export async function seedAdmin(client) {
    const email = process.env.SEED_ADMIN_EMAIL;
    const password = process.env.SEED_ADMIN_PASSWORD;
    const name = process.env.SEED_ADMIN_NAME ?? 'System Administrator';
    if (!email || !password) {
        console.log('[seed] SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD not set; skipping admin user');
        return;
    }
    assertProductionAdminCredentials(email, password);
    const passwordHash = await hashPassword(password);
    /**
     * The configured credentials are authoritative: re-seeding re-applies the
     * name and password hash so the bootstrap administrator never drifts away
     * from SEED_ADMIN_*. Verification is preserved once granted, and the
     * account is re-activated because a seeded admin must be able to log in.
     */
    const { rows } = await client.query(`INSERT INTO customers (name, email, password_hash, status, email_verified_at)
     VALUES ($1, $2, $3, 'active', now())
     ON CONFLICT (email) DO UPDATE
       SET name = EXCLUDED.name,
           password_hash = EXCLUDED.password_hash,
           status = 'active',
           email_verified_at = COALESCE(customers.email_verified_at, now())
     RETURNING id`, [name, email.toLowerCase(), passwordHash]);
    const customerId = rows[0]?.id;
    if (!customerId)
        throw new Error('Failed to upsert seed admin user');
    await client.query(`INSERT INTO customer_roles (customer_id, role_id)
     SELECT $1, id FROM roles WHERE name = 'admin'
     ON CONFLICT DO NOTHING`, [customerId]);
    console.log(`[seed] admin user ready: ${email}`);
}
async function main() {
    const client = new Client({
        connectionString: resolveDatabaseUrl(),
        application_name: 'erp-seed',
    });
    await client.connect();
    try {
        const files = (await readdir(SEEDS_DIR))
            .filter((file) => file.endsWith('.sql'))
            .sort();
        for (const file of files) {
            const sql = await readFile(path.join(SEEDS_DIR, file), 'utf8');
            console.log(`[seed] running ${file}`);
            await client.query('BEGIN');
            try {
                await client.query(sql);
                await client.query('COMMIT');
            }
            catch (error) {
                await client.query('ROLLBACK');
                throw error;
            }
        }
        await seedAdmin(client);
        console.log('[seed] done');
    }
    finally {
        await client.end();
    }
}
// Importing this module (for tests) must not run the seed.
const invokedDirectly = process.argv[1] !== undefined &&
    import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
    main().catch((error) => {
        console.error(`[seed] ${error instanceof Error ? error.message : String(error)}`);
        process.exit(1);
    });
}
