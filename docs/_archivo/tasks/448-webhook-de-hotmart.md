---
id: 448
etapa: dinero
serves: "ADR 0133 puntos 1 y 6"
depends: []
status: descartado  # 8-dic (decisión de desarrollo): LiderArte no vende por Hotmart
---

# 448 — El webhook de Hotmart entra, se guarda y se procesa una vez

> **Absorbe del 455** (fusionado el 7-dic): la prueba de punta a punta de la compra (webhook, traducir 449, emparejar 450, motor 451, Students): una compra repetida no hace nada dos veces y un fallo no deja el sobre a medias.

## Qué
Una ruta pública nombrada para pagos (`/api/webhooks/pagos/[fuente]`) que recibe los eventos de Hotmart de un programa.
Verifica el `hottok` (`X-HOTMART-HOTTOK`) contra el secreto de la fuente, guarda el cuerpo crudo antes de procesar
(ADR 0058) y responde 200. Sin negocio todavía: solo entrada, rastro e idempotencia.

## Dónde mirar
`app/api/webhooks/formularios/[fuente]/route.ts` (el molde de la caja negra) · `lib/ingesta/proveedores.ts` (registro
de proveedores) · `lib/catalogo/fuentes-webhook.ts` · `sobres_crudos` y `entregas_webhook` en `lib/db/schema.ts` ·
AGENTS.md › "nada-publico" y "secretos" (la ruta nueva entra en la lista de endpoints nombrados) · contrato del evento:
https://developers.hotmart.com/docs/en/2.0.0/webhook/purchase-webhook/

## Cómo
1. Proveedor `hotmart` con contrato zod del evento 2.0.0 (`event`, `data.buyer`, `data.purchase`, `data.product`) y
   un fixture tomado del **primer envío real** (el botón de prueba de Hotmart, si existe, o la primera compra).
2. Fuente de pagos por programa con su secreto, que se pega a mano en la tab Integraciones (como el de Dapta).
3. Comparación del `hottok` en tiempo constante; sin secreto o distinto → 401 y nada se guarda como compra.
4. Idempotencia: un mismo `purchase.transaction` con el mismo evento se procesa una vez (índice único en la base).
5. Se aceptan los eventos de compra aprobada y completa; los demás se guardan y se ignoran hasta el 452.

## Avance

- **8-dic (auditoría del tracker):** el webhook, el contrato zod, la idempotencia y la tabla `compras_pasarela` están en main (`e888ee1b`, merge `decb7395`, migración 0150 en `ce156528`, guardianes en `040602bc`). En producción (solo lectura, 8-dic): `compras_pasarela` tiene 0 filas, `sobres_crudos` solo tiene orígenes `formulario` ([n]) y `calendly` ([n]), y la tabla `integraciones` no tiene ninguna de tipo hotmart. El primer evento real no ha llegado: espera el 454 (acceso a Hotmart).
- **8-dic (decisión de desarrollo):** el código queda en main y funciona si un día entra una compra, pero la línea no sigue: LiderArte no vende por Hotmart.

## Done cuando
- [x] Test: firma buena, firma mala, evento repetido (una sola fila), evento ignorado.
- [ ] El primer evento real de Hotmart queda en `sobres_crudos` sin error y su fixture está en `tests/fixtures/`.
- [x] La ruta está en la lista de endpoints públicos de `docs/agents/restricciones.md`.
