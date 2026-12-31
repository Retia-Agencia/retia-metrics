# Auditoría 9-dic-2026, frente 4: documentación y comentarios

Solo lectura sobre `main` en `a5a8e5ea`. Todas las cifras salen de `wc -l`, `git log -1 --format=%cs`, `grep` y un
script de conteo de líneas de comentario (líneas no vacías que empiezan con `//`, `/*` o `*`) sobre `app/`,
`components/` y `lib/`. Las conversiones a tokens usan ~4 bytes por token (sin fuente verificada; orden de magnitud).

## Resumen ejecutivo

- Docs de texto fuera de `adr/`, `tasks/` y subcarpetas: **20.186 líneas**. Vigentes o casi: **~7.000** (con ~400
  líneas desactualizadas dentro). Históricas, cerradas o duplicadas: **~13.200** (65 %), de las que 6.075 son la
  Memory de `docs/agents/handoff.md`.
- Un agente que sigue `AGENTS.md` carga **~1.060 líneas / ~129 KB (~32k tokens)**; si sigue el orden de lectura de
  `docs/agents/skills.md` (incluido el handoff que manda leer "al arrancar"), **~18.000 líneas / ~1,9 MB (~470k tokens)**:
  no cabe en una ventana de contexto. Debería cargar **≤ 600 líneas / ≤ 50 KB**.
- Comentarios: 16.499 líneas sobre 118.251 no vacías (14,0 %; `lib/` 16,6 %). **Borrables estimadas: ~5.000 líneas
  (4.500 a 5.500)**, casi todas historia (ADR, ticket, fecha, persona, "antes…") dentro de 337 bloques de 10+ líneas.
- Hay **comentarios y docs que contradicen el código** (D-04, D-05, D-13): son lo urgente, antes que el volumen.
- ADR: 137, uno por ticket en la práctica (85 citan ticket en su encabezado; solo 42 tienen sección de alternativas).
  Tickets: 504, 93 % cerrados, todos en la misma carpeta.

## 1. Inventario de docs

Leyenda de lector: **A** = agente al arrancar (AGENTS.md o el orden de `skills.md`), **H** = humano, **T** = lo lee un
test o script (no se mueve sin tocar el test), **N** = nadie lo referencia.

### 1.1 Raíz y `docs/agents/`

| Archivo | Qué es | Líneas | Última mod. | Lector | Estado | Acción |
|---|---|---|---|---|---|---|
| `AGENTS.md` | contrato del repo, 35 restricciones | 93 | 2026-12-08 | A | vigente, redundante (D-18) | condensar a ≤ 120 con punteros a guardianes |
| `CLAUDE.md` | `@AGENTS.md` | 1 | 2026-08-17 | A | vigente | mantener |
| `README.md` | entrada humana | 68 | 2026-09-27 | H | parcialmente desactualizado (D-17) | corregir |
| `lo-que-toca-hacer.md` | plan del weekly 4-nov | 146 | 2026-11-04 | N | obsoleto (D-06) | archivar |
| `docs/agents/restricciones.md` | detalle de las 35 restricciones | 397 | 2026-12-08 | A | parcial (D-05, D-18) | condensar a ≤ 250 |
| `docs/agents/convenciones.md` | convenciones | 210 | 2026-12-08 | A | parcial, reglas muertas (D-03, D-05) | fusionar en `trabajo.md` |
| `docs/agents/feedback-loops.md` | comandos y verificación | 89 | 2026-12-08 | A | parcial, se contradice (D-03) | fusionar en `trabajo.md` |
| `docs/agents/tests.md` | contrato de tests (25-nov) | 91 | 2026-11-25 | A | vigente | fusionar en `trabajo.md` |
| `docs/agents/contratos.md` | contratos transversales | 69 | 2026-12-08 | A | vigente (filas 443, 444 pendientes) | mantener ≤ 100 |
| `docs/agents/skills.md` | orden de lectura y descripción de docs | 109 | 2026-12-08 | A | parcial (D-01, D-16) | reducir a tabla de punteros dentro de `trabajo.md` |
| `docs/agents/handoff.md` | prompt + Memory + Roadmap | 6.184 | 2026-12-09 | A (skills.md:94) | 98 % bitácora (D-02) | reemplazar por `estado.md` ≤ 150; Memory a `_archivo` |
| `docs/agents/briefs-codex-14-nov.md` | estado de briefs del 14-nov | 88 | 2026-11-14 | N | obsoleto (D-15) | archivar |
| `docs/agents/traspaso-comercial-dinero.md` | traspaso de una rama WIP del 24-oct | 64 | 2026-12-03 | N | obsoleto: la rama no existe (D-15) | archivar |

### 1.2 `docs/*.md` sueltos

| Archivo | Qué es | Líneas | Última mod. | Lector | Estado | Acción |
|---|---|---|---|---|---|---|
| `overview.md` | producto y vocabulario §11 | 725 | 2026-12-09 | A, H, T (`tests/registro-de-metricas.test.ts:58`) | parcial (D-04) | mantener, corregir §7 y §11 cohorte, tope 500 |
| `structure.md` | diagramas, motor, Tinta, Sheets, migración | 894 | 2026-12-09 | A, H | parcial: §1, §10, §11 históricos; §8 pestaña Hoy (D-04, D-20) | recortar a ≤ 600 |
| `operations.md` | entornos, scripts, incidentes, corte | 540 | 2026-12-09 | A, H | parcial: §7 y §12 históricos (D-04, D-20) | recortar a ≤ 400 |
| `metricas.md` | diccionario; §3.0 generado | 627 | 2026-12-09 | A, T (3 tests) | vigente; §3.0 al día (`--verificar`) | mantener; prosa solo lo que el registro no tiene (D-14) |
| `mcp.md` | arquitectura y contrato del MCP | 400 | 2026-12-09 | A, T (`tests/mcp-contrato.test.ts:13`) | vigente | mantener |
| `contrato-metricas-y-datos.md` | reglas para métricas y columnas, guardianes | 264 | 2026-12-08 | A | parcial, se solapa con restricciones N1-N9 y contratos.md | fusionar lo vivo en `contratos.md`, archivar el resto |
| `diseno-cifra-y-pauta.md` | diseño visual aprobado de la Cifra | 663 | 2026-12-08 | A, H | vigente (norte visual) | mantener |
| `anotaciones.md` | bandeja A-NN de UI | 510 | 2026-12-09 | A, H | vigente | mantener; mover filas cerradas a `_archivo` |
| `manual-gestion-comercial.md` | manual de etapas (negocio) | 548 | 2026-12-09 | H | vigente (se tocó con el 534) | mantener (doc de negocio) |
| `pruebas-operacion-comercial.md` | guion de recorrido manual | 116 | 2026-12-09 | H | vigente | mantener |
| `norte-del-sku.html` | norte del SKU | 431 | 2026-11-20 | H | vigente según memoria del proyecto (sin fuente en repo) | mantener |
| `plan.md` | plan por componentes, "punto de entrada" | 515 | 2026-11-03 | A, H | obsoleto: §2 "3-oct" (D-06) | archivar; §8 (mapa de refs viejas) a `_archivo` |
| `plan-reparto.md` | olas para desarrollo y gerencia comercial, checkpoints | 1.226 | 2026-11-20 | A (y comentarios de `tests/costura-e1.test.ts:27`, `tests/costura-e2.test.ts:44`) | obsoleto (D-06) | archivar |
| `analytics.md` | reunión con Pauta 29-sep | 434 | 2026-10-30 | A | histórico, se declara así (skills.md:19-20) | archivar |
| `comercial.md` | reunión con Gerencia 30-sep | 592 | 2026-12-09 | A, H | histórico (comercial.md:7-9) | archivar |
| `hub.md` | plan del Hub 14-oct | 576 | 2026-12-07 | A; 7 comentarios de código | histórico: ADR 0146 decide las pestañas | archivar y repuntar comentarios |
| `hub-simple.md` | plan Hub de gerencia comercial, tickets 500-510 | 441 | 2026-12-07 | N (1 comentario) | cerrado: 500-508 y 510 done, 509 en curso | archivar al cerrar 509 |
| `diseno-registro-de-metricas.md` | diseño del registro (F4 del 385) | 81 | 2026-11-10 | A | obsoleto (D-07) | archivar |
| `estudio-rendimiento-y-conexion.md` | estudio de rendimiento 14-nov | 670 | 2026-12-08 | A | cerrado: 435-447 done o absorbidos; lo vivo ya está en contratos.md | archivar |
| `onboarding-de-programa.md` | análisis 14-nov | 181 | 2026-11-14 | N | cerrado (ADR 0132, 430-434 done) | archivar |
| `mcp-matriz-rol-tool.md` | matriz rol × tool | 360 | 2026-12-09 | N | foto histórica, lo dice su línea 3 | archivar |
| `paid-media-2026-11-09.md`, `paid-media-excels-2026-11-10.md` | extracción de reuniones | 566 + 450 | 2026-11-10 / 11-17 | A | históricos (412 done) | archivar |
| `weekly-2026-11-03.md`, `weekly-2026-11-13.md` | resumen de weeklies | 38 + 49 | nov | A | históricos | archivar junto a `reportes/` |
| `audit-hub-2026-11-10.md`, `auditoria-coherencia-2026-11-18.md`, `auditoria-metricas-2026-10-30.md`, `auditoria-tecnica-2026-10-07.md` | auditorías fechadas | 286 + 124 + 175 + 96 | oct-nov | N (salvo restricciones.md:65) | históricas | archivar |

