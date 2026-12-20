import { ClipboardList } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  CreateDecisionInput,
  DecisionAction,
  DecisionRecord,
  QuoteDocument,
} from '../../contracts/index.js';

interface Props {
  documents: QuoteDocument[];
  decisions: DecisionRecord[];
  isSaving: boolean;
  onSubmit: (input: CreateDecisionInput) => void;
}

const ACTIONS: DecisionAction[] = [
  'exclude_duplicate',
  'request_clarification',
  'shortlist',
  'select_provisional',
  'reject',
  'note',
];

export function DecisionsPanel({ documents, decisions, isSaving, onSubmit }: Props) {
  const { t } = useTranslation();
  const [documentId, setDocumentId] = useState<string>('');
  const [action, setAction] = useState<DecisionAction>('request_clarification');
  const [actor, setActor] = useState('Ingeniería de Procura');
  const [rationale, setRationale] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({
      documentId: documentId || null,
      action,
      actor: actor.trim(),
      rationale: rationale.trim(),
    });
    setRationale('');
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2"
      >
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{t('decisions.title')}</h2>
          <p className="mt-0.5 text-xs text-slate-500">{t('decisions.subtitle')}</p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            {t('decisions.quoteLabel')}
          </label>
          <select
            value={documentId}
            onChange={(e) => setDocumentId(e.target.value)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">{t('decisions.quoteGlobal')}</option>
            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.code} — {doc.supplierName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            {t('decisions.actionLabel')}
          </label>
          <select
            value={action}
            onChange={(e) => setAction(e.target.value as DecisionAction)}
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {t(`decisions.actions.${a}`)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            {t('decisions.actorLabel')}
          </label>
          <input
            type="text"
            required
            value={actor}
            onChange={(e) => setActor(e.target.value)}
            placeholder={t('decisions.actorPlaceholder')}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            {t('decisions.rationaleLabel')}
          </label>
          <textarea
            required
            minLength={5}
            rows={4}
            value={rationale}
            onChange={(e) => setRationale(e.target.value)}
            placeholder={t('decisions.rationalePlaceholder')}
            className="w-full rounded-md border border-slate-300 p-3 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={isSaving || rationale.trim().length < 5}
          className="w-full rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {isSaving ? t('decisions.saving') : t('decisions.submit')}
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-3">
        <div className="mb-4 flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-slate-700" />
          <h2 className="text-sm font-semibold text-slate-900">{t('decisions.logTitle')}</h2>
        </div>

        {decisions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">
            {t('decisions.empty')}
          </div>
        ) : (
          <div className="space-y-3">
            {decisions.map((d) => (
              <div key={d.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                      {d.documentCode ?? 'RFQ'}
                    </span>
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-900">
                      {t(`decisions.actions.${d.action}`)}
                    </span>
                  </div>
                  <span className="font-mono text-xs text-slate-500">
                    {new Date(d.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-800">{d.rationale}</p>
                <div className="mt-2 text-xs text-slate-500">{d.actor}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
