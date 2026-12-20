import { AlertTriangle, CheckCircle2, Copy, Eye, ShieldAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ExtractedField, FieldKey, Locale, QuoteDocument } from '../../contracts/index.js';
import type { ComparisonEvaluation, EvaluatedQuote } from '../../domain/comparison.js';
import { formatCanonicalMoney, formatCanonicalNumber } from '../api.js';

interface Props {
  evaluation: ComparisonEvaluation;
  locale: Locale;
  onInspect: (document: QuoteDocument, field: ExtractedField | null) => void;
}

function findField(doc: QuoteDocument, key: FieldKey): ExtractedField | null {
  return doc.fields.find((f) => f.fieldKey === key) ?? null;
}

export function ComparisonMatrix({ evaluation, locale, onInspect }: Props) {
  const { t } = useTranslation();

  const renderRow = (
    item: EvaluatedQuote,
    bandType: 'comparable' | 'clarification' | 'duplicate',
  ) => {
    const doc = item.document;
    const powerField = findField(doc, 'power_value');
    const priceField = findField(doc, 'price_amount');
    const deliveryField = findField(doc, 'delivery_days');
    const warrantyField = findField(doc, 'warranty_months');

    return (
      <tr key={doc.id} className="border-t border-slate-200 hover:bg-slate-50/70">
        <td className="px-4 py-3 align-top">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-xs font-bold text-white">
              {doc.code}
            </span>
            <div>
              <div className="text-sm font-medium text-slate-900">{doc.supplierName}</div>
              <button
                type="button"
                onClick={() => onInspect(doc, null)}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-indigo-700"
              >
                <Eye className="h-3 w-3" />
                {doc.filename}
              </button>
            </div>
          </div>
        </td>

        <td className="px-4 py-3 align-top">
          <button
            type="button"
            onClick={() => onInspect(doc, powerField)}
            className="text-left hover:underline"
          >
            <div
              className={`text-sm font-semibold ${
                item.power.comparable && item.power.meetsRequirement
                  ? 'text-emerald-700'
                  : 'text-amber-800'
              }`}
            >
              {item.power.declaredValue
                ? `${formatCanonicalNumber(item.power.declaredValue, locale)} ${item.power.declaredUnit ?? ''} ${item.power.declaredRating ?? ''}`
                : t('table.notStated')}
            </div>
            {!item.power.comparable && (
              <div className="mt-0.5 text-xs font-medium text-amber-700">ISO 8528 ≠ kW COP</div>
            )}
          </button>
        </td>

        <td className="px-4 py-3 align-top">
          <button
            type="button"
            onClick={() => onInspect(doc, priceField)}
            className="text-left hover:underline"
          >
            <div className="text-sm font-medium text-slate-900">
              {formatCanonicalMoney(item.originalPriceAmount, item.originalCurrency, locale)}
            </div>
            {item.fxApplied && (
              <div className="text-xs text-slate-500">FX {evaluation.rfq.fxEurToUsd}</div>
            )}
          </button>
        </td>

        <td className="px-4 py-3 align-top">
          <button
            type="button"
            onClick={() => onInspect(doc, priceField)}
            className="text-left hover:underline"
          >
            <div className="text-sm font-semibold text-slate-900">
              {formatCanonicalMoney(item.normalizedPriceUsd, 'USD', locale)}
            </div>
            {bandType === 'comparable' && item.priceDeltaVsBestComparableUsd !== null && (
              <div
                className={`text-xs ${
                  item.priceDeltaVsBestComparableUsd === '0.00'
                    ? 'font-medium text-emerald-700'
                    : 'text-slate-500'
                }`}
              >
                {item.priceDeltaVsBestComparableUsd === '0.00'
                  ? t('table.bestPrice')
                  : t('table.deltaBest', {
                      amount: formatCanonicalMoney(
                        item.priceDeltaVsBestComparableUsd,
                        'USD',
                        locale,
                      ),
                    })}
              </div>
            )}
          </button>
        </td>

        <td className="px-4 py-3 align-top">
          <button
            type="button"
            onClick={() => onInspect(doc, deliveryField)}
            className="text-left hover:underline"
          >
            <div className="text-sm text-slate-900">
              {item.deliveryDays !== null
                ? t('table.days', { count: item.deliveryDays })
                : t('table.notStated')}
            </div>
            {bandType === 'comparable' &&
              item.deliveryDeltaVsFastestComparableDays !== null &&
              item.deliveryDeltaVsFastestComparableDays > 0 && (
                <div className="text-xs text-slate-500">
                  {t('table.deltaDays', { count: item.deliveryDeltaVsFastestComparableDays })}
                </div>
              )}
          </button>
        </td>

        <td className="px-4 py-3 align-top">
          <button
            type="button"
            onClick={() => onInspect(doc, warrantyField)}
            className="text-left hover:underline"
          >
            {item.warrantyMonths !== null ? (
              <span className="text-sm text-slate-900">
                {t('table.months', { count: item.warrantyMonths })}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                <AlertTriangle className="h-3 w-3" />
                {t('table.notStated')}
              </span>
            )}
          </button>
        </td>

        <td className="px-4 py-3 align-top">
          <div className="flex flex-wrap gap-1.5">
            {bandType === 'duplicate' && item.duplicate && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-800">
                <Copy className="h-3 w-3" />
                {t('table.duplicateOf', { code: item.duplicate.duplicateOfCode })}
              </span>
            )}
            {bandType === 'comparable' && item.isCompleteForAward && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                <CheckCircle2 className="h-3 w-3" />
                {t('table.completeBadge')}
              </span>
            )}
            {item.reasonCodes
              .filter((c) => c !== 'POWER_MEETS_COP_REQUIREMENT')
              .map((code) => (
                <span
                  key={code}
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                    code === 'POWER_UNIT_OR_RATING_NOT_COMPARABLE' ||
                    code === 'POWER_BELOW_COP_REQUIREMENT'
                      ? 'bg-red-100 text-red-800'
                      : code.startsWith('MISSING_') || code === 'UNVERIFIED_SOURCE_QUOTE'
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {t(`reasons.${code}`, {
                    minPower: formatCanonicalNumber(evaluation.rfq.minPowerKwCop, locale),
                    fxRate: evaluation.rfq.fxEurToUsd,
                  })}
                </span>
              ))}
          </div>
        </td>
      </tr>
    );
  };

  const tableHeader = (
    <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
      <tr>
        <th className="px-4 py-2.5">{t('table.supplier')}</th>
        <th className="px-4 py-2.5">{t('table.power')}</th>
        <th className="px-4 py-2.5">{t('table.priceOriginal')}</th>
        <th className="px-4 py-2.5">{t('table.priceUsd')}</th>
        <th className="px-4 py-2.5">{t('table.delivery')}</th>
        <th className="px-4 py-2.5">{t('table.warranty')}</th>
        <th className="px-4 py-2.5">{t('table.status')}</th>
      </tr>
    </thead>
  );

  return (
    <div className="space-y-6">
      <div className="text-xs text-slate-500">{t('table.sourceHint')}</div>

      {/* Band 1: Comparable in kW COP */}
      <section className="overflow-hidden rounded-xl border border-emerald-200 bg-white shadow-sm">
        <div className="border-b border-emerald-200 bg-emerald-50/70 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            <h2 className="text-sm font-semibold text-emerald-950">{t('bands.comparableTitle')}</h2>
          </div>
          <p className="mt-0.5 text-xs text-emerald-800">{t('bands.comparableDesc')}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            {tableHeader}
            <tbody>
              {evaluation.comparable.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-sm text-slate-500">
                    {t('bands.empty')}
                  </td>
                </tr>
              ) : (
                evaluation.comparable.map((item) => renderRow(item, 'comparable'))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Band 2: Needs technical clarification (No power equivalence assumed) */}
      <section className="overflow-hidden rounded-xl border border-amber-300 bg-white shadow-sm">
        <div className="border-b border-amber-200 bg-amber-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-800" />
            <h2 className="text-sm font-semibold text-amber-950">
              {t('bands.clarificationTitle')}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-amber-900">{t('bands.clarificationDesc')}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            {tableHeader}
            <tbody>
              {evaluation.needsClarification.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-sm text-slate-500">
                    {t('bands.empty')}
                  </td>
                </tr>
              ) : (
                evaluation.needsClarification.map((item) => renderRow(item, 'clarification'))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Band 3: Excluded duplicates */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-slate-100/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Copy className="h-4 w-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-slate-900">{t('bands.duplicatesTitle')}</h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">{t('bands.duplicatesDesc')}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            {tableHeader}
            <tbody>
              {evaluation.duplicates.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-sm text-slate-500">
                    {t('bands.empty')}
                  </td>
                </tr>
              ) : (
                evaluation.duplicates.map((item) => renderRow(item, 'duplicate'))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
