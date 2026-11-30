import pg from 'pg';
import { env, resolveDatabaseUrl } from './env.js';
const { Pool } = pg;
/**
 * NUMERIC/DECIMAL columns are returned as strings by `pg` on purpose: money must
 * never be parsed into a JavaScript float. Repositories return these strings and
 * the service layer does arithmetic with decimal.js.
 */
const INT8_OID = 20;
const NUMERIC_OID = 1700;
const DATE_OID = 1082;
pg.types.setTypeParser(INT8_OID, (value) => Number.parseInt(value, 10));
pg.types.setTypeParser(NUMERIC_OID, (value) => value);
// DATE columns stay as 'YYYY-MM-DD' strings: converting them to Date would
// introduce timezone drift for calendar dates.
pg.types.setTypeParser(DATE_OID, (value) => value);
const connectionString = resolveDatabaseUrl();
const isLocalDb = /@(localhost|127\.0\.0\.1|postgres)(:|\/|$)/i.test(connectionString);
const hasExplicitSslMode = /[?&]sslmode=/i.test(connectionString);

export const pool = new Pool({
    connectionString,
    ...(env.NODE_ENV === 'production' && !isLocalDb && !hasExplicitSslMode
        ? { ssl: { rejectUnauthorized: true } }
        : {}),
    max: env.NODE_ENV === 'test' ? 5 : 20,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: 'erp-system-api',
});
pool.on('error', (error) => {
    // Idle client errors must not crash the process.
    console.error('[db] unexpected idle client error', { message: error.message });
});
export async function withTransaction(fn) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
    }
    catch (error) {
        try {
            await client.query('ROLLBACK');
        }
        catch (rollbackError) {
            console.error('[db] rollback failed', {
                message: rollbackError instanceof Error ? rollbackError.message : 'unknown',
            });
        }
        throw error;
    }
    finally {
        client.release();
    }
}
export async function checkDatabaseConnection() {
    await pool.query('SELECT 1');
}
export async function closePool() {
    await pool.end();
}
