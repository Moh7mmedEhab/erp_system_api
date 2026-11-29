import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createHash } from 'node:crypto';

process.env.TRUST_PROXY = '1';
process.env.AUTH_RATE_LIMIT_MAX = '2';

const { app, closeDatabase, createTestCustomer, uniqueEmail } = await import('../setup/helpers.js');
const { pool } = await import('../../src/config/db.js');
const { resetTestDatabase } = await import('../setup/test-database.js');

beforeAll(async () => {
    await resetTestDatabase();
});

afterAll(async () => {
    await closeDatabase();
});

async function attemptLogin(email, forwardedFor) {
    return request(app)
        .post('/api/v1/auth/login')
        .set('X-Forwarded-For', forwardedFor)
        .send({ email, password: 'WrongPassword1' });
}

describe('PostgreSQL login rate limiting', () => {
    it('keys by trusted client IP and normalized email, not spoofable prefixes', async () => {
        expect(app.get('trust proxy')).toBe(1);
        const email = `Absent-${uniqueEmail('limit')}`;
        const first = await attemptLogin(email, '203.0.113.9, 198.51.100.21');
        const second = await attemptLogin(`  ${email.toLowerCase()}  `, '192.0.2.44, 198.51.100.21');
        const blocked = await attemptLogin(email, '192.0.2.45, 198.51.100.21');
        const separateIp = await attemptLogin(email, '203.0.113.9, 198.51.100.22');

        expect(first.status).toBe(401);
        expect(second.status).toBe(401);
        expect(blocked.status).toBe(429);
        expect(separateIp.status).toBe(401);

        const stored = await pool.query(
            'SELECT key_hash, hit_count FROM rate_limit_buckets ORDER BY key_hash',
        );
        expect(stored.rows.length).toBeGreaterThan(0);
        expect(stored.rows.every((row) => /^[a-f0-9]{64}$/.test(row.key_hash))).toBe(true);
        expect(stored.rows.every((row) => Number.isInteger(row.hit_count))).toBe(true);
    });

    it('isolates different email addresses from the same IP', async () => {
        const ip = '203.0.113.10';
        const limitedEmail = uniqueEmail('limited');
        const otherEmail = uniqueEmail('other');

        expect((await attemptLogin(limitedEmail, ip)).status).toBe(401);
        expect((await attemptLogin(limitedEmail, ip)).status).toBe(401);
        expect((await attemptLogin(otherEmail, ip)).status).toBe(401);
        expect((await attemptLogin(limitedEmail, ip)).status).toBe(429);
    });

    it('does not count successful logins', async () => {
        const customer = await createTestCustomer();
        const forwardedFor = '203.0.113.11';
        const login = () => request(app)
            .post('/api/v1/auth/login')
            .set('X-Forwarded-For', forwardedFor)
            .send({ email: customer.email, password: customer.password });

        expect((await login()).status).toBe(200);
        expect((await login()).status).toBe(200);
        expect((await login()).status).toBe(200);

        const keyHash = createHash('sha256')
            .update(`auth:login:${forwardedFor}:${customer.email}`)
            .digest('hex');
        const bucket = await pool.query(
            'SELECT hit_count FROM rate_limit_buckets WHERE key_hash = $1',
            [keyHash],
        );
        expect(bucket.rows[0]?.hit_count ?? 0).toBe(0);
    });
});