### 1.3 Carpetas

| Carpeta | Contenido | Tamaño | Última mod. | Lector | Estado | Acción |
|---|---|---|---|---|---|---|
| `docs/adr/` | 137 ADR + índice | 8.055 + 222 líneas, 872 KB | 2026-12-09 | A, T (`tests/adr-de-las-filas.test.ts:47-48` lee la carpeta y el README) | vigente con índice viejo (D-09, D-10) | mantener, índice al día y criterio de entrada |
| `docs/tasks/` | 504 tickets + README + `373-pdfs/` | 36.589 + 1.169 líneas, 4,1 MB | 2026-12-09 | A, H | 93 % cerrado (D-11) | archivar cerrados |
| `docs/media/` | subproyecto de media (24 archivos) | 2.938 líneas | 2026-12-08 | H | vigente (322-346 abiertos) | mantener |
| `docs/manuales/` | manuales y mapa HTML | 148 líneas + 2 HTML | 2026-12-09 | H | `mapa-crm.html` es de 2026-10-30 y se regenera de plan.md §4 (manuales/README.md:13) | regenerar o archivar al archivar plan.md |
| `docs/reportes/` | transcripciones y reportes a gerencia | 1.273 líneas + 2 HTML | 2026-12-02 | H | históricos de negocio, ciertos a su fecha | mantener (doc de negocio) |
| `docs/dapta/` | formularios JSON de Dapta | 180 líneas | 2026-11-16 | T (`tests/adaptador-dapta.test.ts:53`) | vigente | mantener |
| `docs/insumos/` | material de 30X y reuniones de sep | 3.213 líneas, 1,8 MB | 2026-10-03 | N | histórico | archivar |
| `docs/bocetos/` | `una-forma-de-metrica.html`, `503-tipo-de-cita.html` | 2 HTML | 2026-12-03 | A (skills.md:62-64) | vigente (norte visual) | mantener |
| `docs/auditoria-datos-2026-11/` | auditoría F0-F7 | 1.832 líneas | 2026-12-04 | N | histórica | archivar |

## 2. Mapa de duplicación

| Regla o concepto | Dónde se define hoy | Lugar único propuesto |
|---|---|---|
| Jerarquía "código > ADR > ticket > documento de reunión" (N8) | 20 docs, p. ej. `metricas.md:4-6`, `mcp.md:6`, `hub.md:10-11`, `comercial.md:8`, `hub-simple.md:5`, `skills.md:22`, `restricciones.md:76-77`, `weekly-2026-11-03.md:3` | una línea en `AGENTS.md`; los docs no la repiten |
| Nunca convertir moneda en silencio | `AGENTS.md:40`, `restricciones.md:116`, `overview.md:253`, `metricas.md:18`, `paid-media-excels-2026-11-10.md:171` | `restricciones.md` + guardián `tests/moneda-check.test.ts`; `metricas.md` solo cita |
| Días hábiles (festivos hábiles) | `AGENTS.md:42`, `restricciones.md:128`, `overview.md:256`, `metricas.md:17`, `structure.md:692`, `diseno-cifra-y-pauta.md:176` | `restricciones.md` + `tests/dias-habiles.test.ts` |
| Fechas de Bogotá | 20 docs | `restricciones.md` + `tests/fecha-cruda-guardian.test.ts` |
| Una pregunta, un módulo (definición única) | `AGENTS.md`, `restricciones.md:86`, N1 de ADR 0115, `contrato-metricas-y-datos.md`, y en código `lib/deals/permiso.ts:4-5`, `lib/db/es-local.ts:2-4`, `lib/ingesta/mapeo-webhook.ts:10` | `restricciones.md`; el código no la repite |
| Venta = Abonado o Completo | 12 docs (`AGENTS.md`, `restricciones.md:332`, `metricas.md:100`, `overview.md`, `plan.md`, `comercial.md`…) | `restricciones.md` (deal-central) + `metricas.md` fila Ventas |
| Anulado no cuenta | 8 docs + `lib/queries/vigente.ts:4-17` | `restricciones.md` + `tests/vigencia-centralizada.test.ts` |
| Cohorte, meta y ventana | `overview.md:506-507` (cohorte con meta), `structure.md:672`, `restricciones.md:109-114` (meta del SKU), ADR 0022, 0123, 0139, 0140, 0151 | ADR 0151 + `overview.md` §11 corregido |
| Pestañas del Hub | `lo-que-toca-hacer.md:7`, `structure.md:545-552`, `hub.md`, `hub-simple.md`, ADR 0146 | código `lib/nav.ts:29` + ADR 0146; docs sin lista |
| Estado y plan del trabajo | `plan.md` §2-§5, `plan-reparto.md` §4, `lo-que-toca-hacer.md`, `handoff.md` Roadmap (línea 6101), `tasks/README.md` "Historia" | `tasks/README.md` (abiertos) + `estado.md` |
| "Lista única" de decisiones abiertas | `plan.md:412` dice serlo; además `hub.md:533`, `hub-simple.md:420`, `estudio-rendimiento-y-conexion.md:344`, `onboarding-de-programa.md:175`, `auditoria-metricas-2026-10-30.md:161`, `mcp-matriz-rol-tool.md:343` | una sección en `estado.md` |
| Herramientas del MCP por rol | `mcp.md` §3, `mcp-matriz-rol-tool.md` §1-2, `lib/auth/roles.ts` | código + `mcp.md` (vigilado por test) |
| Tests en local | `feedback-loops.md:5-6`, `feedback-loops.md:23-28`, `convenciones.md:170-180`, `plan-reparto.md` §6, `README.md:43` | `trabajo.md`, una sola regla |
| Mapa de documentos | `README.md:10-20`, `AGENTS.md` tabla "Lee antes de actuar", `skills.md` (109 líneas), `plan.md` §8, `operations.md:3-7`, `overview.md:3-6`, `structure.md:3-4` | `README.md` (humano) y `AGENTS.md` (agente) |
| Explicación de cada métrica | `lib/metricas/registro.ts` (1.737 líneas), `metricas.md` prosa, textos a mano en componentes (`components/pauta/tabla-semanal.tsx:212-214`) | `registro.ts`; `metricas.md` §3.0 generado |
| Conexión a la base (pooler, pool 5) | `convenciones.md:110-120`, `contratos.md:20-22`, `structure.md`, `operations.md`, `estudio-rendimiento-y-conexion.md`, `skills.md:48-50` | `contratos.md` |
| Vocabulario | `overview.md` §11 (línea 384), `lib/vocabulario-metricas.ts`, `lo-que-toca-hacer.md:90` | `overview.md` §11 (lo lee el test) |

