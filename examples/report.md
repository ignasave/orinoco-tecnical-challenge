# Reporte de Evaluación de Cotizaciones — Generador industrial >= 1.200 kW COP

- **Requisito mínimo:** >= 1200 kW COP (ISO 8528-1)
- **Tipo de cambio ficticio:** 1 EUR = 1.10 USD (Cambio ficticio fijo (1 EUR = 1,10 USD))
- **Cotizaciones analizadas:** 4 (2 comparables en kW COP, 1 requieren aclaración técnica, 1 duplicados excluidos)
- **Generado / Generated:** 2026-12-20T02:02:45.948Z

## 1. Cotizaciones comparables en kW COP

| Código | Proveedor | Potencia | Precio (USD eq.) | Delta USD | Entrega | Garantía | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A | Alfa Generación Industrial S.A. | 1200 kW COP | USD 185000.00 | +0.00 | 21 días | 12 meses | Completa y cumple |
| C | Gamma EuroGen GmbH | 1250 kW COP | EUR 170000 → USD 187000.00 | +2000.00 | 35 días | No indicada | Incompleta (ver faltantes) |

## 2. No comparables sin aclaración técnica (sin asumir equivalencias de potencia)

- **B (Beta Power Systems Corp.)**: 1500 kVA PRP | USD 160000.00 | 14 días | Garantía: No indicada. Motivos: `POWER_UNIT_OR_RATING_NOT_COMPARABLE, MISSING_WARRANTY`

## 3. Duplicados detectados y excluidos

- **A2** (quote-a2.txt) → Duplicado de **A** (`EXACT_DUPLICATE_SHA256`, SHA-256: `8755a572f490...`)

## 4. Registro de decisiones

- **2026-12-20T02:02:45.946Z** · [A] · `shortlist` (Ingeniería de Procura): Única oferta completa y comparable en kW COP (USD 185.000, 21 días, 12 meses de garantía) mientras se esperan aclaraciones de B y C.
- **2026-12-20T02:02:45.945Z** · [B] · `request_clarification` (Ingeniería de Procura): Oferta en 1.500 kVA PRP no es comparable con 1.200 kW COP sin confirmar cos φ y derating ISO 8528-1; además falta garantía.
- **2026-12-20T02:02:45.944Z** · [A2] · `exclude_duplicate` (Ingeniería de Procura): Duplicado exacto de A verificado por hash SHA-256 idéntico.