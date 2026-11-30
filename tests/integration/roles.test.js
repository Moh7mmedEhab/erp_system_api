import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { DEFAULT_PASSWORD, app, closeDatabase, createAdminSession, createStaffSession, createTestCustomer, loginAs, uniqueEmail, } from '../setup/helpers.js';
import { resetTestDatabase } from '../setup/test-database.js';
import { PERMISSION_KEYS } from '../../src/modules/roles/roles.constants.js';
beforeAll(async () => {
    await resetTestDatabase();
});
afterAll(async () => {
    await closeDatabase();
});
const MISSING_ID = '00000000-0000-4000-8000-000000000000';
let counter = 0;
async function createRole(session, overrides = {}) {
    counter += 1;
    const response = await session.agent
        .post('/api/v1/roles')
        .set('x-csrf-token', session.csrfToken)
        .send({
        name: `custom-role-${counter}`,
        description: 'Custom role',
        permissions: ['notes:read'],
        ...overrides,
    });
    if (response.status !== 201) {
        throw new Error(`Role creation failed: ${JSON.stringify(response.body)}`);
    }
    return response.body.data;
}
async function findRoleByName(session, name) {
    const response = await session.agent.get('/api/v1/roles?limit=100');
    expect(response.status).toBe(200);
    const role = response.body.data.find((item) => item.name === name);
    if (!role)
        throw new Error(`Role ${name} was not found`);
    return role;
}
describe('role retrieval', () => {
    it('returns a role with its permissions', async () => {
        const admin = await createAdminSession();
        const created = await createRole(admin, {
            name: 'retrieval-role',
            description: 'Retrieval test',
            permissions: ['notes:read', 'bills:read'],
        });
        const response = await admin.agent.get(`/api/v1/roles/${created.id}`);
        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({
            id: created.id,
            name: 'retrieval-role',
            description: 'Retrieval test',
            isSystem: false,
            customerCount: 0,
        });
        const permissions = response.body.data.permissions;
        expect(permissions).toHaveLength(2);
        expect(permissions).toEqual(expect.arrayContaining(['notes:read', 'bills:read']));
    });
    it('returns 404 for an unknown role', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent.get(`/api/v1/roles/${MISSING_ID}`);
        expect(response.status).toBe(404);
        expect(response.body.error.code).toBe('NOT_FOUND');
    });
    it('rejects a malformed role id with 400', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent.get('/api/v1/roles/not-a-uuid');
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });
});
describe('role updates', () => {
    it('replaces permissions and applies them on the next request', async () => {
        const admin = await createAdminSession();
        const role = await createRole(admin, {
            name: 'permission-flip',
            permissions: ['notes:read'],
        });
        const holder = await createTestCustomer({ role: 'permission-flip' });
        const session = await loginAs(holder.email, holder.password);
        const before = await session.agent.get('/api/v1/employees');
        expect(before.status).toBe(403);
        const updated = await admin.agent
            .patch(`/api/v1/roles/${role.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ permissions: ['notes:read', 'employees:read'] });
        expect(updated.status).toBe(200);
        expect(updated.body.data.permissions).toEqual(expect.arrayContaining(['notes:read', 'employees:read']));
        const after = await session.agent.get('/api/v1/employees');
        expect(after.status).toBe(200);
        const me = await session.agent.get('/api/v1/auth/me');
        expect(me.body.data.permissions).toContain('employees:read');
    });
    it('prevents a role editor from granting itself permissions it does not hold', async () => {
        const admin = await createAdminSession();
        const role = await createRole(admin, {
            name: 'limited-role-editor',
            permissions: ['roles:read', 'roles:update'],
        });
        const user = await createTestCustomer({ role: role.name });
        const editor = await loginAs(user.email, user.password);

        const escalation = await editor.agent
            .patch(`/api/v1/roles/${role.id}`)
            .set('x-csrf-token', editor.csrfToken)
            .send({ permissions: PERMISSION_KEYS });

        expect.soft(escalation.status).toBe(403);
        expect.soft(escalation.body.error.code).toBe('FORBIDDEN');

        const currentAccount = await editor.agent.get('/api/v1/auth/me');
        expect.soft(currentAccount.body.data.permissions).not.toContain('customers:create');

        const attemptedAdmin = await editor.agent
            .post('/api/v1/customers')
            .set('x-csrf-token', editor.csrfToken)
            .send({
                name: 'Escalated Administrator',
                email: uniqueEmail('escalated-admin'),
                password: DEFAULT_PASSWORD,
                status: 'active',
                roles: ['admin'],
            });
        expect.soft(attemptedAdmin.status).toBe(403);
    });
    it('prevents role creators from granting permissions they do not hold', async () => {
        const admin = await createAdminSession();
        const role = await createRole(admin, {
            name: 'limited-role-creator',
            permissions: ['roles:read', 'roles:create'],
        });
        const user = await createTestCustomer({ role: role.name });
        const creator = await loginAs(user.email, user.password);

        const response = await creator.agent
            .post('/api/v1/roles')
            .set('x-csrf-token', creator.csrfToken)
            .send({ name: 'grant-too-much', permissions: ['customers:delete'] });

        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe('FORBIDDEN');
    });
    it('renames a role and clears its description', async () => {
        const admin = await createAdminSession();
        const role = await createRole(admin, {
            name: 'rename-source',
            description: 'Before rename',
        });
        const renamed = await admin.agent
            .patch(`/api/v1/roles/${role.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ name: 'rename-target', description: null });
        expect(renamed.status).toBe(200);
        expect(renamed.body.data).toMatchObject({
            name: 'rename-target',
            description: null,
        });
        const found = await findRoleByName(admin, 'rename-target');
        expect(found.id).toBe(role.id);
    });
    it('rejects renaming a role onto an existing name', async () => {
        const admin = await createAdminSession();
        await createRole(admin, { name: 'taken-name' });
        const other = await createRole(admin, { name: 'free-name' });
        const response = await admin.agent
            .patch(`/api/v1/roles/${other.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ name: 'taken-name' });
        expect(response.status).toBe(409);
        expect(response.body.error.message).toMatch(/role with this name/i);
    });
    it('rejects unknown permission keys and duplicates', async () => {
        const admin = await createAdminSession();
        const role = await createRole(admin, { name: 'permission-guard' });
        const id = role.id;
        const unknown = await admin.agent
            .patch(`/api/v1/roles/${id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ permissions: ['notes:destroy'] });
        expect(unknown.status).toBe(400);
        expect(unknown.body.error.code).toBe('VALIDATION_ERROR');
        const duplicate = await admin.agent
            .patch(`/api/v1/roles/${id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ permissions: ['notes:read', 'notes:read'] });
        expect(duplicate.status).toBe(400);
    });
    it('rejects an empty update payload', async () => {
        const admin = await createAdminSession();
        const role = await createRole(admin, { name: 'empty-update' });
        const response = await admin.agent
            .patch(`/api/v1/roles/${role.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({});
        expect(response.status).toBe(400);
        expect(response.body.error.code).toBe('VALIDATION_ERROR');
    });
    it('returns 404 when updating an unknown role', async () => {
        const admin = await createAdminSession();
        const response = await admin.agent
            .patch(`/api/v1/roles/${MISSING_ID}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ description: 'Nowhere' });
        expect(response.status).toBe(404);
    });
});
describe('system role protection', () => {
    it('refuses to rename or re-permission the admin role', async () => {
        const admin = await createAdminSession();
        const adminRole = await findRoleByName(admin, 'admin');
        expect(adminRole.isSystem).toBe(true);
        const permissions = await admin.agent
            .patch(`/api/v1/roles/${adminRole.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ permissions: ['notes:read'] });
        expect(permissions.status).toBe(409);
        expect(permissions.body.error.message).toMatch(/system role/i);
        const rename = await admin.agent
            .patch(`/api/v1/roles/${adminRole.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ name: 'superuser' });
        expect(rename.status).toBe(409);
        // The role and its grants are untouched, so the last-admin guard still works.
        const unchanged = await findRoleByName(admin, 'admin');
        expect(unchanged.id).toBe(adminRole.id);
        const permissionsAfter = unchanged.permissions;
        expect(permissionsAfter.length).toBe(30);
    });
    it('still allows a system role description to be updated', async () => {
        const admin = await createAdminSession();
        const staffRole = await findRoleByName(admin, 'staff');
        const response = await admin.agent
            .patch(`/api/v1/roles/${staffRole.id}`)
            .set('x-csrf-token', admin.csrfToken)
            .send({ description: 'Read-only operational access' });
        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({
            name: 'staff',
            isSystem: true,
            description: 'Read-only operational access',
        });
    });
});
describe('roles authorization', () => {
    it('rejects staff from reading roles with 403', async () => {
        const staff = await createStaffSession();
        const list = await staff.agent.get('/api/v1/roles');
        expect(list.status).toBe(403);
        const permissions = await staff.agent.get('/api/v1/roles/permissions');
        expect(permissions.status).toBe(403);
    });
    it('rejects unauthenticated access with 401', async () => {
        const response = await request(app).get('/api/v1/roles');
        expect(response.status).toBe(401);
    });
});
