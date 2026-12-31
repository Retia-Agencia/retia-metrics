# El cockpit por dentro y cómo entra al CRM

Leído el 24-dic-2026 en código, sin tocar bases ni servicios. Cockpit en `bb9bb10` (21-dic), CRM en `18a4837f`. Las cifras de
volumen son las del 29-oct y el 8-dic ya anotadas en los docs; hoy no se volvieron a medir. Lo que es idea y no hecho dice **(propuesta)**.
Quién hace cada rebanada y cuándo: [`plan-de-ataque.md`](./plan-de-ataque.md), que manda si algo de §6 choca.

**Rutas abreviadas.** `CK/` = repo `pipeline-creacion-contenido`. `D/` = `CK/apps/dashboard`. `Z/` = `D/app/[cliente]/[pipeline]/(zonas)`.
`WF/` = `CK/Workflows`. Sin prefijo = este repo.

## 1. Resumen
1. El cockpit busca videos virales de otros, deja que media los califique, los transcribe, los agrupa y les saca un guion limpio.
2. Tiene tres piezas: una app Next.js, una base Postgres propia y workflows de n8n que hacen la búsqueda pesada.
3. **Se migra:** transcribir, colecciones, guiones limpios, grabados, históricos, voces y proyectos, referentes, sugeridos, Feed y descartes.
4. **Se queda:** el motor en n8n (ADR 0111), LinkedIn, Substack, los otros clientes y los usuarios del cockpit.
5. **Ya hecho:** 16 tablas en producción, vacías el 8-dic (migración 0108, `lib/db/schema.ts:2004-2301`) y el script de traslado con ensayo y deshacer
   (`lib/migracion/cockpit/`).
6. **No hecho:** ninguna pantalla, ninguna ruta para n8n (`lib/media/motor.ts` no existe) y ningún dato trasladado.
7. **Un guion por video ya existe en la base.** El archivo de 40 nace solo al descargar (§3.3).
8. El traslado, tal como está, **pierde los criterios y el perfil de limpieza de cada voz** (§5.2) y no sirve para mudar por bloques (§5.3).
9. Repuntar n8n es más grande de lo que dice el 323: son 36 nodos que hablan directo con la base, no una sola URL (§2.3).
10. Dos personas pueden ir en paralelo si acuerdan primero una sola cosa: qué tabla guarda «el guion» (§6.1).

## 2. Mapa de arquitectura
### 2.1 La app
Next 16.2, React 19, supabase-js, sin SDK de Anthropic. Tres capas: `D/domain/` (reglas puras, sin base, con tests), `D/lib/` (base y
servicios) y `Z/` (pantallas y acciones). Cada acción recibe la ruta del cliente y llama `exigirTenant`; toda lectura pasa por
`scoped(ctx)` (`D/lib/supabase/scoped.ts`), que filtra por cliente o instancia.

