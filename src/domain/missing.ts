import type { ExtractedField, ReasonCode } from '../contracts/index.js';

export interface MissingFieldsSummary {
  missingReasonCodes: ReasonCode[];
  unverifiedFieldKeys: ExtractedField['fieldKey'][];
}

function hasVerified(fields: ExtractedField[], key: ExtractedField['fieldKey']): boolean {
  return fields.some((f) => f.fieldKey === key && f.status === 'verified' && f.value !== null);
}

/**
 * Detects missing commercial/technical fields and flags any unverified citations.
 */
export function detectMissingFields(fields: ExtractedField[]): MissingFieldsSummary {
  const missingReasonCodes: ReasonCode[] = [];

  if (
    !hasVerified(fields, 'power_value') ||
    !hasVerified(fields, 'power_unit') ||
    !hasVerified(fields, 'power_rating')
  ) {
    missingReasonCodes.push('MISSING_POWER_SPEC');
  }

  if (!hasVerified(fields, 'price_amount') || !hasVerified(fields, 'price_currency')) {
    missingReasonCodes.push('MISSING_PRICE');
  }

  if (!hasVerified(fields, 'delivery_days')) {
    missingReasonCodes.push('MISSING_DELIVERY_DAYS');
  }

  if (!hasVerified(fields, 'warranty_months')) {
    missingReasonCodes.push('MISSING_WARRANTY');
  }

  const unverifiedFieldKeys = fields
    .filter((f) => f.status === 'unverified_quote')
    .map((f) => f.fieldKey);

  if (unverifiedFieldKeys.length > 0) {
    missingReasonCodes.push('UNVERIFIED_SOURCE_QUOTE');
  }

  return { missingReasonCodes, unverifiedFieldKeys };
}