## 3. Hallazgos

### D-01 · La lectura de arranque no cabe en un agente
- **Qué:** `docs/agents/skills.md:3-95` ordena leer 21 documentos antes de trabajar, incluido el handoff.
- **Dónde:** `docs/agents/skills.md:4` ("Léelos en este orden"), `:94` ("se lee al arrancar").
- **Evidencia:** AGENTS.md + CLAUDE.md = 94 líneas / 9,4 KB. Los 6 docs de "Lee antes de actuar" = 965 / 119 KB. Los 20
  docs del orden de `skills.md` = 10.728 líneas / 1,16 MB; `handoff.md` = 6.184 / 595 KB. Total ~18.000 líneas, ~1,9 MB.
- **Por qué importa:** un agente nuevo o quien herede no puede cumplir la instrucción; lee una parte al azar o se
  salta todo. Las reglas importantes quedan diluidas entre actas de reunión.
- **Severidad:** Alta. **Acción:** sección 6 (AGENTS ≤ 120, carga de arranque ≤ 600 líneas). **Esfuerzo:** M.

### D-02 · El handoff es una bitácora de 6.000 líneas
- **Qué:** `handoff.md` tiene prompt (líneas 6-24), Memory (25-6100, 55 entradas desde el 13-nov) y Roadmap (6101-6184).
- **Dónde:** `docs/agents/handoff.md`; `skills.md:94` y `README.md:20` lo presentan como lectura de arranque.
- **Evidencia:** el propio prompt (`handoff.md:13`) ya pide leer solo 5 entradas, no todo; la versión larga vieja vive
  en git (`handoff.md:8`). Pesa 595 KB, el 31 % de todo lo que pide `skills.md`.
- **Por qué importa:** el estado real (qué sigue, qué espera a desarrollo) está enterrado; la historia ya está en git y en los
  tickets. Para heredar, el sucesor necesita 1 página de estado, no 55 sesiones.
- **Severidad:** Alta. **Acción:** `docs/agents/estado.md` ≤ 150 líneas (prompt, frentes abiertos, decisiones
  pendientes); Memory a `docs/_archivo/handoff-memory-2026.md`. Ajustar el skill `/handoff` para que reescriba
  `estado.md` en vez de agregar entradas. **Esfuerzo:** S.

### D-03 · Reglas de verificación que se contradicen
- **Qué:** tres versiones distintas de "cómo se prueba".
- **Evidencia:**
  - `feedback-loops.md:5-6` recomienda `npm test` ("1.810 pasando al 1-oct"); `feedback-loops.md:23-28` dice que
    ningún test corre en local desde el 20-nov; `convenciones.md:174-180` vuelve a dar instrucciones para correr la
    suite y archivos sueltos en local.
  - `feedback-loops.md:35-38` y `plan-reparto.md:1061` exigen checkpoints "dos al día"; el último tag es
    `cp-20261114-2` (`git tag -l 'cp-*'`): la práctica cambió al CI por PR.
  - `README.md:35` dice que `npm ci` falla y manda `--no-package-lock`; `feedback-loops.md:18-20` dice que `npm ci`
    pasa y prohíbe `--no-package-lock`.
- **Por qué importa:** un agente obedece la primera regla que lee. Es el tipo de contradicción que hace que alguien
  corra la suite en una máquina compartida o rompa el lock.
- **Severidad:** Alta. **Acción:** una sola regla en `trabajo.md`; borrar las otras dos; corregir README. **Esfuerzo:** S.

### D-04 · Docs de producto que afirman lo que el código ya no hace
- **Evidencia:**
  - `overview.md:506-507`: la cohorte tiene "su ventana de venta, su meta de cupos y su meta de leads por día". Lo
    contradicen `lib/cohortes/del-sku.ts:7-10` ("La fila del ciclo ya no guarda esas tres columnas") y
    `restricciones.md:109-111`. Igual `overview.md:274` y `structure.md:672`.
  - `structure.md:549` lista la pestaña "Hoy" del Hub y `lo-que-toca-hacer.md:7` cinco pestañas (Hoy, Comercial,
    Dinero, Pauta, Origen); `lib/nav.ts:29` tiene `["comercial", "dinero", "pauta", "objetivos"]`.
  - `operations.md:444`: "La C3 existe y está activa… Ajustes → Programas y cohortes"; `operations.md:446`: comisión
    "CA USD 80, TI USD 100". `app/(app)/ajustes/` no tiene programas (solo salud, catalogos, usuarios, migracion,
    canales) y la comisión es un porcentaje del SKU (`lib/db/schema.ts:444-445`).
  - `plan.md:51` "65 migraciones (0000 a 0064)"; `drizzle/` tiene 182 SQL (la última, `0181_proxima-cohorte-se-retira.sql`).
- **Por qué importa:** `overview.md` es el glosario que se manda leer "antes de nombrar variables" (`skills.md:67-70`);
  un sucesor modelaría la cohorte al revés.
- **Severidad:** Alta. **Acción:** corregir `overview.md` §7 y §11, `structure.md` §8; archivar `operations.md` §12
  (D-20). Ojo: `tests/registro-de-metricas.test.ts:58` lee `overview.md`. **Esfuerzo:** S.

### D-05 · Reglas de agente que citan código retirado
- **Evidencia:** `restricciones.md:327` "`sync_runs` queda como historial de solo lectura": la tabla se borró en
  `drizzle/0139_retiro_de_sync_runs.sql` y no está en `lib/db/schema.ts`. `convenciones.md:98` usa
  `syncRuns.fuentesLeidas` como ejemplo y `convenciones.md:115-118` presenta "el sync" como molde vivo de exclusión mutua.
- **Por qué importa:** son reglas de lectura obligatoria con ejemplos que no compilan hoy.
- **Severidad:** Media. **Acción:** reescribir el ejemplo con una tabla viva; la restricción `sync-de-sheets-retirado`
  baja a una línea ("los leads entran solo por webhook; `lib/sheets/` solo para traslado"). **Esfuerzo:** S.

### D-06 · Cinco documentos de plan y siete "listas únicas" de decisiones abiertas
- **Qué:** `plan.md` (515), `plan-reparto.md` (1.226), `lo-que-toca-hacer.md` (146), Roadmap de `handoff.md`,
  "Historia" de `tasks/README.md` (líneas 963-1169).
- **Evidencia:** `plan.md:2` se llama "Punto de entrada único" pero su estado es del 3-oct (`plan.md:49`); `plan.md:412`
  "lista única" de decisiones convive con otras seis (tabla de la sección 2). `lo-que-toca-hacer.md` no lo referencia
  nada (`grep` en AGENTS, docs/agents, código y tests: 0).
