export const CUSTOMER_SORT_COLUMNS = {
  name: 'u.name',
  email: 'u.email',
  status: 'u.status',
  created_at: 'u.created_at',
  updated_at: 'u.updated_at',
} as const;

export type CustomerSortKey = keyof typeof CUSTOMER_SORT_COLUMNS;

export const CUSTOMER_SORT_KEYS = ['name', 'email', 'status', 'created_at', 'updated_at'] as const;

export const MAX_ROLES_PER_CUSTOMER = 10;
