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
function employeePayload(overrides = {}) {
    counter += 1;
    return {
        name: `Employee ${counter}`,
        phone: `+20123456${String(counter).padStart(4, '0')}`,
        email: `employee-${counter}-${Date.now()}@example.com`,
        salary: '8500.50',
        contract_since: '2024-01-15',
        ...overrides,
    };
}
async function createEmployee(session, overrides = {}) {
    const payload = employeePayload(overrides);
    const response = await session.agent
        .post('/api/v1/employees')
        .set('x-csrf-token', session.csrfToken)
        .send(payload);
    if (response.status !== 201) {
        throw new Error(`Employee creation failed: ${JSON.stringify(response.body)}`);
    }
    return { id: response.body.data.id, payload };
}
describe('employees CRUD', () => {
    it('creates an employee with server-normalized fields', async () => {
        const admin = await createAdminSession();
        const payload = employeePayload({ email: 'ALI.HASSAN@Example.COM' });
        const response = await admin.agent
            .post('/api/v1/employees')
            .set('x-csrf-token', admin.csrfToken)
            .send(payload);
        expect(response.status).toBe(201);
        expect(response.body.data).toMatchObject({
            name: payload.name,
            email: 'ali.hassan@example.com',
            salary: '8500.50',
            contractSince: '2024-01-15',
        });
        expect(response.body.data.id).toMatch(/^[0-9a-f-]{36}$/);
        expect(response.body.data.createdAt).toBeTypeOf('string');
    });
    it('rejects invalid payloads with 400 and field details', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/employees')
            .set('x-csrf-token', admin.csrfToken)
            .send({ name: 'A', phone: 'nope', email: 'bad', salary: '-5', contract_since: '2999-01-01' });
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
        const paths = response.body.error.details.map((d) => d.path);
        expect(paths).toEqual(expect.arrayContaining(['name', 'phone', 'email', 'salary', 'contract_since']));
    });
    it('rejects salaries beyond NUMERIC(14,2) during field validation', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .post('/api/v1/employees')
            .set('x-csrf-token', admin.csrfToken)
            .send(employeePayload({ salary: '1000000000000.00' }));

        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
        expect(response.body.error.details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: 'salary' })]),
        );
    });
    it('rejects a duplicate email with 409', async () => {
        const admin = await createAdminSession();
        const { payload } = await createEmployee(admin);
        const duplicate = await admin.agent
            .post('/api/v1/employees')
            .set('x-csrf-token', admin.csrfToken)
            .send({ ...payload, name: 'Someone Else' });
        expect(duplicate.status).toBe(409);
        expect(duplicate.body.error.code).toBe('CONFLICT');
        expect(duplicate.body.error.message).toMatch(/employee with this email/i);
    });
    it('lists, filters and paginates employees', async () => {
        const admin = await createAdminSession();
        const created = await createEmployee(admin, { name: 'Zainab Farouk' });
        const list = await admin.agent.get('/api/v1/employees?limit=5');
        expect(list.status).toBe(200);
        expect(Array.isArray(list.body.data)).toBe(true);
        expect(list.body.meta).toMatchObject({ page: 1, limit: 5 });
        expect(list.body.meta.total).toBeGreaterThan(0);
        const filtered = await admin.agent.get('/api/v1/employees?q=Zainab');
        expect(filtered.status).toBe(200);
        expect(filtered.body.data).toHaveLength(1);
        expect(filtered.body.data[0].id).toBe(created.id);
    });
    it('gets an employee by id and returns 404 for unknown ids', async () => {
        const admin = await createAdminSession();
        const created = await createEmployee(admin);
        const found = await admin.agent.get(`/api/v1/employees/${created.id}`);
        expect(found.status).toBe(200);
        expect(found.body.data.id).toBe(created.id);
        const missing = await admin.agent.get('/api/v1/employees/00000000-0000-4000-8000-000000000000');
        expect(missing.status).toBe(404);
        expect(missing.body.error.code).toBe('NOT_FOUND');
    });
    it('updates an employee', async () => {
        const admin = await createAdminSession();
        const created = await createEmployee(admin);
        const response = await admin.agent
            .patch(`/api/v1/employees/${created.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ salary: '9750.25', name: 'Promoted Person' });
        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({ salary: '9750.25', name: 'Promoted Person' });

        const excessiveSalary = await admin.agent
            .patch(`/api/v1/employees/${created.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ salary: '1000000000000.00' });
        expect.soft(excessiveSalary.status).toBe(400);
        expect.soft(excessiveSalary.body.error.details).toEqual(
            expect.arrayContaining([expect.objectContaining({ path: 'salary' })]),
        );
        const current = await admin.agent.get(`/api/v1/employees/${created.id}`);
        expect.soft(current.body.data.salary).toBe('9750.25');
    });
    it('rejects an empty update payload', async () => {
        const admin = await createAdminSession();
        const created = await createEmployee(admin);
        const response = await admin.agent
            .patch(`/api/v1/employees/${created.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({});
        expect(response.status).toBe(400);
    });
    it('deletes an employee and preserves linked notes by nulling the reference', async () => {
        const admin = await createAdminSession();
        const created = await createEmployee(admin);
        const note = await admin.agent
            .post('/api/v1/notes')
            .set('x-csrf-token', admin.csrfToken)
            .send({
            type: 'expense',
            title: 'Linked note',
            category: 'utilities',
            amount: '100.00',
            employee_id: created.id,
            transaction_date: '2026-01-10',
        });
        expect(note.status).toBe(201);
        const deleted = await admin.agent
            .delete(`/api/v1/employees/${created.id}`)
            .set('x-csrf-token', admin.csrfToken);
        expect(deleted.status).toBe(204);
        const missing = await admin.agent.get(`/api/v1/employees/${created.id}`);
        expect(missing.status).toBe(404);
        const stored = await pool.query('SELECT employee_id FROM notes WHERE id = $1', [note.body.data.id]);
        expect(stored.rows[0]?.employee_id).toBeNull();
    });
});
describe('employees authorization', () => {
    it('allows staff to read but not to create', async () => {
        const staff = await createStaffSession();
        const read = await staff.agent.get('/api/v1/employees');
        expect(read.status).toBe(200);
        const create = await staff.agent
            .post('/api/v1/employees')
            .set('x-csrf-token', staff.csrfToken)
            .send(employeePayload());
        expect(create.status).toBe(403);
        expect(create.body.error.code).toBe('FORBIDDEN');
    });
    it('rejects unauthenticated access with 401', async () => {
        const response = await request(app).get('/api/v1/employees');
        expect(response.status).toBe(401);
    });
});