| Pantalla | Qué hace | Tablas (L lee, E escribe) | Acciones | Líneas |
|---|---|---|---|---|
| `transcribir` | Pegar links, ver la cola, reintentar, marcar grabado | LE `transcripciones`, `tandas`, `grabados`, `processed_items`; E `runs`, `outputs`; L `videos_meta` | `Z/transcribir/actions.ts`: `pegarEnlaces`:47, `revisarPegote`:128, `reintentarTranscripcion`:240, `marcarComoGrabada`:293, `abandonarTranscripcion`:326, `procesarPendientes`:360 | page 187, actions 497, tanda 324 |
| `curar/colecciones` | Agrupar videos, limpiar guiones, descargar | LE `colecciones`, `colecciones_videos`, `guiones_limpios`, `videos_meta`, `grabados`; L `transcripciones`, `candidatos`, `outputs`, `voces`; E `candidatos` (agrupar aprueba, :265) | `Z/curar/colecciones/actions.ts`: `agregarPegados`:149, `identificarFaltantes`:384, `limpiarFaltantes`:696, `relimpiarViejos`:714, `descargar`:771, `linksDeVideo`:848 | actions 966, detalle 800 |
| `curar/feed` | Calificar lo que trajo el motor | LE `candidatos`; L `runs`, `etiquetas_rendimiento` | `Z/curar/feed/actions.ts`: `calificarCandidato`:40, `calificarSeleccion`:78, `guardarNotasCandidato`:119 | mazo 478, detalle 265, actions 204 |
| `curar/historicos` | Buscar en lo ya calificado, marcar grabado, exportar | L `outputs`, `processed_items`; LE `grabados` | `marcarGrabado`:45, `verGuion`:154, `exportar`:229 | lista 942, actions 286 |
| `curar/voces` | Voces (creadores) y sus proyectos: criterios, perfil, cuántos pedir | LE `voces`, `proyectos` | `guardarVoz`:55, `guardarProyecto`:119 | formularios 611, pantalla 310, actions 274 |
| `curar/referentes` | Cuentas que se vigilan | LE `referentes`, `referentes_proyectos`; L `v_salud_referentes` | `guardar`:44, `crear`:87, `borrar`:120 | pantalla 483, actions 152 |
| `curar/sugeridos` | Aprobar cuentas propuestas | LE `referentes_propuestos` y su puente; E `referentes` | `aprobar`:31, `descartar`:88 | tarjeta 213, actions 104 |
| `curar/descartes` | Auditar lo que la IA rechazó | LE `descartes` | `auditarDescarte`:25 | lista 226, page 87 |
| `operar` | Disparar motor, búsqueda y archivado; ver costo y saldo | L `runs`, `voces`, `proyectos`, `referentes`, `ajustes`, vistas de marca de agua; E `eventos` | `Z/operar/actions.ts`: `correrAhora`:84, `queCostariaCorrer`:176, `buscarAhora`:222, `archivarAhora`:296 | page 352, actions 336 |
| `operar/corridas` | Qué hizo cada corrida, explicado con IA | L `runs`, `candidatos` | `explicarConIA`:62 | pantalla 453 |
| `entender` | Calidad, costos y actividad | L vistas `v_*`, `eventos` | `cargarMasEventos`:18 | secciones 556, page 210 |
| `ajustes/*` | Perillas del motor, equipo, etiquetas | LE `ajustes`, `usuarios_clientes`, `etiquetas_rendimiento` | guardar, invitar, crear etiqueta | 53 a 233 cada una |

**Endpoints:** `api/engine/run-plan` (la configuración de una corrida, con header secreto), `api/engine/instancias` (a quién correr),
`api/video` (pasa el mp4 al navegador, 60 s) y `api/miniatura` (guarda la portada en un bucket con URL pública, `route.ts:22,42`). Los dos
últimos exigen sesión solo por `D/proxy.ts:34-48`; no la revisan adentro.
### 2.2 La base
**Contenido** (esquema `app`): `voces`, `proyectos`, `referentes`, `referentes_propuestos` y puentes, `candidatos`, `descartes`, `tandas`,
`transcripciones`, `guiones_limpios`, `colecciones`, `colecciones_videos`, `videos_meta`, `grabados`. **Operación:** `ajustes`,
`etiquetas_rendimiento`, `eventos`, `tarifas`, `pool_crudo`, `agentes*`, `virlo_corridas`. **Registro** (`public`): `clients`, `instances`,
`workflows`, `runs`, `outputs` (el histórico) y `processed_items` (qué ya se vio, para no repagar).

| Lógica que vive en SQL | Qué resuelve | Fuente |
|---|---|---|
| `app.cache_transcripts` | El motor pregunta qué ya se transcribió antes de pagar | `CK/core/schema/040_cache_modo.sql:46` |
| `outputs.video_key` y `app.clave_de_url` | La llave real del video dentro del histórico | `049_outputs_video_key.sql:83` |
| `v_senal_seleccion` | Qué tema y referente gusta; la leen el motor y el buscador | `003_seleccion_e_historico.sql:70` |
| `v_watermark_referentes`, `v_ritmo_referentes`, `v_remedir_candidatos` | Desde cuándo comprarle a cada cuenta y qué volver a medir | `044_pool_crudo.sql:173`; `D/lib/marca-de-agua.ts:29-33` |
| `v_salud_referentes`, `v_tandas` | Salud de cada cuenta, conteo de cada tanda | `009:67`, `027` |
### 2.3 Los workflows de n8n
Estado según los manifiestos (medido el 6-ago). El estado en vivo de hoy queda **sin verificar**. Nodos contados en cada `workflow.json`.

