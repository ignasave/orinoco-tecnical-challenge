# Orinoco Energy Solutions — Evaluación Técnica de Cotizaciones

Prototipo funcional para la extracción con trazabilidad a fuente, detección de duplicados y faltantes, comparación técnica **sin asumir equivalencias de potencia (ISO 8528-1)**, registro auditable de decisiones, generación de reporte y borradores de consulta al proveedor (**sin envío automático**).

## Escenario cargado por defecto (`fixtures/quotes/`)

Solicitud: **Generador de al menos 1.200 kW COP** · Tipo de cambio ficticio: **1 EUR = 1,10 USD**.

| Código | Potencia declarada | Precio original | USD eq. (BigNumber) | Entrega   | Garantía      | Resultado en el sistema                                                                                |
| :----- | :----------------- | :-------------- | :------------------ | :-------- | :------------ | :----------------------------------------------------------------------------------------------------- |
| **A**  | `1.200 kW COP`     | `USD 185.000`   | `USD 185.000,00`    | `21 días` | `12 meses`    | **Comparable y completa** (menor precio comparable)                                                    |
| **C**  | `1.250 kW COP`     | `EUR 170.000`   | `USD 187.000,00`    | `35 días` | _No indicada_ | **Comparable en potencia, incompleta** (`+USD 2.000,00` y `+14 días` vs A; borrador generado)          |
| **B**  | `1.500 kVA PRP`    | `USD 160.000`   | `USD 160.000,00`    | `14 días` | _No indicada_ | **No comparable / Bloqueada** (`kVA PRP ≠ kW COP` sin `cos φ` ni derating ISO 8528; borrador generado) |
| **A2** | `1.200 kW COP`     | `USD 185.000`   | `USD 185.000,00`    | `21 días` | `12 meses`    | **Duplicado exacto de A** (`SHA-256` idéntico; excluido del ranking y preservado para auditoría)       |

---

## Instrucciones de ejecución

Requisitos: **Node.js >= 24** y **pnpm >= 10**. No requiere Docker ni base de datos externa (usa SQLite local en `data/orinoco.db`).

```bash
pnpm install
pnpm db:seed        # crea data/orinoco.db y carga A, B, C, A2 + borradores iniciales
pnpm dev            # levanta API (http://127.0.0.1:3001) y UI (http://localhost:5173)
```

- **Sin credenciales (modo replay)**: la aplicación arranca con las extracciones grabadas de A, B, C y A2 (`fixtures/recordings.json`, verificadas verbatim contra `fixtures/quotes/*.txt`), permitiendo recorrer todo el flujo a costo `$0`.
- **Extracción de nuevas cotizaciones con IA**: copiar `.env.example` a `.env` y configurar `OPENAI_API_KEY` (modelo por defecto: `gpt-5.4-mini`). Si la clave no está configurada o el proveedor falla, la API responde explícitamente `503 LLM_UNAVAILABLE` en lugar de degradar en silencio a heurísticas frágiles. Los duplicados exactos siguen detectándose por `SHA-256` sin llamar al modelo (`0 tokens`).
- **Reiniciar estado**: usar el botón **Reiniciar demo** en la UI o ejecutar `pnpm db:reset`.

---

## Demo breve (recorrido de 2 minutos)

### Videos por caso de uso

| Caso de uso                              | Video                                                                                   | Qué demuestra                                                                                                                                                             |
| :--------------------------------------- | :-------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **1. Matriz en 3 bandas y citas fuente** | [01-matriz-y-evidencia-fuente.mp4](docs/demos/01-matriz-y-evidencia-fuente.mp4)         | Separación en Comparables (`A`, `C`), No comparables (`B` — `kVA PRP ≠ kW COP`) y Duplicados (`A2`), e inspección de citas textuales resaltadas en el documento original. |
| **2. Parámetros editables del RFQ**      | [02-parametros-editables-rfq.mp4](docs/demos/02-parametros-editables-rfq.mp4)           | Edición en vivo del mínimo (`1250 kW COP`) y tipo de cambio (`1 EUR = 1,05 USD`) recalculando cumplimiento y montos USD con `BigNumber`.                                  |
| **3. Ingesta dinámica con OpenAI**       | [03-agregar-cotizacion-ia.mp4](docs/demos/03-agregar-cotizacion-ia.mp4)                 | Alta de una cotización nueva (Proveedor D: `1.300 kW COP`, `EUR 165.000`), extracción en vivo con OpenAI, verificación verbatim de citas y recálculo instantáneo.         |
| **4. Decisiones, borradores y reporte**  | [04-decisiones-borradores-reporte.mp4](docs/demos/04-decisiones-borradores-reporte.mp4) | Registro de decisión con persistencia tras recarga en SQLite, borradores de consulta (`BORRADOR · SIN ENVÍO`) para B y C, y reporte auditable Markdown/JSON.              |

> Para regenerar los 4 videos localmente: `pnpm demos:record` (requiere `ffmpeg` y `OPENAI_API_KEY` en `.env`).

### Paso a paso manual

1. Abrir `http://localhost:5173`: la **Matriz comparativa** muestra inmediatamente las 3 bandas separadas (**Comparables en kW COP**: A y C; **No comparables sin aclaración**: B; **Duplicados excluidos**: A2).
2. Hacer clic en cualquier celda (por ej., `USD 187.000,00` en C o `1.500 kVA PRP` en B): se abre el **Inspector de fuente** con el documento original y la **cita textual verificada** resaltada con su rango de líneas y hash SHA-256.
3. Probar **Agregar cotización** → clic en **Cargar ejemplo (Proveedor D)** → **Extraer y evaluar**: se extrae la nueva cotización, se valida cada cita y la matriz se recalcula instantáneamente sin tocar decisiones previas. Si se vuelve a cargar el texto de A, el duplicado exacto se detecta por SHA-256 con **0 llamadas al LLM**.
4. Ir a **Registro de decisiones**, registrar una decisión (por ej., solicitar aclaración a B o preseleccionar A) y recargar la página: la decisión persiste en SQLite con su instantánea de estado.
5. Ir a **Borradores al proveedor** (editar y copiar borradores para B y C — banner fijo _"Solo borrador · sin envío"_) y a **Reporte auditable** (copiar o descargar `.md` / `.json`). También podés generar ejemplos en disco con `pnpm demo` (escribe `examples/report.md` y `examples/drafts.md`).

