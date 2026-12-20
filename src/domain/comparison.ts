import type {
  ComparisonBand,
  Currency,
  ExtractedField,
  QuoteDocument,
  ReasonCode,
  RfqConfig,
} from '../contracts/index.js';
import { detectDuplicates, type DuplicateMatch } from './duplicates.js';
import { detectMissingFields } from './missing.js';
import { compareDecimals, convertEurToUsd, normalizeUsdAmount, subtractMoney } from './money.js';
import { evaluatePowerCompliance, type PowerEvaluation } from './power.js';

export interface EvaluatedQuote {
  document: QuoteDocument;
  band: ComparisonBand;
  duplicate: DuplicateMatch | null;
  power: PowerEvaluation;
  missingReasonCodes: ReasonCode[];
  unverifiedFieldKeys: ExtractedField['fieldKey'][];
  originalPriceAmount: string | null;
  originalCurrency: Currency | null;
  normalizedPriceUsd: string | null;
  fxApplied: boolean;
  fxRateUsed: string | null;
  priceDeltaVsBestComparableUsd: string | null;
  deliveryDays: number | null;
  deliveryDeltaVsFastestComparableDays: number | null;
  warrantyMonths: number | null;
  reasonCodes: ReasonCode[];
  isCompleteForAward: boolean;
}

export interface ComparisonEvaluation {
  rfq: RfqConfig;
  comparable: EvaluatedQuote[];
  needsClarification: EvaluatedQuote[];
  duplicates: EvaluatedQuote[];
  all: EvaluatedQuote[];
  summary: {
    totalQuotes: number;
    comparableCount: number;
    needsClarificationCount: number;
    duplicateCount: number;
    completeAndCompliantCount: number;
    bestComparableQuoteCode: string | null;
    lowestComparableUsd: string | null;
    fastestComparableDays: number | null;
  };
}

function getVerifiedField(
  fields: ExtractedField[],
  key: ExtractedField['fieldKey'],
): string | null {
  const found = fields.find((f) => f.fieldKey === key && f.status === 'verified');
  return found?.value ?? null;
}

/**
 * Deterministically evaluates all quote documents against the RFQ configuration.
 * - Never assumes power equivalence between kVA PRP and kW COP.
 * - Uses isolated BigNumber arithmetic for all EUR -> USD conversions and deltas.
 * - Separates quotes into three explicit bands: comparable, needs_clarification, duplicate.
 */
