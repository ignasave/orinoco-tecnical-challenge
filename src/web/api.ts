import type {
  ApiError,
  CreateDecisionInput,
  CreateQuoteInput,
  DecisionRecord,
  QuoteDocument,
  SupplierDraft,
  UpdateDraftInput,
  UpdateRfqInput,
} from '../contracts/index.js';
import type { ComparisonEvaluation } from '../domain/comparison.js';
import type { ComparisonReport } from '../domain/report.js';

export interface WorkspaceResponse {
  rfq: {
    id: string;
    title: string;
    minPowerKwCop: string;
    fxEurToUsd: string;
    fxNote: string;
  };
  evaluation: ComparisonEvaluation;
  decisions: DecisionRecord[];
  drafts: SupplierDraft[];
  aiLiveEnabled: boolean;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as ApiError;
      if (body.error?.message) {
        message = body.error.message;
      }
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  getWorkspace: () => request<WorkspaceResponse>('/api/workspace'),
  createQuote: (input: CreateQuoteInput) =>
    request<{ quote: QuoteDocument }>('/api/quotes', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  createDecision: (input: CreateDecisionInput) =>
    request<{ decision: DecisionRecord }>('/api/decisions', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateDraft: (id: string, input: UpdateDraftInput) =>
    request<{ draft: SupplierDraft }>(`/api/drafts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  updateRfq: (input: UpdateRfqInput) =>
    request<WorkspaceResponse>('/api/rfq', {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  getReport: () => request<ComparisonReport>('/api/report'),
  resetWorkspace: () => request<WorkspaceResponse>('/api/reset', { method: 'POST', body: '{}' }),
};

/**
 * Formats a canonical decimal string (e.g. "187000.00") for Spanish UI display.
 */
export function formatCanonicalMoney(amount: string | null, currency: string | null): string {
  if (!amount || !currency) return '—';
  const num = Number(amount);
  const formatted = new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: amount.includes('.') ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(num);
  return `${currency} ${formatted}`;
}

export function formatCanonicalNumber(value: string | null): string {
  if (!value) return '—';
  return new Intl.NumberFormat('es-ES', {
    maximumFractionDigits: 2,
  }).format(Number(value));
}
