import type { ProductSortKey } from './products.constants.js';

export interface ProductRow {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  unit_price: string;
  currency: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface PublicProduct {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  unitPrice: string;
  currency: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProductListFilters {
  q: string | null;
  sku: string | null;
  isActive: boolean | null;
  currency: string | null;
  sortBy: ProductSortKey;
  sortOrder: 'asc' | 'desc';
  limit: number;
  offset: number;
}

export interface ProductListQuery {
  page: number;
  limit: number;
    q?: string | undefined;
    sku?: string | undefined;
    is_active?: 'true' | 'false' | undefined;
    currency?: string | undefined;
  sort_by: ProductSortKey;
  sort_order: 'asc' | 'desc';
}
