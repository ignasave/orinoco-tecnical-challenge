import type { DecisionRecord } from '../contracts/index.js';
import type { ComparisonEvaluation, EvaluatedQuote } from './comparison.js';

export interface ComparisonReport {
  generatedAt: string;
  evaluation: ComparisonEvaluation;
  decisions: DecisionRecord[];
  markdown: string;
}

function formatPower(q: EvaluatedQuote): string {
  if (!q.power.declaredValue) {
    return 'No indicada';
  }
  return `${q.power.declaredValue} ${q.power.declaredUnit ?? ''} ${q.power.declaredRating ?? ''}`.trim();
}

function formatPrice(q: EvaluatedQuote): string {
  if (!q.originalPriceAmount || !q.originalCurrency) {
    return 'No indicado';
  }
  if (q.fxApplied && q.normalizedPriceUsd) {
    return `${q.originalCurrency} ${q.originalPriceAmount} → USD ${q.normalizedPriceUsd}`;
  }
  return `${q.originalCurrency} ${q.normalizedPriceUsd ?? q.originalPriceAmount}`;
}

function formatWarranty(q: EvaluatedQuote): string {
  if (q.warrantyMonths === null) {
    return 'No indicada';
  }
  return `${q.warrantyMonths} meses`;
}

function formatDelivery(q: EvaluatedQuote): string {
  if (q.deliveryDays === null) {
    return 'No indicado';
  }
  return `${q.deliveryDays} días`;
}

/**
 * Generates an auditable Markdown + JSON procurement evaluation report in Spanish.
 */
export function buildComparisonReport(
  evaluation: ComparisonEvaluation,
  decisions: DecisionRecord[],
  generatedAt: string = new Date().toISOString(),
): ComparisonReport {
  const lines: string[] = [];

  lines.push(`# Reporte de Evaluación de Cotizaciones — ${evaluation.rfq.title}`);
  lines.push('');
  lines.push(`- **Requisito mínimo:** >= ${evaluation.rfq.minPowerKwCop} kW COP (ISO 8528-1)`);
  lines.push(
    `- **Tipo de cambio ficticio:** 1 EUR = ${evaluation.rfq.fxEurToUsd} USD (${evaluation.rfq.fxNote})`,
  );
  lines.push(
    `- **Cotizaciones analizadas:** ${evaluation.summary.totalQuotes} (${evaluation.summary.comparableCount} comparables en kW COP, ${evaluation.summary.needsClarificationCount} requieren aclaración técnica, ${evaluation.summary.duplicateCount} duplicados excluidos)`,
  );
  lines.push(`- **Generado:** ${generatedAt}`);
  lines.push('');

  lines.push('## 1. Cotizaciones comparables en kW COP');
  lines.push('');
  lines.push(
    '| Código | Proveedor | Potencia | Precio (USD eq.) | Delta USD | Entrega | Garantía | Estado |',
  );
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const q of evaluation.comparable) {
    const status = q.isCompleteForAward ? 'Completa y cumple' : 'Incompleta (ver faltantes)';
    const delta =
      q.priceDeltaVsBestComparableUsd !== null ? `+${q.priceDeltaVsBestComparableUsd}` : '—';
    lines.push(
      `| ${q.document.code} | ${q.document.supplierName} | ${formatPower(q)} | ${formatPrice(q)} | ${delta} | ${formatDelivery(q)} | ${formatWarranty(q)} | ${status} |`,
    );
  }
  lines.push('');

  lines.push('## 2. No comparables sin aclaración técnica (sin asumir equivalencias de potencia)');
  lines.push('');
  if (evaluation.needsClarification.length === 0) {
    lines.push('_Ninguna cotización en esta banda._');
  } else {
    for (const q of evaluation.needsClarification) {
      lines.push(
        `- **${q.document.code} (${q.document.supplierName})**: ${formatPower(q)} | ${formatPrice(q)} | ${formatDelivery(q)} | Garantía: ${formatWarranty(q)}. Motivos: \`${q.reasonCodes.join(', ')}\``,
      );
    }
  }
  lines.push('');

  lines.push('## 3. Duplicados detectados y excluidos');
  lines.push('');
  if (evaluation.duplicates.length === 0) {
    lines.push('_No se detectaron duplicados._');
  } else {
    for (const q of evaluation.duplicates) {
      lines.push(
        `- **${q.document.code}** (${q.document.filename}) → Duplicado de **${q.duplicate?.duplicateOfCode ?? '?'}** (\`${q.duplicate?.reasonCode ?? ''}\`, SHA-256: \`${q.document.sha256.slice(0, 12)}...\`)`,
      );
    }
  }
  lines.push('');

  lines.push('## 4. Registro de decisiones');
  lines.push('');
  if (decisions.length === 0) {
    lines.push('_Aún no se han registrado decisiones humanas._');
  } else {
    for (const d of decisions) {
      const target = d.documentCode ? `[${d.documentCode}]` : '[RFQ]';
      lines.push(`- **${d.createdAt}** · ${target} · \`${d.action}\` (${d.actor}): ${d.rationale}`);
    }
  }

  return {
    generatedAt,
    evaluation,
    decisions,
    markdown: lines.join('\n'),
  };
}
