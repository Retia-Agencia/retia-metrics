<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Retia Metrics

CRM y dashboard comercial interno de Retia para sus programas (hoy Comunicarte y Tactical
Investor). Recibe los leads por webhook, deduplica, registra llamadas, ventas y abonos,
calcula el embudo y proyecta la cohorte.
Uso restringido: no hay ninguna vista publica y no existe el auto-registro.


## Lee antes de actuar

| Documento | Léelo cuando |
|---|---|
| [skills.md](docs/agents/skills.md) | Antes de usar o crear un skill. |
| [restricciones.md](docs/agents/restricciones.md) | Antes de crear un módulo, tabla, pantalla o script, y si una restricción no queda clara. |
| [contratos.md](docs/agents/contratos.md) | Antes de tocar un contrato o una consulta del Hub. |
| [feedback-loops.md](docs/agents/feedback-loops.md) | Antes de escribir código o tests y al verificar un cambio. |
| [convenciones.md](docs/agents/convenciones.md) | Antes de escribir código, comentarios, un ADR, un ticket o docs. |
| [tests.md](docs/agents/tests.md) | Antes de crear, cambiar o borrar un test. |
| [mcp.md](docs/mcp.md) | Antes de tocar `lib/mcp/`. |

## Restricciones no-negociables

Una línea por grupo; el porqué y las excepciones nombradas están en el detalle. Si dos fuentes se contradicen: qué hace hoy lo
dice el código; qué debería hacer, ADR vigente, luego ticket, luego documento de reunión.

**Datos**

