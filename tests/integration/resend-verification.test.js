import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { DEFAULT_PASSWORD, app, closeDatabase, createTestCustomer, uniqueEmail, } from '../setup/helpers.js';
import { resetTestDatabase } from '../setup/test-database.js';
import { env } from '../../src/config/env.js';
import { pool } from '../../src/config/db.js';
import { clearCapturedEmails, getLastCapturedEmail } from '../../src/utils/email.js';
beforeAll(async () => {
    await resetTestDatabase();
});
beforeEach(() => {
    clearCapturedEmails();
});
afterAll(async () => {
    await closeDatabase();
});
const RESEND_MESSAGE = 'If that address is waiting for verification, a new link has been sent.';
function tokenFromLatestEmail() {
    const email = getLastCapturedEmail();
    if (!email)
        throw new Error('No email was captured');
    const match = /[?&]token=([^&\s]+)/.exec(email.text);
    if (!match?.[1])
        throw new Error(`No token in captured email: ${email.text}`);
    return decodeURIComponent(match[1]);
}
async function signup(overrides = {}) {
    const email = overrides.email ?? uniqueEmail('resend');
    const response = await request(app)
        .post('/api/v1/auth/signup')
        .send({ name: 'Resend Tester', email, password: DEFAULT_PASSWORD, ...overrides });
    expect(response.status).toBe(202);
    // Signup never discloses account details, so the id comes from the database.
    const { rows } = await pool.query('SELECT id FROM customers WHERE email = $1', [email]);
    return { response, email, customerId: rows[0]?.id };
}
function resend(email) {
    return request(app).post('/api/v1/auth/resend-verification').send({ email });
}
function verify(token) {
    return request(app).post('/api/v1/auth/verify-email').send({ token });
}
describe('POST /auth/resend-verification', () => {
    it('sends a replacement link and retires the previous token', async () => {
        const { email } = await signup();
        const originalToken = tokenFromLatestEmail();
        clearCapturedEmails();
        const response = await resend(email);
        expect(response.status).toBe(200);
        expect(response.body).toEqual({ success: true, data: { message: RESEND_MESSAGE } });
        const delivered = getLastCapturedEmail();
        expect(delivered?.to).toBe(email);
        expect(delivered?.subject).toBe(`Verify your email for ${env.EMAIL_BRAND_NAME}`);
        const replacementToken = tokenFromLatestEmail();
        expect(delivered?.html).toContain(`/verify-email?token=${encodeURIComponent(replacementToken)}`);
        expect(replacementToken).not.toBe(originalToken);
        // The superseded link is dead the moment a replacement is issued.
        const superseded = await verify(originalToken);
        expect(superseded.status).toBe(400);
        expect(superseded.body.error.code).toBe('VALIDATION_ERROR');
        const verified = await verify(replacementToken);
        expect(verified.status).toBe(200);
        expect(verified.body.data).toEqual({ verified: true });
        // Verification activates the account, so the user can now sign in.
        const login = await request(app)
            .post('/api/v1/auth/login')
            .send({ email, password: DEFAULT_PASSWORD });
        expect(login.status).toBe(200);
    });
    it('recovers an account whose token has expired', async () => {
        const { email, customerId } = await signup();
        const expiredToken = tokenFromLatestEmail();
        await pool.query(`UPDATE email_verification_tokens
       SET expires_at = now() - interval '1 minute'
       WHERE customer_id = $1`, [customerId]);
        expect((await verify(expiredToken)).status).toBe(400);
        const response = await resend(email);
        expect(response.status).toBe(200);
        const freshToken = tokenFromLatestEmail();
        expect(freshToken).not.toBe(expiredToken);
        expect((await verify(freshToken)).status).toBe(200);
    });
    it('answers identically for unknown, active and disabled addresses without sending mail', async () => {
        const { email: pendingEmail } = await signup();
        const pending = await resend(pendingEmail);
        expect(pending.status).toBe(200);
        clearCapturedEmails();
        const unknown = await resend(uniqueEmail('unknown'));
        expect(unknown.status).toBe(200);
        expect(unknown.body).toEqual(pending.body);
        expect(getLastCapturedEmail()).toBeUndefined();
        const active = await createTestCustomer({ status: 'active' });
        const activeResponse = await resend(active.email);
        expect(activeResponse.status).toBe(200);
        expect(activeResponse.body).toEqual(pending.body);
        expect(getLastCapturedEmail()).toBeUndefined();
        const tokensForActive = await pool.query('SELECT count(*)::int AS count FROM email_verification_tokens WHERE customer_id = $1', [active.id]);
        expect(tokensForActive.rows[0]?.count).toBe(0);
        const disabled = await createTestCustomer({ status: 'disabled' });
        const disabledResponse = await resend(disabled.email);
        expect(disabledResponse.status).toBe(200);
        expect(disabledResponse.body).toEqual(pending.body);
        expect(getLastCapturedEmail()).toBeUndefined();
    });
    it('does not leak the reason through headers or body', async () => {
        const pending = await resend((await signup()).email);
        const unknown = await resend(uniqueEmail('unknown'));
        expect(Object.keys(unknown.body)).toEqual(Object.keys(pending.body));
        expect(unknown.body).toEqual(pending.body);
        expect(unknown.headers['content-type']).toBe(pending.headers['content-type']);
    });
    it('limits one verification email per address per minute, independently of other addresses', async () => {
        const { email } = await signup();
        const first = await resend(email);
        expect(first.status).toBe(200);
        expect(first.headers['x-ratelimit-limit']).toBe('1');
        expect(first.headers['x-ratelimit-remaining']).toBe('0');
        clearCapturedEmails();
        const second = await resend(email);
        expect(second.status).toBe(429);
        expect(second.body.error.code).toBe('RATE_LIMITED');
        expect(Number(second.headers['retry-after'])).toBeGreaterThan(0);
        // Nothing is sent when the throttle fires.
        expect(getLastCapturedEmail()).toBeUndefined();
        // The bucket is keyed on the normalised address, so casing and padding
        // cannot be used to buy a second send.
        const disguised = await resend(`  ${email.toUpperCase()}  `);
        expect(disguised.status).toBe(429);
        // A different address has its own budget.
        const other = await signup();
        const otherResponse = await resend(other.email);
        expect(otherResponse.status).toBe(200);
        expect(getLastCapturedEmail()?.to).toBe(other.email);
    });
    it('validates the payload', async () => {
        const missing = await request(app).post('/api/v1/auth/resend-verification').send({});
        expect(missing.status).toBe(400);
        expect(missing.body.error.code).toBe('VALIDATION_ERROR');
        const malformed = await resend('not-an-email');
        expect(malformed.status).toBe(400);
        expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
        const extraField = await request(app)
            .post('/api/v1/auth/resend-verification')
            .send({ email: uniqueEmail('strict'), name: 'nope' });
        expect(extraField.status).toBe(400);
        expect(extraField.body.error.code).toBe('VALIDATION_ERROR');
        expect(getLastCapturedEmail()).toBeUndefined();
    });
    it('does not require a session or a CSRF token', async () => {
        const { email } = await signup();
        // No cookie, no x-csrf-token header: a pending user cannot authenticate.
        const response = await request(app)
            .post('/api/v1/auth/resend-verification')
            .send({ email });
        expect(response.status).toBe(200);
        expect(response.headers['set-cookie']).toBeUndefined();
    });
});
