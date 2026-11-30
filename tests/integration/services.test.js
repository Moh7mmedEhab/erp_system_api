import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, closeDatabase, createAdminSession, createStaffSession, loginAs, createTestCustomer, } from '../setup/helpers.js';
import { resetTestDatabase } from '../setup/test-database.js';
beforeAll(async () => {
    await resetTestDatabase();
});
afterAll(async () => {
    await closeDatabase();
});
let counter = 0;
function servicePayload(overrides = {}) {
    counter += 1;
    return {
        name: `Service ${counter}`,
        code: `SVC-${counter}`,
        description: 'Billable work',
        category: 'maintenance',
        unit_price: '750.00',
        currency: 'EGP',
        ...overrides,
    };
}
async function createService(session, overrides = {}) {
    const payload = servicePayload(overrides);
    const response = await session.agent
        .post('/api/v1/services')
        .set('x-csrf-token', session.csrfToken)
        .send(payload);
    if (response.status !== 201) {
        throw new Error(`Service creation failed: ${JSON.stringify(response.body)}`);
    }
    return { id: response.body.data.id, payload };
}
describe('services catalog', () => {
    it('creates a maintenance service and normalizes the code', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/services')
            .set('x-csrf-token', admin.csrfToken)
            .send(servicePayload({ code: 'maint-hvac-01', name: 'HVAC maintenance' }));
        expect(response.status).toBe(201);
        expect(response.body.data).toMatchObject({
            name: 'HVAC maintenance',
            code: 'MAINT-HVAC-01',
            category: 'maintenance',
            unitPrice: '750.00',
            currency: 'EGP',
            isActive: true,
        });
    });
    it('creates an "other" service', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/services')
            .set('x-csrf-token', admin.csrfToken)
            .send(servicePayload({ category: 'other', name: 'Consulting hour' }));
        expect(response.status).toBe(201);
        expect(response.body.data.category).toBe('other');
    });
    it('rejects invalid categories, codes and prices', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/services')
            .set('x-csrf-token', admin.csrfToken)
            .send({
            name: 'X',
            code: 'bad code!',
            category: 'installation',
            unit_price: '-1',
        });
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
        const paths = response.body.error.details.map((d) => d.path);
        expect(paths).toEqual(expect.arrayContaining(['name', 'code', 'category', 'unit_price']));
    });
    it('rejects prices beyond NUMERIC(14,2) during field validation', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/services')
            .set('x-csrf-token', admin.csrfToken)
            .send(servicePayload({ unit_price: '1000000000000.00' }));

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
        expect(response.body.error.details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: 'unit_price' })]),
        );
    });
    it('rejects a duplicate code with 409', async () => {
        const admin = await createAdminSession();
        const { payload } = await createService(admin);
        const duplicate = await admin.agent
            .post('/api/v1/services')
            .set('x-csrf-token', admin.csrfToken)
            .send({ ...payload, name: 'Another name' });
        expect(duplicate.status).toBe(409);
        expect(duplicate.body.error.message).toMatch(/service with this code/i);
    });
    it('filters by category and active flag', async () => {
        const admin = await createAdminSession();
        const maintenance = await createService(admin, { category: 'maintenance' });
        const other = await createService(admin, { category: 'other' });
        const maintenanceOnly = await admin.agent.get('/api/v1/services?category=maintenance&limit=100');
        expect(maintenanceOnly.status).toBe(200);
        const ids = maintenanceOnly.body.data.map((s) => s.id);
        expect(ids).toContain(maintenance.id);
        expect(ids).not.toContain(other.id);
        await admin.agent
            .patch(`/api/v1/services/${other.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ is_active: false });
        const inactive = await admin.agent.get('/api/v1/services?is_active=false&limit=100');
        expect(inactive.body.data.map((s) => s.id)).toContain(other.id);
        const active = await admin.agent.get('/api/v1/services?is_active=true&limit=100');
        expect(active.body.data.map((s) => s.id)).not.toContain(other.id);
    });
    it('gets, updates and deletes a service', async () => {
        const admin = await createAdminSession();
        const { id } = await createService(admin);
        const found = await admin.agent.get(`/api/v1/services/${id}`);
        expect(found.status).toBe(200);
        expect(found.body.data.id).toBe(id);
        const updated = await admin.agent
            .patch(`/api/v1/services/${id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ unit_price: '999.99', category: 'other' });
        expect(updated.status).toBe(200);
        expect(updated.body.data).toMatchObject({ unitPrice: '999.99', category: 'other' });
        const excessivePrice = await admin.agent
            .patch(`/api/v1/services/${id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ unit_price: '1000000000000.00' });
        expect.soft(excessivePrice.status).toBe(400);
        expect.soft(excessivePrice.body.error.details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: 'unit_price' })]),
        );
        const unchanged = await admin.agent.get(`/api/v1/services/${id}`);
        expect.soft(unchanged.body.data.unitPrice).toBe('999.99');
        const deleted = await admin.agent
            .delete(`/api/v1/services/${id}`)
            .set('x-csrf-token', admin.csrfToken);
        expect(deleted.status).toBe(204);
        const missing = await admin.agent.get(`/api/v1/services/${id}`);
        expect(missing.status).toBe(404);
        expect(missing.body.error.code).toBe('NOT_FOUND');
    });
    it('rejects an empty update payload', async () => {
        const admin = await createAdminSession();
        const { id } = await createService(admin);
        const response = await admin.agent
            .patch(`/api/v1/services/${id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({});
        expect(response.status).toBe(400);
    });
});
describe('services authorization', () => {
    it('allows staff to read but not to create', async () => {
        const staff = await createStaffSession();
        const read = await staff.agent.get('/api/v1/services');
        expect(read.status).toBe(200);
        const create = await staff.agent
            .post('/api/v1/services')
            .set('x-csrf-token', staff.csrfToken)
            .send(servicePayload());
        expect(create.status).toBe(403);
    });
    it('allows an accountant to read services', async () => {
        const accountant = await createTestCustomer({ role: 'accountant' });
        const session = await loginAs(accountant.email, accountant.password);
        const response = await session.agent.get('/api/v1/services');
        expect(response.status).toBe(200);
    });
    it('rejects unauthenticated access with 401', async () => {
        const response = await request(app).get('/api/v1/services');
        expect(response.status).toBe(401);
    });
});
