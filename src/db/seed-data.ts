import { readFileSync } from 'node:fs';
import path from 'node:path';
import { nanoid } from 'nanoid';
import type { QuoteDocument, RfqConfig } from '../contracts/index.js';
import { evaluateQuotes } from '../domain/comparison.js';
import { buildSupplierDrafts } from '../domain/drafts.js';
import { computeContentHash } from '../domain/duplicates.js';
import { extractQuoteDeterministically } from '../domain/fallback-extractor.js';
import type { AppDb } from './client.js';
import {
  decisions,
  extractedFields,
  quoteDocuments,
  rfqRequests,
  supplierDrafts,
} from './schema.js';

export const DEFAULT_RFQ_ID = 'rfq-orinoco-1200kw-cop';

interface SeedFixtureSpec {
  id: string;
  code: string;
  supplierName: string;
  filename: string;
  createdAt: string;
}

const FIXTURE_SPECS: SeedFixtureSpec[] = [
  {
    id: 'quote-a',
    code: 'A',
    supplierName: 'Alfa Generación Industrial S.A.',
    filename: 'quote-a.txt',
    createdAt: '2026-12-15T10:00:00.000Z',
  },
  {
    id: 'quote-b',
    code: 'B',
    supplierName: 'Beta Power Systems Corp.',
    filename: 'quote-b.txt',
    createdAt: '2026-12-15T11:30:00.000Z',
  },
  {
    id: 'quote-c',
    code: 'C',
    supplierName: 'Gamma EuroGen GmbH',
    filename: 'quote-c.txt',
    createdAt: '2026-12-16T09:15:00.000Z',
  },
  {
    id: 'quote-a2',
    code: 'A2',
    supplierName: 'Alfa Generación Industrial S.A.',
    filename: 'quote-a2.txt',
    createdAt: '2026-12-16T14:45:00.000Z',
  },
];

export async function seedOrinocoDatabase(db: AppDb): Promise<void> {
  const rfq: RfqConfig = {
    id: DEFAULT_RFQ_ID,
    title: 'Generador industrial >= 1.200 kW COP',
    minPowerKwCop: '1200',
    fxEurToUsd: '1.10',
    fxNote: 'Cambio ficticio fijo (1 EUR = 1,10 USD)',
  };

  await db.transaction(async (tx) => {
    await tx.delete(supplierDrafts);
    await tx.delete(decisions);
    await tx.delete(extractedFields);
    await tx.delete(quoteDocuments);
    await tx.delete(rfqRequests);

    await tx.insert(rfqRequests).values({
      id: rfq.id,
      title: rfq.title,
      minPowerKwCop: rfq.minPowerKwCop,
      fxEurToUsd: rfq.fxEurToUsd,
      fxNote: rfq.fxNote,
      createdAt: '2026-12-15T09:00:00.000Z',
    });

    const loadedDocs: QuoteDocument[] = [];
    const seenHashes = new Set<string>();

    for (const spec of FIXTURE_SPECS) {
      const fullPath = path.resolve(process.cwd(), 'fixtures/quotes', spec.filename);
      const rawText = readFileSync(fullPath, 'utf8');
      const sha256 = computeContentHash(rawText);
      const isExactDup = seenHashes.has(sha256);
      const mode = isExactDup ? 'duplicate_skipped' : 'replay';
      seenHashes.add(sha256);

      const fields = extractQuoteDeterministically(rawText, 'replay').map((f) => ({
        ...f,
        extractorMode: mode as QuoteDocument['extractorMode'],
      }));

      await tx.insert(quoteDocuments).values({
        id: spec.id,
        rfqId: rfq.id,
        code: spec.code,
        supplierName: spec.supplierName,
        filename: spec.filename,
        rawText,
        sha256,
        extractorMode: mode,
        createdAt: spec.createdAt,
      });

      for (const field of fields) {
        await tx.insert(extractedFields).values({
          id: nanoid(),
          documentId: spec.id,
          fieldKey: field.fieldKey,
          value: field.value,
          status: field.status,
          sourceQuote: field.sourceQuote,
          lineStart: field.lineStart,
          lineEnd: field.lineEnd,
          extractorMode: field.extractorMode,
        });
      }

      loadedDocs.push({
        id: spec.id,
        code: spec.code,
        supplierName: spec.supplierName,
        filename: spec.filename,
        rawText,
        sha256,
        extractorMode: mode,
        createdAt: spec.createdAt,
        fields,
      });
    }

    const evaluation = evaluateQuotes(rfq, loadedDocs);
    const drafts = buildSupplierDrafts(evaluation, 'es');
    const now = new Date().toISOString();

    for (const draft of drafts) {
      await tx.insert(supplierDrafts).values({
        id: `draft-${draft.documentCode.toLowerCase()}`,
        rfqId: rfq.id,
        documentId: draft.documentId,
        documentCode: draft.documentCode,
        supplierName: draft.supplierName,
        subject: draft.subject,
        body: draft.body,
        missingReasonCodesJson: JSON.stringify(draft.missingReasonCodes),
        status: 'draft',
        updatedAt: now,
      });
    }
  });
}
