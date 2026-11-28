export const SERVICE_CATEGORIES = ['maintenance', 'other'] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const SERVICE_CATEGORY_LABELS: Record<ServiceCategory, string> = {
  maintenance: 'Maintenance service',
  other: 'Other service',
};

export const SERVICE_SORT_COLUMNS = {
  name: 's.name',
  code: 's.code',
  category: 's.category',
  unit_price: 's.unit_price',
  created_at: 's.created_at',
  updated_at: 's.updated_at',
} as const;

export type ServiceSortKey = keyof typeof SERVICE_SORT_COLUMNS;

export const SERVICE_SORT_KEYS = [
  'name',
  'code',
  'category',
  'unit_price',
  'created_at',
  'updated_at',
] as const;
