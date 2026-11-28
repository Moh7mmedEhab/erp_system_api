import { Decimal } from 'decimal.js';

// ERP money has at most 2 decimal places and quantities at most 3.
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export type DecimalInput = string | number | Decimal;

export function dec(value: DecimalInput): Decimal {
  return new Decimal(value);
}

export function roundMoney(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function toMoneyString(value: Decimal): string {
  return roundMoney(value).toFixed(2);
}

export function multiplyMoney(quantity: DecimalInput, unitPrice: DecimalInput): Decimal {
  return roundMoney(dec(quantity).times(dec(unitPrice)));
}

export interface BillTotalsInput {
  items: Array<{ quantity: DecimalInput; unitPrice: DecimalInput }>;
  taxRate: DecimalInput;
  discountAmount: DecimalInput;
}

export interface BillTotals {
  subtotal: Decimal;
  taxAmount: Decimal;
  discountAmount: Decimal;
  totalAmount: Decimal;
}

/**
 * Server-side money math. Clients never submit totals.
 */
export function calculateBillTotals(input: BillTotalsInput): BillTotals {
  const subtotal = input.items.reduce(
    (sum, item) => sum.plus(multiplyMoney(item.quantity, item.unitPrice)),
    new Decimal(0),
  );
  const taxAmount = roundMoney(subtotal.times(dec(input.taxRate)).dividedBy(100));
  const discountAmount = roundMoney(dec(input.discountAmount));
  const totalAmount = roundMoney(subtotal.plus(taxAmount).minus(discountAmount));

  return { subtotal: roundMoney(subtotal), taxAmount, discountAmount, totalAmount };
}

export function isNegativeOrZero(value: Decimal): boolean {
  return value.lte(0);
}
