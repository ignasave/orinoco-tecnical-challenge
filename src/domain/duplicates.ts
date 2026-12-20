import { createHash } from 'node:crypto';
import type { ExtractedField, QuoteDocument, ReasonCode } from '../contracts/index.js';

export interface DuplicateMatch {
  duplicateOfId: string;
  duplicateOfCode: string;
  reasonCode: Extract<ReasonCode, 'EXACT_DUPLICATE_SHA256' | 'STRUCTURAL_DUPLICATE'>;
}

/**
 * Computes a deterministic SHA-256 hash of normalized document text.
 */
export function computeContentHash(rawText: string): string {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

function getFieldValue(fields: ExtractedField[], key: ExtractedField['fieldKey']): string {
  const found = fields.find((f) => f.fieldKey === key && f.status === 'verified');
  return found?.value?.trim().toLowerCase() ?? '';
}

/**
 * Builds a canonical structural fingerprint from verified commercial/technical fields.
 * Catches duplicates even if filenames or email headers differ.
 */
export function computeStructuralFingerprint(fields: ExtractedField[]): string | null {
  const power = getFieldValue(fields, 'power_value');
  const unit = getFieldValue(fields, 'power_unit');
  const rating = getFieldValue(fields, 'power_rating');
  const price = getFieldValue(fields, 'price_amount');
  const currency = getFieldValue(fields, 'price_currency');
  const delivery = getFieldValue(fields, 'delivery_days');
  const warranty = getFieldValue(fields, 'warranty_months');

  // Require at least power and price to avoid false positives on empty documents
  if (!power || !price) {
    return null;
  }

  return [power, unit, rating, price, currency, delivery, warranty].join('|');
}

/**
 * Detects exact (SHA-256) and structural duplicates in chronological/insertion order.
 * The earliest document is kept as canonical; subsequent matches point to it.
 */
export function detectDuplicates(documents: QuoteDocument[]): Map<string, DuplicateMatch> {
  const matches = new Map<string, DuplicateMatch>();
  const seenByHash = new Map<string, QuoteDocument>();
  const seenByFingerprint = new Map<string, QuoteDocument>();

  for (const doc of documents) {
    const exactOriginal = seenByHash.get(doc.sha256);
    if (exactOriginal) {
      matches.set(doc.id, {
        duplicateOfId: exactOriginal.id,
        duplicateOfCode: exactOriginal.code,
        reasonCode: 'EXACT_DUPLICATE_SHA256',
      });
      continue;
    }

    const fingerprint = computeStructuralFingerprint(doc.fields);
    if (fingerprint) {
      const structuralOriginal = seenByFingerprint.get(fingerprint);
      if (structuralOriginal) {
        matches.set(doc.id, {
          duplicateOfId: structuralOriginal.id,
          duplicateOfCode: structuralOriginal.code,
          reasonCode: 'STRUCTURAL_DUPLICATE',
        });
        continue;
      }
      seenByFingerprint.set(fingerprint, doc);
    }

    seenByHash.set(doc.sha256, doc);
  }

  return matches;
}
