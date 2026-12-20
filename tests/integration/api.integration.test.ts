import { unlinkSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDbConnection, initSchema, type DbConnection } from '../../src/db/client.js';
import { seedOrinocoDatabase } from '../../src/db/seed-data.js';
import { verifyExtractionFields } from '../../src/domain/normalize-extraction.js';
import { OpenAiQuoteExtractor, type QuoteExtractor } from '../../src/llm/extractor.js';
import { buildServer } from '../../src/server/app.js';
import { TriageService, type WorkspacePayload } from '../../src/services/triage.service.js';

const TEST_DB_PATH = path.resolve(process.cwd(), 'data/orinoco_test.db');
const TEST_DB_URL = `file:${TEST_DB_PATH}`;

const QUOTE_D_TEXT =
  'Generador 1.300 kW COP. Precio total: EUR 165.000. Entrega: 18 días. Garantía: 24 meses.';

describe('Orinoco API + SQLite integration', () => {
  let conn: DbConnection;
  let extractSpy: ReturnType<typeof vi.fn>;
  let app: ReturnType<typeof buildServer>;

  beforeAll(async () => {
    conn = createDbConnection(TEST_DB_URL);
    await initSchema(conn.client);
  });

  beforeEach(async () => {
    await seedOrinocoDatabase(conn.db);
    extractSpy = vi.fn(async (rawText: string) => ({
      fields: verifyExtractionFields(
        rawText,
        {
          powerValue: '1300',
          powerValueQuote: '1.300 kW COP',
          powerUnit: 'kW',
          powerUnitQuote: '1.300 kW COP',
          powerRating: 'COP',
          powerRatingQuote: '1.300 kW COP',
          priceAmount: '165000',
          priceAmountQuote: 'EUR 165.000',
          priceCurrency: 'EUR',
          priceCurrencyQuote: 'EUR 165.000',
          deliveryDays: '18',
          deliveryDaysQuote: '18 días',
          warrantyMonths: '24',
          warrantyMonthsQuote: 'Garantía: 24 meses',
        },
        'openai',
      ),
      mode: 'openai' as const,
    }));
    const extractor: QuoteExtractor = {
      isLiveEnabled: () => true,
      extract: extractSpy,
    };
    const service = new TriageService(conn.db, extractor);
    app = buildServer(service);
  });

  afterAll(() => {
    conn.client.close();
    try {
      unlinkSync(TEST_DB_PATH);
    } catch {
      // ignore if already removed
    }
  });

  it('serves the seeded Orinoco workspace with A, B, C, A2 and draft-only inquiries for B and C', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/workspace' });
    expect(res.statusCode).toBe(200);

    const payload = res.json<WorkspacePayload>();
    expect(payload.evaluation.comparable.map((q) => q.document.code)).toEqual(['A', 'C']);
    expect(payload.evaluation.needsClarification.map((q) => q.document.code)).toEqual(['B']);
    expect(payload.evaluation.duplicates.map((q) => q.document.code)).toEqual(['A2']);
    expect(payload.drafts.map((d) => d.documentCode)).toEqual(['B', 'C']);
    expect(payload.drafts.every((d) => d.status === 'draft')).toBe(true);
  });

  it('dynamically ingests a new quote D and short-circuits exact duplicates with 0 extractor calls', async () => {
    const createD = await app.inject({
      method: 'POST',
      url: '/api/quotes',
      payload: {
        code: 'D',
        supplierName: 'Delta Energy Corp.',
        rawText: QUOTE_D_TEXT,
      },
    });
    expect(createD.statusCode).toBe(201);
    expect(extractSpy).toHaveBeenCalledTimes(1);

    // D (USD 181.500) should now rank ahead of A (USD 185.000) and C (USD 187.000)
    const wsAfterD = (
      await app.inject({ method: 'GET', url: '/api/workspace' })
    ).json<WorkspacePayload>();
    expect(wsAfterD.evaluation.comparable.map((q) => q.document.code)).toEqual(['D', 'A', 'C']);
    expect(wsAfterD.evaluation.comparable[0]?.normalizedPriceUsd).toBe('181500.00');

    // Upload an exact duplicate of D -> must skip extractor (0 additional calls)
    const createD2 = await app.inject({
      method: 'POST',
      url: '/api/quotes',
      payload: {
        code: 'D2',
        supplierName: 'Delta Energy Corp. (Reenvío)',
        rawText: QUOTE_D_TEXT,
      },
    });
    expect(createD2.statusCode).toBe(201);
    expect(createD2.json<{ quote: { extractorMode: string } }>().quote.extractorMode).toBe(
      'duplicate_skipped',
    );
    expect(extractSpy).toHaveBeenCalledTimes(1); // Still 1!
  });

  it('returns explicit 503 LLM_UNAVAILABLE when OPENAI_API_KEY is missing instead of falling back silently', async () => {
    const offlineApp = buildServer(
      new TriageService(conn.db, new OpenAiQuoteExtractor({ apiKey: '' })),
    );

    const res = await offlineApp.inject({
      method: 'POST',
      url: '/api/quotes',
      payload: {
        code: 'E',
        supplierName: 'Epsilon Generators',
        rawText: 'Generador 1.400 kW COP, USD 190.000, entrega 20 días, garantía 12 meses.',
      },
    });
    expect(res.statusCode).toBe(503);
    expect(res.json<{ error: { code: string } }>().error.code).toBe('LLM_UNAVAILABLE');
  });

  it('recalculates power compliance and FX totals when RFQ parameters are updated via PATCH /api/rfq', async () => {
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/rfq',
      payload: {
        minPowerKwCop: '1250',
        fxEurToUsd: '1.05',
      },
    });
    expect(res.statusCode).toBe(200);

    const payload = res.json<WorkspacePayload>();
    // C (1250 kW COP, EUR 170000 * 1.05 = USD 178500.00) now meets >= 1250 and ranks #1;
    // A (1200 kW COP) drops below minimum!
    expect(payload.evaluation.comparable.map((q) => q.document.code)).toEqual(['C', 'A']);
    expect(payload.evaluation.comparable[0]?.normalizedPriceUsd).toBe('178500.00');
    expect(payload.evaluation.comparable[0]?.power.meetsRequirement).toBe(true);
    expect(payload.evaluation.comparable[1]?.power.meetsRequirement).toBe(false);
    expect(payload.evaluation.comparable[1]?.power.reasonCode).toBe('POWER_BELOW_COP_REQUIREMENT');
  });

  it('rolls back quote ingestion atomically if writing extracted fields fails mid-transaction', async () => {
    const failingExtractor: QuoteExtractor = {
      isLiveEnabled: () => true,
      extract: async () => ({
        // Duplicate fieldKey violates UNIQUE(document_id, field_key) mid-transaction
        fields: [
          {
            fieldKey: 'power_value',
            value: '1300',
            status: 'verified',
            sourceQuote: '1.300',
            lineStart: 1,
            lineEnd: 1,
            extractorMode: 'openai',
          },
          {
            fieldKey: 'power_value',
            value: '1300',
            status: 'verified',
            sourceQuote: '1.300',
            lineStart: 1,
            lineEnd: 1,
            extractorMode: 'openai',
          },
        ],
        mode: 'openai',
      }),
    };

    const txApp = buildServer(new TriageService(conn.db, failingExtractor));
    const res = await txApp.inject({
      method: 'POST',
      url: '/api/quotes',
      payload: {
        code: 'Z',
        supplierName: 'Rollback Test Corp.',
        rawText: 'Generador 1.300 kW COP, USD 180.000, entrega 20 días, garantía 12 meses.',
      },
    });
    expect(res.statusCode).toBe(500);

    // Ensure no orphan quote_document Z was persisted
    const ws = (
      await app.inject({ method: 'GET', url: '/api/workspace' })
    ).json<WorkspacePayload>();
    expect(ws.evaluation.all.some((q) => q.document.code === 'Z')).toBe(false);
    expect(ws.evaluation.summary.totalQuotes).toBe(4);
  });

  it('persists decisions and draft edits across fresh DB connections and includes them in the report', async () => {
    const decRes = await app.inject({
      method: 'POST',
      url: '/api/decisions',
      payload: {
        documentId: 'quote-b',
        action: 'request_clarification',
        actor: 'Ingeniería de Procura',
        rationale: 'No se asume equivalencia entre 1.500 kVA PRP y 1.200 kW COP; falta garantía.',
      },
    });
    expect(decRes.statusCode).toBe(201);

    const draftRes = await app.inject({
      method: 'PATCH',
      url: '/api/drafts/draft-b',
      payload: {
        subject: '[Borrador] Aclaración técnica urgente — Cotización B',
        body: 'Estimado proveedor B, favor confirmar kW COP ISO 8528-1 y garantía.',
      },
    });
    expect(draftRes.statusCode).toBe(200);
    expect(draftRes.json<{ draft: { status: string } }>().draft.status).toBe('draft');

    // Re-open a fresh DB client to prove persistence across restart
    const freshConn = createDbConnection(TEST_DB_URL);
    try {
      const freshService = new TriageService(freshConn.db, {
        isLiveEnabled: () => false,
        extract: extractSpy,
      });
      const report = await freshService.getReport('es');
      expect(report.decisions).toHaveLength(1);
      expect(report.markdown).toContain('request_clarification');
      expect(report.markdown).toContain('1.500 kVA PRP');
    } finally {
      freshConn.client.close();
    }
  });
});
