import { pool } from '../../config/db.js';
import { escapeLikePattern } from '../../utils/pagination.js';
import { buildUpdateSet } from '../../utils/sql.js';
import { PRODUCT_SORT_COLUMNS } from './products.constants.js';
import type { ProductListFilters, ProductRow } from './products.types.js';

const COLUMNS =
  'id, name, sku, description, unit_price, currency, is_active, created_at, updated_at';

export interface CreateProductData {
  name: string;
  sku: string;
  description: string | null;
  unitPrice: string;
  currency: string;
  isActive: boolean;
}

export async function insertProduct(data: CreateProductData): Promise<ProductRow> {
  const { rows } = await pool.query<ProductRow>(
    `INSERT INTO products (name, sku, description, unit_price, currency, is_active)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING ${COLUMNS}`,
    [data.name, data.sku, data.description, data.unitPrice, data.currency, data.isActive],
  );
  const row = rows[0];
  if (!row) throw new Error('Failed to insert product');
  return row;
}

export async function findProductById(id: string): Promise<ProductRow | null> {
  const { rows } = await pool.query<ProductRow>(
    `SELECT ${COLUMNS} FROM products WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findProductsByIds(ids: string[]): Promise<ProductRow[]> {
  if (ids.length === 0) return [];
  const { rows } = await pool.query<ProductRow>(
    `SELECT ${COLUMNS} FROM products WHERE id = ANY($1::uuid[])`,
    [ids],
  );
  return rows;
}

export async function listProducts(
  filters: ProductListFilters,
): Promise<{ rows: ProductRow[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  if (filters.q) {
    const pattern = bind(`%${escapeLikePattern(filters.q)}%`);
    conditions.push(`(p.name ILIKE ${pattern} OR p.sku ILIKE ${pattern})`);
  }
  if (filters.sku) {
    conditions.push(`p.sku = ${bind(filters.sku)}`);
  }
  if (filters.isActive !== null) {
    conditions.push(`p.is_active = ${bind(filters.isActive)}`);
  }
  if (filters.currency) {
    conditions.push(`p.currency = ${bind(filters.currency)}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const orderColumn = PRODUCT_SORT_COLUMNS[filters.sortBy];

  const countResult = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM products p ${where}`,
    params,
  );

  const listParams = [...params, filters.limit, filters.offset];
  const { rows } = await pool.query<ProductRow>(
    `SELECT ${COLUMNS}
     FROM products p
     ${where}
     ORDER BY ${orderColumn} ${direction} NULLS LAST, p.id ASC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return { rows, total: countResult.rows[0]?.count ?? 0 };
}

export async function updateProduct(
  id: string,
  assignments: Array<{ column: string; value: unknown }>,
): Promise<ProductRow | null> {
  if (assignments.length === 0) return findProductById(id);

  const { clause, values } = buildUpdateSet(assignments);
  const { rows } = await pool.query<ProductRow>(
    `UPDATE products
     SET ${clause}
     WHERE id = $${values.length + 1}
     RETURNING ${COLUMNS}`,
    [...values, id],
  );
  return rows[0] ?? null;
}

export async function deleteProduct(id: string): Promise<boolean> {
  const result = await pool.query('DELETE FROM products WHERE id = $1', [id]);
  return (result.rowCount ?? 0) > 0;
}
