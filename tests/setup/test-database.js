import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { env } from '../../src/config/env.js';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(HERE, '../../database/migrations');
const SEEDS_DIR = path.resolve(HERE, '../../database/seeds');
/**
 * Hard guard: the suite refuses to run unless it is pointed at a database whose
 * name clearly identifies it as a test database.
 */
export function assertIsolatedTestDatabase() {
    if (env.NODE_ENV !== 'test') {
        throw new Error(`Refusing to run integration tests with NODE_ENV=${env.NODE_ENV}`);
    }
    const url = env.TEST_DATABASE_URL;
    if (!url)
        throw new Error('TEST_DATABASE_URL is not configured');
    const databaseName = new URL(url).pathname.replace(/^\//, '');
    if (!/test/i.test(databaseName)) {
        throw new Error(`Refusing to reset "${databaseName}": the database name must contain "test"`);
    }
    return url;
}
async function sqlFiles(directory) {
    return (await readdir(directory)).filter((file) => file.endsWith('.sql')).sort();
}
/**
 * Recreates the test database schema from the real migration and seed files.
 * Never touches the development database.
 */
export async function resetTestDatabase() {
    const connectionString = assertIsolatedTestDatabase();
    const client = new pg.Client({ connectionString, application_name: 'erp-tests-setup' });
    await client.connect();
    try {
        await client.query('DROP SCHEMA IF EXISTS public CASCADE');
        await client.query('CREATE SCHEMA public');
        for (const file of await sqlFiles(MIGRATIONS_DIR)) {
            const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
            await client.query(sql);
        }
        for (const file of await sqlFiles(SEEDS_DIR)) {
            const sql = await readFile(path.join(SEEDS_DIR, file), 'utf8');
            await client.query(sql);
        }
    }
    finally {
        await client.end();
    }
}
