import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { env } from '../../src/config/env.js';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(HERE, '../../database/migrations');
const SEEDS_DIR = path.resolve(HERE, '../../database/seeds');
/**
 * Hard guard: the suite refuses to reset a database unless it is test-named and
 * local, or remote resets are explicitly opted into for an isolated test DB.
 */
export function assertIsolatedTestDatabase(options = {}) {
    return assertTestDatabaseTarget({
        nodeEnv: options.nodeEnv ?? env.NODE_ENV,
        url: options.url ?? env.TEST_DATABASE_URL,
        allowRemote: options.allowRemote ?? (process.env.ALLOW_REMOTE_TEST_DATABASE_RESET === 'true'),
    });
}
function assertTestDatabaseTarget({ nodeEnv, url, allowRemote = false }) {
    if (nodeEnv !== 'test') {
        throw new Error(`Refusing to run integration tests with NODE_ENV=${nodeEnv}`);
    }
    if (!url)
        throw new Error('TEST_DATABASE_URL is not configured');
    const databaseUrl = new URL(url);
    const databaseName = databaseUrl.pathname.replace(/^\//, '');
    if (!/test/i.test(databaseName)) {
        throw new Error(`Refusing to reset "${databaseName}": the database name must contain "test"`);
    }
    const localHosts = new Set(['', 'localhost', '127.0.0.1', '::1', '[::1]']);
    if (!allowRemote && !localHosts.has(databaseUrl.hostname.toLowerCase())) {
        throw new Error('Refusing to reset a non-local test database without explicit opt-in');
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
