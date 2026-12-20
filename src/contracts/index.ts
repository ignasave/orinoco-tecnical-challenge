import { z } from 'zod';

/**
 * Canonical non-negative decimal string used across DB and API transport.
 * Prevents JS floating-point precision loss and DoS exponent payloads.
 */
export const DECIMAL_TRANSPORT_REGEX = /^\d+(\.\d{1,6})?$/;
export const MAX_DECIMAL_STRING_LENGTH = 24;

export const DecimalStringSchema = z
  .string()
  .min(1)
  .max(MAX_DECIMAL_STRING_LENGTH)
  .regex(
    DECIMAL_TRANSPORT_REGEX,
    'Must be a canonical non-negative decimal string (e.g. "185000.00")',
  );

export const FieldKeySchema = z.enum([
  'power_value',
  'power_unit',
  'power_rating',
  'price_amount',
  'price_currency',
  'delivery_days',
  'warranty_months',
]);
export type FieldKey = z.infer<typeof FieldKeySchema>;

export const PowerUnitSchema = z.enum(['kW', 'kVA']);
export type PowerUnit = z.infer<typeof PowerUnitSchema>;

export const PowerRatingSchema = z.enum(['COP', 'PRP', 'ESP', 'UNKNOWN']);
export type PowerRating = z.infer<typeof PowerRatingSchema>;

export const CurrencySchema = z.enum(['USD', 'EUR']);
export type Currency = z.infer<typeof CurrencySchema>;

export const FieldStatusSchema = z.enum(['verified', 'missing', 'unverified_quote']);
export type FieldStatus = z.infer<typeof FieldStatusSchema>;

export const ExtractorModeSchema = z.enum(['replay', 'openai', 'duplicate_skipped']);
export type ExtractorMode = z.infer<typeof ExtractorModeSchema>;

export const ComparisonBandSchema = z.enum(['comparable', 'needs_clarification', 'duplicate']);
export type ComparisonBand = z.infer<typeof ComparisonBandSchema>;

export const ReasonCodeSchema = z.enum([
  'POWER_MEETS_COP_REQUIREMENT',
  'POWER_BELOW_COP_REQUIREMENT',
  'POWER_UNIT_OR_RATING_NOT_COMPARABLE',
  'MISSING_POWER_SPEC',
  'MISSING_PRICE',
  'MISSING_DELIVERY_DAYS',
  'MISSING_WARRANTY',
  'UNVERIFIED_SOURCE_QUOTE',
  'EXACT_DUPLICATE_SHA256',
  'STRUCTURAL_DUPLICATE',
  'FX_CONVERTED_EUR_TO_USD',
]);
export type ReasonCode = z.infer<typeof ReasonCodeSchema>;

export const DecisionActionSchema = z.enum([
  'exclude_duplicate',
  'request_clarification',
  'shortlist',
  'reject',
  'select_provisional',
  'note',
]);
export type DecisionAction = z.infer<typeof DecisionActionSchema>;

export const LocaleSchema = z.enum(['es', 'en']);
export type Locale = z.infer<typeof LocaleSchema>;

export const ErrorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'LLM_UNAVAILABLE',
  'INTERNAL_ERROR',
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const ExtractedFieldSchema = z.object({
  fieldKey: FieldKeySchema,
  value: z.string().nullable(),
  status: FieldStatusSchema,
  sourceQuote: z.string().nullable(),
  lineStart: z.number().int().positive().nullable(),
  lineEnd: z.number().int().positive().nullable(),
  extractorMode: ExtractorModeSchema,
});
export type ExtractedField = z.infer<typeof ExtractedFieldSchema>;

export const RfqConfigSchema = z.object({
  id: z.string(),
  title: z.string(),
  minPowerKwCop: DecimalStringSchema,
  fxEurToUsd: DecimalStringSchema,
  fxNote: z.string(),
});
export type RfqConfig = z.infer<typeof RfqConfigSchema>;

export const QuoteDocumentSchema = z.object({
  id: z.string(),
  code: z.string(),
  supplierName: z.string(),
  filename: z.string(),
  rawText: z.string(),
  sha256: z.string(),
  extractorMode: ExtractorModeSchema,
  createdAt: z.string(),
  fields: z.array(ExtractedFieldSchema),
});
export type QuoteDocument = z.infer<typeof QuoteDocumentSchema>;

export const CreateQuoteInputSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Quote code is required')
    .max(16, 'Quote code must be 16 characters or fewer')
    .regex(/^[A-Za-z0-9_-]+$/, 'Quote code may only contain letters, digits, - and _'),
  supplierName: z.string().trim().min(1, 'Supplier name is required').max(120),
  filename: z.string().trim().min(1).max(120).optional(),
  rawText: z
    .string()
    .trim()
    .min(10, 'Quote text must be at least 10 characters')
    .max(20_000, 'Quote text exceeds 20,000 character safety limit'),
});
export type CreateQuoteInput = z.infer<typeof CreateQuoteInputSchema>;

export const CreateDecisionInputSchema = z.object({
  documentId: z.string().nullable().optional(),
  action: DecisionActionSchema,
  actor: z.string().trim().min(1, 'Actor is required').max(80),
  rationale: z.string().trim().min(5, 'Rationale must be at least 5 characters').max(1000),
});
export type CreateDecisionInput = z.infer<typeof CreateDecisionInputSchema>;

export const UpdateDraftInputSchema = z.object({
  subject: z.string().trim().min(3).max(200),
  body: z.string().trim().min(10).max(8000),
});
export type UpdateDraftInput = z.infer<typeof UpdateDraftInputSchema>;

export const UpdateRfqInputSchema = z.object({
  minPowerKwCop: DecimalStringSchema,
  fxEurToUsd: DecimalStringSchema,
});
export type UpdateRfqInput = z.infer<typeof UpdateRfqInputSchema>;

export const DecisionRecordSchema = z.object({
  id: z.string(),
  rfqId: z.string(),
  documentId: z.string().nullable(),
  documentCode: z.string().nullable(),
  action: DecisionActionSchema,
  actor: z.string(),
  rationale: z.string(),
  snapshotJson: z.string(),
  createdAt: z.string(),
});
export type DecisionRecord = z.infer<typeof DecisionRecordSchema>;

export const SupplierDraftSchema = z.object({
  id: z.string(),
  rfqId: z.string(),
  documentId: z.string(),
  documentCode: z.string(),
  supplierName: z.string(),
  subject: z.string(),
  body: z.string(),
  missingReasonCodes: z.array(ReasonCodeSchema),
  /** Strictly draft-only invariant: this system never sends emails automatically. */
  status: z.literal('draft'),
  updatedAt: z.string(),
});
export type SupplierDraft = z.infer<typeof SupplierDraftSchema>;

/** Structured output schema expected from an LLM quote extractor. */
export const LlmExtractionOutputSchema = z.object({
  powerValue: z.string().nullable(),
  powerValueQuote: z.string().nullable(),
  powerUnit: PowerUnitSchema.nullable(),
  powerUnitQuote: z.string().nullable(),
  powerRating: PowerRatingSchema.nullable(),
  powerRatingQuote: z.string().nullable(),
  priceAmount: z.string().nullable(),
  priceAmountQuote: z.string().nullable(),
  priceCurrency: CurrencySchema.nullable(),
  priceCurrencyQuote: z.string().nullable(),
  deliveryDays: z.string().nullable(),
  deliveryDaysQuote: z.string().nullable(),
  warrantyMonths: z.string().nullable(),
  warrantyMonthsQuote: z.string().nullable(),
});
export type LlmExtractionOutput = z.infer<typeof LlmExtractionOutputSchema>;
