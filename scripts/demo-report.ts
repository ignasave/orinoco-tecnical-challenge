import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createDbConnection, initSchema } from '../src/db/client.js';
import { seedOrinocoDatabase } from '../src/db/seed-data.js';
import { OpenAiQuoteExtractor } from '../src/llm/extractor.js';
import { TriageService } from '../src/services/triage.service.js';

async function main() {
  const { client, db } = createDbConnection('file:data/orinoco_demo.db');
  try {
    await initSchema(client);
    await seedOrinocoDatabase(db);

    const service = new TriageService(db, new OpenAiQuoteExtractor({ apiKey: '' }));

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

    const report = await service.getReport('es');
    const workspace = await service.getWorkspace();

    const outDir = path.resolve(process.cwd(), 'examples');
    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, 'report.md'), report.markdown, 'utf8');

    const draftsMd = workspace.drafts
      .map(
        (d) =>
          `## Borrador — Cotización ${d.documentCode} (${d.supplierName})\n\n**Estado:** \`${d.status}\` (sin envío)\n\n**Asunto:** ${d.subject}\n\n\`\`\`text\n${d.body}\n\`\`\``,
      )
      .join('\n\n---\n\n');

    writeFileSync(path.join(outDir, 'drafts.md'), draftsMd, 'utf8');
    console.log('Generated examples/report.md and examples/drafts.md');
  } finally {
    client.close();
  }
}

void main();
