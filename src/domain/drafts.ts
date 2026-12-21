import type { ReasonCode } from '../contracts/index.js';
import type { ComparisonEvaluation, EvaluatedQuote } from './comparison.js';

export interface GeneratedDraftSeed {
  documentId: string;
  documentCode: string;
  supplierName: string;
  subject: string;
  body: string;
  missingReasonCodes: ReasonCode[];
  status: 'draft';
}

function needsSupplierInquiry(item: EvaluatedQuote): boolean {
  if (item.band === 'duplicate') return false;
  return (
    !item.power.comparable ||
    !item.power.meetsRequirement ||
    item.missingReasonCodes.length > 0 ||
    item.unverifiedFieldKeys.length > 0
  );
}

function buildQuestions(item: EvaluatedQuote, minPowerKwCop: string): string[] {
  const questions: string[] = [];

  if (item.power.reasonCode === 'POWER_UNIT_OR_RATING_NOT_COMPARABLE') {
    const declared =
      `${item.power.declaredValue ?? '?'} ${item.power.declaredUnit ?? ''} ${item.power.declaredRating ?? ''}`.trim();
    questions.push(
      `Aclaración de potencia nominal (ISO 8528-1): su cotización indica ${declared}, mientras nuestra solicitud exige al menos ${minPowerKwCop} kW COP (operación continua). Por favor confirmar la potencia nominal exacta en kW COP del equipo ofertado, el factor de potencia (cos φ) y la curva de derating aplicable.`,
    );
  } else if (item.power.reasonCode === 'MISSING_POWER_SPEC') {
    questions.push(
      `Especificación de potencia: por favor confirmar la potencia nominal del generador expresada en kW COP (ISO 8528-1) para verificar el mínimo requerido de ${minPowerKwCop} kW COP.`,
    );
  } else if (item.power.reasonCode === 'POWER_BELOW_COP_REQUIREMENT') {
    questions.push(
      `Potencia insuficiente: la unidad ofertada (${item.power.declaredValue ?? '?'} kW COP) está por debajo del mínimo de ${minPowerKwCop} kW COP. ¿Disponen de una configuración que alcance al menos ${minPowerKwCop} kW COP?`,
    );
  }

  if (item.missingReasonCodes.includes('MISSING_WARRANTY')) {
    questions.push(
      'Garantía comercial y técnica: su cotización no indica plazo ni cobertura de garantía. Por favor especificar duración (en meses y/o horas de operación), alcance y exclusiones.',
    );
  }

  if (item.missingReasonCodes.includes('MISSING_DELIVERY_DAYS')) {
    questions.push(
      'Plazo de entrega: por favor confirmar el tiempo estimado de entrega en días corridos desde la emisión de la orden de compra y el Incoterm aplicable.',
    );
  }

  if (item.missingReasonCodes.includes('MISSING_PRICE')) {
    questions.push(
      'Precio comercial: por favor confirmar el precio total, moneda y validez de la oferta.',
    );
  }

  if (item.fxApplied && item.originalCurrency === 'EUR') {
    questions.push(
      `Moneda y validez: observamos que la oferta está expresada en EUR (${item.originalPriceAmount}). Por favor confirmar validez de la cotización y si disponen de alternativa facturable en USD.`,
    );
  }

  if (item.missingReasonCodes.includes('UNVERIFIED_SOURCE_QUOTE')) {
    questions.push(
      'Documentación de respaldo: por favor adjuntar la ficha técnica oficial del equipo para validar los parámetros extraídos.',
    );
  }

  return questions;
}

/**
 * Deterministically builds draft-only supplier inquiry emails (in Spanish)
 * for every quote with missing fields or non-comparable power ratings.
 * Never sends any external communication.
 */
export function buildSupplierDrafts(evaluation: ComparisonEvaluation): GeneratedDraftSeed[] {
  const candidates = evaluation.all.filter(needsSupplierInquiry);

  return candidates.map((item) => {
    const questions = buildQuestions(item, evaluation.rfq.minPowerKwCop);
    const numbered = questions.map((q, idx) => `${idx + 1}. ${q}`).join('\n\n');

    const subject = `[Borrador — Consulta Técnica/Comercial] Solicitud Generador >= ${evaluation.rfq.minPowerKwCop} kW COP — Cotización ${item.document.code}`;

    const body = [
      `Estimado equipo de ${item.document.supplierName},`,
      '',
      `Agradecemos el envío de su cotización ${item.document.code} (${item.document.filename}) para nuestra solicitud de un generador de al menos ${evaluation.rfq.minPowerKwCop} kW COP.`,
      '',
      'Para poder completar la evaluación técnica y comercial en igualdad de condiciones, solicitamos por favor confirmar los siguientes puntos:',
      '',
      numbered,
      '',
      'Agradecemos su pronta respuesta para continuar con el proceso de evaluación.',
      '',
      'Saludos cordiales,',
      'Equipo de Procura Técnica | Orinoco Energy Solutions',
      '(BORRADOR GENERADO PARA REVISIÓN HUMANA — NO ENVIADO)',
    ].join('\n');

    const missingReasons = Array.from(
      new Set<ReasonCode>([
        ...item.missingReasonCodes,
        ...(!item.power.comparable ? [item.power.reasonCode] : []),
      ]),
    );

    return {
      documentId: item.document.id,
      documentCode: item.document.code,
      supplierName: item.document.supplierName,
      subject,
      body,
      missingReasonCodes: missingReasons,
      status: 'draft',
    };
  });
}
