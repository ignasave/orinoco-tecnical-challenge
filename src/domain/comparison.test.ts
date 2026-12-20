import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LlmExtractionOutputSchema,
  type LlmExtractionOutput,
  type QuoteDocument,
  type RfqConfig,
} from '../contracts/index.js';
import { verifyCitation } from './citations.js';
import { evaluateQuotes } from './comparison.js';
import { buildSupplierDrafts } from './drafts.js';
import { computeContentHash } from './duplicates.js';
import { verifyExtractionFields } from './normalize-extraction.js';
import { buildComparisonReport } from './report.js';

const RFQ: RfqConfig = {
  id: 'rfq-orinoco-001',
  title: 'Generador >= 1.200 kW COP',
  minPowerKwCop: '1200',
  fxEurToUsd: '1.10',
  fxNote: 'Fictional fixed rate (1 EUR = 1.10 USD)',
};

const RECORDINGS = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'fixtures/recordings.json'), 'utf8'),
) as Record<string, LlmExtractionOutput>;

function loadFixtureQuote(
  id: string,
  code: string,
  supplierName: string,
  filename: string,
): QuoteDocument {
  const fullPath = path.resolve(process.cwd(), 'fixtures/quotes', filename);
  const rawText = readFileSync(fullPath, 'utf8');
  const recorded = LlmExtractionOutputSchema.parse(RECORDINGS[filename]);
  return {
    id,
    code,
    supplierName,
    filename,
    rawText,
    sha256: computeContentHash(rawText),
    extractorMode: 'replay',
    createdAt: '2026-12-19T00:00:00.000Z',
    fields: verifyExtractionFields(rawText, recorded, 'replay'),
  };
}

