import type { ExtractedField, ReasonCode } from '../contracts/index.js';
import { compareDecimals } from './money.js';

export interface PowerEvaluation {
  comparable: boolean;
  meetsRequirement: boolean;
  declaredValue: string | null;
  declaredUnit: string | null;
  declaredRating: string | null;
  reasonCode: Extract<
    ReasonCode,
    | 'POWER_MEETS_COP_REQUIREMENT'
    | 'POWER_BELOW_COP_REQUIREMENT'
    | 'POWER_UNIT_OR_RATING_NOT_COMPARABLE'
    | 'MISSING_POWER_SPEC'
  >;
}

function getVerifiedField(
  fields: ExtractedField[],
  key: ExtractedField['fieldKey'],
): string | null {
  const field = fields.find((f) => f.fieldKey === key && f.status === 'verified');
  return field?.value ?? null;
}

/**
 * Evaluates generator power against an ISO 8528-1 minimum kW COP requirement.
 *
 * CRITICAL DOMAIN RULE:
 * Never assumes equivalence between kVA and kW (requires confirmed power factor cos phi)
 * and never assumes equivalence between PRP/ESP and COP (different ISO 8528 duty ratings).
 */
export function evaluatePowerCompliance(
  fields: ExtractedField[],
  minPowerKwCop: string,
): PowerEvaluation {
  const declaredValue = getVerifiedField(fields, 'power_value');
  const declaredUnit = getVerifiedField(fields, 'power_unit');
  const declaredRating = getVerifiedField(fields, 'power_rating');

  if (!declaredValue || !declaredUnit || !declaredRating) {
    return {
      comparable: false,
      meetsRequirement: false,
      declaredValue,
      declaredUnit,
      declaredRating,
      reasonCode: 'MISSING_POWER_SPEC',
    };
  }

  // Strictly require kW AND COP; never convert kVA or PRP/ESP
  if (declaredUnit !== 'kW' || declaredRating !== 'COP') {
    return {
      comparable: false,
      meetsRequirement: false,
      declaredValue,
      declaredUnit,
      declaredRating,
      reasonCode: 'POWER_UNIT_OR_RATING_NOT_COMPARABLE',
    };
  }

  const meets = compareDecimals(declaredValue, minPowerKwCop) >= 0;
  return {
    comparable: true,
    meetsRequirement: meets,
    declaredValue,
    declaredUnit,
    declaredRating,
    reasonCode: meets ? 'POWER_MEETS_COP_REQUIREMENT' : 'POWER_BELOW_COP_REQUIREMENT',
  };
}
