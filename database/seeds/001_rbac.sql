-- ===========================================================================
-- Permissions catalog and base roles. Idempotent: safe to run repeatedly.
-- ===========================================================================

INSERT INTO permissions (key, description) VALUES
  ('customers:read',   'List and view customer accounts'),
  ('customers:create', 'Create customer accounts'),
  ('customers:update', 'Update customer accounts and their status'),
  ('customers:delete', 'Delete customer accounts'),
  ('roles:read',       'List roles and permissions'),
  ('roles:create',     'Create roles'),
  ('roles:update',     'Update roles and their permissions'),
  ('roles:delete',     'Delete roles'),
  ('roles:assign',     'Assign roles to customer accounts'),
  ('employees:read',   'List and view employees'),
  ('employees:create', 'Create employees'),
  ('employees:update', 'Update employees'),
  ('employees:delete', 'Delete employees'),
  ('notes:read',       'List and view financial notes'),
  ('notes:create',     'Create financial notes'),
  ('notes:update',     'Update financial notes'),
  ('notes:delete',     'Delete financial notes'),
  ('products:read',    'List and view products'),
  ('products:create',  'Create products'),
  ('products:update',  'Update products'),
  ('products:delete',  'Delete products'),
  ('services:read',    'List and view services'),
  ('services:create',  'Create services'),
  ('services:update',  'Update services'),
  ('services:delete',  'Delete services'),
  ('bills:read',       'List and view bills'),
  ('bills:create',     'Create bills'),
  ('bills:update',     'Update bills and change their status'),
  ('bills:delete',     'Delete draft bills'),
  ('audit:read',       'Read login audit logs')
ON CONFLICT (key) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO roles (name, description, is_system) VALUES
  ('admin',      'Full access to every module', true),
  ('manager',    'Operational management without account administration', true),
  ('accountant', 'Financial operations: notes and bills', true),
  ('staff',      'Read-only access to operational data', true),
  ('customer',   'Self-service account with no administrative privileges', true)
ON CONFLICT (name) DO UPDATE
  SET description = EXCLUDED.description, is_system = EXCLUDED.is_system;

-- admin: every permission
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.name = 'admin'
ON CONFLICT DO NOTHING;

-- manager: everything except customer/role administration
DELETE FROM role_permissions
WHERE role_id = (SELECT id FROM roles WHERE name = 'manager');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.key IN (
  'employees:read', 'employees:create', 'employees:update', 'employees:delete',
  'notes:read', 'notes:create', 'notes:update', 'notes:delete',
  'products:read', 'products:create', 'products:update', 'products:delete',
  'services:read', 'services:create', 'services:update', 'services:delete',
  'bills:read', 'bills:create', 'bills:update', 'bills:delete',
  'audit:read'
)
WHERE r.name = 'manager'
ON CONFLICT DO NOTHING;

-- accountant: financial modules only
DELETE FROM role_permissions
WHERE role_id = (SELECT id FROM roles WHERE name = 'accountant');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.key IN (
  'employees:read',
  'notes:read', 'notes:create', 'notes:update', 'notes:delete',
  'products:read', 'services:read',
  'bills:read', 'bills:create', 'bills:update', 'bills:delete'
)
WHERE r.name = 'accountant'
ON CONFLICT DO NOTHING;

-- staff: read-only
DELETE FROM role_permissions
WHERE role_id = (SELECT id FROM roles WHERE name = 'staff');

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.key IN (
  'employees:read', 'notes:read', 'products:read', 'services:read', 'bills:read'
)
WHERE r.name = 'staff'
ON CONFLICT DO NOTHING;

-- customer: no permissions at all (self-service endpoints only)
DELETE FROM role_permissions
WHERE role_id = (SELECT id FROM roles WHERE name = 'customer');
