---
id: 421
etapa: comercial
serves: "docs/diseno-cifra-y-pauta.md §7.1 (DM-8) · Q-2 y Q-3 de docs/paid-media-excels-2026-11-10.md · D-C del audit (docs/audit-hub-2026-11-10.md §8) · desarrollo, 10-nov"
depends: []
status: done  # 7-dic: desarrollo aceptó la enmienda al ADR 0146; fase 2 en main con #170 y el recorrido con #182
---

# 421 — Una sola cita con estados, y la cita confirmada

> **2-dic ([hub-simple](../hub-simple.md) §6, aprobado por desarrollo):** sigue; el 502 hace real su estado Reagendada; Confirmadas entra como línea del panel de Citas, no como tarjeta.

**DM-8 aprobada (operaciones, 17-nov: «Si, cita confirmada así»)** con los estados Agendada, Confirmada, Realizada, No asistió, Reagendada, Cancelada. Falta la D-C del 403. **Diseño (desarrollo, 17-nov):** la confirmación es una columna aparte del resultado (`calls.confirmacion`, compartida con el 343), para que marcar Asistió nunca borre que el lead había confirmado; en pantalla se ve junto al resultado y se puede cambiar o quitar siempre.

## Alcance

1. `/grill-with-docs` sobre DM-8: estados de la cita (Agendada → Confirmada → Realizada / No asistió / Reagendada / Cancelada),
   las cinco métricas del §7.1 con su fecha, y "llamada" fuera del vocabulario de métricas.
2. ADR nuevo o enmienda (N8): `overview.md` §11, `metricas.md`, fichas.
3. Estado nuevo **Confirmada**: el closer lo marca cuando el lead dice que va (migración, cola de la sesión principal).
4. Métrica "Confirmadas" (de las citas del día) en Hoy y en Comercial.

## Done cuando

- [x] DM-8 confirmada por operaciones, 17-nov (Paid Media no la objetó; la pregunta iba a operaciones).
- [x] Ok de desarrollo a la migración (17-nov). Diseño: columna `calls.confirmacion` aparte del resultado, compartida con el 343; migración 0151 aplicada en producción el 17-nov.
- [x] Diccionario (`metricas.md`), vocabulario (`overview.md` §11), registro y MCP en el mismo commit (7-dic). Enmienda al ADR 0146 aceptada por desarrollo el 7-dic.
- [x] El closer confirma, cambia o quita la confirmación desde el detalle de la llamada, la ficha del deal y las llamadas de hoy; queda en el historial, se deshace y el MCP la marca (`marcar_confirmacion`).
- [x] Métrica «Confirmadas» en Comercial (por programa y en el detalle de `/hub`), con su ficha y su lista (fase 2, 7-dic). Hoy ya no existe (506), así que solo va en Comercial.

## Avance

- **7-dic, fase 2:** «Confirmadas» entra como línea del panel de Citas de Comercial (D-12 y D-16 del hub-simple), no como tarjeta.
  Cuenta, de las mismas citas de Citas, las marcadas `confirmada`; se lee en la misma consulta (`conteosDeLlamadas`, 0 consultas
  nuevas) y su lista es la de Citas con `confirmacion=confirmada` (cifra = total de la lista). Sin Citas no hay «de N».
  Ficha `citas_confirmadas`, `metricas.md`, `overview.md` §11 y MCP (`resumen_del_hub` → `cifras.citas_confirmadas`;
  `consultar_metrica` con filtro `confirmacion`). Test dueño: `tests/confirmadas-paridad.test.ts`.
  Desarrollo aceptó la enmienda al ADR 0146 el 7-dic; con eso el ticket queda `done`.
- **7-dic, recorrido visual:** Confirmadas dentro de la tarjeta de Citas, botón con una fila («Abrir la lista (1)»), pie de la lista de ventas (el pie «Total de la lista · N líneas» bajo «N registros» queda como decisión de desarrollo en el handoff), tablas de la lista del Hub con ancho mínimo y relleno en 375 px, y la fórmula «con los números» en su propio renglón bajo la cobertura parcial, y «Sigue suelta hace N días» en el Inbox con 48 horas o más.
