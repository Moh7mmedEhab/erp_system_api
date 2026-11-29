export const NOTE_TYPES = ['income', 'expense'];
export const NOTE_SORT_COLUMNS = {
    transaction_date: 'n.transaction_date',
    created_at: 'n.created_at',
    updated_at: 'n.updated_at',
    amount: 'n.amount',
    title: 'n.title',
};
export const NOTE_SORT_KEYS = [
    'transaction_date',
    'created_at',
    'updated_at',
    'amount',
    'title',
];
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
];
