import { pool } from '../../config/db.js';
import { escapeLikePattern } from '../../utils/pagination.js';
import { buildUpdateSet } from '../../utils/sql.js';
import { NOTE_SORT_COLUMNS } from './notes.constants.js';
const COLUMNS = `id, type, title, description, category, amount, currency, employee_id,
  transaction_date, created_by, created_at, updated_at, deleted_at`;
export async function insertNote(data) {
    const { rows } = await pool.query(`INSERT INTO notes
       (type, title, description, category, amount, currency, employee_id, transaction_date, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING ${COLUMNS}`, [
        data.type,
        data.title,
        data.description,
        data.category,
        data.amount,
        data.currency,
        data.employeeId,
        data.transactionDate,
        data.createdBy,
    ]);
    const row = rows[0];
    if (!row)
        throw new Error('Failed to insert note');
    return row;
}
export async function findNoteById(id) {
    const { rows } = await pool.query(`SELECT ${COLUMNS} FROM notes WHERE id = $1 AND deleted_at IS NULL`, [id]);
    return rows[0] ?? null;
}
export async function listNotes(filters) {
    const conditions = ['n.deleted_at IS NULL'];
    const params = [];
    const bind = (value) => {
        params.push(value);
        return `$${params.length}`;
    };
    if (filters.type)
        conditions.push(`n.type = ${bind(filters.type)}`);
    if (filters.category)
        conditions.push(`n.category = ${bind(filters.category)}`);
    if (filters.employeeId)
        conditions.push(`n.employee_id = ${bind(filters.employeeId)}`);
    if (filters.dateFrom)
        conditions.push(`n.transaction_date >= ${bind(filters.dateFrom)}`);
    if (filters.dateTo)
        conditions.push(`n.transaction_date <= ${bind(filters.dateTo)}`);
    if (filters.q) {
        const pattern = bind(`%${escapeLikePattern(filters.q)}%`);
        conditions.push(`(n.title ILIKE ${pattern} OR n.description ILIKE ${pattern})`);
    }
    const where = `WHERE ${conditions.join(' AND ')}`;
    const direction = filters.sortOrder === 'asc' ? 'ASC' : 'DESC';
    const orderColumn = NOTE_SORT_COLUMNS[filters.sortBy];
    const countResult = await pool.query(`SELECT count(*)::int AS count FROM notes n ${where}`, params);
    const listParams = [...params, filters.limit, filters.offset];
    const { rows } = await pool.query(`SELECT ${COLUMNS}
     FROM notes n
     ${where}
     ORDER BY ${orderColumn} ${direction} NULLS LAST, n.id ASC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`, listParams);
    return { rows, total: countResult.rows[0]?.count ?? 0 };
}
export async function updateNote(id, assignments) {
    if (assignments.length === 0)
        return findNoteById(id);
    const { clause, values } = buildUpdateSet(assignments);
    const { rows } = await pool.query(`UPDATE notes
     SET ${clause}
     WHERE id = $${values.length + 1} AND deleted_at IS NULL
     RETURNING ${COLUMNS}`, [...values, id]);
    return rows[0] ?? null;
}
export async function softDeleteNote(id) {
    const result = await pool.query('UPDATE notes SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL', [id]);
    return (result.rowCount ?? 0) > 0;
}
export async function countNotesByEmployee(employeeId) {
    const { rows } = await pool.query('SELECT count(*)::int AS count FROM notes WHERE employee_id = $1 AND deleted_at IS NULL', [employeeId]);
    return rows[0]?.count ?? 0;
}
