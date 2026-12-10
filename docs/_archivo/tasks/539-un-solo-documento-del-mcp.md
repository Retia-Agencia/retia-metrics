---
id: 539
etapa: mcp
serves: "ADR 0119: las reglas del MCP se leen en un solo ADR y un solo documento"
depends: []
status: done  # 10-dic: PR #299 mergeado
---

# 539 · Un solo ADR y un solo documento del MCP

## Por qué
Las reglas del MCP estaban en seis ADR que se enmendaban entre sí, y `docs/mcp.md` solo se enlaza desde la tabla de skills.

## Qué se hace
1. Borrar los ADR 0129, 0134, 0144, 0150 y 0152 y sus filas del índice. Cada cita suya en `lib/`, `tests/` y `docs/` pasa al punto
   que corresponde del 0119 o se quita. **Ojo:** 0119, 0129 y 0152 también son números de migración, y esas citas no se tocan.
2. `retencion.ts` y `schema.ts` citan el punto 12 del 0119 viejo: ahora es el 16.
3. `docs/mcp.md`: fuera la historia de §7 y lo que ya dice el 0119. Queda qué archivo manda, la tabla de herramientas, las recetas y
   cómo se vigila. La lista de acciones sale de `capacidades`, no de una copia a mano.
4. `contrato-metricas-y-datos.md` dice que `AGENTS.md` lo enlaza y no es así: se enlaza o se corrige la frase.
5. `docs/reportes/revision-hub-metricas-mcp-2026-11-13.md` va al archivo con su línea en `MANIFEST.md`.
6. `restricciones.md` todavía dice que el MCP está «por construir». El punto 5 del ADR 0026 (quién anula) ya lo contradice el 0117, y
   el ADR 0042 deja abierta la pregunta de los triggers: se cierra con que el rastro lo escribe el código.
7. Cada ticket del 540 al 548 actualiza `docs/mcp.md` en su propio PR.

## Done cuando
- [x] `rg "ADR (0129|0134|0144|0150|0152)" lib app tests docs --glob '!docs/_archivo/**'` no devuelve nada (solo se nombraba en este ticket).
- [x] `tests/adr-de-las-filas.test.ts` y `tests/mcp-contrato.test.ts` en verde (CI del PR #299).
- [x] Desde `AGENTS.md` se llega a `docs/mcp.md` en un clic (tabla «Lee antes de actuar»).
