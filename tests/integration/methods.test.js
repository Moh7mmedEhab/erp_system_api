import { afterAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import request from 'supertest';
import { app, closeDatabase } from '../setup/helpers.js';

afterAll(async () => {
    await closeDatabase();
});

async function sendMethod(method, path) {
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') {
        server.close();
        throw new Error('Test server did not bind to a TCP port');
    }
    try {
        return await new Promise((resolve, reject) => {
            const req = http.request({
                hostname: '127.0.0.1',
                port: address.port,
                path,
                method,
            }, (res) => {
                let body = '';
                res.setEncoding('utf8');
                res.on('data', (chunk) => { body += chunk; });
                res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
            });
            req.on('error', reject);
            req.end();
        });
    }
    finally {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
        });
    }
}

describe('HTTP method handling', () => {
    it('returns 405 and Allow before protected-route authentication for unknown methods', async () => {
        const response = await sendMethod('PROPFIND', '/api/v1/employees');
        expect(response.status).toBe(405);
        expect(response.headers.allow).toBe('GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD');
        expect(JSON.parse(response.body).error.code).toBe('METHOD_NOT_ALLOWED');
    });

    it('continues to allow HEAD for protected routes', async () => {
        const response = await request(app).head('/api/v1/auth/me');
        expect(response.status).toBe(401);
    });
});
