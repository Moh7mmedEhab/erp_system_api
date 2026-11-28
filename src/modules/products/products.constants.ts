export const PRODUCT_SORT_COLUMNS = {
  name: 'p.name',
  sku: 'p.sku',
  unit_price: 'p.unit_price',
  created_at: 'p.created_at',
  updated_at: 'p.updated_at',
} as const;

export type ProductSortKey = keyof typeof PRODUCT_SORT_COLUMNS;

export const PRODUCT_SORT_KEYS = ['name', 'sku', 'unit_price', 'created_at', 'updated_at'] as const;
