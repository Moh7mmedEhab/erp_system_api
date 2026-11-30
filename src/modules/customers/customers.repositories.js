import { pool } from '../../config/db.js';
import { escapeLikePattern } from '../../utils/pagination.js';
import { buildUpdateSet } from '../../utils/sql.js';
import { CUSTOMER_SORT_COLUMNS } from './customers.constants.js';
const CUSTOMER_SELECT = `
  SELECT u.id, u.name, u.email, u.profile_image, u.employee_id, u.status,
         u.email_verified_at, u.created_at, u.updated_at,
         COALESCE(array_agg(DISTINCT r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles
  FROM customers u
  LEFT JOIN customer_roles ur ON ur.customer_id = u.id
  LEFT JOIN roles r ON r.id = ur.role_id
`;
export async function findCustomerById(db, id) {
    const { rows } = await db.query(`${CUSTOMER_SELECT} WHERE u.id = $1 GROUP BY u.id`, [id]);
    return rows[0] ?? null;
}
export async function findCustomerByEmail(email) {
    const { rows } = await pool.query(`${CUSTOMER_SELECT} WHERE u.email = $1 GROUP BY u.id`, [email]);
    return rows[0] ?? null;
}
export async function listCustomers(filters) {
    const conditions = [];
    const params = [];
    const bind = (value) => {
        params.push(value);
        return `$${params.length}`;
    };
    if (filters.q) {
        const pattern = bind(`%${escapeLikePattern(filters.q)}%`);
        conditions.push(`(u.name ILIKE ${pattern} OR u.email ILIKE ${pattern})`);
    }
    if (filters.status) {
        conditions.push(`u.status = ${bind(filters.status)}`);
    }
    if (filters.role) {
        const roleParam = bind(filters.role);
        conditions.push(`EXISTS (SELECT 1 FROM customer_roles ur2
               JOIN roles r2 ON r2.id = ur2.role_id
               WHERE ur2.customer_id = u.id AND r2.name = ${roleParam})`);
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
    const orderColumn = CUSTOMER_SORT_COLUMNS[filters.sortBy];
    const countResult = await pool.query(`SELECT count(*)::int AS count FROM customers u ${where}`, params);
    const listParams = [...params, filters.limit, filters.offset];
    const { rows } = await pool.query(`${CUSTOMER_SELECT}
     ${where}
     GROUP BY u.id
     ORDER BY ${orderColumn} ${direction}, u.id ASC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`, listParams);
    return { rows, total: countResult.rows[0]?.count ?? 0 };
}
export async function insertCustomer(db, data) {
    const { rows } = await db.query(`INSERT INTO customers (name, email, password_hash, status, employee_id, email_verified_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`, [
        data.name,
        data.email,
        data.passwordHash,
        data.status,
        data.employeeId,
        data.emailVerifiedAt,
    ]);
    const row = rows[0];
    if (!row)
        throw new Error('Failed to insert customer');
    return row.id;
}
export async function updateCustomer(db, id, assignments) {
    if (assignments.length === 0)
        return;
    const { clause, values } = buildUpdateSet(assignments);
    await db.query(`UPDATE customers SET ${clause} WHERE id = $${values.length + 1}`, [...values, id]);
}
export async function replaceCustomerRoles(db, customerId, roleNames) {
    await db.query('DELETE FROM customer_roles WHERE customer_id = $1', [customerId]);
    if (roleNames.length === 0)
        return;
    await db.query(`INSERT INTO customer_roles (customer_id, role_id)
     SELECT $1, id FROM roles WHERE name = ANY($2::text[])
     ON CONFLICT DO NOTHING`, [customerId, roleNames]);
}
export async function deleteCustomer(db, id) {
    const result = await db.query('DELETE FROM customers WHERE id = $1', [id]);
    return (result.rowCount ?? 0) > 0;
}
/**
 * Transaction-scoped advisory lock around the last-administrator invariant.
 * Every role change and account deletion takes the same fixed key, so the
 * count-then-write sequence is serialized across concurrent requests.
 */
export async function lockAdminGuard(db) {
    await db.query(`SELECT pg_advisory_xact_lock(hashtext('erp:last-admin-guard'))`);
}
/**
 * Only active administrators count towards the invariant: a disabled or pending
 * account cannot log in, so it must never be accepted as the surviving admin.
 */
export async function countOtherActiveAdmins(db, customerId) {
    const { rows } = await db.query(`SELECT count(DISTINCT ur.customer_id)::int AS count
     FROM customer_roles ur
     JOIN roles r ON r.id = ur.role_id
     JOIN customers c ON c.id = ur.customer_id
     WHERE r.name = 'admin' AND ur.customer_id <> $1 AND c.status = 'active'`, [customerId]);
    return rows[0]?.count ?? 0;
}
