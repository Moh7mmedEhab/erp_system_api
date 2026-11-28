import type pg from 'pg';
import { pool } from '../../config/db.js';
import { escapeLikePattern } from '../../utils/pagination.js';
import { buildUpdateSet } from '../../utils/sql.js';
import { ROLE_SORT_COLUMNS } from './roles.constants.js';
import type { PermissionRow, RoleListQuery, RoleRow } from './roles.types.js';

type Queryable = pg.Pool | pg.PoolClient;

const ROLE_SELECT = `
  SELECT r.id, r.name, r.description, r.is_system, r.created_at, r.updated_at,
         COALESCE(array_agg(DISTINCT p.key) FILTER (WHERE p.key IS NOT NULL), '{}') AS permissions,
         (SELECT count(*)::int FROM customer_roles ur WHERE ur.role_id = r.id) AS customer_count
  FROM roles r
  LEFT JOIN role_permissions rp ON rp.role_id = r.id
  LEFT JOIN permissions p ON p.id = rp.permission_id
`;

export async function listRoles(
  query: RoleListQuery,
): Promise<{ rows: RoleRow[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (query.q) {
    params.push(`%${escapeLikePattern(query.q)}%`);
    conditions.push(`r.name ILIKE $${params.length}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const direction = query.sort_order === 'asc' ? 'ASC' : 'DESC';
  const orderColumn = ROLE_SORT_COLUMNS[query.sort_by];

  const countResult = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM roles r ${where}`,
    params,
  );

  const listParams = [...params, query.limit, (query.page - 1) * query.limit];
  const { rows } = await pool.query<RoleRow>(
    `${ROLE_SELECT}
     ${where}
     GROUP BY r.id
     ORDER BY ${orderColumn} ${direction}, r.id ASC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return { rows, total: countResult.rows[0]?.count ?? 0 };
}

export async function findRoleById(db: Queryable, id: string): Promise<RoleRow | null> {
  const { rows } = await db.query<RoleRow>(
    `${ROLE_SELECT} WHERE r.id = $1 GROUP BY r.id`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findRolesByNames(names: string[]): Promise<RoleRow[]> {
  if (names.length === 0) return [];
  const { rows } = await pool.query<RoleRow>(
    `${ROLE_SELECT} WHERE r.name = ANY($1::text[]) GROUP BY r.id`,
    [names],
  );
  return rows;
}

export async function insertRole(
  db: Queryable,
  name: string,
  description: string | null,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO roles (name, description) VALUES ($1, $2) RETURNING id`,
    [name, description],
  );
  const row = rows[0];
  if (!row) throw new Error('Failed to insert role');
  return row.id;
}

export async function updateRole(
  db: Queryable,
  id: string,
  assignments: Array<{ column: string; value: unknown }>,
): Promise<void> {
  if (assignments.length === 0) return;
  const { clause, values } = buildUpdateSet(assignments);
  await db.query(`UPDATE roles SET ${clause} WHERE id = $${values.length + 1}`, [...values, id]);
}

export async function replaceRolePermissions(
  db: Queryable,
  roleId: string,
  permissionKeys: string[],
): Promise<void> {
  await db.query('DELETE FROM role_permissions WHERE role_id = $1', [roleId]);
  if (permissionKeys.length === 0) return;
  await db.query(
    `INSERT INTO role_permissions (role_id, permission_id)
     SELECT $1, id FROM permissions WHERE key = ANY($2::text[])
     ON CONFLICT DO NOTHING`,
    [roleId, permissionKeys],
  );
}

export async function deleteRole(db: Queryable, id: string): Promise<boolean> {
  const result = await db.query('DELETE FROM roles WHERE id = $1', [id]);
  return (result.rowCount ?? 0) > 0;
}

export async function listPermissions(): Promise<PermissionRow[]> {
  const { rows } = await pool.query<PermissionRow>(
    'SELECT id, key, description, created_at FROM permissions ORDER BY key ASC',
  );
  return rows;
}

export async function findPermissionKeys(keys: string[]): Promise<string[]> {
  if (keys.length === 0) return [];
  const { rows } = await pool.query<{ key: string }>(
    'SELECT key FROM permissions WHERE key = ANY($1::text[])',
    [keys],
  );
  return rows.map((row) => row.key);
}
