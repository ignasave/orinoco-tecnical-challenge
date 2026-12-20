import { describe, expect, it } from 'vitest';
import {
  compareDecimals,
  convertEurToUsd,
  normalizeUsdAmount,
  parseDecimal,
  subtractMoney,
} from './money.js';

describe('money (BigNumber precision)', () => {
  it('converts EUR 170000 at 1.10 USD/EUR without floating-point drift', () => {
    expect(convertEurToUsd('170000', '1.10')).toBe('187000.00');
  });

  it('handles classic binary float edge cases accurately', () => {
    // In JS floats: 0.1 * 0.2 = 0.020000000000000004 and 19.99 * 1.1 = 21.989000000000004
    expect(convertEurToUsd('19.99', '1.10')).toBe('21.99');
    expect(subtractMoney('187000.00', '185000.00')).toBe('2000.00');
    expect(subtractMoney('0.30', '0.10')).toBe('0.20');
  });

  it('normalizes USD amounts to 2 decimal places with ROUND_HALF_UP', () => {
    expect(normalizeUsdAmount('185000')).toBe('185000.00');
    expect(normalizeUsdAmount('100.005')).toBe('100.01');
  });

  it('rejects scientific notation and DoS payloads', () => {
    expect(() => parseDecimal('1e99999999')).toThrow();
    expect(() => parseDecimal('1e5')).toThrow();
    expect(() => parseDecimal('-100')).toThrow();
    expect(() => parseDecimal('185,000')).toThrow();
    expect(() => parseDecimal('9'.repeat(30))).toThrow();
  });

  it('compares canonical decimals accurately', () => {
    expect(compareDecimals('1200', '1200.00')).toBe(0);
    expect(compareDecimals('1250', '1200')).toBe(1);
    expect(compareDecimals('1199.99', '1200')).toBe(-1);
  });
});
