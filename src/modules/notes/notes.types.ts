import type { NoteSortKey, NoteType } from './notes.constants.js';

export interface NoteRow {
  id: string;
  type: NoteType;
  title: string;
  description: string | null;
  category: string;
  amount: string;
  currency: string;
  employee_id: string | null;
  transaction_date: string;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
}

export interface PublicNote {
  id: string;
  type: NoteType;
  title: string;
  description: string | null;
  category: string;
  amount: string;
  currency: string;
  employeeId: string | null;
  transactionDate: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NoteListFilters {
  type: NoteType | null;
  category: string | null;
  employeeId: string | null;
  dateFrom: string | null;
  dateTo: string | null;
  q: string | null;
  sortBy: NoteSortKey;
  sortOrder: 'asc' | 'desc';
  limit: number;
  offset: number;
}

export interface NoteListQuery {
  page: number;
  limit: number;
    type?: NoteType | undefined;
    category?: string | undefined;
    employee_id?: string | undefined;
    date_from?: string | undefined;
    date_to?: string | undefined;
    q?: string | undefined;
  sort_by: NoteSortKey;
  sort_order: 'asc' | 'desc';
}
