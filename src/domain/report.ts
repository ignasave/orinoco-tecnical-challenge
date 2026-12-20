import type { DecisionRecord, Locale } from '../contracts/index.js';
import type { ComparisonEvaluation, EvaluatedQuote } from './comparison.js';

export interface ComparisonReport {
  generatedAt: string;
  locale: Locale;
  evaluation: ComparisonEvaluation;
  decisions: DecisionRecord[];
  markdown: string;
}

function formatPower(q: EvaluatedQuote, locale: Locale): string {
  if (!q.power.declaredValue) {
    return locale === 'es' ? 'No indicada' : 'Not stated';
  }
  return `${q.power.declaredValue} ${q.power.declaredUnit ?? ''} ${q.power.declaredRating ?? ''}`.trim();
}

function formatPrice(q: EvaluatedQuote, locale: Locale): string {
  if (!q.originalPriceAmount || !q.originalCurrency) {
    return locale === 'es' ? 'No indicado' : 'Not stated';
  }
  if (q.fxApplied && q.normalizedPriceUsd) {
    return `${q.originalCurrency} ${q.originalPriceAmount} → USD ${q.normalizedPriceUsd}`;
  }
  return `${q.originalCurrency} ${q.normalizedPriceUsd ?? q.originalPriceAmount}`;
}

function formatWarranty(q: EvaluatedQuote, locale: Locale): string {
  if (q.warrantyMonths === null) {
    return locale === 'es' ? 'No indicada' : 'Not stated';
  }
  return locale === 'es' ? `${q.warrantyMonths} meses` : `${q.warrantyMonths} months`;
}

function formatDelivery(q: EvaluatedQuote, locale: Locale): string {
  if (q.deliveryDays === null) {
    return locale === 'es' ? 'No indicado' : 'Not stated';
  }
  return locale === 'es' ? `${q.deliveryDays} días` : `${q.deliveryDays} days`;
}

/**
 * Generates an auditable Markdown + JSON procurement evaluation report.
 */
export function buildComparisonReport(
  evaluation: ComparisonEvaluation,
  decisions: DecisionRecord[],
  locale: Locale = 'es',
  generatedAt: string = new Date().toISOString(),
): ComparisonReport {
  const isEs = locale === 'es';
  const lines: string[] = [];

  lines.push(
    isEs
      ? `# Reporte de Evaluación de Cotizaciones — ${evaluation.rfq.title}`
      : `# Quote Evaluation Report — ${evaluation.rfq.title}`,
  );
  lines.push('');
  lines.push(
    isEs
      ? `- **Requisito mínimo:** >= ${evaluation.rfq.minPowerKwCop} kW COP (ISO 8528-1)`
      : `- **Minimum requirement:** >= ${evaluation.rfq.minPowerKwCop} kW COP (ISO 8528-1)`,
  );
  lines.push(
    isEs
      ? `- **Tipo de cambio ficticio:** 1 EUR = ${evaluation.rfq.fxEurToUsd} USD (${evaluation.rfq.fxNote})`
      : `- **Fictional FX rate:** 1 EUR = ${evaluation.rfq.fxEurToUsd} USD (${evaluation.rfq.fxNote})`,
  );
  lines.push(
    isEs
      ? `- **Cotizaciones analizadas:** ${evaluation.summary.totalQuotes} (${evaluation.summary.comparableCount} comparables en kW COP, ${evaluation.summary.needsClarificationCount} requieren aclaración técnica, ${evaluation.summary.duplicateCount} duplicados excluidos)`
      : `- **Quotes analyzed:** ${evaluation.summary.totalQuotes} (${evaluation.summary.comparableCount} comparable in kW COP, ${evaluation.summary.needsClarificationCount} requiring technical clarification, ${evaluation.summary.duplicateCount} duplicates excluded)`,
  );
  lines.push(`- **Generado / Generated:** ${generatedAt}`);
  lines.push('');

  // Band 1: Comparable quotes
  lines.push(
    isEs ? '## 1. Cotizaciones comparables en kW COP' : '## 1. Comparable Quotes (kW COP)',
  );
  lines.push('');
  lines.push(
    isEs
      ? '| Código | Proveedor | Potencia | Precio (USD eq.) | Delta USD | Entrega | Garantía | Estado |'
      : '| Code | Supplier | Power | Price (USD eq.) | USD Delta | Delivery | Warranty | Status |',
  );
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const q of evaluation.comparable) {
    const status = q.isCompleteForAward
      ? isEs
        ? 'Completa y cumple'
        : 'Complete & compliant'
      : isEs
        ? 'Incompleta (ver faltantes)'
        : 'Incomplete (see gaps)';
    const delta =
      q.priceDeltaVsBestComparableUsd !== null ? `+${q.priceDeltaVsBestComparableUsd}` : '—';
    lines.push(
      `| ${q.document.code} | ${q.document.supplierName} | ${formatPower(q, locale)} | ${formatPrice(q, locale)} | ${delta} | ${formatDelivery(q, locale)} | ${formatWarranty(q, locale)} | ${status} |`,
    );
  }
  lines.push('');

  // Band 2: Needs clarification (no power equivalence assumed)
  lines.push(
    isEs
      ? '## 2. No comparables sin aclaración técnica (sin asumir equivalencias de potencia)'
      : '## 2. Not Comparable Without Technical Clarification (No Power Equivalence Assumed)',
  );
  lines.push('');
  if (evaluation.needsClarification.length === 0) {
    lines.push(isEs ? '_Ninguna cotización en esta banda._' : '_No quotes in this band._');
  } else {
    for (const q of evaluation.needsClarification) {
      lines.push(
        `- **${q.document.code} (${q.document.supplierName})**: ${formatPower(q, locale)} | ${formatPrice(q, locale)} | ${formatDelivery(q, locale)} | ${isEs ? 'Garantía' : 'Warranty'}: ${formatWarranty(q, locale)}. ${
          isEs ? 'Motivos:' : 'Reasons:'
        } \`${q.reasonCodes.join(', ')}\``,
      );
    }
  }
  lines.push('');

  // Band 3: Duplicates
  lines.push(
    isEs ? '## 3. Duplicados detectados y excluidos' : '## 3. Detected and Excluded Duplicates',
  );
  lines.push('');
  if (evaluation.duplicates.length === 0) {
    lines.push(isEs ? '_No se detectaron duplicados._' : '_No duplicates detected._');
  } else {
    for (const q of evaluation.duplicates) {
      lines.push(
        `- **${q.document.code}** (${q.document.filename}) → ${
          isEs ? 'Duplicado de' : 'Duplicate of'
        } **${q.duplicate?.duplicateOfCode ?? '?'}** (\`${q.duplicate?.reasonCode ?? ''}\`, SHA-256: \`${q.document.sha256.slice(0, 12)}...\`)`,
      );
    }
  }
  lines.push('');

  // Decisions
  lines.push(isEs ? '## 4. Registro de decisiones' : '## 4. Decision Audit Log');
  lines.push('');
  if (decisions.length === 0) {
    lines.push(
      isEs
        ? '_Aún no se han registrado decisiones humanas._'
        : '_No human decisions recorded yet._',
    );
  } else {
    for (const d of decisions) {
      const target = d.documentCode ? `[${d.documentCode}]` : '[RFQ]';
      lines.push(`- **${d.createdAt}** · ${target} · \`${d.action}\` (${d.actor}): ${d.rationale}`);
    }
  }

  return {
    generatedAt,
    locale,
    evaluation,
    decisions,
    markdown: lines.join('\n'),
  };
}
