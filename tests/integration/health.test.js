import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, closeDatabase } from '../setup/helpers.js';
afterAll(async () => {
    await closeDatabase();
});
describe('health check', () => {
    it('reports liveness and database connectivity', async () => {
        const response = await request(app).get('/health');
        expect(response.status).toBe(200);
        expect(response.body).toEqual({
            success: true,
            data: { status: 'ok', database: 'up' },
        });
    });
});
describe('unknown routes', () => {
    it('returns the error envelope for an unknown API route', async () => {
        const response = await request(app).get('/api/v1/does-not-exist');
        expect(response.status).toBe(404);
        expect(response.body.success).toBe(false);
        expect(response.body.error.code).toBe('NOT_FOUND');
        expect(response.body.error.message).toBe('Route GET /api/v1/does-not-exist not found');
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
