import { pool } from '../../config/db.js';
import { escapeLikePattern } from '../../utils/pagination.js';
import { buildUpdateSet } from '../../utils/sql.js';
import { EMPLOYEE_SORT_COLUMNS } from './employees.constants.js';
import type { EmployeeListFilters, EmployeeRow } from './employees.types.js';

const COLUMNS = 'id, name, phone, email, salary, contract_since, created_at, updated_at';

export interface CreateEmployeeData {
  name: string;
  phone: string;
  email: string;
  salary: string;
  contractSince: string;
}

export async function insertEmployee(data: CreateEmployeeData): Promise<EmployeeRow> {
  const { rows } = await pool.query<EmployeeRow>(
    `INSERT INTO employees (name, phone, email, salary, contract_since)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${COLUMNS}`,
    [data.name, data.phone, data.email, data.salary, data.contractSince],
  );
  const row = rows[0];
  if (!row) throw new Error('Failed to insert employee');
  return row;
}

export async function findEmployeeById(id: string): Promise<EmployeeRow | null> {
  const { rows } = await pool.query<EmployeeRow>(
    `SELECT ${COLUMNS} FROM employees WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findEmployeeByEmail(email: string): Promise<EmployeeRow | null> {
  const { rows } = await pool.query<EmployeeRow>(
    `SELECT ${COLUMNS} FROM employees WHERE email = $1`,
    [email],
  );
  return rows[0] ?? null;
}

export async function listEmployees(
  filters: EmployeeListFilters,
): Promise<{ rows: EmployeeRow[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  if (filters.q) {
    const pattern = bind(`%${escapeLikePattern(filters.q)}%`);
    conditions.push(`(e.name ILIKE ${pattern} OR e.email ILIKE ${pattern} OR e.phone ILIKE ${pattern})`);
  }
  if (filters.email) {
    conditions.push(`e.email = ${bind(filters.email)}`);
  }
  if (filters.contractFrom) {
    conditions.push(`e.contract_since >= ${bind(filters.contractFrom)}`);
  }
  if (filters.contractTo) {
    conditions.push(`e.contract_since <= ${bind(filters.contractTo)}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const orderColumn = EMPLOYEE_SORT_COLUMNS[filters.sortBy];

  const countResult = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM employees e ${where}`,
    params,
  );

  const listParams = [...params, filters.limit, filters.offset];
  const { rows } = await pool.query<EmployeeRow>(
    `SELECT ${COLUMNS}
     FROM employees e
     ${where}
     ORDER BY ${orderColumn} ${direction} NULLS LAST, e.id ASC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return { rows, total: countResult.rows[0]?.count ?? 0 };
}

export async function updateEmployee(
  id: string,
  assignments: Array<{ column: string; value: unknown }>,
): Promise<EmployeeRow | null> {
  if (assignments.length === 0) return findEmployeeById(id);

  const { clause, values } = buildUpdateSet(assignments);
  const { rows } = await pool.query<EmployeeRow>(
    `UPDATE employees
     SET ${clause}
     WHERE id = $${values.length + 1}
     RETURNING ${COLUMNS}`,
    [...values, id],
  );
  return rows[0] ?? null;
}

export async function deleteEmployee(id: string): Promise<boolean> {
  const result = await pool.query('DELETE FROM employees WHERE id = $1', [id]);
  return (result.rowCount ?? 0) > 0;
}
