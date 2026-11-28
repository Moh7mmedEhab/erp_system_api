-- ===========================================================================
-- 003: rename authentication accounts from "users" to "customers"
--      and add the services catalog.
--
-- The rename is done in place so existing accounts, roles and audit history are
-- preserved. Sessions are dropped because the serialized session payload key
-- changes from userId to customerId (sessions are ephemeral anyway).
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Accounts: users -> customers
-- ---------------------------------------------------------------------------
ALTER TABLE users RENAME TO customers;

ALTER TABLE customers RENAME CONSTRAINT users_pkey TO customers_pkey;
ALTER TABLE customers RENAME CONSTRAINT users_employee_id_key TO customers_employee_id_key;
ALTER TABLE customers RENAME CONSTRAINT users_employee_id_fkey TO customers_employee_id_fkey;
ALTER INDEX users_email_key RENAME TO customers_email_key;
ALTER INDEX users_status_idx RENAME TO customers_status_idx;
ALTER TRIGGER users_set_updated_at ON customers RENAME TO customers_set_updated_at;

ALTER TABLE user_roles RENAME TO customer_roles;
ALTER TABLE customer_roles RENAME COLUMN user_id TO customer_id;
ALTER TABLE customer_roles RENAME CONSTRAINT user_roles_pkey TO customer_roles_pkey;
ALTER TABLE customer_roles
  RENAME CONSTRAINT user_roles_user_id_fkey TO customer_roles_customer_id_fkey;
ALTER TABLE customer_roles
  RENAME CONSTRAINT user_roles_role_id_fkey TO customer_roles_role_id_fkey;
ALTER INDEX user_roles_role_id_idx RENAME TO customer_roles_role_id_idx;

ALTER TABLE email_verification_tokens RENAME COLUMN user_id TO customer_id;
ALTER TABLE email_verification_tokens
  RENAME CONSTRAINT email_verification_tokens_user_id_fkey
  TO email_verification_tokens_customer_id_fkey;
ALTER INDEX email_verification_tokens_user_id_idx
  RENAME TO email_verification_tokens_customer_id_idx;

ALTER TABLE password_reset_tokens RENAME COLUMN user_id TO customer_id;
ALTER TABLE password_reset_tokens
  RENAME CONSTRAINT password_reset_tokens_user_id_fkey
  TO password_reset_tokens_customer_id_fkey;
ALTER INDEX password_reset_tokens_user_id_idx
  RENAME TO password_reset_tokens_customer_id_idx;

ALTER TABLE login_audit_logs RENAME COLUMN user_id TO customer_id;
ALTER TABLE login_audit_logs
  RENAME CONSTRAINT login_audit_logs_user_id_fkey TO login_audit_logs_customer_id_fkey;
ALTER INDEX login_audit_logs_user_id_idx RENAME TO login_audit_logs_customer_id_idx;

-- The session payload is JSON; the key changes, so old sessions cannot be read.
DELETE FROM sessions;

-- ---------------------------------------------------------------------------
-- Role + permission catalog terminology
-- ---------------------------------------------------------------------------
-- The self-registration persona is now "customer" rather than "user".
UPDATE roles SET name = 'customer' WHERE name = 'user';

UPDATE permissions SET key = 'customers:read'   WHERE key = 'users:read';
UPDATE permissions SET key = 'customers:create' WHERE key = 'users:create';
UPDATE permissions SET key = 'customers:update' WHERE key = 'users:update';
UPDATE permissions SET key = 'customers:delete' WHERE key = 'users:delete';

INSERT INTO permissions (key, description) VALUES
  ('services:read',   'List and view services'),
  ('services:create', 'Create services'),
  ('services:update', 'Update services'),
  ('services:delete', 'Delete services')
ON CONFLICT (key) DO UPDATE SET description = EXCLUDED.description;

-- ---------------------------------------------------------------------------
-- Services catalog
--
-- category 'maintenance' = scheduled/corrective maintenance work
--          'other'       = any other billable service
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS services (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 160),
  code        text NOT NULL CHECK (code ~ '^[A-Z0-9][A-Z0-9._-]{1,63}$'),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  category    text NOT NULL CHECK (category IN ('maintenance', 'other')),
  unit_price  numeric(14, 2) NOT NULL CHECK (unit_price >= 0),
  currency    text NOT NULL DEFAULT 'EGP' CHECK (currency ~ '^[A-Z]{3}$'),
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS services_code_key ON services (code);
CREATE INDEX IF NOT EXISTS services_name_idx ON services (lower(name));
CREATE INDEX IF NOT EXISTS services_category_idx ON services (category);
CREATE INDEX IF NOT EXISTS services_is_active_idx ON services (is_active);

DROP TRIGGER IF EXISTS services_set_updated_at ON services;
CREATE TRIGGER services_set_updated_at BEFORE UPDATE ON services
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