- **Por qué importa:** quien llegue no sabe cuál manda; los agentes citan el plan viejo como vigente.
- **Severidad:** Alta. **Acción:** archivar los tres planes; el tracker queda como único estado, `estado.md` como único
  "qué sigue" y única lista de decisiones abiertas. `README.md:13` deja de llamar a `plan.md` punto de entrada.
  **Esfuerzo:** S.

### D-07 · Actas, auditorías y diseños cerrados viven al lado de lo vigente
- **Qué:** 15 archivos, ~7.000 líneas, en la raíz de `docs/` (tabla 1.2, filas "archivar").
- **Evidencia:** `diseno-registro-de-metricas.md:41-45` marca "por construir" lo que ya existe (`lib/metricas/pendientes.ts:10-12`:
  `PENDIENTES_DE_REGISTRO = []`, `TOPE_DE_PENDIENTES = 0`). `mcp-matriz-rol-tool.md:3` se declara foto histórica.
  `hub-simple.md` §7 cubre los tickets 500-510, todos `done` salvo el 509. 20 archivos repiten el encabezado N8 para
  explicar por qué no mandan.
- **Por qué importa:** si un documento necesita un párrafo para decir que no manda, no debería estar en la lectura.
- **Severidad:** Media. **Acción:** `docs/_archivo/` con un `MANIFEST.md` de una línea por archivo (qué fue, qué ADR o
  ticket lo absorbió). Repuntar los comentarios de código que citan `hub.md` (7 archivos) y `hub-simple.md` (1).
  **Esfuerzo:** S.

### D-08 · Las reglas centrales se repiten entre docs
- **Evidencia:** tabla de la sección 2: N8 en 20 docs, Bogotá en 20, moneda en 7, días hábiles en 6.
- **Por qué importa:** cada copia es un punto que deriva (D-04 y D-05 son copias que derivaron).
- **Severidad:** Media. **Acción:** una definición en `restricciones.md` (o el ADR), punteros en lo demás.
  **Esfuerzo:** M (sale casi gratis al archivar D-07).

### D-09 · El índice de ADR miente en lo básico
- **Evidencia:** `docs/adr/README.md:6` "siguiente número libre (hoy 0115)"; el último es 0153. Cinco ADR no están en
  el índice: 0092, 0093, 0137, 0141, 0142. `README.md:146` lista el 0104 en "Vigentes" aunque está reemplazado por el
  0153 (`0104-…md:3`). El 0022 sigue "aceptado" (`0022-…md:3`) aunque lo enmiendan 0123, 0139 y 0151. 99 de 137 ADR
  hablan de enmiendas.
- **Por qué importa:** el índice es la única puerta a 137 decisiones; con huecos, el sucesor relitiga lo decidido.
- **Severidad:** Media. **Acción:** índice de una línea por ADR con estado; borrar la cifra "hoy 0115";
  `tests/adr-de-las-filas.test.ts` ya lee la carpeta y el README: ampliarlo para exigir que todo `NNNN-*.md` tenga
  fila y estado. Un ADR reemplazado sale de "Vigentes". **Esfuerzo:** S.

### D-10 · Un ADR por ticket
- **Evidencia:** 137 ADR en 10 semanas (48 creados en septiembre, 52 en octubre, 27 en noviembre, 10 en diciembre,
  por `git log --diff-filter=A`). 85 citan un ticket en sus primeras 8 líneas; solo 42 tienen una sección de
  alternativas o descartado, aunque `docs/adr/README.md:3-5` exige "alternativas reales". Promedio 59 líneas,
  mediana 53, máximo 184. Ejemplos de bitácora de implementación: 0152 (las listas del MCP paginan; lo reemplazó el 0119), 0142 (Re-agenda
  vuelve a ser tag), 0141 (umbrales heredados). Estados: 107 aceptados, 10 retirados, 5 propuestos, 5 enmendados,
  1 reemplazado, 9 sin estado legible en el encabezado.
- **Por qué importa:** con tantos ADR las decisiones duras (dedup por correo, programa como frontera, SKU) pesan lo
  mismo que un detalle de paginación.
- **Severidad:** Media. **Acción:** criterio de la sección 7; no reescribir los existentes, solo marcar en el índice
  cuáles son "detalle" y frenar los nuevos. **Esfuerzo:** S.

### D-11 · 504 tickets, 93 % cerrados, en la misma carpeta
- **Evidencia:** estados por frontmatter: 402 done, 41 reemplazado, 25 descartado (468 cerrados); abiertos: 22 todo,
  5 en curso, 2 bloqueado, 2 idea, 1 por grill, 4 sin `status` (`142-brief-codex-tanda-1/2/3.md`, `151-brief-codex.md`).
  36.589 líneas, promedio 73, mediana 59; el 419 (reemplazado) tiene 1.040. El abierto más viejo es el 082 (21-sep);
  18 abiertos son del frente de media del 28-oct (322-346). `tasks/README.md` tiene 1.169 líneas, la mitad historia
  por épocas (963-1169). `373-pdfs/` (616 KB de PDF) vive entre tickets. 24 tickets no tienen fila en el README.
  El doble estado (casilla del README y `status:`) cuadra hoy salvo el 463 (casilla marcada, sin `status`).
- **Por qué importa:** abrir la carpeta para buscar trabajo pendiente obliga a filtrar 468 cerrados.
- **Severidad:** Media. **Acción:** política de la sección 7 (cerrados a `docs/_archivo/tasks/`); README con solo
  abiertos (≤ 100 líneas); el estado vive solo en el frontmatter y el README se genera o se verifica. **Esfuerzo:** S.

### D-12 · El código narra su historia
- **Evidencia:** 1.338 líneas de comentario citan "ADR 0xxx" (331 archivos), 926 citan ticket o ids F-/D-/A- (383),
  257 fechas, 109 nombres de personas; unión: 2.265 líneas en 487 de 908 archivos. 337 bloques de 10+ líneas suman
  5.221 líneas (32 % de todo el comentario). 47 citas apuntan a 10 ADR retirados que solo existen en git (0009, 0010,
  0011, 0019, 0021, 0027, 0031, 0032, 0041, 0054). Por carpeta: `lib/closers` 62 %, `lib/auth` 44 %, `lib/crm` 44 %,
  `lib/sheets` 36 %, `lib/navegacion` 36 %, `lib/db` 35 %, `lib/ingesta` 33 %; en el otro extremo `lib/mcp` 4,7 % y
  `components/` 7 %.
- **Por qué importa:** "agregado el 20-sep (ticket 030)" no ayuda a cambiar el código y caduca; el sucesor tiene que
  resolver números contra el índice de ADR. `lib/mcp`, escrito con reglas más estrictas, prueba que el repo funciona
  con 5 %.
- **Severidad:** Alta (heredabilidad). **Acción:** barrido por carpeta (backlog B7) con las reglas de la sección 7.
  **Esfuerzo:** L, en tandas de una carpeta.

### D-13 · Comentarios que contradicen el código (urgente)
- **Evidencia:**
  - `lib/db/schema.ts:923-925`: "El ticket lo da la cohorte… cambiar después el precio de la cohorte"; el precio es
    del SKU (`lib/db/schema.ts:439`, `precioListaUsd` en `skus`).
  - `lib/queries/vigente.ts:16`: el guardián falla si una consulta lee "`calls`, `sales` o `abonos`"; `sales` no existe
    y el guardián vigila cinco tablas (`tests/vigencia-centralizada.test.ts:48`). El mismo test dice "Las tres tablas
    que se anulan" (`tests/vigencia-centralizada.test.ts:42`) encima de una lista de cinco.
  - `lib/crm/rastro.ts:13-14` lista cinco tablas operativas y `:41-42` dice que el guardián vigila "esas cuatro".
  - `lib/ingesta/envio.ts:7-8`: "una fila de Google Sheets hoy y un payload de webhook (Dapta) mañana"; el sync se
    retiró el 28-sep (`restricciones.md:326`).
  - `lib/sheets/tokens-hoja.ts:8-9`: "el ticket 111 (traslado) está tocando el resto de `lib/sheets/` en paralelo".