| Workflow | Lo dispara | Lee y escribe | Servicios | Nodos (a la base) |
|---|---|---|---|---|
| `short-form-content` (motor) | Lunes 8:00 por el dispatcher, o el botón | `run-plan`; L `processed_items`, `candidatos`, `v_senal_seleccion`, `runs`, `cache_transcripts`; E `pool_crudo`, `candidatos`, `descartes`, `transcripciones`, `processed_items`, `runs` | Apify (Instagram y TikTok), Supadata, Anthropic | 49 (20) |
| `archivado` | Domingo 18:00 por el dispatcher, o el botón | `run-plan` completo; LE y borra `candidatos`; E `outputs`, `proyectos.criterios_aprendidos`, `runs` | Anthropic | 17 (8) |
| `descubrimiento-referentes` | El botón | `run-plan` completo; LE `referentes_propuestos`; L `v_senal_seleccion`; E puente y `runs` | Apify, Anthropic | 22 (7) |
| `dispatcher` | Dos crons | `instancias` por la app | ninguno | 8 (0) |
| `registro-fallos` | Error de cualquiera | E `runs` | ninguno | 3 (1) |

**36 nodos escriben o leen la base directo por PostgREST.** La app solo les da la configuración (`CK/core/contracts/run-plan.md`).
### 2.4 Llamadas a modelos
| Para qué | Modelo | Dónde vive el texto |
|---|---|---|
| Limpiar el guion | `claude-haiku-4-5` (`D/lib/limpiar.ts:11`) | `D/domain/limpieza.ts:18` más el perfil de la voz (`armarPrompt`:81) |
| Traducir lo que se pega a mano | `claude-haiku-4-5` (`D/lib/transcribir.ts:152`) | El mismo archivo |
| Explicar una corrida | `claude-opus-5` (`D/lib/ia.ts:57`) | `D/lib/ia.ts:60` |
| Colador, juez de relevancia, traducción y candidato del motor | `claude-haiku-4-5` | `WF/workflow-short-form-content/workflow.json:379,571,557,585` |
| Aprender criterios de lo calificado | `claude-haiku-4-5` | `WF/workflow-archivado/workflow.json:437` |
| Evaluar cuentas propuestas | `claude-haiku-4-5` | `WF/workflow-descubrimiento-referentes/workflow.json:325,389` |

Los prompts del cockpit están en voseo; el de limpieza pide que la salida no lo tenga (`D/domain/limpieza.ts:48`). Al portar se reescriben en tuteo.
### 2.5 Variables (solo nombres, `D/.env.example`)
- **Al CRM con transcribir y guiones:** `SUPADATA_API_KEY`, `ANTHROPIC_API_KEY`, `APIFY_TOKEN`.
- **Al CRM con la fachada:** `MOTOR_WEBHOOK_URL`, `MOTOR_WEBHOOK_HEADER_NOMBRE` y `_VALOR`, los tres `DESCUBRIMIENTO_WEBHOOK_*`,
  `ARCHIVADO_WEBHOOK_URL`, `RUN_PLAN_HEADER_NOMBRE` y `_VALOR`. Solo si se porta Corridas: `N8N_BASE_URL` y los tres `N8N_WF_*`.
