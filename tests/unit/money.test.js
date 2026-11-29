import { describe, expect, it } from 'vitest';
import { calculateBillTotals, dec, isNegativeOrZero, multiplyMoney, roundMoney, toMoneyString, } from '../../src/utils/money.js';
describe('money arithmetic', () => {
    it('multiplies quantity by unit price with 2-decimal rounding', () => {
        expect(toMoneyString(multiplyMoney('3', '250.75'))).toBe('752.25');
        expect(toMoneyString(multiplyMoney('1.5', '19.99'))).toBe('29.99');
    });
    it('rounds half up instead of using floating point', () => {
        // 0.1 + 0.2 is 0.30000000000000004 in IEEE-754.
        expect(toMoneyString(dec('0.1').plus(dec('0.2')))).toBe('0.30');
        expect(toMoneyString(roundMoney(dec('2.345')))).toBe('2.35');
        expect(toMoneyString(roundMoney(dec('2.344')))).toBe('2.34');
    });
    it('computes bill totals with tax and discount', () => {
        const totals = calculateBillTotals({
            items: [
                { quantity: '3', unitPrice: '250.75' },
                { quantity: '1', unitPrice: '100.00' },
            ],
            taxRate: '14',
            discountAmount: '10.00',
        });
        expect(toMoneyString(totals.subtotal)).toBe('852.25');
        expect(toMoneyString(totals.taxAmount)).toBe('119.32');
        expect(toMoneyString(totals.discountAmount)).toBe('10.00');
        expect(toMoneyString(totals.totalAmount)).toBe('961.57');
    });
    it('rounds tax to the nearest cent', () => {
        const totals = calculateBillTotals({
            items: [{ quantity: '1', unitPrice: '0.05' }],
            taxRate: '10',
            discountAmount: '0',
        });
        // 0.05 * 10% = 0.005 -> 0.01 half-up
        expect(toMoneyString(totals.taxAmount)).toBe('0.01');
    });
    it('keeps precision for large amounts', () => {
        const total = multiplyMoney('999999999999.99', '1');
        expect(toMoneyString(total)).toBe('999999999999.99');
    });
    it('detects non-positive amounts', () => {
        expect(isNegativeOrZero(dec('0'))).toBe(true);
        expect(isNegativeOrZero(dec('-1'))).toBe(true);
        expect(isNegativeOrZero(dec('0.01'))).toBe(false);
    });
    it('can produce a negative total when the discount is too large', () => {
        const totals = calculateBillTotals({
            items: [{ quantity: '1', unitPrice: '10.00' }],
            taxRate: '0',
            discountAmount: '25.00',
        });
        expect(totals.totalAmount.isNegative()).toBe(true);
    });
    it('computes zero totals for an empty items list', () => {
        const totals = calculateBillTotals({
            items: [],
            taxRate: '14',
            discountAmount: '0',
        });
        expect(toMoneyString(totals.subtotal)).toBe('0.00');
        expect(toMoneyString(totals.taxAmount)).toBe('0.00');
        expect(toMoneyString(totals.totalAmount)).toBe('0.00');
    });
    it('handles fractional-cent line totals by rounding each line independently', () => {
        // 3 × 1.33 = 3.99 (not 3.9900000000000002)
        expect(toMoneyString(multiplyMoney('3', '1.33'))).toBe('3.99');
        // 7 × 0.07 = 0.49
        expect(toMoneyString(multiplyMoney('7', '0.07'))).toBe('0.49');
    });
});