- **Por qué importa:** un comentario falso es peor que ninguno; el lector confía en él antes que en el código.
- **Severidad:** Alta. **Acción:** corregir o borrar esas líneas ya (backlog B1). **Esfuerzo:** S.

### D-14 · La explicación de cada métrica vive en tres sitios
- **Evidencia:** `lib/metricas/registro.ts` (1.737 líneas, 86 fichas, fórmula "en palabras de negocio",
  `registro.ts:110`) alimenta la UI y genera `metricas.md` §3.0 (líneas 242-330); `npx tsx
  scripts/generar-diccionario-metricas.ts --verificar` responde "al día" y lo exige `tests/registro-de-metricas.test.ts:164`.
  Pero `metricas.md` mantiene a mano §0-§2 y §3 después de la línea 330 (≈ 400 líneas de prosa con definiciones), y
  hay textos a mano en componentes: `components/pauta/tabla-semanal.tsx:212-214` ("Cómo se calcula" con las fórmulas
  del Excel), y explicaciones en comentarios de `lib/` (`lib/deals/resultados-de-llamada.ts:164`,
  `lib/pauta/cifras-de-origen.ts:104`).
- **Por qué importa:** la parte generada no deriva; la prosa a mano sí. Es la regla "una pregunta, un módulo"
  aplicada a la documentación.
- **Severidad:** Media. **Acción:** todo "qué mide y cómo" en la ficha; `metricas.md` conserva solo lo que no es una
  métrica (hechos §1, origen §2, cuentas de Meta §4) y el bloque generado; el `<details>` de `tabla-semanal.tsx` lee
  la ficha. **Esfuerzo:** M.

### D-15 · Archivos de sesión dentro de `docs/agents/`
- **Evidencia:** `briefs-codex-14-nov.md` (estado de briefs del 14-nov); `traspaso-comercial-dinero.md:3` nombra la rama
  `claude/comercial-dinero-cableado-ac7ad9`, que no existe (`git branch -a`: 0 coincidencias) y A-167 a A-170 ya
  tienen su fila en `anotaciones.md:450-453`. Nadie los referencia.
- **Severidad:** Baja. **Acción:** archivar. **Esfuerzo:** S.

### D-16 · `skills.md` describe docs en vez de indicar qué leer
- **Evidencia:** `skills.md:6` dice "Este archivo (`AGENTS.md`)" dentro de `skills.md`. `skills.md:55-56` dice que el
  registro "existe con cinco conceptos y un trinquete de pendientes"; hoy tiene 86 fichas y tope 0. Cada doc lleva un
  párrafo de 3 a 8 líneas con fechas y tickets.
- **Severidad:** Media. **Acción:** reemplazar por una tabla "si vas a tocar X, lee Y" de ≤ 25 filas dentro de
  `trabajo.md`. **Esfuerzo:** S.

### D-17 · README de entrada desactualizado
- **Evidencia:** `README.md:66` roles "closer, gerente, developer y, cuando entre, paid_trafficker"; `lib/auth/roles.ts:8-15`
  tiene seis (suma `customer_success` y `media`). `README.md:31` y `:44` proponen `npm run dev` sin advertir que
  escribe en producción (`feedback-loops.md:54`, `operations.md:20`); lo local es `npm run dev:local`. `README.md:13`
  llama a `plan.md` "punto de entrada". `README.md:35`: ver D-03.
- **Por qué importa:** es lo primero que lee un humano que hereda.
- **Severidad:** Media. **Acción:** reescribir a ≤ 80 líneas. **Esfuerzo:** S.

### D-18 · Restricciones redundantes y sin puntero a su guardián
- **Evidencia:** `AGENTS.md` tiene 35 restricciones con enlace a `restricciones.md` (35 anclas; `costo-medido` no se
  enlaza desde AGENTS). `restricciones.md` cita `tests/` solo 6 veces, aunque existen guardianes para casi todas:
  `vigencia-centralizada`, `closer-identidad`, `rastro-operativo`, `guards`/`paginas`/`roles`, `fecha-cruda-guardian`,
  `formato-local-guardian`, `moneda-check`, `motor-etapas-guardian`, `mcp-guardian`, `jerga-visible-guardian`,
  `razon-con-cobertura-guardian`, `rotulos-sinonimos-guardian`, `consultas-por-pagina`. Grupos redundantes:
  - Permisos: `rol-en-servidor`, `capacidades-por-rol`, `developer-dueno`, `gerente-y-closer-disjuntos` (89 líneas en
    restricciones.md, la más larga 34).
  - Venta: `caja-y-ventas-separadas`, `deal-central`, `anular-no-es-perder`, `registros-anulados`.
  - Catálogo: `instancias-y-tipos`, `catalogo-por-molde`.
  - Ingesta: `sync-de-sheets-retirado`, `fuentes-de-verdad`, `mapeo-ruidoso`, `centinelas`.
  - Fechas: `fechas-de-bogota`, `dias-habiles`. Organización: `organizacion-por-dominio`, `crecimiento-medido`.
    Pantallas: `ui-ux`, `dato-en-su-objeto`. Escala: `sync-en-lotes`, `escala-real`, `costo-medido`.
- **Por qué importa:** 35 reglas "no negociables" no se retienen; 15 grupos sí.
- **Severidad:** Media. **Acción:** sección 6. **Esfuerzo:** M.

### D-19 · `lo-que-toca-hacer.md` huérfano en la raíz
- **Evidencia:** fecha 2026-11-04, sin referencias; su §1 contradice `lib/nav.ts:29` (D-04).
- **Severidad:** Baja. **Acción:** archivar. **Esfuerzo:** S.

### D-20 · Secciones históricas dentro de docs vigentes
- **Evidencia:** `structure.md` §1 "La operación de hoy (lo que el CRM reemplaza)" (26-84), §10 mapa de las hojas
  (817-859) y §11 migración desde Sheets (860-894); `operations.md` §12 "El corte" (426-540), que el propio texto da
  por no ejecutado para ComunicArte ni Tactical (`operations.md:437-438`), y §7 sync retirado (262-276).
- **Severidad:** Media. **Acción:** mover esas secciones a `_archivo` (unas 250 líneas). **Esfuerzo:** S.

## 4. Muestra clasificada de comentarios (40 archivos)

Categorías: (a) por qué no obvio, mantener · (b) repite el código o una regla global · (c) historia, ticket o ADR ·
(d) JSDoc obvio · (e) obsoleto, contradice el código · (f) manual o "cómo se calcula" dentro del código.

**20 con mayor % de comentario (archivos de 40+ líneas):**

