import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, closeDatabase } from '../setup/helpers.js';

afterAll(async () => {
    await closeDatabase();
});

describe('API cache policy', () => {
    it.each([
        ['protected route', () => request(app).get('/api/v1/auth/me')],
        ['unknown route', () => request(app).get('/api/v1/unknown')],
        ['preflight', () => request(app)
            .options('/api/v1/auth/login')
            .set('Origin', 'http://localhost:3000')
            .set('Access-Control-Request-Method', 'POST')],
    ])('sets no-store on %s responses', async (_label, makeRequest) => {
        const response = await makeRequest();
        expect(response.headers['cache-control']).toBe('no-store');
    });
});
