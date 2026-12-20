import type {
  ExtractedField,
  ExtractorMode,
  FieldKey,
  LlmExtractionOutput,
} from '../contracts/index.js';
import { verifyCitation } from './citations.js';

interface CandidateField {
  fieldKey: FieldKey;
  value: string | null;
  sourceQuote: string | null;
}

/**
 * Converts a structured extraction payload (from OpenAI, replay, or deterministic parser)
 * into citation-verified ExtractedField records.
 *
 * SECURITY & ANTI-HALLUCINATION GATE:
 * Any non-null extracted value whose sourceQuote does not appear verbatim in rawText
 * is downgraded to `unverified_quote` so ungrounded claims never drive comparisons.
 */
export function verifyExtractionFields(
  rawText: string,
  payload: LlmExtractionOutput,
  extractorMode: ExtractorMode,
): ExtractedField[] {
  const candidates: CandidateField[] = [
    { fieldKey: 'power_value', value: payload.powerValue, sourceQuote: payload.powerValueQuote },
    { fieldKey: 'power_unit', value: payload.powerUnit, sourceQuote: payload.powerUnitQuote },
    { fieldKey: 'power_rating', value: payload.powerRating, sourceQuote: payload.powerRatingQuote },
    { fieldKey: 'price_amount', value: payload.priceAmount, sourceQuote: payload.priceAmountQuote },
    {
      fieldKey: 'price_currency',
      value: payload.priceCurrency,
      sourceQuote: payload.priceCurrencyQuote,
    },
    {
      fieldKey: 'delivery_days',
      value: payload.deliveryDays,
      sourceQuote: payload.deliveryDaysQuote,
    },
    {
      fieldKey: 'warranty_months',
      value: payload.warrantyMonths,
      sourceQuote: payload.warrantyMonthsQuote,
    },
  ];

  return candidates.map((c) => {
    if (c.value === null || c.value.trim() === '') {
      // Preserve quote if document explicitly states "garantía no indicada"
      const citation = verifyCitation(rawText, c.sourceQuote);
      return {
        fieldKey: c.fieldKey,
        value: null,
        status: 'missing',
        sourceQuote: citation.verified ? c.sourceQuote : null,
        lineStart: citation.lineStart,
        lineEnd: citation.lineEnd,
        extractorMode,
      };
    }

    const citation = verifyCitation(rawText, c.sourceQuote);
    if (!citation.verified) {
      return {
        fieldKey: c.fieldKey,
        value: c.value.trim(),
        status: 'unverified_quote',
        sourceQuote: c.sourceQuote,
        lineStart: null,
        lineEnd: null,
        extractorMode,
      };
    }

    return {
      fieldKey: c.fieldKey,
      value: c.value.trim(),
      status: 'verified',
      sourceQuote: c.sourceQuote,
      lineStart: citation.lineStart,
      lineEnd: citation.lineEnd,
      extractorMode,
    };
  });
}
