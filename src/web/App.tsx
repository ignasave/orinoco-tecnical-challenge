import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList, Cpu, FileBarChart2, Mail, Plus, RotateCcw, Scale, Zap } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { ExtractedField, Locale, QuoteDocument } from '../contracts/index.js';
import { api } from './api.js';
import { AddQuoteModal } from './components/AddQuoteModal.js';
import { ComparisonMatrix } from './components/ComparisonMatrix.js';
import { DecisionsPanel } from './components/DecisionsPanel.js';
import { ReportPanel, SupplierDraftsPanel } from './components/ReportAndDraftsPanel.js';
import { SourceInspectorDrawer } from './components/SourceInspectorDrawer.js';

type ActiveTab = 'comparison' | 'decisions' | 'drafts' | 'report';

export function App() {
  const { t } = useTranslation();
  const locale: Locale = 'es';
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<ActiveTab>('comparison');
  const [addOpen, setAddOpen] = useState(false);
  const [minPowerInput, setMinPowerInput] = useState('1200');
  const [fxInput, setFxInput] = useState('1.10');
  const [inspected, setInspected] = useState<{
    document: QuoteDocument;
    field: ExtractedField | null;
  } | null>(null);

  const workspaceQuery = useQuery({
    queryKey: ['workspace'],
    queryFn: api.getWorkspace,
  });

  useEffect(() => {
    if (workspaceQuery.data?.rfq) {
      setMinPowerInput(workspaceQuery.data.rfq.minPowerKwCop);
      setFxInput(workspaceQuery.data.rfq.fxEurToUsd);
    }
  }, [workspaceQuery.data?.rfq]);

  const reportQuery = useQuery({
    queryKey: ['report', locale],
    queryFn: () => api.getReport(locale),
    enabled: activeTab === 'report',
  });

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['workspace'] });
    await queryClient.invalidateQueries({ queryKey: ['report'] });
  };

  const createQuoteMutation = useMutation({
    mutationFn: (input: Parameters<typeof api.createQuote>[0]) => api.createQuote(input, locale),
    onSuccess: async () => {
      setAddOpen(false);
      await refreshAll();
    },
  });

  const createDecisionMutation = useMutation({
    mutationFn: api.createDecision,
    onSuccess: refreshAll,
  });

  const updateDraftMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Parameters<typeof api.updateDraft>[1] }) =>
      api.updateDraft(id, input),
    onSuccess: refreshAll,
  });

  const updateRfqMutation = useMutation({
    mutationFn: api.updateRfq,
    onSuccess: refreshAll,
  });

  const resetMutation = useMutation({
    mutationFn: api.resetWorkspace,
    onSuccess: refreshAll,
  });

  if (workspaceQuery.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-600">
        {t('app.loading')}
      </div>
    );
  }

  if (workspaceQuery.isError || !workspaceQuery.data) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-red-600">
        {t('app.errorLoading')}
      </div>
    );
  }

  const { rfq, evaluation, decisions, drafts, aiLiveEnabled } = workspaceQuery.data;
  const allDocs = evaluation.all.map((e) => e.document);

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-amber-400">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900">{t('app.brand')}</h1>
              <p className="text-xs text-slate-500">{t('app.subtitle')}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                aiLiveEnabled ? 'bg-indigo-50 text-indigo-800' : 'bg-slate-100 text-slate-700'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              {aiLiveEnabled ? t('app.aiModeLive') : t('app.aiModeOffline')}
            </span>

            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              {t('app.addQuote')}
            </button>

            <button
              type="button"
              onClick={() => resetMutation.mutate()}
              disabled={resetMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {resetMutation.isPending ? t('app.resetting') : t('app.resetDemo')}
            </button>
          </div>
        </div>

        {/* Editable RFQ Spec bar */}
        <div className="border-t border-slate-100 bg-slate-50/80">
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              updateRfqMutation.mutate({
                minPowerKwCop: minPowerInput.trim().replace(',', '.'),
                fxEurToUsd: fxInput.trim().replace(',', '.'),
              });
            }}
            className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2.5 text-xs text-slate-700 sm:px-6"
          >
            <label className="inline-flex items-center gap-1.5">
              <span className="font-semibold text-slate-900">{t('app.requirementLabel')}:</span>
              <span className="font-mono font-semibold text-emerald-800">&gt;=</span>
              <input
                type="text"
                inputMode="decimal"
                value={minPowerInput}
                onChange={(e) => setMinPowerInput(e.target.value)}
                aria-label={t('app.requirementLabel')}
                className="w-24 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs font-semibold text-emerald-800 focus:border-slate-900 focus:outline-none"
              />
              <span className="font-mono font-semibold text-emerald-800">kW COP</span>
            </label>

            <label className="inline-flex items-center gap-1.5">
              <span className="font-semibold text-slate-900">{t('app.fxLabel')}:</span>
              <span className="font-mono">1 EUR =</span>
              <input
                type="text"
                inputMode="decimal"
                value={fxInput}
                onChange={(e) => setFxInput(e.target.value)}
                aria-label={t('app.fxLabel')}
                className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              />
              <span className="font-mono">USD</span>
            </label>

            <button
              type="submit"
              disabled={
                updateRfqMutation.isPending ||
                (minPowerInput.trim().replace(',', '.') === rfq.minPowerKwCop &&
                  fxInput.trim().replace(',', '.') === rfq.fxEurToUsd)
              }
              className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {updateRfqMutation.isPending ? t('app.applyingParams') : t('app.applyParams')}
            </button>

            {updateRfqMutation.isError && (
              <span className="text-xs font-medium text-red-600">
                {updateRfqMutation.error.message}
              </span>
            )}
          </form>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {/* KPI Strip */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs text-slate-500">{t('summary.total')}</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {evaluation.summary.totalQuotes}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-white p-4 shadow-xs">
            <div className="text-xs text-emerald-700">{t('summary.comparable')}</div>
            <div className="mt-1 text-2xl font-bold text-emerald-800">
              {evaluation.summary.comparableCount}
            </div>
          </div>
          <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-xs">
            <div className="text-xs text-amber-800">{t('summary.clarification')}</div>
            <div className="mt-1 text-2xl font-bold text-amber-900">
              {evaluation.summary.needsClarificationCount}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="text-xs text-slate-500">{t('summary.duplicates')}</div>
            <div className="mt-1 text-2xl font-bold text-slate-700">
              {evaluation.summary.duplicateCount}
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="mb-6 flex flex-wrap gap-1 border-b border-slate-200">
          {(
            [
              { id: 'comparison', label: t('tabs.comparison'), icon: Scale },
              {
                id: 'decisions',
                label: `${t('tabs.decisions')} (${decisions.length})`,
                icon: ClipboardList,
              },
              {
                id: 'drafts',
                label: `${t('tabs.drafts')} (${drafts.length})`,
                icon: Mail,
              },
              { id: 'report', label: t('tabs.report'), icon: FileBarChart2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                activeTab === id
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        {/* Active tab content */}
        {activeTab === 'comparison' && (
          <ComparisonMatrix
            evaluation={evaluation}
            locale={locale}
            onInspect={(document, field) => setInspected({ document, field })}
          />
        )}

        {activeTab === 'decisions' && (
          <DecisionsPanel
            documents={allDocs}
            decisions={decisions}
            isSaving={createDecisionMutation.isPending}
            onSubmit={(input) => createDecisionMutation.mutate(input)}
          />
        )}

        {activeTab === 'drafts' && (
          <SupplierDraftsPanel
            drafts={drafts}
            onSaveDraft={async (id, input) => {
              await updateDraftMutation.mutateAsync({ id, input });
            }}
          />
        )}

        {activeTab === 'report' && <ReportPanel report={reportQuery.data} />}
      </main>

      <SourceInspectorDrawer
        document={inspected?.document ?? null}
        selectedField={inspected?.field ?? null}
        onClose={() => setInspected(null)}
      />

      <AddQuoteModal
        open={addOpen}
        aiLiveEnabled={aiLiveEnabled}
        isSubmitting={createQuoteMutation.isPending}
        errorMessage={createQuoteMutation.error?.message ?? null}
        onClose={() => {
          createQuoteMutation.reset();
          setAddOpen(false);
        }}
        onSubmit={(input) => createQuoteMutation.mutate(input)}
      />
    </div>
  );
}
