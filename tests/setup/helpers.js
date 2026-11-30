import { randomUUID } from 'node:crypto';
import request from 'supertest';
import app from '../../src/app.js';
import { pool } from '../../src/config/db.js';
import { hashPassword } from '../../src/utils/password.js';
export { app };
export function uniqueEmail(prefix = 'user') {
    return `${prefix}-${randomUUID()}@example.com`;
}
export const DEFAULT_PASSWORD = 'Str0ngPassword!';
export async function createTestCustomer(options = {}) {
    const email = (options.email ?? uniqueEmail()).toLowerCase();
    const password = options.password ?? DEFAULT_PASSWORD;
    const status = options.status ?? 'active';
    const passwordHash = await hashPassword(password);
    const { rows } = await pool.query(`INSERT INTO customers (name, email, password_hash, status, employee_id, email_verified_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`, [
        options.name ?? 'Test Customer',
        email,
        passwordHash,
        status,
        options.employeeId ?? null,
        status === 'active' ? new Date() : null,
    ]);
    const row = rows[0];
    if (!row)
        throw new Error('Failed to create test user');
    if (options.role) {
        await pool.query(`INSERT INTO customer_roles (customer_id, role_id)
       SELECT $1, id FROM roles WHERE name = $2`, [row.id, options.role]);
    }
    return { id: row.id, email, password };
}
export async function loginAs(email, password) {
    const agent = request.agent(app);
    const response = await agent.post('/api/v1/auth/login').send({ email, password });
    if (response.status !== 200) {
        throw new Error(`Login failed for ${email} (${response.status}): ${JSON.stringify(response.body)}`);
    }
    return {
        agent,
        csrfToken: response.body.data.csrf_token,
        customerId: response.body.data.customer.id,
    };
}
export async function createAdminSession() {
    const user = await createTestCustomer({ role: 'admin', name: 'Admin Tester' });
    return loginAs(user.email, user.password);
}
export async function createStaffSession() {
    const user = await createTestCustomer({ role: 'staff', name: 'Staff Tester' });
    return loginAs(user.email, user.password);
}
export async function closeDatabase() {
    await pool.end();
}
export function authHeaders(session) {
    return { 'x-csrf-token': session.csrfToken };
}
