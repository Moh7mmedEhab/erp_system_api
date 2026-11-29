import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { env, resolveDatabaseUrl } from '../src/config/env.js';
const { Client } = pg;
const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');
function databaseName(connectionString) {
    try {
        return new URL(connectionString).pathname.replace(/^\//, '');
    }
    catch {
        return '';
    }
}
/**
 * Destructive setup is only allowed against a database whose name clearly
 * identifies it as a test database, unless an operator explicitly opts in.
 */
function assertResetIsSafe(connectionString) {
    const name = databaseName(connectionString);
    const explicitlyAllowed = process.env.ALLOW_DB_RESET === 'true';
    if (!explicitlyAllowed && !/test/i.test(name)) {
        throw new Error(`Refusing to reset database "${name}": name does not contain "test". ` +
            'Set ALLOW_DB_RESET=true only if you are certain.');
    }
}
async function main() {
    const reset = process.argv.includes('--reset');
    const connectionString = resolveDatabaseUrl();
    const client = new Client({ connectionString, application_name: 'erp-migrate' });
    await client.connect();
    try {
        if (reset) {
            assertResetIsSafe(connectionString);
            console.log('[migrate] dropping schema public (reset)');
            await client.query('DROP SCHEMA IF EXISTS public CASCADE');
            await client.query('CREATE SCHEMA public');
        }
        await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name       text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
        const applied = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((row) => row.name));
        const files = (await readdir(MIGRATIONS_DIR))
            .filter((file) => file.endsWith('.sql'))
            .sort();
        let count = 0;
        for (const file of files) {
            if (applied.has(file))
                continue;
            const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
            console.log(`[migrate] applying ${file}`);
            try {
                await client.query('BEGIN');
                await client.query(sql);
                await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
                await client.query('COMMIT');
                count += 1;
            }
            catch (error) {
                await client.query('ROLLBACK');
                throw new Error(`Migration ${file} failed: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
        console.log(count === 0
            ? '[migrate] database is up to date'
            : `[migrate] applied ${count} migration(s) to ${databaseName(connectionString)}`);
        void env;
    }
    finally {
        await client.end();
    }
}
main().catch((error) => {
    console.error(`[migrate] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
});