describe('Orinoco quote evaluation domain', () => {
  const quoteA = loadFixtureQuote('q-a', 'A', 'Alfa Generación Industrial S.A.', 'quote-a.txt');
  const quoteB = loadFixtureQuote('q-b', 'B', 'Beta Power Systems Corp.', 'quote-b.txt');
  const quoteC = loadFixtureQuote('q-c', 'C', 'Gamma EuroGen GmbH', 'quote-c.txt');
  const quoteA2 = loadFixtureQuote('q-a2', 'A2', 'Alfa Generación Industrial S.A.', 'quote-a2.txt');

  it('classifies A and C as comparable, B as needs_clarification (no kVA PRP equivalence), and A2 as exact duplicate', () => {
    const result = evaluateQuotes(RFQ, [quoteA, quoteB, quoteC, quoteA2]);

    expect(result.comparable.map((q) => q.document.code)).toEqual(['A', 'C']);
    expect(result.needsClarification.map((q) => q.document.code)).toEqual(['B']);
    expect(result.duplicates.map((q) => q.document.code)).toEqual(['A2']);

    // A: complete, compliant, lowest comparable USD
    const evalA = result.comparable[0]!;
    expect(evalA.isCompleteForAward).toBe(true);
    expect(evalA.normalizedPriceUsd).toBe('185000.00');
    expect(evalA.priceDeltaVsBestComparableUsd).toBe('0.00');
    expect(evalA.warrantyMonths).toBe(12);
    expect(evalA.deliveryDays).toBe(21);

    // C: EUR 170.000 -> USD 187.000, missing warranty, +2000 USD and +14 days vs A
    const evalC = result.comparable[1]!;
    expect(evalC.isCompleteForAward).toBe(false);
    expect(evalC.fxApplied).toBe(true);
    expect(evalC.normalizedPriceUsd).toBe('187000.00');
    expect(evalC.priceDeltaVsBestComparableUsd).toBe('2000.00');
    expect(evalC.deliveryDeltaVsFastestComparableDays).toBe(14);
    expect(evalC.missingReasonCodes).toContain('MISSING_WARRANTY');

    // B: 1.500 kVA PRP must NEVER be treated as equivalent to 1.200 kW COP, and warranty is missing
    const evalB = result.needsClarification[0]!;
    expect(evalB.power.comparable).toBe(false);
    expect(evalB.power.meetsRequirement).toBe(false);
    expect(evalB.power.reasonCode).toBe('POWER_UNIT_OR_RATING_NOT_COMPARABLE');
    expect(evalB.missingReasonCodes).toContain('MISSING_WARRANTY');

    // A2: exact SHA-256 duplicate of A
    const evalA2 = result.duplicates[0]!;
    expect(evalA2.duplicate?.duplicateOfCode).toBe('A');
    expect(evalA2.duplicate?.reasonCode).toBe('EXACT_DUPLICATE_SHA256');
  });

  it('detects structural duplicates even when raw text header differs', () => {
    const modifiedText = `REENVIO POR EMAIL\n${quoteA.rawText}`;
    const recordedA = LlmExtractionOutputSchema.parse(RECORDINGS['quote-a.txt']);
    const quoteACopy: QuoteDocument = {
      ...quoteA,
      id: 'q-a-repost',
      code: 'A3',
      filename: 'quote-a-forwarded.txt',
      rawText: modifiedText,
      sha256: computeContentHash(modifiedText),
      fields: verifyExtractionFields(modifiedText, recordedA, 'openai'),
    };

    const result = evaluateQuotes(RFQ, [quoteA, quoteACopy]);
    expect(result.duplicates).toHaveLength(1);
    expect(result.duplicates[0]?.duplicate?.reasonCode).toBe('STRUCTURAL_DUPLICATE');
    expect(result.duplicates[0]?.duplicate?.duplicateOfCode).toBe('A');
  });

  it('rejects hallucinated source quotes that do not appear verbatim in the document', () => {
    const rawText = 'Generador 1.200 kW COP. Precio USD 185.000. Entrega 21 días.';
    expect(verifyCitation(rawText, '1.200 kW COP').verified).toBe(true);
    expect(verifyCitation(rawText, 'Garantía 24 meses').verified).toBe(false);

    const fields = verifyExtractionFields(
      rawText,
      {
        powerValue: '1200',
        powerValueQuote: '1.200 kW COP',
        powerUnit: 'kW',
        powerUnitQuote: '1.200 kW COP',
        powerRating: 'COP',
        powerRatingQuote: '1.200 kW COP',
        priceAmount: '185000',
        priceAmountQuote: 'USD 185.000',
        priceCurrency: 'USD',
        priceCurrencyQuote: 'USD 185.000',
        deliveryDays: '21',
        deliveryDaysQuote: '21 días',
        warrantyMonths: '24',
        warrantyMonthsQuote: 'Garantía 24 meses', // Hallucinated!
      },
      'openai',
    );

    const warranty = fields.find((f) => f.fieldKey === 'warranty_months');
    expect(warranty?.status).toBe('unverified_quote');
  });

  it('generates draft-only supplier inquiries for B and C (never A or duplicate A2)', () => {
    const evaluation = evaluateQuotes(RFQ, [quoteA, quoteB, quoteC, quoteA2]);
    const draftsEs = buildSupplierDrafts(evaluation, 'es');

    expect(draftsEs.map((d) => d.documentCode)).toEqual(['C', 'B']);
    for (const draft of draftsEs) {
      expect(draft.status).toBe('draft');
      expect(draft.body).toContain('NO ENVIADO');
    }

    const draftB = draftsEs.find((d) => d.documentCode === 'B')!;
    expect(draftB.body).toContain('ISO 8528-1');
    expect(draftB.body).toContain('kW COP');
    expect(draftB.body).toContain('Garantía');

    const draftC = draftsEs.find((d) => d.documentCode === 'C')!;
    expect(draftC.body).toContain('Garantía');
    expect(draftC.body).toContain('EUR');
  });

  it('builds auditable Markdown reports in both es and en', () => {
    const evaluation = evaluateQuotes(RFQ, [quoteA, quoteB, quoteC, quoteA2]);
    const reportEs = buildComparisonReport(evaluation, [], 'es', '2026-12-19T12:00:00.000Z');
    const reportEn = buildComparisonReport(evaluation, [], 'en', '2026-12-19T12:00:00.000Z');

    expect(reportEs.markdown).toContain('USD 187000.00');
    expect(reportEs.markdown).toContain('EXACT_DUPLICATE_SHA256');
    expect(reportEs.markdown).toContain('POWER_UNIT_OR_RATING_NOT_COMPARABLE');
    expect(reportEn.markdown).toContain('Not Comparable Without Technical Clarification');
  });
});
