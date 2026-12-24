## Agent skills

La documentación vive en un solo lugar, sin copias entre documentos. No se lee todo: `AGENTS.md` siempre, y después solo la fila
de lo que vas a tocar.

**Jerarquía (ADR 0115, N8).** Qué hace hoy lo dice el código. Qué debería hacer: ADR vigente, luego ticket, luego documento de
reunión. Las definiciones de métricas viven solo en `docs/metricas.md`.

| Si vas a… | Lee |
|---|---|
| Retomar el trabajo | `docs/agents/handoff.md` y `docs/tasks/README.md` (tickets abiertos) |
| Tomar, crear o cerrar un ticket | `docs/tasks/README.md` y "Tickets" en `convenciones.md` |
| Cambiar un área ya decidida | su ADR, por el índice `docs/adr/README.md`; no se re-litiga |
| Nombrar una variable, función, archivo o rótulo | `docs/overview.md` §11 (vocabulario) |
| Entender el producto, los actores o el alcance | `docs/overview.md` |
| Tocar etapas o transiciones de un deal | `docs/structure.md` §3 y `docs/manual-gestion-comercial.md` |
| Tocar la ingesta o el webhook de formularios | `docs/structure.md` §6, `docs/dapta/README.md` y los incidentes de `docs/operations.md` §9 |
| Tocar UTM, canales o el builder | `docs/structure.md` §7 y los incidentes de `docs/operations.md` §9 |
| Tocar cualquier pantalla | `docs/structure.md` §9 (Tinta), `docs/anotaciones.md` y el boceto permanente `docs/bocetos/una-forma-de-metrica.html`: se compara lado a lado en claro, oscuro y 375 px |
| Mostrar una cifra o tocar Hub › Pauta | `docs/diseno-cifra-y-pauta.md` |
| Agregar o cambiar una métrica | `docs/metricas.md` y `docs/contrato-metricas-y-datos.md`; el diccionario se actualiza en el mismo commit |
| Tocar `lib/queries/` o `lib/db/schema.ts` | `docs/contrato-metricas-y-datos.md` |
| Tocar `lib/db/`, un pool o un 504 | `contratos.md` (conexión, topes, costo por render) y `docs/_archivo/estudio-rendimiento-y-conexion.md` §14 |
| Tocar `lib/mcp/` | `docs/mcp.md`, sobre todo su contrato de mantenimiento (§5) |
| Trabajar en media o el cockpit | `docs/media/plan-de-ataque.md` y `norte.md`; toda fuente ya buscada está en `docs/media/fuentes.md` |
| Desplegar, migrar, configurar un programa o tocar un secreto | `docs/operations.md` (§2.1 configura un programa de punta a punta) |
| Anotar algo visto en la app | `docs/anotaciones.md`, con su id `A-NN` |
| Escribir un manual para usuarios | `docs/manuales/README.md` |
| Leer una hoja de Sheets o migrar desde una | `docs/_archivo/structure-hojas-y-migracion.md` §10 y `docs/_archivo/operations-sync-y-corte.md` §12 |
| Buscar por qué se hizo algo hace meses | `docs/_archivo/MANIFEST.md` |

`docs/_archivo/` es historia: no describe el sistema de hoy ni se actualiza.

**Skills del repo:** `/grill-me` y `/grill-with-docs` (alinear antes de construir; el segundo escribe ADR y vocabulario en
`docs/overview.md` §11), `/tdd`, `/diagnose`, `/improve-codebase` y `/handoff`. El handoff aquí se **reescribe** y no acumula
entradas: tope 150 líneas, y lo que sale ya vive en su ticket, su ADR o el commit.

Si un comando de `feedback-loops.md` resulta falso o falta, o aparece una convención que ningún lint vigila, corrígelo en su archivo
en el mismo commit.
