import type { BillSortKey, BillStatus, BillType } from './bills.constants.js';

export interface BillRow {
  id: string;
  bill_number: string;
  type: BillType;
  status: BillStatus;
  counterparty_name: string;
  issue_date: string;
  due_date: string | null;
  tax_rate: string;
  subtotal: string;
  tax_amount: string;
  discount_amount: string;
  total_amount: string;
  currency: string;
  notes: string | null;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface BillItemRow {
  id: string;
  bill_id: string;
  product_id: string | null;
  product_name: string;
  quantity: string;
  unit_price: string;
  line_total: string;
  created_at: Date;
}

export interface PublicBillItem {
  id: string;
  productId: string | null;
  productName: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
}

export interface PublicBill {
  id: string;
  billNumber: string;
  type: BillType;
  status: BillStatus;
  counterpartyName: string;
  issueDate: string;
  dueDate: string | null;
  taxRate: string;
  subtotal: string;
  taxAmount: string;
  discountAmount: string;
  totalAmount: string;
  currency: string;
  notes: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
    items?: PublicBillItem[] | undefined;
}

export interface BillListFilters {
  status: BillStatus | null;
  type: BillType | null;
  dateFrom: string | null;
  dateTo: string | null;
  q: string | null;
  sortBy: BillSortKey;
  sortOrder: 'asc' | 'desc';
  limit: number;
  offset: number;
}

export interface BillListQuery {
  page: number;
  limit: number;
    status?: BillStatus | undefined;
    type?: BillType | undefined;
    date_from?: string | undefined;
    date_to?: string | undefined;
    q?: string | undefined;
  sort_by: BillSortKey;
  sort_order: 'asc' | 'desc';
}

/** Fully resolved line, ready for persistence. */
export interface ResolvedBillItem {
  productId: string | null;
  productName: string;
  quantity: string;
  unitPrice: string;
  lineTotal: string;
}
