import type { RoleSortKey } from './roles.constants.js';

export interface RoleRow {
  id: string;
  name: string;
  description: string | null;
  is_system: boolean;
  created_at: Date;
  updated_at: Date;
  permissions: string[];
  customer_count: number;
}

export interface PublicRole {
  id: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  customerCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PermissionRow {
  id: string;
  key: string;
  description: string;
  created_at: Date;
}

export interface RoleListQuery {
  page: number;
  limit: number;
  q?: string | undefined;
  sort_by: RoleSortKey;
  sort_order: 'asc' | 'desc';
}
