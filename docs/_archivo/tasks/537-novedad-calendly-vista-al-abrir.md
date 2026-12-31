---
id: 537
etapa: mi-espacio
serves: "desarrollo, 9-dic: arreglar lo que venía de antes · ticket 201 (novedades de Calendly) · ticket 223 (número sin ver)"
depends: [201, 222, 223]
status: done  # 9-dic: PR #268 mergeado
---

# 537 · Abrir el deal marca vistas sus novedades de Calendly

## Lo medido (9-dic)
- El 201 creó las novedades de Calendly y dos gestos para marcarlas vistas: abrir la novedad y el botón «visto»
  (`abrirNovedadCalendlyAccion`, `marcarNovedadCalendlyVistaAccion`).
- El 222 (`68ed2cf3`, 9-oct) cambió la lista por las tarjetas por tipo y borró el componente que llamaba esas dos acciones.
  Desde entonces la app no tiene ningún camino que llene `notificaciones_calendly.leida_en`; el 535 borró las acciones ya
  huérfanas. Solo el MCP (`marcar_novedad_vista`) las marca.
- Consecuencia: el número «sin ver» de Mi espacio (`conteoSinVer`, `lib/mi-espacio/notificaciones.ts`) cuenta para siempre
  cada deal con una novedad de Calendly, aunque el closer ya lo haya abierto.

## Decisión
Ver una novedad es abrir su deal, igual que «Nuevo» (`marcarDealVisto`, `app/(app)/p/[programa]/deals/[id]/page.tsx`): al
abrir la ficha, con la sesión real (no «Ver como»), se marcan vistas todas las novedades de Calendly sin leer de ESE usuario
para ESE deal y programa, en una sola sentencia. No vuelve el botón «visto»: un gesto, el mismo que ya limpia «Nuevo».
El chip «Cambio en Calendly» sigue listando leídas y no leídas, como hoy; lo que baja es el número sin ver.

## Done cuando
- [x] Abrir la ficha marca vistas las novedades propias del deal y no toca las de otro usuario, otro deal u otro programa,
      ni las de una sesión en «Ver como» (test).
- [x] La razón de `marcar_novedad_vista` en `lib/mcp/cobertura.ts` dice que la app la marca al abrir el deal.
- [x] En main con CI verde y revisión de Codex (PR #268, 0583e767). Codex halló que los tests de la ficha no simulaban la
      función nueva; quedó simulada y con test de «Ver como» en `tests/alcance-deals.test.ts`.
