export const NOTE_TYPES = ['income', 'expense'] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export const NOTE_SORT_COLUMNS = {
  transaction_date: 'n.transaction_date',
  created_at: 'n.created_at',
  updated_at: 'n.updated_at',
  amount: 'n.amount',
  title: 'n.title',
} as const;

export type NoteSortKey = keyof typeof NOTE_SORT_COLUMNS;

export const NOTE_SORT_KEYS = [
  'transaction_date',
  'created_at',
  'updated_at',
  'amount',
  'title',
] as const;

/**
 * Suggested categories. The API accepts any lowercase slug so a business can
 * introduce its own categories without a migration.
 */
export const NOTE_CATEGORIES = [
  'salary',
  'utilities',
  'internet',
  'maintenance',
  'rent',
  'supplies',
  'income',
  'other',
] as const;
