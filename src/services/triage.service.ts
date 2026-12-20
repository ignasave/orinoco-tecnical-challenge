import { asc, desc, eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import type {
  CreateDecisionInput,
  CreateQuoteInput,
  DecisionRecord,
  ExtractedField,
  Locale,
  QuoteDocument,
  ReasonCode,
  RfqConfig,
  SupplierDraft,
  UpdateDraftInput,
  UpdateRfqInput,
} from '../contracts/index.js';
import type { AppDb } from '../db/client.js';
import {
  decisions,
  extractedFields,
  quoteDocuments,
  rfqRequests,
  supplierDrafts,
} from '../db/schema.js';
import { DEFAULT_RFQ_ID, seedOrinocoDatabase } from '../db/seed-data.js';
import { evaluateQuotes, type ComparisonEvaluation } from '../domain/comparison.js';
import { buildSupplierDrafts } from '../domain/drafts.js';
import { computeContentHash } from '../domain/duplicates.js';
import { parseDecimal } from '../domain/money.js';
import { buildComparisonReport, type ComparisonReport } from '../domain/report.js';
import type { QuoteExtractor } from '../llm/extractor.js';
import { AppError } from './errors.js';

export interface WorkspacePayload {
  rfq: RfqConfig;
  evaluation: ComparisonEvaluation;
  decisions: DecisionRecord[];
  drafts: SupplierDraft[];
  aiLiveEnabled: boolean;
}

export class TriageService {
  constructor(
    private readonly db: AppDb,
    private readonly extractor: QuoteExtractor,
  ) {}

  private async loadRfqAndDocs(): Promise<{ rfq: RfqConfig; documents: QuoteDocument[] }> {
    const rfqRows = await this.db
      .select()
      .from(rfqRequests)
      .where(eq(rfqRequests.id, DEFAULT_RFQ_ID));

    const rfqRow = rfqRows[0];
    if (!rfqRow) {
      throw new AppError('NOT_FOUND', 'RFQ configuration not found. Run db:seed first.', 404);
    }

    const rfq: RfqConfig = {
      id: rfqRow.id,
      title: rfqRow.title,
      minPowerKwCop: rfqRow.minPowerKwCop,
      fxEurToUsd: rfqRow.fxEurToUsd,
      fxNote: rfqRow.fxNote,
    };

    const docRows = await this.db
      .select()
      .from(quoteDocuments)
      .where(eq(quoteDocuments.rfqId, rfq.id))
      .orderBy(asc(quoteDocuments.createdAt));

    const fieldRows = await this.db.select().from(extractedFields);
    const fieldsByDoc = new Map<string, ExtractedField[]>();
    for (const f of fieldRows) {
      const list = fieldsByDoc.get(f.documentId) ?? [];
      list.push({
        fieldKey: f.fieldKey as ExtractedField['fieldKey'],
        value: f.value,
        status: f.status as ExtractedField['status'],
        sourceQuote: f.sourceQuote,
        lineStart: f.lineStart,
        lineEnd: f.lineEnd,
        extractorMode: f.extractorMode as ExtractedField['extractorMode'],
      });
      fieldsByDoc.set(f.documentId, list);
    }

    const documents: QuoteDocument[] = docRows.map((d) => ({
      id: d.id,
      code: d.code,
      supplierName: d.supplierName,
      filename: d.filename,
      rawText: d.rawText,
      sha256: d.sha256,
      extractorMode: d.extractorMode as QuoteDocument['extractorMode'],
      createdAt: d.createdAt,
      fields: fieldsByDoc.get(d.id) ?? [],
    }));

    return { rfq, documents };
  }

  private async loadDecisions(rfqId: string): Promise<DecisionRecord[]> {
    const rows = await this.db
      .select()
      .from(decisions)
      .where(eq(decisions.rfqId, rfqId))
      .orderBy(desc(decisions.createdAt));

    return rows.map((r) => ({
      id: r.id,
      rfqId: r.rfqId,
      documentId: r.documentId,
      documentCode: r.documentCode,
      action: r.action as DecisionRecord['action'],
      actor: r.actor,
      rationale: r.rationale,
      snapshotJson: r.snapshotJson,
      createdAt: r.createdAt,
    }));
  }

  private async loadDrafts(rfqId: string): Promise<SupplierDraft[]> {
    const rows = await this.db
      .select()
      .from(supplierDrafts)
      .where(eq(supplierDrafts.rfqId, rfqId))
      .orderBy(asc(supplierDrafts.documentCode));

    return rows.map((r) => ({
      id: r.id,
      rfqId: r.rfqId,
      documentId: r.documentId,
      documentCode: r.documentCode,
      supplierName: r.supplierName,
      subject: r.subject,
      body: r.body,
      missingReasonCodes: JSON.parse(r.missingReasonCodesJson) as ReasonCode[],
      status: 'draft',
      updatedAt: r.updatedAt,
    }));
  }

  async getWorkspace(): Promise<WorkspacePayload> {
    const { rfq, documents } = await this.loadRfqAndDocs();
    const evaluation = evaluateQuotes(rfq, documents);
    const [decisionList, draftList] = await Promise.all([
      this.loadDecisions(rfq.id),
      this.loadDrafts(rfq.id),
    ]);

    return {
      rfq,
      evaluation,
      decisions: decisionList,
      drafts: draftList,
      aiLiveEnabled: this.extractor.isLiveEnabled(),
    };
  }

  /**
   * Ingests a new supplier quote dynamically.
   * Cost optimization: computes SHA-256 before calling the LLM; exact duplicates skip
   * LLM extraction (0 tokens) and reuse the canonical document's verified fields.
   */
  async ingestQuote(
    input: CreateQuoteInput,
    locale: Locale = 'es',
  ): Promise<{ quote: QuoteDocument }> {
    const { rfq, documents } = await this.loadRfqAndDocs();

    if (documents.some((d) => d.code.toLowerCase() === input.code.toLowerCase())) {
      throw new AppError(
        'VALIDATION_ERROR',
        `A quote with code "${input.code}" already exists.`,
        409,
        { field: 'code' },
      );
    }

    const sha256 = computeContentHash(input.rawText);
    const exactMatch = documents.find((d) => d.sha256 === sha256);

    let extracted: ExtractedField[];
    let mode: QuoteDocument['extractorMode'];

    if (exactMatch) {
      // Zero-cost duplicate short-circuit: skip LLM completely
      mode = 'duplicate_skipped';
      extracted = exactMatch.fields.map((f) => ({
        ...f,
        extractorMode: 'duplicate_skipped',
      }));
    } else {
      const result = await this.extractor.extract(input.rawText);
      extracted = result.fields;
      mode = result.mode;
    }

    const docId = `quote-${nanoid(8)}`;
    const now = new Date().toISOString();
    const filename = input.filename ?? `quote-${input.code.toLowerCase()}.txt`;

    const newDoc: QuoteDocument = {
      id: docId,
      code: input.code,
      supplierName: input.supplierName,
      filename,
      rawText: input.rawText,
      sha256,
      extractorMode: mode,
      createdAt: now,
      fields: extracted,
    };

    const nextEvaluation = evaluateQuotes(rfq, [...documents, newDoc]);
    const generatedDraft = buildSupplierDrafts(nextEvaluation, locale).find(
      (d) => d.documentId === docId,
    );

    await this.db.transaction(async (tx) => {
      await tx.insert(quoteDocuments).values({
        id: docId,
        rfqId: rfq.id,
        code: newDoc.code,
        supplierName: newDoc.supplierName,
        filename: newDoc.filename,
        rawText: newDoc.rawText,
        sha256: newDoc.sha256,
        extractorMode: newDoc.extractorMode,
        createdAt: newDoc.createdAt,
      });

      for (const field of extracted) {
        await tx.insert(extractedFields).values({
          id: nanoid(),
          documentId: docId,
          fieldKey: field.fieldKey,
          value: field.value,
          status: field.status,
          sourceQuote: field.sourceQuote,
          lineStart: field.lineStart,
          lineEnd: field.lineEnd,
          extractorMode: field.extractorMode,
        });
      }

      if (generatedDraft) {
        await tx.insert(supplierDrafts).values({
          id: `draft-${nanoid(8)}`,
          rfqId: rfq.id,
          documentId: docId,
          documentCode: generatedDraft.documentCode,
          supplierName: generatedDraft.supplierName,
          subject: generatedDraft.subject,
          body: generatedDraft.body,
          missingReasonCodesJson: JSON.stringify(generatedDraft.missingReasonCodes),
          status: 'draft',
          updatedAt: now,
        });
      }
    });

    return { quote: newDoc };
  }

  async recordDecision(input: CreateDecisionInput): Promise<DecisionRecord> {
    const { rfq, documents } = await this.loadRfqAndDocs();
    const evaluation = evaluateQuotes(rfq, documents);

    let documentCode: string | null = null;
    if (input.documentId) {
      const targetDoc = documents.find((d) => d.id === input.documentId);
      if (!targetDoc) {
        throw new AppError('NOT_FOUND', 'Target quote document not found.', 404);
      }
      documentCode = targetDoc.code;
    }

    const now = new Date().toISOString();
    const snapshotJson = JSON.stringify({
      evaluatedAt: now,
      summary: evaluation.summary,
      targetCode: documentCode,
    });

    const record: DecisionRecord = {
      id: `dec-${nanoid(8)}`,
      rfqId: rfq.id,
      documentId: input.documentId ?? null,
      documentCode,
      action: input.action,
      actor: input.actor,
      rationale: input.rationale,
      snapshotJson,
      createdAt: now,
    };

    await this.db.insert(decisions).values({
      id: record.id,
      rfqId: record.rfqId,
      documentId: record.documentId,
      documentCode: record.documentCode,
      action: record.action,
      actor: record.actor,
      rationale: record.rationale,
      snapshotJson: record.snapshotJson,
      createdAt: record.createdAt,
    });

    return record;
  }

  async updateDraft(draftId: string, input: UpdateDraftInput): Promise<SupplierDraft> {
    const existingRows = await this.db
      .select()
      .from(supplierDrafts)
      .where(eq(supplierDrafts.id, draftId));

    const existing = existingRows[0];
    if (!existing) {
      throw new AppError('NOT_FOUND', 'Supplier inquiry draft not found.', 404);
    }

    const now = new Date().toISOString();
    await this.db
      .update(supplierDrafts)
      .set({
        subject: input.subject,
        body: input.body,
        status: 'draft', // Invariant: always remains draft
        updatedAt: now,
      })
      .where(eq(supplierDrafts.id, draftId));

    return {
      id: existing.id,
      rfqId: existing.rfqId,
      documentId: existing.documentId,
      documentCode: existing.documentCode,
      supplierName: existing.supplierName,
      subject: input.subject,
      body: input.body,
      missingReasonCodes: JSON.parse(existing.missingReasonCodesJson) as ReasonCode[],
      status: 'draft',
      updatedAt: now,
    };
  }

  async getReport(locale: Locale = 'es'): Promise<ComparisonReport> {
    const { rfq, documents } = await this.loadRfqAndDocs();
    const evaluation = evaluateQuotes(rfq, documents);
    const decisionList = await this.loadDecisions(rfq.id);
    return buildComparisonReport(evaluation, decisionList, locale);
  }

  async updateRfqConfig(input: UpdateRfqInput): Promise<WorkspacePayload> {
    const minPower = parseDecimal(input.minPowerKwCop);
    const fxRate = parseDecimal(input.fxEurToUsd);
    if (!minPower.gt(0) || !fxRate.gt(0)) {
      throw new AppError(
        'VALIDATION_ERROR',
        'El mínimo de potencia y el tipo de cambio deben ser mayores a 0.',
        400,
      );
    }

    await this.db
      .update(rfqRequests)
      .set({
        minPowerKwCop: input.minPowerKwCop,
        fxEurToUsd: input.fxEurToUsd,
        fxNote: `Cambio configurable (1 EUR = ${input.fxEurToUsd} USD)`,
      })
      .where(eq(rfqRequests.id, DEFAULT_RFQ_ID));

    return this.getWorkspace();
  }

  async resetWorkspace(): Promise<WorkspacePayload> {
    await seedOrinocoDatabase(this.db);
    return this.getWorkspace();
  }
}
