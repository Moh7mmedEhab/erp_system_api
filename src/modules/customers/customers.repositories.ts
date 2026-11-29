import type pg from 'pg';
import { pool } from '../../config/db.js';
import { escapeLikePattern } from '../../utils/pagination.js';
import { buildUpdateSet } from '../../utils/sql.js';
import { CUSTOMER_SORT_COLUMNS } from './customers.constants.js';
import type { CustomerRow, CustomerStatus } from './customers.types.js';

type Queryable = pg.Pool | pg.PoolClient;

const CUSTOMER_SELECT = `
  SELECT u.id, u.name, u.email, u.profile_image, u.employee_id, u.status,
         u.email_verified_at, u.created_at, u.updated_at,
         COALESCE(array_agg(DISTINCT r.name) FILTER (WHERE r.name IS NOT NULL), '{}') AS roles
  FROM customers u
  LEFT JOIN customer_roles ur ON ur.customer_id = u.id
  LEFT JOIN roles r ON r.id = ur.role_id
`;

export interface CustomerListFilters {
  q: string | null;
  status: CustomerStatus | null;
  role: string | null;
  sortBy: keyof typeof CUSTOMER_SORT_COLUMNS;
  sortOrder: 'asc' | 'desc';
  limit: number;
  offset: number;
}

export interface CreateCustomerData {
  name: string;
  email: string;
  passwordHash: string;
  status: CustomerStatus;
  employeeId: string | null;
  emailVerifiedAt: Date | null;
}

export async function findCustomerById(db: Queryable, id: string): Promise<CustomerRow | null> {
  const { rows } = await db.query<CustomerRow>(
    `${CUSTOMER_SELECT} WHERE u.id = $1 GROUP BY u.id`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findCustomerByEmail(email: string): Promise<CustomerRow | null> {
  const { rows } = await pool.query<CustomerRow>(
    `${CUSTOMER_SELECT} WHERE u.email = $1 GROUP BY u.id`,
    [email],
  );
  return rows[0] ?? null;
}

export async function listCustomers(
  filters: CustomerListFilters,
): Promise<{ rows: CustomerRow[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  const bind = (value: unknown): string => {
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
    conditions.push(
      `EXISTS (SELECT 1 FROM customer_roles ur2
               JOIN roles r2 ON r2.id = ur2.role_id
               WHERE ur2.customer_id = u.id AND r2.name = ${roleParam})`,
    );
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const orderColumn = CUSTOMER_SORT_COLUMNS[filters.sortBy];

  const countResult = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM customers u ${where}`,
    params,
  );

  const listParams = [...params, filters.limit, filters.offset];
  const { rows } = await pool.query<CustomerRow>(
    `${CUSTOMER_SELECT}
     ${where}
     GROUP BY u.id
     ORDER BY ${orderColumn} ${direction}, u.id ASC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return { rows, total: countResult.rows[0]?.count ?? 0 };
}

export async function insertCustomer(db: Queryable, data: CreateCustomerData): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO customers (name, email, password_hash, status, employee_id, email_verified_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [
      data.name,
      data.email,
      data.passwordHash,
      data.status,
      data.employeeId,
      data.emailVerifiedAt,
    ],
  );
  const row = rows[0];
  if (!row) throw new Error('Failed to insert customer');
  return row.id;
}

export async function updateCustomer(
  db: Queryable,
  id: string,
  assignments: Array<{ column: string; value: unknown }>,
): Promise<void> {
  if (assignments.length === 0) return;
  const { clause, values } = buildUpdateSet(assignments);
  await db.query(`UPDATE customers SET ${clause} WHERE id = $${values.length + 1}`, [...values, id]);
}

export async function replaceCustomerRoles(
  db: Queryable,
  customerId: string,
  roleNames: string[],
): Promise<void> {
  await db.query('DELETE FROM customer_roles WHERE customer_id = $1', [customerId]);
  if (roleNames.length === 0) return;
  await db.query(
    `INSERT INTO customer_roles (customer_id, role_id)
     SELECT $1, id FROM roles WHERE name = ANY($2::text[])
     ON CONFLICT DO NOTHING`,
    [customerId, roleNames],
  );
}

export async function deleteCustomer(db: Queryable, id: string): Promise<boolean> {
  const result = await db.query('DELETE FROM customers WHERE id = $1', [id]);
  return (result.rowCount ?? 0) > 0;
}

/**
 * Transaction-scoped advisory lock around the last-administrator invariant.
 * Every role change and account deletion takes the same fixed key, so the
 * count-then-write sequence is serialized across concurrent requests.
 */
export async function lockAdminGuard(db: Queryable): Promise<void> {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext('erp:last-admin-guard'))`);
}

export async function countOtherAdmins(db: Queryable, customerId: string): Promise<number> {
  const { rows } = await db.query<{ count: number }>(
    `SELECT count(DISTINCT ur.customer_id)::int AS count
     FROM customer_roles ur
     JOIN roles r ON r.id = ur.role_id
     WHERE r.name = 'admin' AND ur.customer_id <> $1`,
    [customerId],
  );
  return rows[0]?.count ?? 0;
}
