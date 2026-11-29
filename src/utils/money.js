import { Decimal } from 'decimal.js';
// ERP money has at most 2 decimal places and quantities at most 3.
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });
export function dec(value) {
    return new Decimal(value);
}
export function roundMoney(value) {
    return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}
export function toMoneyString(value) {
    return roundMoney(value).toFixed(2);
}
export function multiplyMoney(quantity, unitPrice) {
    return roundMoney(dec(quantity).times(dec(unitPrice)));
}
/**
 * Server-side money math. Clients never submit totals.
 */
export function calculateBillTotals(input) {
    const subtotal = input.items.reduce((sum, item) => sum.plus(multiplyMoney(item.quantity, item.unitPrice)), new Decimal(0));
    const taxAmount = roundMoney(subtotal.times(dec(input.taxRate)).dividedBy(100));
    const discountAmount = roundMoney(dec(input.discountAmount));
    const totalAmount = roundMoney(subtotal.plus(taxAmount).minus(discountAmount));
    return { subtotal: roundMoney(subtotal), taxAmount, discountAmount, totalAmount };
}
export function isNegativeOrZero(value) {
    return value.lte(0);
}
