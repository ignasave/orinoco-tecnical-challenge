import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createDbConnection, initSchema } from '../src/db/client.js';
import { seedOrinocoDatabase } from '../src/db/seed-data.js';
import { OpenAiQuoteExtractor } from '../src/llm/extractor.js';
import { TriageService } from '../src/services/triage.service.js';

interface DemoCheck {
  name: string;
  passed: boolean;
  detail: string;
}

const DEMO_DB_PATH = path.resolve(process.cwd(), 'data/orinoco_demo.db');

async function main() {
  const conn = createDbConnection(`file:${DEMO_DB_PATH}`);
  try {
    await initSchema(conn.client);
    await seedOrinocoDatabase(conn.db);

    const service = new TriageService(conn.db, new OpenAiQuoteExtractor({ apiKey: '' }));

    await service.recordDecision({
      documentId: 'quote-a2',
      action: 'exclude_duplicate',
      actor: 'Ingeniería de Procura',
      rationale: 'Duplicado exacto de A verificado por hash SHA-256 idéntico.',
    });

    await service.recordDecision({
      documentId: 'quote-b',
      action: 'request_clarification',
      actor: 'Ingeniería de Procura',
      rationale:
        'Oferta en 1.500 kVA PRP no es comparable con 1.200 kW COP sin confirmar cos φ y derating ISO 8528-1; además falta garantía.',
    });

    await service.recordDecision({
      documentId: 'quote-a',
      action: 'shortlist',
      actor: 'Ingeniería de Procura',
      rationale:
        'Única oferta completa y comparable en kW COP (USD 185.000, 21 días, 12 meses de garantía) mientras se esperan aclaraciones de B y C.',
    });
  } finally {
    conn.client.close();
  }

  // Re-open with a fresh SQLite client to verify restart persistence
  const reopened = createDbConnection(`file:${DEMO_DB_PATH}`);
  try {
    const freshService = new TriageService(reopened.db, new OpenAiQuoteExtractor({ apiKey: '' }));
    const workspace = await freshService.getWorkspace();
    const report = await freshService.getReport('es');

    const quoteC = workspace.evaluation.comparable.find((q) => q.document.code === 'C');
    const quoteB = workspace.evaluation.needsClarification.find((q) => q.document.code === 'B');
    const quoteA2 = workspace.evaluation.duplicates.find((q) => q.document.code === 'A2');

    const checks: DemoCheck[] = [
      {
        name: 'Comparable band contains A and C',
        passed: workspace.evaluation.comparable.map((q) => q.document.code).join(',') === 'A,C',
        detail: workspace.evaluation.comparable.map((q) => q.document.code).join(','),
      },
      {
        name: 'B blocked without assuming kVA PRP = kW COP',
        passed: quoteB?.power.reasonCode === 'POWER_UNIT_OR_RATING_NOT_COMPARABLE',
        detail: quoteB?.power.reasonCode ?? 'missing',
      },
      {
        name: 'A2 detected as exact SHA-256 duplicate of A',
        passed:
          quoteA2?.duplicate?.duplicateOfCode === 'A' &&
          quoteA2.duplicate.reasonCode === 'EXACT_DUPLICATE_SHA256',
        detail: `${quoteA2?.duplicate?.duplicateOfCode ?? '?'} (${quoteA2?.duplicate?.reasonCode ?? '?'})`,
      },
      {
        name: 'C converted EUR 170000 * 1.10 = USD 187000.00 (BigNumber)',
        passed: quoteC?.normalizedPriceUsd === '187000.00',
        detail: quoteC?.normalizedPriceUsd ?? 'null',
      },
      {
        name: 'Missing warranty detected on both B and C',
        passed:
          Boolean(quoteB?.missingReasonCodes.includes('MISSING_WARRANTY')) &&
          Boolean(quoteC?.missingReasonCodes.includes('MISSING_WARRANTY')),
        detail: `B=${quoteB?.missingReasonCodes.join('|')} C=${quoteC?.missingReasonCodes.join('|')}`,
      },
      {
        name: 'Drafts generated only for B and C with status="draft"',
        passed:
          workspace.drafts.map((d) => d.documentCode).join(',') === 'B,C' &&
          workspace.drafts.every((d) => d.status === 'draft'),
        detail: workspace.drafts.map((d) => `${d.documentCode}:${d.status}`).join(', '),
      },
      {
        name: '3 decisions persisted across SQLite client restart',
        passed: workspace.decisions.length === 3 && report.decisions.length === 3,
        detail: `${workspace.decisions.length} decisions`,
      },
    ];

    for (const c of checks) {
      console.log(`[${c.passed ? 'PASS' : 'FAIL'}] ${c.name} (${c.detail})`);
    }
    if (checks.some((c) => !c.passed)) {
      process.exitCode = 1;
      return;
    }

    const outDir = path.resolve(process.cwd(), 'examples');
    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, 'report.md'), report.markdown, 'utf8');
    writeFileSync(path.join(outDir, 'workspace.json'), JSON.stringify(workspace, null, 2), 'utf8');

    const draftsMd = workspace.drafts
      .map(
        (d) =>
          `## Borrador — Cotización ${d.documentCode} (${d.supplierName})\n\n**Estado:** \`${d.status}\` (sin envío)\n\n**Asunto:** ${d.subject}\n\n\`\`\`text\n${d.body}\n\`\`\``,
      )
      .join('\n\n---\n\n');

    writeFileSync(path.join(outDir, 'drafts.md'), draftsMd, 'utf8');
    console.log(
      `All ${checks.length}/${checks.length} demo checks passed. Wrote examples/report.md, examples/drafts.md, examples/workspace.json`,
    );
  } finally {
    reopened.client.close();
    try {
      unlinkSync(DEMO_DB_PATH);
    } catch {
      // ignore
    }
  }
}

void main();
