# Plan de ataque: dejar el MCP listo sin abrir errores nuevos

Lo lee la sesión que implementa los tickets 556 a 562. Objetivo de Mani (14-dic): cerrar el MCP de una vez, sin errores de lógica
nuevos. Corregir un ADR, una regla o un bug de lógica del CRM está permitido, siempre midiendo antes a qué más afecta. El MCP tiene
que quedar fácil de extender. Al final, como plus, entran los hallazgos de «No se hace».

## Cómo arrancar
En una sesión nueva sobre este repo: `/implement los tickets 556 a 562 según docs/auditoria-2026-12-14-mcp/03-plan-de-ataque.md`.
Antes de empezar, la sesión lee `AGENTS.md`, `docs/mcp.md` (§4 a §6) y `00-indice.md`.
- **Un PR por ticket contra main, sin rama de plan.** Cada fase se verifica en producción antes de abrir la siguiente, y un ticket que
  rompa algo se revierte solo. Una rama de plan juntaría todo en un merge grande que no se puede verificar por partes.
- Los subagentes implementan y no corren tests (`docs/agents/feedback-loops.md`); el CI del PR verifica. La sesión principal revisa el
  diff, espera el CI verde y mergea. Las migraciones y cualquier escritura en producción las hace la sesión principal, con el sí de Mani.

## Fases (cada una arranca cuando la anterior está en main)

| Fase | Tickets | Por qué en este orden |
|---|---|---|
| 0 | [561](../_archivo/tasks/561-decisiones-de-producto-del-mcp.md) | Diez decisiones de Mani, unos 20 minutos. Sin ellas, una regla nueva puede bloquear un uso legítimo |
| 1 | [556](../_archivo/tasks/556-lo-que-rompe-un-flujo-del-mcp.md), en paralelo con la fase 0 | Daña hoy. Su punto 7 (causa de los «Error interno») deja ver lo que falle después |
| 2 | [562](../_archivo/tasks/562-cimientos-del-mcp.md) | Los cimientos: lo que toda herramienta y acción hereda. Lo que viene se apoya en ellos |
| 3 | [558](../_archivo/tasks/558-escrituras-que-dejan-datos-incoherentes.md) y [560](../_archivo/tasks/560-lecturas-del-mcp.md) A | Archivos distintos (`lib/deals` y `lib/catalogo` frente a `kanban`, `inbox` y `students`): van en paralelo |
| 4 | [560](../_archivo/tasks/560-lecturas-del-mcp.md) B y luego [557](../_archivo/tasks/557-cifras-del-hub-que-se-malinterpretan.md) | Los dos tocan la salida de `pauta_roas`. B lleva una migración de vistas |
| 5 | [559](../_archivo/tasks/559-textos-del-mcp.md) | Describe lo que cambiaron los demás: si fuera antes, quedaría mintiendo |
| 6 | Re-barrido y cierre | Ver abajo |
| 7 | Plus: «No se hace» de `02-hallazgos.md` | 22 de pulido, en un solo PR de `lib/mcp`, cuando todo lo anterior esté cerrado |

Las `depends:` de cada ticket ya fijan este orden, así que `/implement` lo respeta solo.

## Protocolo de cada PR (lo que evita los errores nuevos)
1. **Mapa de impacto antes de escribir.** Por cada función de `lib/` que se toca, `rg -n "<función>" app lib components` y la lista de
   quién la llama: pantallas, herramientas, crons y webhooks. La lista va en la descripción del PR, cada llamador con el test o
   guardián que lo cubre. Si alguno no tiene, se agrega antes del cambio.
2. **Leer los incidentes del borde** antes de tocar Calendly, Meta o un webhook (`docs/operations.md`).
3. **La regla vive en la función compartida de `lib/`**, nunca solo en el MCP. Antes de escribir una función, buscar la que ya responde
   (`rg -n "function <verbo>" lib`) y extenderla. Un arreglo en el MCP que la app no recibe abre una diferencia nueva.
4. **Un test que falla sin el arreglo**, en el nivel más barato, más los guardianes del 562 que recorren el registro.
5. **Cifras: cuadre antes y después.** Mismo programa y periodo, por SQL de solo lectura, antes y después del cambio. Toda diferencia
   se explica en el PR o el cambio no entra. Aplica al 556, al 557 y a todo lo que toque una cifra del Hub.
6. **La pantalla se abre** tras cada cambio en una consulta o función que comparte con la app.
7. **Revisión.** Un revisor nuevo en cada ronda, hasta que no quede nada grave. Revisión adversarial de Codex para dinero, permisos y
   migraciones (556 punto 5, 558, lo que salga del 561, la migración del 560 B).
8. **Migraciones en dos tiempos.** El deploy vivo primero; el borrado o el cambio de tipo, después. Las aplica la sesión principal.
9. **En el mismo PR:** `docs/mcp.md`, la tabla de §3 y la guía `docs/manuales/claude-*.md` que el cambio toque (lo exige `AGENTS.md`).
10. **Después del merge,** las reproducciones del ticket se repiten en producción, junto con lo de «Confirmado que funciona» que toque
    el área.

## Cuando cambia una decisión, un ADR o una regla del CRM
- **Decisión de producto** (el 561): se anota en el ticket con fecha y quién decidió, y se copia como punto del ticket que la ejecuta.
- **ADR**, solo si se cumplen las tres condiciones de `docs/agents/convenciones.md` (difícil de revertir, sorprendería, hubo alternativas).
  Las decisiones 1 a 6 y 10 del 561 tocan permisos: enmiendan el ADR 0119 o el de su regla en el mismo commit, con el índice al día.
  Las decisiones 7 a 9 tocan el modelo de dominio y enmiendan el ADR que rige cada regla: la 7 (mismo SKU dos veces), el 0137,
  revisando el 0117 y el 0157, que ya la contemplan; la 8 (abono con fecha futura), el 0013 y el 0136, porque la venta cuenta por el
  día del primer pago; la 9 (valor 0), el 0071 punto 10 y el 0065, que definen la cortesía.
- **Bug de lógica del CRM fuera del ticket:** se reporta, se mide su impacto con el punto 1 del protocolo y entra como ticket nuevo o
  como punto del ticket del área. Nunca de paso.

## Para que el MCP siga siendo fácil de extender
- **Una herramienta o acción nueva no escribe lo común:** hereda del 562 el periodo, la paginación, `filtros_aplicados`, los errores, la
  negación, el dinero en la vista previa y la visibilidad por rol. Solo declara lo suyo: su llave de repetido, su permiso de `lib/`,
  su consulta compartida con la pantalla y sus efectos externos.
- **Los guardianes recorren el registro:** quien olvide declarar algo ve fallar el CI, no a un usuario en producción.
- **Las recetas de `docs/mcp.md` §5** se actualizan con el 562 y son la única guía para agregar algo; no se copia en otro lado.

## Cierre (fase 6)
- Re-barrido con el método de `00-indice.md`: cada rol con `vista`, cada herramienta y cada acción hasta la vista previa, sin confirmar
  nada. Debe dar cero hallazgos de severidad alta y ninguno de las clases que cubre el 562.
- La medida del 550 se repite y se cierra.
- Las filas de datos del 555 (16 a 28) tienen dueño y fecha.
- Las guías `claude-*.md` dejan de rodear lo arreglado.
- Cada ticket se cierra con N9: casillas con evidencia, `status: done`, `git mv` al archivo y fila fuera del README. Esta auditoría
  se archiva en `docs/_archivo/` cuando todo esté cerrado.