| Archivo:línea | % com. | Cat. | Acción |
|---|---|---|---|
| `lib/queries/vigente.ts:4-15` | 83 % | a | mantener 4 líneas (regla + guardián) |
| `lib/queries/vigente.ts:16` | | e | corregir lista de tablas |
| `lib/queries/vigente.ts:47-69` | | c | "agregado el 20-sep (ticket 030)…": una línea por uso, sin fechas |
| `lib/auth/solicitud.ts:4`, `:21-24` | 77 % | c | borrar "perf, 6-nov" y la historia "Hasta el 8-dic" |
| `lib/auth/solicitud.ts:13-19` | | a | mantener (por qué una escritura no lee memoria) |
| `lib/db/texto-de-bitacora.ts:7-20` | 66 % | c | borrar la historia del bug; dejar una línea del porqué del orden estable |
| `lib/db/texto-de-bitacora.ts:22-32` | | b | las reglas repiten las líneas 35-41: borrar |
| `lib/ingesta/etapa-de-entrada.ts:9-14` | 65 % | a | mantener la tabla de decisión |
| `lib/ingesta/etapa-de-entrada.ts:16` | | c | "ya no decide nada (ADR 0069 punto 5)": borrar |
| `lib/auth/login-local.ts:6` | 64 % | c | "(ticket 069, parte A)": borrar |
| `lib/auth/login-local.ts:15-18` | | a | mantener (por qué no existe en producción) |
| `lib/ingesta/estado.ts:7`, `:13-16` | 62 % | c | tabla borrada en la 0059 y el Apps Script: borrar |
| `lib/closers/identidad.ts:9-10`, `:17-18` | 62 % | c | migraciones 0020/401 M10 y "pasó el 18-sep": borrar |
| `lib/closers/identidad.ts:20-23` | | a | mantener (qué función usar y su guardián) |
| `lib/deals/permiso.ts:4-5` | 59 % | b | repite la regla de AGENTS: borrar |
| `lib/auth/revalidacion.ts:9-13` | 54 % | c | "el handoff las daba por no testeables desde el 6 de septiembre": borrar |
| `lib/ingesta/mapeo-webhook.ts:12-24` | 54 % | a | mantener la tabla de vocabularios |
| `lib/ingesta/mapeo-webhook.ts:25-31` | | c | "Antes el webhook leía…": borrar |
| `lib/auth/roles.ts:29-31` | 53 % | c | "antes estaba duplicada en…": borrar; dejar `:32-34` (a) |
| `lib/ingesta/adaptador-typeform.ts:8-10` | 51 % | c/e | "ticket 106"; "la misma forma de una fila de Google Sheets" ya no es el caso normal |
| `lib/sheets/plantilla-lead.ts:11-16` | 51 % | a | mantener (precedencia) |
| `lib/sheets/tokens-hoja.ts:8-9` | 50 % | e | "el ticket 111 está tocando…": borrar |
| `lib/db/es-local.ts:2-4`, `:8-10` | 49 % | b, c | regla global repetida e historia: borrar |
| `lib/auth/vista.ts:14-17` | 49 % | c | cómo era antes: borrar |
| `lib/mi-espacio/secciones.ts:5`, `:8` | 49 % | c | "ticket 179", "decisión de desarrollo, 3-oct": borrar la cita, mantener la regla |
| `lib/cohortes/del-sku.ts:7`, `:10` | 47 % | c | "ticket 525 fase 2b", "migración 0176": borrar |
| `lib/cohortes/del-sku.ts:12-16` | | a | mantener (por qué QueryBuilder y no `sql`) |
| `lib/ingesta/envio.ts:7-8` | 47 % | e | Sheets "hoy", webhook "mañana": corregir |
| `components/deals/transiciones.ts:7-11` | 47 % | a | mantener (frontera cliente) |
| `lib/db/schema.ts:923-925` | 35 % (carpeta) | e | precio de la cohorte: corregir a SKU |

**20 al azar en `lib/` (semilla 20261209, archivos de 20+ líneas):**

| Archivo:línea | % com. | Cat. | Acción |
|---|---|---|---|
| `lib/queries/recursos.ts:13-16` | 30 % | c | tickets 023/022: borrar |
| `lib/queries/recursos.ts:23-30` | | a | mantener (por qué la cadena y no la clave) |
| `lib/queries/recursos.ts:35` | | d | "Id del programa": borrar |
| `lib/trm/fuente.ts` | 0 % | | nada |
| `lib/migracion/cockpit/deshacer.ts:23-27` | 16 % | a | mantener |
| `lib/deals/venta-de-la-pasarela.ts:58-64` | 6 % | a | mantener |
| `lib/deals/evidencia-de-setter.ts:6` | 5 % | b | repite el nombre: borrar |
| `lib/media/creadores.ts:16` | 20 % | c | "ticket 316, ADR 0107 y 0110": borrar cita |
| `lib/pauta/plan-de-inversion.ts:2-3` | 20 % | c/f | filas del Excel y ticket 417: mover a la ficha de la métrica |
| `lib/mcp/acciones/contactos.ts:13`, `:22` | 7 % | c, b | "ticket 386, tanda O2" y la línea obvia: borrar |
| `lib/catalogo/plan-de-inversion-para-accion.ts:9-11` | 21 % | a | mantener sin "(ticket 532)" |
| `lib/queries/saldo.ts:11-15` | 18 % | c | copia vieja, migración 0020, tickets 045/060: borrar |
| `lib/queries/saldo.ts:17-20` | | f | definiciones de precio, abonado y saldo: viven en `metricas.md`, puntero |
| `lib/queries/saldo.ts:113-116` | | c | "medido el 8-dic": borrar |
| `lib/archivos/memoria.ts`, `lib/objetivos/semaforo.ts` | 0 % | | nada |
| `lib/mcp/herramientas/acciones.ts:145-147`, `:259` | 2 % | a | mantener |
| `lib/mcp/herramientas/acciones.ts:305` | | c | "(ticket 530)": borrar cita |
| `lib/trm/registrar.ts:41-42` | 4 % | a | mantener |
| `lib/media/estado-de-pieza.ts:5`, `:9-11` | 25 % | c, a | borrar "ticket 321", mantener el resto |
| `lib/queries/hechos/fechas.ts:27` | 3 % | a | mantener |
| `lib/migracion/extraer-setteo.ts:21` | 14 % | c | "decisión de desarrollo del 28-sep (ticket 080)": borrar cita |
| `lib/metas/cumplimiento-de-cohorte.ts:22`, `:77`, `:99` | 10 % | c | "419, DM-1", "420, diseño §4.1", "D-20": borrar ids |
| `lib/rangos.ts:5`, `:13-15` | 34 % | c | "ticket 005", "decisión de desarrollo, 17-sep": borrar cita, mantener la regla "hasta hoy" |
| `lib/rangos.ts:54`, `:79` | | d | "El día 1 del mes de la fecha", "Hoy en Bogotá": borrar |
| `lib/queries/vista-metrica.ts:40`, `:51` | 13 % | c | "ticket 167", "ADR 0067 punto 5": borrar ids |

**Encabezados de 10+ líneas (sección 8 de la tarea):** 119 archivos empiezan con un bloque de 10 o más líneas (1.961
líneas en total); 259 con 5 o más. Los diez más largos y qué sobra:

| Archivo | Líneas | Qué sobra |
|---|---|---|
| `lib/crm/rastro.ts:9-50` | 42 | §"Por qué existe AHORA" (18-28: cita de desarrollo y la historia de PayPal); "esas cuatro" (e). Quedan las tres garantías en 6 líneas |
| `lib/ingesta/mapeo-webhook.ts:6-42` | 37 | 25-31 (historia). Quedan tabla y exclusiones |
| `lib/deals/reclamar.ts:16-48` | 33 | "ticket 070", ADR por línea; "Quién puede" repite `esDuenoPosible`. Queda la carrera (35-40) |
| `lib/db/texto-de-bitacora.ts:3-33` | 31 | todo salvo 2 líneas (ver muestra) |
| `lib/queries/inbox-sin-dueno.ts:8-36` | 29 | §"Reglas duras respetadas" (27-35) repite AGENTS |
| `lib/deals/anular-deal.ts:14-42` | 29 | los 🩸 son historia; queda "anular no es perder" en 2 líneas y la cascada de llamadas |
| `lib/deals/duenos.ts` | 29 | sin revisar línea por línea (sin fuente verificada) |
| `lib/calendly/emparejar-llamada.ts:3-30` | 28 | citas de ADR por punto y "decisión de desarrollo del 28-sep"; la regla (13-22) se mantiene |
| `lib/closers/identidad.ts:5-30` | 26 | 8-18 (historia de migraciones y 18-sep) |
| `lib/ingesta/etapa-de-entrada.ts:4-28` | 25 | 16 y lo que cita ADR; la tabla se queda |
| `lib/auth/solicitud.ts:3-25` | 23 | 4 y 21-24 |

