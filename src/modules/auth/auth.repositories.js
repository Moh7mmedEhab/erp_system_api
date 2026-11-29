import { pool } from '../../config/db.js';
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
export async function findAccountByEmail(email) {
    const { rows } = await pool.query(`${ACCOUNT_SELECT} WHERE u.email = $1 GROUP BY u.id`, [email]);
    return rows[0] ?? null;
}
export async function findAccountById(id) {
    const { rows } = await pool.query(`${ACCOUNT_SELECT} WHERE u.id = $1 GROUP BY u.id`, [id]);
    return rows[0] ?? null;
}
export async function createAccount(input) {
    const { rows } = await pool.query(`INSERT INTO customers (name, email, password_hash, status)
     VALUES ($1, $2, $3, 'pending')
     RETURNING id`, [input.name, input.email, input.passwordHash]);
    const row = rows[0];
    if (!row)
        throw new Error('Failed to create account');
    return row.id;
}
export async function assignRoleByName(customerId, roleName) {
    await pool.query(`INSERT INTO customer_roles (customer_id, role_id)
     SELECT $1, id FROM roles WHERE name = $2
     ON CONFLICT DO NOTHING`, [customerId, roleName]);
}
export async function markEmailVerified(customerId) {
    await pool.query(`UPDATE customers
     SET email_verified_at = now(),
         status = CASE WHEN status = 'pending' THEN 'active' ELSE status END
     WHERE id = $1`, [customerId]);
}
export async function updatePasswordHash(customerId, passwordHash) {
    await pool.query('UPDATE customers SET password_hash = $2 WHERE id = $1', [customerId, passwordHash]);
}
export async function createVerificationToken(customerId, tokenHash, expiresAt) {
    await pool.query(`INSERT INTO email_verification_tokens (customer_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`, [customerId, tokenHash, expiresAt]);
}
/** Atomically consumes a token; returns the owning user id or null. */
export async function consumeVerificationToken(tokenHash) {
    const { rows } = await pool.query(`UPDATE email_verification_tokens
     SET used_at = now()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
     RETURNING customer_id`, [tokenHash]);
    return rows[0]?.customer_id ?? null;
}
export async function invalidateVerificationTokens(customerId) {
    await pool.query(`UPDATE email_verification_tokens SET used_at = now()
     WHERE customer_id = $1 AND used_at IS NULL`, [customerId]);
}
export async function createPasswordResetToken(customerId, tokenHash, expiresAt) {
    await pool.query(`INSERT INTO password_reset_tokens (customer_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`, [customerId, tokenHash, expiresAt]);
}
export async function consumePasswordResetToken(tokenHash) {
    const { rows } = await pool.query(`UPDATE password_reset_tokens
     SET used_at = now()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
     RETURNING customer_id`, [tokenHash]);
    return rows[0]?.customer_id ?? null;
}
export async function findValidPasswordResetToken(tokenHash) {
    const { rows } = await pool.query(`SELECT customer_id, expires_at FROM password_reset_tokens
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`, [tokenHash]);
    const row = rows[0];
    return row ? { customerId: row.customer_id, expiresAt: row.expires_at } : null;
}
export async function invalidatePasswordResetTokens(customerId) {
    await pool.query(`UPDATE password_reset_tokens SET used_at = now()
     WHERE customer_id = $1 AND used_at IS NULL`, [customerId]);
}
export async function revokeAllSessionsForCustomer(customerId) {
    await pool.query(`DELETE FROM sessions WHERE data->>'customerId' = $1`, [customerId]);
}
export async function insertLoginAudit(entry) {
    await pool.query(`INSERT INTO login_audit_logs
       (customer_id, attempted_email, success, failure_reason, ip_address, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6)`, [
        entry.customerId,
        entry.attemptedEmail,
        entry.success,
        entry.failureReason,
        entry.ip,
        entry.userAgent,
    ]);
}
export async function listLoginAudits(query) {
    const conditions = [];
    const params = [];
    if (query.customerId) {
        params.push(query.customerId);
        conditions.push(`customer_id = $${params.length}`);
    }
    if (query.success !== null) {
        params.push(query.success);
        conditions.push(`success = $${params.length}`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countResult = await pool.query(`SELECT count(*)::int AS count FROM login_audit_logs ${where}`, params);
    const listParams = [...params, query.limit, query.offset];
    const { rows } = await pool.query(`SELECT id, customer_id, attempted_email, success, failure_reason, ip_address, user_agent, created_at
     FROM login_audit_logs
     ${where}
     ORDER BY created_at DESC, id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`, listParams);
    return { items: rows, total: countResult.rows[0]?.count ?? 0 };
}
export function permissionsOf(row) {
    return row.permissions;
}
