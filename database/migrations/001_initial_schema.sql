-- ===========================================================================
-- ERP System API - initial schema
-- PostgreSQL 14+ (uses gen_random_uuid() from core, no extension required)
--
-- Money columns are NUMERIC(14,2)/(16,2): exact decimal arithmetic, never
-- floating point. Quantities are NUMERIC(12,3).
-- ===========================================================================

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Employees (HR records, independent of authentication accounts)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS employees (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name           text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  phone          text NOT NULL CHECK (phone ~ '^\+?[0-9][0-9 ()\-]{6,19}$'),
  email          text NOT NULL CHECK (email = lower(email)),
  salary         numeric(14, 2) NOT NULL CHECK (salary >= 0),
  contract_since date NOT NULL CHECK (contract_since <= CURRENT_DATE),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS employees_email_key ON employees (lower(email));
CREATE INDEX IF NOT EXISTS employees_name_idx ON employees (lower(name));

-- ---------------------------------------------------------------------------
-- Users (authentication accounts; optionally linked to one employee)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name              text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  email             text NOT NULL CHECK (email = lower(email)),
  password_hash     text NOT NULL,
  profile_image     text,
  employee_id       uuid UNIQUE REFERENCES employees (id) ON DELETE SET NULL,
  status            text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'active', 'disabled')),
  email_verified_at timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_key ON users (email);
CREATE INDEX IF NOT EXISTS users_status_idx ON users (status);

-- ---------------------------------------------------------------------------
-- RBAC
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (name ~ '^[a-z][a-z0-9_-]{1,49}$'),
  description text,
  is_system   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS roles_name_key ON roles (name);

CREATE TABLE IF NOT EXISTS permissions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key         text NOT NULL CHECK (key ~ '^[a-z]+:[a-z]+$'),
  description text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS permissions_key_key ON permissions (key);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  role_id    uuid NOT NULL REFERENCES roles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);

CREATE INDEX IF NOT EXISTS user_roles_role_id_idx ON user_roles (role_id);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id       uuid NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES permissions (id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, permission_id)
);

CREATE INDEX IF NOT EXISTS role_permissions_permission_id_idx
  ON role_permissions (permission_id);

-- ---------------------------------------------------------------------------
-- Notes: daily income / expense transactions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notes (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type             text NOT NULL CHECK (type IN ('income', 'expense')),
  title            text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 160),
  description      text CHECK (description IS NULL OR char_length(description) <= 2000),
  category         text NOT NULL CHECK (category ~ '^[a-z][a-z0-9_-]{1,49}$'),
  amount           numeric(14, 2) NOT NULL CHECK (amount > 0),
  currency         text NOT NULL DEFAULT 'EGP' CHECK (currency ~ '^[A-Z]{3}$'),
  employee_id      uuid REFERENCES employees (id) ON DELETE SET NULL,
  transaction_date date NOT NULL,
  created_by       uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS notes_type_idx ON notes (type);
CREATE INDEX IF NOT EXISTS notes_category_idx ON notes (category);
CREATE INDEX IF NOT EXISTS notes_transaction_date_idx ON notes (transaction_date DESC);
CREATE INDEX IF NOT EXISTS notes_employee_id_idx ON notes (employee_id);
CREATE INDEX IF NOT EXISTS notes_created_by_idx ON notes (created_by);

-- ---------------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS products (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 160),
  sku         text NOT NULL CHECK (sku ~ '^[A-Z0-9][A-Z0-9._-]{1,63}$'),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  unit_price  numeric(14, 2) NOT NULL CHECK (unit_price >= 0),
  currency    text NOT NULL DEFAULT 'EGP' CHECK (currency ~ '^[A-Z]{3}$'),
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS products_sku_key ON products (sku);
CREATE INDEX IF NOT EXISTS products_name_idx ON products (lower(name));
CREATE INDEX IF NOT EXISTS products_is_active_idx ON products (is_active);

