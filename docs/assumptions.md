# Supuestos y Recortes Deliberados

## Supuestos del prototipo

1. **Datos 100% ficticios**: los archivos en `fixtures/quotes/` (`quote-a.txt`, `quote-b.txt`, `quote-c.txt`, `quote-a2.txt`) representan cotizaciones ficticias construidas a partir de los parámetros exactos del enunciado.
2. **Garantía faltante en B y C**: el enunciado indica explícitamente _"garantía no indicada"_ en C y omite la garantía en B; el sistema detecta ambos faltantes y genera borradores de consulta para ambos proveedores.
3. **Tipo de cambio ficticio**: `1 EUR = 1,10 USD` se configura en el registro del RFQ (`rfq_requests`) y se muestra explícitamente junto a cada conversión (`EUR 170.000 → USD 187.000`). No se consultan APIs de FX en vivo.
4. **Criterio de orden dentro de la banda comparable**: entre cotizaciones comparables en `kW COP`, primero figuran las que cumplen `>= 1.200 kW COP`, luego menor precio normalizado en USD y finalmente menor plazo de entrega. La completitud (e.g., falta de garantía en C) se muestra con alertas explícitas y condiciona `isCompleteForAward`.
5. **Un solo usuario / rol simulado**: el campo `Responsable / Rol` en el registro de decisiones etiqueta quién registró cada decisión para auditoría, sin autenticación ni control de acceso multiusuario.

## Qué quedó fuera a propósito (timebox de 3 horas)

- **OCR / parseo de PDFs escaneados**: el prototipo ingesta texto plano / `.txt` / `.md` (en producción se integraría un extractor de texto PDF página por página manteniendo la misma verificación verbatim de citas).
- **Autenticación y RBAC multiusuario**: fuera de alcance para un prototipo local sin credenciales.
- **Envío real de correos electrónicos**: omitido por diseño (requisito explícito: _"borrador de consulta al proveedor (sin enviar)"_).
- **Edición manual de campos extraídos**: el prototipo prioriza trazabilidad inmutable de la extracción y registro de decisiones humanas; en una siguiente iteración se añadiría corrección humana versionada preservando el valor y la cita original.
