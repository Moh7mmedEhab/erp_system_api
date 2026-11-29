export const BILL_TYPES = ['sales', 'purchase'];
export const BILL_STATUSES = ['draft', 'issued', 'paid', 'cancelled'];
/**
 * Status semantics (also documented in API_ENDPOINTS.md and DATABASE_SCHEMA.md):
 *   draft     - editable, no financial effect
 *   issued    - finalized, items and totals are frozen
 *   paid      - settled, terminal
 *   cancelled - void, terminal
 */
export const BILL_STATUS_TRANSITIONS = {
    draft: ['issued', 'cancelled'],
    issued: ['paid', 'cancelled'],
    paid: [],
    cancelled: [],
};
export const BILL_SORT_COLUMNS = {
    bill_number: 'b.bill_number',
    issue_date: 'b.issue_date',
    total_amount: 'b.total_amount',
    created_at: 'b.created_at',
    updated_at: 'b.updated_at',
};
export const BILL_SORT_KEYS = [
    'bill_number',
    'issue_date',
    'total_amount',
    'created_at',
    'updated_at',
];
export const MAX_BILL_ITEMS = 100;
