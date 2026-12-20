import BigNumber from 'bignumber.js';
import { DECIMAL_TRANSPORT_REGEX, MAX_DECIMAL_STRING_LENGTH } from '../contracts/index.js';

/**
 * Isolated BigNumber constructor configured for procurement financial math.
 * Inspired by Biyuya's BigNumber discipline, simplified for fiat FX calculations:
 * - 6 intermediate decimal places, ROUND_HALF_UP
 * - No exponential notation
 * - Bounded exponent range to prevent DoS inputs (e.g. "1e99999999")
 */
export const INTERMEDIATE_DECIMAL_PLACES = 6;
export const FIAT_DISPLAY_DECIMALS = 2;

export const MoneyBigNumber = BigNumber.clone({
  DECIMAL_PLACES: INTERMEDIATE_DECIMAL_PLACES,
  ROUNDING_MODE: BigNumber.ROUND_HALF_UP,
  EXPONENTIAL_AT: 1e9,
  RANGE: [-15, 15],
  FORMAT: {
    decimalSeparator: '.',
    groupSeparator: '',
    groupSize: 0,
  },
});

export type MoneyValue = InstanceType<typeof MoneyBigNumber>;

/**
 * Parses a canonical decimal string into an isolated MoneyBigNumber.
 * Rejects JS floats, scientific notation, and out-of-range strings.
 */
export function parseDecimal(raw: string): MoneyValue {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_DECIMAL_STRING_LENGTH) {
    throw new Error(`Invalid decimal length: "${raw}"`);
  }
  if (!DECIMAL_TRANSPORT_REGEX.test(trimmed)) {
    throw new Error(`Invalid canonical decimal string: "${raw}"`);
  }
  const value = new MoneyBigNumber(trimmed);
  if (!value.isFinite() || value.isNaN()) {
    throw new Error(`Non-finite decimal value: "${raw}"`);
  }
  return value;
}

/**
 * Formats a MoneyBigNumber to a fixed-precision canonical decimal string (e.g. "187000.00").
 */
export function toFixedMoneyString(value: MoneyValue, decimals = FIAT_DISPLAY_DECIMALS): string {
  return value.decimalPlaces(decimals, MoneyBigNumber.ROUND_HALF_UP).toFixed(decimals);
}

/**
 * Converts an amount in EUR to USD using an explicit canonical FX rate string.
 * Returns canonical 2-decimal USD string without JS floating-point error.
 */
export function convertEurToUsd(eurAmount: string, fxEurToUsd: string): string {
  const eur = parseDecimal(eurAmount);
  const rate = parseDecimal(fxEurToUsd);
  return toFixedMoneyString(eur.times(rate), FIAT_DISPLAY_DECIMALS);
}

/**
 * Normalizes a USD amount to canonical 2-decimal representation.
 */
export function normalizeUsdAmount(usdAmount: string): string {
  return toFixedMoneyString(parseDecimal(usdAmount), FIAT_DISPLAY_DECIMALS);
}

/**
 * Computes signed delta (a - b) as a canonical 2-decimal string (e.g. "2000.00", "0.00").
 */
export function subtractMoney(a: string, b: string): string {
  const diff = parseDecimal(a).minus(parseDecimal(b));
  return diff
    .decimalPlaces(FIAT_DISPLAY_DECIMALS, MoneyBigNumber.ROUND_HALF_UP)
    .toFixed(FIAT_DISPLAY_DECIMALS);
}

/**
 * Compares two canonical decimal strings (-1 if a < b, 0 if equal, 1 if a > b).
 */
export function compareDecimals(a: string, b: string): -1 | 0 | 1 {
  const cmp = parseDecimal(a).comparedTo(parseDecimal(b));
  if (cmp === null || cmp === 0) return 0;
  return cmp < 0 ? -1 : 1;
}
