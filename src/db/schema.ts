import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const rfqRequests = sqliteTable('rfq_requests', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  minPowerKwCop: text('min_power_kw_cop').notNull(),
  fxEurToUsd: text('fx_eur_to_usd').notNull(),
  fxNote: text('fx_note').notNull(),
  createdAt: text('created_at').notNull(),
});

export const quoteDocuments = sqliteTable(
  'quote_documents',
  {
    id: text('id').primaryKey(),
    rfqId: text('rfq_id')
      .notNull()
      .references(() => rfqRequests.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    supplierName: text('supplier_name').notNull(),
    filename: text('filename').notNull(),
    rawText: text('raw_text').notNull(),
    sha256: text('sha256').notNull(),
    extractorMode: text('extractor_mode').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [uniqueIndex('quote_documents_rfq_code_idx').on(table.rfqId, table.code)],
);

export const extractedFields = sqliteTable(
  'extracted_fields',
  {
    id: text('id').primaryKey(),
    documentId: text('document_id')
      .notNull()
      .references(() => quoteDocuments.id, { onDelete: 'cascade' }),
    fieldKey: text('field_key').notNull(),
    value: text('value'),
    status: text('status').notNull(),
    sourceQuote: text('source_quote'),
    lineStart: integer('line_start'),
    lineEnd: integer('line_end'),
    extractorMode: text('extractor_mode').notNull(),
  },
  (table) => [uniqueIndex('extracted_fields_doc_key_idx').on(table.documentId, table.fieldKey)],
);

export const decisions = sqliteTable('decisions', {
  id: text('id').primaryKey(),
  rfqId: text('rfq_id')
    .notNull()
    .references(() => rfqRequests.id, { onDelete: 'cascade' }),
  documentId: text('document_id').references(() => quoteDocuments.id, { onDelete: 'set null' }),
  documentCode: text('document_code'),
  action: text('action').notNull(),
  actor: text('actor').notNull(),
  rationale: text('rationale').notNull(),
  snapshotJson: text('snapshot_json').notNull(),
  createdAt: text('created_at').notNull(),
});

export const supplierDrafts = sqliteTable(
  'supplier_drafts',
  {
    id: text('id').primaryKey(),
    rfqId: text('rfq_id')
      .notNull()
      .references(() => rfqRequests.id, { onDelete: 'cascade' }),
    documentId: text('document_id')
      .notNull()
      .references(() => quoteDocuments.id, { onDelete: 'cascade' }),
    documentCode: text('document_code').notNull(),
    supplierName: text('supplier_name').notNull(),
    subject: text('subject').notNull(),
    body: text('body').notNull(),
    missingReasonCodesJson: text('missing_reason_codes_json').notNull(),
    status: text('status').notNull().default('draft'),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [uniqueIndex('supplier_drafts_rfq_doc_idx').on(table.rfqId, table.documentId)],
);
