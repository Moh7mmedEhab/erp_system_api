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
function notePayload(overrides = {}) {
    counter += 1;
    return {
        type: 'expense',
        title: `Expense ${counter}`,
        description: 'Office supplies',
        category: 'utilities',
        amount: '1500.00',
        currency: 'EGP',
        transaction_date: '2026-02-01',
        ...overrides,
    };
}
async function createNote(session, overrides = {}) {
    const payload = notePayload(overrides);
    const response = await session.agent
        .post('/api/v1/notes')
        .set('x-csrf-token', session.csrfToken)
        .send(payload);
    if (response.status !== 201) {
        throw new Error(`Note creation failed: ${JSON.stringify(response.body)}`);
    }
    return { id: response.body.data.id, payload };
}
async function createEmployee(session) {
    counter += 1;
    const response = await session.agent
        .post('/api/v1/employees')
        .set('x-csrf-token', session.csrfToken)
        .send({
        name: `Note Employee ${counter}`,
        phone: `+20100000${String(counter).padStart(4, '0')}`,
        email: `note-employee-${counter}-${Date.now()}@example.com`,
        salary: '5000.00',
        contract_since: '2024-03-01',
    });
    expect(response.status).toBe(201);
    return response.body.data.id;
}
describe('financial notes', () => {
    it('creates a note owned by the authenticated user', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/notes')
            .set('x-csrf-token', admin.csrfToken)
            .send(notePayload({ currency: undefined, description: undefined }));
        expect(response.status).toBe(201);
        expect(response.body.data).toMatchObject({
            type: 'expense',
            amount: '1500.00',
            // default currency
            currency: 'EGP',
            description: null,
            createdBy: admin.customerId,
        });
        expect(response.body.data.employeeId).toBeNull();
        expect(response.body.data.id).toMatch(/^[0-9a-f-]{36}$/);
        expect(response.body.data.transactionDate).toBeTypeOf('string');
        expect(response.body.data.createdAt).toBeTypeOf('string');
        // Verify the created note is actually persisted and retrievable
        const fetched = await admin.agent.get(`/api/v1/notes/${response.body.data.id}`);
        expect(fetched.status).toBe(200);
        expect(fetched.body.data.amount).toBe('1500.00');
        expect(fetched.body.data.createdBy).toBe(admin.customerId);
    });
    it('links a note to an employee', async () => {
        const admin = await createAdminSession();
        const employeeId = await createEmployee(admin);
        const { id } = await createNote(admin, { employee_id: employeeId });
        const response = await admin.agent.get(`/api/v1/notes/${id}`);
        expect(response.status).toBe(200);
        expect(response.body.data.employeeId).toBe(employeeId);
    });
    it('rejects an unknown employee reference with 409', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/notes')
            .set('x-csrf-token', admin.csrfToken)
            .send(notePayload({ employee_id: '00000000-0000-4000-8000-000000000000' }));
        expect(response.status).toBe(409);
        expect(response.body.error.message).toMatch(/employee does not exist/i);
    });
    it('rejects zero/negative amounts and impossible dates', async () => {
        const admin = await createAdminSession();
        for (const amount of ['0', '-1.00']) {
            const response = await admin.agent
                .post('/api/v1/notes')
                .set('x-csrf-token', admin.csrfToken)
                .send(notePayload({ amount }));
            expect(response.status).toBe(400);
        }
        const badDate = await admin.agent
            .post('/api/v1/notes')
            .set('x-csrf-token', admin.csrfToken)
            .send(notePayload({ transaction_date: '2026-02-30' }));
        expect(badDate.status).toBe(400);
    });
    it('updates a note', async () => {
        const admin = await createAdminSession();
        const { id } = await createNote(admin);
        const response = await admin.agent
            .patch(`/api/v1/notes/${id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ amount: '1750.75', description: null, title: 'Revised expense' });
        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({
            amount: '1750.75',
            description: null,
            title: 'Revised expense',
        });
    });
    it('soft-deletes a note so financial history survives', async () => {
        const admin = await createAdminSession();
        const { id } = await createNote(admin);
        const deleted = await admin.agent
            .delete(`/api/v1/notes/${id}`)
            .set('x-csrf-token', admin.csrfToken);
        expect(deleted.status).toBe(204);
        const gone = await admin.agent.get(`/api/v1/notes/${id}`);
        expect(gone.status).toBe(404);
        const listed = await admin.agent.get('/api/v1/notes?limit=100');
        expect(listed.body.data.some((note) => note.id === id)).toBe(false);
        // The row still exists with a deletion timestamp.
        const stored = await pool.query('SELECT deleted_at FROM notes WHERE id = $1', [id]);
        expect(stored.rowCount).toBe(1);
        expect(stored.rows[0]?.deleted_at).not.toBeNull();
        // Deleting again is a 404, not a second success.
        const again = await admin.agent
            .delete(`/api/v1/notes/${id}`)
            .set('x-csrf-token', admin.csrfToken);
        expect(again.status).toBe(404);
    });
    it('returns 404 for an unknown note', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent.get('/api/v1/notes/00000000-0000-4000-8000-000000000000');
        expect(response.status).toBe(404);
        expect(response.body.error.code).toBe('NOT_FOUND');
    });
    it('returns 404 when updating a non-existent note', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .patch('/api/v1/notes/00000000-0000-4000-8000-000000000000')
            .set('x-csrf-token', admin.csrfToken)
            .send({ amount: '100.00' });
        expect(response.status).toBe(404);
    });
    it('filters by type, category, employee and date range', async () => {
        const admin = await createAdminSession();
        const employeeId = await createEmployee(admin);
        const { id } = await createNote(admin, {
            type: 'income',
            category: 'consulting',
            employee_id: employeeId,
            transaction_date: '2026-05-20',
        });
        const byType = await admin.agent.get('/api/v1/notes?type=income&limit=100');
        expect(byType.body.data.some((n) => n.id === id)).toBe(true);
        const byCategory = await admin.agent.get('/api/v1/notes?category=consulting&limit=100');
        expect(byCategory.body.data.some((n) => n.id === id)).toBe(true);
        const byEmployee = await admin.agent.get(`/api/v1/notes?employee_id=${employeeId}`);
        expect(byEmployee.body.data).toHaveLength(1);
        expect(byEmployee.body.data[0].id).toBe(id);
        const inRange = await admin.agent.get('/api/v1/notes?date_from=2026-05-01&date_to=2026-05-31&limit=100');
        expect(inRange.body.data.some((n) => n.id === id)).toBe(true);
        const outOfRange = await admin.agent.get('/api/v1/notes?date_from=2026-06-01&limit=100');
        expect(outOfRange.body.data.some((n) => n.id === id)).toBe(false);
    });
});
describe('notes authorization', () => {
    it('allows staff to read but not to write', async () => {
        const staff = await createStaffSession();
        const read = await staff.agent.get('/api/v1/notes');
        expect(read.status).toBe(200);
        const create = await staff.agent
            .post('/api/v1/notes')
            .set('x-csrf-token', staff.csrfToken)
            .send(notePayload());
        expect(create.status).toBe(403);
    });
    it('rejects unauthenticated access with 401', async () => {
        const response = await request(app).get('/api/v1/notes');
        expect(response.status).toBe(401);
    });
});
