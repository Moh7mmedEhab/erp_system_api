import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { pool } from '../../src/config/db.js';
import { hashPassword } from '../../src/utils/password.js';

export const app = createApp();

export type TestAgent = ReturnType<typeof request.agent>;

export interface TestSession {
  agent: TestAgent;
  csrfToken: string;
  customerId: string;
}

export function uniqueEmail(prefix = 'user'): string {
  return `${prefix}-${randomUUID()}@example.com`;
}

export const DEFAULT_PASSWORD = 'Str0ngPassword';

export interface CreateTestCustomerOptions {
  email?: string;
  password?: string;
  name?: string;
  role?: string;
  status?: 'pending' | 'active' | 'disabled';
  employeeId?: string | null;
}

export async function createTestCustomer(
  options: CreateTestCustomerOptions = {},
): Promise<{ id: string; email: string; password: string }> {
  const email = (options.email ?? uniqueEmail()).toLowerCase();
  const password = options.password ?? DEFAULT_PASSWORD;
  const status = options.status ?? 'active';
  const passwordHash = await hashPassword(password);

  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO customers (name, email, password_hash, status, employee_id, email_verified_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [
      options.name ?? 'Test Customer',
      email,
      passwordHash,
      status,
      options.employeeId ?? null,
      status === 'active' ? new Date() : null,
    ],
  );

  const row = rows[0];
  if (!row) throw new Error('Failed to create test user');

  if (options.role) {
    await pool.query(
      `INSERT INTO customer_roles (customer_id, role_id)
       SELECT $1, id FROM roles WHERE name = $2`,
      [row.id, options.role],
    );
  }

  return { id: row.id, email, password };
}

export async function loginAs(email: string, password: string): Promise<TestSession> {
  const agent = request.agent(app);
  const response = await agent.post('/api/v1/auth/login').send({ email, password });

  if (response.status !== 200) {
    throw new Error(
      `Login failed for ${email} (${response.status}): ${JSON.stringify(response.body)}`,
    );
  }

  return {
    agent,
    csrfToken: response.body.data.csrf_token as string,
    customerId: response.body.data.customer.id as string,
  };
}

export async function createAdminSession(): Promise<TestSession> {
  const user = await createTestCustomer({ role: 'admin', name: 'Admin Tester' });
  return loginAs(user.email, user.password);
}

export async function createStaffSession(): Promise<TestSession> {
  const user = await createTestCustomer({ role: 'staff', name: 'Staff Tester' });
  return loginAs(user.email, user.password);
}

export async function closeDatabase(): Promise<void> {
  await pool.end();
}

export function authHeaders(session: TestSession): Record<string, string> {
  return { 'x-csrf-token': session.csrfToken };
}
