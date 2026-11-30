import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
    app,
    closeDatabase,
    createStaffSession,
    createTestCustomer,
} from '../setup/helpers.js';
import { resetTestDatabase } from '../setup/test-database.js';

const MISSING_ID = '00000000-0000-4000-8000-000000000000';
let staff;
let otherCustomer;

beforeAll(async () => {
    await resetTestDatabase();
    staff = await createStaffSession();
    otherCustomer = await createTestCustomer();
});

afterAll(async () => {
    await closeDatabase();
});

const authenticationCases = [
    ['get', '/api/v1/auth/me'],
    ['get', '/api/v1/auth/csrf'],
    ['get', '/api/v1/auth/login-history'],
    ['post', '/api/v1/auth/logout'],
    ['post', '/api/v1/auth/change-password'],
    ['get', '/api/v1/customers/me'],
    ['patch', '/api/v1/customers/me/profile'],
    ['get', '/api/v1/customers'],
    ['post', '/api/v1/customers'],
    ['get', `/api/v1/customers/${MISSING_ID}`],
    ['patch', `/api/v1/customers/${MISSING_ID}`],
    ['delete', `/api/v1/customers/${MISSING_ID}`],
    ['get', '/api/v1/roles/permissions'],
    ['get', '/api/v1/roles'],
    ['post', '/api/v1/roles'],
    ['get', `/api/v1/roles/${MISSING_ID}`],
    ['patch', `/api/v1/roles/${MISSING_ID}`],
    ['delete', `/api/v1/roles/${MISSING_ID}`],
    ['get', '/api/v1/employees'],
    ['post', '/api/v1/employees'],
    ['get', `/api/v1/employees/${MISSING_ID}`],
    ['patch', `/api/v1/employees/${MISSING_ID}`],
    ['delete', `/api/v1/employees/${MISSING_ID}`],
    ['get', '/api/v1/notes'],
    ['post', '/api/v1/notes'],
    ['get', `/api/v1/notes/${MISSING_ID}`],
    ['patch', `/api/v1/notes/${MISSING_ID}`],
    ['delete', `/api/v1/notes/${MISSING_ID}`],
    ['get', '/api/v1/products'],
    ['post', '/api/v1/products'],
    ['get', `/api/v1/products/${MISSING_ID}`],
    ['patch', `/api/v1/products/${MISSING_ID}`],
    ['delete', `/api/v1/products/${MISSING_ID}`],
    ['get', '/api/v1/services'],
    ['post', '/api/v1/services'],
    ['get', `/api/v1/services/${MISSING_ID}`],
    ['patch', `/api/v1/services/${MISSING_ID}`],
    ['delete', `/api/v1/services/${MISSING_ID}`],
    ['get', '/api/v1/bills'],
    ['post', '/api/v1/bills'],
    ['get', `/api/v1/bills/${MISSING_ID}`],
    ['put', `/api/v1/bills/${MISSING_ID}`],
    ['patch', `/api/v1/bills/${MISSING_ID}/status`],
    ['delete', `/api/v1/bills/${MISSING_ID}`],
];

describe('authentication across protected endpoints', () => {
    for (const [method, path] of authenticationCases) {
        it(`requires a session for ${method.toUpperCase()} ${path}`, async () => {
            const call = request(app)[method](path);
            const response = method === 'get' || method === 'delete'
                ? await call
                : await call.send({});

            expect(response.status).toBe(401);
            expect(response.body.error.code).toBe('UNAUTHENTICATED');
        });
    }
});

const readCases = [
    { path: '/api/v1/auth/me', status: 200 },
    { path: '/api/v1/auth/csrf', status: 200 },
    { path: '/api/v1/auth/login-history', status: 200 },
    { path: () => `/api/v1/auth/login-history?customer_id=${otherCustomer.id}`, status: 403 },
    { path: '/api/v1/customers/me', status: 200 },
    { path: '/api/v1/customers', status: 403 },
    { path: `/api/v1/customers/${MISSING_ID}`, status: 403 },
    { path: '/api/v1/roles/permissions', status: 403 },
    { path: '/api/v1/roles', status: 403 },
    { path: `/api/v1/roles/${MISSING_ID}`, status: 403 },
    { path: '/api/v1/employees', status: 200 },
    { path: `/api/v1/employees/${MISSING_ID}`, status: 404 },
    { path: '/api/v1/notes', status: 200 },
    { path: `/api/v1/notes/${MISSING_ID}`, status: 404 },
    { path: '/api/v1/products', status: 200 },
    { path: `/api/v1/products/${MISSING_ID}`, status: 404 },
    { path: '/api/v1/services', status: 200 },
    { path: `/api/v1/services/${MISSING_ID}`, status: 404 },
    { path: '/api/v1/bills', status: 200 },
    { path: `/api/v1/bills/${MISSING_ID}`, status: 404 },
];

describe('staff read authorization across protected endpoints', () => {
    for (const { path, status } of readCases) {
        it(`returns ${status} for ${typeof path === 'function' ? 'another customer history' : path}`, async () => {
            const resolvedPath = typeof path === 'function' ? path() : path;
            const response = await staff.agent.get(resolvedPath);

            expect(response.status).toBe(status);
            if (status === 403) {
                expect(response.body.error.code).toBe('FORBIDDEN');
            }
            if (status === 404) {
                expect(response.body.error.code).toBe('NOT_FOUND');
            }
        });
    }
});

const deniedMutations = [
    ['post', '/api/v1/customers'],
    ['patch', `/api/v1/customers/${MISSING_ID}`],
    ['delete', `/api/v1/customers/${MISSING_ID}`],
    ['post', '/api/v1/roles'],
    ['patch', `/api/v1/roles/${MISSING_ID}`],
    ['delete', `/api/v1/roles/${MISSING_ID}`],
    ['post', '/api/v1/employees'],
    ['patch', `/api/v1/employees/${MISSING_ID}`],
    ['delete', `/api/v1/employees/${MISSING_ID}`],
    ['post', '/api/v1/notes'],
    ['patch', `/api/v1/notes/${MISSING_ID}`],
    ['delete', `/api/v1/notes/${MISSING_ID}`],
    ['post', '/api/v1/products'],
    ['patch', `/api/v1/products/${MISSING_ID}`],
    ['delete', `/api/v1/products/${MISSING_ID}`],
    ['post', '/api/v1/services'],
    ['patch', `/api/v1/services/${MISSING_ID}`],
    ['delete', `/api/v1/services/${MISSING_ID}`],
    ['post', '/api/v1/bills'],
    ['put', `/api/v1/bills/${MISSING_ID}`],
    ['patch', `/api/v1/bills/${MISSING_ID}/status`],
    ['delete', `/api/v1/bills/${MISSING_ID}`],
];

describe('staff mutation authorization across protected endpoints', () => {
    for (const [method, path] of deniedMutations) {
        it(`denies ${method.toUpperCase()} ${path}`, async () => {
            const call = staff.agent[method](path).set('x-csrf-token', staff.csrfToken);
            const response = method === 'delete' ? await call : await call.send({});

            expect(response.status).toBe(403);
            expect(response.body.error.code).toBe('FORBIDDEN');
        });
    }
});
