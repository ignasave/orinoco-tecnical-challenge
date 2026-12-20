import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { drizzle, type LibSQLDatabase } from 'drizzle-orm/libsql';
import * as schema from './schema.js';

export type AppDb = LibSQLDatabase<typeof schema>;

export interface DbConnection {
  client: Client;
  db: AppDb;
}

export function createDbConnection(
  url: string = process.env.DATABASE_URL ?? 'file:data/orinoco.db',
): DbConnection {
  if (url.startsWith('file:')) {
    const filePath = url.slice('file:'.length);
    const dir = path.dirname(path.resolve(process.cwd(), filePath));
    mkdirSync(dir, { recursive: true });
  }

  const client = createClient({ url });
  const db = drizzle(client, { schema });
  return { client, db };
}

export async function initSchema(client: Client): Promise<void> {
  await client.execute('PRAGMA foreign_keys = ON;');

  await client.execute(`
    CREATE TABLE IF NOT EXISTS rfq_requests (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      min_power_kw_cop TEXT NOT NULL,
      fx_eur_to_usd TEXT NOT NULL,
      fx_note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS quote_documents (
      id TEXT PRIMARY KEY,
      rfq_id TEXT NOT NULL REFERENCES rfq_requests(id) ON DELETE CASCADE,
      code TEXT NOT NULL,
      supplier_name TEXT NOT NULL,
      filename TEXT NOT NULL,
      raw_text TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      extractor_mode TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  await client.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS quote_documents_rfq_code_idx
    ON quote_documents(rfq_id, code);
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS extracted_fields (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES quote_documents(id) ON DELETE CASCADE,
      field_key TEXT NOT NULL,
      value TEXT,
      status TEXT NOT NULL,
      source_quote TEXT,
      line_start INTEGER,
      line_end INTEGER,
      extractor_mode TEXT NOT NULL
    );
  `);

  await client.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS extracted_fields_doc_key_idx
    ON extracted_fields(document_id, field_key);
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS decisions (
      id TEXT PRIMARY KEY,
      rfq_id TEXT NOT NULL REFERENCES rfq_requests(id) ON DELETE CASCADE,
      document_id TEXT REFERENCES quote_documents(id) ON DELETE SET NULL,
      document_code TEXT,
      action TEXT NOT NULL,
      actor TEXT NOT NULL,
      rationale TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS supplier_drafts (
      id TEXT PRIMARY KEY,
      rfq_id TEXT NOT NULL REFERENCES rfq_requests(id) ON DELETE CASCADE,
      document_id TEXT NOT NULL REFERENCES quote_documents(id) ON DELETE CASCADE,
      document_code TEXT NOT NULL,
      supplier_name TEXT NOT NULL,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      missing_reason_codes_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      updated_at TEXT NOT NULL
    );
  `);

  await client.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS supplier_drafts_rfq_doc_idx
    ON supplier_drafts(rfq_id, document_id);
  `);
}
