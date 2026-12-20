import { unlinkSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDbConnection, initSchema, type DbConnection } from '../../src/db/client.js';
import { seedOrinocoDatabase } from '../../src/db/seed-data.js';
import { extractQuoteDeterministically } from '../../src/domain/fallback-extractor.js';
import type { QuoteExtractor } from '../../src/llm/extractor.js';
import { buildServer } from '../../src/server/app.js';
import { TriageService, type WorkspacePayload } from '../../src/services/triage.service.js';

const TEST_DB_PATH = path.resolve(process.cwd(), 'data/orinoco_test.db');
const TEST_DB_URL = `file:${TEST_DB_PATH}`;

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
      fields: extractQuoteDeterministically(rawText, 'deterministic'),
      mode: 'deterministic' as const,
    }));
    const extractor: QuoteExtractor = {
      isLiveEnabled: () => false,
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
    // 1. Add a new valid quote D (1.300 kW COP, EUR 165.000 = USD 181.500, 18 days, 24 months)
    const createD = await app.inject({
      method: 'POST',
      url: '/api/quotes',
      payload: {
        code: 'D',
        supplierName: 'Delta Energy Corp.',
        rawText:
          'Generador 1.300 kW COP. Precio total: EUR 165.000. Entrega: 18 días. Garantía: 24 meses.',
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

    // 2. Upload an exact duplicate of D -> must skip extractor (0 additional calls)
    const createD2 = await app.inject({
      method: 'POST',
      url: '/api/quotes',
      payload: {
        code: 'D2',
        supplierName: 'Delta Energy Corp. (Reenvío)',
        rawText:
          'Generador 1.300 kW COP. Precio total: EUR 165.000. Entrega: 18 días. Garantía: 24 meses.',
      },
    });
    expect(createD2.statusCode).toBe(201);
    expect(createD2.json<{ quote: { extractorMode: string } }>().quote.extractorMode).toBe(
      'duplicate_skipped',
    );
    expect(extractSpy).toHaveBeenCalledTimes(1); // Still 1!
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
