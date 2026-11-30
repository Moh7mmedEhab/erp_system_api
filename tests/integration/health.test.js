import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request, { Test } from 'supertest';
import { app, closeDatabase, createAdminSession } from '../setup/helpers.js';
import { resetTestDatabase } from '../setup/test-database.js';
beforeAll(async () => {
    // This file exercises the session store, so the schema must exist even when
    // the file runs first (or alone).
    await resetTestDatabase();
});
afterAll(async () => {
    await closeDatabase();
});
describe('health check', () => {
    it('reports liveness without leaking internal details', async () => {
        const response = await request(app).get('/health');
        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            success: true,
            data: { status: 'ok' },
        });
    });
});
describe('detailed health check', () => {
    it('requires authentication for detailed health check', async () => {
        const response = await request(app).get('/health/detailed');
        expect(response.status).toBe(401);
    });
    it('reports liveness and active database connectivity for authorized administrators', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent.get('/health/detailed');
        expect(response.status).toBe(200);
        expect(response.body.success).toBe(true);
        expect(response.body.data.status).toBe('ok');
        expect(response.body.data.database).toBe('connected');
        expect(typeof response.body.data.uptime).toBe('number');
    });
});
describe('API response security', () => {
    it('marks API responses as non-cacheable', async () => {
        const response = await request(app).get('/api/v1/auth/me');

        expect(response.status).toBe(401);
        expect(response.headers['cache-control']).toBe('no-store');
    });
    it('returns 405 for unsupported HTTP methods', async () => {
        const response = await new Test(app, 'PROPFIND', '/api/v1/auth/me');

        expect(response.status).toBe(405);
        expect(response.headers.allow).toContain('OPTIONS');
        expect(response.body.error.code).toBe('METHOD_NOT_ALLOWED');
    });
    it('rejects disallowed CORS origins without turning them into server errors', async () => {
        const response = await request(app)
            .get('/api/v1/auth/me')
            .set('Origin', 'https://untrusted.example');

        expect(response.status).toBe(401);
        expect(response.headers['access-control-allow-origin']).toBeUndefined();
        expect(response.headers['cache-control']).toBe('no-store');
    });
    it('allows an exactly configured CORS origin', async () => {
        const response = await request(app)
            .get('/api/v1/auth/me')
            .set('Origin', 'http://localhost:3000');

        expect(response.status).toBe(401);
        expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000');
        expect(response.headers['access-control-allow-credentials']).toBe('true');
    });
    it('answers a disallowed origin preflight without CORS permission or a server error', async () => {
        const response = await request(app)
            .options('/api/v1/auth/login')
            .set('Origin', 'https://untrusted.example')
            .set('Access-Control-Request-Method', 'POST');

        expect(response.status).toBe(204);
        expect(response.headers['access-control-allow-origin']).toBeUndefined();
        expect(response.headers['cache-control']).toBe('no-store');
    });
});
describe('unknown routes', () => {
    it('does not reveal API routes to unauthenticated callers', async () => {
        const response = await request(app).get('/api/v1/does-not-exist');
        expect(response.status).toBe(401);
        expect(response.body.success).toBe(false);
        expect(response.body.error.code).toBe('UNAUTHENTICATED');
        expect(response.body.error.message).toBe('Authentication required');
    });
    it('returns 404 outside the API prefix', async () => {
        const response = await request(app).post('/nope');
        expect(response.status).toBe(404);
        expect(response.body.error.code).toBe('NOT_FOUND');
    });
});
describe('request body handling', () => {
    it('rejects malformed JSON with a validation error', async () => {
        const response = await request(app)
            .post('/api/v1/auth/login')
            .set('content-type', 'application/json')
            .send('{"email":');
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
        expect(response.body.error.message).toBe('Malformed JSON body');
    });
    it('rejects a body larger than the configured limit', async () => {
        const oversized = JSON.stringify({ email: 'a'.repeat(120_000) });
        const response = await request(app)
            .post('/api/v1/auth/login')
            .set('content-type', 'application/json')
            .send(oversized);
        expect(response.status).toBe(413);
        expect(response.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    });
});
