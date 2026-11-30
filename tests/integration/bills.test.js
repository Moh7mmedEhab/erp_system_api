import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { app, closeDatabase, createAdminSession, createStaffSession, } from '../setup/helpers.js';
import { resetTestDatabase } from '../setup/test-database.js';
import { pool } from '../../src/config/db.js';
beforeAll(async () => {
    await resetTestDatabase();
});
afterAll(async () => {
    await closeDatabase();
});
let counter = 0;
async function createProduct(session, overrides = {}) {
    counter += 1;
    const name = overrides.name ?? `Bill Product ${counter}`;
    const unitPrice = overrides.unit_price ?? '250.75';
    const response = await session.agent
        .post('/api/v1/products')
        .set('x-csrf-token', session.csrfToken)
        .send({
        name,
        sku: `BILL-${counter}`,
        unit_price: unitPrice,
        ...overrides,
    });
    if (response.status !== 201) {
        throw new Error(`Product creation failed: ${JSON.stringify(response.body)}`);
    }
    return {
        id: response.body.data.id,
        name: response.body.data.name,
        unitPrice: response.body.data.unitPrice,
    };
}
function billPayload(overrides = {}) {
    return {
        type: 'sales',
        counterparty_name: 'Acme Corp',
        issue_date: '2026-11-29',
        tax_rate: '14',
        discount_amount: '10.00',
        ...overrides,
    };
}
async function createBill(session, overrides = {}) {
    const response = await session.agent
        .post('/api/v1/bills')
        .set('x-csrf-token', session.csrfToken)
        .send(overrides);
    if (response.status !== 201) {
        throw new Error(`Bill creation failed: ${JSON.stringify(response.body)}`);
    }
    return response.body.data;
}
describe('bill creation and totals', () => {
    it('snapshots product data and computes every total server-side', async () => {
        const admin = await createAdminSession();
        const product = await createProduct(admin);
        const bill = await createBill(admin, {
            ...billPayload(),
            items: [
                { product_id: product.id, quantity: '3' },
                { product_name: 'Service fee', quantity: '1', unit_price: '100.00' },
            ],
        });
        expect(bill).toMatchObject({
            type: 'sales',
            status: 'draft',
            counterpartyName: 'Acme Corp',
            issueDate: '2026-11-29',
            taxRate: '14.00',
            subtotal: '852.25',
            taxAmount: '119.32',
            discountAmount: '10.00',
            totalAmount: '961.57',
            currency: 'EGP',
            createdBy: admin.customerId,
        });
        expect(bill.billNumber).toMatch(/^BILL-\d{6}$/);
        const items = bill.items;
        expect(items).toHaveLength(2);
        expect(items[0]).toMatchObject({
            productId: product.id,
            productName: product.name,
            quantity: '3.000',
            unitPrice: '250.75',
            lineTotal: '752.25',
        });
        expect(items[1]).toMatchObject({
            productId: null,
            productName: 'Service fee',
            unitPrice: '100.00',
            lineTotal: '100.00',
        });
    });
    it('never rewrites history when the product changes later', async () => {
        const admin = await createAdminSession();
        const product = await createProduct(admin);
        const bill = await createBill(admin, {
            ...billPayload(),
            items: [{ product_id: product.id, quantity: '2' }],
        });
        await admin.agent
            .patch(`/api/v1/products/${product.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ unit_price: '999.99', name: 'Renamed product' });
        const fetched = await admin.agent.get(`/api/v1/bills/${bill.id}`);
        expect(fetched.status).toBe(200);
        const item = fetched.body.data.items[0];
        expect(item).toMatchObject({
            productName: product.name,
            unitPrice: product.unitPrice,
            lineTotal: '501.50',
        });
    });
    it('nullifies the product_id on bill items when the product is deleted', async () => {
        const admin = await createAdminSession();
        const product = await createProduct(admin);
        const bill = await createBill(admin, {
            ...billPayload(),
            items: [{ product_id: product.id, quantity: '1' }],
        });
        // Delete the product
        const deleted = await admin.agent
            .delete(`/api/v1/products/${product.id}`)
            .set('x-csrf-token', admin.csrfToken);
        expect(deleted.status).toBe(204);
        // The bill item still exists with its snapshot but product_id is now NULL
        const row = await pool.query('SELECT product_id, product_name, unit_price FROM bill_items WHERE bill_id = $1', [bill.id]);
        expect(row.rowCount).toBe(1);
        expect(row.rows[0]?.product_id).toBeNull();
        expect(row.rows[0]?.product_name).toBe(product.name);
        expect(row.rows[0]?.unit_price).toBe(product.unitPrice);
    });
    it('increments bill numbers sequentially', async () => {
        const admin = await createAdminSession();
        const product = await createProduct(admin);
        const items = [{ product_id: product.id, quantity: '1' }];
        const first = await createBill(admin, { ...billPayload(), items });
        const second = await createBill(admin, { ...billPayload(), items });
        const firstNumber = Number(String(first.billNumber).replace('BILL-', ''));
        const secondNumber = Number(String(second.billNumber).replace('BILL-', ''));
        expect(secondNumber).toBe(firstNumber + 1);
    });
    it('rejects an unknown product', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/bills')
            .set('x-csrf-token', admin.csrfToken)
            .send({
            ...billPayload(),
            items: [{ product_id: '00000000-0000-4000-8000-000000000000', quantity: '1' }],
        });
        expect(response.status).toBe(400);
        expect(response.body.error.message).toMatch(/does not exist/i);
    });
    it('rejects an inactive product', async () => {
        const admin = await createAdminSession();
        const product = await createProduct(admin);
        await admin.agent
            .patch(`/api/v1/products/${product.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ is_active: false });
        const response = await admin.agent
            .post('/api/v1/bills')
            .set('x-csrf-token', admin.csrfToken)
            .send({
            ...billPayload(),
            items: [{ product_id: product.id, quantity: '1' }],
        });
        expect(response.status).toBe(400);
        expect(response.body.error.message).toMatch(/inactive/i);
    });
    it('rejects bill items whose product currency differs from the bill currency', async () => {
        const admin = await createAdminSession();
        const product = await createProduct(admin, { currency: 'USD' });
        const response = await admin.agent
            .post('/api/v1/bills')
            .set('x-csrf-token', admin.csrfToken)
            .send({
                ...billPayload({ counterparty_name: 'Currency mismatch' }),
                currency: 'EGP',
                items: [{ product_id: product.id, quantity: '1' }],
            });

        expect(response.status).toBe(400);
        expect(response.body.success).toBe(false);
    });
    it('rejects bill item prices beyond NUMERIC(14,2) during field validation', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/bills')
            .set('x-csrf-token', admin.csrfToken)
            .send({
                ...billPayload(),
                items: [{ product_name: 'Out of range', quantity: '1', unit_price: '1000000000000.00' }],
            });

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
        expect(response.body.error.details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: 'items.0.unit_price' })]),
        );
    });
    it('rejects a discount larger than subtotal plus tax', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/bills')
            .set('x-csrf-token', admin.csrfToken)
            .send({
            ...billPayload(),
            discount_amount: '1000.00',
            items: [{ product_name: 'Tiny job', quantity: '1', unit_price: '10.00' }],
        });
        expect(response.status).toBe(400);
        expect(response.body.error.message).toMatch(/discount/i);
    });
    it('rejects a due date before the issue date', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/bills')
            .set('x-csrf-token', admin.csrfToken)
            .send({
            ...billPayload(),
            due_date: '2026-11-01',
            items: [{ product_name: 'Job', quantity: '1', unit_price: '10.00' }],
        });
        expect(response.status).toBe(400);
    });
    it('rejects an item with neither product_id nor product_name', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/bills')
            .set('x-csrf-token', admin.csrfToken)
            .send({ ...billPayload(), items: [{ quantity: '1' }] });
        expect(response.status).toBe(400);
    });
});
describe('bill lifecycle', () => {
    it('updates a draft bill and recomputes its totals', async () => {
        const admin = await createAdminSession();
        const bill = await createBill(admin, {
            ...billPayload({ tax_rate: '0', discount_amount: '0' }),
            items: [{ product_name: 'Original', quantity: '1', unit_price: '50.00' }],
        });
        const response = await admin.agent
            .put(`/api/v1/bills/${bill.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({
            ...billPayload({ tax_rate: '10', discount_amount: '5.00' }),
            items: [
                { product_name: 'Revised', quantity: '2', unit_price: '100.00' },
                { product_name: 'Extra', quantity: '1', unit_price: '20.00' },
            ],
        });
        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({
            subtotal: '220.00',
            taxAmount: '22.00',
            discountAmount: '5.00',
            totalAmount: '237.00',
        });
        expect(response.body.data.items).toHaveLength(2);

        const excessiveItemPrice = await admin.agent
            .put(`/api/v1/bills/${bill.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({
                ...billPayload({ tax_rate: '0', discount_amount: '0' }),
                items: [{ product_name: 'Out of range', quantity: '1', unit_price: '1000000000000.00' }],
            });
        expect.soft(excessiveItemPrice.status).toBe(400);
        expect.soft(excessiveItemPrice.body.error.details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: 'items.0.unit_price' })]),
        );
        const unchanged = await admin.agent.get(`/api/v1/bills/${bill.id}`);
        expect.soft(unchanged.body.data.items).toHaveLength(2);
        expect.soft(unchanged.body.data.subtotal).toBe('220.00');
    });
    it('does not replace a draft bill with items in a different currency', async () => {
        const admin = await createAdminSession();
        const originalProduct = await createProduct(admin);
        const bill = await createBill(admin, {
            ...billPayload({ tax_rate: '0', discount_amount: '0' }),
            items: [{ product_id: originalProduct.id, quantity: '1' }],
        });
        const foreignProduct = await createProduct(admin, { currency: 'USD' });

        const response = await admin.agent
            .put(`/api/v1/bills/${bill.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({
                ...billPayload({ tax_rate: '0', discount_amount: '0' }),
                currency: 'EGP',
                items: [{ product_id: foreignProduct.id, quantity: '2' }],
            });

        expect.soft(response.status).toBe(400);
        const current = await admin.agent.get(`/api/v1/bills/${bill.id}`);
        expect.soft(current.status).toBe(200);
        expect.soft(current.body.data.items).toHaveLength(1);
        expect.soft(current.body.data.items[0].productId).toBe(originalProduct.id);
    });
    it('walks the allowed status transitions and rejects the rest', async () => {
        const admin = await createAdminSession();
        const bill = await createBill(admin, {
            ...billPayload(),
            items: [{ product_name: 'Job', quantity: '1', unit_price: '100.00' }],
        });
        const id = bill.id;
        const issued = await admin.agent
            .patch(`/api/v1/bills/${id}/status`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ status: 'issued' });
        expect(issued.status).toBe(200);
        expect(issued.body.data.status).toBe('issued');
        const paid = await admin.agent
            .patch(`/api/v1/bills/${id}/status`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ status: 'paid' });
        expect(paid.status).toBe(200);
        expect(paid.body.data.status).toBe('paid');
        const cancelled = await admin.agent
            .patch(`/api/v1/bills/${id}/status`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ status: 'cancelled' });
        expect(cancelled.status).toBe(409);
        expect(cancelled.body.error.message).toMatch(/cannot change bill status/i);
    });
    it('allows draft → cancelled transition', async () => {
        const admin = await createAdminSession();
        const bill = await createBill(admin, {
            ...billPayload(),
            items: [{ product_name: 'Cancelled draft', quantity: '1', unit_price: '50.00' }],
        });
        const id = bill.id;
        const cancelled = await admin.agent
            .patch(`/api/v1/bills/${id}/status`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ status: 'cancelled' });
        expect(cancelled.status).toBe(200);
        expect(cancelled.body.data.status).toBe('cancelled');
        // Cancelled is terminal — no further transitions
        const issued = await admin.agent
            .patch(`/api/v1/bills/${id}/status`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ status: 'issued' });
        expect(issued.status).toBe(409);
    });
    it('allows issued → cancelled transition', async () => {
        const admin = await createAdminSession();
        const bill = await createBill(admin, {
            ...billPayload(),
            items: [{ product_name: 'Voided bill', quantity: '1', unit_price: '75.00' }],
        });
        const id = bill.id;
        await admin.agent
            .patch(`/api/v1/bills/${id}/status`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ status: 'issued' });
        const cancelled = await admin.agent
            .patch(`/api/v1/bills/${id}/status`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ status: 'cancelled' });
        expect(cancelled.status).toBe(200);
        expect(cancelled.body.data.status).toBe('cancelled');
    });
    it('is a no-op when transitioning to the same status', async () => {
        const admin = await createAdminSession();
        const bill = await createBill(admin, {
            ...billPayload(),
            items: [{ product_name: 'Same status', quantity: '1', unit_price: '60.00' }],
        });
        const id = bill.id;
        // draft → draft should return the bill unchanged
        const noop = await admin.agent
            .patch(`/api/v1/bills/${id}/status`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ status: 'draft' });
        expect(noop.status).toBe(200);
        expect(noop.body.data.status).toBe('draft');
        expect(noop.body.data.items).toHaveLength(1);
        expect(noop.body.data.items[0]).toMatchObject({
            productName: 'Same status',
            unitPrice: '60.00',
        });
    });
    it('freezes issued bills against edits and deletes', async () => {
        const admin = await createAdminSession();
        const bill = await createBill(admin, {
            ...billPayload(),
            items: [{ product_name: 'Job', quantity: '1', unit_price: '100.00' }],
        });
        const id = bill.id;
        await admin.agent
            .patch(`/api/v1/bills/${id}/status`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ status: 'issued' });
        const update = await admin.agent
            .put(`/api/v1/bills/${id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({
            ...billPayload(),
            items: [{ product_name: 'Hacked', quantity: '1', unit_price: '100.00' }],
        });
        expect(update.status).toBe(409);
        expect(update.body.error.message).toMatch(/draft bills/i);
        const remove = await admin.agent
            .delete(`/api/v1/bills/${id}`)
            .set('x-csrf-token', admin.csrfToken);
        expect(remove.status).toBe(409);
    });
    it('deletes a draft bill', async () => {
        const admin = await createAdminSession();
        const bill = await createBill(admin, {
            ...billPayload(),
            items: [{ product_name: 'Job', quantity: '1', unit_price: '100.00' }],
        });
        const deleted = await admin.agent
            .delete(`/api/v1/bills/${bill.id}`)
            .set('x-csrf-token', admin.csrfToken);
        expect(deleted.status).toBe(204);
        const missing = await admin.agent.get(`/api/v1/bills/${bill.id}`);
        expect(missing.status).toBe(404);
    });
    it('lists and filters bills by status and type', async () => {
        const admin = await createAdminSession();
        const bill = await createBill(admin, {
            ...billPayload({ type: 'purchase' }),
            items: [{ product_name: 'Supplies', quantity: '1', unit_price: '40.00' }],
        });
        const purchases = await admin.agent.get('/api/v1/bills?type=purchase&limit=100');
        expect(purchases.status).toBe(200);
        expect(purchases.body.data.map((b) => b.id)).toContain(bill.id);
        const drafts = await admin.agent.get('/api/v1/bills?status=draft&limit=100');
        expect(drafts.body.data.map((b) => b.id)).toContain(bill.id);
        const paid = await admin.agent.get('/api/v1/bills?status=paid&limit=100');
        expect(paid.body.data.map((b) => b.id)).not.toContain(bill.id);
    });
});
describe('bills authorization', () => {
    it('allows staff to read but not to create', async () => {
        const staff = await createStaffSession();
        expect((await staff.agent.get('/api/v1/bills')).status).toBe(200);
        const create = await staff.agent
            .post('/api/v1/bills')
            .set('x-csrf-token', staff.csrfToken)
            .send({
            ...billPayload(),
            items: [{ product_name: 'Job', quantity: '1', unit_price: '10.00' }],
        });
        expect(create.status).toBe(403);
    });
    it('rejects unauthenticated access with 401', async () => {
        const response = await request(app).get('/api/v1/bills');
        expect(response.status).toBe(401);
    });
});
