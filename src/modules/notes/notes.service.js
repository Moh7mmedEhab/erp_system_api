import { buildPaginationMeta } from '../../utils/http.js';
import { toPageRequest } from '../../utils/pagination.js';
import * as noteRepository from './notes.repositories.js';
import { notesErrors } from './notes.errors.js';
export function toPublicNote(row) {
    return {
        id: row.id,
        type: row.type,
        title: row.title,
        description: row.description,
        category: row.category,
        amount: row.amount,
        currency: row.currency,
        employeeId: row.employee_id,
        transactionDate: row.transaction_date,
        createdBy: row.created_by,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
    };
}
export async function createNote(input, createdBy) {
    const row = await noteRepository.insertNote({
        type: input.type,
        title: input.title,
        description: input.description ?? null,
        category: input.category,
        amount: input.amount,
        currency: input.currency,
        employeeId: input.employee_id ?? null,
        transactionDate: input.transaction_date,
        createdBy,
    });
    return toPublicNote(row);
}
export async function getNote(id) {
    const row = await noteRepository.findNoteById(id);
    if (!row)
        throw notesErrors.notFound(id);
    return toPublicNote(row);
}
export async function listNotes(query) {
    const page = toPageRequest(query.page, query.limit);
    const { rows, total } = await noteRepository.listNotes({
        type: query.type ?? null,
        category: query.category ?? null,
        employeeId: query.employee_id ?? null,
        dateFrom: query.date_from ?? null,
        dateTo: query.date_to ?? null,
        q: query.q ?? null,
        sortBy: query.sort_by,
        sortOrder: query.sort_order,
        limit: page.limit,
        offset: page.offset,
    });
    return {
        items: rows.map(toPublicNote),
        meta: buildPaginationMeta(page.page, page.limit, total),
    };
}
export async function updateNote(id, input) {
    const assignments = [];
    if (input.type !== undefined)
        assignments.push({ column: 'type', value: input.type });
    if (input.title !== undefined)
        assignments.push({ column: 'title', value: input.title });
    if (input.description !== undefined) {
        assignments.push({ column: 'description', value: input.description });
    }
    if (input.category !== undefined)
        assignments.push({ column: 'category', value: input.category });
    if (input.amount !== undefined)
        assignments.push({ column: 'amount', value: input.amount });
    if (input.currency !== undefined)
        assignments.push({ column: 'currency', value: input.currency });
    if (input.employee_id !== undefined) {
        assignments.push({ column: 'employee_id', value: input.employee_id });
    }
    if (input.transaction_date !== undefined) {
        assignments.push({ column: 'transaction_date', value: input.transaction_date });
    }
    const row = await noteRepository.updateNote(id, assignments);
    if (!row)
        throw notesErrors.notFound(id);
    return toPublicNote(row);
}
/**
 * Soft delete: the row stays in the database for financial audit purposes and
 * is excluded from every read path.
 */
export async function deleteNote(id) {
    const deleted = await noteRepository.softDeleteNote(id);
    if (!deleted)
        throw notesErrors.notFound(id);
}