- Toda tasa usa personas deduplicadas por correo, nunca filas. Guardián: índice único de la base. (detalle: docs/agents/restricciones.md#dedup-obligatorio-por-correo)
- El programa integra la identidad del lead; dos programas jamás se cruzan y solo se suman magnitudes de la misma unidad. Guardián: `tests/programa-garantizado.test.ts`. (detalle: docs/agents/restricciones.md#programa-como-frontera)
- El origen conserva el UTM literal y el responsable por FK; clasificación y emparejamiento siguen las reglas centrales. (detalle: docs/agents/restricciones.md#origen-del-lead)
- Los leads entran por webhook o alta manual y el CRM manda en todo lo demás; nada se escribe a Sheets. Un mapeo incompleto falla por encabezado con `MapeoInvalidoError` y un centinela no es un dato. (detalle: docs/agents/restricciones.md#fuentes-de-verdad, docs/agents/restricciones.md#mapeo-ruidoso, docs/agents/restricciones.md#centinelas, docs/agents/restricciones.md#sync-de-sheets-retirado)
- Las métricas cumplen las nueve reglas N1 a N9 y sus guardianes. Guardián: `tests/registro-de-metricas.test.ts`, `tests/razon-con-cobertura-guardian.test.ts`, `tests/rotulos-sinonimos-guardian.test.ts`, `tests/jerga-visible-guardian.test.ts`, `tests/tracker-coherente.test.ts`. (detalle: docs/agents/restricciones.md#norte-de-las-metricas)
- La misma pregunta tiene una sola definición compartida; preguntas distintas conservan funciones distintas. Antes de escribir una función, busca la que ya responde (`rg -n "function <verbo>" lib`) y extiéndela. Guardián: `tests/saldo-centralizado.test.ts`. (detalle: docs/agents/restricciones.md#definicion-unica, docs/agents/restricciones.md#buscar-antes-de-crear)
- El Deal es central: venta significa Abonado o Completo y toda etapa cambia solo por `moverEtapa`. Caja y ventas son métricas separadas. Anular corrige captura y no cuenta en ninguna métrica (toda lectura declara vigencia); Cierre Perdido es resultado y sí cuenta. Guardián: `tests/motor-etapas-guardian.test.ts`, `tests/vigencia-centralizada.test.ts`. (detalle: docs/agents/restricciones.md#deal-central, docs/agents/restricciones.md#caja-y-ventas-separadas, docs/agents/restricciones.md#registros-anulados, docs/agents/restricciones.md#anular-no-es-perder)
- La meta de cupos es del SKU; el programa suma sus SKUs con cupo; no se reparte entre closers ni se fuerza la suma de responsables. (detalle: docs/agents/restricciones.md#meta-de-cohorte)
- Nunca conviertas moneda en silencio; muestra siempre su unidad. Guardián: `tests/moneda-check.test.ts`. (detalle: docs/agents/restricciones.md#moneda-visible)
- Toda fecha de negocio es de Bogotá y se construye solo en sus cuatro módulos centrales. Solo sábados y domingos dejan de ser hábiles; los festivos cuentan. Guardián: `tests/fecha-cruda-guardian.test.ts`, `tests/dias-habiles.test.ts`. (detalle: docs/agents/restricciones.md#fechas-de-bogota, docs/agents/restricciones.md#dias-habiles)
- La identidad normalizada de closer tiene una sola implementación en memoria, SQL e índice; el texto original se conserva. Guardián: `tests/closer-identidad.test.ts`. (detalle: docs/agents/restricciones.md#identidad-de-closer)

**Acceso y privacidad**

- El rol se enforza en el servidor, en cada ruta. Capacidades y alcance se preguntan con las funciones centrales, nunca comparando roles a mano; el developer es el dueño y no se le restringe nada; gerente y closer son disjuntos salvo las excepciones documentadas. Guardián: `tests/guards.test.ts`, `tests/paginas.test.ts`, `tests/roles.test.ts`. (detalle: docs/agents/restricciones.md#rol-en-servidor, docs/agents/restricciones.md#capacidades-por-rol, docs/agents/restricciones.md#developer-dueno, docs/agents/restricciones.md#gerente-y-closer-disjuntos)
- Nada es público salvo los endpoints nombrados, con sus secretos, contratos y límites de datos exactos. (detalle: docs/agents/restricciones.md#nada-publico)
- Las rutas usan ids opacos; solo el buscador permite texto personal en query strings. (detalle: docs/agents/restricciones.md#ids-opacos)
- Los secretos viven solo en ubicaciones autorizadas; las excepciones nombradas conservan escritura, lectura y auditoría restringidas. Guardián: `tests/fuentes-webhook.test.ts`. (detalle: docs/agents/restricciones.md#secretos)

**Pantallas y alcance**

- UI/UX tiene prioridad de integridad: cada pantalla cumple el contrato de entendimiento y el orden pedido por gerencia. Cada dato vive en la pantalla de su objeto; antes de agregar algo, busca qué quitar. (detalle: docs/agents/restricciones.md#ui-ux, docs/agents/restricciones.md#dato-en-su-objeto)
- Todo módulo, tabla, pantalla, cron o herramienta MCP nuevo pasa la prueba de necesidad: quién lo pidió (cita), cuántos lo usarán, dónde se muestra y cómo se medirá su uso. Sin las cuatro respuestas no se construye. (detalle: docs/agents/restricciones.md#prueba-de-necesidad)
- Lo que no tiene uso medido a los 30 días de entrar a producción se retira o se justifica por escrito. (detalle: docs/agents/restricciones.md#uso-medido)

**Código**

- En `lib/` la capa decide la carpeta y el dominio el archivo; las rutas coordinan, el negocio vive en `lib/` y no hay carpetas genéricas. No existen dos módulos con nombres sinónimos: se extiende el que hay. (detalle: docs/agents/restricciones.md#organizacion-por-dominio, docs/agents/restricciones.md#sin-sinonimos)
- Reorganiza solo tras medir y encontrar una frontera estable. Un archivo de más de 600 líneas dice en su cabecera por qué es una sola responsabilidad. (detalle: docs/agents/restricciones.md#crecimiento-medido, docs/agents/restricciones.md#tamano-de-archivo)
- Lo que la app no usa se borra en el PR que lo deja sin uso; un script de una sola vez se borra después de correr y deja su fila en `docs/operations.md` §13. (detalle: docs/agents/restricciones.md#sin-codigo-muerto, docs/agents/restricciones.md#scripts-de-una-vez)
- Las instancias viven en la base y los tipos en código. Toda fila de catálogo, incluso desde scripts, usa el molde, deja rastro con actor y no se borra si ya se usó. Guardián: `tests/contrato-extension.test.ts`, `tests/catalogo.test.ts`, `tests/rastro-operativo.test.ts`. (detalle: docs/agents/restricciones.md#instancias-y-tipos, docs/agents/restricciones.md#catalogo-por-molde)
- Diseña para la escala real. Toda operación sobre el set completo va por lotes y el costo de una pantalla se mide en idas a la base y megas. Guardián: `tests/consultas-por-pagina.test.ts`. (detalle: docs/agents/restricciones.md#escala-real, docs/agents/restricciones.md#sync-en-lotes, docs/agents/restricciones.md#costo-medido)
- Todo cambio del CRM (funcionalidad, acción, regla de lógica, capacidad de un rol, pantalla, tabla o columna) revisa si el MCP queda desfasado y, si es así, actualiza en el mismo PR el MCP, `docs/mcp.md` y la guía del rol afectado (`docs/manuales/claude-*.md`). El PR dice qué se actualizó o por qué no hacía falta. Los tests solo ven lo nuevo sin clasificar: una regla que cambió de sentido la revisa quien hace el cambio. Guardián: `lib/crm/columnas.ts` (typecheck), `tests/columnas-clasificadas.test.ts` y `tests/mcp-cobertura-guardian.test.ts` (una server action nueva). (detalle: docs/mcp.md)
- Un test entra solo si nombra el bug que atrapa, nadie más lo atrapa y vive en el nivel más barato; cada comportamiento tiene un solo test dueño. (detalle: docs/agents/restricciones.md#contrato-de-tests)

## Permissions

The agent runs with a permission floor so it can work autonomously without deleting things. Destructive commands are denied in `.claude/settings.json` (Claude Code); other tools keep their own config. Widen the allow-list per project; keep the destructive deny-list.

## Agents & local skills

This repo can grow its own automation when a need repeats — not required, and there are no placeholder files or folders. When it earns its place:

- **Local skills** → `.claude/skills/<name>/` — a repeatable procedure you want deterministic (built with skill-creator).
- **Local agents** → `.claude/agents/<name>/` — a role with its way of working embedded: `AGENT.md` (what it does) + `MEMORY.md` (what it learned about this codebase) + optional `templates/`, `scripts/`, and references to skills (e.g. a UI agent references `impeccable`). Write it by hand once the need is proven; there is no generator to run, and an agent built before the need is real is worse than none. When a trigger applies, launch the subagent automatically, not only on manual command — the override still holds.

**Review principle (portable, every tool):** the review is done by a *different model/session than the one that wrote the code* — it validates the output against the spec and the architecture before the commit. This is the "cadenero". The reviewer is not tied to a fixed model; any strong reasoner in a fresh session works. Whoever builds it as an agent leaves the frontmatter without a pinned `model:` and states the rule in the body.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
