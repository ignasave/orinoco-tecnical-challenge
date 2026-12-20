import { Upload, X } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { CreateQuoteInput } from '../../contracts/index.js';

interface Props {
  open: boolean;
  aiLiveEnabled: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSubmit: (input: CreateQuoteInput) => void;
}

const SAMPLE_QUOTE_D = `COTIZACION COMERCIAL — REFERENCIA DELTA-2026-042
Proveedor: Delta Power Engineering S.A. (Ficticio)
Para: Orinoco Energy Solutions — Solicitud Generador >= 1.200 kW COP

1. Equipo ofertado:
   Grupo electrógeno industrial DE-1300C
   Potencia nominal: 1.300 kW COP (ISO 8528-1)

2. Precio comercial:
   Precio total: EUR 165.000

3. Plazo de entrega:
   Entrega en planta: 18 días corridos.

4. Garantía:
   Garantía integral: 24 meses.`;

export function AddQuoteModal({
  open,
  aiLiveEnabled,
  isSubmitting,
  errorMessage,
  onClose,
  onSubmit,
}: Props) {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [filename, setFilename] = useState<string | undefined>(undefined);
  const [rawText, setRawText] = useState('');

  if (!open) return null;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    setFilename(file.name);
    if (!code) {
      const base = file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[^A-Za-z0-9_-]/g, '')
        .slice(0, 12);
      if (base) setCode(base.toUpperCase());
    }
  };

  const loadSample = () => {
    setCode('D');
    setSupplierName('Delta Power Engineering S.A.');
    setFilename('quote-d.txt');
    setRawText(SAMPLE_QUOTE_D);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit({
      code: code.trim(),
      supplierName: supplierName.trim(),
      filename,
      rawText: rawText.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-2xl rounded-xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t('addQuote.title')}</h2>
            <p className="mt-0.5 text-xs text-slate-500">{t('addQuote.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-4">
          {!aiLiveEnabled && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {t('addQuote.noKeyWarning')}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t('addQuote.codeLabel')}
              </label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={t('addQuote.codePlaceholder')}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                {t('addQuote.supplierLabel')}
              </label>
              <input
                type="text"
                required
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder={t('addQuote.supplierPlaceholder')}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
              <Upload className="h-3.5 w-3.5" />
              {t('addQuote.fileUpload')}
              <input
                type="file"
                accept=".txt,.md,text/plain"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={loadSample}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-800"
            >
              {t('addQuote.loadSample')}
            </button>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              {t('addQuote.textLabel')}
            </label>
            <textarea
              required
              rows={9}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={t('addQuote.textPlaceholder')}
              className="w-full rounded-md border border-slate-300 p-3 font-mono text-xs focus:border-slate-900 focus:outline-none"
            />
          </div>

          {errorMessage && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {errorMessage}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {t('addQuote.cancel')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {isSubmitting ? t('addQuote.submitting') : t('addQuote.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
