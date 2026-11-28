import type { EmployeeSortKey } from './employees.constants.js';

export interface EmployeeRow {
  id: string;
  name: string;
  phone: string;
  email: string;
  salary: string;
  contract_since: string;
  created_at: Date;
  updated_at: Date;
}

export interface PublicEmployee {
  id: string;
  name: string;
  phone: string;
  email: string;
  salary: string;
  contractSince: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeListFilters {
  q: string | null;
  email: string | null;
  contractFrom: string | null;
  contractTo: string | null;
  sortBy: EmployeeSortKey;
  sortOrder: 'asc' | 'desc';
  limit: number;
  offset: number;
}

export interface EmployeeListQuery {
  page: number;
  limit: number;
    q?: string | undefined;
    email?: string | undefined;
    contract_from?: string | undefined;
    contract_to?: string | undefined;
  sort_by: EmployeeSortKey;
  sort_order: 'asc' | 'desc';
}
