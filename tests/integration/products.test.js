import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, closeDatabase, createAdminSession, createStaffSession, } from '../setup/helpers.js';
import { resetTestDatabase } from '../setup/test-database.js';
beforeAll(async () => {
    await resetTestDatabase();
});
afterAll(async () => {
    await closeDatabase();
});
let counter = 0;
function productPayload(overrides = {}) {
    counter += 1;
    return {
        name: `Product ${counter}`,
        sku: `prod-${counter}`,
        description: 'Stock item',
        unit_price: '250.75',
        currency: 'EGP',
        ...overrides,
    };
}
async function createProduct(session, overrides = {}) {
    const payload = productPayload(overrides);
    const response = await session.agent
        .post('/api/v1/products')
        .set('x-csrf-token', session.csrfToken)
        .send(payload);
    if (response.status !== 201) {
        throw new Error(`Product creation failed: ${JSON.stringify(response.body)}`);
    }
    return { id: response.body.data.id, payload };
}
describe('products catalog', () => {
    it('creates a product and uppercases the SKU', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/products')
            .set('x-csrf-token', admin.csrfToken)
            .send(productPayload({ sku: 'toner-01', name: 'Laser toner' }));
        expect(response.status).toBe(201);
        expect(response.body.data).toMatchObject({
            name: 'Laser toner',
            sku: 'TONER-01',
            unitPrice: '250.75',
            currency: 'EGP',
            isActive: true,
        });
    });
    it('rejects a duplicate SKU with 409', async () => {
        const admin = await createAdminSession();
        const { payload } = await createProduct(admin);
        const duplicate = await admin.agent
            .post('/api/v1/products')
            .set('x-csrf-token', admin.csrfToken)
            .send({ ...payload, name: 'Different product' });
        expect(duplicate.status).toBe(409);
        expect(duplicate.body.error.message).toMatch(/product with this SKU/i);
    });
    it('rejects invalid payloads', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/products')
            .set('x-csrf-token', admin.csrfToken)
            .send({ name: 'X', sku: '!', unit_price: '1.001' });
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });
    it('accepts the largest price that fits NUMERIC(14,2)', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/products')
            .set('x-csrf-token', admin.csrfToken)
            .send(productPayload({ unit_price: '999999999999.99' }));

        expect(response.status).toBe(201);
        expect(response.body.data.unitPrice).toBe('999999999999.99');
    });
    it('rejects prices that exceed the database numeric precision at field validation', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/products')
            .set('x-csrf-token', admin.csrfToken)
            .send(productPayload({ unit_price: '1000000000000.00' }));

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
        expect(response.body.error.details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: 'unit_price' })]),
        );
    });
    it('filters by active flag and SKU', async () => {
        const admin = await createAdminSession();
        const { id, payload } = await createProduct(admin);
        const bySku = await admin.agent.get(`/api/v1/products?sku=${String(payload.sku)}`);
        expect(bySku.status).toBe(200);
        expect(bySku.body.data).toHaveLength(1);
        expect(bySku.body.data[0].id).toBe(id);
        await admin.agent
            .patch(`/api/v1/products/${id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ is_active: false });
        const inactive = await admin.agent.get('/api/v1/products?is_active=false&limit=100');
        expect(inactive.body.data.map((p) => p.id)).toContain(id);
    });
    it('gets, updates and deletes a product', async () => {
        const admin = await createAdminSession();
        const { id, payload } = await createProduct(admin);
        const found = await admin.agent.get(`/api/v1/products/${id}`);
        expect(found.status).toBe(200);
        expect(found.body.data).toMatchObject({
            id,
            name: payload.name,
            sku: payload.sku.toUpperCase(),
            unitPrice: payload.unit_price,
            currency: payload.currency,
        });
        const updated = await admin.agent
            .patch(`/api/v1/products/${id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ unit_price: '300.00', description: null });
        expect(updated.status).toBe(200);
        expect(updated.body.data).toMatchObject({ unitPrice: '300.00', description: null });
        const excessivePrice = await admin.agent
            .patch(`/api/v1/products/${id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ unit_price: '1000000000000.00' });
        expect.soft(excessivePrice.status).toBe(400);
        expect.soft(excessivePrice.body.error.details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: 'unit_price' })]),
        );
        const unchanged = await admin.agent.get(`/api/v1/products/${id}`);
        expect.soft(unchanged.body.data.unitPrice).toBe('300.00');
        const deleted = await admin.agent
            .delete(`/api/v1/products/${id}`)
            .set('x-csrf-token', admin.csrfToken);
        expect(deleted.status).toBe(204);
        const missing = await admin.agent.get(`/api/v1/products/${id}`);
        expect(missing.status).toBe(404);
    });
});
describe('products authorization', () => {
    it('allows staff to read but not to create', async () => {
        const staff = await createStaffSession();
        expect((await staff.agent.get('/api/v1/products')).status).toBe(200);
        const create = await staff.agent
            .post('/api/v1/products')
            .set('x-csrf-token', staff.csrfToken)
            .send(productPayload());
        expect(create.status).toBe(403);
    });
    it('rejects unauthenticated access with 401', async () => {
        const response = await request(app).get('/api/v1/products');
        expect(response.status).toBe(401);
    });
});
