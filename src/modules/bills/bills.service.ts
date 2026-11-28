import { pool, withTransaction } from '../../config/db.js';
import { buildPaginationMeta, type PaginatedResult } from '../../utils/http.js';
import { toPageRequest } from '../../utils/pagination.js';
import { calculateBillTotals, multiplyMoney, toMoneyString } from '../../utils/money.js';
import { findProductsByIds } from '../products/products.repositories.js';
import * as billRepository from './bills.repositories.js';
import { BILL_STATUS_TRANSITIONS, type BillStatus } from './bills.constants.js';
import { billsErrors } from './bills.errors.js';
import type {
  BillItemRow,
  BillListQuery,
  BillRow,
  PublicBill,
  PublicBillItem,
  ResolvedBillItem,
} from './bills.types.js';
import type { BillPayloadInput } from './bills.validation.js';

function toPublicItem(row: BillItemRow): PublicBillItem {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    quantity: row.quantity,
    unitPrice: row.unit_price,
    lineTotal: row.line_total,
  };
}

export function toPublicBill(row: BillRow, items?: BillItemRow[]): PublicBill {
  const bill: PublicBill = {
    id: row.id,
    billNumber: row.bill_number,
    type: row.type,
    status: row.status,
    counterpartyName: row.counterparty_name,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    taxRate: row.tax_rate,
    subtotal: row.subtotal,
    taxAmount: row.tax_amount,
    discountAmount: row.discount_amount,
    totalAmount: row.total_amount,
    currency: row.currency,
    notes: row.notes,
    createdBy: row.created_by,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
  if (items) {
    bill.items = items.map(toPublicItem);
  }
  return bill;
}

/**
 * Resolves each line against the products table:
 *  - product_id must exist and be active
 *  - product_name and unit_price are snapshotted from the product when omitted
 *  - line_total is always computed server-side
 */
async function resolveItems(items: BillPayloadInput['items']): Promise<ResolvedBillItem[]> {
  const productIds = [
    ...new Set(
      items
        .map((item) => item.product_id)
        .filter((id): id is string => id !== undefined),
    ),
  ];

  const products = await findProductsByIds(productIds);
  const productsById = new Map(products.map((product) => [product.id, product]));

  return items.map((item) => {
    const product = item.product_id ? productsById.get(item.product_id) : undefined;

    if (item.product_id && !product) {
      throw billsErrors.unknownProduct(item.product_id);
    }
    if (product && !product.is_active) {
      throw billsErrors.inactiveProduct(product.name);
    }

    const unitPrice = item.unit_price ?? product?.unit_price;
    if (unitPrice === undefined) {
      throw billsErrors.unknownProduct(item.product_id ?? 'unknown');
    }

    const productName = item.product_name ?? product?.name;
    if (!productName) {
      throw billsErrors.unknownProduct(item.product_id ?? 'unknown');
    }

    return {
      productId: product?.id ?? null,
      productName,
      quantity: item.quantity,
      unitPrice,
      lineTotal: toMoneyString(multiplyMoney(item.quantity, unitPrice)),
    };
  });
}

interface ComputedBill {
  items: ResolvedBillItem[];
  subtotal: string;
  taxAmount: string;
  discountAmount: string;
  totalAmount: string;
}

async function computeBill(input: BillPayloadInput): Promise<ComputedBill> {
  const items = await resolveItems(input.items);
  const totals = calculateBillTotals({
    items: items.map((item) => ({ quantity: item.quantity, unitPrice: item.unitPrice })),
    taxRate: input.tax_rate,
    discountAmount: input.discount_amount,
  });

  if (totals.totalAmount.isNegative()) {
    throw billsErrors.discountTooLarge();
  }

  return {
    items,
    subtotal: toMoneyString(totals.subtotal),
    taxAmount: toMoneyString(totals.taxAmount),
    discountAmount: toMoneyString(totals.discountAmount),
    totalAmount: toMoneyString(totals.totalAmount),
  };
}

export async function createBill(
  input: BillPayloadInput,
  createdBy: string,
): Promise<PublicBill> {
  const computed = await computeBill(input);

  return withTransaction(async (client) => {
    const billNumber = await billRepository.nextBillNumber(client);
    const bill = await billRepository.insertBill(client, {
      billNumber,
      type: input.type,
      counterpartyName: input.counterparty_name,
      issueDate: input.issue_date,
      dueDate: input.due_date ?? null,
      taxRate: input.tax_rate,
      subtotal: computed.subtotal,
      taxAmount: computed.taxAmount,
      discountAmount: computed.discountAmount,
      totalAmount: computed.totalAmount,
      currency: input.currency,
      notes: input.notes ?? null,
      createdBy,
    });

    const items = await billRepository.insertBillItems(client, bill.id, computed.items);
    return toPublicBill(bill, items);
  });
}

export async function getBill(id: string): Promise<PublicBill> {
  const bill = await billRepository.findBillById(pool, id);
  if (!bill) throw billsErrors.notFound(id);
  const items = await billRepository.findBillItems(pool, bill.id);
  return toPublicBill(bill, items);
}

export async function listBills(
  query: BillListQuery,
): Promise<PaginatedResult<PublicBill>> {
  const page = toPageRequest(query.page, query.limit);
  const { rows, total } = await billRepository.listBills({
    status: query.status ?? null,
    type: query.type ?? null,
    dateFrom: query.date_from ?? null,
    dateTo: query.date_to ?? null,
    q: query.q ?? null,
    sortBy: query.sort_by,
    sortOrder: query.sort_order,
    limit: page.limit,
    offset: page.offset,
  });

  return {
    items: rows.map((row) => toPublicBill(row)),
    meta: buildPaginationMeta(page.page, page.limit, total),
  };
}

/** Replaces a draft bill and all of its items atomically. */
export async function updateBill(
  id: string,
  input: BillPayloadInput,
): Promise<PublicBill> {
  const computed = await computeBill(input);

  return withTransaction(async (client) => {
    const existing = await billRepository.findBillForUpdate(client, id);
    if (!existing) throw billsErrors.notFound(id);
    if (existing.status !== 'draft') throw billsErrors.notDraft(existing.status);

    await billRepository.deleteBillItems(client, id);
    const items = await billRepository.insertBillItems(client, id, computed.items);

    const updated = await billRepository.updateBill(client, id, [
      { column: 'type', value: input.type },
      { column: 'counterparty_name', value: input.counterparty_name },
      { column: 'issue_date', value: input.issue_date },
      { column: 'due_date', value: input.due_date ?? null },
      { column: 'tax_rate', value: input.tax_rate },
      { column: 'subtotal', value: computed.subtotal },
      { column: 'tax_amount', value: computed.taxAmount },
      { column: 'discount_amount', value: computed.discountAmount },
      { column: 'total_amount', value: computed.totalAmount },
      { column: 'currency', value: input.currency },
      { column: 'notes', value: input.notes ?? null },
    ]);

    if (!updated) throw billsErrors.notFound(id);
    return toPublicBill(updated, items);
  });
}

export async function changeBillStatus(
  id: string,
  nextStatus: BillStatus,
): Promise<PublicBill> {
  return withTransaction(async (client) => {
    const existing = await billRepository.findBillForUpdate(client, id);
    if (!existing) throw billsErrors.notFound(id);

    if (existing.status === nextStatus) {
      const items = await billRepository.findBillItems(client, id);
      return toPublicBill(existing, items);
    }

    if (!BILL_STATUS_TRANSITIONS[existing.status].includes(nextStatus)) {
      throw billsErrors.invalidTransition(existing.status, nextStatus);
    }

    const updated = await billRepository.updateBill(client, id, [
      { column: 'status', value: nextStatus },
    ]);
    if (!updated) throw billsErrors.notFound(id);

    const items = await billRepository.findBillItems(client, id);
    return toPublicBill(updated, items);
  });
}

export async function deleteBill(id: string): Promise<void> {
  await withTransaction(async (client) => {
    const existing = await billRepository.findBillForUpdate(client, id);
    if (!existing) throw billsErrors.notFound(id);
    if (existing.status !== 'draft') throw billsErrors.notDraft(existing.status);
    await billRepository.deleteBill(client, id);
  });
}
