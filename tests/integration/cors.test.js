import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, closeDatabase } from '../setup/helpers.js';

afterAll(async () => {
    await closeDatabase();
});

describe('CORS policy', () => {
    it('returns CORS headers for an exact allowed origin', async () => {
        const response = await request(app)
            .get('/health')
            .set('Origin', 'http://localhost:3000');

        expect(response.status).toBe(200);
        expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000');
        expect(response.headers['access-control-allow-credentials']).toBe('true');
    });

    it('handles allowed preflight requests', async () => {
        const response = await request(app)
            .options('/api/v1/auth/login')
            .set('Origin', 'http://localhost:3000')
            .set('Access-Control-Request-Method', 'POST');

        expect(response.status).toBe(204);
        expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000');
        expect(response.headers['access-control-allow-methods']).toContain('POST');
    });

    it('does not turn a disallowed origin into an internal error', async () => {
        const response = await request(app)
            .get('/health')
            .set('Origin', 'https://attacker.example');

        expect(response.status).not.toBe(500);
        expect(response.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('returns a non-500 response without CORS headers for disallowed preflight', async () => {
        const response = await request(app)
            .options('/api/v1/auth/login')
            .set('Origin', 'https://attacker.example')
            .set('Access-Control-Request-Method', 'POST');

        expect(response.status).not.toBe(500);
        expect(response.headers['access-control-allow-origin']).toBeUndefined();
    });
});
