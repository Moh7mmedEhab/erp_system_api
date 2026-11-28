import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { resolveDatabaseUrl } from '../src/config/env.js';
import { hashPassword } from '../src/utils/password.js';

const { Client } = pg;
const SEEDS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'seeds');

async function seedAdmin(client: pg.Client): Promise<void> {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  const name = process.env.SEED_ADMIN_NAME ?? 'System Administrator';

  if (!email || !password) {
    console.log('[seed] SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD not set; skipping admin user');
    return;
  }

  const passwordHash = await hashPassword(password);
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO customers (name, email, password_hash, status, email_verified_at)
     VALUES ($1, $2, $3, 'active', now())
     ON CONFLICT (email) DO UPDATE
       SET password_hash = EXCLUDED.password_hash,
           status = 'active',
           email_verified_at = COALESCE(customers.email_verified_at, now())
     RETURNING id`,
    [name, email.toLowerCase(), passwordHash],
  );

  const customerId = rows[0]?.id;
  if (!customerId) throw new Error('Failed to upsert seed admin user');

  await client.query(
    `INSERT INTO customer_roles (customer_id, role_id)
     SELECT $1, id FROM roles WHERE name = 'admin'
     ON CONFLICT DO NOTHING`,
    [customerId],
  );

  console.log(`[seed] admin user ready: ${email}`);
}

async function main(): Promise<void> {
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
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }

    await seedAdmin(client);
    console.log('[seed] done');
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(`[seed] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