-- ---------------------------------------------------------------------------
-- Bills and bill items
--
-- bill.type   sales    = money owed to us by a customer
--             purchase = money we owe a supplier
-- bill.status draft     -> editable; no financial effect
--             issued    -> finalized; items/totals frozen
--             paid      -> settled; terminal
--             cancelled -> void; terminal
-- ---------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS bill_number_seq AS bigint START WITH 1;

CREATE TABLE IF NOT EXISTS bills (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_number       text NOT NULL,
  type              text NOT NULL CHECK (type IN ('sales', 'purchase')),
  status            text NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'issued', 'paid', 'cancelled')),
  counterparty_name text NOT NULL CHECK (char_length(btrim(counterparty_name)) BETWEEN 2 AND 160),
  issue_date        date NOT NULL,
  due_date          date,
  tax_rate          numeric(5, 2) NOT NULL DEFAULT 0 CHECK (tax_rate >= 0 AND tax_rate <= 100),
  subtotal          numeric(16, 2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  tax_amount        numeric(16, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  discount_amount   numeric(16, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total_amount      numeric(16, 2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  currency          text NOT NULL DEFAULT 'EGP' CHECK (currency ~ '^[A-Z]{3}$'),
  notes             text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  created_by        uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bills_due_date_after_issue CHECK (due_date IS NULL OR due_date >= issue_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS bills_bill_number_key ON bills (bill_number);
CREATE INDEX IF NOT EXISTS bills_status_idx ON bills (status);
CREATE INDEX IF NOT EXISTS bills_type_idx ON bills (type);
CREATE INDEX IF NOT EXISTS bills_issue_date_idx ON bills (issue_date DESC);
CREATE INDEX IF NOT EXISTS bills_created_by_idx ON bills (created_by);

CREATE TABLE IF NOT EXISTS bill_items (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_id      uuid NOT NULL REFERENCES bills (id) ON DELETE CASCADE,
  product_id   uuid REFERENCES products (id) ON DELETE SET NULL,
  product_name text NOT NULL CHECK (char_length(btrim(product_name)) BETWEEN 1 AND 160),
  quantity     numeric(12, 3) NOT NULL CHECK (quantity > 0),
  unit_price   numeric(14, 2) NOT NULL CHECK (unit_price >= 0),
  line_total   numeric(16, 2) NOT NULL CHECK (line_total >= 0),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bill_items_bill_id_idx ON bill_items (bill_id);
CREATE INDEX IF NOT EXISTS bill_items_product_id_idx ON bill_items (product_id);

-- ---------------------------------------------------------------------------
-- Authentication support tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS email_verification_tokens_hash_key
  ON email_verification_tokens (token_hash);
CREATE INDEX IF NOT EXISTS email_verification_tokens_user_id_idx
  ON email_verification_tokens (user_id);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS password_reset_tokens_hash_key
  ON password_reset_tokens (token_hash);
CREATE INDEX IF NOT EXISTS password_reset_tokens_user_id_idx
  ON password_reset_tokens (user_id);

-- Session rows store the SHA-256 hash of the session id, never the raw id.
CREATE TABLE IF NOT EXISTS sessions (
  sid_hash   text PRIMARY KEY,
  data       jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS login_audit_logs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid REFERENCES users (id) ON DELETE SET NULL,
  attempted_email text,
  success         boolean NOT NULL,
  failure_reason  text,
  ip_address      inet,
  user_agent      text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS login_audit_logs_user_id_idx
  ON login_audit_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS login_audit_logs_created_at_idx
  ON login_audit_logs (created_at DESC);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS employees_set_updated_at ON employees;
CREATE TRIGGER employees_set_updated_at BEFORE UPDATE ON employees
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS users_set_updated_at ON users;
CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS roles_set_updated_at ON roles;
CREATE TRIGGER roles_set_updated_at BEFORE UPDATE ON roles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS notes_set_updated_at ON notes;
CREATE TRIGGER notes_set_updated_at BEFORE UPDATE ON notes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS products_set_updated_at ON products;
CREATE TRIGGER products_set_updated_at BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS bills_set_updated_at ON bills;
CREATE TRIGGER bills_set_updated_at BEFORE UPDATE ON bills
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
