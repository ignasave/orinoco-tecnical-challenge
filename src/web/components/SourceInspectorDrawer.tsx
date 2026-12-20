import { CheckCircle2, FileText, ShieldAlert, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ExtractedField, QuoteDocument } from '../../contracts/index.js';

interface Props {
  document: QuoteDocument | null;
  selectedField: ExtractedField | null;
  onClose: () => void;
}

export function SourceInspectorDrawer({ document, selectedField, onClose }: Props) {
  const { t } = useTranslation();

  if (!document) return null;

  const lines = document.rawText.replace(/\r\n/g, '\n').split('\n');
  const highlightStart = selectedField?.lineStart ?? null;
  const highlightEnd = selectedField?.lineEnd ?? null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <FileText className="h-5 w-5 text-slate-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {t('inspector.title')} — {document.code} ({document.supplierName})
              </h2>
              <p className="text-xs text-slate-500">
                {t('inspector.file')}: <span className="font-mono">{document.filename}</span> ·{' '}
                {t('inspector.mode')}: <span className="font-mono">{document.extractorMode}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label={t('inspector.close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-slate-200 bg-slate-50 px-6 py-3 text-xs text-slate-600">
          <div className="font-mono">
            {t('inspector.sha256')}: <span className="text-slate-800">{document.sha256}</span>
          </div>
          {selectedField && (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2">
              <span className="font-semibold text-slate-800">{selectedField.fieldKey}:</span>
              <span className="font-mono text-slate-900">
                {selectedField.value ?? t('table.notStated')}
              </span>
              {selectedField.status === 'verified' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t('inspector.verified')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  {selectedField.status === 'missing'
                    ? t('inspector.missing')
                    : t('inspector.unverified')}
                </span>
              )}
              {highlightStart !== null && highlightEnd !== null && (
                <span className="text-slate-500">
                  {t('inspector.lines', { start: highlightStart, end: highlightEnd })}
                </span>
              )}
              {selectedField.sourceQuote && (
                <div className="mt-1 w-full rounded bg-amber-50 px-2 py-1 font-mono text-amber-950">
                  “{selectedField.sourceQuote}”
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {t('inspector.rawDocument')}
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
            {lines.map((line, index) => {
              const lineNo = index + 1;
              const isHighlighted =
                highlightStart !== null &&
                highlightEnd !== null &&
                lineNo >= highlightStart &&
                lineNo <= highlightEnd;
              return (
                <div
                  key={lineNo}
                  className={
                    isHighlighted
                      ? 'flex rounded bg-amber-400/25 px-1 text-amber-100'
                      : 'flex px-1 text-slate-300'
                  }
                >
                  <span className="mr-4 w-7 select-none text-right text-slate-500">{lineNo}</span>
                  <span className="whitespace-pre-wrap break-words">{line || ' '}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
