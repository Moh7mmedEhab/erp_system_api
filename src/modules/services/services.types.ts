import type { ServiceCategory, ServiceSortKey } from './services.constants.js';

export interface ServiceRow {
  id: string;
  name: string;
  code: string;
  description: string | null;
  category: ServiceCategory;
  unit_price: string;
  currency: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface PublicService {
  id: string;
  name: string;
  code: string;
  description: string | null;
  category: ServiceCategory;
  unitPrice: string;
  currency: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ServiceListFilters {
  q: string | null;
  code: string | null;
  category: ServiceCategory | null;
  isActive: boolean | null;
  currency: string | null;
  sortBy: ServiceSortKey;
  sortOrder: 'asc' | 'desc';
  limit: number;
  offset: number;
}

export interface ServiceListQuery {
  page: number;
  limit: number;
  q?: string | undefined;
  code?: string | undefined;
  category?: ServiceCategory | undefined;
  is_active?: 'true' | 'false' | undefined;
  currency?: string | undefined;
  sort_by: ServiceSortKey;
  sort_order: 'asc' | 'desc';
}
