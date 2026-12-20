import type {
  Currency,
  ExtractedField,
  LlmExtractionOutput,
  PowerRating,
  PowerUnit,
} from '../contracts/index.js';
import { verifyExtractionFields } from './normalize-extraction.js';

/**
 * Normalizes Spanish/European/US numeric strings like "1.200", "185.000", "170,000.50"
 * into canonical decimal strings ("1200", "185000", "170000.50").
 */
export function normalizeNumericToken(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, '');

  // Pattern with thousands dots and optional comma decimals: e.g. 185.000 or 1.200,50
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    return cleaned.replace(/\./g, '').replace(',', '.');
  }
  // Pattern with thousands commas and optional dot decimals: e.g. 185,000 or 1,200.50
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    return cleaned.replace(/,/g, '');
  }
  // Single comma decimal: e.g. 1,10
  if (/^\d+,\d+$/.test(cleaned)) {
    return cleaned.replace(',', '.');
  }
  return cleaned;
}

/**
 * Deterministic regex-based quote extractor used when OPENAI_API_KEY is not configured
 * or as a safe offline fallback. Always produces verbatim source quotes verified in code.
 */
export function extractQuoteDeterministically(
  rawText: string,
  mode: 'deterministic' | 'replay' = 'deterministic',
): ExtractedField[] {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');

  // Avoid matching RFQ header lines like "Solicitud Generador >= 1.200 kW COP"
  const bodyLines = lines.filter((line) => !/^\s*(Para:|For:|Solicitud|RFQ)/i.test(line));
  const searchable = bodyLines.join('\n');

  // 1. Power: e.g. "1.200 kW COP", "1.500 kVA PRP", "1250 kW COP"
  const powerMatch = searchable.match(/(\d+(?:[.,]\d+)*)\s*(kW|kVA)\s*(COP|PRP|ESP)?/i);
  let powerValue: string | null = null;
  let powerUnit: PowerUnit | null = null;
  let powerRating: PowerRating | null = null;
  let powerQuote: string | null = null;

  if (powerMatch && powerMatch[1] && powerMatch[2]) {
    powerValue = normalizeNumericToken(powerMatch[1]);
    powerUnit = powerMatch[2].toLowerCase() === 'kva' ? 'kVA' : 'kW';
    const rawRating = powerMatch[3]?.toUpperCase();
    powerRating =
      rawRating === 'COP' || rawRating === 'PRP' || rawRating === 'ESP' ? rawRating : 'UNKNOWN';
    powerQuote = powerMatch[0];
  }

  // 2. Price: e.g. "USD 185.000", "EUR 170.000", "160.000 USD"
  const priceMatchPrefix = searchable.match(/\b(USD|EUR)\s*(\d+(?:[.,]\d+)*)/i);
  const priceMatchSuffix = searchable.match(/(\d+(?:[.,]\d+)*)\s*(USD|EUR)\b/i);
  let priceAmount: string | null = null;
  let priceCurrency: Currency | null = null;
  let priceQuote: string | null = null;

  if (priceMatchPrefix && priceMatchPrefix[1] && priceMatchPrefix[2]) {
    priceCurrency = priceMatchPrefix[1].toUpperCase() as Currency;
    priceAmount = normalizeNumericToken(priceMatchPrefix[2]);
    priceQuote = priceMatchPrefix[0];
  } else if (priceMatchSuffix && priceMatchSuffix[1] && priceMatchSuffix[2]) {
    priceAmount = normalizeNumericToken(priceMatchSuffix[1]);
    priceCurrency = priceMatchSuffix[2].toUpperCase() as Currency;
    priceQuote = priceMatchSuffix[0];
  }

  // 3. Delivery days: e.g. "21 días", "14 days"
  const deliveryMatch = searchable.match(/(\d+)\s*(días|dias|days)/i);
  const deliveryDays = deliveryMatch?.[1] ?? null;
  const deliveryQuote = deliveryMatch?.[0] ?? null;

  // 4. Warranty months: e.g. "12 meses", "24 months" (skip explicit "no indicada")
  const warrantyMissingMatch = searchable.match(
    /garant[ií]a[^.\n]*(no indicada|no incluida|pendiente|not stated|n\/a)/i,
  );
  const warrantyMatch = searchable.match(/(?:garant[ií]a|warranty)[^.\n]*?(\d+)\s*(meses|months)/i);
  const warrantyMonths = warrantyMatch?.[1] ?? null;
  const warrantyQuote = warrantyMatch?.[0] ?? warrantyMissingMatch?.[0] ?? null;

  const payload: LlmExtractionOutput = {
    powerValue,
    powerValueQuote: powerQuote,
    powerUnit,
    powerUnitQuote: powerQuote,
    powerRating,
    powerRatingQuote: powerQuote,
    priceAmount,
    priceAmountQuote: priceQuote,
    priceCurrency,
    priceCurrencyQuote: priceQuote,
    deliveryDays,
    deliveryDaysQuote: deliveryQuote,
    warrantyMonths,
    warrantyMonthsQuote: warrantyQuote,
  };

  return verifyExtractionFields(rawText, payload, mode);
}
