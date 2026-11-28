import { pool } from '../../config/db.js';
import { escapeLikePattern } from '../../utils/pagination.js';
import { buildUpdateSet } from '../../utils/sql.js';
import { SERVICE_SORT_COLUMNS } from './services.constants.js';
import type { ServiceListFilters, ServiceRow } from './services.types.js';

const COLUMNS =
  'id, name, code, description, category, unit_price, currency, is_active, created_at, updated_at';

export interface CreateServiceData {
  name: string;
  code: string;
  description: string | null;
  category: string;
  unitPrice: string;
  currency: string;
  isActive: boolean;
}

export async function insertService(data: CreateServiceData): Promise<ServiceRow> {
  const { rows } = await pool.query<ServiceRow>(
    `INSERT INTO services (name, code, description, category, unit_price, currency, is_active)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING ${COLUMNS}`,
    [
      data.name,
      data.code,
      data.description,
      data.category,
      data.unitPrice,
      data.currency,
      data.isActive,
    ],
  );
  const row = rows[0];
  if (!row) throw new Error('Failed to insert service');
  return row;
}

export async function findServiceById(id: string): Promise<ServiceRow | null> {
  const { rows } = await pool.query<ServiceRow>(
    `SELECT ${COLUMNS} FROM services WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function listServices(
  filters: ServiceListFilters,
): Promise<{ rows: ServiceRow[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  if (filters.q) {
    const pattern = bind(`%${escapeLikePattern(filters.q)}%`);
    conditions.push(`(s.name ILIKE ${pattern} OR s.code ILIKE ${pattern})`);
  }
  if (filters.code) {
    conditions.push(`s.code = ${bind(filters.code)}`);
  }
  if (filters.category) {
    conditions.push(`s.category = ${bind(filters.category)}`);
  }
  if (filters.isActive !== null) {
    conditions.push(`s.is_active = ${bind(filters.isActive)}`);
  }
  if (filters.currency) {
    conditions.push(`s.currency = ${bind(filters.currency)}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const orderColumn = SERVICE_SORT_COLUMNS[filters.sortBy];

  const countResult = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM services s ${where}`,
    params,
  );

  const listParams = [...params, filters.limit, filters.offset];
  const { rows } = await pool.query<ServiceRow>(
    `SELECT ${COLUMNS}
     FROM services s
     ${where}
     ORDER BY ${orderColumn} ${direction} NULLS LAST, s.id ASC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return { rows, total: countResult.rows[0]?.count ?? 0 };
}

export async function updateService(
  id: string,
  assignments: Array<{ column: string; value: unknown }>,
): Promise<ServiceRow | null> {
  if (assignments.length === 0) return findServiceById(id);

  const { clause, values } = buildUpdateSet(assignments);
  const { rows } = await pool.query<ServiceRow>(
    `UPDATE services
     SET ${clause}
     WHERE id = $${values.length + 1}
     RETURNING ${COLUMNS}`,
    [...values, id],
  );
  return rows[0] ?? null;
}

export async function deleteService(id: string): Promise<boolean> {
  const result = await pool.query('DELETE FROM services WHERE id = $1', [id]);
  return (result.rowCount ?? 0) > 0;
}