export function evaluateQuotes(rfq: RfqConfig, documents: QuoteDocument[]): ComparisonEvaluation {
  const duplicateMap = detectDuplicates(documents);

  const preliminary: EvaluatedQuote[] = documents.map((document) => {
    const duplicate = duplicateMap.get(document.id) ?? null;
    const power = evaluatePowerCompliance(document.fields, rfq.minPowerKwCop);
    const missing = detectMissingFields(document.fields);

    const originalPriceAmount = getVerifiedField(document.fields, 'price_amount');
    const rawCurrency = getVerifiedField(document.fields, 'price_currency');
    const originalCurrency: Currency | null =
      rawCurrency === 'USD' || rawCurrency === 'EUR' ? rawCurrency : null;

    let normalizedPriceUsd: string | null = null;
    let fxApplied = false;
    let fxRateUsed: string | null = null;

    if (originalPriceAmount && originalCurrency === 'USD') {
      normalizedPriceUsd = normalizeUsdAmount(originalPriceAmount);
    } else if (originalPriceAmount && originalCurrency === 'EUR') {
      normalizedPriceUsd = convertEurToUsd(originalPriceAmount, rfq.fxEurToUsd);
      fxApplied = true;
      fxRateUsed = rfq.fxEurToUsd;
    }

    const rawDelivery = getVerifiedField(document.fields, 'delivery_days');
    const deliveryDays = rawDelivery !== null ? Number.parseInt(rawDelivery, 10) : null;

    const rawWarranty = getVerifiedField(document.fields, 'warranty_months');
    const warrantyMonths = rawWarranty !== null ? Number.parseInt(rawWarranty, 10) : null;

    const reasonCodes: ReasonCode[] = [];
    if (duplicate) {
      reasonCodes.push(duplicate.reasonCode);
    }
    reasonCodes.push(power.reasonCode);
    for (const code of missing.missingReasonCodes) {
      if (!reasonCodes.includes(code)) {
        reasonCodes.push(code);
      }
    }
    if (fxApplied) {
      reasonCodes.push('FX_CONVERTED_EUR_TO_USD');
    }

    let band: ComparisonBand;
    if (duplicate) {
      band = 'duplicate';
    } else if (!power.comparable || normalizedPriceUsd === null) {
      band = 'needs_clarification';
    } else {
      band = 'comparable';
    }

    const isCompleteForAward =
      band === 'comparable' &&
      power.meetsRequirement &&
      missing.missingReasonCodes.length === 0 &&
      missing.unverifiedFieldKeys.length === 0;

    return {
      document,
      band,
      duplicate,
      power,
      missingReasonCodes: missing.missingReasonCodes,
      unverifiedFieldKeys: missing.unverifiedFieldKeys,
      originalPriceAmount,
      originalCurrency,
      normalizedPriceUsd,
      fxApplied,
      fxRateUsed,
      priceDeltaVsBestComparableUsd: null,
      deliveryDays: Number.isFinite(deliveryDays) ? deliveryDays : null,
      deliveryDeltaVsFastestComparableDays: null,
      warrantyMonths: Number.isFinite(warrantyMonths) ? warrantyMonths : null,
      reasonCodes,
      isCompleteForAward,
    };
  });

  const comparable = preliminary
    .filter((item) => item.band === 'comparable')
    .sort((a, b) => {
      // Compliant COP quotes first, then lowest normalized USD price, then fastest delivery
      if (a.power.meetsRequirement !== b.power.meetsRequirement) {
        return a.power.meetsRequirement ? -1 : 1;
      }
      if (a.normalizedPriceUsd && b.normalizedPriceUsd) {
        const cmp = compareDecimals(a.normalizedPriceUsd, b.normalizedPriceUsd);
        if (cmp !== 0) return cmp;
      }
      const aDel = a.deliveryDays ?? Number.MAX_SAFE_INTEGER;
      const bDel = b.deliveryDays ?? Number.MAX_SAFE_INTEGER;
      return aDel - bDel;
    });

  const needsClarification = preliminary.filter((item) => item.band === 'needs_clarification');
  const duplicates = preliminary.filter((item) => item.band === 'duplicate');

  // Compute deltas strictly within the comparable band
  let lowestComparableUsd: string | null = null;
  let fastestComparableDays: number | null = null;

  for (const item of comparable) {
    if (item.normalizedPriceUsd) {
      if (
        lowestComparableUsd === null ||
        compareDecimals(item.normalizedPriceUsd, lowestComparableUsd) < 0
      ) {
        lowestComparableUsd = item.normalizedPriceUsd;
      }
    }
    if (item.deliveryDays !== null) {
      if (fastestComparableDays === null || item.deliveryDays < fastestComparableDays) {
        fastestComparableDays = item.deliveryDays;
      }
    }
  }

  for (const item of comparable) {
    if (item.normalizedPriceUsd && lowestComparableUsd) {
      item.priceDeltaVsBestComparableUsd = subtractMoney(
        item.normalizedPriceUsd,
        lowestComparableUsd,
      );
    }
    if (item.deliveryDays !== null && fastestComparableDays !== null) {
      item.deliveryDeltaVsFastestComparableDays = item.deliveryDays - fastestComparableDays;
    }
  }

  const bestComparable = comparable.find((c) => c.isCompleteForAward) ?? comparable[0] ?? null;

  return {
    rfq,
    comparable,
    needsClarification,
    duplicates,
    all: [...comparable, ...needsClarification, ...duplicates],
    summary: {
      totalQuotes: documents.length,
      comparableCount: comparable.length,
      needsClarificationCount: needsClarification.length,
      duplicateCount: duplicates.length,
      completeAndCompliantCount: comparable.filter((c) => c.isCompleteForAward).length,
      bestComparableQuoteCode: bestComparable?.document.code ?? null,
      lowestComparableUsd,
      fastestComparableDays,
    },
  };
}