**Estimado de líneas borrables:** en la muestra alta, ~65 % del comentario es (b), (c), (d) o (e); en la muestra al
azar, ~20 %. Ponderado por volumen (lib concentra 13.639 de 16.499 líneas, y los bloques de 10+ líneas suman 5.221),
**~5.000 líneas borrables (rango 4.500 a 5.500)**, el 30 % del comentario y ~4 % de las líneas del código. Las
categorías (a) se quedan; en (f) se mueve, no se borra.

## 5. Explicación de métricas: dónde vive (punto 8 de la tarea)

- Hay diccionario generado: `scripts/generar-diccionario-metricas.ts` (`npm run docs:metricas`), escribe
  `metricas.md:242-330` entre marcas, y `--verificar` dio "docs/metricas.md §3.0 está al día" hoy. Lo exige
  `tests/registro-de-metricas.test.ts:164`.
- La UI lee las fichas (`components/como-se-calcula.tsx` consume `CifraDeMetrica` de `lib/metricas/cifra.ts`). Bien.
- Duplicado: prosa a mano en `metricas.md` fuera del bloque, textos en componentes (`tabla-semanal.tsx:212-214`) y
  bloques "cómo se calcula" en comentarios de `lib/` (31 líneas con "cómo se calcula" o "fórmula" en 19 archivos). Ver D-14.

## 6. Propuesta de estructura final

```
AGENTS.md                      ≤ 120  restricciones en 15 grupos, una línea + guardián o ancla; mapa "qué leer"
CLAUDE.md                      1      @AGENTS.md
README.md                      ≤ 80   humano: qué es, setup con dev:local, dónde está todo, roles desde roles.ts
docs/
  agents/
    estado.md                  ≤ 150  prompt de arranque, frentes abiertos, decisiones que esperan a desarrollo (lista única)
    reglas.md                  ≤ 250  hoy restricciones.md: solo el porqué y las excepciones nombradas; sin historia
    trabajo.md                 ≤ 200  feedback-loops + convenciones + tests + skills: comandos, verificación, trampas vivas
    contratos.md               ≤ 100  igual que hoy + lo vivo de contrato-metricas-y-datos.md
  overview.md                  ≤ 500  producto y vocabulario §11 (lo lee tests/registro-de-metricas.test.ts:58)
  structure.md                 ≤ 600  sin §1, §10, §11
  operations.md                ≤ 400  sin §7 ni §12
  metricas.md                  bloque generado + hechos, origen y cuentas (lo leen 3 tests)
  mcp.md                       igual (lo lee tests/mcp-contrato.test.ts:13)
  diseno-cifra-y-pauta.md      igual (norte visual)
  anotaciones.md               solo abiertas; cerradas a _archivo
  manual-gestion-comercial.md, pruebas-operacion-comercial.md, norte-del-sku.html   negocio, sin tope
  bocetos/ manuales/ reportes/ media/ dapta/   igual (dapta lo lee tests/adaptador-dapta.test.ts:53)
  adr/                         índice una línea por ADR, verificado por tests/adr-de-las-filas.test.ts
  tasks/                       solo abiertos + README ≤ 100
  _archivo/                    MANIFEST.md + todo lo histórico (planes, actas, auditorías, handoff Memory, tickets cerrados, insumos)
```

**Carga de arranque propuesta:** `AGENTS.md` + `estado.md` + `trabajo.md` ≤ 470 líneas; `reglas.md` y `contratos.md`
solo cuando AGENTS lo indica. Tope total ≤ 600 líneas / ≤ 50 KB (hoy ~1.060 / 129 KB obligatorias y ~18.000 / 1,9 MB
según `skills.md`).

**AGENTS.md condensado: qué conservar, fusionar y cortar.**
- Conservar como línea propia: dedup por correo; programa como frontera; origen literal; moneda visible; registros
  anulados; deal central (venta = Abonado o Completo, solo `moverEtapa`, anular no es perder); meta del SKU;
  nada público, ids opacos y secretos.
- Fusionar: los cuatro de permisos en "Permisos: rol en servidor, capacidades centrales, developer sin
  restricción, gerente y closer disjuntos (guardián `tests/guards.test.ts`, `tests/paginas.test.ts`, `tests/roles.test.ts`)";
  fechas + días hábiles; instancias + molde + rastro; ingesta (webhook, mapeo ruidoso, centinelas); organización +
  crecimiento medido; UI + dato en su objeto; escala + lotes + costo medido; definición única + norte N1-N9.
- Cortar a una línea con puntero al test: identidad de closer (`tests/closer-identidad.test.ts`), contrato de tests
  (`docs/agents/trabajo.md`).
- Cortar del todo: `sync-de-sheets-retirado` como restricción (es historia; queda una frase en ingesta) y la tabla
  "Lee antes de actuar" (pasa a un mapa de 6 filas).
- Mantener el bloque `nextjs-agent-rules` que `next dev` reescribe al inicio de AGENTS.md; borrarlo solo lo vuelve a crear.

## 7. Reglas de aquí en adelante (para pegar en `docs/agents/convenciones.md`)

```markdown
## Documentación y comentarios

**Comentarios en código**
- Comenta solo el porqué que el código no puede decir: una restricción externa, un bug que la forma evita, una
  decisión contraintuitiva. Nunca el qué: si el nombre o el tipo lo dicen, no se comenta.
- Nada de historia en el código: ni números de ticket, ni fechas, ni nombres de personas, ni "antes…", "se retiró",
  "pasó el 18-sep". Eso vive en el commit y en el ticket. Un ADR se cita solo si la línea no se entiende sin él, y
  como máximo una vez por archivo.
- Nada de JSDoc en funciones o campos internos con tipos claros. JSDoc solo en lo que exporta un contrato que otros
  consumen (MCP, rutas públicas) y solo si añade algo al tipo.
- Encabezado de archivo solo si el nombre del archivo no basta, y como máximo 2 líneas.
- Una regla global (AGENTS.md, reglas.md) no se repite en un comentario: el guardián la vigila.
- Explicar una métrica ("qué mide, cómo se calcula") va en su ficha de `lib/metricas/registro.ts`, nunca en un
  comentario ni en un texto a mano de un componente.
- Si tocas una función, el comentario que la acompaña queda cierto en el mismo commit o se borra.

**ADR**
- Se escribe un ADR solo si se cumplen las tres: es difícil de revertir (esquema, contrato público, modelo de dominio,
  permisos), sorprendería a quien llegue, y hubo alternativas reales que se escriben en su sección "Descartado".
- No merece ADR: cómo se pagina, cómo se nombra un rótulo, el orden de una pantalla, el detalle de una fase. Eso va
  en el ticket.
- Un ADR que cambia otro lo reemplaza entero o lo enmienda en el mismo commit: estado e índice del viejo al día.
- El índice (`docs/adr/README.md`) tiene una línea por ADR con su estado; `tests/adr-de-las-filas.test.ts` lo exige.

**Tickets**
- Un ticket por trabajo que no cabe en una sesión o que otra persona debe poder retomar. Tope 80 líneas; si crece,
  se parte.
- El estado vive solo en el frontmatter (`status:`). `docs/tasks/README.md` lista solo los abiertos.
- Al cerrar (`done`, `reemplazado`, `descartado`), el archivo pasa a `docs/_archivo/tasks/` en el mismo commit que lo
  cierra. Nada que no sea un ticket vive en `docs/tasks/` (PDFs y anexos al ticket o a `_archivo`).

**Docs**
- Una cosa se define en un solo lugar; los demás enlazan. Si te descubres copiando un párrafo, enlaza.
- Un acta de reunión, una auditoría o un plan de fase entra a `docs/_archivo/` el día que sus decisiones pasan a ADR o
  tickets. Nada en la raíz de `docs/` necesita un párrafo para explicar que no manda.
- Topes: `AGENTS.md` ≤ 120 líneas; `docs/agents/estado.md` ≤ 150; `reglas.md` ≤ 250; `trabajo.md` ≤ 200;
  `contratos.md` ≤ 100. Superar un tope obliga a quitar antes de agregar.
- `estado.md` se reescribe al cerrar la sesión; no se le agregan entradas. La historia queda en git.
```

