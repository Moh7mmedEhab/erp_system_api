import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { DEFAULT_PASSWORD, app, closeDatabase, createTestCustomer, loginAs, uniqueEmail, } from '../setup/helpers.js';
import { resetTestDatabase } from '../setup/test-database.js';
import { pool } from '../../src/config/db.js';
import { PostgresRateLimitStore } from '../../src/middlewares/postgres-rate-limit-store.js';
import { hashOpaqueToken } from '../../src/utils/tokens.js';
import { removeStoredImage, uploadDirectory } from '../../src/middlewares/upload.middleware.js';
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
/** Tokens are only delivered by email/log, never by the HTTP response. */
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
    const email = overrides.email ?? uniqueEmail('signup');
    const response = await request(app)
        .post('/api/v1/auth/signup')
        .send({ name: 'Test Customer', email, password: DEFAULT_PASSWORD, ...overrides });
    return { response, email };
}
async function signupAndVerify() {
    const { response, email } = await signup();
    expect(response.status).toBe(202);
    const token = tokenFromLatestEmail();
    const verified = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ token });
    expect(verified.status).toBe(200);
    return { email, password: DEFAULT_PASSWORD };
}
function extractSessionId(setCookieHeader) {
    const match = /erp\.sid=([^;]+)/.exec(setCookieHeader);
    if (!match?.[1])
        throw new Error(`No session cookie in: ${setCookieHeader}`);
    const raw = decodeURIComponent(match[1]);
    const withoutPrefix = raw.startsWith('s:') ? raw.slice(2) : raw;
    return withoutPrefix.split('.')[0] ?? '';
}
describe('POST /auth/signup', () => {
    it('accepts signup without disclosing account details in the response', async () => {
        const { response } = await signup({ name: 'New Person' });
        expect(response.status).toBe(202);
        expect(response.body.success).toBe(true);
        expect(response.body.data).toEqual({
            message: 'If signup is available, verification instructions will be sent.',
        });
        expect(JSON.stringify(response.body)).not.toContain(tokenFromLatestEmail());
    });
    it('normalizes the email to lowercase', async () => {
        const email = uniqueEmail('Case').toUpperCase();
        const { response } = await signup({ email });
        expect(response.status).toBe(202);
        const stored = await pool.query('SELECT email FROM customers WHERE email = $1', [email.toLowerCase()]);
        expect(stored.rows[0]?.email).toBe(email.toLowerCase());
    });
    it('does not disclose whether an email is already registered', async () => {
        const { email } = await signup();
        const duplicate = await signup({ email });
        const fresh = await signup({ email: uniqueEmail('fresh-signup') });

        expect(duplicate.response.status).toBe(fresh.response.status);
        expect(duplicate.response.body).toEqual(fresh.response.body);
        const count = await pool.query('SELECT count(*)::int AS total FROM customers WHERE email = $1', [email]);
        expect(count.rows[0]?.total).toBe(1);
    });
    it('rejects invalid payloads with 400 and field details', async () => {
        const response = await request(app).post('/api/v1/auth/signup').send({
            name: 'A',
            email: 'not-an-email',
            password: 'weak',
        });
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
        const paths = response.body.error.details.map((d) => d.path);
        expect(paths).toEqual(expect.arrayContaining(['name', 'email', 'password']));
    });
    it('cannot be used to self-assign a privileged role (mass assignment)', async () => {
        const { response } = await signup({ roles: ['admin'], status: 'active' });
        // Unknown/privileged keys are rejected outright.
        expect(response.status).toBe(400);
    });
});
describe('email verification', () => {
    it('activates the account and allows login', async () => {
        const { email } = await signup();
        const token = tokenFromLatestEmail();
        const verified = await request(app).post('/api/v1/auth/verify-email').send({ token });
        expect(verified.status).toBe(200);
        expect(verified.body.data.verified).toBe(true);
        const login = await request(app)
            .post('/api/v1/auth/login')
            .send({ email, password: DEFAULT_PASSWORD });
        expect(login.status).toBe(200);
        expect(login.body.data.customer.status).toBe('active');
    });
    it('rejects a reused token', async () => {
        await signup();
        const token = tokenFromLatestEmail();
        await request(app).post('/api/v1/auth/verify-email').send({ token });
        const reused = await request(app).post('/api/v1/auth/verify-email').send({ token });
        expect(reused.status).toBe(400);
        expect(reused.body.error.code).toBe('VALIDATION_ERROR');
    });
    it('rejects an expired token', async () => {
        const { response, email } = await signup();
        expect(response.status).toBe(202);
        const { rows } = await pool.query('SELECT id FROM customers WHERE email = $1', [email]);
        const customerId = rows[0]?.id;
        expect(customerId).toBeTruthy();
        const expiredToken = 'expired-token-value-for-tests-123456';
        await pool.query(`INSERT INTO email_verification_tokens (customer_id, token_hash, expires_at)
       VALUES ($1, $2, now() - interval '1 minute')`, [customerId, hashOpaqueToken(expiredToken)]);
        const result = await request(app)
            .post('/api/v1/auth/verify-email')
            .send({ token: expiredToken });
        expect(result.status).toBe(400);
    });
    it('rejects a token that was never issued', async () => {
        const result = await request(app)
            .post('/api/v1/auth/verify-email')
            .send({ token: 'this-token-was-never-issued-000000' });
        expect(result.status).toBe(400);
    });
});
describe('POST /auth/login', () => {
    it('creates a persistent PostgreSQL session', async () => {
        const user = await signupAndVerify();
        const response = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: user.email, password: user.password });
        expect(response.status).toBe(200);
        expect(response.body.data.csrf_token).toBeTypeOf('string');
        expect(response.body.data.customer).not.toHaveProperty('password_hash');
        const setCookie = response.headers['set-cookie'];
        const sessionId = extractSessionId(setCookie[0] ?? '');
        expect(sessionId.length).toBeGreaterThan(10);
        // The raw session id must never be stored, only its hash.
        const rawRow = await pool.query('SELECT 1 FROM sessions WHERE sid_hash = $1', [sessionId]);
        expect(rawRow.rowCount).toBe(0);
        const hashedRow = await pool.query('SELECT data FROM sessions WHERE sid_hash = $1', [hashOpaqueToken(sessionId)]);
        expect(hashedRow.rowCount).toBe(1);
        expect(hashedRow.rows[0]?.data.customerId).toBe(response.body.data.customer.id);
    });
    it('regenerates an existing valid session id on login (session fixation defence)', async () => {
        const user = await signupAndVerify();
        const firstLogin = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: user.email, password: user.password });
        expect(firstLogin.status).toBe(200);
        const firstCookie = firstLogin.headers['set-cookie']?.[0];
        expect(firstCookie).toBeTypeOf('string');
        const firstSessionId = extractSessionId(firstCookie ?? '');

        const secondLogin = await request(app)
            .post('/api/v1/auth/login')
            .set('Cookie', (firstCookie ?? '').split(';')[0] ?? '')
            .send({ email: user.email, password: user.password });

        expect(secondLogin.status).toBe(200);
        const secondCookie = secondLogin.headers['set-cookie']?.[0];
        expect(secondCookie).toBeTypeOf('string');
        expect(extractSessionId(secondCookie ?? '')).not.toBe(firstSessionId);
    });
    it('rejects a wrong password with 401 and records the failure', async () => {
        const user = await signupAndVerify();
        const response = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: user.email, password: 'Wr0ngPassword' });
        expect(response.status).toBe(401);
        const audit = await pool.query('SELECT success, failure_reason FROM login_audit_logs WHERE attempted_email = $1 ORDER BY created_at DESC LIMIT 1', [user.email]);
        expect(audit.rows[0]).toMatchObject({ success: false, failure_reason: 'wrong_password' });
    });
    it('does not disclose that an account is unverified', async () => {
        const { email } = await signup();
        const response = await request(app)
            .post('/api/v1/auth/login')
            .send({ email, password: DEFAULT_PASSWORD });
        expect(response.status).toBe(401);
        expect(response.body.error.message).toBe('Invalid email or password');
    });
    it('does not disclose that an account is disabled', async () => {
        const user = await createTestCustomer({ status: 'disabled' });
        const response = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: user.email, password: user.password });
        expect(response.status).toBe(401);
        expect(response.body.error.message).toBe('Invalid email or password');
    });
    it('does not reveal whether an email exists', async () => {
        const user = await signupAndVerify();
        const knownEmail = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: user.email, password: 'AnyPassword1' });
        const response = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: uniqueEmail('ghost'), password: 'AnyPassword1' });
        expect(response.status).toBe(401);
        expect(response.body).toEqual(knownEmail.body);
    });
});
describe('session lifecycle', () => {
    it('rejects protected routes without a session', async () => {
        const response = await request(app).get('/api/v1/auth/me');
        expect(response.status).toBe(401);
    });
    it('returns the authenticated account', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const response = await session.agent.get('/api/v1/auth/me');
        expect(response.status).toBe(200);
        expect(response.body.data.id).toBe(session.customerId);
        expect(response.body.data.permissions).toEqual([]);
    });
    it('exposes the session CSRF token for clients that lost it', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const first = await session.agent.get('/api/v1/auth/csrf');
        expect(first.status).toBe(200);
        expect(first.body.data.csrf_token).toBeTypeOf('string');
        expect(first.body.data.csrf_token).toBe(session.csrfToken);
        // Reading the token is idempotent and does not rotate it mid-session.
        const second = await session.agent.get('/api/v1/auth/csrf');
        expect(second.body.data.csrf_token).toBe(first.body.data.csrf_token);
        // The returned token is accepted on a state-changing request.
        const update = await session.agent
            .patch('/api/v1/customers/me/profile')
            .set('x-csrf-token', second.body.data.csrf_token)
            .send({ name: 'CSRF Reader' });
        expect(update.status).toBe(200);
    });
    it('rejects unauthenticated CSRF token requests', async () => {
        const response = await request(app).get('/api/v1/auth/csrf');
        expect(response.status).toBe(401);
    });
    it('destroys the session on logout', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const logout = await session.agent
            .post('/api/v1/auth/logout')
            .set('x-csrf-token', session.csrfToken);
        expect(logout.status).toBe(204);
        const me = await session.agent.get('/api/v1/auth/me');
        expect(me.status).toBe(401);
        const sessions = await pool.query(`SELECT 1 FROM sessions WHERE data->>'customerId' = $1`, [session.customerId]);
        expect(sessions.rowCount).toBe(0);
    });
    it('requires a CSRF token for state-changing authenticated requests', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const withoutToken = await session.agent
            .patch('/api/v1/customers/me/profile')
            .send({ name: 'No CSRF' });
        expect(withoutToken.status).toBe(403);
        expect(withoutToken.body.error.code).toBe('CSRF_FAILED');
        const withToken = await session.agent
            .patch('/api/v1/customers/me/profile')
            .set('x-csrf-token', session.csrfToken)
            .send({ name: 'With CSRF' });
        expect(withToken.status).toBe(200);
        expect(withToken.body.data.name).toBe('With CSRF');
    });
    it('rejects a session whose account has been disabled', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        await pool.query(`UPDATE customers SET status = 'disabled' WHERE id = $1`, [session.customerId]);
        const response = await session.agent.get('/api/v1/auth/me');
        expect(response.status).toBe(401);
    });
});
describe('profile updates', () => {
    it('cannot modify privileged fields', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const response = await session.agent
            .patch('/api/v1/customers/me/profile')
            .set('x-csrf-token', session.csrfToken)
            .send({ name: 'Hacker', status: 'active', roles: ['admin'], password_hash: 'x' });
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });
});
describe('profile image upload', () => {
    // Only the 8-byte PNG signature is inspected, so a padded header is enough.
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const validPng = Buffer.concat([pngSignature, Buffer.alloc(64, 0)]);
    it('stores a valid PNG and returns its public path', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const response = await session.agent
            .patch('/api/v1/customers/me/profile')
            .set('x-csrf-token', session.csrfToken)
            .attach('profile_image', validPng, { filename: 'avatar.png', contentType: 'image/png' });
        expect(response.status).toBe(200);
        const profileImage = response.body.data.profileImage;
        expect(profileImage).toMatch(/^\/uploads\/test-profile-images\/[0-9a-f-]+\.png$/);
        const me = await session.agent.get('/api/v1/customers/me');
        expect(me.body.data.profileImage).toBe(profileImage);
        removeStoredImage(profileImage);
    });
    it('rejects a file whose bytes are not the declared image type', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const response = await session.agent
            .patch('/api/v1/customers/me/profile')
            .set('x-csrf-token', session.csrfToken)
            .attach('profile_image', Buffer.from('this is definitely not a png'), {
            filename: 'fake.png',
            contentType: 'image/png',
        });
        expect(response.status).toBe(415);
        expect(response.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
        expect(response.body.error.message).toMatch(/not a valid image/i);
        const me = await session.agent.get('/api/v1/customers/me');
        expect(me.body.data.profileImage).toBeNull();
    });
    it('rejects a disallowed MIME type', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const response = await session.agent
            .patch('/api/v1/customers/me/profile')
            .set('x-csrf-token', session.csrfToken)
            .attach('profile_image', Buffer.from('plain text'), {
            filename: 'notes.txt',
            contentType: 'text/plain',
        });
        expect(response.status).toBe(415);
        expect(response.body.error.message).toMatch(/only jpeg, png or webp/i);
    });
    it('rejects an empty profile update', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const response = await session.agent
            .patch('/api/v1/customers/me/profile')
            .set('x-csrf-token', session.csrfToken)
            .send({});
        expect(response.status).toBe(400);
        expect(response.body.error.message).toMatch(/profile_image/i);
    });
    it('removes the uploaded file when a later field fails validation', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const before = readdirSync(uploadDirectory);
        const response = await session.agent
            .patch('/api/v1/customers/me/profile')
            .set('x-csrf-token', session.csrfToken)
            .field('unexpected', 'value')
            .attach('profile_image', validPng, {
            filename: 'avatar.png',
            contentType: 'image/png',
        });
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
        const leftover = readdirSync(uploadDirectory).filter((file) => !before.includes(file));
        expect(leftover).toEqual([]);
    });
});
describe('shared authentication rate limits', () => {
    it('shares a counter across independent PostgreSQL store instances', async () => {
        const key = `auth:login:${uniqueEmail('rate-limit')}`;
        const keyHash = createHash('sha256').update(key).digest('hex');
        const firstStore = new PostgresRateLimitStore(pool);
        const secondStore = new PostgresRateLimitStore(pool);

        try {
            await expect(firstStore.consume(key, 60_000)).resolves.toMatchObject({ hits: 1 });
            await expect(secondStore.consume(key, 60_000)).resolves.toMatchObject({ hits: 2 });
        }
        finally {
            await pool.query('DELETE FROM rate_limit_buckets WHERE bucket_hash = $1', [keyHash]);
        }
    });
});
describe('password reset', () => {
    it('completes the full reset flow and revokes sessions', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const forgot = await request(app)
            .post('/api/v1/auth/forgot-password')
            .send({ email: user.email });
        expect(forgot.status).toBe(200);
        expect(forgot.body.data).not.toHaveProperty('dev_reset_token');
        const token = tokenFromLatestEmail();
        expect(token).toBeTypeOf('string');
        expect(JSON.stringify(forgot.body)).not.toContain(token);
        const verify = await request(app)
            .post('/api/v1/auth/forgot-password/verify')
            .send({ token });
        expect(verify.status).toBe(200);
        expect(verify.body.data.valid).toBe(true);
        expect(verify.body.data.email).toContain('*');
        const newPassword = 'N3wPasswordValue!';
        const reset = await request(app)
            .post('/api/v1/auth/reset-password')
            .send({ token, password: newPassword });
        expect(reset.status).toBe(200);
        // Existing session is revoked.
        const me = await session.agent.get('/api/v1/auth/me');
        expect(me.status).toBe(401);
        // Old password no longer works, the new one does.
        const oldLogin = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: user.email, password: user.password });
        expect(oldLogin.status).toBe(401);
        const newLogin = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: user.email, password: newPassword });
        expect(newLogin.status).toBe(200);
        // Token is single-use.
        const reuse = await request(app)
            .post('/api/v1/auth/reset-password')
            .send({ token, password: 'AnotherPassword1!' });
        expect(reuse.status).toBe(400);
    });
    it('returns the same response for unknown emails (no enumeration)', async () => {
        const response = await request(app)
            .post('/api/v1/auth/forgot-password')
            .send({ email: uniqueEmail('unknown') });
        expect(response.status).toBe(200);
        expect(response.body.data).not.toHaveProperty('dev_reset_token');
        expect(response.body.data.message).toMatch(/if an account/i);
        // No email is produced for an address that does not exist.
        expect(getLastCapturedEmail()).toBeUndefined();
    });
    it('invalidates previously issued reset tokens', async () => {
        const user = await signupAndVerify();
        await request(app).post('/api/v1/auth/forgot-password').send({ email: user.email });
        const firstToken = tokenFromLatestEmail();
        await request(app).post('/api/v1/auth/forgot-password').send({ email: user.email });
        const secondToken = tokenFromLatestEmail();
        const firstVerify = await request(app)
            .post('/api/v1/auth/forgot-password/verify')
            .send({ token: firstToken });
        expect(firstVerify.status).toBe(400);
        const secondVerify = await request(app)
            .post('/api/v1/auth/forgot-password/verify')
            .send({ token: secondToken });
        expect(secondVerify.status).toBe(200);
    });
});
describe('password change', () => {
    it('requires the current password and revokes all sessions', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const wrong = await session.agent
            .post('/api/v1/auth/change-password')
            .set('x-csrf-token', session.csrfToken)
            .send({ current_password: 'Wr0ngPassword1', new_password: 'N3wPasswordValue!' });
        expect(wrong.status).toBe(400);
        const changed = await session.agent
            .post('/api/v1/auth/change-password')
            .set('x-csrf-token', session.csrfToken)
            .send({ current_password: user.password, new_password: 'N3wPasswordValue!' });
        expect(changed.status).toBe(200);
        const me = await session.agent.get('/api/v1/auth/me');
        expect(me.status).toBe(401);
        const newLogin = await request(app)
            .post('/api/v1/auth/login')
            .send({ email: user.email, password: 'N3wPasswordValue!' });
        expect(newLogin.status).toBe(200);
    });
    it('rejects reusing the same password', async () => {
        const user = await signupAndVerify();
        const session = await loginAs(user.email, user.password);
        const response = await session.agent
            .post('/api/v1/auth/change-password')
            .set('x-csrf-token', session.csrfToken)
            .send({ current_password: user.password, new_password: user.password });
        expect(response.status).toBe(400);
    });
});
