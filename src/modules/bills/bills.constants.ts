export const BILL_TYPES = ['sales', 'purchase'] as const;
export type BillType = (typeof BILL_TYPES)[number];

export const BILL_STATUSES = ['draft', 'issued', 'paid', 'cancelled'] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];

/**
 * Status semantics (also documented in API_ENDPOINTS.md and DATABASE_SCHEMA.md):
 *   draft     - editable, no financial effect
 *   issued    - finalized, items and totals are frozen
 *   paid      - settled, terminal
 *   cancelled - void, terminal
 */
export const BILL_STATUS_TRANSITIONS: Record<BillStatus, BillStatus[]> = {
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
} as const;

export type BillSortKey = keyof typeof BILL_SORT_COLUMNS;

export const BILL_SORT_KEYS = [
  'bill_number',
  'issue_date',
  'total_amount',
  'created_at',
  'updated_at',
] as const;

export const MAX_BILL_ITEMS = 100;
