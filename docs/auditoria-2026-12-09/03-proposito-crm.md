# Auditoría 9-dic-2026 · Frente 3: propósito CRM

Pregunta: ¿cada parte del repo sirve al CRM (leads, deals, usuarios, llamadas, cobros, métricas que gerencia pidió) o
es sobre-ingeniería, experimento o algo que nadie pidió? Solo lectura del código; las cifras de uso salen de producción
leída con `begin read only … rollback` el 9-dic (regla de `docs/agents/feedback-loops.md`, memoria "datos de producción
directo"). Las líneas cuentan `.ts`/`.tsx` con `wc -l`.

Base de medida: `lib` 88.163 + `components` 25.268 + `app` 13.099 = **126.530 líneas** de producto. Aparte: `tests`
84.348 líneas (452 tests) y `docs` 75.067 líneas de markdown.

---

## 1. Resumen ejecutivo

| Veredicto | Líneas | % de 126.530 |
|---|---:|---:|
| Núcleo CRM (leads, deals, llamadas, abonos, usuarios, catálogos, Hub, Mi espacio, Students, Inbox, deshacer) | ~94.700 | **74,8 %** |
| Soporte necesario (pauta y semáforo, integraciones vivas, avisos de Juanito, alertas, retención, MCP de lectura, OAuth) | ~19.750 | **15,6 %** |
| Sobre-ingeniería (capa de escrituras del MCP: 64 acciones) | 5.217 | **4,1 %** |
| Experimento (cockpit/media, transcripts de Grain, nerd-stats) | ~3.070 | **2,4 %** |
| Retirable (pasarela de pagos, migración y lectura de Sheets, rutas viejas de redirección) | ~3.800 | **3,0 %** |

El CRM es de verdad un CRM: tres cuartas partes del código sirven a lo que gerencia y los closers usan, y el uso medido
lo confirma (closers: 3.323 cambios en 30 días; gerencia: 1.473 llamadas al MCP de lectura). El exceso está concentrado
y es medible: una capa de 64 acciones MCP usada 14 veces en 33 días, 16 tablas del cockpit vacías, un cron de Grain que
guarda transcripts que nadie lee, un webhook de pasarela con 0 compras y tablas de funciones sin una sola fila. Lo más
caro no es el código de producto sino lo que lo rodea: 84k líneas de tests, 75k de docs, 138 ADR y 506 tickets.

---

## 2. Inventario de capacidades

Columnas: qué hace · para quién · quién lo pidió · estado · líneas · veredicto y por qué. "Uso" cita la tabla de
producción medida el 9-dic.

### 2.1 Núcleo CRM

| Módulo / ruta | Qué hace | Rol | Quién lo pidió | Estado | Líneas | Veredicto |
|---|---|---|---|---|---:|---|
| `lib/deals` + `components/deals` + `p/[programa]/deals` | Deal central, etapas por `moverEtapa`, líneas por SKU, abonos, citas | closer, gerente | ADR 0037, 0137, 0139 (G-13 de gerencia, `docs/hub.md:47`) | vivo: 5.679 deals, 9.732 cambios de etapa | 8.482 + 8.179 + 355 | Núcleo: es el objeto central |
| `lib/queries` (sin `mcp-lectura`) | Las consultas de métricas y listas (C-2) | todos | ADR 0115, `lo-que-toca-hacer.md:16` | vivo | ~19.860 núcleo + 2.911 soporte | Núcleo; el tamaño es tema de frente 1 |
| `lib/catalogo` | Molde de catálogos editables con rastro | gerente | ADR 0012, 0029 | vivo | 6.490 | Núcleo (regla #catalogo-por-molde) |
| `lib/db` | Esquema, cliente y medidor | todos | ADR 0047 | vivo; 77 tablas | 4.322 (450 son del cockpit) | Núcleo, menos el bloque del cockpit |
| `lib/calendly` | Webhook de citas, agendar, reagendar, cancelar | closer | ADR 0049, 0096, 0100, 0145 | vivo: 1.753 llamadas | 4.135 | Núcleo |
| `lib/ingesta` + `api/webhooks/formularios` | Entrada de leads por webhook (Typeform, Dapta) | sistema | ADR 0055, 0058 | vivo: 9.847 envíos, 13.241 sobres | 3.616 + 181 | Núcleo: es la única puerta de leads |
| `lib/auth` | Roles, capacidades, guardas | todos | ADR 0003, 0025, 0149 | vivo | 1.849 | Núcleo |
| `lib/metricas`, `lib/hub`, `lib/hub-programa`, `lib/hub-todos`, `components/hub`, `components/dashboard`, `components/graficas`, `components/filtros`, rutas `hub`, `p/[programa]/hub` | El Hub: Comercial, Dinero, Pauta, Objetivos, por programa y de todos | gerente | Weekly 3 y 4-nov (`docs/hub.md:21-53`), gerencia comercial (`docs/hub-simple.md:33-45`), D-8 de desarrollo (`docs/hub-simple.md:63`) | vivo | 2.534 + 1.598 + 567 + 302 + 878 + 1.631 + 906 + 588 + ~1.000 | Núcleo: es lo que gerencia pidió |
| `lib/metas`, `lib/cohortes`, `lib/cohortes-por-defecto.ts` | Objetivo de cupos por SKU y ciclo | gerente | ADR 0151, G-7 (`docs/hub.md:41`) | vivo | 433 + 219 + 6 | Núcleo (ver P-10 por el nombre) |
| `lib/mi-espacio` + `mi-espacio` | Pantalla del closer: métricas, novedades, conexiones | closer | ADR 0082, ticket 164 | vivo | 938 + 1.083 + 335 | Núcleo |
| `p/[programa]/leads`, `lib/leads`, `components/leads` | Lista y ficha de leads | closer, gerente | ADR 0035 | vivo: 5.671 leads | 285 + 87 + 213 + 1.145 | Núcleo |
| `p/[programa]/inbox`, `lib/inbox` | Qué hacer hoy, sin filtrar | closer | ADR 0050 | vivo | 194 + 20 | Núcleo |
| `p/[programa]/students`, `lib/students` | Quién pagó, onboarding, saldo | customer success (5 activos) | tickets 517, 518 | vivo | 431 + 234 | Núcleo |
| `p/[programa]/calls`, `lib/calls`, `lib/llamadas` | Lista de llamadas y CSV de Grain | gerente | ADR 0066 | vivo | 160 + 68 + 21 + 55 | Núcleo (ver P-10 por el nombre) |
| `p/[programa]/programa`, `lib/programa`, `lib/programas` | Configurar un programa (formularios, Calendly, integraciones) | gerente | ADR 0057, 0132 | vivo: 5 programas | 641 + 83 + 195 | Núcleo |
| `ajustes/usuarios`, `ajustes/catalogos`, `ajustes/canales`, `lib/ajustes`, `components/admin` | Usuarios, roles, catálogos | gerente | ADR 0118, 0077 | vivo: 28 usuarios | 112 + 117 + 1.142 | Núcleo |
| `lib/deshacer` | Revertir un movimiento con motivo | closer, gerente | ADR 0117 (pedido de operaciones, `docs/adr/0117-deshacer-con-motivo-opcional.md:3`) | vivo: 32 reversiones, 28 de closers | 713 | Núcleo: se usa de verdad |
| `lib/crm`, `lib/closers`, `lib/mutations`, `lib/abonos`, `lib/navegacion`, raíz de `lib/*.ts` | Rastro, identidad de closer, personas, formato, periodo | todos | ADR 0042, 0030 | vivo | 289 + 167 + 190 + 70 + 199 + 2.607 | Núcleo (infraestructura de dominio) |
| `lib/archivos`, `api/cron/comprobantes` | Comprobantes en Storage y respaldo en Drive | closer | ADR 0085 | vivo: 152 archivos | 773 + 30 | Núcleo |
| `lib/cierre-de-ventas`, `api/cierre-de-ventas` | Texto del cierre de ayer por closer para Juanito a las 7 | grupo de ventas | Gerencia comercial P-8 (`docs/hub-simple.md:40`), ticket 509 | a medias: lado CRM en main, lado Juanito sin verificar (`docs/tasks/509-*.md:5`) | 160 + 29 | Núcleo (pedido explícito) |
| `lib/pendientes-de-closer`, `api/pendientes/*` | Recordatorio de pendientes a cada closer | closer | Desarrollo, 13-nov (ticket 428) | vivo: 135 envíos | 451 + 51 | Núcleo débil: pedido de desarrollo, no de negocio; ver P-09 |

### 2.2 Soporte necesario

| Módulo / ruta | Qué hace | Rol | Quién lo pidió | Estado | Líneas | Veredicto |
|---|---|---|---|---|---:|---|
| `lib/pauta`, `components/pauta`, `api/cron/pauta`, consultas de ROAS y atribución | Gasto de Meta, ROAS, costo por agenda, origen | gerente, pauta | Gerencia (`lo-que-toca-hacer.md:27`), Pauta 7-nov (`docs/paid-media-2026-11-09.md`) | vivo: 744 sincronizaciones, 4.874 filas de gasto | 2.816 + 1.298 + ~2.900 | Soporte: es la métrica de pauta pedida |
| `lib/semaforo`, `api/semaforo/*`, `lib/reporte-whatsapp`, `lib/objetivos` | Semáforo de costo por agenda por WhatsApp, horas configurables | grupo de pauta | "pedido de gerencia" (`docs/operations.md:139`), ADR 0089 | vivo: 2 de 4 reportes activos | 1.060 + 332 + 637 + 142 | Soporte, con reserva: gerencia comercial dijo que Juanito manda demasiado (`docs/hub-simple.md:41`). Ver P-09 |
| `api/cron/proyeccion-roas` | ROAS proyectado y su confirmación | gerente | Gerencia, weekly 3-nov (`docs/adr/0126-roas-proyectado-y-su-confirmacion.md:8`) | vivo: 110 proyecciones, **4 confirmadas** | 38 + consultas | Soporte; el paso de confirmar no se usa (P-13) |
| `lib/avisos-cs`, `api/semaforo/estudiantes-nuevos` | Aviso de estudiante nuevo a Customer Success | CS | Gerencia en Ventas creador C (`docs/adr/0128-aviso-de-estudiante-nuevo-a-customer-success.md:3`) | vivo: 89 envíos | 232 + 37 | Soporte (pedido explícito y usado) |
| `lib/alertas`, `lib/salud`, `api/salud/*` | Alertas técnicas y cierre diario al grupo Health | developer | Desarrollo tras la caída del 12-nov (`docs/adr/0130-toda-alerta-tecnica-sale-por-un-solo-contrato.md:3,14`) | vivo | 208 + 106 + 40 | Soporte: la caída perdió 38 aplicaciones (`docs/operations.md`, tabla §9, 12-nov) |
| `ajustes/salud` | Entregas del webhook y salud de fuentes | gerente | ticket 110 | vivo | 371 + 38 | Soporte |
| `lib/integraciones` | Secretos por programa (Calendly, Meta, Dapta, CAPI) | gerente | ADR 0095 | vivo: 20 filas | 376 + 495 | Soporte |
| `lib/meta-capi`, `api/cron/meta-capi` | Devuelve las ventas a Meta como Purchase | pauta | Operaciones y pauta A, 19-oct (`docs/adr/0097-el-crm-le-devuelve-las-ventas-a-meta.md:3`) | vivo: 114 enviados hasta el 9-dic, disparado por `pg_cron` cada 5 min | 317 + 18 | Soporte, sin dueño: operaciones salió y nadie ve el dataset (P-14) |
| `lib/trm` | Tasa oficial del día (datos.gov.co) | sistema | ADR 0088 | vivo: 68 tasas | 235 | Soporte: evita convertir moneda en silencio |
| `lib/retencion`, `api/cron/retencion`, `api/cron/mcp-retencion` | Poda de sobres, entregas, notificaciones y bitácora MCP | sistema | ADR 0127 | vivo | 151 + 35 | Soporte (egress de Supabase) |
| `lib/typeform` | Abandono por pregunta del formulario | pauta | ticket 126, `docs/analytics.md` PT-08 | vivo (embudo del formulario en Pauta) | 127 | Soporte |
| `lib/notificaciones-calendly` | Novedades de Calendly en Mi espacio | closer | ticket 201 (anotaciones A-102 a A-104) | **a medias**: 1.764 creadas, 3 leídas; roto del 9-oct al 9-dic (`docs/tasks/537-novedad-calendly-vista-al-abrir.md:12-18`) | 177 | Soporte en prueba (P-06) |
| `recursos`, `p/[programa]/recursos`, `components/resources` | Links de brochures y pagos | closer | ADR 0017, closers 24-sep (`docs/overview.md:162,368`) | **construido sin contenido**: tabla `recursos` con 0 filas | 22 + 155 + 622 | Soporte sin uso (P-07) |
| MCP de lectura: `lib/mcp` (sin acciones), `lib/queries/mcp-lectura`, `lib/oauth`, `api/mcp`, `api/oauth`, `.well-known`, `oauth/autorizar` | 23 herramientas, SQL de solo lectura, OAuth por persona | gerente, developer | ADR 0119 (daily 28-oct), ADR 0135 (pedido de desarrollo 8-nov para gerencia y pauta) | vivo: 1.791 llamadas en 33 días, 1.473 de 3 gerentes | 4.873 + 519 + 559 + 371 | Soporte: gerencia lo usa a diario |

### 2.3 Sobre-ingeniería

| Módulo | Qué hace | Rol | Quién lo pidió | Estado | Líneas | Veredicto |
|---|---|---|---|---|---:|---|
| `lib/mcp/acciones` (64 acciones en `lib/mcp/acciones/index.ts:53`) | Toda escritura de la app replicada en el MCP con vista previa y confirmación | closer, gerente | Desarrollo, 9-nov (`docs/tasks/411-*.md`, serves; el 0129, reemplazado por el ADR 0119) | vivo y casi sin uso: 14 `confirmar_cambio` en 33 días (9 gerente, 5 developer), 0 de closers; `change_log` con origen `mcp`: 23 filas en 4 tablas | 5.217 (+ parte de 8.190 de tests MCP) | Sobre-ingeniería: 64 acciones para ~5 tipos de escritura usados (P-01) |

### 2.4 Experimento

| Módulo | Qué hace | Rol | Quién lo pidió | Estado | Líneas | Veredicto |
|---|---|---|---|---|---:|---|
| Cockpit/media: `lib/media`, `components/media`, `media`, tablas en `lib/db/schema.ts:1788-2238`, `scripts/trasladar-cockpit.ts` | Piezas, creadores, referentes, colecciones, guiones, videos | media (2 usuarios) | Operaciones (`docs/media/propuesta.md:17-19`), ADR 0107, 0110, 0111 | **16 tablas vacías** (referentes, colecciones, videos, guiones, tandas, temáticas, candidatos, calificaciones, descartes, transcripciones, traslado_cockpit…); piezas 4, creadores 2; 15 tickets abiertos (322 a 338) | 678 + 765 + 111 + 450 | Experimento sin adopción (P-02) |
| `lib/grain`, `api/cron/grain` | Lee el transcript del link público de Grain cada día | media | ADR 0112 (plan de media) | **a medias**: 61 transcripts guardados (último 1-dic) y ningún lector fuera de `lib/grain`; el consumidor (ticket 329) está en `todo` | 420 + 20 | Experimento (P-03) |
| `nerd-stats`, `nerd-stats/bitacora`, `lib/nerd-stats` | Salud de la herramienta y bitácora, solo developer | developer | spec pilar 4 (ticket 025) | vivo, 1 usuario | 289 + 211 + 19 | Experimento de dev que se solapa con `ajustes/salud` (P-11) |

### 2.5 Retirar

| Módulo | Qué hace | Rol | Quién lo pidió | Estado | Líneas | Veredicto |
|---|---|---|---|---|---:|---|
| `lib/pagos`, `api/webhooks/pagos/[fuente]`, tabla `compras_pasarela` (`lib/db/schema.ts:2363`), `lib/mcp/acciones/asignar-compra.ts`, alerta `pagosSinEmparejar` | Venta directa por webhook de Hotmart | CS, gerente | ADR 0133 (desarrollo, 16-nov) | **0 compras**; 4 tickets descartados el 8-dic: "LiderArte no vende por Hotmart" | 227 + 44 + tests 460 | Retirar (P-04) |
| `lib/migracion`, `lib/sheets`, `ajustes/migracion`, `lib/queries/conciliacion-sheets.ts`, 8 scripts | Migración única de las pestañas de gestión y lectura de hojas | developer | ADR 0059, tickets 077 a 080 (done) | hecho: `rarezas_migracion` 1 fila; 3 fuentes `google_sheet` inactivas; sync retirado el 28-sep (`docs/operations.md:262`) | 2.185 + 922 + 174 + 122 | Retirar tras decidir 082 y 418 (P-12) |
| Rutas `dashboard`, `dashboard/lista`, `p/[programa]/dashboard(/lista)`, `p/[programa]/metas`, `mi-dia` | Solo redirigen al Hub o a Mi espacio | nadie | ticket 250 | **vencidas**: se borraban el 14-nov (`docs/operations.md:373-376`) | ~110 | Retirar (P-05) |

---

## 3. Hallazgos

### P-01 · La capa de escrituras del MCP cuesta 5.217 líneas y se usó 14 veces
- **Qué:** 64 acciones MCP (`lib/mcp/acciones/index.ts:53`) que replican las escrituras de la app detrás de
  `preparar_accion` y `confirmar_cambio`.
- **Dónde:** `lib/mcp/acciones/` (51 archivos, 5.217 líneas); `lib/mcp/servidor.ts:73`; 35 archivos de tests MCP (8.190 líneas).
- **Evidencia:** el pedido es de desarrollo ("el MCP no limita acciones", ticket 411 serves; el 0129, reemplazado por el ADR 0119). El ADR 0119:15 dice que
  "los closers quieren mover su pipeline rápido", pero en `mcp_llamadas` (7-nov a 9-dic) los 6 closers activos tienen
  **0 llamadas**. `confirmar_cambio`: 14 (9 gerente, 5 developer). `change_log` con origen `mcp`: 23 filas (12 abonos,
  5 deals, 3 actividades, 3 líneas). Las lecturas sí se usan: 1.473 llamadas de 3 gerentes.
- **Por qué importa:** cada acción nueva de la app exige su espejo en el MCP (guardián de cobertura del 411 F3,
  `docs/_archivo/revision-hub-metricas-mcp-2026-11-13.md:169-176`). Es un impuesto sobre todo cambio futuro para un uso
  casi nulo, y quien herede el repo carga con él.
- **Severidad:** alta (costo recurrente, no solo de stock).
- **Acción:** congelar la capa: ninguna acción nueva; quitar el guardián de cobertura total; conservar solo las acciones
  con uso medido (registrar y corregir abono, mover etapa, registrar actividad, líneas de deal) y retirar el resto tras
  30 días más de medición con `change_log.origen = 'mcp'`.
- **Esfuerzo:** M. **Riesgo:** bajo; un gerente que use una acción retirada la hace en la pantalla.
- **Decisión previa:** desarrollo: enmendar el 0129, reemplazado por el ADR 0119 ("puerta total" pasa a "lectura total, escritura de lo usado").

### P-02 · El cockpit de media es un sistema entero sin datos
- **Qué:** esquema, pantallas y tickets para migrar el cockpit de contenido al CRM (ADR 0111).
- **Dónde:** `lib/db/schema.ts:1788-2238` (21 tablas), `lib/media/`, `components/media/`, `app/(app)/media/page.tsx`,
  `scripts/trasladar-cockpit.ts`; tickets 322 a 338.
- **Evidencia:** pedido de operaciones (`docs/media/propuesta.md:17-19`), que salió de Retia (memoria del repo). En producción
  16 de esas tablas tienen 0 filas, `piezas` 4, `creadores` 2, `traslado_cockpit` 0. De los 32 tickets abiertos, 15 son
  de este frente y todos nacieron el 28-oct. `lo-que-toca-hacer.md:144`: media "espera a la semana que viene" (4-nov).
- **Por qué importa:** contradice "lo que no se usa se quita" (`docs/agents/restricciones.md:263`) y el ADR 0131; un
  heredero ve 21 tablas y no sabe si son producción.
- **Severidad:** alta. **Acción:** decidir entre (a) retirar esquema y pantalla con una migración de DROP en dos tiempos,
  dejando el ADR como historia, o (b) dejarlo con dueño y fecha. **Esfuerzo:** M. **Riesgo:** bajo (tablas vacías).
- **Decisión previa:** desarrollo (memoria "no congelar proyectos de desarrollo": se le explica cada ticket y él decide), con visto
  bueno de gerencia sobre si media sigue.

### P-03 · Un cron diario guarda transcripts de Grain que nadie lee
- **Qué:** `api/cron/grain` (12:00 UTC, `vercel.json`) lee el link público de Grain y guarda el crudo.
- **Dónde:** `lib/grain/transcripciones.ts`, `app/api/cron/grain/route.ts`, tabla `transcripciones_llamada`.
- **Evidencia:** 61 filas (30-oct a 1-dic). `transcripcionesLlamada` solo se importa dentro de `lib/grain/`. Su
  consumidor, los insights por llamada, es el ticket 329 en `todo` (`docs/tasks/329-insights-por-llamada.md:5`).
- **Por qué importa:** depende de una página sin API documentada (`lib/grain/errores.ts:1-4`), guarda conversaciones con
  datos personales sin propósito activo y ocupa un cron de Vercel.
- **Severidad:** media. **Acción:** apagar el cron y retirar la tabla; conservar `sin-grain` (alarma del ADR 0066) y el
  CSV de links, que sí se usan. **Esfuerzo:** S. **Riesgo:** bajo.
- **Decisión previa:** desarrollo, junto con P-02 (es el mismo plan de media).

### P-04 · La pasarela de pagos tiene 0 compras
- **Qué:** venta directa por webhook de Hotmart que cae en Students (ADR 0133).
- **Dónde:** `lib/pagos/` (10 archivos), `app/api/webhooks/pagos/[fuente]/route.ts`, `lib/db/schema.ts:2363`,
  `lib/mcp/acciones/asignar-compra.ts`, `lib/alertas/registro.ts` (pagos sin emparejar), 5 archivos de tests (460 líneas).
- **Evidencia:** `compras_pasarela` = 0 filas; ninguna integración de tipo hotmart; cuatro tickets descartados el 8-dic
  ("LiderArte no vende por Hotmart"). Es además un endpoint público más (`docs/agents/restricciones.md:208`).
- **Severidad:** media. **Acción:** retirar código, ruta pública, acción MCP, alerta y tabla. **Esfuerzo:** S a M.
  **Riesgo:** bajo; si un programa vende por pasarela, `git show` lo recupera.
- **Decisión previa:** gerencia: ¿algún programa venderá por pasarela antes de marzo?

### P-05 · Cinco rutas de redirección vencidas hace 25 días
- **Qué:** `/dashboard`, `/dashboard/lista`, `/p/<programa>/dashboard`, `/p/<programa>/dashboard/lista`, `/p/<programa>/metas` y `/mi-dia`.
- **Dónde:** `app/(app)/dashboard/page.tsx`, `app/(app)/p/[programa]/metas/page.tsx`, `app/(app)/mi-dia/page.tsx`, etc.
- **Evidencia:** `docs/operations.md:373-376`: "Se borran el 14-nov-2026 … antes de borrarlas, mirar en Vercel que ya no
  reciban visitas". Siguen presentes; incumple ADR 0115 N7 ("reemplazar es borrar", `docs/adr/0115-reglas-de-norte-de-las-metricas.md:31`).
- **Severidad:** baja. **Acción:** mirar visitas en `vercel logs` y borrar. **Esfuerzo:** S. **Riesgo:** un marcador viejo da 404.
- **Decisión previa:** ninguna; ya estaba decidido.

### P-06 · Las novedades de Calendly estuvieron rotas dos meses sin que nadie lo notara
- **Qué:** cada evento de Calendly crea una novedad para el closer.
- **Dónde:** `lib/notificaciones-calendly/notificaciones.ts`, `lib/mi-espacio/notificaciones.ts`.
- **Evidencia:** 1.764 novedades creadas, 3 leídas. El ticket 537 midió que desde el 9-oct la app no tenía ningún camino
  para marcarlas leídas (`docs/tasks/537-novedad-calendly-vista-al-abrir.md:12-18`); se arregló hoy.
- **Por qué importa:** una función que falla 60 días sin reclamo es una función que nadie usa.
- **Severidad:** baja. **Acción:** medir `leida_en` dos semanas tras el 537; si sigue en cero, retirar el chip y la tabla.
  **Esfuerzo:** S. **Riesgo:** bajo. **Decisión previa:** desarrollo fija la fecha de la medición.

### P-07 · Funciones construidas que no tienen una sola fila
- **Qué:** recursos, plan de inversión diario, enlaces de pago y cuotas pactadas.
- **Dónde:** `lib/db/schema.ts:2239` (`recursos`), `:2585` (`plan_inversion`), `:2287` (`enlaces_pago`), `:1263`
  (`cuotas_pactadas`); `app/(app)/p/[programa]/recursos/page.tsx`, `components/resources/` (622),
  `app/(app)/p/[programa]/programa/plan-de-inversion.tsx`.
- **Evidencia:** las cuatro tablas en 0 filas. Recursos lo pidieron los closers (`docs/overview.md:162`); el plan de
  inversión, Pauta (ticket 417, Q-4), y se cerró "sin esperar el primer plan real". Las cuotas las retiró el ADR 0041
  (`docs/adr/README.md:208`) y la tabla sigue, leída solo por `lib/migracion/deshacer.ts`.
- **Severidad:** media. **Acción:** recursos y plan de inversión: preguntar a quien los pidió si los van a llenar en
  diciembre; si no, retirarlos. Cuotas y enlaces de pago: retirar (frente 2). **Esfuerzo:** S cada uno.
- **Decisión previa:** gerencia (recursos), media B vía desarrollo (plan de inversión).

### P-08 · El Hub se construyó dos veces en un mes
- **Qué:** la página Hoy (ticket 378, 12 de 13 puntos hechos el 4-nov, `lo-que-toca-hacer.md:119`) y el PDF del reporte
  diario (373, pedido G-10 de gerencia, `docs/hub.md:50`) se retiraron el 2-dic: D-1 "Hoy desaparece" y D-7 "nadie lo usa"
  (`docs/hub-simple.md:56,62`).
- **Evidencia:** `lo-que-toca-hacer.md:7` aún dice "cinco páginas: Hoy, Comercial, Dinero, Pauta y Origen"; hoy son
  cuatro (ADR 0146). Origen se fundió en Pauta (ticket 412).
- **Por qué importa:** el plan oficial del repo describe un Hub que ya no existe, y el patrón es construir completo antes
  de ver uso.
- **Severidad:** media. **Acción:** marcar `lo-que-toca-hacer.md` como histórico con un enlace a `docs/hub-simple.md`;
  adoptar la regla de prueba de necesidad (§6). **Esfuerzo:** S. **Decisión previa:** ninguna.

### P-09 · Seis canales de mensajes a Juanito, nueve endpoints
- **Qué:** semáforo, reporte de WhatsApp, avisos a CS, pendientes de closer, cierre de ventas y alertas técnicas, cada
  uno con su contrato, su endpoint y su texto.
- **Dónde:** `app/api/semaforo/*` (4), `app/api/salud/*` (2), `app/api/pendientes/avisos/*` (2), `app/api/cierre-de-ventas`;
  `lib/reporte-whatsapp/contrato.ts`, `lib/avisos-cs/contrato.ts`, `lib/pendientes-de-closer/contrato.ts`,
  `lib/cierre-de-ventas/contrato.ts`, `lib/alertas/contrato.ts`. Unas 3.000 líneas sumando `lib/semaforo`.
- **Evidencia:** todos usan el mismo secreto (`lib/semaforo/secreto.ts:7-9`). Uso: avisos CS 89, pendientes 135,
  reporte de pauta 2 activos de 4. Gerencia comercial: "Juanito les estaba mandando mucha info" (`docs/hub-simple.md:41`).
- **Por qué importa:** cada mensaje nuevo suma un endpoint y un contrato que hay que cambiar a la vez en otro repo; las
  closers ya se quejan del volumen.
- **Severidad:** media. **Acción:** preguntar a gerencia y gerencia comercial qué mensajes siguen valiendo; apagar los que no; a mediano
  plazo, una sola bandeja de salida (`GET /api/juanito/pendientes` + confirmar) con un tipo por mensaje. **Esfuerzo:** M.
- **Decisión previa:** gerencia y gerencia comercial (qué se queda), desarrollo (si se unifica antes de enero).

### P-10 · Módulos con nombres sinónimos o invertidos
- **Qué:** `lib/metas` es el objetivo de cupos del SKU y `lib/objetivos` son los objetivos de pauta con su propio
  `semaforo.ts`, justo al revés del glosario que renombró "Meta" a "Objetivo" (`lo-que-toca-hacer.md:96`). También
  `lib/calls` (21 líneas) contra `lib/llamadas` (55), `lib/programa` (83) contra `lib/programas` (195), `lib/hub`,
  `lib/hub-programa` y `lib/hub-todos`, `lib/cohortes` contra `lib/cohortes-por-defecto.ts` (6 líneas).
- **Por qué importa:** un heredero no sabe dónde buscar; dos de los pares son de 20 a 80 líneas.
- **Severidad:** baja. **Acción:** fusionar los pares pequeños; renombrar `lib/metas` a `lib/objetivo-de-cupos` y
  `lib/objetivos` a `lib/objetivos-de-pauta`. **Esfuerzo:** S. **Decisión previa:** ninguna (es arquitectura, frente 1).

### P-11 · Superficies que solo usa el developer, que se va en enero
- **Qué:** `nerd-stats` y `nerd-stats/bitacora` (500 líneas de `app`) son exclusivas del developer y se solapan con
  `ajustes/salud` (gerente) y con las alertas al grupo Health.
- **Evidencia:** `app/(app)/nerd-stats/page.tsx:14-18`. El developer concentra 8.502 de los cambios de 30 días en
  `change_log` y 311 llamadas MCP.
- **Severidad:** media (handoff). **Acción:** llevar lo útil de nerd-stats a `ajustes/salud` y retirar la ruta.
  **Esfuerzo:** S. **Decisión previa:** gerencia: quién es el administrador técnico desde enero.

### P-12 · El código de la migración desde Sheets ya cumplió
- **Qué:** migración única de pestañas de gestión y lectura de hojas.
- **Dónde:** `lib/migracion/` (2.185), `lib/sheets/` (922), `app/(app)/ajustes/migracion/page.tsx` (174),
  `lib/queries/conciliacion-sheets.ts` (122), 8 scripts; 7 archivos de tests (1.584 líneas).
- **Evidencia:** tickets 077 a 080 en `done`; `rarezas_migracion` 1 fila; el sync se retiró el 28-sep; las 3 fuentes de
  hoja están inactivas. La regla #sync-de-sheets-retirado deja Sheets "solo para traslado o migración".
- **Severidad:** baja. **Acción:** cerrar 082 y 418 y retirar el módulo, dejando el traslado de un programa nuevo solo si
  alguien lo pide. **Esfuerzo:** M. **Decisión previa:** desarrollo (082, apagar pestañas) y media B (418, el Excel).

### P-13 · El ROAS proyectado se calcula y casi no se confirma
- **Evidencia:** `proyecciones_roas`: 110 filas, 4 con `confirmada_en`. Gerencia pidió la proyección
  (`docs/adr/0126-roas-proyectado-y-su-confirmacion.md:8`); la confirmación fue regla de desarrollo.
- **Severidad:** baja. **Acción:** dejar la proyección; preguntar si la confirmación aporta o se retira. **Esfuerzo:** S.
  **Decisión previa:** gerencia.

### P-14 · Meta CAPI funciona por un mecanismo que no está documentado y no tiene dueño
- **Evidencia:** 114 Purchase enviados hasta el 9-dic, disparados por un job de `pg_cron` cada 5 minutos que llama a
  `/api/cron/meta-capi` (job 2 en `cron.job`). La ruta no está en `vercel.json` y `docs/operations.md` no menciona
  `pg_cron`. Lo pidieron operaciones y pauta A (`docs/tasks/281-*.md` serves); desarrollo no tiene acceso al dataset (cierre del
  281, 9-dic).
- **Severidad:** media (handoff). **Acción:** documentar el job en `operations.md` y nombrar dueño en Pauta; si Pauta no
  optimiza por compras, apagarlo. **Esfuerzo:** S. **Decisión previa:** gerencia con Pauta.

### P-15 · Cifra de proceso (se desarrolla en el frente 4)
- 138 ADR: 133 filas en el índice; 51 citan una enmienda, un reemplazo o un retiro; 6 archivos presentes están
  reemplazados o retirados por completo (0061, 0092, 0093, 0104, 0105, 0113). 8.277 líneas.
- 506 tickets (37.758 líneas): 402 `done`, 41 `reemplazado`, 25 `descartado`, **32 abiertos** (22 `todo`, 5 en main o en
  curso, 2 `idea`, 2 `bloqueado`, 1 `por grill`). 23 de los abiertos tienen más de 40 días (creados entre el 21-sep y el
  28-oct); el más viejo, 082, del 21-sep.

---

## 4. Lo que gerencia pidió contra lo que existe

| Pedido (fuente) | Dónde está | Estado | Lo construido alrededor |
|---|---|---|---|
| Filtros que sirvan, Aplicar y "Ayer" a un clic (gerencia `lo-que-toca-hacer.md:23`; gerencia comercial P-4, P-5) | `components/filtros/`, ticket 500 | hecho | nada de más |
| Periodo y cohorte/SKU separados, fecha de primera venta (gerencia G-1, G-2) | ticket 377 | hecho | nada de más |
| Dinero en tres columnas (gerencia G-3) | `components/dashboard/dinero*.tsx`, tickets 369 y 380 | hecho | nada de más |
| Gráficas en cupos y plata, bloque fijo de objetivo mes y cohorte (gerencia G-6, G-7) | pestaña Objetivos (505), `lib/metas` | hecho | página Hoy construida y retirada (P-08) |
| ROAS por fecha de cita, agendas pendientes, ROAS proyectado (gerencia G-12) | `lib/pauta`, `api/cron/proyeccion-roas`, ADR 0126 | hecho | paso de confirmación sin uso (P-13) |
| PDF del reporte diario como fuente única (gerencia G-10) | ticket 373 | construido y retirado el 2-dic (D-7) | todo el bloque (P-08) |
| SKUs y qué compró cada persona (gerencia G-13) | `lib/deals` líneas, ADR 0137 y 0139 | hecho | nada de más |
| Seis tarjetas del Excel de gerencia comercial, tipo de cita, una cita no cambia de fecha | tickets 501 a 504, ADR 0145, 0146 | hecho | nada de más |
| Hub de todos los programas (desarrollo D-8) | `lib/hub-todos`, `app/(app)/hub` | hecho | nada de más |
| Juanito a las 7 con el cierre de ayer (gerencia comercial P-8) | `lib/cierre-de-ventas`, ticket 509 | lado CRM hecho, Juanito sin verificar | se sumó a cinco canales previos (P-09) |
| Semáforo de pauta por WhatsApp (gerencia, `docs/operations.md:139`) | `lib/semaforo`, `lib/reporte-whatsapp` | vivo, 2 programas activos | `lib/objetivos/semaforo.ts`, plan de inversión vacío (P-07) |
| Aviso de estudiante nuevo a CS (gerencia, ADR 0128) | `lib/avisos-cs` | vivo, 89 envíos | nada de más |
| Consultar cifras sin abrir la app (ADR 0119:15, sin transcripción de gerencia; sin fuente verificada de que él lo pidiera) | MCP de lectura | vivo, 1.473 llamadas de gerencia | 64 acciones de escritura casi sin uso (P-01) |
| Ventas de vuelta a Meta (operaciones y pauta A) | `lib/meta-capi` | vivo | sin dueño (P-14) |
| Contenido que vende (operaciones, plan de media) | cockpit | 16 tablas vacías | todo (P-02, P-03) |
| Cuadre con el Excel de Pauta y retiro (media B, ticket 418) | sin construir | `todo` sin fecha | nada |
| Usabilidad pesa tanto como los datos (gerencia, `lo-que-toca-hacer.md:29`) | regla UI/UX de AGENTS.md | aplicada en 500 a 510 | nada |

---

## 5. Qué está bien y no hay que tocar

- **El núcleo del Deal** (`lib/deals`, `moverEtapa`, líneas por SKU): lo usan 6 closers con 3.323 cambios en 30 días.
- **Deshacer** (ADR 0117): parecía sobre-ingeniería y no lo es: 32 reversiones, 28 hechas por closers.
- **El webhook que no pierde nada** (ADR 0058) y la recuperación del 12-nov: 38 aplicaciones rescatadas gracias a los sobres crudos.
- **Alertas técnicas al grupo Health** (ADR 0130): nacieron de una caída real.
- **El MCP de lectura**, sobre todo `consultar_datos` (145 llamadas): es la única capacidad que la pantalla no da.
- **Las reglas de las métricas** (ADR 0115, `docs/metricas.md`) y el registro tipado: sostienen la confianza que pidió gerencia (G-14).
- **TRM, retención, avisos a CS**: pequeños, pedidos o necesarios, y con uso.
- **La poda del Hub del 2-dic** (`docs/hub-simple.md`): es el modelo de lo que este informe propone, una métrica en un lugar y retirar lo que nadie usa.

---

## 6. Propuestas para AGENTS.md y docs/agents

### 6.1 Texto listo para pegar en `AGENTS.md` (Restricciones no-negociables)

```
- Todo módulo, tabla, pantalla, cron o herramienta MCP nuevo pasa la prueba de necesidad: quién lo pidió (cita), cuántos usuarios lo usarán, qué pantalla u objeto lo muestra y cómo se medirá su uso. Sin las cuatro respuestas, no se construye. (detalle: docs/agents/restricciones.md#prueba-de-necesidad)
- No existen dos módulos con nombres sinónimos (calls/llamadas, programa/programas, metas/objetivos); antes de crear una carpeta en lib/ se busca el sinónimo y se extiende el existente. (detalle: docs/agents/restricciones.md#sin-sinonimos)
- Lo que no tiene uso medido a los 30 días de entrar a producción se retira o se justifica por escrito. (detalle: docs/agents/restricciones.md#uso-medido)
```

### 6.2 Texto para `docs/agents/restricciones.md`

```
<a id="prueba-de-necesidad"></a>
- **Prueba de necesidad antes de construir (auditoría 9-dic, frente 3).** El ticket que crea un módulo de `lib/`, una
  tabla, una ruta, un cron, un endpoint de máquina o una herramienta o acción MCP responde en su encabezado:
  1. `pedido_por:` persona y cita (transcripción, reporte, mensaje). "Desarrollo" vale solo si dice qué problema de negocio resuelve.
  2. `usuarios:` cuántas personas y con qué rol.
  3. `pantalla:` el objeto donde vive (Programa, Deal, Lead, Perfil, Hub) o "ninguna" con su porqué.
  4. `medida_de_uso:` la consulta que dirá si se usa (filas, `mcp_llamadas`, `change_log.origen`, logs).
  El CRM lo usan entre 5 y 30 personas: una abstracción que solo paga con cientos de usuarios no entra.
<a id="sin-sinonimos"></a>
- **Sin módulos paralelos.** Antes de crear `lib/<x>/` se busca si existe `lib/<sinónimo>/` (singular y plural, español e
  inglés, "metas"/"objetivos"). Si existe, se extiende. Un módulo de menos de 100 líneas que solo carga datos para una
  ruta vive junto al dominio que consulta, no en una carpeta propia.
<a id="uso-medido"></a>
- **Uso medido o retiro.** A los 30 días de que algo entra a producción, el ticket de cierre anota su medida de uso. Una
  tabla en cero filas, un cron cuya salida nadie lee o una herramienta MCP sin llamadas se retira en el ticket siguiente
  o queda con una decisión escrita de desarrollo o gerencia y una fecha de revisión. Aplica al ADR 0131 a nivel de tabla, no solo
  de columna: el guardián `tests/columnas-sin-lector-guardian.test.ts` no ve tablas que se escriben y nadie llena.
<a id="mcp-escritura-por-uso"></a>
- **El MCP lee todo y escribe solo lo usado.** Una acción MCP nueva exige dos usos pedidos por alguien distinto del
  developer; la cobertura total de escrituras no es meta (enmienda al 0129, reemplazado por el ADR 0119, si desarrollo la acepta).
```

### 6.3 Reglas actuales incumplidas

| Regla | Dónde se incumple |
|---|---|
| Cada dato en su objeto, "lo que no se usa se quita" (`docs/agents/restricciones.md:263`) | cockpit (P-02), pasarela (P-04), recursos y plan de inversión vacíos (P-07), transcripts de Grain (P-03) |
| ADR 0115 N7, reemplazar es borrar (`docs/adr/0115-reglas-de-norte-de-las-metricas.md:31`) | rutas viejas (P-05), tabla `cuotas_pactadas` de un ADR retirado (P-07) |
| ADR 0131, lo que nadie lee se borra | `transcripciones_llamada` (P-03) |
| `docs/operations.md:373-376`, fecha de borrado 14-nov | P-05 |
| #fuentes-de-verdad y #sync-de-sheets-retirado (Sheets solo para traslado) | código de migración vivo tras terminarla (P-12) |

---

## 7. Backlog ordenado para sesiones futuras

| # | Título | Cierra | Archivos | Decisión previa | Hecho cuando |
|---|---|---|---|---|---|
| 1 | Borrar rutas de redirección vencidas | P-05 | `app/(app)/dashboard/**`, `app/(app)/p/[programa]/dashboard/**`, `app/(app)/p/[programa]/metas`, `app/(app)/mi-dia` | ninguna | `vercel logs` sin visitas en 7 días; rutas borradas; build y CI verdes |
| 2 | Marcar `lo-que-toca-hacer.md` como histórico | P-08 | `lo-que-toca-hacer.md`, `AGENTS.md` | ninguna | el archivo abre con "histórico, ver `docs/hub-simple.md`" |
| 3 | Pegar las reglas de prueba de necesidad, sin sinónimos y uso medido | P-08, P-10 | `AGENTS.md`, `docs/agents/restricciones.md` | Desarrollo acepta el texto de §6 | reglas en main |
| 4 | Apagar el cron de Grain y retirar `transcripciones_llamada` | P-03 | `vercel.json`, `app/api/cron/grain`, `lib/grain/transcripciones.ts`, migración | Desarrollo (plan de media) | cron fuera de `vercel.json`; tabla con DROP en dos tiempos; `sin-grain` y CSV siguen |
| 5 | Retirar la pasarela de pagos | P-04 | `lib/pagos/**`, `app/api/webhooks/pagos/**`, `lib/mcp/acciones/asignar-compra.ts`, alerta, tabla, `proxy.ts` | Gerencia: sin pasarela en Q1 | `grep -r "lib/pagos"` vacío; ruta pública fuera de la lista; CI verde |
| 6 | Congelar y recortar las acciones MCP | P-01 | `lib/mcp/acciones/**`, guardián de cobertura, `docs/mcp.md`, ADR 0119 | Desarrollo enmienda el 0129, reemplazado por el ADR 0119 | ACCIONES con solo las usadas en 60 días según `change_log.origen='mcp'`; guardián de cobertura retirado |
| 7 | Decidir el cockpit de media | P-02 | `lib/db/schema.ts:1788-2238`, `lib/media`, `components/media`, tickets 322 a 338 | Desarrollo con visto bueno de gerencia | o retirado (DROP en dos tiempos y tickets descartados) o con dueño y fecha escritos en el ticket 322 |
| 8 | Preguntar por recursos y plan de inversión; retirar cuotas y enlaces de pago | P-07 | `lib/db/schema.ts:1263,2239,2287,2585`, pantallas | Gerencia, media B | cada tabla con filas en enero o retirada |
| 9 | Inventario de mensajes de Juanito con gerencia y gerencia comercial | P-09 | `lib/reporte-whatsapp`, `lib/semaforo`, `lib/avisos-cs`, `lib/pendientes-de-closer`, `lib/cierre-de-ventas` | Gerencia y gerencia comercial | lista escrita de qué se queda; lo que no, apagado |
| 10 | Documentar `pg_cron` de Meta CAPI y nombrar dueño | P-14 | `docs/operations.md` | Gerencia con Pauta | `operations.md` lista los jobs de `cron.job`; dueño nombrado o CAPI apagado |
| 11 | Llevar nerd-stats a Ajustes › Salud | P-11 | `app/(app)/nerd-stats/**`, `app/(app)/ajustes/salud` | Gerencia: quién administra desde enero | ruta `/nerd-stats` borrada; lo útil visible para gerencia |
| 12 | Retirar la migración desde Sheets | P-12 | `lib/migracion`, `lib/sheets`, `ajustes/migracion`, scripts | Desarrollo (082), media B (418) | 082 y 418 cerrados; módulos borrados; CI verde |
| 13 | Medir novedades de Calendly tras el 537 | P-06 | `lib/notificaciones-calendly` | fecha de desarrollo | `leida_en` medido a las dos semanas; módulo se queda o sale |
| 14 | Renombrar y fusionar módulos sinónimos | P-10 | `lib/metas`, `lib/objetivos`, `lib/calls`, `lib/llamadas`, `lib/programa`, `lib/programas`, `lib/cohortes-por-defecto.ts` | ninguna | sin pares sinónimos en `ls lib`; typecheck y CI verdes |

---

## 8. Para otros frentes

- **Frente 1 (arquitectura):** patrón `lib/<ruta>/cargar-datos.ts` que crea carpetas de 6 a 30 líneas por pantalla
  (`lib/calls/cargar-datos.ts`, `lib/inbox/cargar-datos.ts`, `lib/recursos/redireccion/cargar-datos.ts`,
  `lib/nerd-stats/cargar-datos.ts`, `lib/hub-programa/lista/cargar-datos.ts`). El secreto de todas las máquinas vive en
  `lib/semaforo/secreto.ts:7-19`. `lib/queries` tiene 23.410 líneas en 100 archivos.
- **Frente 2 (código muerto o duplicado):** `cuotas_pactadas` (`lib/db/schema.ts:1263`) solo la lee
  `lib/migracion/deshacer.ts`. `components/dashboard/configuracion-hoy.tsx` (197 líneas) sobrevive al retiro de Hoy
  (ticket 506): verificar que su contenido siga vigente. `docs/operations.md:377` dice que `lib/abonos/plataforma.ts`
  está muerto y lo importan `lib/deals/abonos.ts:11` y `lib/deals/venta-de-la-pasarela.ts:7`.
- **Frente 4 (docs y proceso):** `docs/agents/handoff.md` tiene 6.184 líneas; `docs/mcp.md` + `docs/mcp-matriz-rol-tool.md`
  suman 760; `lo-que-toca-hacer.md` está desactualizado (P-08); `docs/operations.md` no documenta los jobs de `pg_cron`
  (P-14). Cifras de ADR y tickets en P-15.