- **Mueren:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE`.
- En n8n las llaves van pegadas dentro de nodos de código (el repo trae el marcador `<ANTHROPIC_API_KEY>`): rotarlas es nodo por nodo.

## 3. Los dos flujos
### 3.1 Búsqueda de contenido
1. Media define voz, proyectos y criterios (`curar/voces`) y las cuentas a vigilar (`curar/referentes`).
2. El motor pide el plan, compra videos recientes en Apify, guarda todo en `pool_crudo` y filtra: colador sobre el texto del post, piso de
   vistas y puntaje, transcripción, traducción y juez estricto. Lo rechazado va a `descartes`; lo que pasa queda `nuevo` en `candidatos` (el Feed).
3. Media califica: 🔥 y 👍 son «aprobado», 👎 es «descartado» (`D/domain/feed.ts:19,36`).
4. **El archivado cierra el ciclo:** pasa lo calificado a `outputs`, lo borra de `candidatos`, resume qué gustó y qué no en
   `proyectos.criterios_aprendidos`, y borra lo que lleva más de 20 días sin calificar (`WF/workflow-archivado/workflow.json:189,288,339,395,437`).
5. La corrida siguiente lee esos criterios. **Sin archivado no hay aprendizaje.**
### 3.2 Manejo de reels
1. Media pega links. `revisarPegote` avisa qué ya se vio, se transcribió o se grabó antes de pagar (`Z/transcribir/actions.ts:128`).
2. Cada pegada es una **tanda**. Los videos quedan `pendiente`.
3. **El navegador empuja la cola:** `Z/transcribir/procesador.tsx:24-30` llama `procesarPendientes` hasta que no quede nada. Con la pestaña
   cerrada, la cola se detiene.
4. Por video: Supadata, traducción si no está en español, guardar, y anotar en `processed_items` y `outputs`.
5. Se agrupan en una **colección** (agregar aprueba lo que no estaba calificado) y un botón limpia los guiones uno por uno, con el perfil de la voz.
6. Se descarga Word o Excel, se graba, y alguien marca grabado (presencia de fila en `grabados`).
### 3.3 Dónde nace «un documento con 40 guiones»
**No está en los datos.** `guiones_limpios` ya guarda una fila por video, allá y acá (`lib/db/schema.ts:2218-2232`). El archivo único se arma
al final: `descargar` devuelve la lista (`Z/curar/colecciones/actions.ts:771`), `documentoDeGuiones` la pega numerada
(`D/domain/formatos/docx.ts:63`) y el navegador baja un solo `.docx` (`Z/curar/colecciones/[id]/detalle.tsx:265-280`).

Para tener un guion por video:
1. **Una pantalla por guion** con su enlace propio, su referente y su texto. La descarga conjunta queda opcional o se retira.
2. **Una tabla para el guion que se graba (propuesta: `guiones`), aparte de `guiones_limpios`.** Ese limpio se sobrescribe al rehacerlo
   (`D/lib/guiones-limpios.ts:155-169`) y lo que ya se llevó a grabar no puede cambiar solo. Además admite uno por video, y un mismo cuerpo
   puede salir orgánico y de venta o grabarlo dos creadores. Y hay guiones que no vienen de un video (tickets 329 a 332).
3. **Lo que le falta al modelo:** creador dueño, texto editable, video de origen opcional, grabación a la que va, y si no se grabó, por qué (579).
   La pieza apunta a su guion (333). «Guionado» se deriva de que exista y no tenga grabación confirmada (ADR 0164, punto 1).

## 4. Tabla de migración
Ruta base **(propuesta)**: `app/(app)/media/guiones/`, como rutas propias y no como pestañas de `/media` (razón en §5.5). Módulos en
`lib/media/`, con la matriz de `docs/agents/restricciones.md:306-318`: reglas y escrituras en `lib/media/`, configurables en `lib/catalogo/`,
lecturas compartidas en `lib/queries/`, y un `cargar-datos` por pantalla.

| Origen | Destino en el CRM | Tablas | Ticket | Tamaño y por qué | Depende de |
|---|---|---|---|---|---|
| `transcribir` | `guiones/transcribir`, `lib/media/transcribir.ts`, `cola-de-transcripcion.ts` | Hay `tandas`, `transcripciones`. Falta autor de la tanda | [584](../tasks/584-transcribir-en-el-crm.md) | **L**: cola, dos servicios de pago y tarea larga | R0 |
| `colecciones`, limpios y descarga | `guiones` (índice), `guiones/[id]`, `lib/media/colecciones.ts`, `limpiar-guion.ts` | Hay `colecciones`, `colecciones_videos`, `guiones_limpios`, `videos_referentes`. Falta `guiones` y el perfil por creador | 325 | **L**: 966 líneas de acciones y es donde cambia el producto | R0, transcripciones trasladadas |
| Marcar grabado (3 pantallas) | Se absorbe en Grabaciones | Hay `videos_grabados` | 579 | **S**: es una marca; lo nuevo es del 579 | `guiones` |
| `historicos` | `guiones/buscar`, `lib/queries/calificaciones.ts` | Hay `calificaciones`. Falta `red` y la llave del video | **Ninguno** | **M**: la lista de 942 líneas se reemplaza por la barra de lista del CRM | R0 |
| `voces` y proyectos | Ficha del creador y sus temáticas, `lib/catalogo/tematicas.ts` | Hay `creadores`, `tematicas`. Faltan criterios, perfil y «se busca para él» en `creadores` | **Ninguno** | **M**: dos formularios por el molde | R0 |
| `feed` | `guiones/referentes`, `lib/media/candidatos.ts` | Hay `candidatos`. Falta `red` y etiquetas de rendimiento | 324 | **M**: el mazo se adapta; se suma video con sonido | Fachada |
| `referentes`, `sugeridos`, `descartes` | Misma pestaña, `lib/catalogo/referentes.ts` | Hay las 5 tablas. Falta salud (consulta) | 324 | **M**: dos listas y un formulario; descartes como filtro, si se usa | Fachada, voces |
| `operar`: tres botones | Un botón en referentes, `lib/media/motor.ts` | Falta dónde anotar corridas | 323 (parcial) | **M**: el costo previo depende de `pool_crudo` y ajustes | Fachada |
| `corridas`, `entender`, `ajustes/motor`, `rendimiento` | No portar de entrada **(propuesta)** | Sin tabla | **Ninguno** | **L** si se portan todas; nadie las pidió por escrito | Que media diga si las usa (336, pregunta 13) |
| `api/video`, `api/miniatura` | Rutas con sesión y rol, `lib/media/` | Almacén privado de `lib/archivos/` | 324 | **S**: conservar la lista de dominios de `D/domain/cdn.ts` | nada |

`ajustes/equipo` no se porta: los accesos viven en `/ajustes/usuarios`.

**Se copia casi igual** (puro, sin base, con test propio): `D/domain/enlace.ts` 256, `limpieza.ts` 165, `video.ts` 178, `tanda.ts` 66,
`repetidos.ts` 102, `colecciones.ts` 174, `cdn.ts` 69, `grabados.ts` 257, `referentes.ts` 229, `run-plan.ts` 232, `marca-de-agua.ts` 144 y
`formatos/` si queda la descarga. Cambian nombres (`plataforma` a `red`), textos a tuteo y los tests a vitest; cada test pasa el filtro de
`docs/agents/tests.md`.

**Se reescribe:** todo `D/lib/` (de supabase-js a drizzle), todas las acciones (de `exigirTenant` a guarda de rol) y la interfaz, porque el cockpit
usa radix y el CRM `@base-ui/react` (`package.json:47`).

## 5. Diferencias que rompen
### 5.1 Acceso a datos
- **Consultas:** de supabase-js con RLS a drizzle en servidor. Cada acción usa `requireRole("media", "gerente")` y el alcance por programa,
  como `app/(app)/media/acciones.ts:53`.
- **Clientes:** cliente e instancia desaparecen. La frontera es el programa del creador, y lo que no tiene creador necesita una regla de quién lo ve.
- **Tope de 1.000 filas:** es de PostgREST y corta en silencio. En el CRM no existe: se pagina de verdad y no se copia `leerTodo`.

**Dos lecturas del cockpit ya pueden venir cortadas.** `leerColecciones` cuenta los videos sin paginar (`D/lib/colecciones.ts:51-56`) y el 8-dic había
1.270. `leerCrudo` busca en `outputs` sin orden ni página (`D/lib/guiones.ts:80`); el 8-dic había 868 calificados, más las transcripciones
que también caen ahí. Si alguien compara conteos entre las dos apps, el del CRM puede ser el correcto.
### 5.2 Columnas
Se comparó `CK/core/schema` contra `lib/db/schema.ts`. Después del 29-oct hay **una sola** migración nueva en el cockpit: la 049
(`outputs.video_key`, 10-nov). Las demás brechas son omisiones de la 0108 o del importador:

| Falta | Dónde | Consecuencia |
|---|---|---|
| Criterios, descripción, perfil de limpieza y «activo en la búsqueda» de la voz | `creadores` (`schema.ts:1930-1945`). El importador solo pasa nombre y slug (`importar.ts:174`) | No se puede armar el plan del motor, y todo limpio hecho con perfil sale como desactualizado |
| `perfil_limpieza` está en `tematicas` (`schema.ts:2018`) y nadie lo llena (`importar.ts:187-208`) | En el cockpit es de la voz (`032_guiones_limpios.sql:106`) | Moverla a `creadores` y borrar la de `tematicas` |
| La llave real del video en `calificaciones` | `importar.ts:422` copia `outputs.external_id`, que ahí es el **id del candidato** (`D/lib/guiones.ts:76-79`) | El histórico no cruza con guiones, colecciones ni grabados. Se arregla leyendo `video_key`: el extractor ya la trae (`extraer.ts:74`) |
| `red` en `candidatos`, `calificaciones` y `descartes` | `schema.ts:2085-2183` | El único de `candidatos` es solo por `external_id` |
| Autor de tanda, colección y guion limpio | `schema.ts:2188,2218,2238` | La tanda no dice quién la pegó. Para lo viejo no hay usuario equivalente |
| Etiquetas de rendimiento | Sin tabla | El Feed pierde «muy bueno / bueno / medio» |
| `CHECK` de estados e índice de la cola | 0108 | Un estado mal escrito entra sin avisar |
### 5.3 El traslado
- **Va todo junto**, en una transacción. El plan pide mudar por bloque (`docs/media/plan-parrilla-y-cockpit.md`, «Cómo se muda»): hay que partirlo.
- **Inserta y no actualiza** (`importar.ts:121-128`). Una transcripción que pasó de `pendiente` a `listo` no se refresca.
- **Choca con lo creado en el CRM:** el insert no tolera repetidos (`importar.ts:126`) y `transcripciones` es única por video. Si media ya transcribió
  ese video acá, falla la corrida completa.
- Las colecciones llegan sin creador: el cockpit no lo sabe. Alguien asigna unas 20 a mano.
- `processed_items` no se traslada: se pierde la memoria de qué ya vio el motor, y con ella parte del aviso de `revisarPegote`.
### 5.4 Tareas largas
- **Transcribir:** 8 a la vez, pasadas de 45 s, lotes de 64 (`Z/transcribir/actions.ts:355-357`), con `maxDuration = 60`. Un video puede tardar más que
  la pasada: el tiempo de espera es de 90 s (`D/lib/transcribir.ts:31`) y se midieron 9, 13 y 91 s. El texto se corta en 6.000 caracteres (:15).
- **El reclamo evita pagar doble:** dura 3 minutos y reusa `procesado_en` (`D/lib/transcripciones.ts:194,222`). Copiarlo.
- **En el CRM el tope por defecto es 30 s** (`app/layout.tsx:9`). Las acciones heredan el de su página, así que cada página larga declara el suyo.
  Los crons del CRM usan 300 (`app/api/cron/pauta/route.ts:10`).
- **(propuesta)** Que el servidor empuje la cola: `after()` al pegar, más un cron que recoja lo que quedó. Así se puede cerrar la pestaña.
- **Identificar con Apify:** unos 45 s aun con dos links y solo Instagram (`Z/curar/colecciones/actions.ts:139-143`). El link del mp4 vence en unas 38 h (:842).
- **El motor no cabe en una función:** una corrida duró 33 minutos (nota en `WF/workflow-short-form-content/workflow.json:582`). Se queda en n8n.
### 5.5 Reglas del CRM que cambian el diseño
- **`/media` tiene tope de 3 consultas** (`tests/consultas-por-pagina.test.ts:193`) y `cargarDatosDeMedia` corre todo en cada pestaña
  (`lib/media/cargar-datos.ts:18-76`). Meter el cockpit como pestañas rompe el tope y pone a dos personas en el mismo archivo.
- **Cada acción nueva** se clasifica en `lib/mcp/cobertura.ts:32` y cada columna que pase a usarse sale de `SIN_USO` en `lib/crm/columnas.ts:723`.
- **No hay guía de Claude para media** en `docs/manuales/`. La primera capacidad que se exponga la crea.
- **Prueba de necesidad** (`docs/agents/restricciones.md:289`): cada tabla, ruta y cron dice quién lo pidió, cuántos lo usan, dónde se ve y cómo se mide.
### 5.6 Contratos de n8n
- `run-plan` va en versión 2: `{id, fields}` con `voces`, `proyectos`, `referentes`, `ajustes`, `remedir` y `marca_de_agua`. Si no responde 200,
  la corrida se aborta. Conservar la forma evita tocar los nodos que la leen.
- **Las perillas y la marca de agua no tienen casa en el CRM.** `run-plan` las lee de `ajustes` y de vistas sobre `pool_crudo`.
- **Rutas mínimas de la fachada:** plan, instancias, señal de selección, caché de transcripciones, ya vistos, candidatos, descartes,
  transcripciones, propuestos, histórico con criterios aprendidos, y corridas.
- **`pool_crudo` (35.871 filas el 29-oct) y `runs` pueden quedarse en la base del cockpit (propuesta)**, pero entonces esa base no se apaga y el 327 cambia.

## 6. Orden de migración
### 6.1 Antes de repartir
**El contrato común es la tabla `guiones`** (§3.3): la escribe Guiones, la lleva Grabaciones y la muestra la pieza. Se acuerda y entra a main en
un PR solo de esquema. Sin eso, 333 y 325 inventan cada uno su guion.
### 6.2 Rebanadas
| # | Qué entra | Sirve sola porque | Corte | Vuelta atrás |
|---|---|---|---|---|
| **R0** | Migración que corrige §5.2, tabla `guiones`, importador por bloques, con actualización y `video_key` | Nada visible; las tablas siguen vacías | Ninguno | Migración inversa: no hay datos |
| **R1** | Transcribir y tandas | Media pega y lee guiones en el CRM | Trasladar tandas y transcripciones; el cockpit deja de aceptar links | Reabrir allá; lo nuevo se vuelve a pegar |
| **R2** | Colecciones, limpieza, perfil del creador y un guion por video | De una colección salen guiones sueltos | Trasladar voces, temáticas, colecciones, limpios, metadatos, grabados y calificaciones | Reabrir colecciones; deshacer por bloque (hoy deshace todo; se parte en R0) |
| **R3** | Buscar en lo calificado, solo lectura | Reusa guiones viejos | Ninguno: copia que se refresca | Quitar la ruta |
| **R4** | Fachada, Feed, referentes, sugeridos y archivado | La búsqueda completa vive en el CRM | Un día: delta, repuntar n8n, corrida comparada | Restaurar los workflows y pasar a mano lo calificado ese día; por eso el cockpit no se borra |
| **R5** | Apagar (327) | | Dos semanas sin uso | El respaldo |

- **R4 no se parte por workflow.** Si el motor escribe en el CRM y el archivado lee del cockpit, lo calificado no se archiva ni enseña.
- **Entre R1 y R4 el motor no sabe qué se transcribió en el CRM** y puede traerlo y pagarlo otra vez. Recomiendo aceptarlo: hubo 238
  transcripciones y 9 candidatos en 30 días. El costo exacto queda **sin verificar**.
- **Entre R2 y R4 el Feed sigue allá:** a una colección del CRM se le agregan videos pegando el link.
- **«No gustó» no se arregla con la lista de vistos.** El motor ya no repite el mismo video. Lo que falta es que el rechazo enseñe: entra como ejemplo
  negativo de «Destilar criterios» (`WF/workflow-archivado/workflow.json:437`), no solo en la configuración, como dice el 323.
### 6.3 Dos personas a la vez
El reparto está en [`plan-de-ataque.md`](./plan-de-ataque.md). Los archivos nuevos del cockpit viven en `lib/media/`,
`components/media/guiones/` y `app/(app)/media/guiones/`. «Persona 1» es quien lleva la pieza y «Persona 2», quien lleva el cockpit.

| Archivo compartido | Riesgo | Cómo evitarlo |
|---|---|---|
| `lib/db/schema.ts` (3.344 líneas) y `drizzle/` (la siguiente es la 0201) | **Alto:** dos migraciones con el mismo número | Una migración en vuelo a la vez; se avisa y se numera al mergear |
| `app/(app)/media/page.tsx`, `lib/media/pestanas.ts`, `cargar-datos.ts` | **Alto** | Son de Persona 1. Persona 2 usa rutas propias y pide solo un enlace |
| `app/(app)/media/acciones.ts` | Medio | Persona 2 crea `media/guiones/acciones.ts` |
| `lib/mcp/cobertura.ts`, `lib/crm/columnas.ts`, `docs/mcp.md` | Medio: ambos agregan líneas | PR cortos, rebase diario |
| `tests/consultas-por-pagina.test.ts`, `tests/paginas.test.ts` (2.127 líneas) | Medio | Cada uno agrega su bloque al lado del suyo |
| `lib/auth/roles.ts`, `lib/nav.ts`, `tests/roles.test.ts` | Alto en el 580 | Solo Persona 1. Persona 2 usa `trabajaContenido` tal como está (`roles.ts:443`) y es la única que toca `proxy.ts`, en R4 |

## 7. Riesgos, dudas y contradicciones
### 7.1 Contradicciones entre docs y código
1. **El orden de los tickets va al revés del uso.** 325 depende de 324 y 324 de 323 (encabezados en `docs/tasks/`), pero el plan pone transcribir y
   guiones primero y lo de calificar al final (`docs/media/plan-parrilla-y-cockpit.md`, «Cómo se muda»). Propuesta: 325 deja de depender de 324.
2. **Transcribir no tenía ticket**, y es lo que más se usa: ya es el 584. Históricos, voces y proyectos, corridas, entender y ajustes siguen sin uno.
3. **`norte.md` §9 deja el cockpit de séptimo**, pero el 333 y el 579 necesitan el guion, que vive en el cockpit (paso 1 del ciclo, §2).
4. **El 323 nombra motor y descubrimiento, no el archivado.** El 324 exige que la calificación «llegue al aprendizaje», y eso ocurre en el archivado.
5. **Calificar:** el 324 dice fuego, producción dispendiosa y no sirve; el código dice 🔥, 👍 y 👎, y 👍 es aprobado (`D/domain/feed.ts:19-38`).
6. **Secretos:** ADR 0111:37 deja las llaves en n8n; su enmienda (:45) las trae también al CRM. Vale la enmienda.
7. **Tamaño del motor:** el ADR 0111:30 dice 36 nodos, su manifiesto 34 y el archivo tiene 49.
8. **Descubrimiento:** su manifiesto anuncia cron los lunes a las 9 y credencial de Airtable (`workflow.yaml:21,65,87`); el archivo no tiene cron y escribe en Postgres.
9. **«El motor se queda en n8n» ya no es toda la búsqueda.** El cockpit declaró máxima prioridad a Virlo, un buscador por tema que corre en la app
   (`CK/docs/virlo/07-refactor-tickets.md:3`). Apify y n8n siguen vigilando cuentas (ADR-103 del cockpit).
### 7.2 Riesgos
- **El cockpit sigue cambiando.** El último commit de código es del 21-dic. Si se construyen las pantallas de Virlo allá, se hacen dos veces.
  **Decidir antes de R1:** congelar pantallas nuevas en el cockpit, o llevar Virlo directo al CRM.
- **Llaves en dos lugares:** desde R1 el CRM y n8n gastan de Supadata y Anthropic. Hace falta mirar el saldo en un solo sitio.
- **Repo público:** ni prompts con nombres de clientes ni ids de proyecto.
### 7.3 Dudas abiertas
1. ¿Virlo se construye en el cockpit o en el CRM? Desarrollo y gerencia comercial. Frena R1 y R4.
2. ¿Un cuerpo con dos finales es un guion o dos? (pregunta 8 del 336) Coordinación de media. Frena la tabla `guiones`.
3. ¿Quién ve un guion o una colección sin creador? Desarrollo. Frena R2.
4. ¿Qué pantallas usan de verdad? (pregunta 13 del 336) Coordinación de media. Frena R4 y qué se retira.
5. ¿`pool_crudo` y `runs` se quedan en la base vieja? Desarrollo. Frena R4 y el 327.
6. ¿Qué workflows están activos hoy en n8n? **Sin verificar.** Quien tenga acceso. Frena R4.
