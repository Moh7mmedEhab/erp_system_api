import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  DEFAULT_PASSWORD,
  app,
  closeDatabase,
  createAdminSession,
  createStaffSession,
  createTestCustomer,
  loginAs,
  uniqueEmail,
  type TestSession,
} from '../setup/helpers.js';
import { resetTestDatabase } from '../setup/test-database.js';
import { pool } from '../../src/config/db.js';

beforeAll(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

async function adminCreateCustomer(
  admin: TestSession,
  body: Record<string, unknown>,
): Promise<{ id: string; email: string; password: string }> {
  const email = (body.email as string | undefined) ?? uniqueEmail('created');
  const password = (body.password as string | undefined) ?? DEFAULT_PASSWORD;
  const response = await admin.agent
    .post('/api/v1/customers')
    .set('x-csrf-token', admin.csrfToken)
    .send({ name: 'Created Customer', email, password, ...body });

  if (response.status !== 201) {
    throw new Error(`Admin create user failed: ${JSON.stringify(response.body)}`);
  }
  return { id: response.body.data.id as string, email, password };
}

describe('customer administration authorization', () => {
  it('rejects a staff user listing accounts with 403', async () => {
    const staff = await createStaffSession();
    const response = await staff.agent.get('/api/v1/customers');
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('rejects unauthenticated access with 401', async () => {
    const response = await request(app).get('/api/v1/customers');
    expect(response.status).toBe(401);
  });

  it('lets an admin list customers without exposing password hashes', async () => {
    const admin = await createAdminSession();
    await adminCreateCustomer(admin, { name: 'Listed Customer' });

    const response = await admin.agent.get('/api/v1/customers?limit=50');
    expect(response.status).toBe(200);
    expect(Array.isArray(response.body.data)).toBe(true);
    expect(response.body.meta.total).toBeGreaterThan(0);
    expect(JSON.stringify(response.body)).not.toContain('password_hash');
    expect(JSON.stringify(response.body)).not.toContain('$2b$');
  });

  it('creates an account that can log in with the assigned role', async () => {
    const admin = await createAdminSession();
    const created = await adminCreateCustomer(admin, { roles: ['staff'] });

    const login = await loginAs(created.email, created.password);
    const me = await login.agent.get('/api/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.roles).toEqual(['staff']);
    expect(me.body.data.permissions).toContain('products:read');
    expect(me.body.data.permissions).not.toContain('customers:read');
  });

  it('prevents an admin from changing their own roles', async () => {
    const admin = await createAdminSession();
    const response = await admin.agent
      .patch(`/api/v1/customers/${admin.customerId}`)
      .set('x-csrf-token', admin.csrfToken)
      .send({ roles: ['customer'] });

    expect(response.status).toBe(403);
    expect(response.body.error.message).toMatch(/your own roles/i);
  });

  it('prevents an admin from deleting their own account', async () => {
    const admin = await createAdminSession();
    const response = await admin.agent
      .delete(`/api/v1/customers/${admin.customerId}`)
      .set('x-csrf-token', admin.csrfToken);

    expect(response.status).toBe(403);
  });

  it('refuses to demote the last administrator', async () => {
    const admin = await createAdminSession();
    // Make this admin the only one in the system.
    await pool.query(
      `DELETE FROM customer_roles
       WHERE role_id = (SELECT id FROM roles WHERE name = 'admin') AND customer_id <> $1`,
      [admin.customerId],
    );

    const role = await admin.agent
      .post('/api/v1/roles')
      .set('x-csrf-token', admin.csrfToken)
      .send({
        name: 'user-admin',
        permissions: ['customers:read', 'customers:update', 'customers:delete', 'roles:assign'],
      });
    expect(role.status).toBe(201);

    const operator = await adminCreateCustomer(admin, { roles: ['user-admin'] });
    const operatorSession = await loginAs(operator.email, operator.password);

    const demote = await operatorSession.agent
      .patch(`/api/v1/customers/${admin.customerId}`)
      .set('x-csrf-token', operatorSession.csrfToken)
      .send({ roles: ['customer'] });

    expect(demote.status).toBe(409);
    expect(demote.body.error.message).toMatch(/without an administrator/i);
  });

  it("requires roles:assign to change another account's roles", async () => {
    const admin = await createAdminSession();
    const role = await admin.agent
      .post('/api/v1/roles')
      .set('x-csrf-token', admin.csrfToken)
      .send({
        name: 'customer-editor',
        permissions: ['customers:read', 'customers:create', 'customers:update'],
      });
    expect(role.status).toBe(201);

    const target = await adminCreateCustomer(admin, { roles: ['customer'] });
    const editor = await adminCreateCustomer(admin, { roles: ['customer-editor'] });
    const editorSession = await loginAs(editor.email, editor.password);

    const update = await editorSession.agent
      .patch(`/api/v1/customers/${target.id}`)
      .set('x-csrf-token', editorSession.csrfToken)
      .send({ roles: ['customer'] });
    expect(update.status).toBe(403);
    expect(update.body.error.message).toMatch(/roles:assign/i);

    const create = await editorSession.agent
      .post('/api/v1/customers')
      .set('x-csrf-token', editorSession.csrfToken)
      .send({ name: 'Minted', email: uniqueEmail('minted'), password: DEFAULT_PASSWORD });
    expect(create.status).toBe(403);
    expect(create.body.error.message).toMatch(/roles:assign/i);
  });

  it('prevents granting a role with permissions the caller does not hold', async () => {
    const admin = await createAdminSession();
    const role = await admin.agent
      .post('/api/v1/roles')
      .set('x-csrf-token', admin.csrfToken)
      .send({
        name: 'limited-assigner',
        permissions: ['customers:read', 'customers:create', 'customers:update', 'roles:assign'],
      });
    expect(role.status).toBe(201);

    const target = await adminCreateCustomer(admin, { roles: ['customer'] });
    const assigner = await adminCreateCustomer(admin, { roles: ['limited-assigner'] });
    const assignerSession = await loginAs(assigner.email, assigner.password);

    const escalate = await assignerSession.agent
      .patch(`/api/v1/customers/${target.id}`)
      .set('x-csrf-token', assignerSession.csrfToken)
      .send({ roles: ['admin'] });
    expect(escalate.status).toBe(403);
    expect(escalate.body.error.message).toMatch(/permissions you do not have/i);

    // `staff` also carries permissions the assigner does not hold.
    const staff = await assignerSession.agent
      .patch(`/api/v1/customers/${target.id}`)
      .set('x-csrf-token', assignerSession.csrfToken)
      .send({ roles: ['staff'] });
    expect(staff.status).toBe(403);

    // A role with no permissions is within the assigner's authority.
    const allowed = await assignerSession.agent
      .patch(`/api/v1/customers/${target.id}`)
      .set('x-csrf-token', assignerSession.csrfToken)
      .send({ roles: ['customer'] });
    expect(allowed.status).toBe(200);
  });
});

describe('customer lookup', () => {
  it('returns the caller profile from the self-service endpoint', async () => {
    const user = await createTestCustomer({ name: 'Self Service', role: 'staff' });
    const session = await loginAs(user.email, user.password);

    const response = await session.agent.get('/api/v1/customers/me');

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      id: user.id,
      name: 'Self Service',
      email: user.email,
      status: 'active',
      roles: ['staff'],
    });
    expect(JSON.stringify(response.body)).not.toContain('password_hash');
  });

  it('lets an admin fetch a single customer without secrets', async () => {
    const admin = await createAdminSession();
    const created = await adminCreateCustomer(admin, {
      name: 'Lookup Target',
      roles: ['customer'],
    });

    const response = await admin.agent.get(`/api/v1/customers/${created.id}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toMatchObject({
      id: created.id,
      email: created.email,
      roles: ['customer'],
    });
    expect(JSON.stringify(response.body)).not.toContain('password_hash');
    expect(JSON.stringify(response.body)).not.toContain('$2b$');
  });

  it('returns 404 for an unknown customer', async () => {
    const admin = await createAdminSession();

    const response = await admin.agent.get(
      '/api/v1/customers/00000000-0000-4000-8000-000000000000',
    );

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('rejects a malformed customer id with 400', async () => {
    const admin = await createAdminSession();

    const response = await admin.agent.get('/api/v1/customers/not-a-uuid');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('role-based access control', () => {
  it('grants access according to assigned permissions', async () => {
    const staff = await createStaffSession();

    const read = await staff.agent.get('/api/v1/products');
    expect(read.status).toBe(200);

    const create = await staff.agent
      .post('/api/v1/products')
      .set('x-csrf-token', staff.csrfToken)
      .send({ name: 'Nope', sku: 'NOPE-1', unit_price: '10.00' });
    expect(create.status).toBe(403);
  });

  it('applies role changes immediately to new requests', async () => {
    const admin = await createAdminSession();
    const created = await adminCreateCustomer(admin, { roles: ['customer'] });
    const session = await loginAs(created.email, created.password);

    const before = await session.agent.get('/api/v1/employees');
    expect(before.status).toBe(403);

    await admin.agent
      .patch(`/api/v1/customers/${created.id}`)
      .set('x-csrf-token', admin.csrfToken)
      .send({ roles: ['staff'] });

    const after = await session.agent.get('/api/v1/employees');
    expect(after.status).toBe(200);
  });

  it('exposes the permission catalog', async () => {
    const admin = await createAdminSession();
    const response = await admin.agent.get('/api/v1/roles/permissions');

    expect(response.status).toBe(200);
    const keys = (response.body.data as Array<{ key: string }>).map((p) => p.key);
    expect(keys).toContain('customers:read');
    expect(keys).toContain('bills:delete');
    expect(keys).toContain('roles:assign');
    expect(keys.length).toBe(30);
  });

  it('rejects unknown permission keys when creating a role', async () => {
    const admin = await createAdminSession();
    const response = await admin.agent
      .post('/api/v1/roles')
      .set('x-csrf-token', admin.csrfToken)
      .send({ name: 'bogus-role', permissions: ['customers:destroy'] });

    expect(response.status).toBe(400);
  });

  it('protects system roles from deletion', async () => {
    const admin = await createAdminSession();
    const roles = await admin.agent.get('/api/v1/roles?limit=50');
    const adminRole = (roles.body.data as Array<{ id: string; name: string }>).find(
      (role) => role.name === 'admin',
    );
    expect(adminRole).toBeTruthy();

    const response = await admin.agent
      .delete(`/api/v1/roles/${adminRole?.id}`)
      .set('x-csrf-token', admin.csrfToken);

    expect(response.status).toBe(409);
  });

  it('refuses to delete a role that is still assigned', async () => {
    const admin = await createAdminSession();
    const role = await admin.agent
      .post('/api/v1/roles')
      .set('x-csrf-token', admin.csrfToken)
      .send({ name: 'temp-role', permissions: ['notes:read'] });
    expect(role.status).toBe(201);

    await adminCreateCustomer(admin, { roles: ['temp-role'] });

    const response = await admin.agent
      .delete(`/api/v1/roles/${role.body.data.id}`)
      .set('x-csrf-token', admin.csrfToken);

    expect(response.status).toBe(409);
    expect(response.body.error.message).toMatch(/assigned/i);
  });
});

describe('login audit log', () => {
  it('records successful and failed attempts without secrets', async () => {
    const user = await createTestCustomer();

    await loginAs(user.email, user.password);
    await request(app)
      .post('/api/v1/auth/login')
      .send({ email: user.email, password: 'Wr0ngPassword1' });

    const { rows } = await pool.query<{
      success: boolean;
      failure_reason: string | null;
      attempted_email: string | null;
      ip_address: string | null;
    }>(
      `SELECT success, failure_reason, attempted_email, ip_address
       FROM login_audit_logs WHERE attempted_email = $1 ORDER BY created_at ASC`,
      [user.email],
    );

    expect(rows.some((row) => row.success)).toBe(true);
    expect(rows.some((row) => !row.success && row.failure_reason === 'wrong_password')).toBe(true);

    const serialized = JSON.stringify(rows);
    expect(serialized).not.toContain(user.password);
    expect(serialized).not.toContain('Wr0ngPassword1');
  });

  it('limits customers to their own history', async () => {
    const alice = await createTestCustomer();
    const bob = await createTestCustomer();
    const aliceSession = await loginAs(alice.email, alice.password);

    const own = await aliceSession.agent.get('/api/v1/auth/login-history');
    expect(own.status).toBe(200);
    const ownItems = own.body.data as Array<{ customerId: string }>;
    expect(ownItems.length).toBeGreaterThan(0);
    expect(ownItems.every((item) => item.customerId === alice.id)).toBe(true);

    const other = await aliceSession.agent.get(
      `/api/v1/auth/login-history?customer_id=${bob.id}`,
    );
    expect(other.status).toBe(403);
  });

  it('lets an auditor read every history', async () => {
    const auditor = await createAdminSession();
    const response = await auditor.agent.get('/api/v1/auth/login-history?limit=100');

    expect(response.status).toBe(200);
    expect(response.body.meta.total).toBeGreaterThan(0);
  });
});

describe('account deletion', () => {
  it('revokes the deleted user session and keeps audit rows', async () => {
    const admin = await createAdminSession();
    const created = await adminCreateCustomer(admin, { roles: ['staff'] });
    const session = await loginAs(created.email, created.password);

    const deleted = await admin.agent
      .delete(`/api/v1/customers/${created.id}`)
      .set('x-csrf-token', admin.csrfToken);
    expect(deleted.status).toBe(204);

    const me = await session.agent.get('/api/v1/auth/me');
    expect(me.status).toBe(401);

    const audit = await pool.query(
      'SELECT 1 FROM login_audit_logs WHERE customer_id IS NULL AND attempted_email = $1',
      [created.email],
    );
    expect(audit.rowCount).toBeGreaterThan(0);
  });
});