---

## Arquitectura

- **Un solo paquete TypeScript**: React 19 + Vite + Tailwind CSS + `i18next` (UI en español) en `src/web`, Fastify 5 en `src/server`, Drizzle + SQLite (`@libsql/client`) en `src/db`, contratos Zod compartidos en `src/contracts`, adaptador OpenAI opcional en `src/llm`.
- **Dominio puro (`src/domain`)**: cero imports de React, Fastify, Drizzle, libSQL u OpenAI (enforced por ESLint `no-restricted-imports`).
- **Aritmética decimal precisa (`src/domain/money.ts`)**: `BigNumber.clone` aislado (`DECIMAL_PLACES: 6`, `ROUND_HALF_UP`, `RANGE: [-15, 15]`) y strings decimales canónicos en DB/API para eliminar errores de coma flotante.

Más detalle en [docs/decisions.md](docs/decisions.md) y [docs/assumptions.md](docs/assumptions.md).

---

## Decisiones sobre seguridad, errores y costos

### Seguridad

- **Sin credenciales ni datos reales**: `.env` está en `.gitignore`; `.env.example` no contiene secretos; las 4 cotizaciones son ficticias.
- **Prevención de fuga de secretos en logs**: `src/llm/redact.ts` redacta `OPENAI_API_KEY` y tokens `Bearer` antes de registrar errores. Verificado por prueba automatizada ([tests/tooling/no-secrets-in-logs.test.ts](tests/tooling/no-secrets-in-logs.test.ts)).
- **Mitigación de prompt injection y alucinaciones**: el texto de la cotización se encapsula como dato no confiable (`<quote>...</quote>`), la salida exige JSON validado con Zod y **ningún campo se marca `verified` si su `sourceQuote` no aparece verbatim en el documento original**.
- **Superficie de envío nula**: los borradores tienen `status: 'draft'` como invariante de esquema; no existe ningún cliente SMTP ni API de envío de correos.
- **Límites de entrada**: tamaño máximo de texto (`20.000` caracteres), regex estricta para decimales y rango de exponente acotado en `BigNumber` contra payloads DoS (`1e99999999`).

### Manejo de errores

- **Taxonomía cerrada**: todas las respuestas de error usan `{ error: { code, message, details? } }` con códigos estables (`VALIDATION_ERROR`, `NOT_FOUND`, `LLM_UNAVAILABLE`, `INTERNAL_ERROR`).
- **Errores explícitos (sin degradación silenciosa)**: si `OPENAI_API_KEY` falta, vence o devuelve timeout/401/429, el servidor responde `503 LLM_UNAVAILABLE` con mensaje claro en UI y log sanitizado, evitando depender de parsers regex paralelos que puedan omitir datos en silencio.
- **Atomicidad**: la ingesta de documento + campos extraídos + borrador inicial se ejecuta dentro de una única transacción SQLite.

### Costos

- **Demo inicial (modo replay)**: **$0,00** (extracciones grabadas en `fixtures/recordings.json`, verificadas verbatim en código).
- **Modo IA opcional (`gpt-5.4-mini`)**: ~1.500 tokens por cotización nueva (`< USD 0,001` por cotización).
- **Caché anti-duplicados por SHA-256**: antes de invocar al modelo se calcula el hash del texto; los duplicados exactos (como **A2**) se resuelven con **0 tokens**. Además, el LLM nunca se vuelve a invocar para recalcular comparaciones, FX ni reportes.

---

## Verificación y pruebas

Última corrida verificada localmente el **2026-12-20** (y automatizada en [.github/workflows/ci.yml](.github/workflows/ci.yml)):

| Comando                 | Qué verifica                                                                                                                                                                                                                                                              | Resultado                          |
| :---------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------- |
| `pnpm verify`           | ESLint (`--max-warnings=0`), Prettier, `tsc --noEmit` y 14 tests unitarios/seguridad/arquitectura: precisión `BigNumber`, no-equivalencia ISO 8528, duplicados 2 niveles, citas verbatim, borradores, reportes, `no-secrets-in-logs.test.ts` y `eslint-boundary.test.ts`. | **14/14 PASS**                     |
| `pnpm test:coverage`    | Cobertura v8 en `src/domain/**` con umbral mínimo de 80% líneas.                                                                                                                                                                                                          | **83.4% líneas · 96.3% funciones** |
| `pnpm test:integration` | API Fastify real contra SQLite de prueba: seed A/B/C/A2, ingesta dinámica D, cortocircuito de duplicado (0 llamadas), `503 LLM_UNAVAILABLE` sin API key, `PATCH /api/rfq`, rollback atómico de transacción y persistencia tras reiniciar conexión DB.                     | **6/6 PASS**                       |
| `pnpm build`            | Compilación de producción del frontend con Vite.                                                                                                                                                                                                                          | **PASS**                           |
| `pnpm demo`             | Ejecuta 7 checks automáticos (incluyendo reapertura de SQLite) y exporta `examples/report.md`, `examples/drafts.md` y `examples/workspace.json`.                                                                                                                          | **7/7 PASS**                       |
