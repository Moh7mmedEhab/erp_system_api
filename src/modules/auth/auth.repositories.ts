import { pool } from '../../config/db.js';
import type { AuthAccountRow, LoginAuditRow } from './auth.types.js';
import type { PermissionKey } from '../roles/roles.constants.js';

const ACCOUNT_SELECT = `
  SELECT u.id, u.name, u.email, u.password_hash, u.profile_image, u.employee_id,
         u.status, u.email_verified_at, u.created_at, u.updated_at,
         COALESCE(array_agg(DISTINCT r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles,
         COALESCE(array_agg(DISTINCT p.key) FILTER (WHERE p.key IS NOT NULL), '{}') AS permissions
  FROM customers u
  LEFT JOIN customer_roles ur ON ur.customer_id = u.id
  LEFT JOIN roles r ON r.id = ur.role_id
  LEFT JOIN role_permissions rp ON rp.role_id = r.id
  LEFT JOIN permissions p ON p.id = rp.permission_id
`;

export interface CreateAccountInput {
  name: string;
  email: string;
  passwordHash: string;
}

export interface AuditEntry {
  customerId: string | null;
  attemptedEmail: string | null;
  success: boolean;
  failureReason: string | null;
  ip: string | null;
  userAgent: string | null;
}

export async function findAccountByEmail(email: string): Promise<AuthAccountRow | null> {
  const { rows } = await pool.query<AuthAccountRow>(
    `${ACCOUNT_SELECT} WHERE u.email = $1 GROUP BY u.id`,
    [email],
  );
  return rows[0] ?? null;
}

export async function findAccountById(id: string): Promise<AuthAccountRow | null> {
  const { rows } = await pool.query<AuthAccountRow>(
    `${ACCOUNT_SELECT} WHERE u.id = $1 GROUP BY u.id`,
    [id],
  );
  return rows[0] ?? null;
}

export async function createAccount(input: CreateAccountInput): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO customers (name, email, password_hash, status)
     VALUES ($1, $2, $3, 'pending')
     RETURNING id`,
    [input.name, input.email, input.passwordHash],
  );
  const row = rows[0];
  if (!row) throw new Error('Failed to create account');
  return row.id;
}

export async function assignRoleByName(customerId: string, roleName: string): Promise<void> {
  await pool.query(
    `INSERT INTO customer_roles (customer_id, role_id)
     SELECT $1, id FROM roles WHERE name = $2
     ON CONFLICT DO NOTHING`,
    [customerId, roleName],
  );
}

export async function markEmailVerified(customerId: string): Promise<void> {
  await pool.query(
    `UPDATE customers
     SET email_verified_at = now(),
         status = CASE WHEN status = 'pending' THEN 'active' ELSE status END
     WHERE id = $1`,
    [customerId],
  );
}

export async function updatePasswordHash(customerId: string, passwordHash: string): Promise<void> {
  await pool.query('UPDATE customers SET password_hash = $2 WHERE id = $1', [customerId, passwordHash]);
}

export async function createVerificationToken(
  customerId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await pool.query(
    `INSERT INTO email_verification_tokens (customer_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [customerId, tokenHash, expiresAt],
  );
}

/** Atomically consumes a token; returns the owning user id or null. */
export async function consumeVerificationToken(tokenHash: string): Promise<string | null> {
  const { rows } = await pool.query<{ customer_id: string }>(
    `UPDATE email_verification_tokens
     SET used_at = now()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
     RETURNING customer_id`,
    [tokenHash],
  );
  return rows[0]?.customer_id ?? null;
}

export async function invalidateVerificationTokens(customerId: string): Promise<void> {
  await pool.query(
    `UPDATE email_verification_tokens SET used_at = now()
     WHERE customer_id = $1 AND used_at IS NULL`,
    [customerId],
  );
}

export async function createPasswordResetToken(
  customerId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await pool.query(
    `INSERT INTO password_reset_tokens (customer_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [customerId, tokenHash, expiresAt],
  );
}

export async function consumePasswordResetToken(tokenHash: string): Promise<string | null> {
  const { rows } = await pool.query<{ customer_id: string }>(
    `UPDATE password_reset_tokens
     SET used_at = now()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
     RETURNING customer_id`,
    [tokenHash],
  );
  return rows[0]?.customer_id ?? null;
}

export async function findValidPasswordResetToken(
  tokenHash: string,
): Promise<{ customerId: string; expiresAt: Date } | null> {
  const { rows } = await pool.query<{ customer_id: string; expires_at: Date }>(
    `SELECT customer_id, expires_at FROM password_reset_tokens
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
    [tokenHash],
  );
  const row = rows[0];
  return row ? { customerId: row.customer_id, expiresAt: row.expires_at } : null;
}

export async function invalidatePasswordResetTokens(customerId: string): Promise<void> {
  await pool.query(
    `UPDATE password_reset_tokens SET used_at = now()
     WHERE customer_id = $1 AND used_at IS NULL`,
    [customerId],
  );
}

export async function revokeAllSessionsForCustomer(customerId: string): Promise<void> {
  await pool.query(`DELETE FROM sessions WHERE data->>'customerId' = $1`, [customerId]);
}

export async function insertLoginAudit(entry: AuditEntry): Promise<void> {
  await pool.query(
    `INSERT INTO login_audit_logs
       (customer_id, attempted_email, success, failure_reason, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      entry.customerId,
      entry.attemptedEmail,
      entry.success,
      entry.failureReason,
      entry.ip,
      entry.userAgent,
    ],
  );
}

export interface AuditQuery {
  customerId: string | null;
  success: boolean | null;
  limit: number;
  offset: number;
}

export async function listLoginAudits(
  query: AuditQuery,
): Promise<{ items: LoginAuditRow[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (query.customerId) {
    params.push(query.customerId);
    conditions.push(`customer_id = $${params.length}`);
  }
  if (query.success !== null) {
    params.push(query.success);
    conditions.push(`success = $${params.length}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const countResult = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM login_audit_logs ${where}`,
    params,
  );

  const listParams = [...params, query.limit, query.offset];
  const { rows } = await pool.query<LoginAuditRow>(
    `SELECT id, customer_id, attempted_email, success, failure_reason, ip_address, user_agent, created_at
     FROM login_audit_logs
     ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return { items: rows, total: countResult.rows[0]?.count ?? 0 };
}

export function permissionsOf(row: AuthAccountRow): PermissionKey[] {
  return row.permissions as PermissionKey[];
}
