import { Check, Copy, Download, MailWarning, Save } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { SupplierDraft, UpdateDraftInput } from '../../contracts/index.js';
import type { ComparisonReport } from '../../domain/report.js';

interface DraftsProps {
  drafts: SupplierDraft[];
  onSaveDraft: (id: string, input: UpdateDraftInput) => Promise<void>;
}

export function SupplierDraftsPanel({ drafts, onSaveDraft }: DraftsProps) {
  const { t } = useTranslation();
  const [edits, setEdits] = useState<Record<string, { subject: string; body: string }>>({});
  const [savedId, setSavedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const getDraftValues = (draft: SupplierDraft) =>
    edits[draft.id] ?? { subject: draft.subject, body: draft.body };

  const handleSave = async (draft: SupplierDraft) => {
    const val = getDraftValues(draft);
    await onSaveDraft(draft.id, val);
    setSavedId(draft.id);
    setTimeout(() => setSavedId(null), 2000);
  };

  const handleCopy = async (draft: SupplierDraft) => {
    const val = getDraftValues(draft);
    await navigator.clipboard.writeText(`Subject: ${val.subject}\n\n${val.body}`);
    setCopiedId(draft.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs font-medium text-amber-950">
        <MailWarning className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" />
        <div>{t('drafts.safeguardBanner')}</div>
      </div>

      {drafts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          {t('drafts.empty')}
        </div>
      ) : (
        drafts.map((draft) => {
          const val = getDraftValues(draft);
          return (
            <div
              key={draft.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-xs font-bold text-white">
                    {draft.documentCode}
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{draft.supplierName}</h3>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {draft.missingReasonCodes.map((code) => (
                        <span
                          key={code}
                          className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900"
                        >
                          {t(`reasons.${code}`)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-bold tracking-wide text-red-700">
                  {t('drafts.statusBadge')}
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {t('drafts.subjectLabel')}
                  </label>
                  <input
                    type="text"
                    value={val.subject}
                    onChange={(e) =>
                      setEdits((prev) => ({
                        ...prev,
                        [draft.id]: { ...val, subject: e.target.value },
                      }))
                    }
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    {t('drafts.bodyLabel')}
                  </label>
                  <textarea
                    rows={10}
                    value={val.body}
                    onChange={(e) =>
                      setEdits((prev) => ({
                        ...prev,
                        [draft.id]: { ...val, body: e.target.value },
                      }))
                    }
                    className="w-full rounded-md border border-slate-300 p-3 font-mono text-xs leading-relaxed"
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopy(draft)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedId === draft.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedId === draft.id ? t('drafts.copied') : t('drafts.copy')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave(draft)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  {savedId === draft.id ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  {savedId === draft.id ? t('drafts.saved') : t('drafts.save')}
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

interface ReportProps {
  report: ComparisonReport | undefined;
}

export function ReportPanel({ report }: ReportProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  if (!report) return null;

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyMarkdown = async () => {
    await navigator.clipboard.writeText(report.markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{t('report.title')}</h2>
          <p className="mt-0.5 text-xs text-slate-500">{t('report.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void copyMarkdown()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copied ? t('report.copied') : t('report.copyMd')}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFile(report.markdown, 'orinoco-evaluation-report.md', 'text/markdown')
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            {t('report.downloadMd')}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFile(
                JSON.stringify(report, null, 2),
                'orinoco-evaluation-report.json',
                'application/json',
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            {t('report.downloadJson')}
          </button>
        </div>
      </div>

      <pre className="max-h-[600px] overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
        {report.markdown}
      </pre>
    </div>
  );
}
