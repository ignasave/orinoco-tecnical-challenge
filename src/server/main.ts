import { createDbConnection, initSchema } from '../db/client.js';
import { rfqRequests } from '../db/schema.js';
import { seedOrinocoDatabase } from '../db/seed-data.js';
import { OpenAiQuoteExtractor } from '../llm/extractor.js';
import { TriageService } from '../services/triage.service.js';
import { buildServer } from './app.js';

async function main() {
  const port = Number(process.env.PORT ?? 3001);
  const { client, db } = createDbConnection();
  await initSchema(client);

  // Auto-seed on first start if empty so `pnpm dev` works out of the box
  const existing = await db.select().from(rfqRequests);
  if (existing.length === 0) {
    await seedOrinocoDatabase(db);
  }

  const extractor = new OpenAiQuoteExtractor();
  const service = new TriageService(db, extractor);
  const app = buildServer(service);

  await app.listen({ port, host: '127.0.0.1' });
  console.log(
    `Orinoco API listening on http://127.0.0.1:${port} (AI live mode: ${extractor.isLiveEnabled() ? 'enabled' : 'offline/deterministic'})`,
  );
}

void main();