## 8. Backlog para sesiones futuras

**Estado:** B1 hecho el 9-dic en la misma sesión (13 archivos, sin commit): D-03, D-04, D-05, D-13 y D-17 cerrados, S-14 y
S-15 del frente 2 también. Precisión que salió al corregir: la fila de `cohorts` sí guarda `fechaInicioVentas` y
`fechaCierreVentas`, derivadas de sus SKUs por `sincronizarCiclo` (`lib/db/schema.ts:419-420`); lo que no guarda son
metas. `plan.md:51` (65 migraciones) no se corrigió porque el doc se archiva en B2. Las menciones a `sync_runs` que
quedan están solo en `docs/agents/handoff.md` (historia, B3).

| # | Título | Cierra | Archivos | Hecho cuando (verificable) | Esfuerzo |
|---|---|---|---|---|---|
| B1 | Quitar lo que miente | D-03, D-04, D-05, D-13, D-17 | `lib/db/schema.ts`, `lib/queries/vigente.ts`, `lib/crm/rastro.ts`, `lib/ingesta/envio.ts`, `lib/sheets/tokens-hoja.ts`, `tests/vigencia-centralizada.test.ts` (comentario), `docs/overview.md`, `docs/structure.md`, `docs/operations.md`, `docs/agents/{restricciones,convenciones,feedback-loops}.md`, `README.md` | `grep -n 'sales' lib/queries/vigente.ts` vacío; `grep -n 'syncRuns\|sync_runs' docs/agents` vacío; `grep -n 'precio de la cohorte' lib/db/schema.ts` vacío; `grep -n '"Hoy"\|Hoy |' docs/structure.md` sin pestaña Hoy; una sola regla de tests locales en docs/agents | S |
| B2 | Archivo de docs históricos | D-06, D-07, D-15, D-19 | 17 docs de la tabla 1 con "archivar", `docs/insumos/`, `docs/auditoria-datos-2026-11/`, comentarios que citan `hub.md` | `ls docs/*.md` ≤ 12 archivos; `docs/_archivo/MANIFEST.md` con una línea por archivo; `grep -rn 'docs/hub.md\|plan-reparto' lib app components` vacío; `npm run typecheck` limpio | S |
| B3 | Handoff a estado | D-02 | `docs/agents/handoff.md` → `docs/agents/estado.md`, skill `/handoff`, `skills.md:94`, `README.md:20` | `wc -l docs/agents/estado.md` ≤ 150; Memory en `_archivo` | S |
| B4 | docs/agents condensado | D-01, D-08, D-16, D-18 | `AGENTS.md`, `docs/agents/*` | `wc -l AGENTS.md docs/agents/estado.md docs/agents/trabajo.md` ≤ 470 y con reglas.md + contratos.md ≤ 820; `wc -c` de los cinco ≤ 50 KB | M |
| B5 | Índice de ADR verificado | D-09, D-10 | `docs/adr/README.md`, `tests/adr-de-las-filas.test.ts` | el test falla si un `NNNN-*.md` no tiene fila o si un reemplazado está en Vigentes; 0092, 0093, 0137, 0141, 0142 indexados | S |
| B6 | Tickets cerrados fuera | D-11 | `docs/tasks/`, `docs/_archivo/tasks/` | `ls docs/tasks/*.md` ≤ 40; `docs/tasks/README.md` ≤ 100 líneas; `grep -L '^status:' docs/tasks/[0-9]*.md` vacío | S |
| B7 | Barrido de comentarios por carpeta | D-12 | `lib/auth`, `lib/db`, `lib/ingesta`, `lib/closers`, `lib/crm`, `lib/sheets`, `lib/deals`, `lib/queries`, `lib/catalogo` (una tanda por carpeta) | por carpeta: 0 líneas de comentario con `ticket [0-9]{3}`, fechas `[0-9]-(sep|oct|nov|dic)` o nombres; `ADR 0` ≤ 1 por archivo; % de comentario de `lib/` ≤ 11 %; typecheck y CI verdes | L |
| B8 | Métrica explicada en un solo lugar | D-14 | `docs/metricas.md`, `components/pauta/tabla-semanal.tsx`, `lib/deals/resultados-de-llamada.ts`, `lib/pauta/cifras-de-origen.ts` | `grep -rn 'Cómo se calcula' components` solo en componentes que leen la ficha; `metricas.md` sin definiciones fuera del bloque generado; `--verificar` al día | M |
| B9 | Recorte de structure y operations | D-20 | `docs/structure.md`, `docs/operations.md` | `wc -l` ≤ 600 y ≤ 400 | S |
| B10 | Trinquete de historia en comentarios (opcional) | D-12 | un test o paso de CI con tope que solo baja, como `lib/metricas/pendientes.ts` | el CI falla si sube el conteo de comentarios con ticket o fecha en `lib/`; debe nombrar el bug que atrapa según `docs/agents/tests.md` | S |

Orden recomendado: B1 (lo que miente), B3 y B2 (bajan el 65 % del volumen sin tocar código), B4, B5, B6, luego B7 por
tandas y B8.

## 9. Para otros frentes

- **Arquitectura (1):** `lib/programas/configuracion.ts:6` y `:76` siguen con `cohorte_activa` aunque el ADR 0151
  deja el ciclo sin meta ni ventana; `lib/queries/kanban.ts:30` y `lib/queries/vamos-a-llegar.ts:5` dependen de
  `cohorteActiva`. Revisar si "cohorte activa" sigue siendo un concepto.
- **Código muerto (2):** `lib/sheets/` (8 archivos, 840 líneas) y `lib/queries/conciliacion-sheets.ts` sostienen un
  traslado y una conciliación de Sheets con el sync retirado (`restricciones.md:326-330`); `lib/migracion/` (13
  archivos, 2.026 líneas) sirve una migración que no se ejecutó para los dos programas (`operations.md:437-438`).
  `app/(app)/dashboard/page.tsx` y `app/(app)/p/[programa]/dashboard/` solo redirigen al Hub (ticket 250). Archivos
  no-test en `tests/` (`tests/142-nuevas-deal-etapas.ts`, `tests/142-nuevas-deal-requisitos.ts`).
- **Sobre-ingeniería (3):** `lib/metricas/registro.ts` tiene 1.737 líneas para 86 fichas; `docs/tasks/419-*.md`
  (1.040 líneas) muestra el mismo patrón en un ticket de diseño. Sin juicio de fondo desde este frente.
