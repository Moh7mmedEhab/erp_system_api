import type pg from 'pg';
import { pool } from '../../config/db.js';
import { escapeLikePattern } from '../../utils/pagination.js';
import { buildUpdateSet } from '../../utils/sql.js';
import { BILL_SORT_COLUMNS } from './bills.constants.js';
import type { BillItemRow, BillListFilters, BillRow, ResolvedBillItem } from './bills.types.js';

type Queryable = pg.Pool | pg.PoolClient;

const BILL_COLUMNS = `id, bill_number, type, status, counterparty_name, issue_date, due_date,
  tax_rate, subtotal, tax_amount, discount_amount, total_amount, currency, notes,
  created_by, created_at, updated_at`;

const ITEM_COLUMNS = `id, bill_id, product_id, product_name, quantity, unit_price,
  line_total, created_at`;

export interface CreateBillData {
  billNumber: string;
  type: string;
  counterpartyName: string;
  issueDate: string;
  dueDate: string | null;
  taxRate: string;
  subtotal: string;
  taxAmount: string;
  discountAmount: string;
  totalAmount: string;
  currency: string;
  notes: string | null;
  createdBy: string;
}

/** Bill numbers come from a sequence: unique and safe under concurrency. */
export async function nextBillNumber(db: Queryable): Promise<string> {
  const { rows } = await db.query<{ bill_number: string }>(
    `SELECT 'BILL-' || lpad(nextval('bill_number_seq')::text, 6, '0') AS bill_number`,
  );
  const row = rows[0];
  if (!row) throw new Error('Could not allocate a bill number');
  return row.bill_number;
}

export async function insertBill(db: Queryable, data: CreateBillData): Promise<BillRow> {
  const { rows } = await db.query<BillRow>(
    `INSERT INTO bills
       (bill_number, type, status, counterparty_name, issue_date, due_date, tax_rate,
        subtotal, tax_amount, discount_amount, total_amount, currency, notes, created_by)
     VALUES ($1, $2, 'draft', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING ${BILL_COLUMNS}`,
    [
      data.billNumber,
      data.type,
      data.counterpartyName,
      data.issueDate,
      data.dueDate,
      data.taxRate,
      data.subtotal,
      data.taxAmount,
      data.discountAmount,
      data.totalAmount,
      data.currency,
      data.notes,
      data.createdBy,
    ],
  );
  const row = rows[0];
  if (!row) throw new Error('Failed to insert bill');
  return row;
}

export async function insertBillItems(
  db: Queryable,
  billId: string,
  items: ResolvedBillItem[],
): Promise<BillItemRow[]> {
  const inserted: BillItemRow[] = [];
  for (const item of items) {
    const { rows } = await db.query<BillItemRow>(
      `INSERT INTO bill_items
         (bill_id, product_id, product_name, quantity, unit_price, line_total)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${ITEM_COLUMNS}`,
      [billId, item.productId, item.productName, item.quantity, item.unitPrice, item.lineTotal],
    );
    const row = rows[0];
    if (!row) throw new Error('Failed to insert bill item');
    inserted.push(row);
  }
  return inserted;
}

export async function findBillById(db: Queryable, id: string): Promise<BillRow | null> {
  const { rows } = await db.query<BillRow>(
    `SELECT ${BILL_COLUMNS} FROM bills WHERE id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

/** Locks the bill row so concurrent edits cannot interleave. */
export async function findBillForUpdate(db: Queryable, id: string): Promise<BillRow | null> {
  const { rows } = await db.query<BillRow>(
    `SELECT ${BILL_COLUMNS} FROM bills WHERE id = $1 FOR UPDATE`,
    [id],
  );
  return rows[0] ?? null;
}

export async function findBillItems(db: Queryable, billId: string): Promise<BillItemRow[]> {
  const { rows } = await db.query<BillItemRow>(
    `SELECT ${ITEM_COLUMNS} FROM bill_items WHERE bill_id = $1 ORDER BY created_at ASC, id ASC`,
    [billId],
  );
  return rows;
}

export async function listBills(
  filters: BillListFilters,
): Promise<{ rows: BillRow[]; total: number }> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  const bind = (value: unknown): string => {
    params.push(value);
    return `$${params.length}`;
  };

  if (filters.status) conditions.push(`b.status = ${bind(filters.status)}`);
  if (filters.type) conditions.push(`b.type = ${bind(filters.type)}`);
  if (filters.dateFrom) conditions.push(`b.issue_date >= ${bind(filters.dateFrom)}`);
  if (filters.dateTo) conditions.push(`b.issue_date <= ${bind(filters.dateTo)}`);
  if (filters.q) {
    const pattern = bind(`%${escapeLikePattern(filters.q)}%`);
    conditions.push(`(b.bill_number ILIKE ${pattern} OR b.counterparty_name ILIKE ${pattern})`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
  const orderColumn = BILL_SORT_COLUMNS[filters.sortBy];

  const countResult = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM bills b ${where}`,
    params,
  );

  const listParams = [...params, filters.limit, filters.offset];
  const { rows } = await pool.query<BillRow>(
    `SELECT ${BILL_COLUMNS}
     FROM bills b
     ${where}
     ORDER BY ${orderColumn} ${direction} NULLS LAST, b.id ASC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return { rows, total: countResult.rows[0]?.count ?? 0 };
}

export async function updateBill(
  db: Queryable,
  id: string,
  assignments: Array<{ column: string; value: unknown }>,
): Promise<BillRow | null> {
  if (assignments.length === 0) return findBillById(db, id);

  const { clause, values } = buildUpdateSet(assignments);
  const { rows } = await db.query<BillRow>(
    `UPDATE bills
     SET ${clause}
     WHERE id = $${values.length + 1}
     RETURNING ${BILL_COLUMNS}`,
    [...values, id],
  );
  return rows[0] ?? null;
}

export async function deleteBillItems(db: Queryable, billId: string): Promise<void> {
  await db.query('DELETE FROM bill_items WHERE bill_id = $1', [billId]);
}

export async function deleteBill(db: Queryable, id: string): Promise<boolean> {
  const result = await db.query('DELETE FROM bills WHERE id = $1', [id]);
  return (result.rowCount ?? 0) > 0;
}
