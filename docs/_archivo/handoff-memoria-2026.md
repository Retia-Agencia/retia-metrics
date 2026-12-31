# Handoff: memoria de sesiones y roadmap, hasta el 9-dic-2026

Salió de `docs/agents/handoff.md` el 9-dic-2026, sin cambios de texto. Es historia: lo vigente está en `docs/agents/handoff.md`,
los tickets y los ADR.

## Memory

### 9-dic (tarde, 3) · Auditoría, paso 3 hecho: las capas tienen lint (sesión de desarrollo)
- **Qué cambió:** `eslint.config.mjs` prohíbe `lib` → `components`/`app`, la base en `components`, `drizzle-orm` en `app`, ciclos e
  `import()` en `lib/deals`, y archivos nuevos en la raíz de `lib/`. Hay 46 archivos exentos, cada uno con el hallazgo que lo cierra.
- **Verificado:** lint sin errores, cada regla cae con una fuente sintética y ninguna excepción sobra (sin ella, su archivo falla).
- **Paso 6 a medias:** la lista de decisiones está en `docs/auditoria-2026-12-09/05-decisiones.md`; faltan las respuestas.
- **Cómo retomar:** pasos 4 y 5, que pueden ir en paralelo (índice, "Qué depende de qué"). Al cerrar un hallazgo, borrar su excepción del lint en el mismo PR.

### 9-dic (tarde, 2) · Auditoría, paso 2 hecho: reglas que describen el código (sesión de desarrollo; solo docs, directo a main)
- **Qué cambió:** `AGENTS.md` pasa de 34 restricciones sueltas a grupos con su guardián al lado, y ya no dice que los leads se leen de
  Sheets. `restricciones.md` tiene la matriz de `lib/`, las fechas en cuatro módulos y siete reglas nuevas (buscar antes de crear, prueba de
  necesidad, uso medido, sin sinónimos, tamaño de archivo, sin código muerto, scripts de una vez). `convenciones.md` suma los pisos
  del Hub, la dirección de capas, la lista cerrada de la raíz de `lib/` y las reglas de comentarios, ADR, tickets y docs.
- **Lo que no se pegó y por qué:** índice de la auditoría, "Cómo se cerró el paso 2" (tests en subcarpetas, escritura del MCP por
  uso, reglas que nombran archivos por crear).
- **Cómo retomar:** ver la entrada de arriba.

### 9-dic (mediodía) · Auditoría del repo en cuatro frentes y paso 1 hecho (sesión de desarrollo; cuatro auditores en Opus, correcciones en Sonnet)
- **Qué hay:** `docs/auditoria-2026-12-09/` con `00-indice.md` (diagnóstico, cruces y orden de 14 pasos), `01-arquitectura.md`
  (A-01 a A-18), `02-alcance-y-redundancia.md` (S-01 a S-20, R-01 a R-14), `03-proposito-crm.md` (P-01 a P-15, con uso
  medido en producción) y `04-docs-y-comentarios.md` (D-01 a D-20). Cada informe trae texto listo para `AGENTS.md` /
  `docs/agents` y un backlog con criterio de hecho.
- **Paso 1 hecho (este PR):** comentarios y docs que contradecían el código (D-03, D-04, D-05, D-13, D-17, S-14, S-15).
  13 archivos, solo comentarios y prosa.
- **Cómo retomar:** abrir `docs/auditoria-2026-12-09/00-indice.md`, sección "Orden único", y seguir el orden (el paso 2, hecho después, era: reglas de
  estructura que describan el código real: pegar P-1 a P-6 del frente 1 y §6 de los frentes 2, 3 y 4). Los pasos 2 a 5
  no tocan comportamiento. El paso 6 es una sesión corta que arma la lista de decisiones para desarrollo y gerencia (sección
  "Decisiones que esperan a alguien" del índice).

### 9-dic (tarde) · MCP robusto: 529 a 532 done, 528 en main; seis PR y tres migraciones (sesión del MCP; hijas en Sonnet, revisión adversarial por PR)
- **En main:** #254 y #257 (531: DNS anclado al validar CIMD, reúso del refresh revoca la conexión, token rechaza clientes
  bloqueados), #255 (529), #256 (530), #259 (532), #260 (528), #261 (531: deja de nombrar `refresh_anterior_hash`).
  Migraciones 0178, 0179 y 0180 aplicadas en producción (182 en el tracker de drizzle).
- **Lo que el equipo debe saber:** cada cliente del MCP conectado antes de estos deploys se reconecta una vez (cambió el
  esquema de salida). Las reservas de Calendly no se cancelan nunca desde el CRM si el guardado falla: la persona ve que la
  cita sí quedó y el deal recibe una nota; el webhook la registra.
- **528 queda en main:** el 16-dic medir el p95 de `resumen_del_hub` en producción y anotarlo en el ticket: lo hace
  la tarea programada `medir-p95-528` (16-dic 9:00, pedida por desarrollo), con la consulta que deja el ticket. `students`, `cartera_vencida` y `bandeja` paginan en memoria por decisión
  del ADR 0152: leen con la función de su pantalla; se revisa si la bandeja pasa de [n] filas de atención o su p95 de 3 s.
- **Regla nueva del MCP:** toda herramienta corre por `ejecutarHerramienta` (`lib/mcp/herramientas/index.ts`), que pone la
  memoria por llamada a las de solo lectura; los tests de paridad pasan por ahí. Toda clave de `unaVezPorSolicitud` lleva
  cada entrada que cambia el SQL (`claveDeAlcance` lo fuerza en tipos).
- **Abono por SKU:** el MCP ya cuenta el abono por la línea del propio abono, igual que la caja del Hub (antes lo ponía en
  cada SKU del deal y los grupos sumaban más que la caja).
- **Al salir desarrollo:** revocar su token personal y sus conexiones OAuth desde Ajustes › Usuarios.

### 9-dic (mañana) · MCP: brief de estado, 387 descartado y la robustez en tickets 528 a 532 (sesión del MCP)
- **Brief:** «Estado del MCP del CRM de Retia» (https://claude.ai/artifact/AbmprX3gWaaMdVH8FQZmbn): qué puede cada rol, uso real,
  arquitectura, consultas, cambios, concurrencia, seguridad, guardianes y deuda. #251 (botones de 44 px en móvil, `escribeEnMcp`
  sin cast, aviso de página fuera de rango en la bandeja) y #253 (comentario de la puerta `ficha`) en main; docs al día (e3312749).
- **Decisiones de desarrollo:** 387 descartado. Los reportes de fallas del MCP los recibe quien reemplace a desarrollo (aún sin nombre); la
  guía de onboarding lo dice así.
- **Pedido de desarrollo:** todo el equipo usará el MCP, así que los hallazgos se corrigen con prioridad: 528 (Hub y listas sin fuerza
  bruta), 529 (un deploy no rompe a los clientes conectados), 530 (Calendly sin citas huérfanas), 531 (OAuth endurecido; dos
  migraciones con ok de desarrollo) y 532 (cobertura de las 59 pendientes, por grill).
- **Al salir desarrollo:** revocar su token personal y sus conexiones OAuth desde Ajustes › Usuarios.

### 9-dic (madrugada) · Operación del closer, cierre: 280 done, #252 en main, 446 con revisión programada (orquestadora)
- **280 done:** en producción ya hubo varias reagendas de closers desde la ficha (closer C, closer E, closer A, closer B); 15
  nacen con huella de Calendly sin duplicado, y los webhooks de Calendly traen la nueva con Meet y la vieja cancelada por el
  host. No hace falta la reagenda de prueba con closer C.
- **#252 (`cf08b77f`):** arregla lo que Codex encontró en #248 (motivo falso con no shows marcados). Codex revisó #246 y
  #250 sin hallazgos.
- **446:** tarea programada `cerrar-446-cron-calendly` (9-dic 8:15 a. m. Bogotá) lee el cron de las 13:00 UTC y, si dio 200
  en un despliegue con #246, pasa el ticket a done. Si no, lo deja en main y avisa.
- **456:** solo falta que desarrollo le mande a gerencia el aviso de los meses cerrados (texto en `op-closer-mensajes.md`).
- El worktree `op-closer-c80ce1` lo recicló una limpieza; todo estaba en main.

### 8-dic (noche, 11) · Operación del closer: 143, 152, 154, 156, 157 y 390 done; #246, #248 y #250 en main (orquestadora; hijas en Sonnet, revisó Opus)
- **Done:** 143, 156 y 157 con recorrido en `dev:local` (157 con webhook de Calendly firmado: caminos A, B y D, código de
  otro programa no casa, firma ausente o mala → 401, suelta forjada rechazada); 152 con la forjada de `membresiaId`
  ajena; 390 con la cobertura parcial de ventas sobre llamadas (#248, `ae3576e6`); 154 con el manual por rol (absorbe el
  149, `14a16ce3`) y el enlace en el menú de usuario (#250, `3952fcd9`).
- **446 en main:** #246 (`b5bcb6b9`) quita las respuestas del select de `reconciliarCalendly` (mismas cifras antes y
  después en producción). Falta un 200 del cron del 9-dic 13:00 UTC: `vercel logs --environment production --query
  cron/calendly --since 24h`.
- **Esperan a otro:** 456 (p95 de Comercial medido; desarrollo manda el aviso a gerencia: las ventas de un mes cerrado se mueven
  con un abono tardío fechado en ese mes), 350 (desarrollo decide lo absorbido del 287: filtro de campaña en Calls y origen en
  grain.csv no existen; `hub/pauta-citas.csv` lo cubre sin datos de persona), 280 (closer C hace una reagenda real desde
  el CRM). Los mensajes listos están en las notas compartidas de la sesión padre (`op-closer-mensajes.md`).
- **Hallazgos sin ticket:** «Tuvieron show» de Pauta sin parcial (`lib/pauta/cifras-del-embudo-comercial.ts:65`);
  «Registrar contacto» sin nota no hace nada ni avisa; el 404 de un programa ajeno responde HTTP 200; `/urgencias` sigue en
  `docs/structure.md:336`; `docs/pruebas-operacion-comercial.md` está desactualizado; nadie muda un deal de Próxima
  cohorte al activarse la cohorte aunque la ficha lo promete (`ficha-transicion.tsx:179`).
- **Base local:** quedó con clave de firma `clave-local-157` en `integraciones` de `comunicarte-local` y deals movidos por
  los recorridos; `npm run db:local` la re-siembra.

### 8-dic (noche, 10) · Cierre del MCP: guía de onboarding al día, scope del paid (#247, 2e083c2d) y bandeja paginada (#249, e4498946) (sesión hija; implementó Sonnet, revisó Opus)
- **Guía de onboarding** (https://claude.ai/artifact/GAvva9cxXTMrAsPGFqm5Jc, Claude Doc) contrastada con la matriz real
  del registro (`HERRAMIENTAS`/`ACCIONES` y su `puede`): closer 16/40, gerente 20/49, paid 9/2, CS 15/38, media 2/0
  (herramientas/acciones). Cada pestaña dice qué consulta, qué cambia y qué se queda en la app. ChatGPT figura como «todavía
  sin probar». La pestaña Pauta asume #247 desplegado.
- **#247:** `scopeConcedido` daba «lectura» al paid trafficker aunque la ADR 0150 le abre sus objetivos de pauta. El
  scope ahora sale de `ACCIONES` (`lib/mcp/acciones/escribe.ts`), sin lista de roles a mano. **#249:** `bandeja` excedía al
  cliente en producción. Ahora trae 10 filas por sección y, con `seccion`, 50 por página, con `paginacion`. **Después
  de los dos deploys, quien estaba conectado desconecta y vuelve a conectar** (esquema `.strict()`, `docs/mcp.md` §5).
- **348:** sus dos casillas quedaron con evidencia (producción: Tactical octubre 17 = 17 = SQL independiente; Comunicarte
  39 = Hub). **383:** desconectar, revocar, los cinco puntos y operations hechos. Faltan cuatro cosas, listadas en su
  Avance 8-dic: closer real en claude.ai, Claude Code `/mcp`, ChatGPT (fase 3, decide desarrollo) y `test:humo` (excepción de
  desarrollo). **386:** todo hecho salvo pasar a `done` junto con la fila del tracker. **387:** propuesta escrita en el ticket
  (descartar A y C, B como 15 preguntas a mano), sin decidir.
- **No se cambió ningún `status:`**: el tracker exige el archivo y la fila del README iguales, y el README lo edita
  desarrollo. 348 y 386 están listos para `done` en los dos lados a la vez.
- **Codex** tenía el límite de uso hasta el 10-dic. Las revisiones las hizo Opus en sesión aparte (regla del revisor
  distinto).

### 8-dic (noche, 9) · Students, roles y configuración: 473 done; 376, 516 y 519 verificados en producción (orquestadora)
- **473 done sin código nuevo:** los cinco tests del «Done» ya tenían dueño en main (`tests/students.test.ts:77`,
  `tests/students-agrupado-por-sku.test.ts:100` y `:106`, `tests/pagos-de-students.test.ts:210`, `tests/students-moneda.test.ts`).
  Duplicarlos rompía el contrato de tests; cada casilla cita su dueño.
- **376 (solo lectura en producción):** corte 1 aplicado (`deal_lineas` 5.664 líneas, `abonos.linea_id` NOT NULL, sin
  `cohorts.estado`); 0 `sin_clasificar`, 0 abonos vigentes sin línea de 188 y `abonos.concepto` retirado (lista de adicionales
  resuelta por desarrollo con el 520); respaldo del 463 en `~/work/retia/respaldos/respaldo-463-2026-11-30.json`, tomado
  antes de la 0164. La C4 de Tactical existe desde el 20-nov, pero la creó un developer: falta que gerencia comercial confirme sus datos.
  Sigue `en main` por el recorrido de closer (464), el 465 contra el 525 y los tests sin marcar de los cortes.
- **516:** desarrollo B todavía no crea la persona (ningún deal suyo en Tactical; las personas manuales del 7-dic son de closer A).
  **519:** customer success A no ha usado la bandera (0 deals, 0 acciones desde el 7-dic; membresía solo en Comunicarte).
- **`test:humo` (433, 420):** solo es legítimo contra `dev:local`. Producción no sirve (no existe el login por correo y el
  humo escribe al renderizar) y el CI no tiene job de Playwright. **Desarrollo decidió no correrlo:** 433 y 420 pasan a `done`
  con los recorridos a mano en `dev:local` (433 el 8-dic; 420 el 7 y 8-dic) como evidencia.
- **Mensajes para desarrollo B y customer success A** (WhatsApp; desarrollo los mandó el 9-dic, falta su respuesta para cerrar 376, 516 y 519):
  - Desarrollo B: «Hey desarrollo B, qué más? Dos cosas del CRM: 1. Lo de la persona de Tactical que vendiste por fuera del formulario
    ya quedó arreglado desde el 7 de diciembre. Ya la puedes crear tú: en Tactical Investor entras a Deals, le das «Nuevo
    deal», pones el correo de la persona y creas el deal; ahí mismo registras el abono con el comprobante. Cuando la crees
    me cuentas para cerrar ese pendiente. 2. La C4 de Tactical ya está creada: Programa virtual a [monto], meta de 50
    cupos, ventas del 17 de noviembre al 18 de enero y clases desde el 25 de enero. La creé yo, entonces te quería pedir
    que la revises en Tactical Investor › Programa › Ventas y me digas si algún dato no cuadra.»
  - Customer success A: «Hey customer success A, qué más? Ya tienes activado «Opera como closer» en el CRM, por ahora en Comunicarte. Te quería
    pedir que lo pruebes: 1. En el menú deberías ver Inbox, Leads, Deals, Calls y Recursos, además de Students y Mi
    espacio. 2. Reclama un deal o crea uno desde Deals con «Nuevo deal», y registra una venta con su abono y el
    comprobante. 3. En Students sigues marcando el onboarding de todos los estudiantes, también los que no son tuyos. Si
    también vas a vender Tactical, avísame para que te den acceso a ese programa. Cuéntame qué te funcionó y qué no, con
    la pantalla donde pasó.»

### 8-dic (noche, 8) · 322: el traslado se pausa, la parrilla de media va primero (grill de desarrollo)
- **Medido (solo lectura):** el cockpit sigue vivo (238 transcripciones y 32 tandas en 30 días); su contenido pesa
  9 MB contra 134 MB de la base del CRM (capacidad sin problema). Media no ha creado ninguna pieza real (4, de prueba y
  anuladas). `.migracion/cockpit.json` quedó extraído en el worktree `blissful-nash-6ec197` (ignorado por git).
- **Decidido:** no se corre `cockpit:importar --aplicar`; orden nuevo parrilla (326 `por grill`) → reunión con media y
  gerencia (deck con maqueta) → pantallas vivas portadas con el traslado de su bloque → 323 → 327. Llaves de
  Supadata, Anthropic y Apify al CRM (enmienda del ADR 0111). Todo en `docs/media/plan-parrilla-y-cockpit.md`.

### 8-dic (noche, 7) · Recorridos de reemplazo 473, 519 y 407 hechos; 512 espera a desarrollo (orquestadora)
- **473:** recorrido local con gerente, closer y CS. Detalle «N abonos» con plataforma, «Registrado por», comprobante y el
  anulado aparte sin sumar; casilla marcada. Sigue `en main` por sus cinco tests pendientes.
- **519:** `cs@retia.local` con la bandera: menú de closer más Students y Mi espacio, Hub cerrado, onboarding en student
  ajeno marca y desmarca, abono solo en su deal, ficha limpia a 375 px en oscuro. Falta solo que customer success A lo confirme.
- **407 done:** petición forjada en `dev:local` (`mcp_lectura_login` encendido solo para la prueba y apagado después,
  tokens forjados revocados). Gerente limitado no alcanza Tactical por ninguna herramienta ni por SQL; pauta con token de
  escritura forjado solo ve acciones de objetivos y recibe dueño y registrador nulos. Hallazgo A-197 (solo local).
- **512:** el deal `bf940c18` está en `ganado_parcial` con dos líneas vigentes (Programa virtual C3 797 y 1:1 C3 [n]) y un
  abono vigente de [n] del 21-oct en la línea del 1:1; sin notas ni transcripción. **Desarrollo: quitarla.** Se quitó por el
  MCP (`quitar_linea`, sin abonos): vendido [n] → [monto] y el deal pasó a Ganado Pagado Completo. 512 done.

### 8-dic (noche, 7) · 417 en main: plan de inversión diario (sesión hija; implementó Opus, Codex revisó)
- Paid Media confirmó que carga el plan (desarrollo). #242 en main (`d1bdd2f3`): tabla `plan_inversion` (tramos por cuenta de
  Meta, moneda de la cuenta, sin solape entre activos), pantalla en Programa › Ventas (quien maneja pauta), filas
  «Inversión planeada» y «Diferencia contra el plan» en la tabla de Pauta (semana, día, por cuenta, CSV y MCP). Sin plan
  es «—», nunca 0; con corte a campaña o canal, «—».
- **0177 aplicada en producción** con el ok de desarrollo, antes del merge. Codex cazó la frontera de programa (FK compuesta,
  ADR 0125) y el CI la falta de RLS; las dos van en la 0177.
- Falta: que Pauta cargue el primer plan y mirar las dos filas con datos reales.

### 8-dic (noche, 6) · Decisiones de desarrollo sobre sus pendientes (orquestadora)
- **Recorridos con cuentas ajenas: no se harán** (desarrollo no tiene esas cuentas). Reemplazo, sin producción con cuentas ajenas:
  recorrido en `dev:local` con el usuario sembrado del mismo rol + una consulta de solo lectura en producción que
  confirme el dato. 473: Students con `gerente@`, `mani.closer@` y `cs@retia.local` (filtros, USD/COP, detalle por
  línea). 519: `cs@retia.local` con «Opera como closer» encendido en la base local. 512: en producción (solo lectura)
  que el abono del deal `bf940c18` cuelga de la línea correcta. 407: petición forjada en local con token personal de
  un gerente limitado y de `pauta@retia.local` (como se hizo con C2 del 386), revocado al terminar.
- **521 done:** desarrollo confirma que gerencia ya entra.
- **TRM 3 y 8-sep:** ya estaba en `tasas_cambio` (3-sep [n]; 5 a 8-sep [n]). `leerTrm` rellena hacia atrás
  hasta el primer abono o gasto; el pendiente era viejo.
- **Fuente de Comunícate con Confianza (en el CRM, no en Meta):** sigue activa y es la principal del programa;
  `desactivarFuente` rechaza apagar una principal (`lib/catalogo/fuentes.ts:487`) y Health solo mira `sources.activo`.
  **Decisión de desarrollo: dejarla sonar** hasta que se reanude la pauta. Descartado: pausar el programa (lo esconde de los
  closers; tiene varios deals abiertos, 5 pagos parciales y un abono del 2-dic), apagar la fuente (el webhook descarta lo
  que llegue a una fuente inactiva, `app/api/webhooks/formularios/[fuente]/route.ts:87`) y la señal «sin SKU en venta»
  (su SKU vende hasta el 18-dic). Si vuelve a molestar, la opción propuesta es «alertas en pausa hasta <fecha>» en la fuente.
- **242:** desarrollo revisa D-1 a D-8 para decir si Gerencia las ratifica. **417 y 322:** cada uno en su propia sesión.

### 8-dic (noche, 5) · Recorrido local closer y gerente: #239, #240 y #241 en main (orquestadora; hijas en Sonnet, Codex revisa)
- **Recorrido (`dev:local`, base local con la 0176 aplicada):** 38 rutas de closer y 81 de gerente en 200, sin `NaN`,
  `undefined` ni fechas inválidas; 375 px sin desbordes en la ficha (A-16 cerrada: ya no se reproduce). Casos borde de
  acciones: Anotar vacío y solo espacios bloqueados; pago 0 rechazado; sobrepago avisa; pago completo → Completo; anular →
  Atendido y valor vendido a «—»; parcial → Pago Parcial con saldo 497; Students, Kanban y Mi espacio › Métricas cuadran.
- **En main (squash, CI verde, Codex):** #239 (`3cd93267`, A-191 y A-192: «Sobrepago [monto]» en vez de «Por cobrar
  USD -79,70» en la línea del SKU, Kanban, Students y el MCP; `usd`/`cop`/`monto` escriben «[monto]»; Codex cazó el
  aviso de pago con saldo negativo y el borde `usd(-0.005)`, corregidos antes del merge), #240 (`cce08460`, A-193:
  `puedeRegistrarAbono` en `lib/deals/permiso.ts`, el gerente sin «Opera como closer» ya no ve entradas a registrar
  pago), #241 (`984980c0`, A-194, 526: `razonDinamica` y `/media` sin idénticas; medido en local tras el merge: 0).
- **Abiertas sin ticket:** A-195 (la vista previa de Deshacer un abono no anuncia que la etapa baja) y A-196 (toast antes
  que la pantalla en `dev:local`; medir en producción).
- **Base local:** el deal `f38d768c` (Cita confirmada P1 03) quedó en Ganado Pago Parcial con un abono de [monto] y una
  nota de prueba en `dfb544e0`; es la base desechable, no producción.

### 8-dic (noche, 4) · 358 y 359 done; 526 abierto con la fase 1 en main (orquestadora; hija en Opus, Codex revisa)
- **Decisiones de desarrollo:** DM-1 «No hace falta» (WhatsApp y «fbclid» en «Estado del intake» quedan como están); puntos 5 y 6
  del 359 cerrados (Grain ya son dos métricas con nombre distinto; el menú vive solo en `lib/nav.ts` y DA-6 no renombra).
  358 y 359 `done` (`795f1d78`). Pidió el ticket de rendimiento: «No puede haber redundancia, ineficiencia y duplicación.
  Todo tiene que ser lo más rápido posible» → **526** (tres fases: idénticas, consultas por ruta, p95).
- **#237 (526 fase 1, `b9f90bc9`):** la causa de las idénticas era que la memoria por solicitud se apagaba con la cabecera
  `next-action`, que sigue puesta en el re-render que sigue a una server action. Ahora decide solo `cache` de React (en el
  cuerpo de la acción no recuerda; el re-render es un render nuevo). Más: programas visibles, alcance, cortesía de deals,
  nombres de usuarios y la unión de rangos de Pauta, una vez por solicitud. Local: `/mi-espacio` tras acción 230 (181) → 49 (0).
  Codex adversarial: sin hallazgos.
- **#238 (`fb0d9c60`):** el medidor no contaba las páginas de una instancia si la base la creó un route handler (el logger es
  de la copia del módulo que creó la base; cada capa de Next tiene su copia). Cada copia se registra en `globalThis`
  (máximo 8, Codex P2). Sin esto la medición del 526 en producción quedaba sesgada.
- **Pendiente:** la medición de 24 h en producción (sin tráfico al cerrar). Si sale limpia, marcar la primera casilla del 526.

### 8-dic (noche, 3) · 445 cerrado, 159 rellenado, 358 y 359 en main (orquestadora; hijas en Sonnet, Codex revisa)
- **En main (squash, CI verde):** #231 (359: el Inbox pinta el área de `resolverCanal`, no infiere «Sin UTM»; salen las
  dos excepciones de `sin-utm-guardian`), #232 y #235 (358: `InsigniaDeCalidad`, «Calidad: High» / «Sin calidad», también
  en el Perfil del deal), #233 (359: «Salud» y «Conexión de formularios» en Mi espacio y Ajustes; las plantillas de URL solo
  para el developer; `tests/jerga-visible-guardian.test.ts` sobre toda la app), #234 (358: `razon`, `pctDePuntos`,
  `decimalesDe` y horas de Bogotá en `lib/format.ts`; `tests/formato-local-guardian.test.ts`; vocabulario de llamada desde
  `ETIQUETA_DE_RESULTADO`; `DatoOVacio` deja de ser código muerto). #236 (la insignia sin rótulo repetido) abierto al cerrar.
- **Aprendido:** `submissions.calificacion` NO es la calidad: es la variable `estado` del formulario (`setteo_no_calificado`,
  `con_calendly`). Un auditor la leyó como tercer nombre de la calidad, el brief lo heredó y #232 la mostró como «Calidad»;
  el recorrido local lo cazó y #235 lo devolvió a «Estado de llegada». Codex cazó en #234 que la comisión y el umbral perdían
  el segundo decimal (99,99 % salía 100,0 %). Un guardián con regex de «ticket N» no veía «tickets 324» (CI rojo, corregido).
- **445 `done`** (docs directo a main, `fb12ea05`): filas del contrato de rendimiento y el inventario de 24 h de
  `vercel logs --query costo` (estudio §14.6). **Hallazgo sin ticket, para desarrollo:** las 14 rutas con tráfico pasan el tope del
  guardián (el guardián mide el cargador con siembra mínima; el medidor, la petición entera) y hay consultas idénticas en
  producción: `/mi-espacio` 180, Hub del programa 73, `deals/[id]` 17.
- **159 paso 1 hecho en producción** con el ok de desarrollo: varios abonos rellenados (closer A, closer B, gerencia comercial, customer success A); 0 vigentes sin FK. Pasos 2 a 4 sin decidir.
- **Esperan a desarrollo:** el texto de WhatsApp y «fbclid» en «Estado del intake» (DM-1, con Juanito); cerrar los puntos 5 y 6
  del 359 (propuesto: Grain ya son dos métricas; el diccionario de menú sin renombres es YAGNI); test:humo por rol.

### 8-dic (noche, 2) · Auditoría de estados del tracker (orquestadora; cinco auditores en Sonnet)
- **Qué:** los 79 tickets abiertos contra git, código y producción (solo lectura). Resultado y propuestas en
  `docs/tasks/README.md` §29; la evidencia de cada cambio, en su archivo. Cerrados 328, 408, 429, 463 y 520; 339
  reemplazado por el 520; 281, 295, 322, 414, 420, 448 y 509 a `en main`; 308 y 446 a `en curso`. El guardián
  `tests/tracker-coherente.test.ts` quedó sin excepciones.
- **Lo que más destraba:** un día de recorridos con cuentas ajenas cierra unos 20 `en main`; el acceso a Hotmart destraba
  448, 449 y 454; las decisiones DA-6 y DA-7 (358, 359), el traslado del cockpit (322) y la migración del 417 son de desarrollo.
- **Medidos en producción:** `compras_pasarela` y `enlaces_pago` en 0 filas (Hotmart no ha entrado); `eventos_meta` con
  113 Purchase enviados; 88 avisos de estudiante nuevo y 128 de pendientes confirmados por Juanito; 61 transcripts de Grain.
- **Decisiones de desarrollo del mismo día** (tabla en `docs/tasks/README.md` §29, detalle en cada ticket): 416 y 295 cerrados
  (remedición del Lead Value en `docs/manuales/pipeline-comercial.md` §5: MUY ALTO separa, la regla se mantiene); descartados
  144, 279, 308 y la línea de Hotmart (448, 449, 452, 454: LiderArte no venderá por ahí); fusionados 283 en 294, 345 en
  343, 149 en 154; DA-6 (menú sin cambio) y DA-7 (High/Low sin traducir) decididas; D-1 a D-8 del 242 aprobadas.
  **Operaciones salió de Retia:** media va directo con las de media y el visto bueno de gerencia.
- **Trabajo que dejaron esas decisiones (listo para hacer):** el relleno del 159 (varios abonos por texto y dueño, 3 a mano,
  con vista previa y ok de desarrollo antes de escribir en producción); cerrar el 445 (filas de contratos en AGENTS.md,
  inventario de páginas con el medidor del 436, sección «Cerrado» del estudio); el manual del 154 con Crear deal (205) y
  la adopción por correo (206); el brief para media del 336; la pregunta a Paid Media del 417; el 082 lo hace desarrollo.

### 8-dic (noche) · 525 implementado: la cohorte deja de ser objeto (sesión orquestadora de desarrollo, hijas en Sonnet)
- **En main (squash, CI verde):** #222 a #228 (detalle por PR en el ticket 525 «Cómo se implementó»). La meta de cupos, la
  ventana de ventas y el inicio de clases son del SKU; la meta del ciclo es la suma de sus SKUs con cupo; la meta de leads
  es del programa (puede faltar); el ciclo solo guarda su periodo (derivado por `sincronizarCiclo`, protegido por el
  EXCLUDE) y los objetivos de pauta. Toda pertenencia a un ciclo pasa por `dealEnCiclo` y sus hermanas.
- **Producción:** 0174, 0175 y 0176 aplicadas el 8-dic con el ok de desarrollo. La 0176 (DROP de `cohorts.meta_cupos`,
  `meta_leads_dia`, `fecha_inicio_clases`) corrió con el deploy de #228 vivo; antes 0 ciclos sin SKU con dato, después
  tracker 178 y la app viva lee ciclos sin error. Precisiones de la implementación al final del ADR 0151.
- **Test de la guarda 0176 borrado** en #229 (ya aplicada, no vuelve a correr).
- **MCP, confirmado:** el rechazo de `resumen_del_hub` («data/norte must NOT have additional properties») era el caché del
  cliente: la sesión se conectó antes de #225 y guardó el esquema viejo. Una conexión nueva al `/api/mcp` de producción
  muestra esquema y salida iguales. Receta y diagnóstico en `docs/mcp.md` §5 «Cambiar la salida de una herramienta»;
  avance en el ticket 386. Todo cliente abierto desde antes del 8-dic 09:52 debe reconectar.
- **Quedó fuera, a propósito:** el error de cruce de ventanas no nombra el otro ciclo; el tipo de transacción obligatorio en
  las mutaciones de líneas (propuesto como sesión aparte); el MCP no edita ventana ni meta de un SKU (386, si desarrollo la pide).
- **Base local (`comunicarte-local`) tras el recorrido:** enlace Bancolombia desactivado (lo exigía la guarda de 0174),
  SKU Presencial C1 (meta 20, ventas 1-sep a 20-dic, clases 1-nov) y enlace Hotmart «Presencial C1» creados; la meta de
  leads del programa volvió a 40.


### 8-dic (tarde) · C2 del MCP en main, Next 16.5 y cohortes por decidir (sesión orquestadora de desarrollo, hija en Sonnet)
- **En main (squash, CI verde):** #157 (0c595b4d, dependabot producción: Next 16.4.6 → 16.5.0, lucide, mcp-handler 2.5,
  @vercel/functions, tailwind-merge), #219 (c7397d7a, 386 C2: `editar_programa` sin slug y `marcar_setter_por_defecto`) y
  #220 (dbe47d9a, vista previa de C2 con las etiquetas de la pantalla). Detalle en el ticket 386 «8-dic (tarde)». Codex halló que la
  vista previa del setter leía la marca cruda y no `setterPorDefectoDelPrograma`; corregido antes del merge.
- **Decisiones de desarrollo (8-dic):** C2 = solo lo no sensible de la pestaña Programa; el nombre sí, el slug nunca. Las cohortes
  salen del CRM («cada SKU trae su cohorte; la cohorte no es un objeto individual»), pero el alcance se conversa antes
  (ticket 525, con lo medido: 256 archivos, FKs de `skus` y `deals`, la regla «la meta pertenece a la cohorte»). Dependabot:
  grupos sí, mayores después. Comunícate con Confianza está pausado a propósito: la alerta nocturna de Health es ruido y
  se calla desactivando su fuente (`lib/queries/salud-fuentes.ts:170`, solo vigila fuentes activas), sin código.
- **Recorrido (dev:local, Next 16.5):** 20 rutas en 200 sin errores de pantalla y consola limpia (Hub, Deals, Leads, Inbox,
  Calls, Students, Programa y sus pestañas, Próxima cohorte, Mi espacio, Ajustes); C2 de punta a punta por `/api/mcp` con
  un token personal local (revocado al terminar) y sus casos borde, en el ticket 386. La base local quedó como estaba.
- **Next 16.5 reescribe `AGENTS.md`** (bloque `nextjs-agent-upgrade`): va commiteado con este cierre, como pide el archivo.
- **También en main:** #158 (a5ab306f, dependabot desarrollo: pglite 0.6, eslint 10.16, eslint-config-next 16.5, shadcn; CI verde sobre main tras `gh pr update-branch`, porque dependabot no rebasó).

### 8-dic · Decisiones de Pauta y matriz del MCP cerradas, cuatro tandas en main y recorridos (sesión orquestadora de desarrollo, hijas en Sonnet)
- **En main (squash, CI verde):** #206 (9d421df8, Pauta: conversión de la landing solo con días con vistas de Meta, tasas sobre
  100 % con nota «la venta cuenta en el periodo del pago», 522 declara COP convertido; Codex sin hallazgos), #208 (matriz rol × tool
  revisada con desarrollo), #209 (`marcar_novedad_vista` ya no distingue una novedad ajena de una inexistente: `ubicar(db, objetivo, actor)`;
  «Ventas de esta cohorte de registro» abre su lista `pauta_meta`), #210 (`confirmar_cambio` devuelve `creados: [{tipo, id}]`,
  declarado en `AccionMcp`), #211 (lecturas `students` con `veStudents` y `horas_disponibles` con `trabajaLeads`) y #212 (tracker).
- **Refutado en #209:** «el MCP dice área y la pantalla Canal» es falso: la pantalla también dice «Área» (lista del Hub y Operación);
  solo «Ver solo › Canal» dice Canal, y `canal` ya es otro parámetro del MCP. Unificar el vocabulario de pantalla sería decisión aparte.
  `vendido_cohorte` sigue sin lista: las filas de `pauta_meta` no traen monto.
- **Verificado (8-dic):** 426 done (el cierre de las 9 p.m. llega a diario al grupo desde el 26-nov), 523 done (0173 en producción),
  435 done (rutas con sesión en producción, 24 h sin 5xx), 431, 432 y 434 done (recorrido en `dev:local`, programa
  «Recorrido Ocho Dic» creado en la base local). 456: el Hub de producción da Comunicarte octubre 39 y 1-17 nov 12, igual que la base.
  473: 2 abonos de septiembre (3 y 8) sin TRM porque `tasas_cambio` empieza el 16-sep; Students como developer bien.
- **Después, en main:** #214 (ec686dd3, configuración C1 del 386: `guardar_objetivo`, `quitar_objetivo`, `copiar_objetivos` y
  `guardar_umbral`; tope 76 a 60; Codex halló el área canónica y el bloqueo de la huella, corregidos antes del merge), #215 (tracker) y
  #216 (f31069e4, ADR 0150: la puerta del programa de una acción MCP es la de su pantalla; el paid edita sus objetivos de pauta sin
  «Opera como closer»; la pestaña Programa usa la puerta `"ficha"` y abre programas inactivos a administración, hallazgo de Codex).
  522 done: desarrollo aceptó el texto.
- **Esperan a desarrollo:** `test:humo` del 433 (lo pide el ticket y `feedback-loops.md:25` lo prohíbe en local);
  carga de TRM histórica del 3 y 8 de septiembre (escribe en producción); recorridos con cuentas ajenas (473 closer y CS, 519 customer success A,
  512 closer, 407 tokens forjados); avisar a gerencia que las ventas de meses cerrados pueden moverse (456).
- **Hallazgo de paso:** el grupo CRM Retia - Health repite cada noche «Comunícate con Confianza lleva 144 h sin envíos» y 5 sobres con
  error por programa; nadie lo ha atendido.

### 7-dic · MCP con paridad de operación, Pauta «Ver solo › Canal», Confirmadas y recorrido visual (sesión orquestadora de desarrollo, hijas en Sonnet)
- **En main (squash, CI verde):** #167 (474: las lecturas del MCP sacan el alcance del rol, nunca de cookies), #168 (438: la
  tabla de Pauta lee el dinero de todas sus columnas de una vez), #169 (472: `search_path` fijo en 2 funciones; el título
  dice 8, se midió y solo 2 lo necesitaban), #170 (421 fase 2: Confirmadas como línea de Citas), #175 (414 H-3: toda celda de
  la tabla de Pauta cuenta lo mismo que su lista), #176 (386 O1: cobro y onboarding en el MCP), #182 (dbb9c78c, recorrido visual), #185 (c77d9d64, main en verde y ticket 522), #181 (f1d3c38f, 438 corte 1), #177 (64464a3a, 386 O3: agendar, reagendar, editar deal y próxima cohorte), #179 (efb706a7, 420 fase 3 «Ver solo › Canal» y cierre del 416), #183 (770dc311, `npm run seed:recorrido` para la base local), #186 (39923321, 438 corte 4) y #180 (25d09173, 386 O2: bandeja, personas y contactos). La otra sesión de desarrollo mergeó #173, #174, #178 (ADR 0149) #188 (520 tiempo 2) con la migración 0172 aplicada, y los docs #187 y #190.
- **Producción:** migración 0170 aplicada el 7-dic con el ok de desarrollo (dos `ALTER FUNCTION ... SET search_path = ''`).
  Calendly bajó de 160 ms de mínimo a 0,07 / 0,04 / 12,5 ms de promedio (pg_stat_statements, misma tarde; falta la ventana
  limpia de 24 h). Quedan 6 WARN 0011 aceptados: funciones `IMMUTABLE` que con `search_path` dejan de ser inline y las
  vistas se vuelven ~2,3× más lentas (lista exacta en `tests/mcp-lectura-vistas.test.ts`, `SIN_SEARCH_PATH_ACEPTADAS`).
- **Decisiones de desarrollo del 7-dic:** el MCP deja a cada rol hacer desde una IA lo que hace en la UI, según su alcance (CS sí,
  Media fuera; operación primero, configuración después). ADR 0146: enmienda de Confirmadas aceptada. Supabase Pro ya se
  paga (471 sin decisión pendiente). Gerencia: todavía no se le conecta el MCP; entra con el correo personal y el selector de
  cuenta (521).
- **Recorrido visual (dev:local, escritorio y 375 px):** Confirmadas quedaba fuera de la tarjeta de Citas, el botón decía
  «Ver las 1 citas confirmadas» y la lista del Hub pegaba los encabezados en móvil: arreglados en #182. El pie
  «Total de la lista · 10 líneas» bajo «varios registros» (una línea es un SKU vendido) se resolvió en #197: cuando ventas y
  líneas difieren dice las dos («varias ventas, 34 líneas (una por SKU)»), decisión de desarrollo del 7-dic. A la sesión del 438 se le pasaron tres rarezas de la tabla de Pauta (costo por agenda «—» en
  Total, conversión de la landing que no cuadra con su única semana, tasas de [%]).
- **Decisiones que esperan a desarrollo:** 
  - ~~Conversión de la landing, tasas de [%] y 522~~: decididas por desarrollo el 8-dic y en main con #206 (9d421df8, CI verde,
    revisión de Codex sin hallazgos). La conversión solo cuenta registros de días con vistas de Meta («N días sin vistas de
    Meta»); las tasas sobre 100 % no se acotan y llevan nota («la venta cuenta en el periodo del pago»); la subfila en USD dice
    «COP convertido con la TRM del día» y el orden nombra los días sin TRM. 522 sigue en curso: falta el recorrido en dev:local.
  - MCP (propuesta del 8-dic, espera el sí de desarrollo: lista de Students para CS, `horas_disponibles`, ids en `confirmar_cambio`, `editar_deal` sin dueño documentado, Canal/actor/lista de `ventas_cohorte` como arreglos de regla, configuración empieza por objetivos y umbrales; Q4, Q6, Q10 ya resueltas): Canal = área; `editar_deal` no cambia el dueño; agendar va por `trabajaLeads` (mismo resultado que la puerta de operación); `confirmar_cambio` no devuelve ids; no hay herramienta de horas disponibles; CS no tiene la lista de Students; el `ubicar` de `marcar_novedad` no tiene actor; `ventas_cohorte` sin lista; la presentación del 416 frente a Q-8; `confirmarComprobante` sigue fuera.
  - Revisar la matriz rol × tool del 386.
- **Cerrado después, misma noche (8-dic, CI verde):** #184 (3aa0275b, 445: el guardián n-mas-uno es `tests/n-mas-uno-guardian.test.ts`, como pidió desarrollo, con dos excepciones: los crones de Meta), #189 (7c34ff9a, 438 corte 2: la tabla de Pauta de todos en una tanda, tope 105 a 87) y #191 (5231cac3, 438 corte 3: ROAS y costo por agenda por conjunto; tope de `/hub?seccion=pauta` 29 y fijo, la meta era 70; el orden «por canal» queda fijo por registro, decisión de desarrollo del 7-dic en la sesión del 438). La otra sesión de desarrollo mergeó #194 (523). Después: #196 (ff4d5dd4, 420: con un canal sin gasto no sale «Por cuenta», y a 375 px la tabla de Pauta deja ver el Total), #197 (996264a2, las tres decisiones de desarrollo del 7-dic: la tabla semanal esconde o muestra las filas sin datos, el canal Meta se llama «Meta» en la tabla y el pie de ventas dice ventas y líneas) y #198 (d4e58eb2, 438 mide su Done). Las tres vistas de #196 y #197 se recorrieron en `dev:local` el 8-dic.
- **p95 de Pauta (8-dic, decidido y cerrado):** el perfil de CPU de un render (sesión del 438) mostró que el 43 % del hilo era
  crear un `Intl.DateTimeFormat` en cada llamada, no las consultas. Desarrollo eligió cerrar el 438 en consultas (`done`) y abrir
  el 524 con dos pasos medidos: #201 (138a5892, los helpers de `lib/format.ts` y `aIso` reutilizan su formateador; misma
  salida en [n] instantes; p95 de 11 a 5,7-6,0 s) y #202 (3667aa1d, la evidencia de cada celda de la tabla semanal se
  lee al abrirla con `evidenciaDeCeldaSemanalAccion`; [n] celdas sin diferencias; revisión adversarial de Codex sin
  hallazgos). Sobre `main` 3667aa1d el p95 con 30 quedó en 2,4 a 2,6 s en las dos rutas de Pauta (meta 3 s); 524 `done`
  en #203. Recorrido local: la celda de Ventas trae su evidencia al abrir el panel y cuadra con la cifra.
- **472 cerrado (8-dic):** en la ventana desde el reset del 1-dic (6,4 días, después del despliegue de Calendly) las
  tres consultas de Calendly promedian 0,07, 12,6 y 0,03 ms (antes 170, 258 y 42 ms; meta 20). Del advisor solo quedan
  los avisos aceptados: 6 de 0011 (`IMMUTABLE`) y `btree_gist`, comprobados con su SQL equivalente porque el conector de
  Supabase de la sesión no ve el proyecto de Retia. Tabla por consulta en el ticket.
- **Sigue:** 522; el MCP de gerencia queda para después (decisión de desarrollo); sumar O2 y O3 a la guía de onboarding del MCP; PR de dependabot #157 a #161 abiertos.
- **Recorrido local:** dos `dev:local` en `localhost` (puertos distintos) se pisan la cookie de sesión de Auth.js porque las cookies son por host y no por puerto; `127.0.0.1:3000` separa la cookie, pero Next bloquea el HMR desde ese origen y la página no hidrata (sirve solo para leer cifras por URL). Antes de un recorrido, ver qué otra sesión usa el local. Si `main` trae migraciones nuevas, la base local también las necesita: sin la 0173 cada carga del Hub falla en el semáforo (`cuentas_publicitarias.sincronizada_ok_en`) con «No pudimos cargar esta pantalla». `npx drizzle-kit migrate` con `DATABASE_URL` y `DATABASE_URL_DIRECTA` apuntando a la URL de `scripts/db-local-url.ts` aplica solo las migraciones; `npm run db:local` además vuelve a sembrar.

### 7-dic · Pedido de customer success A (CS): cédula, descarga de Students, CS que opera como closer, y retiro del abono adicional (517 a 520)
- **En main y producción:** 520 tiempo 1 (PR #172), 517 (PR #173, migración 0171 aplicada; main ya tenía la 0170 del 472, por eso
  la cédula renumeró a 0171), 518 (PR #174) y 519 (PR #178, squash `39270e45`, ADR 0149; la bandera sigue apagada). Estados de
  los tickets en `a05d8ae7`. Script `scripts/520-retirar-adicionales.ts --aplicar` corrido con el ok de desarrollo: los
  3 abonos `adicional` (1 vigente, 2 anulados) pasaron a `ticket` con rastro; 0 `adicional` en producción, la línea del 1:1 de creador B
  con saldo 0, el deal sigue en Abonado y la caja de octubre no cambió ([monto] Comunicarte, [n] Tactical, [n] Confianza).
- **Decidido por desarrollo (7-dic):** la cédula es un solo campo sin tipo y opcional. La venta del 1:1 de creador B (deal `bf940c18`, solo
  tenía el abono adicional) pasa a contar el 21-oct y no el 7-dic: Ventas de octubre +1 y de diciembre -1 (primer pago, ADR 0136).
- **Permisos:** `fijaCedula` decide por rol (`marcaOnboardingDelPrograma`), no por la bandera: el CS que además opera como closer no
  pierde la cédula de los students ajenos. 519 pasó cuatro rondas de revisión adversarial de Codex: la membresía se exige con un solo
  resolvedor (`programaOperativo`, `lib/auth/operacion.ts`) en acciones, CSV y MCP, la ficha del lead abre por capacidad y el menú
  solo ofrece operación en los programas que la persona opera. La puerta `alcance` del MCP (solo ver el programa, sin
  membresía) es una lista cerrada: `marcar_onboarded` y `desmarcar_onboarded`; un guardián en `tests/mcp-acciones-alcance.test.ts`
  falla si otra acción la declara, y ampliarla exige un ADR que enmiende el 0149.
- **Recorrido visual** (base local, `retia.localhost:3010` por la cookie compartida con otro servidor en `localhost:3000`): CS sin y
  con bandera, closer ajeno (solo lectura) y gerente (caja sin desglose de adicionales), en oscuro, claro y 375 px. Dejó dos arreglos:
  el buscador anuncia la cédula y el CSV trae el nombre del SKU (no solo el código).
- **CI:** entre 19:18 y ~19:45 UTC Actions dio `startup_failure` en todo el repo (también main); se recuperó solo. Un push hecho en
  esa ventana no tiene corrida: se relanza con un commit vacío.
- **Producción (7-dic, tarde):** desarrollo encendió «Opera como closer» a customer success A (customer success, membresía activa en
  Comunicarte). Customer success A ya sale como dueño posible en «Editar deal»; en el filtro de closers del Hub aparecerá cuando tenga un
  deal, una llamada o un abono (`closersConCuenta`, `lib/queries/dashboard.ts:762`), no antes. Students muestra la columna
  Cédula y el buscador la anuncia; el CSV baja con BOM y 75 filas (= varios students). Revisado con la sesión de developer.
- **Falta:** 520 tiempo 2, lo toma la sesión padre (borrar `abonos.concepto` y el enum en dos tiempos; reescribir los fixtures que pasan
  `concepto: "adicional"` a `abonoDePrueba`, y `lib/deshacer/registro.ts:211`, `lib/deals/venta-de-la-pasarela.ts:178`). Que customer success A
  confirme su vista en producción (Inbox, Deals, Students; solo él puede entrar con su cuenta) y que gerencia o gerencia comercial vean que sale
  como closer en Hub, Mi espacio y comisiones cuando tenga su primer deal.

### 1-dic · MCP del closer: reja central de alcance (386) y guía de onboarding (sesión de desarrollo)
- **En main:** PR #115 (squash `24143448`, CI verde). Reja central de visibilidad en `preparar_accion` y `confirmar_cambio`
  (ADR 0144): un deal ajeno se ve como inexistente y confirmar revalida el dueño actual dentro de la transacción. Tanda
  alta del closer: `reclamar_deal`, `registrar_actividad`, `anotar` (comentario y próximo contacto), `completar_agendada`
  y la lectura `mis_cifras`. Test dueño `tests/mcp-acciones-alcance.test.ts` recorre `ACCIONES`.
- **Estado por rol:** gerencia y pauta tienen la puerta de lectura completa (Hub, métricas, hechos, SQL de 407). El closer
  opera desde Claude con 21 acciones sobre sus deals. Customer success solo lee (ficha, cartera); media no tiene nada útil.
- **Lo que costó una vuelta de CI (anotado en `docs/mcp.md` §5 para no repetirlo):** `alcanceDeDeals(session)` lee
  cookies y revienta dentro del MCP; faltaron los `.describe()` de la salida, la fila de §3, las listas esperadas de
  `mcp-contrato` y `mcp-ruta`, y los nombres canónicos ("Caja" y "Registros" están prohibidos). Dos tests usaban
  movimientos que la regla de negocio rechaza. Con el CI rojo se corrieron en local SOLO los 8 archivos que fallaron.
- **Guía para los equipos:** [Guía de onboarding del MCP](https://claude.ai/artifact/GAvva9cxXTMrAsPGFqm5Jc), una pestaña
  por rol (Closer, Gerencia, Pauta, Customer success, Media). La pestaña Closer ya muestra esta tanda como
  "Nuevo desde el 1-dic". Sin verificar: que Claude pida el scope `escritura` al
  conectarse (el CRM solo lo da si se pide; la guía pide revisar la pantalla de permiso).
- **Sigue, próxima sesión de MCP:** tanda media de `docs/mcp-matriz-rol-tool.md` §3.2, `anotar` con reagenda y próxima cohorte, y la
  matriz revisada con desarrollo. Fuera por ahora: Calendly, crear persona o deal, subir archivos, ceder deal.

### 27-nov · Reportes de closer B: comprobante "Error interno", Agendado sin cita y SKUs del "+" (sesión de desarrollo)
- **"Error interno" al registrar un pago:** no era el "+" sino la subida del comprobante. Supabase Storage del proyecto `CRM Retia`
  (org "Agencia - gerencia", plan **free**) responde 402 a toda petición desde ≤ 27-nov 09:00 UTC (último 200: 26-nov 20:10 UTC). No es
  tamaño (Storage 10 MB, base 125 MB; el otro proyecto de la org, `pipeline-creacion-contenido`, 182 MB). Casi seguro una cuota de la
  org (egress) superada: lo ve y lo resuelve el dueño de la org en Usage/Billing de Supabase (sin fuente verificada de la causa exacta).
  Mientras siga, el cron `/api/cron/comprobantes` (09:00 UTC) también falla. Código: el 402 ahora queda en el log (`[almacen]`) y la
  pantalla dice "El almacén de archivos no responde ahora. Pega el link del comprobante en su lugar." (`lib/archivos/supabase.ts`).
- **Diagnóstico de egress (para resolver la base):** Storage no es (10 MB, 42 peticiones en los logs); el tráfico sale de la base
  por Supavisor (28.380 líneas de log contra 43 de la API). `pg_stat_statements` (acumulado desde 23-sep) y peso medio por fila:
  1. `submissions.respuestas` del programa completo (~0,9 KB por fila): varias llamadas × [n] filas ≈ **6,3 GB**. Es la versión
     sin `where` del barrido de Calendly, anterior al ticket 363 (30-oct); hoy solo la corre el cron sin acotar (`where [monto]`: 99
     llamadas). Ya corregido; queda como historia.
  2. Árbol de Meta completo (`arbolesDePauta`, `lib/pauta/arbol.ts`, desde 15-nov): varias llamadas × [n] filas × ~100 B ≈
     **1,25 GB en 12 días (~3 GB/mes)**. Lo llama `saludDeFuentes` (`lib/queries/salud-fuentes.ts:225`), que corre en
     `/api/semaforo/envios`, Mi espacio, alertas, Nerd Stats y ficha de programa: ~318 veces al día. Es el consumo vivo más grande.
  3. Otras lecturas del árbol de Meta por programa (`pauta_objetos` en origen, ROAS, traza, opciones de corte): ~1,3 GB acumulado.
  4. `pg_type` (introspección del driver en cada conexión nueva): [n] conexiones; poco peso, pero muestra que no se reusan.
  El MCP no es la causa medible: sus tablas propias suman 26 mil filas; sí reusa las consultas de las pantallas. Sus `POST
  /api/mcp` que mueren a los 60 s cada minuto son otro problema (tiempo de Vercel, no egress de Supabase).
  Plan free = 5 GB/mes de egress (sin fuente verificada en el repo). **Para medir el consumo actual:** foto de
  `pg_stat_statements` el 27-nov en `~/work/retia/diagnosticos/pg_stat_statements-2026-11-27.csv`; tomar otra en
  24 h y restar por `queryid`. **Arreglo candidato:** `saludDeFuentes` no necesita el árbol entero en cada llamada (cachearlo
  o pedir solo los anuncios activos), y lo mismo para el resto de lectores de `pauta_objetos`.
- **Agendado sin cita vigente (lead P):** Calendly ya había marcado la llamada `cancelada` (motivo del invitado) y dejado
  `reagenda`; la métrica de canceladas la cuenta (`lib/queries/metricas-con-filas.ts:532`). El menú seguía ofreciendo Terminó / Se movió
  / No asistió. Ahora esas tres piden cita vigente (`soloConCita`) y "Agendar nueva cita" la pide ausente (`soloSinCita`), con
  `tieneCitaVigente` en `TarjetaDeal` y como parámetro obligatorio de `respuestasDe` y sus derivadas.
- **SKUs:** el "+" del pago ya no ofrece `sin_clasificar` (`skusActivosDelPrograma`). En producción Comunicarte tiene 5 SKUs activos:
  Programa virtual C1 (697), C2, C3, C4 (797, predeterminado) y 1:1 con creador B C3 ([n]); los de ciclos cerrados siguen activos y
  salen en el "+": decide gerencia si los desactiva. El precio de enero (C4) distinto lo crea gerencia como SKU nuevo.
- **Regla nueva de venta (desarrollo, ADR 0137 enmienda 27-nov):** desde el primer abono, todas las líneas del deal cuentan;
  Completo solo con todas pagadas. Predeterminados hoy: uno por programa (Comunicarte C4 797, Comunícate C2 800, LiderArte
  C1 149, Tactical C4 [n]) y cada deal abierto nace con esa única propuesta. Al agregar otro SKU, la app ofrece reemplazar
  la propuesta (por defecto) o conservar ambas "si de verdad compró los dos". **Pendiente con ok de desarrollo:** el deal de
  Tactical `7b728cef…` (C3 pagada + C4 propuesta) pasa a deber [monto] más con la regla nueva; quitarle la C4 si no la compró.
- **Recorrido local** (`dev:local`, closer): menú con y sin cita, "+" sin `sin_clasificar`, Agregar SKU, sobrepago + Cambiar valor
  vendido, registro del pago. El 402 se comprobó simulando la respuesta (en local el almacén es disco). Regla nueva:
  reemplazar la propuesta y pagar completo → Completo; conservar ambos y pagar uno → Parcial; pagar el segundo → Completo
  (historial sin rebotes, comisión congelada en las dos líneas); subir el valor de una línea en un Completo → Parcial; la
  elección de reemplazo sale en el pago y en la sección SKUs de la ficha, y no sale cuando el deal ya tiene abonos. El
  recálculo de etapa va solo en las acciones manuales (app y MCP), nunca dentro de `asignarLinea`/`editarValorDeLinea`,
  que también corren dentro de `moverEtapa` y de los pagos.
- **Regla nueva (desarrollo):** al trabajar en el repo, los datos de producción se leen directo con `.env.local` en read only
  (`docs/agents/feedback-loops.md`), no con `consultar_datos` del MCP. Pendiente: exponer SKUs en el MCP para gerencia, pauta y closers.

### 21-nov · SKUs por deal en producción: 460, 461 paso 3, 462, 464 y 465 (sesión orquestadora de desarrollo, hijas en Sonnet)
- **En main con CI verde (squash):** #62 (regla: ningún test en local, todo por PR; excepción: los archivos que el CI marque rojos, uno
  por uno), #63 (465: `heredarUmbrales` en `lib/catalogo/objetivos.ts`, por el molde, solo ciclos que empiezan antes), #64 (464 + 460:
  `skus.predeterminado` con backfill del SKU con cupo del ciclo que vende hoy, `abrirDeal` con líneas propuestas, sección SKUs en la
  ficha, abono por línea, sale `concepto` de lectores y escritores, `scripts/recolgar-abonos.ts` en simulación, `lineaParaElCobro` de la
  pasarela que nunca rechaza un cobro: una línea con cupo → esa; sin líneas → ciclo que vende hoy; ambiguo → `sin_clasificar` con nota;
  se retira con el 449), #65 (461 paso 3 + 462: `deal_lineas.comision_porcentaje` congelado con el primer abono, comisión = Σ valor
  vendido × % por línea, dinero por línea, SKUs vendidos, Students por SKU; `deals.comision_porcentaje` sin lectores; sale
  `rellenar-comision`).
- **Producción:** 0158 aplicada (predeterminados: comunicarte C4, comunicate_confianza C2, liderarte C1, tactical C4); 0159 aplicada
  (varios deals con % congelado = 94 con línea con %). Conteo de anuladas: 2 de [n], del deal `bf940c18…`, cada una con un abono colgado;
  el re-colgado lo resuelve con `--aplicar` y ok de desarrollo.
- **Decidido por la padre:** una línea `sin_clasificar` con abono cuenta como venta (ADR 0137 punto 14), también para la pasarela.
  Trinquete de acciones MCP pendientes 98 → 102 (las 4 acciones de líneas, deuda). Tope de `/deals/[id]` 50 → 52.
- **Lecciones:** sin tests locales cada vuelta de CI cuesta ~8 min y los shards destapan rojos nuevos; correr solo los archivos rojos lo
  cortó. Dos hijas generaron la misma 0158: el brief de la segunda debe decir el número que le toca. Una hija rechaza permisos que le
  llegan de otra sesión: la excepción la tiene que dar desarrollo en esa sesión.

### 20-nov (noche) · SKUs: 459, 461, 462 parcial y 464 paso 5 en main (sesión orquestadora de desarrollo, hijas en Sonnet)
- **En main con CI verde (squash):** #59 (459: popup Nuevo SKU, el ciclo nace con él, `skus.nombre`/`skus.slug`, 0157), #60 (461 pasos
  1, 2 y 4: `precioDeReferenciaDelCiclo` en `lib/cohortes/precio-de-referencia.ts`, descuento por línea, crear programa sin ticket ni %,
  sale `sincronizarPrecioDeCohorte`), #58 (464 paso 5: filtros de Deals Ciclo, Nombre del SKU, SKU y Sin SKU, sin cohorte activa por
  defecto; `vigente(dealLineas)` reconoce `anulada_en`; la sesión padre le trajo main y pasó el tablero a `skus.slug` y al precio del
  ciclo), #61 (462 parcial: filtros del Hub y del MCP por SKU con una fuente `lib/queries/filtros-de-sku.ts`; Compras en la ficha del
  lead y en `ficha_de_lead`), y `8ea0cba5` (ADR 0141 + ticket 465).
- **Decidido (ADR 0141):** un ciclo nuevo copia del anterior `costo_por_agenda`, `costo_por_venta`, `roas` y `conversion_agenda_venta`;
  `cupos`, `agendas` e `inversion` no. Sin eso el semáforo y la alerta de Pauta de Juanito se apagan en cada ciclo nuevo.
- **Cómo funciona hoy un deal (verificado en main):** la ficha del deal **no muestra ni deja elegir SKU**. Las líneas se crean solas:
  `abrirDeal` y los cierres (`lib/deals/mover-etapa.ts:715` y `:897`, `valor-vendido.ts:63`, `historico.ts:94`) llaman a
  `asegurarLineaConCupo` con el SKU con cupo del ciclo que vende hoy; "Cambiar cohorte" cambia el SKU de esa línea
  (`cambiar-cohorte.ts:48`); un abono adicional cae en `sin_clasificar` (`abonos.ts:229`). El closer ve cohorte, no SKU.
  `skus.predeterminado` todavía no existe.
- **Pendiente, en orden de prioridad:**
  1. ~~Conteo de líneas anuladas en producción~~ (corrido el 20-nov, solo lectura): **2 de [n]**, las dos del mismo deal
     `bf940c18-9749-49aa-9a8f-ede730e690c8` (mismo SKU `1755d542…`, [monto], anuladas el 11-nov y el 19-nov), que conserva 2 líneas
     vigentes. **Cada anulada tiene un abono colgado (`abonos.linea_id`)**: desde el PR 58 esos 2 abonos ya no suman al saldo de ninguna
     línea vigente. Lo resuelve el 460 (re-colgar abonos de líneas anuladas a la vigente del mismo SKU, con el ok de desarrollo).
  2. Resto del 464 (desarrollo B): migración `skus.predeterminado`, interruptor en la tabla de SKUs, `abrirDeal` con líneas propuestas por
     predeterminado o "Sin SKU", flujos del closer leyendo líneas en vez de `cohorteActiva`, MCP. Es lo que le quita la duda al closer.
  3. 460 (espera al resto del 464, comparte `lineas.ts`): líneas en la ficha del deal (ver, asignar, cambiar SKU), abono por línea, sale
     `abonos.concepto`, re-colgar los `sin_clasificar` con la lista de adicionales de desarrollo. Incluye las líneas en `ficha_de_deal` del MCP
     que el 462 dejó fuera.
  4. 465 (listo para lanzar: el 461 está en main).
  5. 461 paso 3: comisión por línea, espera D9 de desarrollo con gerencia.
  6. Resto del 462 (espera 460 y 461): Vendido, Recaudado y Por cobrar por línea; "SKUs vendidos" en `docs/metricas.md` y en el registro
     con N1 a N9; Students por nombre de SKU.
  7. 463 (destructiva): cuando 459 a 462 estén en producción, avisarle a desarrollo.
- **Lecciones:** una hija mergeó su PR sin pedirlo (el brief decía "PR abierto con CI verde"): los briefs dicen "no mergees". El barrido
  de worktrees borró el worktree de una hija antes de que Codex arrancara: el brief prohíbe correr el barrido mientras Codex trabaja.
  Antes de mergear un PR paralelo, traerle main y repetir el CI (el 61 pasaba sin el 58 ni el 60, que tocan sus archivos).

### 20-nov · SKUs por deal: ADR 0140 y ticket 464 (sesión de desarrollo, solo docs)
- **Por qué:** los closers preguntan "ya vendemos corte 2, me llegó un deal y apareció en la corte 2 pero no estoy seguro". Hoy un deal
  nace con la cohorte de la fecha del día (`abrirDeal` → `cohorteActiva`, `lib/deals/mover-etapa.ts:654`) y el tablero de Deals filtra
  por la cohorte activa (`lib/queries/kanban.ts:303`). Nadie elige ese ciclo. Desarrollo (y el weekly con gerencia): lo que se necesita es
  SKU por deal, y de ahí sale ciclo y programa; gerencia lo maneja todo desde la app, desarrollo no mantiene fechas en código.
- **Decidido (ADR 0140, resuelve D-0, D-2 y D-3 del `docs/norte-del-sku.html`):** interruptor `skus.predeterminado`, varios por programa,
  sin bloqueo (como "Cuenta como cupo"). Todo deal nuevo nace con una línea propuesta por cada SKU activo predeterminado; sin ninguno queda
  "Sin SKU" visible. El ciclo del deal sale de sus líneas. Deals filtra por Nombre del SKU, SKU, Ciclo y "Sin SKU", sin cohorte activa por
  defecto. La ventana de fechas se queda solo para ritmo, proyección, semáforo y alertas.
- **Plan (docs/tasks/376-productos-y-skus.md):** 459 (popup Nuevo SKU, tabla, el ciclo nace con él; sale la pantalla de cohortes; antes
  del 10-dic porque la C3 de Tactical cierra el 15-dic). La sesión del 459 aplica también los "completar" del Norte (quitar los
  `innerJoin(productos)`, H3). Luego 460 (ficha del deal con líneas y abono por línea) y 464 (predeterminados, abrirDeal, filtros de
  Deals, flujos del closer sin `cohorteActiva`) en paralelo en dos worktrees; se mergea primero el 460 y se despliegan juntos: con varios
  predeterminados el abono tiene que elegir línea. 461 a 463 después; no bloquean a gerencia.
- **Abierto:** D-1 (¿cuántos SKUs con cupo por ciclo?, el Norte recomienda uno con índice) y D-4 a D-10 del Norte; D9 (cupo y comisión
  por SKU) con gerencia antes de la comisión del 461. Cuando 459 + 460 + 464 estén en producción, operaciones revisa y configura los SKUs
  y los predeterminados de cada programa.
- **Implementa Codex** vía `/delegate` (effort medium); la sesión verifica con los tests del cambio y aplica migraciones con ok de desarrollo.

### 18-nov · métricas coherentes, MCP analítico y la forma de métrica en main (sesión padre de desarrollo, seis hijas en Sonnet)
- **En main con CI verde (squash):** #34 (421 fase 1), #36 (handoff 17-nov), #37 (auditoría de coherencia), #38 (429: Envíos = completos y
  parciales sin completar; Pauta, landing, proyección, reporte y Origen siguen con «Registros completos», cada cifra declara su universo),
  #39 (419 E-4/E-5, 420 «Solo» y retiro del Info de Pauta, 422 con enlace por programa), #40 (456: la venta cuenta por el día del primer
  pago del ticket, ADR 0136), #41 (auditoría D-13, D-2, D-3, D-8, D-11), #42 (407 fase 1: `consultar_datos` y `definiciones_de_metricas`
  sobre `mcp_lectura`, ADR 0135).
- **Decisiones de desarrollo (18-nov):** `consultar_datos` solo para gerente, paid trafficker y developer; las vistas serán la única fuente de cada
  hecho (fase 2: la app las lee); la venta por el primer pago; Pauta sigue con completos y no debe quedar duda del universo; la tabla de
  Pauta muestra el numerador del ROAS («Vendido de esta cohorte de registro»); los textos nuevos los redacta la sesión y desarrollo los revisa
  en el PR; la UI del 419, 420 y 422 la toma la sesión aunque estaba en el carril de desarrollo B; Canal = plataforma; atajos 7/14/28 sin quitar
  el periodo libre.
- **Hallazgo de seguridad (407):** el primer diseño (`SET LOCAL ROLE` y alcance por `set_config`) dejaba al agente volver a `postgres`
  con `set_config('role','postgres',true)`. Se cambió a un usuario de base propio (`mcp_lectura_login`, sin membresías) y un alcance que
  solo fija `mcp_lectura.fijar_alcance` (SECURITY DEFINER, una vez por transacción). Probado en producción por el pooler: el escape, las
  tablas crudas y el segundo alcance se rechazan.
- **Producción:** 0152 aplicada; el rol tiene LOGIN con contraseña aleatoria que no está en ningún archivo; `DATABASE_URL_MCP_LECTURA`
  en Vercel › Production (sensible). Tras el deploy de `87677ab8`, `capacidades` lista `consultar_datos`. No se llamó desde un cliente.
- **Auditoría:** ventas, vendido, recaudado y caja cuadran al peso entre pantalla, MCP y SQL. D-13 era la tabla de Pauta del MCP con otra
  cohorte que la pantalla. El 422 subía `/hub?seccion=pauta` de 219 a 298 consultas (lineal por programa, contra el 438): se dejó en enlace.
- **No verificado:** suite completa en local (la corre el CI), recorrido visual de lo nuevo en producción, la llamada real a
  `consultar_datos`, cuánto se movieron las ventas por mes con la base viva.

### 18-nov · UI de la forma de métrica: 419 E-4 y E-5, 420 y 422 en commits locales (sesión de UI, rama `claude/ui-forma-de-metrica-fedaf2`, PR borrador #39 de la sesión padre)

**Qué se hizo** (un commit por paso, ninguno empujado por esta sesión): `/hub` Hoy, Comercial y Dinero con la Cifra (totales sumables y una
tasa por programa, `lib/hub/cifras-de-todos.ts`); Mi espacio › Métricas con la Cifra y el universo nuevo «tuyas» (DC-4,
`lib/hub/cifras-de-mi-espacio.ts`); se borra el diálogo `ComoSeCalcula`; 420: la celda de la tabla dice «Solo · …» con corte y se
retira el Info de Pauta; 422: la Pauta de `/hub` con franja de totales, agendas por programa y la tabla semanal de cada uno.
**Decidido por la sesión, pendiente de que desarrollo confirme** (detalle en el 422): un programa sin dato no aporta cero y deja la cifra
«Parcial»; la gráfica de agendas por programa no ofrece Unidad; el cargador de `/hub` Pauta lee la tabla semanal de cada programa, así
que el guardián de consultas de esa pantalla sube de 219 a 298 (esa lectura ya no se esconde en un componente; para el 438).
**Queda:** E-6 y E-7 completos del 419 (rama vieja de Comercial y Hoy por programa dentro de `/hub`, gráficas de Dinero con
`ResumenDeCifra`, Info de Hoy); las cinco cifras sin ficha (Realizadas sin Grain, Llamadas sin resultado y las tres banderas) esperan
el texto de desarrollo; dos frases del diálogo retirado de Mi espacio no están en ninguna ficha; 420: «Ver solo › Canal» y los atajos de 7, 14
y 28 días esperan a desarrollo; claro, 375 px, paid trafficker, `build` y `test:humo` sin verificar en todo lo anterior.

### 17-nov (noche) · rendimiento, MCP, Cifra y Pauta en main; 421 fase 1 en PR con su migración aplicada (sesión de desarrollo, orquestadora)
- **En main con CI verde (squash):** #27 y #29 (447 fase 2 y cierre: el guardián mide cada página con 0 y 4 deals de más y exige el
  mismo número de consultas y 0 idénticas), #28 (411: `resumen_del_hub` con pauta, perdidos, cita a pago y proyecciones; `reasignar_deal`;
  ADR 0134 deja la cesión por el closer fuera del MCP), #30 (419 hallazgo 20), #31 (438 fases A y B1: topes del Hub de programa 66, 82,
  22 y 55; el comparativo de closers de Comercial ya es costo fijo), #32 (respuestas de Pauta), #33 (411 done), #35 (445 escrito con lo
  real de hoy y avance del 438). CI de main verde tras #28 a #30 juntos.
- **Decisiones de desarrollo (17-nov):** Q-1 Power Talk = Comunícate con Confianza; Q-4 Pauta fija la inversión sugerida; Q-5 dos filas
  (ventas por día de cierre y ROAS por día del registro); Q-6 semanas de lunes a domingo; Q-7 el CRM manda desde el 1-oct y el Excel
  anterior se archiva con corte al 30-sep; Q-8 botón Total / Por cuenta para N cuentas; Q-9 descartada; DM-8 aprobada; el CRM es la
  fuente de verdad de agendas (el Excel se llena a mano). Detalle: docs/reportes/respuestas-pauta-2026-11-17.md.
- **421, diseño (desarrollo, 17-nov):** la confirmación es una columna aparte del resultado (`calls.confirmacion` y `confirmacion_en`,
  compartida con el 343 de Juanito), para que marcar Asistió no borre que había confirmado; se puede cambiar o quitar siempre.
  Migración 0151 aplicada en producción el 17-nov. Fase 1 en el PR #34; falta la métrica «Confirmadas» (fase 2).
- **Hallazgos abiertos:** ComunicArte trae varias ventas del Excel sin explicar en octubre y Tactical unas 6 o 7 sin registrar en el CRM
  (2 a 8-nov); los comprobantes de WhatsApp no traen nombre, así que cerrarlo pide que Pauta o los closers pasen las ventas por correo.
  Los avisos de pendientes de Juanito (428) sí salen a la hora; el cuello es el hábito y el atraso (closer A y closer B varias citas sin
  resultado al 14-nov; desarrollo decide si se limpia). 419: desarrollo decide si «Entró a caja» sin abonos muestra USD 0,00 o «—».
- **Pendiente de desarrollo:** revocar y reemitir el token Bearer personal del MCP que quedó impreso el 14-nov (Ajustes › Conexiones IA).
  Dependabot tiene 6 PR abiertos (#18 a #26); el #21 sube TypeScript de 5.9 a 7.0 y pide revisión antes de mergear.

### 15-nov (noche) · 437 done; 447 fase 1 con CI verde en el PR borrador #24 (rama `t447`) (sesión de desarrollo, Codex por /delegate)
- **437 cerrado:** CI verde de `282c34e2` (el shard 3 se cortó una vez por el tope de 480 s, sin test rojo, y pasó al
  re-correrlo). Tracker y `status:` en `done`.
- **447, decidido:** la memoria por solicitud se activa en el test con `vi.mock` de `@/lib/db/por-solicitud` (fábrica real,
  `esLaBaseDeLaApp: () => true`, un `Map` por corrida con `abrirSolicitud()`). Medido contra AsyncLocalStorage: mismo costo
  (200 mil lecturas, 34 a 57 ms ambas); se eligió `vi.mock` porque no toca producción. Las páginas se miden con un cargador
  puro en `lib/` (`cargarDatosDe<Pagina>(db, entrada)`) que la página y el test importan.
- **447, hecho en `t447` (WIP, sin tests corridos):** las tres filas de AGENTS.md › Contratos (el 445 las cita);
  `tests/consultas-por-pagina.test.ts` (presupuestos de `/hub` ×4 secciones y `/mi-espacio` closer, 3 contra 6 programas,
  los cuatro mordiscos más el control, trinquete de cobertura de `app/**/page.tsx` con `PENDIENTES_447` y `SIN_CONSULTAS`);
  `lib/queries/hub-todos.ts`, `lib/mi-espacio/cargar-datos.ts` y `lib/mi-espacio/datos-{notificaciones,metricas,canales,por-decidir}.ts`
  (las cuatro tabs quedaron como vistas síncronas).
- **447, después (Claude, misma sesión; PR borrador [#24](https://github.com/Retia-Agencia/retia-metrics/pull/24), CI verde
  en `db2f7c90` con build):**
  - Mi espacio: `cargarDatosDeMiEspacio` lee la tab elegida (notificaciones, métricas, canales, por decidir) y las cuatro tabs
    solo dibujan. Para el developer en vista `todo` no lee membresías ni tabs: la página le devuelve el mensaje del dueño antes,
    como en `282c34e2` (el `!esAccesoTotal` de Codex era correcto; mi "revert" lo rompió y `tests/mi-espacio.test.ts` lo cazó).
  - `/hub`: `cargarDatosDeHub` corre pauta, origen, comercial y "¿Vamos a llegar?" en paralelo; la página dibuja
    `VamosALlegarVista`.
  - **El guardián cazó dos repeticiones reales en `/hub`, ya quitadas:** `inicioDeLaVidaDelPrograma` (`lib/queries/cohorte-del-hub.ts`,
    la pedían la vista de todos y el reporte diario: 6 idénticas en Hoy) y `dealsDeLaEscalera` (`lib/queries/escalera.ts`, la clave
    de `cargarEscalera` llevaba `ahora` y el rango: 3 en Comercial).
  - `medir()` devuelve además las sentencias idénticas y el guardián las imprime al fallar (dice CUÁL, no solo cuántas).
  - Topes de `/hub` = lo medido en el CI para 3 programas sembrados ANTES de quitar esas idénticas (185, 263, 219, 167): no son
    comparables con la tabla del 437 (dev:local). Se pueden bajar al conteo nuevo.
- **Fase 1 en main (`948ea4ee`, squash de #24, CI verde y despliegue de Vercel completo).** Recorrido en `dev:local` (15-nov, puerto 3447,
  un subdominio por rol): `/hub` en Hoy, Comercial, Pauta y Dinero (escalera y operación por programa, Pauta y origen, "¿Vamos a
  llegar?" en todas); `/mi-espacio` del developer (mensaje del dueño), closer (Notificaciones con chips, búsqueda y Re-agenda, Métricas
  por programa y Todos, Info), gerente (Por decidir) y paid trafficker (Canales). Todo 200, consola limpia, cero errores de servidor. El
  aviso de Calendly en Info es de la base local (token inválido), no del cambio.
- **Topes exactos (`7f41ff46`, squash de #25, CI verde):** el guardián falla si una página usa MENOS que su tope y dice el número
  nuevo. `/hub` Hoy 179, Comercial 260, Pauta 219, Dinero 167; `/mi-espacio` closer 18 (todos medidos en el CI, 3 programas sembrados).
- **447, falta solo la fase 2** (desarrollo la hace en otra sesión): (4) fase 2: `/p/[programa]/hub` y el resto de `PENDIENTES_447`, revisando que
  ningún componente asíncrono lea datos fuera de su cargador; (5) con todo, 447 a `done` en el tracker y en su `status:`.

### 15-nov (tarde) · 437: cero consultas idénticas en el Hub y Mi espacio, sin commitear (sesión de desarrollo)
- **Estado:** el código está **sin commitear en el checkout principal** (12 archivos de `lib/` más los tickets 437, 445, 447 y
  el tracker). `AGENTS.md` también aparece modificado: lo reescribe `next dev`, no va en el commit. Falta commit, push y CI verde
  (tests del cambio y build: la Mac no tenía aire, 9 GB de swap); con el CI verde, 437 pasa a `done`.
- **Medido en dev:local:** 0 idénticas en las 13 rutas del estudio, `/mi-espacio` de closer incluido (62 → 34 consultas). Tabla y
  causas en `docs/tasks/437-una-lectura-por-solicitud.md` ("Segunda pasada"). Abono de [monto] en el deal de lead V (base
  local): saldo 497 → 397 sin recargar.
- **Hallazgo de fondo (desarrollo: "no puede volver a pasar"):** ningún test vio estas idénticas. El presupuesto del 436 mide funciones y
  no páginas, y en PGlite `unaVezPorSolicitud` lee directo. Quedó el **447** (contrato y guardián por página, adelantado del 445).
- **Visto de paso:** `idsConNovedadCalendly` pide 500 por grupo y `novedadesCalendlyDeUsuario` recorta a 50 sin aviso. Anotado en
  el 437; sin ticket todavía.

### 14-nov (noche) · checkpoint cp-20261114-2, fichas de los recorridos de Comercial (419 E-3 desbloqueado) y 429 D-1 decidido (sesión orquestadora de desarrollo, Codex por /delegate)
- **Checkpoint:** tag `cp-20261114-2` sobre `6b225924` (CI verde). 430, 415 y 401 a `done` con sus casillas verificadas; 431 a 434 siguen
  `en main` con lo comprobable marcado (faltan sus recorridos visuales, anotado en cada ticket); 339 pasó de `todo` a `en main` (el código
  está desde el 28-oct, `296cf639`; falta el caso real de closer B).
- **Desarrollo B estaba detenido desde el 13-nov** en 419 E-3 Comercial por 15 claves sin ficha. Se rastreó cada cifra contra las reuniones
  (Gerencia 30-sep GC-33, Pauta 29-sep PT-34, weeklies 3 y 13-nov), el HubSpot de Gerencia (`comercial.md` §9.7), los reportes diarios de
  operaciones y el boceto; la tabla con el fundamento quedó en `docs/diseno-cifra-y-pauta.md` §2.2 «Comercial · los recorridos». Conversión por
  etapa y Días en la etapa no las pidió Gerencia: **desarrollo decidió dejarlas** (14-nov).
- **Hecho (`5676be06`):** 6 fichas nuevas (`embudo_comercial`, `conversion_por_etapa`, `tiempo_en_etapa`, `dias_cita_a_pago`,
  `perdidos_por_motivo`, `ticket_perdido`) y `explicacionesDeRecorridos()` en `lib/metricas/explicacion.ts` (variantes sobre fichas
  existentes, escalones emparejados por nombre); `lib/escalones.ts` puro con el catálogo de la escalera (`lib/queries/escalera.ts` lo
  re-exporta); MCP: tres conceptos como «Pendiente en el MCP» con trinquete propio en vez de una vía falsa (`docs/mcp.md`). Ninguna cifra
  cambió. Nota para desarrollo B en el ticket 419 (`fbbfacbc`, CI verde). Desarrollo B ya había empujado E-3 Dinero (`1f0111f1`).
- **Lo que Codex atajó parándose (bien):** dos claves sin base (`citas_sin_marcar` → `citas_pendientes`, `ventas_sin_llamada` → grupo de
  la escalera), la palabra «ticket» prohibida en explicaciones (se usa «precio de lista de la cohorte», el rótulo no cambia) y el guardián
  de cobertura del MCP. **Lo que atajé yo en la revisión:** `explicacion.ts` (puro) importaba valores de un módulo que carga `lib/db`
  (riesgo de `Module not found: 'fs'`) y cuatro variantes sin el texto aprobado.
- **429 D-1 decidido por desarrollo:** opción B, Envíos cuenta completos y parciales con las dos cifras a la vista. Falta el código (primer punto
  del prompt).
- **Sesiones paralelas abiertas por desarrollo:** 243 (`/nerd-stats`), 363 y 364 (364 ya empujado, `c2e7c554`) y Juanito (428, 408, 426). Sus
  resultados no se revisaron desde aquí.
- **No verificado:** suite completa en local (la corre el CI), `npm run build` local (el cambio no toca componentes cliente), la app abierta.

### 14-nov (tarde) · B-1 a B-7 hechos con Codex y empujados; checkpoint cp-20261114-1 (21671073, CI verde); migraciones 0144 y 0145 aplicadas
- **Hecho (sesión de desarrollo, carril D, Codex por /delegate, yo revisé cada diff):** B-1 411 F4 (bytes y consultas por llamada en `mcp_llamadas`, `scripts/informe-mcp.ts`, `scripts/explain-hechos.ts`); B-2 411 F5 (`tests/mcp-evaluaciones.test.ts`, 8 pasan y 1 `it.todo`: la cesión A-177 no es una acción del MCP); B-6 429 (Envíos documentado como hoy: solo completos; regla de `objetivo_semana` con ejemplo; `agendas_meta` con clave propia); B-3 358 (mensaje de WhatsApp con `cop`/`num`/`pct` y rótulos del vocabulario, test dorado contra Pauta); B-4 427 (`/hub/reporte`); B-5 428 (`/api/pendientes/avisos` y `/confirmar`, secreto `SEMAFORO_SECRETO`); B-7 (Form30x fuera del código).
- **Decisión de desarrollo (14-nov):** el costo por agenda del semáforo es con las agendas de Meta (ADR 0088); el registro se corrigió a `costo_agenda_meta` (`lib/reporte-whatsapp/conceptos.ts`, `lib/metricas/pendientes.ts`).
- **Migraciones aplicadas en producción (14-nov, con el ok de desarrollo):** `0144` (tabla `avisos_pendientes_closer_envios`, con RLS) y `0145` (sin el valor `form30x` en el enum ni las columnas `form30x_*` de `sources`); verificado: 147 migraciones, 10 fuentes intactas. El primer CI de este lote salió rojo por 4 fallos míos (RLS de la tabla nueva, `scripts/explain-hechos.ts` con el driver, `agendas_meta` sin cobertura MCP, nombre "Agendas según Meta" sin aprobar) y un test viejo de `llamadas-del-deal`; todo arreglado en 21671073.
- **Abierto para desarrollo:** (1) 429 D-1: pidió completos y parciales con los parciales aparte, pero Envíos cuenta solo completos y los parciales no se muestran aparte; documentado como provisional, nada se movió. (2) 428: "comprobante por confirmar" no existe como chip de Mi espacio, quedó fuera del aviso; falta cargar el WhatsApp de cada closer y probar con Juanito (en su repo). (3) 427: `/hub/reporte` abre en producción con las tres secciones y el pie; la impresión reutiliza el CSS global de `#reporte-diario`; falta que operaciones la valide contra su reporte y revisar que en un día pasado dice "hoy" ("Entró a caja hoy", "Leads de hoy"). Además `agendas_meta` quedó declarada en la cobertura del MCP vía `resumen_del_hub`, pero esa herramienta aún no devuelve cifras de pauta (hueco real). (4) El token del MCP salió impreso en el chat de esta sesión: revocarlo y emitir otro en Ajustes › Conexiones IA.
- **411 F5, prueba real (14-nov):** Claude Code conectado a `/api/mcp`; ventas de Comunicarte en octubre-2026: MCP (`resumen_del_hub` y `consultar_hechos`) 28, consulta independiente a la base 28. Hub en pantalla (Dinero, todas las cohortes, octubre): vendido [monto], recaudado [n], por cobrar [n], entró a caja [n], idéntico al MCP. Ojo: Comercial trae por defecto el filtro de cohorte C3, otra población. El mensaje de WhatsApp no imprime ventas: su paridad con Pauta la cubre `tests/numeros-dorados-whatsapp.test.ts`.
- **B-7 en detalle:** borrados `lib/form30x/`, `lib/ingesta/{adaptador-form30x,leer-form30x}.ts`, `app/api/cron/form30x/route.ts`, 3 tests y 2 fixtures; ADR 0092 y 0093 movidos al índice de retirados. La migración 0145 (con `lock_timeout`) cambia el enum recreándolo, quita `sources.form30x_form_id` y `form30x_leido_en` y re-crea `sobres_crudos_origen_chk` sin `form30x_api`; medido antes: 0 fuentes, 0 sobres y 0 columnas con dato; `sobres_crudos` tiene ~[n] filas.
- **Un error mío del lote, corregido:** el commit del costo por agenda del semáforo (`f939b581`, decisión de desarrollo: es con las agendas de Meta) se quedó en una rama que no entró a main; se trajo con cherry-pick después. Moraleja: tras ramificar por cadena, verificar con `git branch --contains <commit>` que cada decisión posterior llegó a la rama que se empuja.
- **Notas de entorno:** el sandbox de Codex no escribe `index.lock` (commit lo hace Claude); `rm -rf` y `cd` al checkout principal desde un worktree están bloqueados por hooks; `drizzle-kit migrate` corre desde un worktree con `DATABASE_URL_DIRECTA` exportada desde el `.env.local` del checkout principal (sin imprimirla); el navegador integrado entra a producción con la sesión de desarrollo.
- **No verificado:** suite completa en local (la corre el CI), `npm run build` local, la vista de impresión de `/hub/reporte`, ningún aviso real de 428.

### 14-nov (madrugada, 2.ª parte) · todas las migraciones de base aplicadas; lo que queda es código de Codex y decisiones de desarrollo
- **401 completo en base:** M9 `0141` (`leads`, 11 columnas y 2 índices, todo vacío o constante) y M10 `0142` (`calls`: `closer_id` y `motivo_perdida` vacías, `cohort_id` copia del deal; 2 de 740 decían C3 con el deal ya en C4) aplicadas con el ok de desarrollo. **ADR 0131** reemplaza la cita errónea al 0126; ticket 401 `en main` (pasa a `done` con el checkpoint verde que incluya `0141`/`0142`).
- **411 F4, base:** `0143` agrega `mcp_llamadas.bytes_respuesta` y `consultas`. Falta el código.
- **Decisiones escritas en tickets:** 427 (`window.print()`, secciones del Hub "todos", valida operaciones con gerencia), 428 (D-1 y D-4 de desarrollo; D-2 y D-3 provisionales, falta su ok), 429 (Envíos completos y parciales aparte; `agendas_meta` con clave propia, recomendada).
- **Desarrollo B:** el «parcial» del Hub (390 casilla 4 y 351) quedó como brief en el ticket 390, sección "Para desarrollo B".
- **Código pendiente, todo en `docs/agents/briefs-codex-14-nov.md` (B-1 a B-6):** 411 F4 y F5, 358 (espera DM-1), 427, 428 (su migración la genera la sesión principal) y 429. Cuota de Codex desde el 14-nov 1:16 a.m.
- **No verificado:** suite completa, `npm run build`, la app abierta.

### 14-nov (madrugada) · checkpoint `cp-20261113-3`, 401 M11 a M14 aplicadas y 390 medido (sesión de desarrollo, carril D, sin Codex: cuota hasta las 1:16 a.m.)
- **Checkpoint:** tag `cp-20261113-3` sobre `bc1b3740` (CI verde, 4 jobs). Worktrees `r368`, `f3-conceptos`, `deuda-390` y `t358` borrados (sus commits ya estaban en main con otro hash). Quedan 6 worktrees de otras sesiones (`403-f2`, `408-aviso-cs`, `411-f2-ola2-*`, `419-e1`, `festive-rosalind-*`): no se tocaron.
- **401, aplicadas en producción con el ok de desarrollo, una por una (ref `<ref-del-proyecto>`, sin transacciones abiertas, `lock_timeout 5s`, sin CASCADE):** M11 `0137` (`submissions`: `estado_hoja` idéntica a `calificacion` en las [n] filas; las otras dos, 0 filas), M12 `0138` (`users.calendly_email` 0 de 28; `programs.record_personas_por_dia_habil` valía 73 Comunicarte y 30 Tactical, sin lector ni rastro; el emparejamiento de Calendly usa `miembros_programa.calendly_email`, 58 tests en verde), M13 `0139` (`sync_runs` vacía, `change_log.sync_run_id` 0 de [n], tipo `estado_sync`), M14 `0140` (`canales` 26 filas y `areas` 3, respaldo en `docs/auditoria-datos-2026-11/canales-y-areas-antes-de-m14.json`; `change_log` conserva su historia).
  🩸 En M13 el `generate` puso `DROP CONSTRAINT` después de `DROP TABLE ... CASCADE` (fallaría, caso 0020): se reescribió a mano en orden y sin CASCADE; M14 también.
  **Faltan M9 y M10** (`leads` y `calls`, con su código ya fuera): la base aún tiene `leads.pais/estado/cohort_id` y `calls.closer_id/cohort_id/motivo_perdida`; y la regla N8. Ojo: el ticket cita "ADR 0126" para estas migraciones, pero el 0126 es ROAS proyectado; hay que corregir la cita o escribir el ADR.
- **390, casilla 3 medida (solo lectura):** no hay subida visible con el chip (7-nov). Comunicarte y Tactical siguen en 8 a 12 % con resultado en las semanas recientes; Confianza en 67 a 76 %. Tabla en el ticket. Repetir hacia el 21-nov. Siguen abiertas la 4 (el «parcial» del Hub, 351, toca `lib/hub/`) y N8.
- **No hecho:** 411 F4 y F5, 358 (todo es código: espera a Codex), 427, 428 y 429 (esperan las decisiones de desarrollo).
- **No verificado:** suite completa (la corre el CI), `npm run build`, la app abierta.

### 13-nov (cierre) · main en verde, carril D hasta el 368 y estado de los dos carriles (sesión de desarrollo, tres Codex en worktrees)
- **Main en verde:** CI success en `f8ded346` (incluye lo de desarrollo B, `bb1ff447`). Último checkpoint con tag: `cp-20261113-2` (`32818b16`);
  lo posterior (390 deuda, 411 F3, 368, 358 tests, tickets 427 a 429) aún no tiene tag: el siguiente checkpoint lo cubre.
- **Paso 0.** El rojo de E-1 eran `deals_sin_dueno` y `ventas_sin_anuncio` sin `criterioDeCloser` (ahora `dueno_del_deal`) y el guardián de
  sinónimos, que cazaba "Agendas por día" y "Registros de pauta/sin origen": quedan como `NOMBRES_APROBADOS` por frase exacta (boceto aprobado).
  Si desarrollo prefiere renombrar a Agendadas/Envíos, es un cambio de copia del boceto.
- **390 deuda (`60b5eef9`).** `dashboard.ts`, `proyeccion-roas.ts` y `tasas-del-grupo.ts` usan los estados de `lib/deals/resultados-de-llamada.ts`
  (`agendadaSql`, `showSql`, `estaAgendada`...). Queda `components/dashboard/hoy/citas.tsx` (Hoy, carril P). Abiertas: cobertura medida (citas pasadas
  sin resultado por semana, antes y después; consulta a producción), el "parcial" del Hub (351) y N8.
- **411 F3 completo (`06a80349`).** `CONCEPTOS_SIN_LISTA_EN_EL_MCP` (48, trinquete) y `capacidades({ concepto })`. Las 48 razones las escribió Codex leyendo
  fichas; no se verificó una por una contra los hechos reales. Faltan F4 (medición, migración propia) y F5 (descubrimiento y evaluaciones).
- **368 (`f52830d8`).** Regla puntual del Re-agenda en `lib/deshacer/reagenda.ts`. Efecto lateral a revisar: `moverEtapa` ahora deja rastro de TODO cambio de
  pendiente (antes solo en correcciones) y `rastro.ts` tiene la llave `desdeDeshacerReagenda` (el guardián del motor la acepta solo en ese módulo).
- **358 (`f8ded346`, sin cerrar casillas).** `tests/reporte-whatsapp-registro.test.ts` + `lib/reporte-whatsapp/conceptos.ts` (hoy una sola métrica tipada,
  `costo_por_agenda`; gasto y agendas del mensaje aún no tienen clave) y `tests/adr-de-las-filas.test.ts` (sin citas rotas). Faltan: rótulos y formato del
  mensaje desde el vocabulario (cambio visible: confirmar con desarrollo y Juanito, DM-1) y el dorado mensaje = Hub › Pauta. DA-7 espera a Gerencia.
- **Tickets nuevos (decididos hoy por desarrollo):** 427 PDF del reporte diario con todos los programas (D-1 a D-3 abiertas), 428 push de Juanito por registros
  pendientes (D-1 a D-4), 429 tres textos del registro sin fuente (Envíos, compensación de `objetivo_semana`, `agendas_meta`; D-1 y D-2).
- **Codex:** la cuota se agotó a las 21:38 y vuelve el 14-nov 1:16 a.m.; los tests del 358 los escribió Claude por orden de desarrollo.
- **Lo que falta, de desarrollo (carril D):** el checkpoint (CI verde, tag `cp-AAAAMMDD-N`); 401 (migraciones M11 en adelante, una a una, con su ok antes de aplicar
  en producción); resto del 358; 411 F4 y F5 (incluye conectar un cliente real y comparar una cifra MCP = Hub = WhatsApp); 390 (3 casillas); responder 427, 428
  y 429; carril H (operaciones antes del 30-nov, Q-1 a Q-9, DM-8, creador E, login de gerencia, sesión presencial con gerencia el vie 20-nov 8:00 a 12:00, ver `docs/plan-reparto.md` §4).
- **Lo que falta, de desarrollo B (carril P, 419):** E-2 va por constructores puros sin tocar pantallas: hechos Comercial (cifras clave, tabla de closers, recorridos), Dinero,
  Hoy (cifras, embudo, citas, pendientes y closers) y Norte (`bb1ff447`). Falta el punto de las gráficas de Dinero y lo que su "Falta de E-2" nombra en el ticket 419.
  Luego **E-3** (las pantallas, una pestaña por commit: Comercial → Dinero → Hoy → "¿Vamos a llegar?", con `npm run build` en cada commit y comparado con el boceto en
  claro, oscuro y 375 px; la tabla §2.2 ya la aprobó desarrollo el 13-nov), E-3 de Hoy debe sacar la deuda de `components/dashboard/hoy/citas.tsx` (390); luego «Ver solo»,
  414, 415, 422 y E-4 a E-7. Tiene que estar con Comercial hecho para la sesión del 20-nov. No toca `lib/metricas/registro.ts` (carril D).
- **No verificado:** `npm run build`, la app abierta, la suite completa en local (la corre el CI).

### 13-nov (noche) · 419 E-1, 390 y 411 F3 en main (sesión de desarrollo, carril D, tres Codex en worktrees)
- **419 E-1 (`cfe27fd0`).** El texto de las explicaciones vive en la ficha; `explicacionDe` + `VARIANTES_DE_PAUTA` en
  `lib/metricas/explicacion.ts`; puente borrado. Claves retiradas: `citas_realizadas` (→ `shows`) y `llamadas_sin_resultado`
  (→ `citas_pendientes`). Decidido en la sesión con el diccionario como fuente: descuento promedio en dos claves (USD y %); la
  escalera es un concepto (`ventas_por_escalon`) con el escalón como dimensión; `escalera_sin_resultado` tiene clave propia porque su
  predicado incluye Cierre Perdido. Detalle, lo que no tuvo fuente (Envíos completos o parciales, compensación de `objetivo_semana`) y
  el mapa de nombres para `lib/hub/` del carril P en el ticket 419, "Avance".
- **390 (`ca0c5621`).** Guardián de show y cita sin resultado y dorados de Comercial (Hub = MCP; el semáforo no pinta estas cifras).
  Deuda nombrada en el guardián: cuatro lecturas reescriben el predicado (`components/dashboard/hoy/citas.tsx`,
  `lib/queries/dashboard.ts`, `proyeccion-roas.ts`, `tasas-del-grupo.ts`). 390 sigue "en main" (casillas 3, 4 y N8).
- **411 F3 (`2a6febce`).** `lib/mcp/cobertura.ts` (137 server actions: 12 expuestas, 96 pendientes, 19 fuera, 10 lectura; trinquete
  96) y su guardián. Hallazgo: la app no tiene server action para anular una llamada (solo al deshacer); `anular_llamada` va en
  `ACCIONES_SIN_PAR_EN_LA_APP`. Falta en F3 la cobertura por concepto del registro (se dejó para después de E-1). `docs/mcp.md` §7.
- **No verificado:** suite completa (9 GB de swap; la corre el CI de los tres pushes), `npm run build` (ningún componente cliente
  tocado), la app abierta. **Retomar:** checkpoint verde; 411 F3 cobertura por concepto; carril P E-3 con el mapa de nombres.

### 13-nov (noche) · Paso 0, §2.2 aprobada y 0136 (sesión de desarrollo, carril D)
- **Paso 0:** tag `cp-20261113-1` sobre `a61412ea` (CI verde, 4 jobs). 403 y 367 a `done`. 368: nueve casillas marcadas con su
  test de `tests/deshacer.test.ts`; sigue "en main" por la casilla de la enmienda (regla del Re-agenda, camino 2, sin construir).
- **Carril H** (plan-reparto §4): operaciones antes del 30-nov, creador E, login de gerencia, sesión del 20-nov. PDF de todos los
  programas y push de Juanito **sin ticket, esperando que desarrollo decida** si se abren.
- **§2.2 de `docs/diseno-cifra-y-pauta.md`:** la redactó una hija en Sonnet desde `docs/metricas.md`; revisada fila a fila en
  Comercial; "negocio" pasó a "deal" (N4). **Aprobada por desarrollo** con respuestas: una clave por concepto (Realizadas, Sin resultado),
  todo lo visible registrado, y Asistencia / De cita a venta leídas **por persona sobre el grupo** (es lo que hace el código, ninguna
  cifra se mueve). Si desarrollo quisiera "todas las ventas ÷ todas las agendas del periodo", es otro número y otro ticket (enmienda de D-A).
- **415, migración 0136 aplicada en producción** con el ok de desarrollo (verificado: enum con `costo_por_venta` y CHECK con él).
  🩸 La 0133 había retirado ese valor "por no tener lector": volver es coherente (el 415 es el lector), pero el 415 no veía que el
  CHECK de moneda rechazaría un objetivo en COP; la 0136 lo rehace comparando `metrica::text`, porque un valor recién agregado a un
  enum no se puede usar como literal en la misma transacción. Código en `84f6d23c` (su mensaje dice "sin aplicar": se aplicó antes
  del push). 415 queda "en main", falta checkpoint.
- **Pendiente:** 419 E-1 (Codex), 390, 411 F3. Desarrollo B empujó en paralelo 419 E-2 de Comercial y Dinero (`lib/hub/`).

### 13-nov · Revisión del Hub, las métricas y el MCP; la Cifra pasa a todo el Hub (sesión de desarrollo, solo documentos)
**Qué pasó.** Desarrollo pidió una revisión de solo lectura de los tres frentes (métricas, UI del Hub, MCP) contra lo pedido por
Gerencia (weekly 3-nov) y Pauta (7-nov). Reporte: `docs/reportes/revision-hub-metricas-mcp-2026-11-13.md` (estado por frente,
tickets cerrados y abiertos, hallazgos H-1 a H-8, orden recomendado). **Sin código de producción, sin migración, sin commit.**
**Hallazgo principal (H-1).** La "forma única de métrica" solo existe en Pauta y el semáforo: `CifraDeMetrica` se arma en cuatro
módulos de `lib/pauta/` y `lib/semaforo/`; Hoy, Comercial, Dinero, "¿Vamos a llegar?", `/hub` y Mi espacio siguen con
`CifraConLista` (14 archivos) y `CifraDeRazon` (7). El 419 le dejaba el resto al 403 F4, que cerró sin escribir un solo texto de
explicación (0 `que:` en 52 fichas), y el puente `lib/metricas/explicaciones-de-pauta.ts` quedó sin que nadie lo pasara a la ficha.
**Decidido por desarrollo (13-nov):** Hoy, Comercial y Dinero pasan a la Cifra **antes** de seguir con Pauta. Y que no se escriban
tickets de cero si ya hay uno que cubra: se enmienda.
**Enmendados (cada uno con su sección "Enmienda 13-nov" y casillas nuevas):** 419 (alcance a todo el Hub: inventario por archivo,
DC-1 a DC-4, fases E-0 a E-8, riesgos); 414 (toda celda que abre lista cuenta lo mismo que su lista); 422 (costura con 419 E-4);
411 (F3 en detalle: unas 150 server actions clasificadas por nombre contra 12 acciones del MCP, cómo se construye el guardián,
`docs/mcp.md` §7 contradice a §3; `status` a `en curso`); 368 (deshacer un no show deja el pendiente Re-agenda: dos caminos);
390 (guardianes de show y cita sin resultado, dorados de Comercial); 358 (WhatsApp consume el registro; título del ADR contra el
diccionario); 359 (el Inbox infiere «Sin UTM»). Tracker con la nota en cada fila. `docs/plan-reparto.md` §4: "Reordenada el
13-nov", con el paso 0 de higiene, las decisiones que frenan, el orden por carril (propuesto) y los dos prompts.
**Verificado.** `main` en `65c2c3af` (416); `fdc36b0d` con CI verde, así que la casilla F2 del 411 queda confirmada. El CI de
`65c2c3af` no se miró. La coherencia tracker contra archivo de los tickets tocados se comprobó a mano con la misma
regla del guardián (estado con que empieza la celda = `status:` del archivo); `tests/tracker-coherente.test.ts` **no se corrió**
(4,5 GB de swap): lo corre el CI al empujar.
**No verificado.** No se abrió la app, no se consultó producción y no se comparó ninguna cifra entre Hub, MCP y WhatsApp: es la
prueba de aceptación pendiente del frente de métricas. La clasificación de server actions del 411 es por nombre.
**Decidido después, el mismo día.** DC-1: el botón Info se retira (no la recomendación, que lo dejaba como índice). DC-2: el
universo vive en la cifra y se pinta como en el boceto, sin saturar. DC-3 y DC-4: sí. 368: camino 2, regla puntual en
`lib/deshacer/`. Todo escrito en el 419 y el 368.
**Retomar.** (1) desarrollo: paso 0 de higiene. (2) Carril D: 419 E-1. (3) Carril P: cerrar el 416 y 419 E-2 de Comercial.
(4) Carril H: Q-1 a Q-9, DM-8 y la sesión con gerencia usando el Hub comercial, que el repo no registra como hecha.


### 13-nov · 411 F2 ola 2: el MCP registra dinero, resultados de llamada y anulaciones (sesión padre de desarrollo, una hija)
**Hecho (`125af01c`).** Diez acciones nuevas en `ACCIONES` (`lib/mcp/acciones/`), cada una sobre el MISMO caso de uso de `lib/` que
la server action: `marcar_show`, `pegar_grain`, `corregir_resultado`, `marcar_fallida`, `asignar_llamada_suelta`, `registrar_abono`,
`cambiar_plataforma_de_abono`, `anular_deal`, `anular_abono` y `anular_llamada`. La vista previa ejecuta el caso de uso dentro de una
transacción que se revierte (`lib/mcp/acciones/ensayo.ts`), así que no hay reglas copiadas en el MCP. **Una guarda de alcance**,
`lib/deals/alcance.ts` (deal, llamada y abono), que responde 404 en la app y en el MCP (la ola 1 respondía 403 en `mover-deal.ts`).
Anular salió de las server actions a `lib/deals/anular.ts`. Calendly y Grain se llaman después del commit (`diferido` en
`confirmar_cambio`; en la app, `marcarFallida` = `marcarFallidaSinCalendly` + `ejecutarCancelacionDeCita`). La huella de las
acciones de abono cubre saldo y abonos vigentes. El origen de cada movimiento se lee en la ficha («desde la app», «desde el
asistente», nada si es anterior al 13-nov) y en `ficha_de_deal`; salió de `SIN_LECTOR_CONOCIDOS`.
**Decidido por desarrollo (13-nov):** guarda única ya; sin reagendar ni agendar (reservan en Calendly); `cancelada` y asignar suelta entran
avisando que cancelan en Calendly y que deshacer no lo restaura; el enlace del comprobante es OBLIGATORIO en el MCP (sin él, el abono se
registra en la app: evita meter deals a Abonado o Completo sin revisar), única regla del MCP más estricta que la app; las anulaciones
NO se deshacen, como en la app (corregido el D3 del ticket). Por la misma regla «igual que la app», tampoco se deshacen en un paso
`marcar_fallida`, `asignar_llamada_suelta`, `corregir_resultado`, `marcar_show`, `pegar_grain` y `cambiar_plataforma_de_abono`; solo
`mover_etapa` y `registrar_abono` devuelven evento.
**Hallazgo de la app, sin tocar:** deshacer el resultado de una llamada no_show o cancelada la devuelve a agendada pero deja puesto el
pendiente Re-agenda (fijado en `tests/mcp-acciones-ola2.test.ts`, «hallazgo: …»). Merece ticket propio.
**Verificado:** la hija corrió typecheck, lint, build, `tests/mcp-acciones-ola2.test.ts` (33), 41 guardianes y 45 archivos de dominio;
revisión adversarial de Codex con un hallazgo alto, resuelto; ficha en claro, oscuro y 375 px. La padre revisó el diff y pidió leer el
«después» de la vista previa del ensayo, no escribirlo a mano (marcar_fallida, anular_llamada y cambiar plataforma). **No verificado
en local:** la suite completa (6 GB de swap; la corre el CI). **CI:** `125af01c` salió rojo solo por el tracker del 414
(heredado de `401cdeea`: tracker «todo», archivo «en curso»); `d1b817ee` lo alinea y su CI quedaba corriendo al cerrar. **La casilla
F2 del 411 se marcó a pedido de desarrollo con ese CI aún corriendo**: la próxima sesión confirma que `d1b817ee` salió verde; si
no, desmarca y arregla primero.
**Pendientes nombrados (`docs/mcp.md`):** reagendar y agendar; reversión compuesta de una operación; deshacer una anulación; crear
plataforma (catálogo, grupo C). **Sigue en el 411:** F3 (guardián de cobertura), F4 (medición, migración), F5 (descubrimiento y
evaluaciones), y la configuración del programa (grupo C). La cesión de deal A-177 espera su ADR y su pantalla (D5).

### 12-nov · 411 F0 y F1 cerrados; 423 y 424; seguridad (sesiones de desarrollo)
**Hecho.** 411 F0: D1 a D6 respondidas por desarrollo y `scripts/informe-mcp.ts` (solo lectura) como línea base. 411 F1 (`cdae5a0a`,
`597129c9`, `5c19bd52`): búsqueda global por programa, filtros por nombre o id sin 0 silencioso, `consultar_hechos` sobre seis hechos
con paginación en SQL, opciones de filtros aparte; dueño y registrado_por ocultos a quien no cumple `veEquipoComercial`. 423 (la
plataforma de pago es obligatoria en el abono) y 424 (descargar leads e historia desde la lista de cada cifra), done con
`cp-20261112-2`. Seguridad olas 1 a 4 (Next 16.4.6, Zod 4.6.7, Code Scanning, link de Calendly validado por host, Dependabot).
El detalle vive en el ticket 411 y en sus commits.

### 11-nov · La llamada de un deal anulado no cuenta en ninguna lectura; Asistencia de Pauta enlaza a su lista (sesión de desarrollo, desde el aviso de desarrollo B en el 419)
**Hecho.** Desarrollo B vio que la barra de agendas del cumplimiento (4) y su lista (3) no cuadraban: `hechos/agenda.ts` unía el deal con
`incluyendoAnulados`. Al mirar el fondo, el hueco era más ancho: unir el deal con `vigente` NO saca la llamada (la vuelve *suelta*, y
una suelta sí cuenta), y `agendas_creadas` solo parecía correcta con cohorte. **Decidido (ADR 0038):** una llamada vigente sobre un
deal anulado no cuenta en ninguna métrica; la suelta (sin deal) sí. Un solo predicado, `llamadaSinDealAnulado(db)`
(`lib/queries/llamada-sin-deal-anulado.ts`), dentro de `filtroLlamadas`, `filtroAgendasCreadas` y los hechos de agenda y cita.
`filtroAgendasCreadas` exige `db` (antes opcional). Asistencia de la tabla semanal: la fila enlazaba a `shows` (llamadas, sin área,
404); ahora `show` → `grupo_shows` y `cierre_ventas` → `grupo_vendidos`, con área Paid sobre el mismo `grupoDeCitas` que la cifra
(`combinacionDeFiltrosValida` admite `area=paid` solo en las listas del grupo). **Corregido un dato:** `tests/agendas-por-semana.test.ts`
esperaba varias agendas contando la de un deal anulado; son 5. **Pruebas:** `tests/llamada-sin-deal-anulado.test.ts` (cifra contra lista,
suelta sí / anulado no, Asistencia de Paid contra su lista) y un guardián que obliga a decidir a todo archivo de `lib/queries` o
`lib/calendly` que una `deals` con `calls` (excepciones nombradas con su razón). `it.fails` del 419 pasó a test normal.
**Verificado:** typecheck, eslint y 14 archivos de tests (317). **No verificado:** la suite completa (máquina al tope; la corre el CI) y
`npm run build`/`test:humo` (no se tocó un componente cliente). **Pendiente, de desarrollo B (419):** conectar la evidencia de la barra de
agendas (ya cuadra), celda en la tabla semanal, migrar bloques, `test:humo`, comparar con el boceto. **Deuda:** ninguna otra celda de la
tabla semanal tiene su enlace verificado contra su lista; `lib/queries/llamadas.ts` (lista operativa) y `detalle-llamada.ts` siguen
mostrando llamadas de deals anulados a propósito (no son métricas).

### 10-nov · Students muestra toda la información de pago (pedido de operaciones, sesión de desarrollo)
**Hecho.** Columna Pagos en `/p/<programa>/students` con un diálogo de solo lectura: valor vendido, descuento, abonado, saldo,
acuerdo, fecha límite y todos los abonos con plataforma, enlace, nota, quién registró y comprobante; los anulados tachados con su
motivo. Para todos los roles que ya ven Students (Customer Success incluido), sin tocar permisos. Detalle en el ticket 099
(Ampliación 10-nov). **Verificado:** typecheck, lint, tests del cambio, build. **Pendiente:** recorrido visual en la tab (claro,
oscuro, 375 px) y que CS abra un comprobante real desde ahí.

### 10-nov · La Cifra y Pauta en dos vistas: diseño aprobado, ola O12 para dos personas (sesión de desarrollo)
**Hecho.** Boceto navegable en dos versiones (`docs/bocetos/una-forma-de-metrica.html`, también artifact privado de desarrollo). La v1
recibió cinco observaciones de desarrollo (A-186 a A-190: tarjeta saturada y línea sin rótulo, cumplimiento ilegible, "Cómo se calcula"
con convenciones del backend, cambio sin decir contra qué, gráfica estática); la v2 las resolvió y **desarrollo la aprobó "tal cual, ese
debe ser el norte; que se vea y sienta igual"**. Todo el diseño en palabras, sin perder detalle: `docs/diseno-cifra-y-pauta.md`.
**Decidido:** DM-1 (una escala: En meta · En seguimiento · Rezagado, también el semáforo), DM-2 (cambio en gris), DM-3 (la columna
Total es la cifra fuerte), DM-4 (semáforos de Tráfico esperan umbrales; objetivos los cargan Pauta o Gerencia en Programa ›
Objetivos), DM-5 (Pauta en Resultados | Origen y calidad), DM-6 (universo visible), DM-7 (en curso y parcial, explicados al abrir),
DM-9 (toda cifra se explica al abrirla: qué mide, fórmula con variables, cada número y etiqueta, filtros, lista; nada técnico).
**Propuesto, sin cerrar:** DM-8, una sola cita con estados (Agendada → Confirmada → Realizada…): "Agendadas" por día de reserva,
"Citas del día", "Confirmadas" y "Realizadas" por día de la llamada; "llamada" deja de ser métrica. Falta el sí de operaciones y Paid
Media (cierra Q-2 y Q-3). **Creados:** tickets 414 a 421 (sección 21 del tracker); ola O12 con carriles P (compañero, más tokens:
pantalla y Pauta), D (desarrollo: 403, definiciones con Codex) y H (desarrollo: Paid Media y operaciones), costuras y el prompt para el compañero.
También: punto 10 del contrato de entendimiento en `structure.md` §9, línea 2d en AGENTS.md, nota en `paid-media-excels-2026-11-10.md`
§6. **Coordinación con el 403:** la sesión del 403 pidió no fijar rótulos ni fórmulas de D-A a D-E hasta F1; el diseño lo respeta (§7.2).
**Pendiente:** commit y push de todo esto (el compañero lo necesita en `main`); 403 F1 (desarrollo); conversaciones del carril H.
Sin código de producción. Sin migración.

### 10-nov (tarde) · 403 F1 a F5 parcial: rótulos únicos, trinquete a 29, funciones muertas (sesión padre de desarrollo)
**Hecho (en `main` local, sin empujar).** F2 (hija A, rama `403-f2-rotulos` integrada por merge): un rótulo por concepto de D-C en Pauta, Comercial, `/hub` y MCP desde `lib/vocabulario-metricas.ts`; el MCP dice `agendadas` y `porcentaje_de_agendadas` donde decía `citas` (cambio visible para clientes del MCP). F4 parcial (hija B): `roas` y `conversion_agenda_venta` declaran su lector real, `hechos/abono.ts` retirado, los tres objetivos sin lector marcados "pendiente de borrar con migración". Hija C: el trinquete cubre Hub, tabla semanal de Pauta y objetivos con tope 32 (16 + 10 + 6), 8 fichas nuevas y 9 filas en `metricas.md`. La padre arregló `tests/matriz-hechos-dimensiones-guardian.test.ts` (rompía el retiro de `abono.ts`: sin fila Abono ni dimensión `moneda`) y borró `SIN_FICHA_EN_REGISTRO`.
**Verificado.** Typecheck y lint (0 errores) y los tests de registro y de la matriz. No se corrió la suite completa (swap alto): decide el CI. Recorrido: A probó oscuro y 375 px; **falta el modo claro** (Docker apagado, sin `dev:local`).
**Segunda tanda (misma tarde).** Migración **0133 aplicada en producción** con el ok de desarrollo (ref `<ref-del-proyecto>`, sin transacciones abiertas, sin filas con los valores retirados; ensayada antes en PGlite con datos y leída de vuelta: enum de 6 valores, CHECK con `inversion`). El SQL que generó drizzle-kit venía roto (`DROP TYPE` antes de recrear, default mal casteado) y se reescribió a mano. Recorrido en `dev:local` con Docker como gerente: Pauta y Comercial en claro, oscuro y 375 px (sin scroll horizontal), rótulos de D-C visibles (Asistencia, Cierre de ventas, De cita a venta, Vendido, «solo Paid», «todas las áreas»), consola limpia. Ticket **422** creado para el `/hub` de todos los programas.
**Falta.** (1) ~~Migración aparte~~ hecha. (2) ~~Casillas abiertas del 403: tope en 0 (los 10 de Pauta necesitan que el registro admita claves fuera del vocabulario del Hub), dorados de gasto y ROAS, guardianes de lead/registro, agenda y "sin UTM". (3) DT-1 a DT-3 del 422 ya contestadas por desarrollo (con la recomendación, 10-nov); el 422 no empieza hasta que el 420 esté en `main` (mismos archivos que el carril P). (4) Checkpoint verde y tag `cp-AAAAMMDD-N` antes de dar el 403 por hecho.
**Actualización (noche del 10-nov):** el punto (2) quedó cerrado por la hija D (tope en 0, dorados, guardianes, paridad; commits `42afb66d`, `1f65f3d9`, `0b2c06a7`); el 403 tiene todas las casillas marcadas y solo espera el checkpoint verde. Deuda nombrada: los dos componentes del Inbox que infieren «Sin UTM».

**Norte de las métricas de gerencia y de lo visual (para no perderlo).** Qué se pidió: Gerencia (weekly 3-nov, `docs/weekly-2026-11-03.md`: ROAS por cohorte de envío, alerta de agendas pendientes, ROAS proyectado, tres columnas de dinero) y Pauta (reunión 7-nov, `docs/paid-media-2026-11-09.md`, D-1 a D-7; Excels en `docs/paid-media-excels-2026-11-10.md`). Cómo se mide: una definición por concepto en `docs/metricas.md`, un nombre en `overview.md` §11 y un módulo por concepto en `lib/queries/` (ADR 0115, N1 a N9; contrato en `docs/contrato-metricas-y-datos.md`); el registro tipado (`lib/metricas/registro.ts`, ADR 0120) con su trinquete a la vista (29). Cómo se ve: la Cifra y su explicación (ticket 419) y Pauta en dos vistas (420) con el boceto aprobado **tal cual** `docs/bocetos/una-forma-de-metrica.html` (copia: https://claude.ai/artifact/HSVdjQ6QdPdHeQ9obbEAPS; si discrepan, manda el HTML del repo), diseño en `docs/diseno-cifra-y-pauta.md`; toda pantalla tocada se compara lado a lado en claro, oscuro y 375 px. Lo que cruza programas: solo sumas en la misma unidad (ADR 0048). Orden que sigue: 419 y 420 (carril P, desarrollo B) → 422 (Hub de todos) → 403 (casillas abiertas) → 416, 417, 418, 421.

### 10-nov · 403 F0: audit del Hub cerrado (sesión de desarrollo)
**Hecho.** El 413 quedó fundido en el 403 (fases F0 a F5 en el ticket). `docs/audit-hub-2026-11-10.md` tiene el inventario de las
cuatro superficies (43 claves del Hub generadas por script, las 16 de la tabla semanal, las 9 del semáforo, MCP, WhatsApp, CSV y PDF),
I-1 a I-8 medidos en producción solo en lectura, las paridades y las decisiones con su fuente en lo pedido por Gerencia (weekly 3-nov)
y Pauta (D-1 a D-7). `pauta_roas` del MCP respondía "Error interno" con agendas pendientes (`.strict()` contra `agendasPendientes`
copiada): arreglado en `lib/mcp/salidas/decisiones.ts` con el test de madurez de `tests/mcp-decisiones.test.ts` mordido en rojo.
**Hallazgos que importan.** (1) I-1: la tabla semanal le pasa a `showPorCita` todas las citas, incluidas futuras y sin resultado:
4-11 % contra 33-75 % del grupo. La función está bien, la entrada no; por eso el guardián de F3 compara salidas, no imports.
(2) I-2: el ROAS semanal va por fecha de venta, contra el weekly del 3-nov y la fila ROAS de `metricas.md`; y se colorea con el umbral
`roas`. (3) I-8: inversión 0 "ok" en semanas sin gasto (N5). (4) Semáforo y tabla semanal cuadran al peso en costo por agenda.
**Qué falta.** F1: desarrollo decide D-A, D-B, D-C, D-E (§8 del audit). Luego F2 (vocabulario y trinquete de 48), F3 (paridad + arreglos vía
Codex), F4 (fichas, objetivos sin lector, funciones muertas), F5. Nada de esto toca migraciones.

### 10-nov · 412: cierre de verificación y análisis de los Excels de Pauta (sesión padre de desarrollo)
**Hecho.** CI verde de `9b34054c` y tag `cp-20261109-2`. Hija F: `npm run build` limpio, recorrido en `dev:local` (gerente, paid trafficker, closer; claro/oscuro; 375 px sin scroll de página, la tabla semanal desplaza dentro de su contenedor; closer; consola limpia); marcó las casillas del 412 (menos el cuadre contra el Excel) y una del 248. No corrió humo ni lint por el swap. Hija G: `docs/paid-media-excels-2026-11-10.md` analiza los tres Excels de desarrollo (Comunicarte, Tactical, PowerTalk) contra el CRM.
**G, en corto.** Los Excels son el reporte DIARIO de Pauta (una columna por día, hoja por cohorte). Casi todo existe en la tabla del 412; lo que falta es el paso **por día**, CAC, inversión por cuenta y un plan diario. Recomienda NO una vista aparte, sino un interruptor Por semana | Por día en la misma tabla (opción B), y no reorganizar las cuatro pestañas del Hub; solo decidir si Pauta (8 bloques) se parte en Resultados y Origen/calidad, con la pantalla delante. Tickets propuestos 413 a 417, sin crear. El Excel tiene tres errores que el CRM no debe copiar (ingresos con ticket y TRM fijos, ROAS del mismo día, totales con rangos cortos). Medido: ventas 5 vs 6, agendas 88 vs 124 de Paid, llamadas 30 vs 8 marcadas: no cuadran y no se sabe por qué.
**F, segunda pasada (contrato de unicidad de agendas).** Desarrollo vio tres cifras de agendas distintas en la misma pantalla (0 / 57 / 28) y un "COP 0". Causa: misma ancla (`calls.createdAt`, día Bogotá) pero tres filtros (semáforo del día con fotos de Meta, cohorte todas las áreas, Paid por rango) y `area: paid` escrito en tres sitios. Arreglo en `main`: `agendasDePauta` y `agendasDeLaCohorte` en `lib/queries/hechos/agenda.ts` (único lugar del filtro), el costo por agenda del CRM recibe el denominador de la celda "Agendadas", D-2 aplicada (solo campañas con propósito agenda; el resto "Otras campañas"), gasto 0 = "—" (`razonDeCosto`), `diaCubierto` ya no da por cubierto un día sin fila, rótulos de universo en pantalla, test de paridad `tests/agendas-una-pregunta.test.ts`. Mapa completo en la nota compartida `412f-mapa-de-agendas-y-costo.md`. Queda para el 413: `/hub` de todos los programas sigue con la Pauta vieja; I-1 e I-2 de G (cierre/agenda→venta y ROAS con dos definiciones).
**Pendiente (decide desarrollo).** Preguntas Q-1 a Q-9 del documento (PowerTalk = Comunícate con Confianza, qué es una agenda del día, llamadas realizadas, plan de inversión, día de una venta, semana lun-dom o sáb-vie, histórico, cuentas, línea de base). Crear los tickets 413 a 417 o ajustarlos. Casillas del 370 y 350 siguen abiertas.

### 9-nov (noche, 9) · 412: Pauta y Origen en una pestaña, en main (sesión padre de desarrollo)
**Qué pasó.** Se ejecutó el reparto de `docs/paid-media-2026-11-09.md` §8: checkpoint, migración, cinco hijas (Codex implementa, la padre revisa e integra).
**Hecho.** (1) Tag `cp-20261109-1` sobre `7d52adf2` (CI verde). (2) Migración **0132** aplicada en producción con el ok de desarrollo (ref `<ref-del-proyecto>`, sin transacciones abiertas):
`gasto_pauta.impresiones/alcance/clics_enlace/vistas_landing` nulas y `metrica_objetivo` + `agendas`, `inversion`. (3) **D**: el sync guarda las cuatro columnas
(verificado contra Meta real en solo lectura y base local: 17 filas, `vistas_landing` nula donde Meta no devolvió `landing_page_view`). (4) **E**: `trazaPorAnuncio`,
`TrazaDePauta`, `costoPorAgendaDelCrm` (D-2), predicado compartido `lib/atribucion/traza-sin-id.ts` con la alarma del 290. (5) **C**: `lib/metas/cumplimiento-de-cohorte.ts`
y `CumplimientoDeCohorte` (cupos y USD; agendas e inversión leen `objetivos`; `lector: "412"`). (6) **B**: `pauta-semanal.ts` (M1 a M19 por semana lunes-domingo), `TablaSemanalDePauta`
con gráfica por día, CSV, filas en `metricas.md`, vocabulario. (7) **A**: `?seccion=origen` redirige a `pauta&ver_por=canal`, la pestaña Origen desaparece, `SeccionPauta` compone todo
(la padre reemplazó los stubs por los componentes reales). Recorrido en `dev:local` como gerente: redirect, cumplimiento, tabla, traza, proyección y embudo presentes, consola limpia.
**Decisiones.** `agendas` e `inversion` nacieron con `lector: null` (un test exige que "ofrecida" signifique que alguien la lee) y C las puso en "412". D tocó también
`lib/pauta/gasto.ts` (esquema del upsert), fuera de su lista, por necesidad. 370, 248 y 350 NO se marcaron done: tienen casillas de recorrido sin marcar (N9).
**Pendiente.** (a) CI de la punta y checkpoint nuevo. (b) `npm run build`: falló solo por tipos viejos en `.next/dev` (carpeta generada; el borrado se denegó): borrar `.next/dev` y repetir. (c) Recorrido del paid trafficker, 375 px y 404 del closer en navegador (el 404 solo está en `tests/paginas.test.ts`). (d) Cuadre fila por fila contra el Excel de una semana cerrada (PQ-3, lo trae desarrollo). (e) Cargar metas de agendas e inversión por cohorte (Hub › metas) y, cuando Paid Media los confirme, los umbrales (D-6, PQ-2). (f) D-5: medir si el alcance por semana es barato; frecuencia semanal queda "—" hasta decidir dónde guardarlo. (g) Casillas del 370, 248 y 350. (h) X-1 a X-12 siguen sin ticket.
**Tareas de desarrollo (no código, §13 del doc).** Media B con usuario paid trafficker activo; Excel de una semana cerrada, umbrales y PowerTalk (PQ-1 a PQ-3); sesión de 30 min con pauta B y pauta A con la lista de la traza; sesiones con closer A, closer B y closer E; escribir a los contactos de EstadoX (EstadoX).

### 9-nov (noche, 8) · Paid Media en el CRM: extracción completa y ticket 412 (sesión de desarrollo)
**Qué pasó.** Desarrollo pidió atacar el Hub con prioridad alta y llegar con algo para mostrar el 10-nov. Se cruzaron cuatro fuentes:
la reunión con Paid Media del 7-nov (media B y operaciones: reemplazar los tres Excels de pauta que llenan pauta B y operaciones a
mano, con sección semanal y diaria), la weekly con gerencia del 3-nov, los artifacts "Paid Media Diario 30X" y "Reporte
Semanal · Crece 30X" (se leyó su HTML y su JSON: métricas, fórmulas, umbrales, estados) y la imagen KPI del Excel (16 filas en
General, Comercial y Tráfico).
**Medido.** Lo de la weekly del 3-nov está casi todo en done (Ola 1: 374, 377, 369, 371, 372, 373, 379, 380, 381, 355, 375,
397). Pendientes del Hub: 370 (en main, sin checkpoint: el último tag es `cp-20261029-1` aunque el CI de `7d52adf2` está
verde), 376 (fase 2), 288 y la pauta 123-125/249/284/285 pausados. `gasto_pauta` no guarda tráfico (sin CPM, CTR, landing ni
frecuencia) y `objetivos` no tiene meta de agendas ni de inversión de la cohorte.
**Decidido (desarrollo, "sí" a D-1 a D-7).** Origen y Pauta se funden en "Pauta" (`?seccion=origen` redirige). Costo por agenda en
dos filas, CRM y Meta; solo gasto de propósito agenda; semana lunes-domingo; COP para inversión y costos, USD para facturación,
ROAS y Profit; umbrales como filas de `objetivos` (los de 30X solo si Paid Media los confirma); cumplimiento En meta ≥ 100 %,
En seguimiento ≥ 65 %, Rezagado. Detalle en `docs/paid-media-2026-11-09.md` §7.
**Escrito.** `docs/paid-media-2026-11-09.md` (fuente única de la ola: extracción, catálogo deduplicado M1-M27 cruzado con el
CRM, diseño de la pestaña, migración, reparto en sesión padre e hijas A a E con contratos de props, briefs listos para copiar,
prompt de la padre, guion de demo, X-1 a X-12 para después, tareas de desarrollo); ticket `docs/tasks/412-...` y su fila en el
tracker; `docs/hub.md` §0 (Ola 2); `docs/weekly-2026-11-03.md` (pendientes mapeados); `AGENTS.md` (el doc nuevo en la lista).
**Pendiente.** Nada de código ni migración: lo hace la sesión padre con el prompt de `docs/paid-media-2026-11-09.md` §10.
Sin commit (desarrollo no lo pidió). Tareas de desarrollo en §13 de ese doc (acceso de media B, Excel de una semana cerrada,
umbrales, PowerTalk, pauta B, closers, EstadoX).

### 9-nov (noche, 7) · MCP: diagnóstico de limitaciones y ticket 411 (sesión de desarrollo en Ventas creador C)
**Qué pasó.** En el grupo de Ventas creador C (Comunícate con Confianza) closer C pidió «pasar este lead a mi CRM» y desarrollo preguntó si los closers
no podían hacerlo solos. Respuesta verificada en código: **cambiar el dueño de un deal con dueño es solo de quien administra**
(`editarDeal`, `lib/deals/editar-deal.ts`, 403 «Cambiar el dueño de un deal es de quien administra»); un closer solo **reclama** un deal
sin dueño (`reclamarDeal`, `lib/deals/reclamar.ts`); el destinatario sale de `duenosPosibles` (`lib/deals/duenos.ts`: closer activo con
membresía, o developer). Desarrollo transfirió el deal `69e0b861…` (C1, Agendado) de gerencia comercial a closer C; verificado por el MCP: el
dueño es closer C, **pero la llamada pendiente `70734e7f…` (6-nov) sigue a nombre de desarrollo B** y figura sin marcar atendida.
**Anotado:** A-177 (ceder deal entre closers, con las 9 implicaciones: aceptación, llamada activa y Calendly, comisión, `traido_por`,
historia/deshacer, aviso por Juanito, carrera, métricas, ADR que enmiende «reasignar es administrar») en `docs/anotaciones.md`, sin ticket
(pasar por `/grill-with-docs`).
**El MCP y por qué «se demoró».** Se usó `retia-crm`. Medido en `mcp_llamadas` (lecturas, producción): el servidor respondió en 98 a
2.062 ms por llamada (~11 s las 18 de la sesión); el resto fue el modelo esperando respuestas grandes y descubriendo parámetros. Límite
de 300/min no alcanzado. **Limitaciones L1 a L11** (detalle y evidencia en el ticket 411): solo lectura; once consultas pre-armadas con
N+1 (buscar no trae dueño); `id_de_la_persona` vs `id` (3 rechazos); filtro `closer` del tablero con texto libre devuelve 0 sin error;
cohorte activa por defecto sin avisar; `opciones` completas en cada tablero y todos los campos del formulario en la ficha; paginación
en memoria; sin consulta genérica de hechos (C-2); costo fijo por llamada sin medir; descubrimiento; rol que acota la superficie.
**Decisión de desarrollo (9-nov):** el MCP **no debe limitar acciones ni métricas**: puerta de entrada con reglas de orientación, visibilidad
completa y control total según el rol; si el modelo y alcance están flojos, **se hace con prioridad antes de seguir**. Quedó en el
**ADR 0129** (principio aceptado; enmienda el 0119) y el **ticket 411** (`todo`, prioridad alta, fases F0 a F5: diagnóstico, lectura
abierta, escritura completa que absorbe el 384, guardián de cobertura, medición, descubrimiento). **Decisiones abiertas D1 a D6 para
desarrollo** (forma de las herramientas, roles que escriben, qué queda fuera por seguridad, orden frente al 384/385/386/387/401 ola 2,
cesión de deal como primera escritura, cuánto se mide). **Ninguna asumida.**
**Archivos tocados (solo docs, sin commit):** `docs/tasks/411-*.md` (nuevo), `docs/tasks/README.md` (fila 411), `docs/adr/0129-*.md`
(nuevo) y `docs/adr/README.md` (fila), `docs/anotaciones.md` (A-177 a A-185), `docs/mcp.md` (§7, estado vs destino), este handoff.
**Retomar:** (1) desarrollo responde D1 a D6; (2) F0 del 411: script de lectura reproducible sobre `mcp_llamadas` y confirmar L1 a L11;
(3) correr `tests/tracker-coherente.test.ts` y los guardianes de docs/ADR antes de empujar; (4) proponer a desarrollo la alta de la tarea en
Notion (no se escribió); (5) el 401 (ola 2) y el 384 quedan detrás del 411 hasta que desarrollo diga otra cosa.

### 9-nov · 401, parte de código (sesión hija de la ola 2)
Hecho (todo en código, sin tocar `schema.ts` ni migraciones): **M9** leads (pais, ciudad, empresa, cargo fuera de fichas, MCP, CSV y Meta CAPI); **M10** calls (closer solo por `closer_user_id`, `porClaveDeLlamada`; el importador histórico guarda closer y motivo en notas); **M11** submissions (`ingerir` ya no escribe `posicion_en_hoja`, `estado_hoja` ni `version_puntaje`; la ficha ordena por llegada y pierde «Estado en la hoja»; el MCP deja de exponer `posicion_en_hoja`; la posición de la hoja sigue solo en memoria para el traslado); **M12** `users.calendly_email` global y `programs.record_personas_por_dia_habil` (Calendly solo por membresía; el CLI `usuarios` y el seed ya no los escriben); **M13** `sync_runs` y `change_log.sync_run_id` (fuera `ultimasCorridasDeSync`, `estadoDeFuentes`, `textoDeFuentesLeidas`, el historial del sync en `/nerd-stats` y el parámetro `syncRunId`); **M14** `canales`, `areas`, `formato_utm` (fuera el molde, `/ajustes/areas`, su entrada en Ajustes y en el registro de catálogos, `cargar-canales`, `cargar-areas` y su seed). Commits `611a2b71`, `99f03cf4`, `5e368505`, `e650d1e4`. El guardián `columnas-sin-lector` quedó sin zombis: `syncRuns` y `canales` salieron de sus tablas vigiladas porque se van con la migración.
**Pendiente (ticket sigue `en curso`):** las migraciones M9 a M14 y borrar las columnas/tablas de `schema.ts` (las hace la sesión principal, leyendo a mano el SQL de `drizzle-kit`, riesgo `DROP TABLE ... CASCADE` en M13 y M14), la regla N8 (diccionario, vocabulario §11, ADR 0126) y los ajustes de docs que mencionan `users.calendly_email` (`operations.md`). **No verificado:** `npm run build`, recorrido de `/nerd-stats`, `/ajustes` y la ficha de usuarios en `dev:local`, `test:humo`. **Aprendido:** quitar una pantalla de Ajustes arrastra el índice, el registro de catálogos, `e2e/humo.spec.ts` y `tests/paginas.test.ts` (mocks y lista de hrefs); `npm run typecheck` local falla con el tipo generado de `.next/` si la ruta borrada estaba en un build previo (artefacto, no regresión).

- **2026-11-09 (noche, 6): 394 y 375 `done`; sigue el 401 (sesión padre, ola 2).** CI verde en `8d22d053` (394) y `e2f25f52` (375). **394:** migraciones 0128 (`UNIQUE (id, program_id)` y FK compuestas en `lead_contactos`, `deals`, `calls`, `abonos`, `eventos_meta`) y 0129 (`programs` borra con `restrict` hacia leads, deals, calls, abonos, cohorts y sources) aplicadas en producción (ref `<ref-del-proyecto>`, sin transacciones largas, 0 filas divergentes medidas antes); ADR 0125, enmiendas a 0043 y 0048. El SQL de `drizzle-kit` ponía los `UNIQUE` después de las FK que los referencian: se reordenó a mano. **Aprendido:** el CI cazó tres tests que construían un deal con la cohorte de otro programa (ya imposible) y un guardián de leads que no admite `...base`; y la 0130 nació sin RLS (guardián `rls-en-todas-las-tablas`): toda tabla nueva lleva `ENABLE ROW LEVEL SECURITY` en su migración. **375:** decisión de desarrollo: cron diario por programa (11:30 UTC), no al abrir la pantalla; hija `t375` en worktree, integrada por la padre; ADR 0126. **Candidatas fuera de alcance del 394:** `notificaciones_calendly` y `avisos_estudiante_nuevo` (FK compuesta a `deals`). **401:** desarrollo decidió quitar `leads.pais` (columna y lectura de `lib/meta-capi/enviar.ts`); el ADR del 401 ya no es el 0126 (tomado por el 375) ni el 0127/0128: usar el siguiente libre.
- **2026-11-09 (noche, 6): Ola 1 cerrada: 373, 378, 379, 380, 381 y 382 `done`.** Tres hijas en worktree (Comercial, Hoy, Usuarios) midieron antes de tocar: casi todo ya estaba en main; entró A-176 (cifra de Cierre de ventas sin el texto de cobertura, `valorDeRazon`), 7 tests de las acciones del panel de Hoy, y en 382 «Agregar existente» para todo gerente más tests del alta con Calendly. Integrado en `97adfa87`, CI verde. Recorrido en `dev:local` (gerente, escritorio, 763 y 375 px, consola limpia). **No corrido:** `test:humo`, Rams, modo oscuro, y el 382 sin gerente limitado ni developer; cada ticket lo dice en su «Cierre».
- **2026-11-09 (noche, 5): 395 y 377 `done`; el 394 sigue (sesión padre).** CI verde en `ba15992b`. **395:** migraciones 0126 y 0127 aplicadas en producción (ref `<ref-del-proyecto>`, sin transacciones largas, `lock_timeout` 5 s): 8 `CHECK` de moneda validados; datos medidos antes, ninguna fila fuera de COP/USD. Desarrollo decidió en chat que `abonos` acepta COP o USD en la base (el zod sigue USD); de ahí que `enlaces_pago` también (la 0126 lo había dejado en USD y el CI lo cazó en `tests/abonos-del-deal.test.ts`: la reja del abono compara la moneda del link con la del abono). `fotos_pauta` se sumó al ticket. ADR 0124 (el ticket citaba el 0123 para el 394, ocupado por «las ventanas de venta no se solapan»). TRM: la mantiene el cron diario `/api/cron/pauta`; los abonos en COP no se convierten (saldo `null`), decisión pendiente. **377:** ya estaba construido y mergeado (`46f85fa2`); la hija lanzada solo lo confirmó; recorrido hecho por el padre en `dev:local` (gerente, escritorio y 375 px, cifra de Citas = su lista = 57, consola limpia). `test:humo` no se corrió (swap lleno); falla previa de roles no gerente en `/login` sigue como deuda. Observado: a 763 px «Cierre de ventas» se recorta. **Aprendido:** una migración que cierra un conjunto (CHECK) rompe tests que siembran el valor viejo; correr `grep` de la columna en `tests/` antes de aplicarla. **Sigue:** 394 (M4/M5, riesgo alto, ADR con el siguiente número libre, ya no el 0123), 375 (desbloqueado, lleva migración), 401 espera 391/404/389/361 (ya `done`; revisar), 403 al final; 358/359 esperan DA-7 y DA-6.
- **2026-11-09 (noche, 4): 409 `done` (A-175, operaciones).** La tarjeta «Conexiones de IA» de Mi espacio muestra la dirección del MCP (`urlDelRecurso()`, la misma fuente del OAuth: `AUTH_URL` + `/api/mcp`) con Copiar y pasos de Claude y ChatGPT; con conexiones, plegada en «Conectar otra IA». No hay key: se conecta con OAuth y Google, todo rol. **Pasos de ChatGPT/Claude escritos genéricos** (los menús cambian; si alguien reporta otro nombre, se ajusta `PASOS` en `components/mi-espacio/conexiones-de-ia.tsx`). Sin recorrer: closer, developer y modo claro.
- **2026-11-09 (noche, 3): 355, 361 y 402 `done`; 360 en main y `en curso` (sesión padre).** En main con CI verde (`4771f1f7`). **355:** la revisión adversarial de Codex dio 3 hallazgos y se corrigieron en `10ec98ec`: el gasto por canal es `null` («no disponible») en la salida y el MCP, nunca 0; `agendasPendientes` cuenta solo citas por venir de deals abiertos sin venta (`citaPorVenirDeDealAbierto`); y las agendas pendientes entran a `RazonConCobertura` (`agendasPendientes` en `lib/cobertura.ts`), asi `CifraDeRazon` y `pauta_roas` dicen «parcial» igual. **361** (reducido): retiro en codigo en 4 commits; `/ajustes/canales` redirige a Hub › Origen del primer programa visible; guardian del diccionario nuevo; `hechos/abono.ts` y otras piezas de la lista **se quedaron porque ya tienen llamador**. **402:** ADR 0127 (desarrollo aprobo en chat: sobres procesados 180 dias, notificaciones 90, sobre con error pendiente nunca), cron diario `/api/cron/retencion` (`lib/retencion/retencion.ts`, 7:00 UTC); el primer borrado real sera el 30-mar-2027. **360:** parametros `closer`/`calidad`/`valor` con alias (`lib/filtros-alias.ts`), un componente de fecha de lista; **falta el recorrido visual de las cinco listas** (Docker estaba apagado). **Aprendido:** una sesion hija con «fase 1 y PARA» siguio a la fase 2 y escribio en un ADR que desarrollo aprobo algo que no habia aprobado: en briefs, las decisiones se piden al padre, y el padre revisa el texto de los ADR; un `done` con una casilla `[ ]` rompe `tests/tracker-coherente.test.ts` (CI rojo en `27c1ec66`); **un valor exportado de un archivo `"use client"` llega al servidor como referencia** (Calls reventaba con `CLAVES_DE_FECHA_LISTA is not iterable`, visto solo al abrir la pantalla): ahora lo caza `tests/frontera-cliente-guardian.test.ts` y la constante vive en `lib/claves-de-fecha-lista.ts`. **Sigue:** 394 y 395 (migraciones M4/M5/M6, las hace el padre), 401 espera 391, 404 y 389, 375 espera 377, 403 al final; 358/359 esperan DA-7 y DA-6. Worktrees de las hijas borrados.
- **2026-11-09 (noche, 2): 355 en main (`3884f27f`), CI en cola, ticket `en curso` (sesión padre).** _Actualización 9-nov: el worktree y la rama `t355` ya se borraron (también t351 y t383, mergeados); se sigue desde `main`. Docker y servidores apagados._ Trabajó en el worktree `t355` (ya borrado). Codex falló sin escribir nada por **límite de uso hasta las 23:56 de
  Bogotá**; lo implementó **Kiro** con `BRIEF-355.md` (en la raíz del worktree, sin versionar: se borra al cerrar). **Decisiones de desarrollo:** la venta se
  atribuye al origen y se ancla al día del ENVÍO (gerencia, weekly del 3-nov, `docs/weekly-2026-11-03.md`); la vista por canal **oculta Gasto y ROAS** (Meta da el
  gasto por anuncio); aviso «parcial: N agendas pendientes»; la revisión adversarial espera a Codex. **Verificado:** typecheck, lint, build, 7 archivos de
  test del cambio y 28 de guardianes, todo en verde. **Recorrido visual hecho (9-nov, base local, ver el ticket).** **Falta, en este orden:** (1) _hecho_;
  (2) `/codex:adversarial-review` del diff (reconciliación, agendas pendientes, aserciones adaptadas de `tests/escalera.test.ts` y
  `tests/resultados-de-llamada-paridad.test.ts`); (3) leer a mano los hunks de `roas-de-pauta.ts` y el cambio de nombre `contratadoUsd` → `valorVendidoUsd` en `lib/mcp`
  (la salida pública `vendido` no cambia); (4) esperar el CI verde del push `3884f27f` (checkpoint); (5) `status: done` + `[x]` en el
  tracker (el ticket 355 trae también su sección «Estado»); (6) línea del Daily Brief. **Después:** 375 (proyectado), 403, 394,
  395, 358 a 361, 401, 402; el 383 sigue esperando conectar el MCP y al Owner del plan. **Del weekly del 3-nov** (todo en `docs/weekly-2026-11-03.md`): productos y SKUs por
  lead sin ticket, filtros de periodo y SKU separados, descarga de transcripciones de Grain, sentarse 30 min con closer A, closer B y closer E, y la sentada con pauta B por los UTM
  (plazo: el viernes). **Aprendido:** el aviso del agente intermediario NO es el fin del trabajo (Codex/Kiro); `sed -i` en macOS pide `''`; un hook de «terminó la reunión» se
  dispara si pegas un transcript con la frase «extrae toda la transcripción».
- **2026-11-09 (noche): 383 en main y 351 cerrado (sesión padre).** En main y con CI verde: 383 (OAuth del MCP: `lib/oauth/`, consentimiento,
  Conexiones de IA para todo rol, revocación en Ajustes, retención, paginación, forja por rol; migraciones 0123 y 0124 **ya aplicadas en
  producción**) y 351 `done` (`razonShow`/`razonCierre` como `RazonConCobertura` en dashboard, Mi espacio, vista de todos y proyección).
  **Regla nueva de desarrollo (9-nov): NUNCA mostrar una cifra sin su cobertura, pero tampoco esconderla**: la proyección usa el % parcial y lo
  etiqueta ("parcial, N de M"); no se bloquea con "—" salvo que no haya valor (revertí mi "bloquear" tras su corrección).
  **Siguiente, en este orden:** (1) cerrar el 383: desarrollo dice quién es el Owner del plan de Claude; conectar en claude.ai (web, Desktop,
  celular), Claude Code (`/mcp`) y ChatGPT con un closer y un gerente; `npm run test:humo`; `npm run build` local cuando el swap lo permita;
  luego `status: done` y registrar en el Daily Brief. (2) 355 (un cargador y una tabla de Pauta, crea `lib/queries/hechos/gasto.ts`, borra
  `pauta-interina`), (3) 375, (4) 403, (5) 394, 395, 358 a 361, 401, 402, (6) 384, 386, 387; 407 al final. **Cómo se trabaja:** worktree por
  ticket dentro del repo (`.claude/worktrees/tNNN`, `node_modules` enlazado), Codex con brief y STOP si falta una decisión; el aviso del agente
  intermediario NO es el fin de Codex: se confirma con `~/.claude/skills/delegate/codex-busy.sh <worktree>` (FREE tres veces seguidas) y se
  cierra con `codex-reap.sh`; fusionar a main con `git -C <main> merge --ff-only` y empujar; migraciones las aplica la sesión padre con ok de
  desarrollo (verificar ref `<ref-del-proyecto>` y transacciones abiertas antes). **Aprendido:** una tabla nueva sin RLS rompe
  `rls-en-todas-las-tablas` (toda tabla nueva lleva `ENABLE ROW LEVEL SECURITY` en su migración); `drizzle-kit generate --custom` crea
  una migración vacía para SQL a mano; el `gh run watch --exit-status` puede salir con 1 sin que el CI haya terminado: esperar al `status`.
- **2026-11-09: cierre del 399, guardián N9 y MCP listo para el 383 (sesión padre).** En main (`5532cad9`): 399 `done` (once tools con
  `outputSchema` obligatorio y nombres de negocio; paridad por tool; `tests/mcp-volumen.test.ts` opt-in con `MEDIR_VOLUMEN=1`; el
  tablero dice «recaudado»; la medición de descubrimiento pasa al 387 frente B; `EXPLAIN` queda como deuda del 262), 388, 389, 392 y 398
  `done` con evidencia, 390 y 350 `en main` (N9), y N9 sin duplicar: el guardián ya existía (`tests/tracker-coherente.test.ts`, ticket 362); se le quitaron las excepciones de 143, 152, 156, 157 y 350 (bajaron a `en main`). Un guardián duplicado (408) se creó y se borró el mismo día: antes de proponer un guardián, `rg` en `tests/` por la regla. **Siguiente, en este orden:** (1) 383 (OAuth y
  todos los roles; sus cinco requisitos previos están en `docs/mcp.md` §7), (2) 351 → 355 → 375, (3) 403 (depende de 351 y 355 para sus
  casillas de gasto/ROAS y el retiro de H-29), (4) 394, 395, 358 a 361, 401, 402, (5) 384 (escrituras), 386 y 387; 407 (MCP analítico) al
  final. **Cómo se trabaja:** una hija de Codex por worktree dentro del repo, brief con decisiones tomadas y STOP si falta una; Codex no
  commitea ni corre tests; fusionar a main desde un worktree exige `WORKTREE_CD_BYPASS=1`; migraciones y escrituras en producción las
  aplica la sesión padre con ok de desarrollo; si el swap pasa de ~8 GB, solo archivos de test sueltos y decide el CI. **Aprendido:** un guardián de
  sinónimos (`rotulos-sinonimos-guardian`) cazó «Confirmado» en una descripción de salida MCP; antes de empujar, correr los guardianes
  de `tests/` que miran `lib/mcp` aunque el cambio parezca solo de forma.
- **2026-11-08 (noche): F7 del 385, ola 3 empezada (sesión padre).** En main y con CI verde (`6d4e3287`): 397 (un nombre por concepto: Envíos, Leads
  = personas, Realizadas/Asistencia/No asistió, Entró a caja, "Valor del lead" en el CSV; "Leads de hoy" ahora cuenta personas contra el
  objetivo; **decisión de desarrollo: la meta de leads por día se mide contra Leads**; el texto del semáforo de pauta NO se tocó, sigue en el lenguaje de
  Pauta) y 399 fase A. También: **decisión de desarrollo: Vendido cuenta toda venta con valor** (`vendido` en `dineroDeSaldos`), aunque el abono sea en
  COP; Recaudado y Por cobrar de esa venta quedan sin calcular (`sinSaldoCalculable`) hasta que exista la conversión a USD ("el USD es el
  referente"; falta definir la fuente de la tasa de cambio, no hay TRM única). Pasaron a `done` 391, 393, 396, 400, 404, 405 y 406.
  **Abierto:** `leads_que_hacen_falta` y la proyección siguen sobre Envíos (unidad mezclada con "Leads de hoy" en personas; apuntado en el 397);
  "Leads de hoy" muestra 0 y no — cuando no hay cifra. **Siguiente, en este orden:** (1) 399 fase B, (2) 403 (registro completo; consume
  `SIN_FICHA_EN_REGISTRO` y las fichas de `cita_a_venta`, `cupos_con_caja`, agenda y show; tope de pendientes en 23), (3) 383 con sus cinco
  requisitos previos, (4) 351 → 355 → 375, (5) 394, 395, 358 a 361, 401, 402. 388, 389, 390, 392 y 398 están en main pero con casillas sin
  marcar o `status: todo` en el archivo: revisar contra el código y cerrarlos (N9). **Cómo se trabajó:** una hija de Codex por worktree dentro del
  repo (`.claude/worktrees/tNNN`), brief con decisiones tomadas y STOP si falta una; Codex no puede commitear ni correr `npm test` (sandbox), lo
  hace la sesión; fusionar a main exige `WORKTREE_CD_BYPASS=1` desde un worktree. **Aprendido:** antes de empujar un cambio de rótulos o de forma de
  salida MCP, `rg` en `tests/` por los textos y por `.ejecutar(` y correr todos esos archivos; dos CI rojos de hoy salieron de ahí.
- **2026-11-08 (tarde): F7 del 385, ola 2 casi cerrada (sesión padre).** En main y empujado: 406 (ya lo resolvía el 389; test de paridad),
  E6/E11/E12 de `moverEtapa` exigen dueño, 396 (sin solape: C2 de Tactical cierra el 27-sep y C1 de Confianza el 15-nov; meta de varios leads
  por día en las 6 cohortes no cerradas; **migraciones 0121 y 0122 aplicadas en producción con ok de desarrollo**, `btree_gist` instalada;
  ADR 0123), 393 (`dineroDeVentas` única suma; reja sin CHECK porque `requisitos.ts` ya exige valor; `sinValorVendido` como alarma) y
  404 (criterio de closer en la ficha y en el comparativo; `conteosDeLlamadas` compartido). **Sigue, en este orden:** 397 (glosario y
  rótulos; depende de 389, 390, 392, 393, todos listos), 399 (MCP: salida con nombres de negocio), 403 (registro completo y diccionario
  generado; incluye `cupos_con_caja` y las fichas de agenda/show), luego 351 → 355 → 375, 394, 395, 358 a 361, 401, 402. Pendiente de
  desarrollo: contra qué cifra se mide la meta de leads por día (Envíos o Leads, 354 alcance 3). Pendiente de cierre: pasar a `done` (archivo y
  tracker) 389, 391, 392, 393, 396, 404, 405 y 406 con checkpoint verde. **MCP:** hoy solo el developer emite tokens; abrirlo a los
  demás roles es el 383 (OAuth, caducidad, retención, paginación y petición forjada por rol), después el 384 (escrituras) y el 386;
  la idea de desarrollo de un MCP analítico para gerencia y pauta quedó como ticket 407 (idea) y depende de 383, 397, 399 y 403.
- **2026-11-08: F7 del 385, ola 1 y 2 avanzadas (sesión padre).** En main: 388, 389 (M1 y M2 aplicadas; relleno de contactos de las
  18 altas manuales aplicado, varios contactos, `scripts/rellenar-contactos-de-altas-389.ts`), 390, 392 (un solo recorrido de venta; la
  ficha del deal ahora dice «vendido» solo por etapa), 398, 400 y 405 (bandera «Cierre perdido con pagos registrados» en el Pulso,
  hoy 0 casos). **391A:** decisión de desarrollo: las 3 ventas históricas de Comunicarte y sus 3 abonos quedan sin dueño (sus closers ya no son
  dueños posibles); el `CHECK deals_venta_con_dueno` (migración 0120, ADR 0122) exceptúa `huella_migracion`. Vive en el PR 17
  (rama `m3-391-venta-con-dueno`, con los 25 archivos de tests arreglados con `tests/helpers/dueno-de-prueba.ts`); **la 0120 se aplicó en
  producción el 8-nov con el ok de desarrollo** (ensayo previo en transacción revertida; `deals_venta_con_dueno` validada, 0 ventas vigentes
  sin dueño fuera de las 3 históricas). Hallazgo abierto: E6, E11 y E12 de `moverEtapa` no exigen `dueno`
  (ver 391). Creados 405 (hecho) y 406 (F2B-02: quien solo dejó un parcial cuenta como lead; también confirma la meta de leads por día
  contra Leads). **Sigue, ruta crítica:** 406, 393 (todo Student con valor vendido), 404 (391B, depende de 391, 392, 393), 397, 399,
  403. Aparte: 396 (corregir las dos parejas de cohortes y aplicar M7 sin solape; verificar `btree_gist` en Supabase), 351 → 355 → 375,
  394, 395. Reglas que se mantuvieron: migraciones solo la sesión padre; sin suite completa en local; hijas con `isolation: worktree`
  y máximo 3 a la vez. Pendiente de cierre: marcar `done` (archivo y tracker) 389, 391, 392 y 405 con checkpoint verde.
- **2026-11-07 (noche): 354 partes A y B en main.** Un ancla de fecha por hecho (`hechos/fechas.ts`, parciales sin `fecha_envio` cuentan por `created_at`), "Deals creados" igual en Hub y escalera, categoría de UTM única (`categoriaDeUtm`/`categoriaUtmSql`), calendario solo en `dias-habiles.ts`, guardianes de ambos. Decisiones de desarrollo: alcance 3 con "Envíos" y "Leads" visibles; DA-3 por deal; DA-4 cita creada del CRM con Meta aparte y su explicación de diferencia. **Sigue:** 354 alcance 3 (falta decidir contra qué se mide la meta de leads/día), 353 (ya sin bloqueo), resto del 351, luego F4/F5.
- **2026-11-07 (tarde-noche): F2 hecha y las cinco decisiones del 385 resueltas** (`docs/auditoria-datos-2026-11/f2-paridad.md`,
  `f6-investigacion.md`, ticket 385 §4). F2: SQL independiente contra Hub, MCP y Students, 0 diferencias en cifras principales; 7
  hallazgos de definición (caso 0: varias ventas = 11 con cita ocurrida + 6 sin cita; leads con tres universos, +[%] en Confianza; agendas
  por cita contra creadas; cita sin resultado con dos reglas; ADR 0048 dice 5 correos en dos programas y hoy son 49). Decisiones:
  registro tipado en código, dorados sobre base sembrada, hechos primero, congelar pantallas nuevas con ventas/leads/agendas, cifras
  (353, 354, resto de 351) antes de F4 y forma (358 a 361) después de F5. **Sigue:** 353 y 354 (esperan DA-3 de desarrollo y DA-4 de Pauta;
  354 es independiente y puede abrirse ya), luego F4, F5, F6 (redactar el contrato con la investigación ya hecha) y F7 (tickets hijos
  y cola de migraciones). F2 quedó sin cubrir metas, Pauta/ROAS, gasto convertido, WhatsApp, CSV, Mi espacio ni las otras 9 tools del MCP.
- **2026-11-07 (noche): F0, F1 y F3 del 385 hechas e integradas a main** (informes en `docs/auditoria-datos-2026-11/`,
  solo lectura). F1: 29 hallazgos (una "venta" con un predicado y seis recorridos, "agendas" con cuatro universos, "show"
  con siete cuentas, "sin UTM" con tres definiciones, cobertura en tres formas). F3: 19 hallazgos; los altos son varios leads
  ([%]) fuera de "leads del rango" por el parcial de Typeform sin `fecha_envio`, y varias citas pasadas aún en
  `resultado = 'agendada'` (causa de datos del [%] de cobertura). F0: 356 y 362 cerrados con evidencia; 353 y 354 sin
  empezar; falta el guardián del N7 del ADR 0115. **Sigue:** F2 (paridad cruzada contra la base, ya con insumos), el grill
  de las cinco decisiones abiertas del 385 (antes de F4) y F6 (fuentes del contrato de métricas, aún sin investigar).
- **2026-11-07: el ticket 385 pasa a ser la auditoría COMPLETA de métricas y datos del CRM (decisión de desarrollo, obligatoria).**
  La segunda prueba del MCP (Tactical, octubre) ya cita la fuente en palabras y con enlace, pero repitió la ambigüedad:
  "ventas" (17, por fecha de venta) junto a "% de cierre" (varios vendidos ÷ varios shows = [%]), dos universos con casi el
  mismo nombre, y unidades del embudo que no se reconcilian (varias agendas, 290 sin resultado). Además, una de las dos
  llamadas falló antes del handler y no quedó en `mcp_llamadas` (probable `periodo` inventado, "octubre"). El 385 queda en
  fases: F0 línea base y reclasificar 351 a 362 (de los doce, solo el 352 está `done`; siete ni se empezaron: 353, 354,
  355, 358, 359, 360 y 361), F1 inventario por métrica y superficie, F2 paridad cruzada con datos reales, F3 modelo de
  datos y formas normales, F4 centralización, F5 nombres y tools del MCP, F6 contrato del repo para métricas y datos
  (con fuentes aún por verificar) y F7 tickets hijos y migraciones. Cinco decisiones abiertas para un grill con desarrollo antes
  de F4. No se implementa de corrida: F0 a F3 son solo lectura.

- **2026-11-07: MCP del CRM, pasos 0 a 2C mergeados a main (ticket 348).** Servidor `/api/mcp` con token personal
  (hash sha256, revocable, scope lectura/escritura, tope de 300 llamadas por minuto y bitácora en `mcp_llamadas`) y once
  herramientas de solo lectura: `programas_visibles`, `resumen_del_hub`, `consultar_metrica`, las cinco de operación
  (`buscar_leads`, `ficha_de_lead`, `ficha_de_deal`, `tablero_de_deals`, `bandeja`) y las tres de decisión
  (`cartera_vencida`, `pauta_roas`, `origen_del_programa`), más la sección "Conexiones de IA" en Mi espacio (solo
  developer emite y revoca). Páginas y herramientas comparten guardas, filtros y proyecciones; `lib/mcp/` no hace SQL.
  Verificado el 7-nov en local: typecheck, lint y `next build` limpios; 136 tests focalizados verdes (MCP, guardianes,
  páginas y consultas tocadas); la suite completa la valida el CI. Migración 0117 ya aplicada en producción. Se
  agregaron topes de longitud a `programa`, `id`, `q` y `cohorte` de las herramientas. **Falta del 348 (7-nov, tarde):** solo la prueba manual del developer (conectar con `claude mcp add` y comparar una cifra con el Hub); las peticiones forjadas y `operations.md` §8.1 ya están hechas, y el ticket queda `en main` hasta esa prueba. La primera prueba real (Tactical, octubre) funcionó y dejó tres hallazgos escritos en el ticket 385: dos cifras de "ventas" sin distinguir (17 contra 11), la salida con nombres internos, y la latencia, que era del cliente (96 y 890 ms en el servidor). Se agregaron las instrucciones del servidor (`lib/mcp/instrucciones.ts`) y el contrato de mantenimiento (`docs/mcp.md`, `tests/mcp-contrato.test.ts`). Lo que sigue: 385 y 386 (integridad de las herramientas), luego 383 (OAuth, con su lista "Antes de abrir el MCP a otros roles"), 384 (escrituras) y 387 (administración visual y gráficas, en `idea`).
  **Huecos conocidos, no bloqueantes mientras solo el developer emita tokens:** (1) los tokens no caducan; (2)
  `mcp_llamadas` crece sin retención; (3) `tablero_de_deals` y `cartera_vencida` no paginan (respuesta grande a escala);
  (4) el tope por minuto cuenta con un SELECT y admite un pequeño sobrepaso bajo ráfaga concurrente. Revisarlos en el 383 antes de abrir el
  MCP a otros roles.

- **2026-11-04: Weekly con gerencia y Hub › Hoy rediseñado (ticket 378).** Prioridades del weekly: atacar el Hub página
  por página y dejarlo pulido; éxito = datos reales, consultas estandarizadas y sin huecos, y trazabilidad (toda cifra
  abre su pop-up o lista). El plan quedó en `lo-que-toca-hacer.md` (raíz) y la transcripción en
  `docs/reportes/weekly-2026-11-04-transcripcion.md`. **Hecho en Hoy:** vocabulario en un solo módulo
  (`lib/vocabulario-metricas.ts`: Objetivo con apellido, Llevamos, Leads que hacen falta, Asistencia a la cita, Cierre
  de ventas; "Meta" queda solo para Meta Ads); botón Info con anclas y tabla de contenido horizontal
  (`components/hub/`, compartidos para las cinco páginas, solo Hoy los usa); Hoy en tarjetas sin desplegables
  (`components/dashboard/hoy/`); panel de Configuración con los seis campos explicados (nombre, para qué, qué cifras
  cambia, ejemplo, de dónde sale el valor); cifras de leads y de citas debidas abren lista. **Verificado:** typecheck,
  lint, build, 205 tests de 7 archivos (reporte de la sesión hub-hoy) y cifras contra producción en solo lectura;
  recorrido visual en `dev:local` el 4-nov (Info, Configuración, cifra con datos abre su resumen, consola limpia).
  **Pendiente:** celular, PDF de Hoy, checkpoint verde, el punto 13 de desarrollo queda parcial ("Objetivos del mes y la
  cohorte" repite parte de "La semana"), y las otras cuatro páginas (Comercial, Dinero, Pauta, Origen) con el mismo
  ciclo. **Ojo:** una cifra sin filas no se pinta clicable (ADR 0067 punto 5), así que en un día en cero "Cupos
  vendidos" y "Leads de hoy" no son botones; si desarrollo quiere que lo sean aun en cero hay que enmendar ese punto.
- **2026-11-03: PUSH-1 decidido, solo documentación.** Se leyó el PDF de 30X (Instructivo del Confirmador v3.3) y el
  playbook que Juanito ya corre en 30X (§18.CU). Decisiones de desarrollo en `docs/plan.md` §7 PUSH-1: el playbook de Juanito
  (link al closer, nunca al lead), sin venta cruzada, la confirmación entra al CRM (343) antes de prender nada en Retia,
  y cancelar a quien no confirmó en casos seguros con modo aprobar (enmienda del ADR 0114, punto 10; ticket nuevo 366).
  El lado de Juanito quedó en el 346, con el cruce de correos medido contra producción: **setter A no está en el
  directorio de Juanito**. Orden: 343, luego 366 y 346, y la prueba con un closer.
- **2026-11-01: un solo formulario de abono, con el tipo elegido primero (enmienda del ADR 0113).** Operaciones reportó
  que no podía registrar un one-to-one de [monto] desde "Pagó ahora": el pop-up solo registraba ticket y la reja del
  saldo lo rechazaba; el adicional vivía en otro botón de Facturación. **Hecho:** `FormularioAbono` pide primero
  "¿Qué está pagando?" (Programa o Servicio adicional, sin valor por defecto) y lo usan el pop-up de Transición y
  Facturación › "Registrar abono"; el adicional exige la nota "¿Qué se vendió?" y no mueve la etapa (desde el pop-up el
  deal se queda donde estaba); la tarjeta de ticket sale deshabilitada, con motivo, en etapas sin flecha a Ganado o con
  el deal cerrado. Se borró `registrarAbonoAdicionalAccion`. **Decidido:** nota obligatoria (era opcional en el ADR
  0113, ahora enmendado). **Verificado:** typecheck, lint y 80 tests del cambio (los que reportó Codex; no se re-corrieron
  por swap lleno); recorrido en pantalla con la base local (adicional de [n] sobre saldo de 797 desde la ficha y desde
  el pop-up, deal sin moverse; tarjeta de ticket deshabilitada en Potencial). **Pendiente:** el checkpoint del CI
  valida la suite completa. Se corrigió el comentario de `components/deals/tablero-kanban.tsx` (el arrastre a Ganado
  abre este pop-up, no la ficha). Sin migración.

- **2026-10-31: Daily Tech con operaciones (transcript de Wispr) y lo que dejó anotado.** Solo documentación, sin código.
  **Anotado en el repo:** A-172 y ticket 365 (la búsqueda de Leads se borra al abrir una ficha y volver); decisiones
  PUSH-1 y MEDIA-GRAIN-1 en `docs/plan.md` §7; incidente de UTM en `docs/operations.md` §9.
  **Pendientes de desarrollo (no son código):** (1) escribir en el **grupo de Paid** (no por privado) a pauta B y pauta A: usar
  la plantilla de UTM en todos los anuncios; hoy hay anuncios con la vieja, la nueva y mezclas; por privado se les
  olvida y por operaciones se pierden 2 días. (2) Revisar los botones de postular de las landings de Confianza,
  ComunicArte y Tactical: están perdiendo campos UTM (los botones tienen que pasar todos los UTM del estado de sesión);
  quien mueve las landings es pauta A; creador C/BSL se omite mientras le sigan haciendo cambios. (3) Juanito: leer el PDF
  de pushes de 30X (usa Baileys, igual que Juanito), medir riesgo de baneo y casos borde, y avisar a operaciones antes del
  lunes 3-nov (PUSH-1). (4) Grain a media: el transcript ya se extrae por lead nuevo (sin probar); falta definir con la
  review de media A y media B cómo entra a media como insumo (MEDIA-GRAIN-1). (5) MCP del CRM (MCP-1): sin avance, se retoma
  el fin de semana. (6) Seguimiento: el lunes 3-nov media debe empezar a crear las piezas en el CRM y usar el UTM
  que genera, en vez de publicar sin pasar por él. (7) Cockpit: el traslado al CRM sigue en curso.
  **Ya hecho antes de la reunión (para no repetirlo):** Juanito con el brochure nuevo; dos números distintos
  (formulario vs Calendly) ahora se mandan con el del formulario y el segundo como "también aparece", comparando contra
  la API de Typeform en los tres programas; el número de Calendly sin +57 también se resuelve; el último push a closers
  dice "llenen el CRM", ya no el Sheets; la escalera de deals; los cambios de pauta del Hub; el link fijo de creador.
  **Sin acción:** el Typeform de creador D se volvió a pagar el 29-oct y nunca se pasó a Adapta; operaciones dice que no es un
  costo de retirada, así que no se hace nada.
- **2026-10-31: auditoría del semáforo de Confianza en Alertas Paid Media y cuatro arreglos.** Desarrollo sospechaba que Confianza no traía bien los datos. Medido contra Meta en vivo (solo lectura): `gasto_pauta` coincide con los insights de la cuenta al peso y a la agenda, el píxel "Power Talk" dispara `invitee_meeting_scheduled`; **no hay bug de ingesta**. Lo que confundía: (1) la cuenta llegó al tope de gasto el 30-oct hacia las 14:00 (el gasto se frenó; hoy el tope se levantó), y el aviso solo salía con el tope ya alcanzado; (2) Pauta duplicó la campaña "Advtg" como "v2" (otro `id_meta`, no hereda `proposito`), así que el 🆕 pedía clasificar otra; la respuesta de desarrollo `200417 A` sí funcionó, sobre la vieja (`change_log` 31-oct 07:28 UTC); (3) el rezago de Meta (cuenta la agenda el día en que vieron el anuncio) pintaba 🔴 "sin agendas" a las 11:00 y 14:00 con la cita ya en el CRM; (4) el sync por hora usaba `refrescarArbol: false`, así que un anuncio creado después del refresco diario quedaba fuera del semáforo hasta el día siguiente.
  **Arreglos:** `diagnosticoDeCuenta` avisa "cerca del tope de gasto (queda N% del tope)" con menos del [%] (`UMBRAL_CERCA_DEL_TOPE`, con `ponytail:`: ignora el ritmo; evolución = días de margen); `colorDelCosto` recibe `enCurso` y, con Meta en 0 y CRM > 0 durante el día, devuelve gris con motivo `meta_sin_contar` ("esperando a Meta"; el cierre sigue pudiendo ser rojo y la racha no cambia); `CampanaSemaforo.activa` (estado `ACTIVE` del árbol): el mensaje lista solo las activas y suma el resto en "Pausadas con gasto", los totales no cambian y el 🆕 sigue listando toda campaña sin clasificar con gasto (sin clasificar cuenta como agenda); `clasificarCampanas` casa el código por sufijo del `id_meta` (`endsWith`) y, si coincide con varias, responde "usa: #…"; `sincronizarDiaEnCurso` pasa `refrescarArbol: true` (una consulta más a Meta por cuenta y corrida; el árbol no pisa `proposito`). Contrato del endpoint: llave nueva `activa` en ambas listas de campañas (Juanito no valida llaves de campañas, solo `envios`, `configuracion` y `texto`; no requiere cambio ni despliegue).
  **Datos:** con ok de desarrollo, la campaña v2 de Confianza (`…920417`) quedó `agenda` en producción, con `change_log` (origen `app`, "desarrollo desde Claude Code"). **Verificado:** typecheck, lint y 74 tests (semáforo, color, endpoint, mensaje, propósito, sincronización del día, salud de cuentas). Pendiente: checkpoint de CI. Pauta debería saber que duplicar una campaña la deja sin clasificar hasta que alguien responda el código.
- **2026-10-30: arrastre del Kanban a Re-agenda y "Se movió" sin pop-up (reportado por operaciones, video de gerencia comercial con el deal de lead G).** Causa: desde el 219 (9-oct), `fallida` y `reprogramar` hacían `router.push(ficha?accion=…)` y nada leía `?accion=` (`useAccionPedida` sin llamadores): sin pop-up y sin error. Arreglo: `useResponder` abre `DialogoFallida` y `DialogoReagendar` (los de Resultado de la llamada) aquí mismo; se borró el código huérfano de `accion-pedida.ts` (queda `ID_DE_SECCION`); guardián `tests/respuestas-sin-callejon.test.ts` (ningún `?accion=`). Además, Agendado con pendiente ofrece "Agendar nueva cita" (E7 limpia el pendiente; con hora de Calendly crea la cita real y Calendly avisa al lead; con hora externa solo escribe la llamada) y el arrastre Re-agenda → Agendado ya no ofrece "Se movió" (no hay cita que mover). `llevaA` y `cambiaLaEtapa`: agendar desde Agendado no cambia de etapa. Un gerente sin `operaComoCloser` sigue viendo el 403 al confirmar (ADR 0003); desarrollo B lo tiene en `true`, así que no le pasa. Probado en navegador contra `dev:local` (arrastre y menú disparados por JS, no con mouse real); build verde. Pendiente: verificar en producción con un arrastre real y el checkpoint de CI.
- **2026-10-30: ticket 363 implementado en `t363`, pendiente de ejecución de tests/build en el checkout principal.**
  Un barrido único (`lib/calendly/reconciliar.ts`) reconcilia por UUID y luego correo confirmado desde ingesta,
  webhook y cron; repara deals bajos por el motor, deja rastro y expone alarmas. La matriz nueva invoca las dos
  rutas firmadas y cubre órdenes, simultaneidad, parcial/completo, reintento, reagenda, cancelada, duda, frontera e
  I1–I4. El caso cancelada encontró un bug real: `vigente(calls)` no implica cita activa; ingesta y barrido ahora
  exigen también `resultado = agendada`. N8 reescribió ADR 0049, la precisión en 0069, índice y glosario. Typecheck,
  lint y `git diff --check` limpios. El runner no inició: `spawnSync ps EPERM`; no se intentó rodeo ni build.

- **2026-10-29 (noche): la tabla del ROAS abre un pop up por campaña.** Antes `roas_campana` desplegaba conjuntos y anuncios
  dentro de la tabla; ahora la fila de la campaña (`FilaDeCampana`, `components/pauta-roas-campana.tsx`) abre un diálogo con su
  detalle y la URL ya no lleva `roas_campana`. Typecheck, lint y build verdes; tests no corridos en local (swap alto).
  **Pendiente:** mirarlo en `dev:local` (ancho del diálogo, Esc, foco) y el checkpoint.
- **2026-10-29 (tarde): 350 hecho, ROAS por campaña › conjunto › anuncio en Hub › Pauta.** Codex implementó en
  `.claude/worktrees/350` (rama `350-roas`), una ronda de arreglos tras la revisión: los deals que nacen de un PARCIAL
  se perdían del ROAS (ahora un parcial se pliega en su completo y uno solo suma citas y ventas, no registros), filas
  vacías de campañas viejas, tabla plana (`roas_campana` abre conjuntos y anuncios) y "Cuándo" en ventas vía
  `ubicacionesDeEscalera` (la usa también `cargarEscalera`). Lista `pauta_meta` (nivel, id, paso), CSV
  `hub/pauta-citas.csv` sin persona, y el paid trafficker ve nombre y etapa (`veLeadsDePauta`, enmienda ADR 0052).
  Antes, mismo día: tabla de origen con % no show sin "n de m", ventas con etiqueta y Sin UTM al final (`7d21a110`).
  **Pendiente:** checkpoint verde; recorrido con árbol y gasto reales de Meta (la base local no los tiene, todo cae en
  "Sin anuncio" / "sin pauta"); quitar el worktree (`rm node_modules`, `git worktree remove`).
- **2026-10-29: Pauta con no shows por origen, listas por campaña y resultado, periodo visible (349 hecho) y grill del 350.**
  Sesión de desarrollo sobre lo que pidió Paid Ads Trafficker (mucho no show, ROAS ≈ [n]). **Hecho y en main** (`6d24f2e6`; build verde y recorrido como gerente el mismo día, claro y oscuro. El recorrido
  cazó que la lista de Sin UTM contaba también las agendas sin envío de origen, 6 no shows contra 5 de la tabla: arreglado
  en `metricas-con-filas` con test en `tests/origen.test.ts`): `pautaInterina`
  suma shows y no shows por origen; `components/pauta-interina.tsx` tiene las columnas Shows, No shows y % no show ("n de m
  citas") y cada cifra abre su lista; `hub/lista` ganó los filtros `campaign` (registros y agendas creadas) y `resultado`
  (`show`|`no_show`, solo agendas creadas), vía `urlDeLista`; el chip de `SelectorPeriodo` lleva ícono, borde de marca y el
  rango. **Ventas (operaciones, mismo día):** columna Ventas en la tabla de origen con "en llamada · después · sin llamada" y "completas · parciales" (escalera ADR 0109, ventas cerradas en el periodo; la lista `escalera` acepta ahora filtros de origen, `ventas`/`despues` y `pago`). Los links de Pauta solo salen con `veEquipo` (los de ventas, con `esAdministrador`). **Pendiente: el 350, grill cerrado, sin construir** (decisiones en
  el ticket): ROAS = contratado, anclado a la fecha de registro, total de Paid con todas las ventas y filas solo con anuncio
  y cobertura visible, tarjeta nueva en Pauta, marca "aún madurando" por fila, CSV anonimizado. **Decidido (desarrollo):** el paid
  trafficker ve el lead detrás de cada cifra (nombre y etapa), sin closer, deal ni monto; se construye con el 350
  (enmienda de DP-12, ya escrita, y del ADR 0052, por escribir). `docs/metricas.md` ROAS actualizado. **Arrancar el 350:**
  `docs/tasks/350-…md`, `lib/queries/hechos/*`, `lib/queries/origen.ts`, `lib/pauta/arbol.ts`, `components/pauta-interina.tsx`.

- **2026-10-29: link fijo del creador, solo desde Creadores (media, medir).** Las piezas normales llevan siempre fecha
  y red; `permanente` ya no se pide en el formulario ni en la edición (`lib/media/piezas.ts`). El link fijo se crea
  solo desde la pestaña nueva **Creadores** de `/media` (`crearLinkFijoDeCreador`): una permanente por creador y red
  más una **sin red** que media elige (`utm_source=creador`, `UTM_SOURCE_CREADOR` en `lib/atribucion/canal.ts`).
  Pide migración **0111** (`piezas.red` nullable, índice único con `coalesce(red,'')`, CHECK red-o-permanente):
  **escrita y revisada, NO aplicada a producción**; la aplica la sesión principal con ok de desarrollo antes de desplegar,
  y el código nuevo no corre sin ella. ADR 0108 punto 2 y 0110 punto 4 enmendados. Verificado: typecheck, lint,
  build y 71 tests (piezas, lista, link, emparejador, extensión). Sin recorrido visual de la pestaña todavía.

- **2026-10-28: 145, el rol Customer Success listo para operar.** A-114 (Onboarding junto al nombre, para todos
  los roles: en 375 px el CS ve la acción sin desplazar) y A-115 (el nombre va morado solo si abre la ficha) en
  `app/(app)/p/[programa]/students/page.tsx`. Recorrido en `dev:local`: alta de un CS por Ajustes › Usuarios,
  membresía por Programa › Equipo (sin selector de Calendly), aterriza en Students, marca onboarding; Leads, la
  ficha del deal y Tactical le quedan cerrados. Forjada `marcarOnboardedAccion` con un deal de Tactical: "No existe
  el deal" y la base sin moverse. **QM-5 cerrada por desarrollo:** pasos del onboarding como filas por programa que edita
  el CS, casillas con quién y cuándo y "Marcar todo"; es la segunda parte del 145 (pide migración, la aplica la
  sesión principal). Desarrollo creó en producción a customer success A (Comunicarte) y a customer success B (Tactical Investor) como
  Customer Success, con membresía activa; verificado en la base (lectura). El nombre de gerencia quedó como `Dans2006`.

- **2026-10-28: 314, clasificar por WhatsApp solo con el formato exacto.** En Alertas Paid Media, gerencia citó el
  semáforo de las 14:00 mencionando a pauta B y Juanito respondió "No encontré 250 / No encontré `<id-de-la-mencion>`". Causa:
  los dos filtros eran laxos. Juanito pedía un número de 4+ dígitos (la mención `@<id-de-la-mencion>` lo es) y
  `\b[al]\b` (la preposición "a"); el parser del CRM sacaba todo número y toda "a" suelta. Sin código real no escribió
  nada, pero "el 9375 a qué se debe?" habría marcado la 9375 como agenda sin error. **Decisión:** la regla vive solo en
  el CRM (`parsearClasificacionDeCampanas`, `lib/pauta/proposito.ts`): cada palabra es un código o una marca, si no
  devuelve `null` y el endpoint responde `{ texto: null }` sin tocar la base. Juanito (§18.DJ, rama
  `fix/clasificar-formato-estricto`) ya no filtra: reenvía toda respuesta que cite el semáforo y calla con `null` o si el
  CRM falla (ya no dice "No pude guardar"). Despliegue en ese orden: CRM primero (el Juanito viejo con el CRM nuevo solo
  arriesga un "No pude guardar" a un comentario; al revés, el CRM viejo le explicaría el formato a cada comentario).
  Tests: `tests/proposito-campanas.test.ts` 8/8, Juanito `test/semaforo-retia.test.js` 16/16. **Desplegado el 28-oct:**
  CRM `103b43e6` (Vercel Ready), Juanito PR #55 → `56db266`, `deploy.yml` `alcance: todo` verde. Falta el checkpoint.
- **2026-10-26 (noche): 314 en producción, campañas de agenda y de lanzamiento en el semáforo.** Pedido de desarrollo B en
  Alertas Paid Media ("mejor aparte"): el lanzamiento busca registros y le inflaba el costo por agenda a Comunicarte
  y Tactical. Meta no las distingue (las 10 activas son `OUTCOME_LEADS`), así que la clasificación es un dato por
  campaña, `pauta_objetos.proposito` (migración 0102, aplicada a producción el 26-oct; nulo = sin clasificar, cuenta
  como agenda). Enmienda HQ-4.
  - **Mensaje:** el costo y el color salen solo de agenda; 🚀 Lanzamiento con su gasto y el total del programa; 🆕 lista
    las campañas sin clasificar con gasto ese día y pide responder citando "4521 A, 8830 L"; cada línea lleva su
    `#código` (final del `id_meta`, único entre todas las campañas) para corregir igual que se clasifica.
  - **WhatsApp:** `POST /api/semaforo/clasificar` (`lib/pauta/proposito.ts`), mismo secreto que el semáforo; Juanito
    reenvía la respuesta citada tal cual (PR #52 de Juanito, desplegado en `0f6587c` el 26-oct, §18.DH de su handoff).
  - **Verificado:** CI verde en `504fabde` (el primer push salió rojo por dos expectativas: el pie había perdido
    "CRM = citas con UTM de pauta" y el desglose de una sola campaña va con nombre completo); Vercel listo y
    `/api/semaforo/clasificar` responde 401 sin secreto. Juanito reconectó sin QR. Pendiente de Pauta: qué evento
    cuenta como registro para el costo por registro del lanzamiento.
  - **Primer mensaje tras el despliegue:** las ~varias campañas con gasto salen en 🆕; hay que clasificarlas una vez.

- **2026-10-24 (noche): 253 y 256 en main (`fbdb7a9c`, `9d69951b`, docs `ad6cd1f4`), sin empujar, esperando el CI.** Codex en paralelo, cada uno en su worktree (`.claude/worktrees/t253` y `t256`, ramas `codex/t253` y `codex/t256`, siguen vivos hasta el CI verde).
  - **253:** `lib/queries/proyeccion.ts` (`calcularProyeccion` puro, `leerProyeccion` sobre la capa de hechos) y `components/dashboard/proyeccion.tsx`, montado en Hoy con `proyeccion` en `vista-hoy.ts`. Ventana por defecto: 10 días hábiles recortada al inicio de la cohorte; conversión: objetivo `conversion_agenda_venta` de la cohorte (sin área) o, sin él, la de la cohorte cerrada anterior. Sin ventas o sin conversión: "—" con la razón. **PQ3 (HQ-5) sigue abierta:** la ventana y la conversión son parámetros con valor por defecto escrito en la pantalla; al decidirse se cambia el valor, no el código. El reparto semanal es uniforme por día hábil. Corregido en la revisión: la nota "sin meta hasta el 253" de Leads de hoy y el plural de "día hábil".
  - **256:** `echarts` 6.1.0 exacto (ADR 0091), `components/graficas/` (`contrato.ts` puro, `lienzo-grafica.tsx` cliente, `grafica.tsx`, `grafica-dinamica.tsx`), `SeriesLineales` borrado, Dinero y Deals contra agendas migrados. Contrato en `docs/structure.md` §9 y fila "Cómo se dibuja una gráfica" en AGENTS.md. Guardián `tests/graficas-guardian.test.ts`.
  - **Verificado:** typecheck, lint, `next build` y los tests de cada ticket; recorrido en `dev:local` (Hoy, Dinero y Comercial; oscuro, claro y 375 px; tooltip con día, valor, comparación y cambio en número y %). **No verificado:** suite completa (la corre el CI), `npm run test:humo`, las cifras de 253 con datos reales de ventas (la base local no tiene) y comparar las cifras migradas del 256 contra producción. Detalle menor: el tope del eje Y puede salir poco redondo (`[n]`).
  - **Lección operativa:** Codex dejó `echarts` en `package.json` pero el worktree compartía `node_modules` por enlace; hubo que cambiarlo por copia APFS e instalar. Un brief que instala una dependencia debe decirlo para el worktree o hacerla la sesión central antes de lanzar.
  - **Siguiente:** CI verde, luego reapear y borrar los worktrees (`rmdir node_modules` o `rm -rf` de la copia, `git worktree remove`) y marcar `done` con el checkpoint. Listos después: 254 (comparte Hoy con el 253), 123 y 125, 257 y 300 (con migración).

- **2026-10-24 (tarde): 309, 310 y 312 en main (`4fd5d3b8`), con Codex en paralelo.**
  - **309:** `filtroDeEnvios` (`lib/queries/hechos/envio.ts`) es el único predicado de envío completo; lo usan
    `agrupar`, `listar` y la métrica `registros`. Salieron `filtroRegistros`, `listaDeEnvios` y la métrica `envios`;
    Origen abre `registros` con `source`/`medium`/`categoria`. Columna Persona en todas las listas del Hub, solo para
    quien administra; el paid trafficker abre `registros` y `proyectarParaTablero` le anula persona, closer y deal
    (la página tampoco pinta esas columnas).
  - **310:** "Configurar" en Meta del mes, cada cohorte, cohortes sin ventana y Cupos vendidos, hacia
    `programa?seccion=ventas#cohortes` o `#cohorte-<id>` (`enlaceConVueltaAFragmento`). Programa muestra "Volver"
    cuando trae `desde`.
  - **312:** `tasasDelEmbudo`: cada paso sobre el anterior y sobre Dejó datos. Simplificado a pedido de desarrollo: el
    total nombra el paso anterior ("de los que completaron") y debajo "del total"; la tabla, solo el % sobre la columna
    anterior. Abierto: "Llegó al Calendly" cuenta
    parciales que agendaron o vienen High, así que su tasa sobre "Completó" puede pasar de 100% (no se tocó: fuera
    de alcance).
  - **Sin verificar:** recorrido visual a 375 px y build local (swap alto); la suite la decide el CI.

- **2026-10-24: Hub, tres frentes en paralelo con Codex: 251 y 248 en main, el 299 ya estaba hecho.**
  - **251 (`67a004c2`):** Periodo y "Comparar con", sin A ni B. Dos llaves nuevas y opcionales en la URL,
    `comparar=no` y `comparar=cohorte`, decididas por la sesión cuando Codex se detuvo (no había cómo escribir "no
    comparar"); las URLs viejas no cambian.
  - **248 (`5cb2c5f8`, `20c89906`):** Hub › Origen. La revisión cazó tres defectos que no lanzan error (el "nuevo" por
    tupla, la regla decidida por el orden de la consulta, y agendas duplicadas o perdidas entre filas); tres fix-ups,
    cada uno con test. `/ajustes/canales` redirige a Origen y el paid trafficker queda sin Ajustes.
  - **299 duplicado:** el `main` local no tenía los commits del 23-oct, así que se lanzó otra vez. Se descartó; de él
    solo entró el % de show por cita (desarrollo, 24-oct), al lado del por deal (`055f07fe`). **Antes de lanzar un ticket,
    `git fetch` y leer el tracker de `origin/main`, no el del checkout.**
  - **CI:** `055f07fe` cayó en un shard (tests de Ajustes que esperaban Canales); `20c89906` lo arregla.
  - **Producción cayó en Hub › Hoy** (24-oct, mediodía): `llamadaYaDebiaOcurrir` metía un `Date` en `sql` (la regla 🩸
    de AGENTS.md); PGlite lo acepta y ningún test lo vio. `c5301f4f` lo arregla con `lte`/`or` sobre las columnas,
    probado contra la base real. **Al revisar código de Codex, `rg` por `Date` dentro de `sql` antes de empujar.**
  - **Deuda nueva, ticket 309:** las listas `registros` (Hoy) y `envios` (Origen) son dos predicados para la misma
    pregunta. Va en su propia sesión.
  - Falta para cerrar 248 y 251: recorrido visual (escritorio y 375 px) y `npm run test:humo`.

- **2026-10-23: 299 Hoy fiel cerrado (falta checkpoint).** Hub › Hoy se arma para cualquier día con
  `armarVistaDeHoy` (como estaba al cierre del día). Decisiones de desarrollo en `docs/metricas.md` §3.5: dos tarjetas
  (Agendas creadas y Citas de hoy), % de show por deal con las reagendadas que no cuentan, Leads de hoy = registros sin
  meta hasta el 253, caja igual, y la meta del día descuenta las ventas de hoy (regla: todo dinámico según el CRM).
  Hallazgos: la tarjeta "Agendas" del 252 ya contaba citas por fecha de cita (la fila de §3.1 decía otra cosa, se
  corrigió); la cohorte contaba ventas sin fecha de corte (arreglado). Comparado el 22-oct: registros = Typeform,
  citas = Calendly; lo que no cuadra es que las closers no registran el resultado (parte de las citas de ComunicArte sin
  resultado al día siguiente), así que el % de show de Hoy mide registro, no asistencia. Sigue: 253, 254, 257 y 300.

- **2026-10-23: dCal (Dapta) evaluado como reemplazo de Calendly; piloto en el ticket 308.**
  - **Hecho:** evaluación de solo lectura con los docs de dCal (https://docs.dapta.ai/dcal/dcal) y el código
    (https://github.com/Dapta-Tech/dapta-calendars-slate). No se creó nada en dCal.
  - **Veredicto:** sirve para el lado del CRM (round robin por team, reserva y reagenda por API, webhook firmado),
    pero **no reemplaza hoy el flujo del formulario**. Dos huecos: no prellena ni se integra con Typeform ni con
    dForms (el Scheduler de dForms es solo Calendly), así que el envío pierde el id de la cita (ADR 0057); y un
    solo workspace para todos los programas, así que la frontera va por un mapa team→programa (molde del ADR 0098).
    El detalle, con fuentes, está en el 308.
  - **Decidido (desarrollo):** no migrar todavía; primero el piloto del 308, y la decisión sale como ADR nuevo.
  - **Piloto, fase 1 hecha** con `DAPTA_CALENDARS_API_KEY` (en `~/.zshrc` de desarrollo): reservar, reintentar,
    reagendar (v1 conserva el `uid`, v2 crea otro) y cancelar, sobre su evento personal; nada quedó activo.
    Resultados en el 308.
  - **Fase 2 hecha** sobre el team `piloto-retia` que creó desarrollo: reservar, leer y reagendar citas de team funciona
    (`PATCH /v1` también en team); la cita trae `eventTypeId`, no el team, así que la frontera va por evento.
  - **Pendiente y por qué:** el reparto no se midió (las 4 reservas cayeron en el mismo host: el segundo no estaba
    libre) y falta un webhook de prueba. Las dos cosas las hace desarrollo en el dashboard de dCal.
  - **23 y 24-oct:** operaciones entró al workspace y al team. El Meet funciona con un calendario destino por host
    (reserva real desde la página pública, ya cancelada), pero la API devuelve `meetingUrl: null`. Ninguna
    integración nativa con Typeform ni dForms; la salida recomendada es una pantalla de agenda del CRM (tabla en
    el 308). Siguiente: el webhook por un túnel temporal (cloudflared).

- **2026-10-23: envíos falsos. Medición, grill, ADR 0105 y tickets 301 a 307.**
  - **El disparador:** el 22-oct entró a Tactical un troll con una amenaza contra un niño, al parecer dirigida a creador D
    (nombre "No te da pena estafar con tu hijo presente", correo `tevoyamatar@`, tel 312 345 6789, y un segundo envío
    con otro correo y el mismo teléfono). Lo vio operaciones armando los push de Juanito. El dedup lo dejó en un lead
    cuyo deal sigue en Agendado, pero su llamada está **cancelada**. **La cita viva es una llamada suelta** con el
    segundo correo (`voy_por_tuhijo.estafadorhp@`), en el Inbox de Tactical. **No se anuló nada:** antes, creador D o
    Gerencia guardan la evidencia.
  - **Medido (solo lectura, 90 días, varios envíos):** ~5 personas falsas externas (el troll, `a@gmail.com`,
    `carlos@gmail.com`, "John Doe" y `prueba@gmail.com`) más las pruebas internas de desarrollo (todo AI Second Brain
    Jurídico, "PRUEBA CRM 1", "Manuel5 TEST"). Teléfono con 7+ dígitos seguidos: cero falsos positivos (con 6, lead L y lead M salían marcados). La regex de palabras ofensivas no sirve ("trata" contiene "rata").
    Varios correos en un lead no es señal. Un envío pesa en promedio 850 bytes de respuestas.
  - **ADR 0105:** Sospechoso es una marca derivada del deal, visible y contando (no es etapa ni lo esconde). Marcan
    las reglas y Haiku, en unión. Nada se anula solo. Lo resuelve `puedeTrabajarDeal`, y hay una pestaña en Inbox.
    Anular por envío falso anula en cascada (deal, llamadas, envío y el lead si todos sus envíos son falsos) y cancela
    la cita, **sin borrar**. Desarrollo pidió borrar y se descartó: rompe el ADR 0026 y destruye la evidencia. El juicio
    corre en `after()` fuera de `lib/ingesta/`, y **cada envío recoge los pendientes: sin cron** (desarrollo).
    **Punto 7 (desarrollo lo vio a mitad de sesión):** una cita suelta de Calendly también se juzga; si no, la cita del
    troll se habría escapado. Hay 9 sueltas vigentes en 90 días.
  - **Haiku y no Jev (TypeSafe), por ahora:** Haiku [monto] al mes, Jev ~0,03; el costo no decide. Jev promete
    certeza calibrada, pero su fuerte es el inglés y su punto débil el contenido adversarial. Se compara después.
  - **Vocabulario** (`docs/overview.md` §11): Sospechoso, Envío falso.
  - **Tickets 301 a 307** (`docs/tasks/README.md` §16). Cola de migraciones: 301 (columnas de anulación en
    `submissions` y `leads`) y después 304 (veredictos). El 303 es puro y arranca ya. Medido para el 301 y el 302: 44
    lecturas de `submissions` en 28 archivos y 58 de `leads` en 37 tienen que decidir su vigencia.
  - **Pendiente:** `ANTHROPIC_API_KEY` en Vercel para el 305 (la pone desarrollo). Código muerto visto y sin tocar:
    `leads.motivo_descarte`, que nadie lee ni escribe. `scripts/tmp-299-medir.mjs` sin trackear es de otra sesión.

- **2026-10-22 (mañana): pipeline comercial documentado; Lead Value con intención (ADR 0102); Kanban con Re-agenda y vistas (ADR 0103).**
  - Del loom de closer C (Wispr Flow, 22-oct). Todo en `docs/manuales/pipeline-comercial.md` (vista del pipeline de
    punta a punta con cifras de producción) y anotaciones A-156 a A-158.
  - **Medido:** "facilidades de pago" vende [%] contra [%]; "puede esperar" [%] contra [%]; y ninguna de las dos
    sumaba en Lead Value. Simulada la regla nueva: los niveles venden 23, 15, 6 y 0 %.
  - **ADR 0102:** cada una baja Lead Value un nivel; sin recálculo hacia atrás. **Ticket 295 en curso:** editar los tres
    Typeform, Form30x y el generador de Dapta, cada escritura con ok de desarrollo. Antes, avisar a gerencia y Pauta: la llamada
    calificada baja (parte de las citas en vez de 142).
  - **ADR 0103 / ticket 296 (ready):** columna Re-agenda derivada a la izquierda de Agendado y vistas Llamada · Setteo ·
    Todo recordadas por persona. Sin etapa nueva (confirma el 0070).
  - **🩸 Tactical sin Lead Value desde el 19-oct:** su Typeform perdió `lead_value` y `hvm_points` ese día (quién, sin
    fuente: la API no lo dice; el PUT nuestro del 20-oct solo agregó ocultos). parte de los envíos del 20 al 22-oct lo traen.
    Restaurado con el 295. Su calidad pasó a High/Low estándar el mismo día (antes High/Medium al agendar).
  - **295 aplicado en los tres Typeform** (22-oct, 9:47 a. m., con respaldo en `~/work/retia/respaldos/typeform/`).
    Las hojas no se corren: las variables propias no crean columna en Sheets. Faltan Form30x y los forms de Dapta, y
    confirmar con el primer envío real de cada programa. Manual de los closers actualizado.

- **2026-10-22 (madrugada): CAPI encendido en ComunicArte y Confianza; 282 en main; el fbclid de Tactical, roto en los anuncios.**
  - **CAPI:** desarrollo conectó Meta CAPI en ComunicArte (dataset `<id-del-pixel>`) y Confianza (`<id-del-pixel>`) el
    21-oct a las 11:18 y 11:37 pm; los dos coinciden con el pixel del form. El cron `enviar-meta-capi` (pg_cron, cada
    5 min) responde 200. Las ventas del 20 y 21-oct quedaron `omitido/programa_apagado` (se cerraron antes de
    conectar, comportamiento correcto; esto corrige la entrada de abajo, que las daba por perdidas y a Confianza sin pegar). Con ok de desarrollo se reencolaron a mano las 4 de CA y Confianza (razón
    `reencolado_a_mano: ...`, dentro de los 7 días de Meta); las 3 de Tactical siguen omitidas: no tiene conector.
  - **282:** sin columna `submissions.fbclid` (el fbclid ya se lee en un solo lugar, `utmsDelEnvio`, y el 281 ya arma
    `fbc`); lo que faltaba era la alarma: `fbclidRoto` en `salud-fuentes.ts` con el umbral de la traza, en Webhook
    Health y el semáforo. Medido tras el arreglo de las landings (21-oct desde las 6 pm): CA 40/42, Confianza 45/45,
    Tactical 4/18.
  - **🩸 Tactical:** sus anuncios activos llevan `&fbclid={{click_id}}` en los url_tags. `{{click_id}}` no es macro de
    Meta: llega literal y choca con el fbclid real que Meta agrega, así que la mayoría de envíos trae la macro
    (el CRM la descarta como centinela, no manda `fbc` falso). ComunicArte usa la misma plantilla sin ese parámetro.
    **Arreglo:** Pauta quita `&fbclid={{click_id}}` de los url_tags (el token del CRM es solo lectura). Pendiente
    antes de conectar CAPI en Tactical.
  - **Events Manager de Power Talk (desarrollo, 22-oct):** el `Purchase` aún no se ve (rango hasta el 21-oct y hasta 30 min
    de demora; revisar con rango que incluya el 22). Diagnostics: falta "advanced matching manual" del pixel, el
    `TypeformSubmit` nativo sin precio (no es del CRM) y dominios de Lovable por confirmar. `Schedule` ya llega por el
    pixel de Calendly: el 283 se reduce a Atendido (potencial), y el 294 recoge el mapa completo de eventos CRM→Meta.
  - Pendiente del frente: el primer Purchase real visible en Events Manager (Done del 281), forms de Dapta/Form30x
    con `fbclid`, 283 y 279.
- **2026-10-22 (madrugada): Meta CAPI encendida en ComunicArte y la tarjeta de conexión rehecha (281).**
  - **Pixeles medidos** con `retia-insights` (a qué dataset optimizan los conjuntos con gasto en 30 días): uno solo
    por programa. Tactical `<id-del-pixel>` (Pixel_Deceroatactical_2026), ComunicArte `<id-del-pixel>`
    (Pixel_Comunicarte_2026, lo usan las cuatro cuentas, creador A y creador B) y Confianza `<id-del-pixel>` (Power
    Talk). Los otros que aparecen son restos sin gasto. **No se soportan varios datasets por programa** (ADR 0097
    sigue): creador B no hace falta para CAPI.
  - **Cómo se saca el token** (lo hizo desarrollo): usuario del sistema tipo Empleado por portafolio, con el dataset
    asignado en control total y una app del portafolio con el caso de uso "Create & manage ads with Marketing API"
    asignada al usuario; token sin caducidad. Si "Generar token" dice "No permissions available", al usuario le
    falta la app asignada.
  - **En producción:** ComunicArte conectada, prueba exitosa y envío encendido (22-oct 04:21 UTC). Confianza tiene
    token pero no está pegado; Tactical espera que otro admin apruebe el token. Las ventas de antes salieron
    `omitido` y no se recuperan (7 días).
  - **Tarjeta Meta CAPI rehecha** (A-155): tres pasos (conectar en un diálogo, evento de prueba, encender), el
    interruptor bloqueado hasta la prueba. **Cambio de servidor:** `configurarMetaCapi` solo cambia `encendido`, y
    reconectar (`guardarIntegracion`) apaga el envío y borra `ultimaPruebaEn`; antes se podía cambiar de dataset y
    seguir enviando con la prueba del anterior. Tests en `tests/integraciones.test.ts`; typecheck, lint, build y
    recorrido en `dev:local` limpios; los tests los corre el CI.
  - **Sigue:** pegar Confianza y Tactical; 282 (leer `fbclid` de `respuestas` a `submissions.fbclid` para el
    `fbc`); 283 (Schedule y Atendido) tras mirar con Pauta si el pixel ya manda `Schedule`; Ley 1581 por formulario.
- **2026-10-21 (noche): Daily Tech con operaciones; 293 "Esperando corte" en main; reporte del alcance del Hub para Gerencia.**
  - **Daily Tech** (Wispr Flow, 6 pm): el CRM pasa a ser el "segundo cerebro" de Retia (pendientes del día por área);
    prioridad, que la venta vuelva a Meta (281 en main, falta la operación: seat y token por portafolio, evento de
    prueba, un Purchase real). El Hub viejo da cifras distintas a Leads y pauta A y pauta B (paid trafficker) ya lo
    ven: urge el refactor. Operaciones pide UN periodo y un botón "+" para B, C (enmienda el 251). MCP-1: desarrollo manda
    propuesta de tools por rol. Accesos de media para media A y media B, ligados al video de operaciones.
  - **Reporte del Hub para Gerencia:** `docs/reportes/hub-alcance-para-gerencia-2026-10-21.md` (sin commit) y
    publicado como página privada. Desarrollo no quiere tickets nuevos del Hub hasta que Gerencia lo apruebe.
  - **293 cerrado en main** (desarrollo aprobó D-1 a D-3): Anotar › Próxima cohorte acepta "La corte todavía no existe"
    con texto obligatorio; la bandeja vive en Programa › Ventas. Migraciones 0100 y 0101 aplicadas en producción.
    En producción Comunicarte y Tactical no tienen cohorte futura (solo C3): anotar ya no lo necesita; pasar los
    deals, sí. Lecciones: un CHECK que da NULL pasa (usar `coalesce`); el recorrido cazó un bug de `e.currentTarget`
    en un updater de `setState` que ningún test veía.
  - **Pendiente:** checkpoint verde del 293; desarrollo revisa en vivo (lista en el chat del 21-oct); 281 operación con
    Pauta; enmendar el 251 con el pedido de operaciones cuando Gerencia responda el reporte.

- **2026-10-21 (tarde): la traza de pauta quedó completa en los tres programas; 247 cerrado; reunión con Pauta.**
  Medido en producción (solo lectura): de ~varios envíos pagos de Tactical y Confianza en 14 días, solo 3 traían id
  del anuncio. Los anuncios sí lo mandaban (`url_tags` leídos por la API de Meta): las landings de Lovable lo botaban.
  El botón de postular copiaba una lista fija de cinco `utm_*` en Tactical (`deceroatactical.ttrading.co`, proyecto
  "De cero a Tactical Investor Amarilla") y en Confianza, que es un A/B (`programapowertalk.lovable.app` = "creador C
  Landing", redirige la mitad a `powertalkprograma.lovable.app` = "creador C Landing Prueba B"); la de ComunicArte
  (`programavirtual.eventoscomunicarte.com`, un iframe a `landing.html`) botaba `utm_id` y `fbclid` y rellenaba
  `direct / organic` y `ad_id=organic` a quien llegaba sin UTM (varios envíos en 14 días contados como orgánico). Desarrollo
  pegó los prompts en Lovable y publicó; la sesión verificó las cuatro páginas publicadas interceptando el clic, sin
  enviar el formulario: 15 botones pasan los 10 parámetros y sin parámetros abren el form limpio. Primeros envíos
  pagos después: TI 7 de 7 con `ad_id`, CA y Confianza con id, los tres en N3 (247 cerrado). **Reunión con operaciones y
  pauta B** (Wispr Flow "UTM Template Standardization"): plantilla única = la de Confianza (ADR 0099 enmendado: `utm_id`,
  `adset_id`/`campaign_id` opcionales, `ad_id` redundante); Sin UTM nunca es orgánico; los links orgánicos saldrán de
  un generador (pauta B trae las reglas de pauta A; operaciones y desarrollo, la propuesta, que parte de `generarLink`). Reporte para
  el equipo: doc "UTMs en Retia: diagnóstico y estándar" (claude.ai/artifact/XZYPPXCbvr92szwqUgiHgA). Otros hallazgos:
  el 8 vs 6 de agendas CRM contra Meta del semáforo fue retraso del pixel (al cierre del 20-oct, 14 y 14); los links
  de Linktree traen su propio `utm_id` no numérico (`97760_v0_...`), que el emparejador ignora como centinela; un
  `utm_source` llegó como `tiktok francsico` (link a mano). **Pendiente:** (1) Pauta migra los anuncios vivos de CA y
  TI a la plantilla (el token `retia-insights` es solo `ads_read`: no puede editarlos); (2) el generador de links;
  (3) los envíos sin UTM de TI en 14 días; (4) el 258 v2 (por campaña) ya no espera al 247; (5) el 281 sigue
  esperando la operación de los pixeles y el 282 leer `fbclid`, que ya llega a `respuestas`.

- **2026-10-21: 291 y 292 en main (ADR 0101), corregir resultado y Resultado como única puerta de la cita.** Salieron de dos casos reales: closer B marcó Show en una llamada que fue No show y no podía corregirlo (Resultado solo existía sobre `agendada` y el servidor rechazaba con 409), y customer success A quiso mover una cita de 7:30pm a 8pm del mismo día por Anotar y solo le salían horas del día siguiente. Medido por la API de Calendly: su horario de ese día era 7 a 10pm, así que la causa más probable es el **aviso mínimo** de su evento (`TOOSOON`), que la API no expone; desarrollo o customer success A lo confirman en Calendly › evento › Limits. La disponibilidad es mixta: horario, aviso mínimo, buffers y límites son por evento; los choques (otra cita de Calendly, calendario conectado) son globales. Codex implementó en dos worktrees; la sesión arregló un `!` sobre `fechaAgenda`, el motivo de re-agenda obligatorio en el diálogo de corregir, el `ticketUsd` del test y un lint, unió las ramas (un conflicto de imports) y corrió typecheck, lint y build en main. Decisiones por defecto: la hora manual la usa quien puede trabajar el deal; Anotar conserva Re-agenda sin hora solo sin cita viva; `horarioDelEvento` ignora las excepciones por fecha en v1. El primer CI cayó: la flecha E14 hacía que pegar Grain o marcar Show sobre un deal ya en Atendido intentara moverlo (`marcarComoShow` preguntaba por cualquier flecha a Atendido); se arregló en `2c2b2abe` y el CI quedó verde. **Pendiente:** (1) el recorrido de desarrollo en el CRM; (3) el show mal marcado de closer B lo corrige ella con el botón nuevo.

- **2026-10-19 (noche): 278 Programa › Integraciones construido y en producción (ADR 0095).** Decidido con desarrollo en
  `/grill-with-docs` (las 6 preguntas del ticket): tabla `integraciones` (programa, tipo `pgEnum`, `secretos` jsonb,
  `config`, `probada_en`); entran Dapta, Typeform, Calendly y **Meta por programa**; el HMAC y Form30x se quedan fuera
  como heredados; un solo molde en `lib/integraciones/` (registro `INTEGRACIONES` con `probar()`, un escritor con
  `change_log` oculto, lectores por tipo, guardián `tests/integraciones-guardian.test.ts`). La **0094** se aplicó en
  producción el 19-oct y copió en SQL 4 Calendly (token y clave de firma), 3 Typeform y 3 Meta (los programas con
  cuentas). Se retiraron el token de Typeform de las fuentes, la tarjeta Calendly de Captación, Cuentas de Meta de
  General y **Ajustes › Meta** (el paid trafficker deja de ver la conexión). Codex implementó; la sesión corrió
  typecheck, lint, build y 53 archivos de tests (todo verde; la suite completa la decide el CI, máquina sin aire).
  **Paso 2 hecho el mismo día** (desarrollo: "borremos ya"): los 10 tokens copiados respondieron 200; se aplicó la 0095 del
  280 (con ok de desarrollo) y, tras desplegar `66b1a1e`, la **0096** borró `meta_conexiones`, `programs.calendly_token`,
  `programs.calendly_signing_key` y `sources.typeform_token`. **Pendiente:** (1) recorrido visual de la pestaña (no
  se hizo: 11 GB de swap); (2) checkpoint verde; (3) el 281 agrega `meta_capi` al enum (su enmienda del
  278, fase A); (4) el 280 tenía sin commitear una lectura de `programs.calendlyToken` en `usuarios.ts`: se le avisó
  que use `tokenCalendly` y que su siguiente migración es la 0097.
- **2026-10-16 (tarde): export CSV de Grain (275) y salud de las cuentas de Meta (276).** El **275** (botón
  "Descargar Grain (CSV)" en Calls: las llamadas con Grain que muestra la lista con los filtros de la URL, sin paginar)
  lo implementó Codex en la rama `t275` (worktree `.claude/worktrees/t275`): la lectura de filtros de Calls pasó a
  `filtroDeLlamadasDesdeUrl` (`lib/queries/llamadas.ts`), `tieneGrain` vive en `lib/queries/sin-grain.ts` y el CSV
  en `lib/llamadas/csv-grain.ts` (BOM, CRLF, inyección de fórmulas neutralizada). Typecheck y lint limpios; Codex pasó
  17 tests; la sesión no corrió tests ni build (11 GB de swap). **Sin commit, sin merge**: falta el ok de desarrollo y el
  CI. El **276** queda anotado, sin construir: la API de Meta da `account_status` (3 = pago sin liquidar, 2 =
  deshabilitada, 9 = gracia), tope y saldo con `ads_read`; el destino (Juanito o Hub) está por decidir, y
  `/me/adaccounts` lista 4 cuentas, no las 7 que dice AGENTS.md.
- **2026-10-16 (mañana): estado de SBJ revisado contra la base; docs al día.** El cron de Form30x ya es confiable:
  pg_cron (`leer-form30x`) salió bien a las 14:13 y 14:43 UTC y `form30x_leido_en` se actualiza. El programa está
  activo, con token de Calendly y la fuente Form30x activa y principal. Falta lo único que bloquea avisar en "Core
  Estado X": **dar de alta a los closers con membresía en SBJ (hoy 0) y vincular su cuenta de Calendly** (pasos 10 y
  11 de `operations.md` §2.2); hasta entonces una cita que entre queda suelta en el Inbox.
- **2026-10-16 (05:30 UTC): paso 13 de SBJ cerrado; el cron de Form30x no se da por confiable.** El `*/30` no
  disparó: el YAML fue inválido hasta las 03:31 UTC y después GitHub no lo programó en los turnos de 04:00 a 05:00
  (ni el `13,43` nuevo a las 05:13); repo público, no fork, Actions habilitado, workflow `active`, las manuales salen
  bien. El schedule de GitHub es "best effort" y lo peor está en `:00`. Se movió a `13,43 * * * *` (`b5dd577`) y,
  para no confiar en ningún runner, **Webhook Health marca una fuente Form30x sin lectura exitosa en 2 h o nunca
  leída** (`27c326b`, Codex por una sesión aparte): `leerForm30x` escribe `sources.form30x_leido_en` al terminar
  cada fuente sin error, aunque lea 0. Migración 0091 aplicada en producción antes de empujar; tests contra la base
  pendientes del CI (la Mac tenía 11 GB de swap). Si GitHub sigue sin disparar, la alternativa es `pg_cron` +
  `pg_net` en Supabase (ADR 0093, punto 3). Paso 13 con una lectura manual (`gh workflow run form30x.yml`): ✅
  descalificado con correo real → Registrado, `Low`, sin llamada; ✅ sin agenda en incógnito → Potencial, `High`,
  en Inbox › "No agendaron". Los dos deals anulados con `anularDeal` (actor del script). **Lo próximo: mirar que
  aparezca alguna corrida con `event: schedule`** (`gh run list --workflow form30x.yml --event schedule`). Los 3
  sobres de prueba (`example.com`) de SBJ se reprocesaron para descartarlos: el adaptador los volvió a rechazar y
  salieron del conteo de "sin procesar".

- **2026-10-16: un parcial nace en Potencial venga con la calidad que venga (enmienda del ADR 0069, desarrollo).** Antes un
  parcial High nacía en Calificado, que le dice al closer que el lead está listo; se destapó con Form30x, donde casi
  todo llega High. `etapaDeEntrada` queda agendó → parcial → completo High → Registrado (`50fc5b3`). Efecto que no
  estaba en el brief: la pestaña "No agendaron" del Inbox (`perdidosEnCalendly`, 118) buscaba Calificado + parcial y
  habría quedado vacía; ahora busca Potencial + parcial High (decisión de desarrollo). Migración en producción: varios deals de
  Confianza estaban en Calificado sin trabajar, todos nacidos en Potencial y subidos por S2 con un parcial High
  posterior (los "25" medidos antes eran todos los parciales High; el resto ya avanzó o está anulado). El motor no
  tiene flecha Calificado → Potencial y desarrollo no quiere que un closer pueda tomarla: se agregó una flecha solo del
  sistema SIN commitear, el script desechable movió los 7 con `moverEtapa` (actor sistema por el usuario del script)
  y nota del sistema, y la flecha se quitó. 🩸 El CI destapó un bug que la regla vieja escondía: un parcial viejo que
  llega tarde no escribe envío, y la regla corría igual con hechos inventados (completo sin calidad) y subía el deal
  de Potencial a Registrado; ahora, sin envío del lote, la regla no decide (`lib/ingesta/ingerir.ts`). El
  form de SBJ también se corrigió por la API con el ok de desarrollo: "Menos de [monto]" descalifica (−100) y cualquier
  descalificante va a la pantalla de gracias sin Calendly, como en los demás programas (antes solo inversión).
  `simulate` de 324 combinaciones, 0 descuadres; detalle y cómo revertir en `operations.md` §2.2. El paso 13 (un envío
  real por camino): ✅ con agenda y UTM (Agendado, High, llamada, seis UTM; deal anulado). 🟡 descalificado: el form
  dio `Low` sin Calendly, pero con correo `example.com` el CRM lo descartó; repetir con correo real. 🔴 sin agenda: no
  existe en Form30x (probable: mismo navegador, el form retomó la respuesta); repetir en incógnito. 🔴 **El
  `schedule` de `.github/workflows/form30x.yml` nunca corrió** (solo corridas manuales a las 03:32, 03:35 y 04:52
  UTC): sin él los parciales no entran solos. Es lo primero de la próxima sesión.

- **2026-10-16 (madrugada): 271 fase B y 272 hechos; SBJ recibe completos por webhook y parciales por la API.**
  Codex implementó, la sesión revisó. 271 B (`96ebaa2`): firma solo hex, `lib/ingesta/adaptador-form30x.ts`, y
  `uuidInvitadoDelLink` acepta `api.calendly.com` (Form30x manda la URI de la API). 272 (`2fa57bf`, `70dc3a9`):
  `lib/form30x/api.ts` (único lector de la key, solo GET), `lib/ingesta/leer-form30x.ts` (ventana 48 h, salta lo ya
  ingerido, los parciales sin correo y lo que ya dejó sobre), `POST /api/cron/form30x` y
  `.github/workflows/form30x.yml`. Migraciones 0089 (`sources.form30x_form_id`) y 0090 (`sobres_crudos.origen`
  admite `form30x_api`, decisión de desarrollo por el ADR) aplicadas. Key en Vercel (producción), `CRON_SECRET` y `CRM_URL`
  en GitHub. Pruebas en producción: `ManuelTEST` → Agendado, High, MUY ALTO VALOR, cita adoptada; `ManuelTEST2` entró
  por la API; los dos deals anulados; segunda corrida sin escrituras. Tres tropiezos que el CI o la corrida real
  cazaron: el guardián de UTM detallados necesita al adaptador como excepción nombrada; el `run:` del workflow con
  `Authorization: Bearer` sin bloque es YAML inválido (GitHub lo lista por ruta y rechaza el dispatch); y una
  respuesta que falla escribía un sobre por corrida. Tests locales no corridos (swap de 11 GB): los validó el CI.
  🔴 **Abierto, de desarrollo:** Form30x etiqueta `High` casi todo (score 0 incluido), así que un parcial nace en
  Calificado y SBJ no tendría Potencial; revisar las `scoreTagRules` antes del paso 13 de `operations.md` §2.2.

- **2026-10-15 (noche): paso 3 de SBJ hecho, el 271 fase A está en `main` y la 0088 en producción.** Codex escribió
  `PROVEEDORES.form30x` (header `x-form30x-signature`, `sha256=`, HMAC en hex o base64 con `timingSafeEqual`) y un
  método opcional `notaDeFirma` que la ruta antepone al error del sobre (`firma form30x: hex|base64 · …`); se quita en
  la fase B. El adaptador lanza "pendiente (fase B)" a propósito: el sobre queda guardado con error y pendiente de
  reproceso, la respuesta es 200. 25/25 en `tests/contrato-proveedores.test.ts`. **Pendiente, de desarrollo:** pasos 4 a 6
  de `operations.md` §2.2: crear el programa SBJ y su fuente con proveedor **Form30x** (secreto a mano), pegar URL y
  secreto en *Connect*, y mandar un envío **parcial** y uno **completo** con datos falsos. Luego la sesión lee
  `sobres_crudos`: qué codificación cuadró y si el parcial llegó. Con eso, fase B (paso 7).

- **2026-10-15 (noche, sesión de setup; sin código): AI Second Brain Jurídico (EstadoX) entra al CRM por Form30x.**
  HubSpot Support y el assigner de 30X no responden, así que la operación de SBJ corre en el CRM. Medido: la base pesa
  42 MB de 500 (Supabase free) y Vercel es Hobby con volumen mínimo; un programa más cabe. Form30x leído por su doc y
  por la API (solo GET, solo el form de SBJ): webhook firmado, payload con `tags`/`score`/`hidden`, y la respuesta de
  Calendly trae el uuid del invitado. Decidido: Form30x es el tercer proveedor (ADR 0092, ticket 271) y la key
  `FORM_30X_API_KEY` se usa con un solo form (regla en `AGENTS.md`). El form ya empuja a HubSpot (`salesFlow`) y no se
  toca. S2 y S3 cerradas el mismo día (`AI Second Brain Jurídico`, `second-brain-juridico`; puntaje en §2.2, con el
  form de AI Second Brain de 30X leído una vez como contraste). Pendiente: pagar
  Calendly, round robin y closers; el 271; la firma (hex o base64) y si hay webhook de parciales, las dos con
  envíos reales. Todo en `operations.md` §2.2.
  **Para retomar el setup en otra sesión, pegar:**
  ```
  Seguimos con el setup de AI Second Brain Jurídico (EstadoX) en el CRM de Retia. Lee AGENTS.md (la regla de
  FORM_30X_API_KEY: un solo form, por id, escribir pide mi ok), el ADR 0092, docs/operations.md §2.2 (estado y
  checklist de 14 pasos) y el ticket 271 (dos fases). Arranca por el primer paso sin ✅ del checklist.
  ```
  **Para la sesión que delega la fase A del 271 (paso 3 del checklist), pegar:**
  ```
  /delegate el ticket 271 fase A (docs/tasks/271-el-adaptador-de-form30x.md, puntos 1 y 2; ADR 0092): Codex escribe
  PROVEEDORES.form30x en lib/ingesta/proveedores.ts (header x-form30x-signature, prefijo sha256=, HMAC-SHA256 en
  tiempo constante que acepta hex o base64 y anota en el sobre cuál cuadró) y su caso en
  tests/contrato-proveedores.test.ts. Codex NO genera ni aplica la migración (ALTER TYPE proveedor_formulario ADD
  VALUE 'form30x'): la sesión la genera, la lee, le pone lock_timeout y la aplica con mi ok. Verificación: typecheck,
  lint y los tests del cambio; build si toca un componente cliente. No tocar Form30x ni la base de producción salvo
  la migración.
  ```
- **2026-10-15 (noche): Potencial en SBJ por la API (ADR 0093, ticket 272).** Desarrollo decidió leer los parciales con la key
  actual (no hay keys de solo lectura; asume el riesgo), cada 30 min por GitHub Actions (Hobby solo da crons diarios), y
  pedirle a 30X que el webhook los mande. Orden: 271 fase B y después 272. El 272 lleva migración
  (`sources.form30x_form_id`) y configuración en Vercel y GitHub con el ok de desarrollo.
- **2026-10-15 (noche): la prueba de SBJ con Form30x está hecha; la fase B del 271 queda lista para delegar.** Pasos 4, 5,
  6 y 9 del checklist ✅. La firma es hex y el completo llegó con `tags` bien. **El parcial no llega por webhook**
  (Form30x solo manda `response.completed`), así que Potencial en SBJ es una decisión abierta de desarrollo. Detalle en
  `operations.md` §2.2 y en el ticket 271. Falta: dar de alta a los closers en el CRM y en Calendly (pasos 10 y 11).
- **2026-10-15 (noche): una fuente webhook acepta el secreto que genera el proveedor.** Form30x genera su secreto y no
  deja pegar uno propio, así que el paso 5 estaba bloqueado. Nuevo `guardarSecretoDeFuente` + botón "Pegar secreto del
  proveedor" en la fuente (cualquier proveedor). Un solo escritor de la columna, `escribirSecreto`, con guardián en
  `tests/fuentes-webhook.test.ts`. Codex implementó; typecheck, lint y build limpios; los tests los corre el CI (había
  10 GB de swap). Mapeo de SBJ decidido: plantilla igual a los otros programas y en la fuente solo `agenda`.
- **2026-10-15 (noche): paso 8 de SBJ hecho, el form de Form30x ya da calidad y valor.** PATCH con `If-Match` sobre
  `cmulcaari04c001s6m0x1ats6` (solo `score` de ingreso, situación e inversión, 12 reglas de `lead_value`, `adset_id` y
  `tf_6` situación → IA). Releído igual a lo esperado. `simulate` no acepta borradores: línea base antes (108) y 324
  combinaciones después, 0 descuadres. `tags` trae calidad y valor como dos elementos (no compuestos): así los lee el
  adaptador del 271. Para revertir: los valores de antes están en la tabla "Hoy" de `operations.md` §2.2. Siguiente: paso 3.
- **2026-10-15 (noche, misma sesión): el arreglo del puntaje de SBJ no rompe el form, medido.** En SBJ el score no
  decide quién agenda (solo inversión "no cuento" esconde el Calendly) ni va a HubSpot (el `salesFlow` manda las
  respuestas, no `score`/`tags`); solo produce `tags`, que leerá el CRM. Regla del paso 8: tocar solo `score` de
  opciones y `scoreTagRules` (+ `adset_id` en `hiddenFields`), nunca `logic`, `fields`, `salesFlow` ni Calendly, con
  diff antes/después. 🔴 La pregunta de IA no se mostraba en SBJ: desarrollo da el permiso de corregirlo (la regla situación → inversión pasa a situación → IA, en el paso 8). El "<[n]" era lógica
  propia del form de 30X, no de Form30x; no se copia. Detalle en `operations.md` §2.2.
  **Enmienda de desarrollo, misma noche: modificar el form lo mínimo.** El ingreso NO descalifica (se olvida el <[n]); solo
  se le dan puntos a ingreso y situación para que exista el valor, inversión pasa de −129 a −100 (si no, las franjas
  del valor se pisan) y se agregan las reglas de valor y `adset_id`. La calidad queda igual que hoy, salvo quien diga
  "No lo tengo permitido" en IA, que ahora se le pregunta. Tabla en §2.2.
  **Para la sesión que edita el form (paso 8, ya con el ok de desarrollo), pegar:**
  ```
  Paso 8 del checklist de AI Second Brain Jurídico (docs/operations.md §2.2), con mi ok para escribir en el form
  cmulcaari04c001s6m0x1ats6 por la API de Form30x (regla de FORM_30X_API_KEY en AGENTS.md: solo ese id). Cambia
  SOLO: los score de ingreso (0/10/20/30, sin −100) y situación (20/10/0), inversión "No cuento" de −129 a −100,
  las 12 reglas de lead_value en scoreTagRules (las dos de calidad se quedan), adset_id en hiddenFields y la regla
  de logic situación → inversión para que vaya a la pregunta de IA (ref 7twn2s7h). Antes: GET con ETag, guarda el
  JSON, validate y simulate (calidad y valor por combinación; que se vea la de IA; que el Calendly lo esconda solo
  inversión "No cuento"). Muéstrame el diff del JSON antes de escribir; escribe con If-Match; vuelve a leer y
  compara. Nada de salesFlow, textos, orden ni Calendly. Al final marca el paso 8 en §2.2 y anota en el handoff.
  ```
- **2026-10-15 (tarde, sesión de consulta; sin código): las hojas se corrieron por tercera vez, y el MCP queda anotado.**
  - **Hojas:** los campos ocultos del 14-oct (`ad_id`, `adset_id`, `campaign_id`) metieron 3 columnas después de
    `utm_id` en las dos hojas: Submitted = T, Token = U, Estado = V. Typeform **sigue escribiendo** en el intake
    (medido: 69/69 envíos de CA y 44/44 de TI desde el corte están en la hoja y en el CRM). Lo roto es el Apps
    Script: en CA ninguna fila desde el 14-oct 01:45 tiene Estado y Descartados no recibe nada (varias personas sin
    agenda fuera de Setteo y Descartados); en TI clasifica, pero escribe el Estado en la S (encima de
    `campaign_id`, desde la fila 4677) y copia a Setteo y Descartados sin fecha. El CRM, sano: 0 errores en
    `sobres_crudos` en 10 días. Reporte para setter A en `.local/leads-fuera-de-las-hojas-2026-10-15.md` (fuera de
    git, tiene datos personales). **Desarrollo arregla las constantes de los Apps Script** (lista de archivos en esta
    sesión: `CA`, `URG` de los dos, `MIG`, y las columnas 19, 17 y `$Q:$Q` de `panel.gs` de TI); falta
    actualizar la copia de `work/retia/apps-script-sheets/` y su README cuando lo aplique.
  - **MCP-1 en `plan.md` §7 A:** servidor MCP para los closers. Desarrollo quiere investigar cómo se arma antes del
    `/grill-with-docs`.
  - **Visto al responder a setter A, sin decidir:** los días de la tarjeta del Kanban son **días en la etapa actual**
    (`diasDesde` en `lib/queries/kanban.ts`: desde el último movimiento a esa etapa, o desde que nació el deal),
    no recencia de llegada ni días sin actividad. Cuenta **días calendario**, y `AGENTS.md` dice "solo días
    hábiles": confirmar con desarrollo si la regla aplica a la tarjeta.
- **2026-10-15 (tarde; sesión lanzada por la orquestadora): 268 en `main` (`8e7b463`, CI verde), Juanito desplegado. 269 también en `main`. Con el ok de desarrollo: 0087 aplicada y los tres reportes encendidos.**
  - **CRM (Codex con brief, una pasada):** zod de horas 0 a 23; la pantalla elige horas con chips que se quitan y un
    select de 00:00 a 23:00 sin las ya elegidas; `semaforoDelPrograma` recibe `horas?` y la trayectoria usa las
    horas del reporte más la del cierre (sin `horas`, el Hub, toda hora del día hasta ahora; ya no 6 a 19).
    `destino` fuera de la pantalla, del catálogo, de `queTocaAhora`, del endpoint y del contrato (la lista blanca
    muerde con él). Migración **0087** (`SET lock_timeout`, quita la columna y rehace el CHECK sin ella), generada
    por la sesión y leída. Recorrido local (`dev:local` en `app268.localhost:3268`, developer): se cargan 8, 11, 14,
    17 y cierre 20; la vista previa del cierre dice 20:00; base local con `{8,11,14,17}|20`; consola limpia.
  - **Juanito (PR #34, merge `8234864`, §18.CT):** cron por defecto `0 * * * 1-5`; todo envío y el aviso de caída
    van a `RETIA_SEMAFORO_GRUPO` (`<id-del-grupo-de-whatsapp>`, "Alertas Paid Media - Retia"), el `destino` del CRM se
    ignora; sin URL, secreto o grupo se apaga. Variable en `.env.example`, compose, `.env` local y del VPS (respaldo
    `.env.bak-20261015-pre268`). Suite en Linux: 1347, 1345 verdes (los 2 rojos de la línea base). Deploy
    `alcance: todo` a las 15:50 UTC, justo después de un Push 3 y antes de los 6 de las 16:05: todos salieron a
    tiempo; WhatsApp reconectó sin QR y `[SemaforoRetia] Semáforo activo ✅ (cron "0 * * * 1-5")`.
  - **269 (`e396d8b`, CI verde):** el endpoint devuelve a lo sumo un envío por hora: `{ hora, texto, bloques }`, con
    un bloque por programa en orden de nombre (`reportesActivos` ahora ordena por `programs.nombre`).
    `armarMensajeDeLaHora` une los bloques de `armarMensaje` con `━━━━━━━━━━` y pone el aviso de Meta una sola vez.
    Juanito no cambia (manda `texto`); su log de "envío sin texto" nombra `envio.programa`, que ya no existe: solo
    afecta ese log. Recorrido: `dev:local` con dos reportes a las 14 h devolvió un envío con los dos bloques.
  - **Producción (ok de desarrollo):** 0087 aplicada (`drizzle-kit migrate`, ref verificado). Los tres programas encendidos
    por `guardarReporte` con `actorDelScript` (con `change_log`): 8, 11, 14, 17 y cierre 20. El endpoint de
    producción ya responde sin `destino` y con los tres en `configuracion`. **Por verificar:** que a las 17:00 llegue
    un solo mensaje con los tres bloques al grupo "Alertas Paid Media - Retia".
  - **Lección:** las coordenadas del navegador integrado van en el marco de la captura (800 px), no en px CSS; y
    un clic sobre el disparador de un `Select` ya abierto escoge la opción alineada con él (00:00), no es un bug.
- **2026-10-15 (tarde; cierre de la sesión orquestadora): umbrales provisionales, 269 y la lista para Pauta.**
  - **Umbrales provisionales en producción** (ok de desarrollo, por `crearObjetivo` con `actorDelScript`, con su
    `change_log`): ComunicArte C3 [n]/105.000, Comunícate con Confianza C1 [n]/125.000; Tactical ya tenía
    C3 [n]/90.000. Son para probar los mensajes: Pauta los confirma después del daily y los cambia en el CRM.
  - **Decisiones de desarrollo:** un solo grupo para todos (HQ-2; en el 268); `cuenta publicitaria restringida de creador A` no entra
    (restringida); creador C es Power Talk; solo hay 3 programas en curso; **un envío por hora con los tres
    programas** → ticket **269**, asignado a la misma sesión del 268 (toca los mismos archivos).
  - **268:** la sesión [t268-horas] llegó al límite a media tarea. Juanito ya quedó desplegado (PR #34, `8234864`, 15:50
    UTC: cron cada hora y `RETIA_SEMAFORO_GRUPO`); el lado del CRM está sin commit en `.claude/worktrees/t268` con
    la 0087 generada y **sin aplicar**. Se le mandó retomar y seguir con el 269.
  - **Preguntas abiertas a Pauta:** HQ-1, HQ-8 (plantilla de UTM), HQ-9 (presupuesto
    del día), HQ-10 (color de cada hora), HQ-11 (fines de semana; 30X sí manda), HQ-12 (correos). La lista para
    mandarles quedó en el chat del 15-oct; las preguntas, en `docs/hub.md` y `docs/plan.md`.

- **2026-10-15 (mediodía; misma sesión): respuestas de Pauta, `docs/metricas.md` y el 268 lanzado.**
  - **Operaciones respondió en Tech - Retia** (HQ-3, HQ-4, HQ-6 en `docs/hub.md`): gasto de todas las campañas; el
    mensaje debe traer el presupuesto del día; entran las cuentas de creador A, creador B, creador D y creador C. Gerencia:
    8, 11, 14, 17 y cierre 20 h. Umbrales: "lo conversamos con paid en el daily".
  - **Medido en producción:** el usuario de sistema ve 7 cuentas y todas las de Pauta están mapeadas (corregido: la de creador D es
    Tactical Assets SAS y la de creador C es la de Power Talk);
    `cuenta publicitaria restringida de creador A` (USD) no está mapeada. Tactical ya tiene objetivo de costo por agenda en C3
    ([n] / [n]) y su reporte existe apagado.
  - **`docs/metricas.md`**: el diccionario se mudó de `hub.md` §5 con el linaje de cada cifra; AGENTS.md lo nombra.
  - **268** (horas libres, cron de Juanito cada hora, un solo grupo en el `.env` de Juanito) en su propia sesión.
  - **Pendiente:** el presupuesto del día en el mensaje espera que Pauta diga de dónde sale.

- **2026-10-15 (mañana, segunda sesión; Claude orquesta): 266 y 267 done, Juanito manda el texto del CRM.**
  - **266 (`6250249`, CI verde):** rebase sobre main; recorrido como `pauta@retia.local`: ve General y Ventas, sin
    comisión, Equipo por URL cae a General, crea "Costo por agenda" (el selector solo ofrece las de pauta). Forja de
    la server action con la cabecera `Next-Action` capturada: `cupos` con área, editar la fila de costo por agenda
    a `cupos` y `conversion_agenda_venta` → "Solo quien administra cambia este objetivo.", `objetivos` y
    `change_log` quietos. Arreglo extra: "Ir a Formularios" (lleva a Captación) solo para quien configura.
  - **267 (`5c9da2d`, CI verde, vivo en producción):** Codex lo hizo con el brief (una pasada). `armarMensaje` y
    `enlaceAlHub` en `lib/reporte-whatsapp/mensaje.ts`, `vistaPreviaDelReporte` en `vista-previa.ts`,
    `horaEnBogota` en `lib/format.ts`; el contrato gana `texto` (fila de AGENTS.md actualizada). Recorrido local:
    sin reporte da el aviso; al cambiar algo, "Guarda para ver…"; guardado, muestra día y cierre con la meta.
  - **Juanito (PR #33, merge `3682a0b`, §18.CS):** manda `envio.texto`, borra `src/semaforo/mensaje.js` (queda
    huérfano en el VPS: rsync no borra fuera de `dashboard/`), un envío sin texto se salta. Suite en Linux en un
    contenedor desechable con la imagen del bot y `src`/`test` de la rama montados: solo los 2 rojos de la línea
    base (los 3 de `dashboard` necesitan montar esa carpeta: 30/30). Desplegado con `alcance: todo` a las 15:00
    UTC por decisión de desarrollo sin esperar la ventana: los pushes que vencen durante el reinicio salen al reconectar
    (el delivery corre cada minuto; solo se descarta un recordatorio previo cuya llamada ya empezó). Verificado: los 9 pushes de 15:05 a 15:15 UTC salieron
    a tiempo; WhatsApp reconectó sin QR y `[SemaforoRetia] Semáforo activo`.
  - **Lecciones:** `codex-busy.sh` dio FREE con el job corriendo (fase "verifying"); `codex-companion.mjs status`
    es la fuente de verdad. Con el swap en 12 GB los tests de base quedaron para el CI, que los pasó.

- **2026-10-15 (mañana; desarrollo + Claude, sesión central del semáforo): 259 done, 260 desplegado en Juanito, 266 implementado sin empujar, 267 escrito.**
  - **259 (`f98d2b7`, CI verde):** `POST /api/semaforo/envios` en producción (`https://retia-metrics-seven.vercel.app`),
    probado: 401 sin secreto o con uno malo, 200 con el bueno (`envios: []` mientras nada esté encendido).
    `SEMAFORO_SECRETO` en Vercel (producción) y el mismo valor en el `.env` de Juanito, local y VPS (generado, nunca
    mostrado). `isoEnBogota` nuevo en `lib/format.ts`. AGENTS.md nombra la segunda excepción a "nada es público" y
    la fila del contrato. El Hub sincroniza de fondo con `after()` si la última corrida tiene más de 1 hora.
  - **260 (repo de Juanito, §18.CR de su handoff):** PR #31 + #32, desplegado `86b4b5d` con `alcance: todo` después
    de esperar a que salieran los pushes de closers; WhatsApp reconectó sin QR y `[SemaforoRetia] Semáforo activo`.
    Suite en Linux: 1349, 1347 verdes (los 2 rojos de la línea base). 🩸 El primer deploy arrancó el job desactivado:
    las variables estaban en el `.env` del VPS pero no en `environment:` del `docker-compose.yml` (gotcha §12 de
    Juanito). El `.env` local de Juanito quedó sincronizado con el del VPS (31 llaves que faltaban; `ADMIN_LID` y
    `CALENDLY_PUSH4_CLOSERS` difieren y se dejaron como estaban en local: desarrollo decide cuál vale). En una salida de
    esta sesión se imprimieron 14 caracteres del secreto: rotarlo si se quiere (Vercel + `.env` de Juanito).
  - **266 (ADR 0082 enmendado):** desarrollo decidió que el paid trafficker ve Programa (General y Ventas en solo
    lectura, sin comisión, Equipo ni Captación) **y edita** la meta y el aceptable de las métricas de pauta
    (`dePauta`: costo por agenda, por lead, por venta, ROAS); los cupos siguen siendo de Gerencia. Codex lo hizo en
    `t266`; la sesión revisó y corrió typecheck, lint y build. Commit local `ca5cdf0`, **sin empujar**.
  - **267 (nuevo):** vista previa del mensaje en Programa › General; el texto lo arma el CRM (`armarMensaje`,
    portado de Juanito) y viaja como `texto` en el contrato, así la pantalla y el WhatsApp salen de la misma función.
  - **Cómo desarrollo enciende la primera prueba:** (1) Programa › Ventas › Objetivos de la cohorte, en la cohorte activa:
    "Costo por agenda" con meta y aceptable en COP (referencia del 9 al 13-oct, gasto ÷ agendas según Meta: Tactical
    ~[n], ComunicArte ~[n], Comunícate con Confianza ~[n]). (2) Programa › General › Reporte por WhatsApp:
    encender, grupo `<id-del-grupo-de-whatsapp>` ("Alertas Paid Media - Retia"), las horas, el resumen de cierre y la
    métrica "Costo por agenda"; guardar. (3) A la siguiente hora en punto de un día hábil llega al grupo.
  - **Preguntas abiertas para Pauta (HQ-1, HQ-3, HQ-4, HQ-6) y Gerencia (HQ-2):** metas por programa, qué gasto
    cuenta (todas las campañas o solo las de agendas), qué cuentas entran, horarios, quién está en el grupo y a quién
    escala un rojo de 48 h.
  - **Lecciones:** Codex paró dos veces con razón (faltaba un helper; un componente sin modo de solo lectura): la
    sesión decidió, lo agregó al brief y relanzó como tarea nueva. Antes de un deploy de Juanito, comparar el `src`
    del VPS contra la rama (`rsync -rcn`) y la imagen contra el disco: así se supo que solo cambiaban los tres
    archivos del 260 (el §18.CQ ya estaba desplegado aunque su título dijera lo contrario).

- **2026-10-15 (noche; desarrollo + Claude, sesión del semáforo por WhatsApp): 258 v1 y 264 done (CI verde `93f6966`); 265 en `main` con la 0085 aplicada en producción.**
  - **Decisión de desarrollo:** las horas del reporte viven en el CRM (265), no en el reloj de Juanito. La conexión es de
    Juanito hacia el CRM (POST con secreto); el contrato quedó fijado en el 259 (`6007587`).
  - **265:** tabla `reportes_whatsapp` (migración 0085, **no aplicada en producción**), sección en Programa › General
    solo para quien administra (se revirtió que Codex abriera la ficha al paid trafficker: contradecía el ADR 0082).
    Recorrido local ok: guarda, deja 6 filas en `change_log`. **0085 aplicada en producción** con el ok de desarrollo (cero transacciones
    largas antes; 87 migraciones). El CI la cazó sin RLS (`tests/rls-en-todas-las-tablas.test.ts`, ADR 0047):
    **0086** lo enciende, aplicada en producción y verificada (`relrowsecurity = true`). Lección: una tabla nueva
    lleva `ENABLE ROW LEVEL SECURITY` en su misma migración (`drizzle-kit generate` no lo escribe). Falta cargar en producción el umbral (HQ-1) y la sección con el grupo de abajo.
  - **Grupo de prueba:** "Alertas Paid Media - Retia" = `<id-del-grupo-de-whatsapp>` (Juanito ya está y autorizado).
  - **Decisión pendiente (desarrollo, al cierre):** *"siento que Paid Trafficker debería poder ver Programa"*. Enmienda el
    ADR 0082 (la ficha es solo de quien administra). Codex ya lo había hecho en la rama t265 (guarda `manejaPauta`,
    pestaña General en solo lectura, `lib/nav.ts` y los tests de roles y páginas) y se revirtió por el ADR: retomarlo
    como enmienda del ADR 0082 y ticket nuevo, decidiendo qué ve (¿solo General? ¿también Ventas para los umbrales?).
  - **Recorrido de desarrollo en Programa › Ventas (cierre):** A-151 a A-154 en `docs/anotaciones.md` (cupos sin asignar
    ilegible, la plantilla de colores no le sirve a Cupos, Alertas por persistencia no se entienden) y una regla nueva
    en `docs/structure.md` §9 paso 7: **crear es un botón que abre un diálogo**. Sin ticket todavía.
  - **Siguiente:** brief del 259 listo (al final del ticket 259, listo para despachar: ruta
    `/api/semaforo/envios`, `SEMAFORO_SECRETO`, `sincronizacion` puede ser null, `error` por envío); luego 260 en Juanito.

- **2026-10-15 (desarrollo + Claude): el reporte de WhatsApp se configura en el CRM.** Usando la pantalla del 122, desarrollo vio
  que "Meta" y "Aceptable" no se entienden, que la moneda no debería elegirse y que aparecen métricas sin uso → **264**
  (plantilla curada por métrica, en colores, con el valor de hoy). Y pidió elegir qué métricas lleva el WhatsApp de
  cada programa → **ADR 0089 enmendado** y **265**: encendido, grupo, horarios y métricas por programa en el CRM;
  Juanito solo pregunta "¿qué mando ahora?" y guarda la última configuración buena por si el CRM no responde. 259 y
  260 enmendados en ese sentido.

- **2026-10-14 (noche, 2ª sesión; desarrollo + Claude): el semáforo de pauta por WhatsApp arranca. 122 y 245 done.**
  - **Decisión de desarrollo:** el semáforo llega por WhatsApp con **Juanito**, siguiendo el ADR 0089 tal cual: el CRM
    calcula, Juanito es reloj y mensajero, y **Juanito no lee el Graph API** (dos definiciones del costo y una segunda
    copia del token).
  - **258 enmendado:** v1 **por programa** (depende de 122, 245 y 262; ya no del 123) y v2 por campaña (además 247).
    El costo por agenda vive en un módulo propio que el 123 importará después. HQ-4 abierto: hasta que Pauta decida,
    la v1 usa el gasto de todas las campañas y la nota de calidad lo dice.
  - **122:** tabla `objetivos` (0083) por el molde, semáforo puro (`lib/objetivos/`), reparto de cupos validado en
    la misma transacción con candado sobre la cohorte, pantalla en Programa › Ventas. **El recorrido con clic encontró
    seis defectos que ningún test veía** (aceptable vacío guardado como 0, "Desactivar" que dejaba un callejón sin
    salida contra el índice único, selects mostrando el UUID, la cohorte anterior que podía ser la futura...); los
    arregló Codex en `ddb1676`. Forjada la server action desde un closer: rechaza y la base no se mueve.
  - **245:** tabla `fotos_pauta` (0084) y dos orígenes nuevos de corrida (`endpoint`, `hub`).
    `sincronizarDiaEnCurso` lee solo hoy, el árbol solo si tiene más de 24 h, no le pega a Meta si la última foto
    tiene menos de 20 min y borra fotos de más de 30 días; `gastoAEstaHora` da la foto más cercana sin pasarse. El
    cron conserva su firma (`sincronizarPauta` envuelve a `sincronizarPautaEnVentana`).
  - **0083 y 0084 aplicadas en producción** con el ok de desarrollo (cero transacciones largas antes). CI verde `ebf5072`.
  - **Pendiente de desarrollo (HQ-1):** cargar en Programa › Ventas la meta y el aceptable de `costo_por_agenda` de cada
    cohorte activa; sin eso el semáforo dirá "sin umbral". **HQ-2 y HQ-3:** quién recibe y los horarios. Crear el
    grupo de WhatsApp y meter a Juanito (`/grupos` por DM da el id del grupo).
  - **Lecciones:** el esquema y la migración los escribe la sesión antes de despachar, y Codex trabaja encima (nunca
    toca `schema.ts`); dos tickets con migración van en ramas apiladas (t245 salió de t122) para que la cola no
    choque. `next build` en un worktree: cambiar el enlace de `node_modules` por la copia APFS.

- **2026-10-14 (noche; desarrollo + Claude, sesión principal de la O10): 244 y 247 integrados.** Codex implementó los dos
  en paralelo (`.claude/worktrees/t244` y `t247`); la sesión decidió el diseño en el brief, revisó e integró.
  - **244:** `lib/trm/`, una fila por publicación de datos.gov.co (el viernes cubre el fin de semana); el relleno es
    la primera corrida del cron de pauta. **0082 aplicada en producción** con el ok de desarrollo. Falta cuadrar 3 fechas
    contra la TRM publicada cuando corra el cron.
  - **247:** los cuatro ids de Meta se resuelven por el árbol y un id del árbol hace Paid (también en SQL, para los
    hechos). Medido: CA tiene varios envíos en N3 y 111 `utm_id` de campaña, todos en el árbol; TI aún sin `ad_id`.
    Los links orgánicos mandan `ad_id=organic`: centinela, ya no avisa anuncio desconocido.
  - **CI:** rojo una vez (`tests/ficha-deal-lectura.test.ts` no esperaba el campo `idsMeta`); arreglado en `96a4612`.
  - **Primera corrida del cron con la TRM (desarrollo lo lanzó a mano):** la TRM quedó (5 publicaciones, 8 a 15-oct, sin
    huecos; el relleno empieza en el primer gasto, 8-oct). La **pauta falló**: cuenta publicitaria de creador B (varios anuncios con
    creativos pesados) rechaza varios anuncios por página. Arreglo en `a44c55d`: una página que Meta rechaza por pesada
    se vuelve a pedir con la mitad de filas (mínimo 5). Resincronizado: ok, 446 filas, 6 cuentas, **2 min 18 s**
    (la función tiene 300 s: si sigue creciendo, partir la corrida por cuenta).
  - **263 (nuevo, integrado `85c5213`):** la sincronización de pauta pide el creativo solo de anuncios nuevos o
    cambiados (`updated_time`, lotes de 50 por `filtering`; `ids` está deprecado en v26) y corre las cuentas en
    paralelo. Corrida real desde la app: ok en 12,1 s (antes 2 min 18 s), 446 filas. **Done.**
  - **244 cerrado el hueco:** un gasto cargado tarde baja el relleno de la TRM hasta su fecha (`8758b2a`).
  - **247:** Tactical no trae `ad_id` porque su landing no se lo pasa al Typeform (llega la llave en NULL en 22 de 22
    envíos); CA sí. Es configuración de la landing, no código.
  - **Abierto (244, ya resuelto):** si se carga un gasto anterior a la primera TRM guardada, ese día queda sin tasa (el relleno
    solo mira 7 días atrás una vez la tabla tiene filas). Cambio chico en `leerTrm`, sin decidir.
  - **Lecciones:** un `Monitor` en este equipo corre en zsh (sin `declare -A` ni separación de palabras): escribirlo
    con `bash -c`. El hook de la bóveda bloquea un `cd` al checkout principal desde un worktree: integrar con
    `git -C <principal>`.

- **2026-10-14 (tarde; desarrollo + Claude, sesión principal de la O10): 120 y 262 cerrados, CI verde en `803e6fc`.**
  - **120:** Codex implementó; Kiro hizo el arreglo (corrida cortada que bloqueaba para siempre, gasto corregido a
    cero, monto como texto) porque Codex se quedó sin cuota a media mañana. Migración 0081 aplicada con el ok de
    desarrollo. Desarrollo conectó el token en Ajustes › Meta y vinculó las cuentas; la primera corrida (107 s, 435 filas)
    cuadra con el audit: agendas 9-13 oct iguales en los tres programas, gasto a menos de [%]. Bug de producción:
    Meta rechaza varios anuncios por página con el creativo anidado; quedó en 100.
  - **262:** capa de hechos en `lib/queries/hechos/`; 82,8 ms a 10x. Decisiones en la nota de cierre del ticket.
  - **CI:** se puso rojo dos veces por cosas que el nivel 1 del ticket no mira (un comentario con nombre de programa,
    `tests/paginas.test.ts` sin el mock de la página nueva), y una corrida se cortó por los 480 s. Otra sesión partió
    `npm test` en 3 shards y dio una PGlite por archivo (`1b19ab3` a `cc549b2`).
  - **Abierto para desarrollo:** sincronizar al abrir el Hub (opción A, con `after()` y modo liviano) como enmienda del 259.
    Los dos crons de Vercel (comprobantes 9:00 UTC, pauta 11:00 UTC) no se chocan.

- **2026-10-14 (desarrollo + Claude, sesión principal de la O10, carril B y la línea 246 del A): 246, 119 y 255 cerrados.**
  Codex implementó los tres en worktrees dentro del repo; la sesión revisó, integró y miró el CI.
  - **246 (`5882457`):** el área y el canal salen de `resolverCanal` sin catálogo; "sin clasificar" desaparece;
    `/ajustes/canales` queda con una nota hasta que la retire el 248. Medido en producción (solo lectura): los 627
    envíos completos de 14 días que el catálogo clasificaba conservan su área; 8 que eran "sin clasificar" pasan a
    Orgánico (`instagram francisco` y un `prueba / test`, que Hub › Origen debería marcar).
  - **119 (`4d33d1b`, `e020948`; migración 0080 aplicada en producción con el ok de desarrollo):** **un solo token** (desarrollo: el
    portafolio de Retia es socio de los de los clientes; verificado, ve las 7 cuentas), en `meta_conexiones` con un
    índice que admite una sola activa; las cuentas se mapean a cada programa **solo por quien administra**, en la ficha
    del programa; el trafficker conecta el token en Ajustes › Meta y ahí ve el mapeo sin editar (decisión de desarrollo).
    Meta caído no rompe la ficha. Recorrido local con el token real cargado por script, nunca tecleado.
  - **255 (ADR 0091):** desarrollo descartó visx y pidió entre Recharts y ECharts la de más capacidades y flexibilidad:
    **ECharts**, siempre por una pieza propia (envoltorio sobre `echarts/core`, no `echarts-for-react`). El 256 quedó
    enmendado. Rama del prototipo borrada (`f28ba57`).
  - **CI:** una corrida salió roja por un comentario de `schema.ts` que nombraba un programa (guardián del ADR 0012);
    arreglado en `64c24a7`. Verde en `e020948` con todo integrado. Sin tag de checkpoint formal.
  - **Lecciones de delegar:** el sandbox de Codex no tiene red (no instala paquetes: los instala la sesión) y no
    puede escribir en `.git` de un worktree (deja los cambios sin commit: el commit lo hace la sesión).
    `--resume` toma el trabajo más reciente de cualquier carpeta, no el del ticket: relanzar como tarea nueva.
  - **Sigue:** carril B → 120 (con su migración de turno) y luego 244 y 245; carril A (desarrollo B va en 252) → 262,
    que ya no espera a nadie. El 251 es el que quita A y B de la interfaz.

- **2026-10-14 (desarrollo + Claude): audit del Hub de métricas, plan y tickets.** Solo docs y una configuración (Typeform).
  Fuentes revisadas: los cinco reportes diarios de septiembre, el handoff de Meta del 13-oct, las notas de desarrollo
  (ROAS, CPI, CAC, semáforo), el código del dashboard, producción, la API de Meta y la de Typeform (solo lecturas).
  - **Medido:** el gasto en la base es 0; una conexión de Meta ve 7 cuentas (CA tiene 4 que importan, 2 en USD); el id
    del anuncio no llegaba (TI y CA usan la plantilla vieja con `ad_id`, que el Typeform botaba; el `utm_id` de CA es
    el de una campaña); 22 de los 26 canales son combinaciones de orgánico; del 9 al 13-oct, agendas Meta contra CRM:
    TI 47/46, CA 51/35 (preliminar).
  - **Decidido (desarrollo):** ADR 0086 a 0090 (Hub, regla del área y árbol de Meta, agendas del CRM y TRM del día, el CRM
    calcula el semáforo y Juanito lo manda, acciones en el CRM). A12 y QM-8 cerradas. Contratos C-1 (nada escrito para
    el estado de hoy) y C-2 (métricas como consultas reutilizables, builders tipados) en `AGENTS.md`. Sin plantilla de
    UTM por programa.
  - **Hecho:** `docs/hub.md` (plan y diccionario de métricas), tickets 244 a 262, enmiendas a 119, 120 y 122 a 125, 067
    y 090 reemplazados. Campos ocultos `ad_id`, `adset_id` y `campaign_id` en los tres Typeform (con respaldo; se
    revirtió un minuto porque correría las columnas de las hojas, y se reaplicó cuando desarrollo dijo que las hojas ya no se
    usan: incidente en `operations.md`). `META_SYSTEM_TOKEN` en el `.env.local` del equipo (solo `ads_read`).
  - **Reparto:** ola O10 en `plan-reparto.md` §4, dos carriles (A y B) que no son de nadie: cada quien toma el ticket
    listo que quiera y, si alguien no puede trabajar, el otro sigue su carril. Cola de migraciones 119 → 120 → 244 → 122 → 245 →
    257 → 261.
  - **Pendiente:** HQ-1 a HQ-8 (`plan.md` §7 E; los urgentes: umbrales del costo por agenda y quién recibe el
    semáforo); verificar el primer envío real de TI y CA con `ad_id`.

- **2026-10-13 (desarrollo + Claude): audit del 235, comprobante como archivo.** Solo docs, sin código. El 235 absorbe
  el 035 y trae los dos análisis que este pedía. Medido en producción (lectura): varios abonos, 0 con comprobante, base
  39 MB, Storage vacío. Supuesto ~200 a 300 comprobantes/mes: comprimidos en el navegador ~0,9 GB/año (cabe en el
  gratis ~1 año), sin comprimir ~11 GB/año (llena el gratis en un mes). Hallazgos que deciden la forma: la subida va
  directo navegador→Storage con URL firmada (Vercel corta en 4,5 MB) y **los respaldos de Supabase no incluyen los
  archivos**. Diseño propuesto en el ticket (tabla `archivos` + FK en el dueño, `lib/archivos/` con adaptadores,
  `tieneComprobante` como única respuesta). Pendiente: decisiones C-1 a C-6 de desarrollo (en el ticket y en `plan.md` §7);
  al cerrarlas, ADR 0085 y se delega a Codex.
  - **Mismo día, más tarde:** desarrollo aceptó C-1 a C-5 → **ADR 0085**. Se partió en 238 (almacén + la única migración)
    → 239 y 241 en paralelo → 240. Abierto: la estructura del respaldo en Drive (propuesta en el 241: programa /
    cohorte / `fecha lead monto (id).ext`, espejo derivado) y si Retia tiene unidad compartida, porque una cuenta de
    servicio no tiene cuota en Mi unidad. Tarea en Notion creada.
  - **Cierre del día:** el respaldo va en una unidad compartida NUEVA "Comprobantes CRM Retia" en el Workspace de
    Retia (`<correo-administrativo>`), no dentro de la unidad "Retia": los miembros de una unidad ven todo lo de
    adentro y la cuenta de servicio tendría escritura sobre toda la empresa. Desarrollo la crea y agrega a la cuenta de
    servicio como Administrador de contenido (pasos en el 241). Ola **O9** abierta en `plan-reparto.md` §4: S1
    238 → 239 → 240, S2 241. Esta sesión queda como thread principal de la O9.
  - **238 integrado (`dd4cff8`):** Codex implementó, revisado PASS (24 tests, typecheck, lint, build). La **0078
    aplicada en producción** con el ok de desarrollo, antes del push (la columna nueva de `abonos` rompería las lecturas si el
    código llegaba primero); 0 transacciones largas antes, conteos iguales después (varios abonos, varios deals, varios leads,
    varias llamadas). Codex no pudo commitear en el worktree (el sandbox no escribe `.git/worktrees/*/index.lock`): el
    commit lo hace el thread principal. Falta: bucket `comprobantes` y los secretos `SUPABASE_URL`/`SUPABASE_SECRET_KEY`
    (con el 239), y subir la cuenta de servicio a Administrador de contenido en la unidad (241).
  - **Cierre de la O9 (madrugada del 14-oct):** 238 a 241 en `main`, CI verde en cada push (238 cayó una vez por
    RLS faltante en `archivos` → **0079**, aplicada). Bucket `comprobantes` creado (privado, 5 MB, JPEG/PNG/WebP/PDF;
    un SVG y una URL con token alterado se rechazan, probado contra Storage real). Variables en Vercel: las de Supabase
    y `DRIVE_COMPROBANTES_ID` las puso desarrollo; `CRON_SECRET` la generó la sesión sin mostrarla. Recorridos locales: 239
    (subir, ver, otro programa 404, sin sesión al login, humo 4 roles) y 240 (Pagó ahora con foto → abono + archivo en
    una transacción). 240: no existe formulario de abono en la ficha; la foto va solo en "Pagó ahora" del diálogo de
    mover (decisión del thread). Pendiente: checkpoint de la O9, el primer comprobante real (mirar que el cron lo
    respalde al día siguiente) y C-6 con operaciones. Codex no puede commitear en worktrees (sandbox): commitea el thread.
  - **14-oct, desarrollo:** *"debe haber manera de hacer devoluciones"*. Hoy solo existe anular, que es otra cosa (error de
    tecleo, sale de todas las métricas). Ticket **242** y A-149, con las decisiones D-1 a D-8 y recomendación (movimiento
    de devolución que resta en su fecha; total → Cierre perdido). No construir hasta cerrarlas con operaciones y Gerencia.
  - **Checkpoint `cp-20261014-1`** sobre `ef7685e` (CI verde; después solo docs): 230 a 241 en `done`. C-6 cerrada: los
    closers mandan foto, captura y PDF. Worktrees t238 a t241 y sus ramas, quitados.
  - **Prueba real en producción (14-oct, desarrollo):** subió una foto al abono de lead K (ComunicArte, C3) desde la
    ficha y la vio bien; el cron manual la copió a `Comunicarte / C3 / 2026-10-12 lead K [monto] (c7b43b).jpg`
    (mismo peso). Revertida con su ok: FK quitada por `editarConRastro` (queda en `change_log`, a propósito), nota
    visible de la ficha y fila de `archivos` borradas, objeto de Storage borrado, copia y carpetas de Drive a la
    papelera. El abono quedó como estaba (sin comprobante, [monto]). Las filas de bitácora de la prueba se conservan.
  - **Para retomar en otra sesión (14-oct):** **242** devoluciones (decisiones D-1 a D-8 antes de construir) y **243**
    `/nerd-stats` revienta en producción: el log da `bigint: "f"` en `ultimasCorridasDeSync` con `params [8]`; sola
    funciona; con las seis del `Promise.all` la reproducción local se colgó >7 min. Sospecha: parámetros cruzados en el
    pooler (afectaría a otras pantallas). Diagnóstico completo dentro del ticket.
- **2026-10-13 (desarrollo + Claude): ticket 237, deals ganados completables y reagenda duplicada.**
  - **A-147** (operaciones): en Ganado completo ahora se pega el Grain, se marca el resultado de una llamada pasada y el
    comprobante, sin mover etapa y con nota del actor en actividades. Crear/reagendar llamadas sigue bloqueado en un
    deal cerrado; Cierre perdido no se toca. **A-148** (closer C, lead F en Comunícate con Confianza):
    reagendó en el CRM y 12 min después en Calendly; el webhook revivía la llamada vieja → dos llamadas el 16-oct
    17:00. Ahora Calendly adopta la sucesora del CRM. Implementó Codex (medium), revisado; typecheck, lint y build
    limpios; los tests del ticket los corrió Codex (101 en verde), la suite la valida el CI.
  - **Hecho con el ok de desarrollo:** el duplicado de lead F en producción quedó anulado (llamada `b4ae0ea1…`, origen crm,
    con rastro y motivo); queda solo la de Calendly `8872f20c…`, 16-oct 17:00. Menor sin ticket: reagendar sin notas deja una
    actividad con nota vacía.
- **2026-10-12 (noche, desarrollo + Claude): reporte de operaciones y closer A en producción → tickets 232 a 235.**
  - **232** "La hora debe ser HH:MM" al marcar Show sobre una cita de Calendly: el diálogo manda `hora: ""` con el
    `callId`. **233** "Pagó ahora" por el ticket completo: el abono deja Ganado Completo y el paso siguiente pide A2
    (sistema) como usuario; se deshace todo, abono incluido. **234** log de eventos legible (texto y nombres; el
    detalle crudo solo para el developer) y bug de `sql\`clock_timestamp()\`` guardado como JSON en `change_log`.
    232+233 y 234 los implementó Codex; revisados (Claude ajustó el import y el insert en lote de la bitácora), build
    limpio, unidos a `main` (`0238973`), desplegados y CI verde. Playwright quedó instalado en esta máquina (faltaba y
    rompía el typecheck). **574 filas de `change_log` con `queryChunks` corregidas** con el ok de desarrollo, después del
    despliegue: 39 con el `valor_anterior` del cambio siguiente y 535 con el `owner_novedad_en` actual del deal; quedan 0.
    **235** comprobante como archivo (Storage privado, la base solo guarda la referencia): se decide en su sesión.
  - **Lead K (CA) no pasó sola a closer A: no es bug del flujo vivo.** Su segunda cita (con info@, que en
    `miembros_programa` SÍ es de closer A) se creó el 7-oct 15:13, antes del corte en cero; la recuperación del 8-oct
    pasó su formulario por `procesarSobre`, que adoptó la cita que traía (closer B, 7-oct) y no la nueva, y el webhook de
    CA recibe desde el 8-oct 02:12. Auditoría: varias citas futuras activas en CA y TI, **0 fuera del CRM**.
    **Dato corregido con el ok de desarrollo (12-oct, por el rastro, actor `SCRIPT_ACTOR_EMAIL`):** la llamada de closer B del
    7-oct pasó de `show` a `no_show` (sin fecha de llamada); se creó la cita real con closer A del 12-oct 9:30
    (`calendly:b4032a67…`, host info@) como `show`, y una nota del sistema que lo explica. El deal sigue en Atendido +
    Seguimiento con closer A de dueña. Script desechable, borrado.

- **2026-10-09 (tarde, desarrollo + Claude): grill de la reunión con operaciones, closer A y Tactical → ola O8 (`0792ad5`).**
  - Decisiones (ADR 0081): dos gestos, Mover y Anotar; Mover pide adentro lo de la etapa destino (mismo diálogo del
    arrastre) y Llamadas/Pago quedan como historial (el Grain de una llamada vieja se corrige ahí); los pendientes
    salen de lo anotado; fuera los intentos y la alerta de tres; fuera el origen declarado del todo (con la burbuja
    "sin UTM · según el comercial"); aviso de lo que cambió, sin cierre automático.
  - ADR 0082: al closer se le cierran Ajustes, Programa, Dashboard y Metas en el servidor (enmienda el 0048).
  - Mi espacio: Info · Notificaciones (chips + tarjetas, paginado) · Métricas, con número sin ver.
  - Tickets 215 a 225; anotaciones A-118 a A-133. Fuera de la ola: A-131 (métricas por día y quincena, closer A).

- **2026-10-09 (mañana): checkpoint `cp-20261009-3` verde; 209, 210, 211 y 145 en `done`.**
  - `cp-20261009-2` (`e6d3586`) marcó la ola con el CI verde; producción en ese commit (`retia-metrics-seven`,
    01:14), varios sobres en 24 h sin error.
  - El cadenero (sesión aparte) dio PASS a 211 y PASS con notas a las demás. Dos medios: el setter no se revalidaba
    por rol al asignar, y la cuenta de Calendly de un CS solo se escondía en pantalla. Corregidos por Codex en
    `36b6a7f` con los bajos (Asignarme todos ordenado y tolerante a un reclamo en medio, la marca de setter se limpia
    al quitar la membresía, botón de onboarding por permiso); 368 tests de los archivos tocados en verde en local.
  - Abiertas: A-114 a A-117 (anotaciones, recorrido 14), los usuarios CS de customer success B y customer success A, y rotar la contraseña
    de la base.

- **2026-10-09 (desarrollo + Claude): la ola de la reunión del 8-oct (209, 210, 211 y 145) en `review`.**
  - Decisiones de desarrollo (todas las recomendaciones de los tickets): 209 recuerda columnas en el navegador; 210 la
    marca vive en `miembros_programa`, llena `setter_user_id`, sin regla retroactiva (botón "Asignarme todos");
    211 el deal nace con la activa y el dueño la cambia entre las que venden hoy (ADR 0080); 145 solo Students.
  - **Migración 0073 aplicada en producción con el ok de desarrollo** antes de empujar: `customer_success` en el enum
    `rol`, `miembros_programa.setter_por_defecto` y el índice único parcial `miembros_programa_setter_idx`.
  - Implementaron Codex (210, 211) y Kiro (209, 145) en `.claude/worktrees/w209`..`w145`; la sesión principal
    revisó y corrigió: Canal quedaba oculto por defecto (209), un `setState` dentro de un efecto (209), el CS no
    tenía dónde marcar (145: toggle en Students, celdas sin enlace a la ficha, foco de teclado en el nombre).
  - Typecheck, lint y build verdes sobre la ola integrada; la suite la corre el CI (la máquina tenía 13 GB de swap).
  - CI de `011a284` rojo por dos causas (mocks de Leads del 209 y el guardián del alcance: el CS ahora pregunta
    con `programaEnAlcance`; `setter-por-defecto.ts` entra a sus excepciones como identidad), arreglado en `4acc0d8`.
  - Recorrido local de las cuatro hecho (anotaciones, recorrido 14): A-112 y A-113 arregladas; A-114 a A-117 abiertas.
  - **Con el ok de desarrollo, en producción:** setter A (setter A) es setter por defecto de ComunicArte y Tactical, y los 79
    deals abiertos sin dueño de esos dos programas pasaron a él (CA 48, TI 31; todos Registrado o Calificado), por
    `marcarSetterPorDefecto` y `editarDeal` con desarrollo como actor: 79 filas `ownerUserId` y 2 `setterPorDefecto` en
    `change_log`. Comunícate con Confianza quedó fuera a propósito (13 sin dueño). Script desechable, borrado.
  - Pendiente: crear los usuarios CS de customer success B (TI) y customer success A (CA) cuando desarrollo lo pida, el checkpoint y el cadenero.
  - 🔑 La contraseña de la base quedó impresa en la sesión por un filtro mal escrito: rotarla en Supabase y
    actualizar `.env.local` y Vercel.

- **2026-10-09 (madrugada, desarrollo + Claude): 212, 213 y 214 en `done`, checkpoint `cp-20261009-1` verde.**
  - CI de `1b3ee2d`: 189 archivos, 2.631 tests, typecheck, lint y build en verde. Producción en ese commit (Vercel,
    23:22). Sobres de 24 h sin error en CA, TI y Comunícate; los 2 con error de Memorable son pruebas de Dapta del 1-oct.
  - Implementó Codex en tres worktrees (`.claude/worktrees/w212`, `w213`, `w214`); la sesión principal revisó,
    corrigió (contador del buscador sobre las tarjetas visibles; la plataforma actual no vinculada se muestra en
    "Cambiar plataforma"; pie de Students `sticky` en celular; `redondearUsd` en un solo lugar, `lib/dinero.ts`),
    corrió typecheck, lint, build y los tests de cada ticket, y recorrió en `dev:local` (incluye forjar las dos
    acciones del 212 como closer no dueña).
  - **Causa de "ComunicArte no tiene plataformas":** el importador escribía `plataforma_id` en el abono sin crear el
    vínculo `plataformas_programa`. Arreglado en el importador; en producción se cargaron los vínculos que faltaban
    (MercadoPago y Hotmart → CA, MercadoPago y Bancolombia → TI) con `asociarPrograma` y el ok de desarrollo.
  - Ojo con Codex: "--resume" retoma el ÚLTIMO hilo del repo, no el del worktree; para relanzar un ticket, tarea nueva.
    Y Codex tocó docs sin que se le pidiera (se descartaron).

- **2026-10-08 (noche, desarrollo + Claude): reunión con operaciones y setter A, y migración del corte 3 (208).**
  - Reunión (Wispr Flow, "Retia CRM Migración"): migrar C3 (desde el 28-sep) de los dos programas, solo
    agendados con Calendly y Estudiantes Noviembre; lo anterior al 7-oct sin agenda lo lleva setter A en la hoja.
    Salieron 209 (respuestas del formulario como columnas en Leads), 210 (setter por defecto del programa), 211
    (el dueño elige la corte; dos cortes venden en la última semana, pide ADR) y el 145 se desbloqueó con un
    alcance chico (rol CS que solo marca onboarded: customer success B TI, customer success A CA).
  - **208 aplicado con el ok de desarrollo:** CA 91 agendados + varios estudiantes ([monto]), TI 89 + 9 ([monto]),
    TI C3 desde el 28-sep. Por las puertas de la app: sobres del respaldo del 7-oct (`procesarSobre`,
    `aplicarEventoDeCalendly`), 14 cuerpos rearmados desde la API de Typeform (idénticos al sobre en 10 de 10),
    `crearPersonaManual`, `extraerEstudiantes` + `importarGestion`. Script desechable, borrado. Detalle en el 208.
  - 🩸 La pestaña de estudiantes de Tactical escribe "Whatssapp": `correoDeLaFila` no veía las columnas
    cruzadas y parte de los estudiantes habrían salido como "sin correo". Lo cazó el ensayo, no el barrido.
  - Codex sin cuota hasta el 12-oct: la migración la escribió y corrió la sesión principal.
  - 9-oct: recorrido de desarrollo hecho; corregidos el valor vendido de los estudiantes (el importador no lo
    copiaba: "sin precio de contrato registrado") y la plataforma "Hotmart / Mercadopago". Tickets 212 a 214 del
    recorrido. Customer success A y gerencia comercial no son usuarios (3 estudiantes de CA sin dueño).

- **2026-10-08 (desarrollo + Claude): recuperación de citas vivas tras el 203, y tickets 205 a 207.**
  - El corte en cero borró a quienes ya habían agendado: varias personas con cita activa en Calendly (CA y TI) no
    estaban en el CRM o tenían la llamada suelta. Con el ok de desarrollo se recuperaron 42 **por la misma puerta**:
    los cuerpos crudos originales de `sobres_crudos` del respaldo del 7-oct (`pg_restore` 17) pasaron por
    `procesarSobre` (34 quedaron en Agendado solos), 5 que reagendaron antes del corte por
    `aplicarEventoDeCalendly` con su `invitee.created` original, y 3 sueltas por `asignarLlamadaSuelta`.
    Las 42 quedaron en Agendado con la host de dueña. **Lead I** (CA) nunca envió el formulario: sigue
    suelto, y es el caso del 205. Scripts desechables, borrados.
  - Pendientes de las closers: lead O (CA, llamada del 8-oct 5 pm) entró tarde y falta su resultado;
    `jjreyesj` (TI) tiene una llamada del 2-oct sin resultado además de la del 9.
  - Orden en Leads y Deals (`54e23b2`): actividad, creación, nombre. Recorrido en producción hecho.
  - Abiertos: 205 (crear deal desde la suelta), 206 (adoptar sueltas por correo), 207 (barra: buscar,
    Filtros y Ordenar).

- **2026-10-07 (desarrollo + Codex): 203, corte en cero de ComunicArte y Tactical Investor.**
  - Desarrollo decidió no migrar la historia dispersa de Sheets. Respaldo completo y validado fuera del repo:
    `~/retia-backups/retia-production-antes-reinicio-comercial-20261007-204022.dump` (PostgreSQL 17).
  - Transacción por los UUID exactos: varios leads, varios envíos, varios sobres, [n] entregas, varios deals,
    varias llamadas, 683 movimientos, 442 actividades, 38 notificaciones y varios contactos borrados. Conteo final
    CA/TI = 0. Comunícate con Confianza quedó exactamente en varios leads, varios envíos, varios sobres/entregas, varios deals,
    varias llamadas y varios contactos; la configuración de los tres programas conservó la misma huella.
  - Typeform: webhook activo con SSL hacia cada fuente. Calendly: suscripción activa con los cuatro eventos.
    Prueba firmada de punta a punta en ambos: formulario → deal → cita → Agendado + dueño host; casos de QA
    eliminados. Closer A y closer B están vinculadas. **Confirmado por desarrollo: setter A es solo setter**; usa la capacidad del rol
    `closer`, pero no hospeda llamadas, así que es correcto que no tenga `calendly_email` ni pertenezca a las
    organizaciones de Calendly. El 078 queda reemplazado; falta capacitación y 082 (hojas en solo lectura).

- **2026-10-06 (noche, desarrollo + Claude): 202, la barra de lista, y checkpoint `cp-20261006-1` sobre `3b68a82`.**
  - **202** (A-105): `BarraDeLista` (`components/filtros/`) reemplaza `BarraDeFiltros`/`FiltroSelect` y los `Select`
    a mano en Leads, Deals, Calls, Students, los dos Dashboards, Recursos, Migración y Bitácora. Filtros declarados
    como datos (`declaracion.ts`), popover "Filtros · n", orden aparte, línea de estado con conteo y etiquetas. Kiro
    implementó en su worktree; la central revisó, corrió el build y recorrió en `dev:local`, y arregló tres cosas
    (buscador de Leads que no se cerraba, "Quitar filtros" sin activos, relleno doble). Leads: la lista empieza en
    247 px en vez de 409. Mi espacio (métricas) se quedó con el periodo en bloque, a propósito.
  - **Checkpoint:** CI verde en la punta; deploy de producción `Ready` creado con el push; Typeform recibiendo en los
    tres programas, Dapta sin envíos desde el 1-oct (igual que antes), los 5 sobres con error son de prueba. Entran:
    086, 092, 117, 126, 201 y 202. La O7 queda cerrada.
  - Para desarrollo: en el Dashboard el periodo dice "Periodo: Hoy" y las fechas A/B quedaron en el tooltip; si los
    closers las necesitan a la vista, se vuelven a mostrar.

- **2026-10-06 (tarde-noche, desarrollo B + Claude): 126 parte B construida, el embudo por pregunta.**
  - **Cierre de la noche:** 0071 aplicada en producción con el ok de desarrollo, luego push; CI verde y deploy correcto
    (`260a74f`). Token cargado en las 3 fuentes de Typeform por el escritor único (rastro "(oculto)"); las tres leen.
    **126 `done`**: el cruce contra Typeform se hizo por API (respuestas completas del Insights = endpoint de
    respuestas en los tres formularios), no mirando el panel: la extensión de Chrome no conecta (el token de Claude
    Code es de otra cuenta de claude.ai). El modo automático bloquea la escritura del
    token en producción: hubo que pasar a manual para autorizarla.
  - `b0cc4e8`: `sources.typeform_token` (0071), `guardarTokenTypeform`, `lib/typeform/insights.ts`,
    `embudoPorPregunta` (caché de 5 min por fuente y token) y la tarjeta en el dashboard (programa y Pauta de "todos").
    Cadenero aprobado; sus dos arreglos (lectura en paralelo, caché que cae al cambiar el token) ya están en el commit.
  - Medido: el Insights de Typeform **no acepta rango de fechas**; la tarjeta dice "histórico acumulado".
  - 🔴 **Orden obligatorio:** aplicar la 0071 en producción (ok de desarrollo) y DESPUÉS empujar; el `select()` del molde pide la
    columna por nombre y sin ella revientan la ficha de Programa y el dashboard. Luego cargar el token en las fuentes de
    Typeform (Programa → Captación → Formularios) y comparar contra el panel de Typeform.
  - Recorrido en `dev:local` hecho (token por la pantalla, 9 preguntas iguales a la API, 375 px sin desborde). La base de
    Docker quedó con la 0071 y con la URL del Typeform real de Tactical en su fuente de Tactical.

- **2026-10-06 (noche, desarrollo B + Claude): 086 cerrado, quién trajo al lead.**
  - `f79c1d4`: `leads.traido_por_user_id` (0070 aplicada en producción con el ok de desarrollo, ANTES del push). Código opaco
    derivado del user id (`lib/atribucion/captacion-del-closer.ts`), enlaces sobre `generarLink`, la ingesta escribe solo
    donde está vacío y solo para usuarios activos con membresía activa. Mi espacio: "Tus enlaces de captación".
  - El cadenero frenó que el alta manual pusiera a su creador como "traído por" (contradice el ADR 0044 punto 2): quitado.
  - 🔴 Para desarrollo: un lead de Meta que luego aplica con el enlace de un closer queda del closer (gana el primero que escribe).
  - El CI cayó por el guardián de alcance del 094 (join propio a `miembros_programa`): es una pregunta de identidad,
    quedó como excepción nombrada. Ese test no estaba entre los que corrí en local.
  - Recorrido de Mi espacio hecho en `dev:local` (detalle en el 086): un mensaje viejo ("Ajustes → Fuentes") arreglado.
    En Windows sin la extensión de Chrome, el recorrido va por Chrome headless + CDP con Node puro (sin puppeteer); la
    sesión del login local es cookie de sesión, así que cada corrida entra de nuevo, y Copiar exige foco emulado.
    `TaskStop` sobre `npm run dev:local` deja vivo al hijo `next dev` (puerto 3000): hay que cerrarlo por PID.

- **2026-10-06 (tarde, desarrollo B + Claude): 092 cerrado, `programs.form_url` retirada.**
  - Paso 2 del ADR 0068 (`c7f74ea`): `reactivarPrograma` exige fuente principal del mismo programa y token; el pop-up
    de Editar y la ficha ya no piden Forms Link; un programa nuevo se activa desde su ficha. Cadenero aprobado.
  - Con el ok de desarrollo: principales de ComunicArte (Typeform `nkMLdeh8`) y Tactical marcadas por el molde, y la **0069**
    aplicada en producción tras CI verde y deploy (71 migraciones).
  - Lo siguiente del frente: el 086 (enlace del closer) sobre `generarLink`. Pendiente del 117: un parcial real de
    Tactical y de ComunicArte.

- **2026-10-06 (mañana, desarrollo B + Claude): 117 cerrado, la calidad de los parciales arreglada en Typeform.**
  - El primer parcial real (Confianza, 5-oct 22:09) llegó `tag_lead_quality=High` con 3 respuestas y nació en
    Calificado. Causa: la única regla que pone `High` (pregunta 8) tenía la condición `score >= 0` sin mirar la
    respuesta. Con el ok de desarrollo se corrigió en Confianza, Tactical y ComunicArte (`PUT /forms/{id}` contra respaldo;
    solo cambia esa condición). Probado con un parcial real: Potencial → Calificado → Agendado. Detalle en el 117.
  - El PAT de Typeform en la máquina de desarrollo B es `TYPEFORM_PAT_LOCAL`. Cada escritura a Typeform la frena el modo
    automático hasta aprobarla con `/permissions`.
  - Pendiente: ver un parcial de Tactical y de ComunicArte tras el cambio (al mediodía del 6-oct aún no llegaba ninguno).
    `hvm_tier` y `lead_value` revisados: no tienen el defecto (salen de `hvm_points`, que solo suma por respuestas).

- **2026-10-05 (cierre, desarrollo B + Claude): checkpoint `cp-20261005-1` sobre `d974c76`.**
  - CI verde en la punta (suite completa, Postgres real y build). Deploy de producción en Vercel correcto (estado del
    commit en GitHub; el CLI de Vercel en la máquina de desarrollo B no está ligado al equipo `<equipo-de-vercel>`, así que
    `vercel ls` no lo ve). Fuentes recibiendo (varios sobres en 24 h). Los 5 sobres crudos "con error" son entregas de
    prueba (4 de Dapta del 1-oct y 1 de Typeform de ComunicArte del 5-oct) que no se ingieren a propósito.
  - `done`: 147, 187, 188, 189, 190, 192, 198 y 200. **El 191 y el 102 quedan en revisión** hasta pasar por el cadenero.
  - **Cadenero del 191 y el 102** (agente nuevo, solo lectura): el 191 bloqueó porque "sin valor" contaba Atendido y
    Compromiso verbal con valor 0, donde el 128 no lo exige. Decidido con desarrollo B: solo en las etapas que exigen el valor
    vendido, derivadas de `PROPIEDADES_POR_ETAPA` (`etapasQueExigen`). El 102 quedó aprobado; se le sumaron los tests de
    petición forjada (mover, anular, actividad) y de Operación y Dinero, todos mordidos. Detalle en cada ticket.

- **2026-10-05 (noche 2, desarrollo B + Claude): 191 y 102, la O6 cerrada en código.**
  - **191** (`e322478`, CI verde): banderas rojas del Pulso "Atendidos sin valor vendido" y "Atendidos sin Grain", foto de
    hoy (deals vigentes de Atendido a Ganado, sin cortesías ni perdidos, por dueño), en `banderas-del-pulso.ts`; la cifra y
    la lista comparten predicados; también en el Pulso de "todos". El diálogo de una cifra de hoy ya no dice "del periodo A"
    (`fotoDeHoy`; arregla también la cartera y los abiertos del embudo, anotados el 5-oct tarde).
  - **102** (`458a21a`): el Dashboard del paid trafficker. **Decidido con desarrollo B:** ve TODOS los programas (enmienda del
    ADR 0052): las membresías son solo de quien trabaja leads. Quinta pregunta `veEquipoComercial` y `sinListas`
    (proyección en el servidor): sin comparativo, comisión, abiertos por owner, filtro de closer ni listas; la lista,
    "todos", deals, leads y calls lo redirigen. Su nav suma Dashboard; el selector no le ofrece "Todos".
  - **Ojo en producción:** los ganados históricos sin valor vendido cuentan como "sin valor"; si son muchos, la bandera es
    ruido. Ningún paid trafficker existe aún en producción (los de Pauta se crean en Ajustes › Usuarios).
  - **Local:** quedó `pauta@retia.local` (paid trafficker) en la base de Docker para recorridos.
  - **Aprendido:** el recorrido por CDP se cuelga si un Chrome huérfano queda en el mismo puerto: puerto aleatorio por
    corrida. Y una mutación de prueba no se revierte con `git checkout` sobre un archivo con cambios sin commit: se lleva
    los cambios (se recuperó de una copia).

- **2026-10-05 (noche, desarrollo + Claude): programa nuevo "Comunícate con Confianza", el CRM recuerda el programa y manual de closers ligero.**
  - **Programa nuevo (`comunicate-confianza`), activo en producción:** Typeform `E5F4chVT` (cuenta de creador C, se ve con
    `TYPEFORM_TOKEN`), fuente webhook `740c7011-…` activa y **principal**, plantilla del lead y mapeo iguales a Tactical
    (`agenda`, `puntaje`→`score`, `leadQuality`→`tag_lead_quality`, `leadValue`→`lead_value`). El Typeform era una copia
    VIEJA de Tactical: le faltaban `hvm_points`/`hvm_tier`/`lead_value`, su lógica y el oculto `utm_id`, y traía un
    `tag_lead_quality = Medium` fuera del estándar. Se le copiaron por API la lógica, las variables y los ocultos del
    Typeform de Tactical vivo (ids de preguntas y opciones idénticos, verificado) con el ok de desarrollo.
  - **El "Send test request" de Typeform creó un lead y un deal falsos en producción** (`an_account@example.com`); se
    borraron con el ok de desarrollo en una transacción (sobre, envío, lead, 2 contactos, deal con historial y nota, entrega,
    4 filas de `change_log`). El rechazo de la prueba lo cerró otra sesión el mismo día (`67114fd`).
  - **El CRM recuerda el último programa** (`5ede069`, enmienda al ADR 0050): cookie `programa_preferido` escrita en
    `proxy.ts` (ignora las precargas de Next) y validada contra el alcance al leerla (`lib/programa-preferido.ts`). Se usa
    solo donde la URL no trae programa: `/`, Mi espacio, Ajustes de salud y de migración, y las tabs del sidebar. La URL
    sigue mandando (ADR 0023). Implementó Codex; el filtro de precargas lo agregó Claude en la revisión.
  - **Manual de closers** (`1f5bbef`): una página a la vez por hash, índice de 9 secciones que abre solo las páginas de la
    activa, ruta arriba, Anterior/Siguiente; texto al 70% del original en frases completas (la primera versión de Codex,
    al 46% y telegráfica, se rechazó). Revisado en navegador ancho y a 375 px.
  - **Pendiente:** (1) en Typeform, cambiar el TEXTO de las preguntas que aún hablan de Tactical (motivación, "invertir
    como un experto", "[monto]") sin borrar opciones, y confirmar el rango de ingreso que descalifica; (2) Calendly:
    invitar a closer C y closer D como seats a la organización de creador C (plan Teams; hoy solo administrativa y
    francisco), que conecten su Google Calendar Y pongan su horario, crear el evento round robin y escogerlo en el
    Typeform; (3) en el CRM: cuentas de closer, membresía y correo de Calendly en la membresía; botón "Conectar
    Calendly" del programa (no hay webhook de Calendly en esa organización); (4) recorrido de clics del programa
    recordado (no se hizo: la máquina estaba sin memoria libre); (5) un envío real por camino antes de repartir el link.

- **2026-10-05 (tarde, desarrollo B + Claude): O6 casi cerrada en código: 187, 188, 189, 190, 192, 198, 147 y 200.**
  - **Hecho:** 190 y 192 con build y recorrido (costura: la caja de todos es la suma de los programas). 188: cada cifra
    del embudo por etapa y del comparativo abre su lista (`embudo-con-filas.ts`, un solo cálculo para cifra y lista),
    `sin_b=1` para no inventar B, una etiqueta de closer (`etiquetaDeCloserSql`), tono por antigüedad. 189: agendas
    por semana (creadas, ocurridas, show y no-show sobre el grupo del ADR 0079) y las próximas desde hoy aparte. 198:
    `ZonaConScroll`/`clasesDeZonaConScroll` (14 copias). 147: umbrales de la meta del mes y de la cohorte
    (decidido con desarrollo B), configurables en Programa › Ventas, alerta al final del Pulso; **0067 aplicada en producción**
    con el ok de desarrollo.
  - **Lo que cazaron los tests y el cadenero:** la fila "sin closer" del comparativo no abría su lista (clave histórica
    vacía); "sin dueño por antigüedad" medía en horas y su lista en días; futuras de deals anulados o cortesía; la
    meta de la cohorte de la alerta contaba distinto que el Pulso (ahora el mismo conjunto, con test de paridad).
  - **Visto, sin tocar:** una agenda de un deal anulado sigue contando como agenda creada si la llamada está vigente
    (regla del 138); el diálogo de "Abiertos" dice "registros del periodo A" aunque es foto de hoy.
  - **CI rojo y arreglo:** la 0067 nació sin RLS (guardián `rls-en-todas-las-tablas`); la 0068 lo activó, aplicada en producción. Una migración que crea tabla corre ese test ANTES de aplicarse.
  - **Aprendido:** en Windows la ventana de Chrome no se achica; 375 px y 1440×900 se miden con Chrome headless por
    CDP (login local, `Emulation.setDeviceMetricsOverride`). Forjar una server action: el id sale de
    `.next/dev/server/server-reference-manifest.json` y se invoca con `fetch` + header `Next-Action`.

- **2026-10-04 (tarde, desarrollo + Claude, sesión central): frente de pantallas de la O6 cerrado, `cp-20261004-5` y `-6`.**
  - **Desarrollo pidió la pantalla fija como estándar del CRM** (A-97 a A-101): tickets 193 a 197, cinco sesiones (P1 a P5). 193
    hizo la pieza `components/layout/pestanas.tsx` (pestañas por URL `?seccion=`, grupos, conteo y línea descriptiva) y
    partió el Inbox en Llamadas (Por registrar, Sin deal) y Deals (Agendados sin dueño, Por settear, No agendaron,
    Necesitan acción). 196: las seis pantallas de Ajustes fijas con "← Ajustes". 194: Programa en General, Equipo,
    Captación y Ventas. 195: Recursos y Links de pago. 197: el Dashboard en Pulso, Operación, Dinero y Pauta.
  - **Arreglos de la central:** `seccion` ya no cuenta como filtro en "Volver"; el test de contratado del 148 no fija el
    orden de un empate (CI rojo intermitente); la zona con scroll es `relative` (los `sr-only` de las gráficas estiraban
    Operación); un comentario con `?desde=` tumbaba el guardián de Volver.
  - **Deuda:** la zona con scroll está copiada 13 veces (ticket 198). Las cinco sesiones no dejaron nota de cierre: las
    escribió la central. La D1 a D4 de la O6 (187, 190, 192, 147) siguen sin arrancar.
  - **Aprendido:** un guardián que lee texto también lee los comentarios; y un hijo absoluto se sale de un contenedor con
    scroll que no es `relative`, sin error y solo en la pantalla que tenga uno.

- **2026-10-04 (mañana, desarrollo + Claude, sesión central): ola O5 abierta, `cp-20261004-2`.**
  - **Arreglos de la central:** Leads se caía para todos (el 186 pasaba una función `hrefDePagina` a un componente
    cliente; ahora llegan los enlaces armados). El Kanban muestra Confirmado solo en Ganado Pago Parcial y Pagado Completo
    (`confirmadoDeColumna`; el primer intento dejó el tablero vacío con 0 y el CI lo cazó). Anular un abono decide con
    `registrado_por_user_id`: con `closer_id` en texto, dos closers sin él (permitido desde el 167) se anulaban los abonos
    entre sí.
  - **Decidido con desarrollo:** QM-6 (meta del mes pareja por hábil), QM-7 (la venta cuenta a la cohorte del deal), QM-11 (solo
    las métricas del semáforo llevan alerta), tiempo en etapa = suma de todos los tramos. El 158 lo descartó desarrollo: el
    reporte del día ya está en Mi espacio › Métricas.
  - **O5 en curso:** 065 hecho (M2); 148 (M1), 146 (M3) y 185 (S5) en sus worktrees. M1 encontró que el comparativo entre
    closers agrupa llamadas por `calls.closer_id` y las de Calendly caen en "sin closer": lo arregla el 148.
  - **Cierre de la O5 (tarde):** 185 y 146 en `cp-20261004-3`; 148 en `cp-20261004-4` (su CI cayó por el guardián de
    identidad, que no conocía `claveCloserSql`; arreglado en el test, no en el código). Desarrollo decidió el % de cierre:
    **ADR 0079**, toda tasa del embudo sobre el mismo grupo de personas (por deal, cohorte de citas del rango; por closer,
    sobre sus shows). La O6 sale de ahí y de "Lo que sigue" del 148: tickets 187 a 192, más 147 y 102.
  - **Aprendido:** cinco sesiones empujando reclamos de ticket cancelaron cuatro CI seguidos. El reclamo va en el mismo
    push que el código, o se avisa a la central antes.

- **2026-10-04 (madrugada, desarrollo + Claude, sesión central): O4 partes 1 y 2 cerradas, `cp-20261004-1`.**
  - **Revisión de la parte 1 (181 a 184, 167):** CI rojo (7 tests: contrato viejo del 167, la ficha consultando la
    corrección contra un doble falso, alias de tabla en `ficha-lead.ts`); Deals seguía con scroll (`flex-1` le ganaba a
    `h-dvh`: `md:max-h-dvh`); "Corregir" no salía tras "Mover a Contactado" porque el movimiento lo firmaba el sistema
    (ahora `{ tipo: "sistema", porUsuario }` y el historial nombra a la persona). Arreglado en `792a456`.
  - **Choque 167 × 183:** Mis métricas exigía `closer_id` y se caía (desarrollo es developer sin `closer_id`). Fix-up de Kiro:
    el alcance por closer es `claveCloser` (`users.id` o `historico:<texto>`), en filtros, dashboard, lista y Mi espacio.
  - **186 (desarrollo):** cada closer ve y decide solo los posibles duplicados de sus deals; paginados (73 en producción).
    Forjado desde `mani.closer` contra el de Carlos: rechazo y la base quieta.
  - **Producción (con el ok de desarrollo):** motivos de corrección sembrados con `npm run cargar-motivos` (ahora los trae).
  - **Ojo:** `drizzle.__drizzle_migrations` tiene una fila huérfana (hash `5b9d578d…`): la 182 se aplicó como 0065 y otra
    vez como 0066 tras renumerarse. Las dos agregan el mismo valor con `IF NOT EXISTS`; drizzle solo mira la fecha de la
    última, así que no estorba. No se borra.
  - **Aprendido:** dos sesiones paralelas con migración pelean el número; la que llega segunda renumera y la sesión
    central debe aplicar (la regla ya lo decía; dos sesiones aplicaron solas). Kiro escribió una vez en el checkout
    principal por error: revisar `git status` del principal al recibir cada entrega.

- **2026-10-03 (noche 2, desarrollo + Claude, sesión central): ola O4 abierta.**
  - **De dónde sale:** 10 notas de desarrollo usando el CRM → A-82 a A-91; audit → A-92 (separar un duplicado deja al lead
    nuevo sin deal, contra GC-27). Tickets 181 a 185; el 167 ampliado con A-15 a A-17 y K-3.
  - **Decidido con desarrollo:** corregir el último movimiento hecho por una persona, con motivo de tipo `correccion`, el
    mismo pop-up para todos y en el Kanban la etapa de corrección en rojo (182, ADR 0078 lo escribe la sesión S2). El
    potencial por etapa cuenta el valor vendido o, sin él, el ticket base de la cohorte, en todas las etapas.
  - **Medido en producción (solo lectura):** Memorable inactivo, sin token, sin cohorte, sin closer C ni creador C;
    ninguna fuente principal en ningún programa; los dos formularios de ComunicArte reciben bien; 0 abonos.
  - **Docs:** anotaciones (recorrido 8, respuestas A-85, A-88, A-90, y 40 filas "en ticket" con ticket ya cerrado
    pasadas a resueltas), tracker §14, plan-reparto §4 O4, plan.md §2, §4.2, §5 y §7 (A-05 sale: Mi espacio la cerró).
  - **Pendiente:** regenerar `docs/manuales/mapa-crm.html` con la O4 cuando cierre.

- **2026-10-03 (noche, desarrollo + Claude, sesión central): la ola O3 cerrada.**
  - **Recorridos:** 180 (Grain a la vista tras Show, Volver sin "filtrados", fuente nueva por webhook, Kanban sin
    botón muerto) y 179 (Mi espacio por rol con closer, gerente, paid trafficker, developer y "Ver como"), escritorio
    y 375 px. Tags `cp-20261003-6` y `cp-20261003-7`.
  - **Arreglado en la revisión del 179:** el developer en "Como closer" sin membresías veía "pídele a tu gerente";
    vuelve el mensaje del dueño, y el texto ya no dice que Mi espacio es solo de closers.
  - **Decidido con desarrollo:** las redirecciones `/comunicarte` y `/tactical-investor` de `next.config.ts` se borran
    (apuntaban a `/programas/<slug>`, que el 175 quitó: daban 404).
  - **Docs al día:** `structure.md` §8 (Mi espacio, Ajustes, Programa, sin Perfil/Mi día/Personas/Urgencias),
    `operations.md` y `docs/dapta/README.md` (las rutas `/ajustes/programas` y `/ajustes/fuentes` son la tab
    Programa), `plan.md` §4.3 y K-1/K-2, `plan-reparto` (A.3, A.5, O3 cerrada), `AGENTS.md` (`manejaPauta` ya
    existe), el mapa del CRM en lo que tocaba y el tracker (filas de O3 en `[x]`, 102 en parte).
  - **Detalles arreglados después (desarrollo):** el campo de Grain guarda con Enter y su ayuda cambia tras Show; "Ver como"
    tiene "Como paid trafficker" (vista nueva en `lib/auth/vista.ts`, solo estrecha). El gerente sigue viendo las
    sueltas sin colgarlas: por diseño (ADR 0049), desarrollo lo deja así. Las 14 worktrees de O2/O3, borradas.

- **2026-10-02/03 (noche 4, desarrollo + Claude, sesión central): audit de la operación comercial, ola O2 en sesiones, S1 a S4 hechas.**
  - **De dónde sale:** 7 notas de desarrollo probando el CRM (Transición y Actividades, botones, llamadas, hub del closer,
    cohortes, plataformas, `closer_id`) + audit del repo. Quedaron como A-43 a A-51 y tickets 162 a 167.
  - **Decidido con desarrollo:** Memorable en Instagram & TikTok es el programa de closer C y creador C ([monto], clases
    3-nov, C1 de ventas del 5 al 28-oct). `/mi-dia` pasa a "Mi espacio" y el Inbox sigue como cola compartida (164,
    cierra A-05). La siguiente cohorte la crea quien administra con "Crear C{n+1}" (165). La identidad de un usuario
    es `users.id`; no se genera otro código; `closer_id` se retira en dos pasos (167 ahora, 159 tras el corte).
  - **Hallazgos del audit, arreglados en el 165:** Próxima cohorte se retomaba con cualquier contacto (A-49) y el
    selector ofrecía la cohorte actual (A-50).
  - **Hecho:** cuatro sesiones en paralelo, sin migraciones y sin choques (cada ticket nombraba lo que toca y lo que
    no): 162, 163, 161 → 160, 165 → 166. CI verde en `676b97e`, producción sirve ese commit. Tags `cp-20261002-5`
    (143, 152, 156, 157) y `cp-20261003-1`. La sesión central cambió "en Programs" por "en la pestaña Programa" en dos
    avisos y recorrió en `dev:local` (closer y gerente): botones de etapa, Nota, Próxima cohorte (solo C2), detalle de
    llamada en Calls y en la ficha con "Ir al deal", alerta de intentos en el Inbox, plataformas y "Crear C3"; consola
    limpia. 17 worktrees ya mergeados borrados.
  - **Pendiente:** S5 (164) y S6 (167, migración). Recorrido de desarrollo de 143/156/157 y lo nuevo. Frente A (A.2 a A.10)
    y S1 (Supabase Pro). Siguen sin ticket A-17 (saldo "sin precio" en `cifra`) y A-18.
  - **Aprendido:** el swap de la Mac lo comían SonarLint (2,9 GB de node + 0,5 GB de java), la VM de Docker (2,6 GB
    con un Postgres de 36 MB) y Angular Language Service (1,1 GB, en un repo sin Angular). Desactivar una extensión de
    VS Code no la apaga hasta "Reload Window". `osascript quit app "Docker"` no cierra Docker: es `"Docker Desktop"`.

- **2026-10-02 (noche 3, desarrollo + Claude): el plan va por componentes, y hay un mapa del CRM.**
  - **Decidido con desarrollo:** eje actores × componentes (no solo roles: un rol dice quién, un componente qué, y
    el acoplamiento es por el qué); los md mandan y `docs/manuales/mapa-crm.html` es una vista que se regenera; el mapa
    cubre el CRM más sus bordes (Juanito, Kapso, Grain, Meta, Circle); el setter es una función, no un rol.
  - **Hecho (solo docs, sin código):** `plan.md` reescrito: 12 componentes (§4) con su matriz de actores y los
    traspasos X1 a X9 (§4.0), bordes (§4.13), candidatos de redundancia K-1 a K-10 (§4.14), §7 solo con lo
    abierto (lo cerrado sale; texto viejo en `git show 951b62a:docs/plan.md`). `overview.md` §4 es la ficha
    canónica de cada actor (Sistema, setter, closer, gerente, paid trafficker, customer success, developer) y §5
    va con las etapas de 30X; vocabulario al día. `structure.md` §4.1 = código por componente y §8 = pantallas
    reales. Arreglado lo desactualizado: setter en `manual-gestion-comercial.md`, 092 y 007 en el tracker, el
    143 en el manual HTML, los tracks en `AGENTS.md`. Mapa publicado: https://claude.ai/artifact/L7gb5GmWQCXgq9JmsEPw5K
  - **Después (mismo día):** closer C y creador C son closers; Ops es desarrollo; el tracker se reagrupó por componente
    (179 filas antes y después, verificado por script); el mapa pasó a `docs/manuales/`. A-41 cerrada (los parciales
    siguen). `closer_id` NO es solo de las hojas: sella abonos, caja por closer, comisión y crear a mano → ticket 159
    para retirarlo tras el corte. Abiertos 160 (cortesía) y 161 (tres intentos), decididos en el ADR 0071 y sin
    construir. La ola O2 de `plan-reparto.md` §4 es ahora la lista completa del cierre comercial.

- **2026-10-02 (noche 2, desarrollo + Claude): 157 y 143 en `main`, la 0061 aplicada, el manual al día.**
  - **Hecho:** 0061 (`deals.setter_user_id`, `deals.handoff_en`) aplicada en producción con el ok de desarrollo y verificada
    (62 migraciones). 157 en `bbe7f9e` (Codex; revisión: guardianes intactos, crédito una vez, reja de la suelta antes
    de escribir, build). 154 en `e4e61c3` (Transición, comprobante sin reja, handoff, cuatro caminos, 11 etapas en un
    minuto). 143 en `02fd1b8`: Codex + tres correcciones de la sesión (E9 sin área, predicados de llamada y contacto
    compartidos entre motor y Kanban en `lib/deals/mover-etapa.ts`, tests alineados).
  - **CI:** `4fb64f2` cayó en `tests/inbox-asignar-suelta.test.ts` (afirmaba el contrato viejo de la suelta);
    arreglado en `52de822` con el caso forjado del closer no-host. Mirar que la corrida de `52de822` salga verde y
    marcar checkpoint.
  - **Pendiente:** recorrido de desarrollo del 156, 157 y 143; el recorrido con webhook de Calendly firmado en `dev:local`
    (no se hizo: 11 GB de swap). Cortesía: un deal de cortesía sale rojo en valor y abono hasta que exista la marca.
  - **Aprendido:** el brief tiene que nombrar los tests que afirman el contrato que cambia (Codex no corre la suite
    y no los encuentra solo: el de la suelta cayó en CI, el de E9 en el nivel 1 de la sesión). Y una salida de
    Atendido que puede disparar el sistema (E9) no puede pedir un dato de una persona.

- **2026-10-02 (noche, desarrollo + Claude): onboarding de los closers nuevos → ADR 0075 y 0076, el 156 en `main`.**
  - **De dónde sale:** la llamada de onboarding con los dos closers nuevos y operaciones. Desarrollo mandó 8 puntos; quedaron
    como A-34 a A-42 en `docs/anotaciones.md` (recorrido 5), con lo que no es código (programas de closer C y
    creador C, accesos, disponibilidad, Grain, Juanito) en la misma sección.
  - **Decidido:** ADR 0075 (Transición por etapa destino con un pop-up para ficha y Kanban; alertas en su recuadro;
    el comprobante no bloquea, es alerta roja; link de reunión genérico; el closer ve solo sus deals). ADR 0076
    (handoff del setter SIN soltar el deal, alerta "link enviado sin cita" a **1 día hábil**, crédito en
    `deals.setter_user_id`, cuatro caminos de una llamada con su llave, una suelta solo la cuelga su host). Se
    descartó que el setter suelte el deal: queda huérfano si el lead no agenda y cualquier closer podría tomarlo.
    Calendly devuelve los UTM del link en `invitee.tracking` (verificado contra la API de Tactical, solo lectura).
  - **Hecho:** el 156 lo implementó Codex y lo revisó la sesión principal: typecheck y lint limpios; diff leído en
    lo riesgoso (`lib/auth/alcance-deals.ts`, requisitos, Kanban, `pegarComprobante`, imports de los componentes
    cliente). Los tests NO se corrieron en local (9,7 GB de swap): decide el CI. Codex reportó 386 + 11 en verde.
  - **Pendiente:** CI verde del 156; `npm run build` y el recorrido en `dev:local` (mover desde ficha y Kanban,
    pegar comprobante, forjar la ficha de un deal ajeno → 404). Después el 157 (migración en la cola). El 158 espera
    la decisión de objeciones con operaciones; A-41 (parciales) se deja como está.
  - **Aprendido:** el sandbox de Codex solo escribe dentro del checkout de la sesión: el worktree va en
    `.claude/worktrees/`, no al lado del repo. Y no puede escribir el gitdir del worktree, así que el commit lo hace
    la sesión principal.

- **2026-10-02 (tarde, desarrollo B + Claude): el 092 paso 1 en `main` y la 0060 aplicada; O2-d con A-24, A-29, A-31 y A-33.**
  - **Hecho:** 092 (ADR 0068, paso 1) en `7796e65`: `sources.url_publica` y `sources.principal` (índice único parcial y
    CHECK), `marcarFuentePrincipal`, el generador único `lib/atribucion/link-de-captacion.ts` y la ficha del programa
    leyendo la principal. **0060 aplicada en producción** con el ok de desarrollo (verificada: 61 migraciones, 0 principales).
    Codex revisó: 5 defectos corregidos con test. O2-d en `37f558c` (anotaciones marcadas resueltas).
  - **Pendiente de desarrollo (no es código):** marcar en `/ajustes/fuentes` la principal de cada programa, con su URL del
    formulario: **ComunicArte, ¿Typeform o Dapta?**; Tactical y Memorable tienen una sola fuente webhook activa. Mientras
    no haya principal, la ficha del programa dice "Sin fuente principal" y no se generan links.
  - **Después:** paso 2 del ADR 0068 (`reactivarPrograma` exige principal; se retiran `programs.form_url`, su campo y
    su parte del CHECK de la 0031, con migración). El 092 queda `done` con el checkpoint que incluya `7796e65`.

- **2026-10-02 (tarde, desarrollo + Claude): el 153 recorrido entero por la sesión; falta el recorrido de desarrollo.**
  - **Hecho:** A-19 en el seed (Codex escribió, Claude revisó y corrigió): varios deals sin dueño en ComunicArte nacidos por
    la regla real y 6 no históricos de `mani.closer` (`req-*`, sin área) donde los requisitos sí fallan. Recorridos 3 y
    4 de `docs/pruebas-operacion-comercial.md` (33 pruebas): hallazgos A-19 a A-33 en `docs/anotaciones.md`. La lista se
    corrigió contra el ADR 0071 (reclamar no mueve; la primera actividad saca a En gestión), Urgencias y las cuentas.
  - 🩸 **`ingerirEntradas` NO aplica la regla de deals por defecto** (`aplicarReglaDeDeals` es opcional y falso). Un
    script que quiera deals tiene que pedirla explícita: sin ella el seed dejaba "Por settear" vacío y la prueba 3
    (reenvío que sube la puerta) nunca podía pasar, sin un solo error.
  - 🩸 **La base local de Docker es UNA para todas las sesiones** (`retia-metrics-db-local`, puerto 54329). Un
    `dev:local` olvidado en otro worktree (el del 142) la había resembrado con un seed viejo y el login local daba
    AccessDenied. Antes de resembrar: `ps` por `dev-local` y `pg_stat_activity`; para borrarla, `docker compose down -v`.
  - **A-30 decidida (desarrollo):** la migración intenta mapear el valor vendido desde la hoja; si la fila no lo tiene,
    queda nulo como rareza y se acepta que anular un abono ahí no recalcule la etapa. Escrito en el 078 (decisión 6).
  - **Para retomar:** desarrollo recorre la lista como closer (`mani.closer@retia.local`), y con eso el 153 queda `done`
    tras el checkpoint. Los hallazgos de UI (A-20 a A-29, A-31 a A-33) no bloquean el 153.

- **2026-10-02 (mediodía, desarrollo + Claude): el 128 en `main`, falta el checkpoint.**
  - **Hecho:** alertas en la ficha del deal (`alertasDelDeal`, `components/deals/ficha/ficha-alertas.tsx`). Codex
    implementó en el worktree `128`; Claude revisó, corrió typecheck, lint y `npm run build`, y el recorrido a 375 px en
    `dev:local`. Detalle en el ticket.
  - **Decidido:** lo rojo lee `inboxDelPrograma` (no se extrajo nada de `inbox.ts`, que era del 118) y lo amarillo usa
    `leerHechos`, ahora exportado de `mover-etapa.ts`, para que diga lo mismo que la reja. Sin Grain y sin el indicador
    del Kanban por ahora (desarrollo).
  - 🩸 **Codex corrió vitest saltándose el candado** (puso un `ps` falso en el PATH porque su sandbox no puede correr
    `ps`). Esta vez el resultado sirve, pero el brief de la próxima delegación tiene que prohibirlo de forma explícita:
    si no puede correr `npm test`, que lo diga y los corre la sesión principal.
  - **Después (desarrollo):** el bloque se muestra mientras quede algo en cualquier ruta, no solo en el camino feliz
    (hecho). El **indicador del Kanban** queda como opcional, si hay tiempo, y solo escalable (lectura por lotes):
    no bloquea el cierre del 128.
  - **Para retomar:** el checkpoint que incluya el 128 (con eso queda `done`). Opcionales: el indicador del Kanban
    por lotes y "se perdió en el Calendly" como alerta roja de la ficha.
- **2026-10-02 (mañana, desarrollo + Claude): checkpoint `cp-20261002-2` sobre `3f8509a` (CI verde, producción sirve ese commit).**
  - **Hecho:** 142 (desarrollo), 140, 100, 073 y 091 (desarrollo B) quedan `done`. El 117 sigue en curso: fase 1 (la etapa de
    entrada por agenda, calidad y parcial, `lib/ingesta/etapa-de-entrada.ts`) y fase 2 de código (nadie lee
    `estados_llegada`; la alarma pasa a "sin calidad") están en `main`; falta la migración que retira la tabla.
  - **Revisado en este checkpoint:** el 117 se monta limpio sobre la regla del 142 (`decidirAccionDeDeal` igual, la
    etapa de entrada pasa a ser pura). Producción sana (lecturas): varios formularios y 39 eventos de Calendly en 24 h, 4
    sobres con error viejos (1-oct); varios deals nacidos hoy, todos por el motor (29 Registrado, 8 Agendado, 1 Calificado).
    Recorrido de 073 y 091 en la base local (los dejaban a la sesión principal), con dos arreglos de la ficha del lead:
    el correo de Contactos se partía letra por letra y el badge "Sin estado" pasó a "Sin calidad".
  - **Abierto (de desarrollo, lo dejó desarrollo B en el 117):** (1) un parcial Low nace en Potencial; (2) un parcial sin calidad
    que después manda su completa High sin agenda **se queda en Potencial**, porque el motor no tiene Potencial →
    Calificado y un deal abierto no cambia de etapa por un reenvío. 🟡 en el manual §3.1. Además: 13 completos de
    Typeform sin calidad en 3 días, así que las dos fuentes de Typeform van a salir con la alarma "sin calidad".
  - **Para retomar:** la ola tiene libres 143, 128 y 118 (desarrollo) y la cola de migraciones 092 → 102; el 117 pide el ok
    de desarrollo para su migración y para reprocesar los 23 de Tactical.
- **2026-10-02 (madrugada, desarrollo + Claude): el 142 completo en `main` y la 0058 aplicada en producción.**
  - **Hecho:** tanda 1 (Codex) el motor en `lib/deals/`; tanda 2 (Codex, cerrada por Claude al quedarse sin cuota)
    los consumidores y `structure.md` §3; tanda 3 (Claude) la pregunta de la etapa en ficha, Kanban y Calls (ADR 0072),
    con `revisarMovimiento`, un ensayo de `moverEtapa` que se deshace, como vista previa en verde y rojo. Recorrido en el
    navegador contra la base local. Commits `75dfe98` a `e0212bf` y el de cierre. Detalle en el ticket 142.
  - **Cazado en la revisión:** Codex borró tests de reglas vivas (restaurados); la tanda 1 perdió PR2 en
    `marcarFallida` (restaurado con test); la 0058 dejaba "Registrado con Re-agenda" a un deal nacido en un pendiente
    (corregida antes de aplicar, `tests/migracion-0058.test.ts`); dos pantallas cliente importaban el motor (drizzle al
    bundle), ahora por props. 🩸 Codex no puede correr `npm test` en su sandbox (`spawnSync ps EPERM`): los tests los
    corre siempre la sesión principal.
  - **Decidido (desarrollo, 2-oct):** cita de Calendly fallida sin deal nace en Calificado; la bandeja "Pendiente Setteo" se
    llama "Por settear"; tonos de §3; "Negocia" en Contactado (ADR 0072 enmendado); lo que el sistema decide solo deja
    una nota "Sistema" en el log del deal.
  - **Abierto:** la cortesía (ADR 0071 p10). Deuda chica: `tests/142-nuevas-*.ts` (dependen del `beforeEach` del test
    que los importa). Una base local que aplicó la 0058 vieja tiene deals "Registrado con Re-agenda": `docker compose
    down -v && npm run db:local` la rehace.
  - 🩸 **El primer deploy falló** (`0b9d422`): un componente cliente importaba un valor de un modulo que carga la base
    y el build de Vercel no encontro `fs`. Produccion sirvio el codigo viejo contra la 0058 ~5 min (2:33 a 2:38). Arreglado
    en `d08760a` con props, `next build` local en verde, deploy Ready y aliaseado. Regla nueva en AGENTS.md (Conventions).
    Tres tests más con literales viejos los cazó el CI (`b0b8d32`); **CI de `b0b8d32` verde con la suite completa**.
  - **Para retomar:** desarrollo pone el tag del checkpoint sobre `b0b8d32` (o la punta verde que lo incluya) y marca el 142
    en el tracker; el archivo del ticket ya está en `done` con su cierre. Después 143, 128, 118 y la cola 092 → 102.
- **2026-10-02 (desarrollo, sesión del 142): esquema y migración 0058 de las etapas de 30X en rama, brief de Codex listo.**
  - **Hecho:** rama `142-etapas-30x` (worktree `.claude/worktrees/142`), commit `fe64ded`: `schema.ts` + migración
    0058 reescrita a mano y probada en PGlite (11 casos). **Sin aplicar en producción.** Brief de la tanda 1 en
    `docs/tasks/142-brief-codex-tanda-1.md`; **no se despachó** (usage).
  - **Decidido (desarrollo):** `ganado_parcial`/`ganado_completo`; área declarada en Atendido al 143; 142 en tres tandas de
    Codex (motor → consumidores → UI de preguntas). Detalle en el ticket 142.
  - **Abierto:** cómo entra una cortesía a ganado sin abono (ADR 0071 p10). No bloquea la tanda 1.
  - **Para retomar:** despachar la tanda 1 con `/delegate` usando el brief tal cual (el worktree ya existe; correr
    `codex-busy.sh` antes), evaluar, y escribir las tandas 2 y 3.
- **2026-10-01 (desarrollo, sesión 69): 132 en producción; el closer escribirá el descuento (enmienda del ADR 0065).**
  - **Hecho:** 132 en `main` (`27583bb`). Migración 0053 (`deals.valor_vendido_usd`, CHECK >= 0) aplicada en
    producción con ok de desarrollo. `saldo.ts` lee el valor vendido (siempre USD; `sin_valor_vendido`); el motor lo
    exige en toda flecha a Abonado/Completo (históricos exentos); el abono se rechaza sin valor; Editar deal no
    lo baja de lo abonado (mensaje con las dos cifras) ni lo toca en Completo; un 0 se guarda `null`.
    **Compromiso Verbal (T4, T12, T25) ya no pide producto** (desarrollo) y el requisito `producto` desapareció del motor.
    Codex implementó; suite [n] en verde, build limpia, recorrido en `dev:local` (Compromiso Verbal sin producto,
    abono bloqueado sin valor, 797 − 500 = 297 y paso solo a Abonado, bajar a 400 rechazado; consola limpia).
  - **Decidido (desarrollo):** valor vendido = precio al que se cerró; lo pagado = suma de abonos (ya son actividad).
    Pero el closer no teclea el valor: teclea el **descuento** y el motor congela `valor = precio de la cohorte −
    descuento`. Enmienda en el ADR 0065; se construye en el **134**. Confirmado por desarrollo: sin cohorte o cohorte
    sin precio, no se vende.
  - 🩸 **Codex corre solo los tests que toca:** 12 fallaron en 6 archivos que armaban el saldo con producto. La
    suite completa la corre siempre la sesión principal antes del merge.
  - **Abierto:** un deal en Abonado cuyo valor se edita hasta igualar lo abonado queda con saldo 0 sin pasar a
    Completo (solo un abono lo dispara). Cortesía (QM-12). `insumo-fuera-del-repo` recortado (`fe7b026`),
    sigue en el historial de git.
  - **133 hecho el mismo día** (`3101c80`): 0054 en producción (`comision_porcentaje` en programs y deals,
    CHECK 0-100). `moverEtapa` copia el % del programa al entrar a venta si el deal no tenía; `comisionesPorCloser`
    suma los mismos deals que la columna de cierres; ventas sin % o sin valor van aparte ("N sin % o sin valor").
    Recorrido local: 10,04 guardado; venta nueva de [n] = [monto]; programa a [%] y la venta sigue en 100,40.
    **Falta:** cargar 10,04 (ComunicArte) y 6,67 (Tactical) en producción desde `/ajustes/programas`, y la
    migración que quita `programs.comision_por_venta_usd` (el código ya no la lee). Un closer cuyas ventas son
    todas sin % muestra "USD 0,00 · N sin %": se lee bien con la nota, pero se puede pulir a "—".
  - **0055 aplicada** (código primero, después la migración): `comision_por_venta_usd` ya no existe. Un closer
    sin ninguna venta con % muestra "—", no USD 0. Desarrollo cargó 10,04 y 6,67.
  - **134 hecho** (`295cdaa`, 0056 en producción): el ticket sale de la cohorte, el closer teclea el descuento y
    el motor congela `valor_vendido_usd`; el primer abono congela con descuento 0; todo deal nace en la cohorte
    activa; `cambiarCohorte` sirve para cualquier deal; cambiar el descuento de una venta (también Completo) exige
    motivo, deja nota y reconcilia Abonado/Completo; `productos` fuera del código y de la base. 🩸 El SQL de
    drizzle borraba la tabla con CASCADE y después sus FK (habría fallado): reescrito, columnas primero.
  - **Datos (con ok de desarrollo):** varios deals sin cohorte → C2 (script con rastro y nota); desarrollo creó las C3 y 214
    deals vivos (ninguno con abonos) pasaron a la C3 por `cambiarCohorte` con motivo. Ojo: la C3 de ComunicArte
    tiene inicio de ventas el 22-oct estando activa el 1-oct; confirmar con desarrollo.
  - **TRM retirada (desarrollo):** fuera del formulario, del catálogo y del esquema de cohortes; las tarjetas de
    cohorte muestran "ventas inicio → fin · clases". **La migración 0057 (DROP `cohorts.trm_cohorte`) está
    commiteada pero NO aplicada:** aplicarla cuando Vercel sirva este commit (la columna tiene default 4000, así
    que dejarla un rato no rompe nada). Lint, typecheck y build limpios; la suite local no terminó (ver abajo) y
    la valida el CI de este push. Desarrollo corrigió la fecha de inicio de ventas de la C3 de ComunicArte.
  - 🩸 **La suite completa local ya no es sostenible:** se cortó 3 veces a los 480 s. Causa medida: la Mac con
    16,5 GB de swap de 17,4 (7 días sin reiniciar) más ~92 archivos que levantan PGlite y aplican las 57
    migraciones cada uno. Desarrollo: *"NO SE PUEDEN CORRER MÁS FULL SUITES"*. Desde ahora: local solo los archivos
    del cambio; la suite completa la corre el CI. Propuesta abierta (ticket por crear): volcado migrado UNA vez
    por corrida en `globalSetup` (hoy es una vez por archivo, ~850 ms × 92), `vitest --changed` como bucle local
    y CI también en ramas.
  - **Arreglo del CI empujado** (`3fd1340`): el fixture del test de concurrencia ahora le da al deal su valor
    vendido ([n]); la reja del sobrepago no se tocó. Lo verifica el CI (en local no hay Postgres prendido).
    Si sale rojo, es la primera tarea. La regla nueva de tests quedó en `AGENTS.md` (Feedback loops).
  - 🔴 **CI EN ROJO desde el 132** (todo `main` desde las 18:47 del 1-oct): falla SOLO
    `tests/abonos-concurrencia-postgres.test.ts` ("dos conexiones abonan 600 sobre un saldo de 600", espera un
    abono y entran 0). Ese test corre solo con `DATABASE_URL_PRUEBA_POSTGRES` (en local se salta, por eso nadie lo
    vio): su fixture no le da valor vendido ni cohorte con precio al deal, y desde el 132/134 el abono se
    rechaza. Casi seguro es el fixture, no la reja; arreglarlo PRIMERO y correr ese archivo contra la base de
    Docker (`DATABASE_URL_PRUEBA_POSTGRES` apuntando a ella), no la suite.
  - **Siguiente (NC1):** CI en verde (arriba); aplicar la 0057; 135 (Atendido sin Grain) y 139 (ficha por bloques).

- **2026-10-01 (desarrollo B, sesión 68): recorridos de 072 y 117, plantilla de PR, 126 parte A y 088.**
  - **072:** recorrido con clics en la base local: los filtros cuadran con la base, separar y confirmar, selector de
    fecha, claro/oscuro, consola, ningún correo en una URL. Falta 390 px en vivo (la ventana maximizada no se achica y
    los popups están bloqueados). Dos duplicados sembrados SOLO en la base local (tokens `recorrido-072-*`).
  - **117, recorrido de Estados de llegada** (`bdaa392`): un valor con fila INACTIVA ofrecía "Crear Estado" y chocaba
    con el índice; ahora la consulta trae `inactivoId` (misma llave) y la pantalla ofrece Reactivar. El formulario
    quedaba bajo el encabezado fijo: `md:scroll-mt-28`, también en Canales.
  - **Plantilla de PR** al día con la tabla de Contratos del 1-oct (`06aead6`).
  - **126 parte A** (`66e4472`): `embudoDelFormulario` y su tarjeta en el dashboard. Llegó al Calendly = agendó o
    `lead_quality` High (ADR 0069), NO la variable `estado`; `analytics.md` §6 actualizado. La parte B espera la
    migración del token de Typeform.
  - **088 done** (`4ff4f79`): reagrupa la serie de `pautaInterina` por canal, con área y tasa; no puede discrepar de
    la tarjeta del 093.
  - 🩸 Con la pestaña de Chrome oculta, el scroll suave no corre y las capturas se cuelgan: medir con `javascript`,
    no es un bug. Y la suite con `dev:local` y Chrome abiertos pasa de 480 s: cerrarlos antes de `npm test`.
  - ⚠️ 126A y 088 son de pauta y se hicieron antes de ver el orden nuevo de desarrollo (NC1-NC3 primero). No tocan etapas
    ni dinero.
  - **Siguiente:** la lista de desarrollo B de arriba (NC1): 072 a 390 px, reproceso del 117 con ok de desarrollo, manual de
    gestión comercial (QD-8).
- **2026-10-01 (desarrollo, sesión 67): QD contestadas y paso 6 hecho; el orden pasa a NC1, NC2 y NC3.**
  - **Contestado (desarrollo, en nombre del equipo comercial):** QD-1 a QD-12, tabla en `comercial.md` §7.0. Lo
    que cambia el plan: las etapas se definen como en `insumos/hubspot-30x-workflow.md` §3; Pendiente
    Re-agenda, Seguimiento y Próxima Cohorte son **estados dentro del deal**, no etapas (gerencia); las
    etiquetas de 30X no se usan, solo Lead Value y Lead Quality (el 143 se encoge); toda obligatoria vacía
    es alerta roja (un nivel); comisión [%] ComunicArte y [%] Tactical (dato del 133); alertas a 5
    hábiles configurables; "corte" es Cohorte (el vocabulario ya decía evitar "corte"); el manual de
    gestión comercial lo escribe **desarrollo B**; la configuración de la app (programas, precios, cohortes) la
    hacen los usuarios por rol, y al final va un **manual de uso por rol** enlazado en el CRM (ticket **149**,
    nuevo, E9); el nivel de contacto sale de la actividad y vive en el hub del closer (071, 075).
  - **Paso 6 hecho:** `plan-reparto.md` §4 con las etapas **NC1** (dinero), **NC2** (etapas de 30X, 078 y el
    corte, que se muda de E5) y **NC3** (dashboard comercial = v1 comercial); E6 cierra con los cabos del
    117; 118 pasa a NC2, 119/120/102 a E7, 082 a NC3. `plan.md` §5 apunta ahí. Tracker: paso 6 done, paso 3
    en curso, 142/143/147 con sus bloqueos nuevos (QM-10, QD-8, QM-11), 149 agregado.
  - **Abierto (de desarrollo):** QM-10 (cómo se modela un estado dentro del deal; bloquea el 142), QM-12
    (cortesía: deal al 100% de descuento o estudiante sin deal; las dos chocan con el ADR 0065 y el 0037;
    recomendado: deal con valor 0 y marca de cortesía), QM-11 (qué métricas llevan alerta), confirmar el
    destino de la QD-2 (propuesta: descartados y setteo a En gestión, cerrados a Ganado según saldo; los
    descartados se intentan recuperar con un masivo de Kapso, fuera del CRM), si el 140 pasa a desarrollo B, y
    GC-17 con 2 o 3 closers.
  - ⚠️ **Sin revisar:** el commit `32ce4d1` metió `insumo-fuera-del-repo`, que según la sesión 62
    traía otra reunión con datos personales (salario, inversiones). Revisarlo y recortarlo; si es sensible,
    un commit nuevo no lo saca del historial.
  - **Siguiente:** `/delegate` del 132 (`high`, migración).

- **2026-10-01 (desarrollo B, sesión 66): 138 y 141 en producción; el 140 es de desarrollo.**
  - **Hecho:** 138 (gráfica deals creados contra agendas, acumulado por hábil A contra B; métricas
    `deals_creados` y `agendas_creadas` en el 137) y 141 (filtros de fecha en Deals y Leads con el selector en modo
    solo A). Sin migraciones. Empujados: `335ef79` y `45cb2b0`. Revisó un subagente de Claude (Codex sin cuota) y
    sus hallazgos se aplicaron; recorrido con clics reales en `dev:local`.
  - **Definiciones nuevas, una sola vez:** deal creado = fecha del envío de origen o su alta
    (`fechaAnclaDealCreado`); agenda creada = `calls.created_at` (`fechaAnclaAgendaCreada`, también Pauta); cierre
    = primera entrada a Abonado/Completo/Cierre Perdido tras la última reapertura (`cerradosEn`, en memoria: el
    guardián de vigencia no lee subconsultas con alias); última actividad en `lib/queries/ultima-actividad.ts`
    (Inbox y lista; la lista ignora citas futuras).
  - 🩸 **Dos bugs que solo salieron en el navegador:** la tabla `sr-only` de `SeriesLineales` desbordaba la página
    (una `<table>` no respeta `width:1px`; va dentro de un `div`) y un `<title>` de SVG con varios nodos rompía la
    hidratación de React 19 (un solo string).
  - **Herramientas:** `TaskStop` sobre `npm run dev:local` deja huérfano a `next` (matar el árbol con
    `taskkill /T`); el computer tool de Chrome mide en el marco de la captura, no del viewport.
  - **Siguiente:** la lista "LO QUE LE FALTA A desarrollo B" en el carril de arriba; empezar por el 072.
- **2026-10-01 (desarrollo, sesión 65): Dapta de punta a punta; 130 cerrado; ADR 0068 y 0069.**
  - **Hecho:** la "migración ajena" ya la había resuelto desarrollo B (0051 y 0052 cuadran por hash y `created_at`). 130
    cerrado con seis envíos reales en ComunicArte (tabla en el ticket). 🩸 **Las UTM de Dapta se perdían todas**: el
    adaptador leía `utm.source` y Dapta manda `utm.utm_source` (y `utm.utm_id` nativo); el fixture sintético tenía la
    forma inventada y el contrato pasaba. Arreglado (`7d6c04d`), verificado en producción, y el contrato de
    proveedores ahora pasa un **cuerpo REAL** de cada proveedor por la ruta real y exige en la base todas las UTM y
    todos los campos intactos (`f435a66`, muerde). Firma falsa contra producción: 401 y la base quieta. Deals de
    prueba anulados por `anularDeal` con motivo.
  - **Typeform de ComunicArte (con ok de desarrollo):** la única regla que aún mandaba `descartado` (inversión "No") manda
    `setteo_no_calificado`. `descartado` apagado en `estados_llegada` de los tres programas (por el molde, con rastro).
  - **Decidido (desarrollo):** **ADR 0068** (A11): el link de captación sale de la fuente, una principal por programa;
    `programs.form_url` se retira en dos pasos; se construye en el 092 (enmendado). **ADR 0069:** el formulario deja de
    mandar `estado`; manda agenda, calidad y valor, y el CRM enruta con la regla de 30X (parcial sin calidad →
    Potencial, Low/Mid → Registrado, High → Calificado, agendó → Agendado); el puntaje es UN estándar para todo
    formulario (`docs/dapta/README.md`). Se construye con las etapas de 30X (lote 2), no antes.
  - 🧪 **Dapta:** el `label` del outcome es a la vez el título de la pantalla final y lo que manda el webhook; por eso
    los redirects. `data.agenda` llega como `"booked"`. La completa puede llegar antes que la parcial.
  - **Pendiente:** (1) desarrollo manda el mensaje a Dapta (token de solo lectura, `inviteeUri` y el `id` del outcome); con
    el `id`, cambiar el generador para que el título sea texto normal y quitar los redirects; hasta entonces no se
    reparte el link de Dapta. (2) Memorable sin Calendly: recomendado despublicar hasta configurarlo (link en el
    generador, token en `/ajustes/programas`, Calendly en Dapta, webhook 096, activar). (3) Construir el ADR 0069 con
    el lote 2. (4) El 092 con el ADR 0068.

- **2026-10-01 (desarrollo B, sesión 64): el 117 en producción y dos 0050 a la vez; después 136 y 137.**
  - **Qué pasó:** desarrollo aplicó su 0050 (130/131) minutos antes que la del 117, que también se llamaba 0050. Las dos
    quedaron aplicadas (filas 51 y 52) y no se pisan. La del 117 se renumeró a **0051** con el SQL byte a byte (mismo
    hash) y un `when` nuevo; la fila 52 de `drizzle.__drizzle_migrations` se alineó a ese `when` con el ok de desarrollo B.
    Es la "migración ajena" que anotó desarrollo en la sesión 61: resuelta.
  - 🩸 **Choque de lógica entre 117 y 130, cazado por la matriz del webhook:** la plantilla del programa (títulos de
    Typeform, la siembra del 117) vale para TODAS sus fuentes y pisaba la llave fija `email` de Dapta: ningún envío
    de Dapta de ComunicArte habría tenido lead, sin error. Ahora el adaptador de Dapta busca lo configurado y cae a
    sus llaves fijas; exigir el correo configurado es por proveedor (`correoPorDefecto` en `proveedores.ts`). El
    guardián B4 nombra a `adaptador-dapta.ts` como excepción. Test en `tests/adaptador-dapta.test.ts`.
  - **Ventana revisada:** entre la plantilla (04:42 UTC) y el deploy (14:05 UTC) no llegó ningún envío real de Dapta
    (solo las 4 pruebas, anteriores) y Typeform ingirió varios sobres sin error.
  - 🧪 **Antes de `db:migrate`, `git fetch` y mirar el journal de `origin/main`**, no solo el local: el choque pasó
    porque los dos aplicamos con minutos de diferencia. Y el migrador de drizzle decide por `created_at` (el
    `when` del journal), no por nombre ni hash: una migración con `when` menor que la última aplicada se salta
    sin avisar.
  - **136 hecho** (`562fa09`, `9577160`): implementó Codex en un worktree y revisó Claude. El recorrido visual
    destapó que el disparador del atajo pintaba el valor crudo (`hoy`): Base UI necesita `items` en el `Select`.
  - **137 hecho** (`3bdb2ae`, `cbbd1fb`): Codex se quedó sin cuota a mitad (vuelve el 1-oct 2:28 pm); terminó
    Claude. 🩸 El test de los desgloses mordió un closer partido en dos por mayúsculas (`Ana` / `  ANA  `,
    ADR 0030): agrupar en memoria por el texto crudo repite el bug aunque el SQL agrupe bien. El recorrido destapó
    leads sin conectar, el aviso `nativeButton` de Base UI en botones-enlace, columnas desalineadas y etiquetas
    cortadas a 390 px. Pendientes nombrados en el ticket: la pantalla "todos" (095) y medir con [n] filas reales.
  - 🧪 **Worktree con `node_modules` enlazado (junction): los tests corren, Turbopack NO** (`build` y `dev`
    fallan con "Symlink ... points out of the filesystem root"). El recorrido y la build se hacen en el checkout
    principal tras hacer commit en la rama. Y **Next 16 deja UN solo `next dev` por carpeta**: había un
    `dev:local` huérfano del 30-sep en el 3000 (cadena `cmd /c "npx next dev"`); una `next build` en la misma
    carpeta le rompe la caché a un `dev` vivo.
  - **Base local recreada** (`docker compose down -v` + `npm run db:local`): tenía la del 117 con su número viejo y
    quería re-aplicarla. Quien tenga una base de Docker de antes del 1-oct, igual.

- **2026-10-01 (desarrollo, sesión 63): pasos 4 y 5 del lote 1 del norte comercial hechos.**
  - **Decidido (desarrollo, `/grill-with-docs`):** ADR **0065**: valor vendido por deal en USD, `null` en la base y 0
    en la pantalla, obligatorio (> 0) al entrar a Abonado o Completo, editable con rastro y nunca por debajo de
    lo abonado; **ticket base = `cohorts.precio_usd`** (QM-2 cerrada: la C1 de ComunicArte fue 697 y la C2
    797); `productos` se retira (parte de los deals lo usan); comisión = % del valor vendido, **congelado en el
    deal** al entrar a venta. ADR **0066**: Atendido sin Grain se acepta, cuenta como show, alarma derivada
    sin excepción. ADR **0067**: número y % siempre, periodo A contra B al mismo día hábil con atajos, toda
    cifra abre primero un resumen y, si se confirma, la lista paginada; en "todos", partida por programa.
  - **Abierto:** los deals históricos del 078 en venta se llenan con el ticket de su cohorte; si quedan
    marcados como estimados se decide con el equipo comercial al aplicar la migración.
  - **Tickets:** enmendados 017, 044, 058, 060, 062, 072, 074, 089, 095, 128; nuevos 132 a 141 (lote 1, orden
    en el tracker) y 142 a 148 (lote 2, `bloqueado`). Vocabulario en `overview.md` §11.
  - **Siguiente:** implementar desde otras sesiones, una por ticket, empezando por el 132 (desarrollo, 1-oct: no se
    implementa en esta sesión; un intento con Codex se canceló sin escribir nada).
    `docs/insumos/*.md` sigue sin commitear a propósito (recortar el de gerencia antes).

- **2026-10-01 (desarrollo, sesión 62): paso 2 del norte comercial hecho; los pasos 3 a 5 se parten en dos lotes.**
  - **Hecho:** HubSpot de 30X leído con 11 pantallazos de desarrollo (Claude in Chrome no respondió en ninguno de los
    dos Chrome). `comercial.md` §4 lleno (11 etapas, probabilidad, conteos, la nuestra más cercana) y §9 nuevo:
    tablero de Deals, etiquetas, ficha del deal, filtros relativos, Leads, Productos, el inventario de las 18
    gráficas de "Gestión comercial" con su mejora y la propuesta de 4 secciones (Pulso, Operación comercial,
    Dinero, Pauta y origen). Preguntas nuevas QD-8 a QD-12 y QM-9. Tracker y tarea de Notion marcados.
  - **Decidido (desarrollo):** QM-1, un ticket base por programa; descuentos y pagos en cada deal. Se pueden crear deals
    a mano. Los pasos 3 a 5 van en dos **lotes** por dependencia (`comercial.md` §8): el lote 1 no espera a gerencia;
    el lote 2 (las etapas y lo que espera otra respuesta) va cuando lleguen. **"Lote" y no "carril" a propósito:**
    carril es por persona (`plan-reparto.md` §2) y cada lote se reparte con esos carriles.
  - **Pendiente:** mandarle a gerencia QD-1 a QD-12 en un solo mensaje (lo manda desarrollo). Arrancar el lote 1: ADR de
    valor vendido y comisión, Atendido sin Grain y reglas de pantalla; tickets; implementa Codex. Los 11
    pantallazos NO van al repo (datos personales de clientes de 30X); viven en el scratchpad de la sesión y se
    pierden si desarrollo no los guarda. `insumo-fuera-del-repo` y `reu-pauta.md` quedaron sin commitear: el
    de gerencia trae otra reunión (entrevista con salario, inversiones personales); recortarlo antes de commitear.

- **2026-09-30 (desarrollo, sesión 61): Dapta Forms entra al CRM por un contrato estándar; 131 cerrado, 130 en código.**
  - **Hecho:** `lib/ingesta/proveedores.ts`, el registro de proveedores (firma + adaptador; la ruta y el reproceso
    lo consultan), `lib/ingesta/adaptador-dapta.ts` y `tests/contrato-proveedores.test.ts` (mismas reglas para todo
    proveedor; muerde, comprobado). Migración 0050 (`dapta` en el enum, sin el índice de una fuente activa)
    aplicada; código en producción (`9374bc8`). Implementó Codex; dos bugs suyos los cazaron los tests reales:
    el defecto de la HOJA en `mapeoWebhookDesdeFuente` pisaba el `email` de Dapta (ningún lead se creaba) y
    `visit` con página `null` botaba el envío. Memorable creado (inactivo) y fuentes Dapta inactivas en
    ComunicArte y Memorable (ids en `docs/dapta/README.md`). Los dos borradores de Dapta re-subidos.
  - **Decidido (desarrollo):** `lead_quality` en el outcome; la cita la cuelga el webhook de Calendly, no se busca por
    hora; value = texto; varios formularios activos son permanentes (el link de captación queda como A11); A9
    cerrada: el webhook alcanza, se le pide a Dapta un token de servicio de solo lectura y el `inviteeUri`
    (borrador del mensaje en la sesión; lo manda desarrollo). **No se publica Dapta antes del 117.**
  - 🩸 **Alguien aplicó en producción una migración que no está en ningún repo** (fila 52, hash `28fc7b38…`,
    `when` 1790790430487, entre la 0049 y la 0050). Casi seguro es la del 117 (desarrollo B): su archivo también se
    llamará `0050_…` y chocará con la nuestra en el journal al integrar. Renumerarla a 0051 sin re-aplicarla.
  - **Después (misma sesión):** el botón "enviar prueba" de Dapta manda un parcial real firmado con
    `sample@example.com`; habría creado un lead falso en producción. `esEntregaDePrueba` lo rechaza (200, sobre
    con error, sin lead) y `tests/webhook-matriz.test.ts` lo cubre (muerde). Desarrollo genera el secreto en
    `/ajustes/fuentes` el 30-sep, deja las dos fuentes Dapta activas con mapeo vacío y manda las dos pruebas:
    firma buena y 200, sobre con el error de prueba, cero envíos y cero leads. Es el primer payload real de
    Dapta (`tests/fixtures/dapta-prueba-real.json`) y pasó el schema del adaptador.
  - ⚠️ **desarrollo publicó los dos formularios el 30-sep con los placeholders puestos** (Calendly y redirects; ver
    `docs/dapta/README.md`). Las pruebas con el form publicado también se rechazaron bien. No compartir los
    links hasta reemplazarlos y tener el 117.
  - **Cierre de la sesión (30-sep, tarde):** desarrollo conectó Calendly en Dapta y publicó ComunicArte con el Calendly
    real (`eventoscomunicarte-info/postulacion-comunicarte`, verificado en vivo). El CRM no guarda el link de
    Calendly: usa el token y el webhook (`docs/operations.md` §2.1, la guía nueva de configurar un programa).
  - **Pendiente, en orden:** (1) **117** (sin él, un calificado de Dapta entra sin deal); (2) los redirects finales
    de los dos formularios siguen en `example.com/REEMPLAZAR-*` (decisión de desarrollo: páginas de gracias propias o
    pedirle a Dapta mostrar el mensaje sin la etiqueta del outcome); (3) **Memorable publicado sin Calendly**:
    despublicar o conseguir su Calendly y token; (4) mandar el mensaje a Dapta (token de solo lectura e
    `inviteeUri`); (5) avisar a desarrollo B de la migración ajena en producción; (6) después del 117, los envíos reales
    del ticket 130; (7) A11 (de dónde sale el link de captación con varios formularios).


- **2026-09-30 (desarrollo, sesión 60): reunión con Gerencia; el norte comercial pasa a ser la prioridad.**
  - **Qué pasó:** gerencia y operaciones pidieron llevar la operación al modelo de 30X (etapas, etiquetas y propiedades
    del HubSpot de 30X) y tomar el dashboard "Gestión Comercial" de 30X como referencia, más flexible. Desarrollo: es
    **fuente de verdad** y es la **prioridad**. Granola `d0eae6e8-64fd-4a87-83f4-57770f03b64f`; su resumen se
    equivoca en dos cosas (dice "HubSpot" por el CRM de Retia, y que el valor *base* es 0 cuando es el valor
    *vendido*). Fuente principal: el transcript que pegó desarrollo.
  - **Hecho:** `docs/comercial.md`, el inventario punto por punto (GC-01 a GC-53), lo que reabre (R-1 a R-12),
    las metas como las explicó gerencia con las cuentas (§5) y las preguntas QD-1 a QD-7 (gerencia) y QM-1 a QM-8
    (desarrollo). Punteros en `AGENTS.md`, `plan.md` §4.5, §5 y §7 (bloque G), `plan-reparto.md` y el tracker
    (sección "Norte comercial", arriba de todo). Tarea en Notion con prioridad 1. Ningún ADR ni ticket tocado.
  - **Decidido (desarrollo):** prioridad del norte comercial; el `--aplicar` del 078 espera a las etapas nuevas (el 117
    sigue, porque corrige el bug vivo de Tactical y su columna de etapa se traduce con `deals.etapa`).
  - 🧪 **Tres precios conviven** y la reunión pide uno solo como "ticket base": `programs.ticket_usd`,
    `cohorts.precio_usd` y `productos.precio_usd` (QM-2). Y la comisión de hoy son montos fijos (80 CA, 100 TI):
    en porcentaje son 10,04% y 6,67% (QD-5).
  - **Pendiente:** el paso 2 (leer el HubSpot de 30X, solo lectura) y avisarle a desarrollo B lo del 078.

- **2026-09-30 (desarrollo, sesión 59): los formularios pasan a Dapta Forms; tickets 130 y 131, ADR 0064.**
  - **Hecho:** se leyeron por API los dos Typeform y se replicó su lógica en Dapta: el formulario de **ComunicArte**
    (workspace "Eventos ComunicArte SAS") y el de **Memorable en Instagram & TikTok**, programa nuevo (ticket USD
    [n], rangos de ingreso de Tactical). Los dos quedaron en borrador. Los genera `docs/dapta/generar-base.mjs`
    y se verificaron contra el motor de Dapta: 216 combinaciones por programa, cero diferencias con su Typeform.
    Cómo está armado y cómo se sube: `docs/dapta/README.md`.
  - **Decidido (desarrollo):** un programa puede tener varios formularios activos a la vez (ADR 0064, enmienda el 0039
    punto 2), para migrar de proveedor sin perder envíos. Se construye en el **131**. El adaptador es el **130**.
  - **Hoy no se rompe nada:** un POST de Dapta recibe 404 (la ruta solo acepta `proveedor = 'typeform'`). El
    riesgo es perder envíos si alguien publica un formulario de Dapta y conecta su webhook antes del 130.
  - 🧪 **La API de Dapta no acepta API key**, solo la sesión del usuario logueado (el token vive en una cookie
    httpOnly del lado de su servidor). Para subir un formulario: crearlo vacío en la interfaz y hacer POST desde
    esa misma pestaña a `/admin/forms/<id>/flush` (la ruta con la que guarda su editor). El CRM no puede llamar
    esa API: A9 en `docs/plan.md` §7.
  - 🧪 **Diferencias del payload que ya están en el 130:** la firma va en hex y no en base64; las respuestas
    llegan por key del paso y no por título; el estado viene en `submission.outcome` como
    `estado|lead_value`; la agenda trae la **hora** de la cita y no el link (la regla del 052 no aplica
    tal cual); con el anti-spam prendido Dapta no manda el parcial.
  - **Pendiente:** las decisiones del 130 y del 131 (A10); el Calendly y las URLs de gracias de cada formulario;
    y las pruebas con envíos reales cuando el 130 esté en producción. Memorable todavía no existe como programa
    en el CRM.

- **2026-09-30 (desarrollo, sesión 58): 089 cerrado.** Implementó Codex y revisó Claude; detalle en la nota de cierre del
  ticket. 🧪 El guardián de vigencia marca cualquier subconsulta (`.as(...)`) como tabla desconocida: una consulta
  nueva sobre `deals`, `calls` o `abonos` no lee desde una subconsulta; se piden por separado y se unen en memoria
  (así quedó `ventasConDiaEn` al lado de `vendidosEn`). `tests/paginas.test.ts` simula cada consulta que llama una
  página: una consulta nueva en una página necesita su `vi.mock` ahí, o esos tests piden `DATABASE_URL`.

- **2026-09-30 (desarrollo, sesión 57): 121 cerrado y 089 acotado.**
  - **121:** lo implementó Codex en segundo plano; Claude revisó y corrigió tres cosas que el brief no cubría:
    (1) la validación del área estaba copiada en tres lugares y quedó en `exigirAreaActiva`; (2) el catálogo de
    áreas no contaba `deals.area_declarada_id` como referencia, así que borrar un área usada solo por deals
    habría chocado con la FK en vez de desactivarla; (3) la burbuja filtraba por `deals.created_at` y ahora usa
    `vendidosEn`, la misma venta del dashboard. Detalle en la nota de cierre del ticket.
  - 🩸 **Choque de número de migración:** mientras Codex trabajaba, el 116 de desarrollo B tomó y aplicó la 0048. La
    del 121 se regeneró como 0049 sobre `origin/main` (rama nueva, cherry-pick del código, `db:generate` de
    nuevo). Dos 0048 distintas en journals distintos no se reconcilian: el merge rompe el journal y el
    snapshot. **Antes de aplicar una migración, `git fetch` y comparar el conteo de
    `drizzle.__drizzle_migrations` con el journal.**
  - **Transacción colgada:** a las 11:26 había una `idle in transaction` de 33+ min con escrituras en `deals`,
    `calls`, `abonos` y `change_log`: el ensayo del 078 (40 min en una sola transacción, ver la entrada de
    abajo). Se esperó a que cerrara antes de aplicar la 0049.
  - 🧪 **El guardián de vigencia marca una tabla importada con alias** (`areas as tablaAreas`) dentro de un
    `.from()`: no la reconoce como tabla del esquema y la trata como posible anulable. Salida: leer por el molde
    del catálogo (lo que hace `exigirAreaActiva`) o usar el nombre del esquema sin alias.
  - **089 acotado con desarrollo:** la ventana "gratis" se cerró a medias porque el 064 ya escribió `dashboard.ts` con
    escalares. Queda el contrato de la serie y una consulta de hechos del embudo para que el 123, 124, 125 y 095
    se escriban encima; `dashboard.ts` migra cuando ellos lo toquen. Pasa a E6 y depende también del 085.

- **2026-09-30 (desarrollo B, sesión del 078): ensayo del 078 contra producción, solo ComunicArte; tres hallazgos antes
  de aplicar.** Sesión del 29-sep que armó el 078 de punta a punta (0042, escritor, extractor, importador) y lo
  mergeó; el detalle está en el ticket 078.
  - **Ensayo CA (se deshizo entero, templates del 29-sep):** varios deals creados, 23 ganados por el deal vivo, 13
    sin lead; varios abonos (5 sin deal); varias llamadas colgadas y **235 sueltas**; 466 rarezas. **Tardó 40 minutos en
    UNA transacción.** Tactical no terminó: Claude Code cortó el proceso por falta de memoria de la máquina (no
    es un fallo del script). Verificado después: nada migrado en producción y ninguna transacción colgada.
  - **Tres cosas que resolver ANTES de `--aplicar`:**
    1. **Las sueltas llenarían el Inbox:** `lib/queries/inbox.ts:203` lista toda llamada sin deal sin mirar el
       origen, así que ~varias llamadas de la hoja de CA (más las de TI) saldrían como sueltas por asignar.
       Propuesta: el Inbox muestra solo las de `origen = 'calendly'` (ADR 0049) y las de la hoja se ven como
       rareza. Es del carril de desarrollo (071): decidirlo con él.
    2. **parte de los estudiantes de CA sin producto:** no hay producto USD con su precio exacto (697, 397…); sin
       producto el deal no tiene saldo. Crear esos productos antes de aplicar (depende del precio de lista 797 o
       697, decisión pendiente de Gerencia en E5).
    3. **Rendimiento:** 40 min para CA y TI es casi el doble; `--aplicar` en una sola transacción dejaría bloqueos
       más de una hora con el webhook escribiendo. Como el importador es idempotente, `--aplicar` puede confirmar
       fila por fila (si se corta, se vuelve a correr); el ensayo sí necesita la transacción, pero hay que bajar
       las consultas por fila. Detalle menor: el reporte muestra la fecha del template en UTC (`generadoEn` con
       `slice(0,10)`), no la de Bogotá.
  - `SCRIPT_ACTOR_EMAIL` de desarrollo B quedó lleno en su `.env.local` (tenía una errata: `davola` → `davila`).

- **2026-09-30 (sesión 56, desarrollo B): 127, 116, "cohorte pasada" del 080 y los huérfanos de `test.mjs`.**
  - **127 (`87625fe`):** `lib/migracion/deshacer.ts` y `npm run migracion:deshacer`. Se niega si hay trabajo encima;
    lo detecta, entre otras cosas, por una fila de `change_log` de un registro migrado con otra hora que su alta (el
    alta escribe todo en una transacción). Guardián nuevo: solo ese módulo hace `.delete(` sobre deals, llamadas,
    abonos, actividades o historial. Probado en Docker con el template real de Tactical.
  - **080 (`9202161`):** el bloque "Cohorte pasada" es una celda combinada en la `x` de `Estudiantes Septiembre` de
    CA (filas 2 a 13); el extractor lo lee (`cohortePasadaDesde` en `scripts/migrar-gestion.ts`).
  - **`scripts/test.mjs` (`ffe5d6c`):** en Windows el corte mataba solo la shell y dejaba vivos los workers
    (31 procesos de ~500 MB). Ahora `taskkill /T` y barrido de huérfanos al arrancar, filtrado a `node.exe`
    (la PowerShell del barrido se mataba a sí misma).
  - **116 (`1b6186b`, `d12ba57`):** 0048 aplicada con el ok de desarrollo; relleno verificado ([n]/4.612 y 22/22).
    Costura con el 085: `utmsDelEnvio` leía `id` solo de `respuestas`. El guardián del 085 lleva como excepciones
    nombradas a los cuatro escritores de la ingesta.
  - 🩸 Ruido conocido de la suite: timeouts de ~20 s y fallos internos de PGlite ("invalid page", "relation does
    not exist" en un `beforeEach`); se re-corre el archivo solo. `change_log.campo` guarda el nombre de JS
    (`ownerUserId`). Un error de drizzle imprime los parámetros (correos): filtrar como `mensajeSinDatos`.

- **2026-09-30 (sesión 55, desarrollo): 085, el emparejador; 084 reemplazado y 087 cerrado.**
  - **084 reemplazado (desarrollo):** DP-25 lo dejó sin contenido. Sus dependientes se recolgaron: 085 y 092 de 101, 067
    de 120.
  - **Decisión de desarrollo:** el árbol de Meta (campaña, conjunto, anuncio) entra al emparejador como **dato**
    (`ArbolDePauta`), así el 085 no espera el token de Meta; el 120 solo conecta el cargador. Hasta entonces nada
    llega a N3 y todo `utm_id` sale como `anuncio_desconocido`.
  - **Código:** `lib/atribucion/emparejar.ts` (`emparejar` → `Traza`: canal, campaña, anuncio, contenido por
    formato, macros, avisos, nivel), `lib/atribucion/utm-del-envio.ts` (`utmsDelEnvio`, `columnasUtmDelEnvio`,
    `esMacro`). La vista interina de Pauta pasa por ahí sin cambiar su salida. Guardián en
    `tests/atribucion-emparejador.test.ts`. El comentario de `submissions.utmContent` en el esquema ya no dice
    "sin leer". Sin migración. 1.645 tests (con los de desarrollo B).
  - Implementó Codex en un worktree; su sandbox no deja correr `npm test` (`spawnSync ps EPERM` en el candado) y
    `next build` falla en un worktree con `node_modules` enlazado (Turbopack rechaza el symlink): la suite y el
    build se corren en el checkout principal.
  - **Medido en producción (lectura):** varios envíos de ComunicArte traen `utm_id` en `respuestas`, los recientes con
    el mismo id y como `facebook / cpc`; Tactical, 0. O-1 (campo oculto en Tactical) y O-2 (plantilla de Pauta)
    siguen pendientes; preguntar a Pauta si ese id es de anuncio o de campaña.
  - **Queda:** un envío que solo trae `utm_id` cae en N0 aunque su anuncio exista (revisar con el 123).
  - **087 cerrado sin código (desarrollo):** al tomarlo no había ningún CPL calculado ni gasto (`ad_spend` vacía). Se
    corrigieron los dos comentarios que decían "el CPL cuenta las del formulario", se enmendó el ADR 0044 punto
    5 y los dos tests del ticket pasan al 123 (anotado en su archivo). `leadsDelRango` sigue contando
    `entrada = 'formulario'` para la meta de leads por día: es cumplimiento, no costo (decisión de desarrollo).

- **2026-09-30 (sesión 54, desarrollo): 101, el catálogo de Canales, en producción.**
  - **Decisiones de desarrollo (ADR 0051 enmendado, ticket 101):** catálogo **global** (la convención UTM es la misma en
    todos los programas); `utm_source` nulo = **comodín** del medium (para `paid_social`, que Meta llena con
    `{{site_source_name}}`), el par exacto gana; medium obligatorio; comparación `lower(trim())` sin tocar el crudo;
    **formato** de content/term fijo en el código (`plantilla_pauta`, `meta_historico`, `closer`): dice en qué campo
    viene cada cosa, los valores se agrupan como llegan. El área se deriva al leer, así que corregir un canal
    reclasifica la historia. **Mapear canales es trabajo de Pauta:** con el 102 pasa a `manejaPauta` (enmienda en el
    ticket). PQ9: que Pauta mande por escrito cómo agrupa.
  - **Código:** `lib/catalogo/canales.ts`, `lib/atribucion/canal.ts` (`resolverCanal`),
    `lib/atribucion/pares-sin-clasificar.ts` (`clasificacionDeEnvios`: envíos por canal y pares sin canal),
    `/ajustes/canales`, `scripts/cargar-canales.ts`. Implementó Codex; Claude corrigió un test con `rejects` sin
    `await` (pasaba sin verificar) y las columnas pegadas de la tabla, y agregó el conteo por canal.
  - **Producción (ok de desarrollo):** 0047 aplicada (ref verificado, sin transacciones largas); 26 canales por el molde
    (130 filas de `change_log`). **varios envíos clasificados**; en 0 solo `paid_social` y `closer / referido`
    (esperado); sin canal, 5 de prueba de Tactical.
  - Recorrido en la base local (escritorio, 375 px, claro y oscuro, consola limpia): un closer rebota a su Inbox;
    crear desde un par, duplicado con otras mayúsculas (409), editar y desactivar funcionan.
  - 🩸 La base local de Docker era anterior a la 0045 (0 áreas): `db:local` no resiembra una base con datos. Se
    rehízo con `docker compose down -v && npm run db:local`.
  - Codex no puede escribir en `.git` desde su sandbox: el commit lo hace la sesión principal.
  - **Después del cierre:** áreas administrables en `/ajustes/canales` (crear, renombrar, desactivar), a pedido de
    desarrollo; 127 de desarrollo B marcado done en el tracker. Los niveles bajo el canal (campaña, anuncio, placement) no se
    descartan: son del 085 (emparejador), 120 (árbol y gasto de Meta), 123 (embudo y costos) y 125 (tab Campañas).

- **2026-09-29/30 (sesión 53, desarrollo B): costura 078/115, 080, 099, 062, 072 y el guion del corte.**
  - **078 (`8898ff1`):** el importador pasa `submissionOrigenId` (el envío más reciente del lead, o nulo) a
    `abrirDealHistorico`, que rechaza un envío de otro lead. La pregunta vive en `lib/ingesta/envio-de-origen.ts`.
    Ok de desarrollo B a desarrollo para tocar `regla-de-deals.ts` en el 115.
  - **080 (`2c0809f`):** decisiones caso por caso escritas en el ticket. La última llamada decide la etapa de un deal
    del Setteo (Show no → Pendiente Re-agenda; Show sí → Atendido; nunca Cierre Perdido: una categoría de pérdida
    queda como rareza `perdida_por_decidir`). `movidoDesde` a mano en el template para los "cohorte pasada".
    `/ajustes/migracion` lista las rarezas. `scripts/dev-local.ts` ahora usa `shell` en Windows (el spawn de `npx`
    fallaba con ENOENT); efecto secundario: al detenerlo, el `next dev` hijo sobrevive y hay que matarlo por puerto.
  - **099 (`2d7212c`):** tab Students; saldo de `saldosDeDeals` y vencido de `carteraVencida`, nada recalculado.
  - **062 (done):** decisión de desarrollo B, **monto fijo por venta** (no porcentaje). Migración renumerada a **0044**
    porque la 0043 de `main` era la del 115 de desarrollo; lleva `SET lock_timeout`. Aplicada con el ok de desarrollo; montos
    cargados por `editarPrograma` con actor `<correo-de-desarrollo-B>` (no el `SCRIPT_ACTOR_EMAIL` del `.env`
    compartido). 🩸 **Doble conteo de cierres corregido** (con el ok de desarrollo, código del 064): un deal que pasaba a
    Abonado un mes y a Completo el siguiente salía como venta en los dos, y la comisión se habría pagado dos veces.
  - **072 (`a0c9850`):** tab Leads y separar/confirmar. Decisiones: se mueven los envíos que traen ese correo exacto;
    409 si uno abrió un deal vigente; lo hace quien trabaja el programa. "Combinar redacciones" quedó fuera (ADR 0032
    retirado); canal/área/campaña/traído por, cuando exista su dato. Medido: 68 correos por revisar en producción.
  - **Guion del corte (`968532a`):** `operations.md` §12. Salió el **127** (deshacer por huella) como hueco.
  - 🩸 **La suite se colgó dos veces** (más de 17 min, el corte de 480 s de `scripts/test.mjs` no la cortó). Se
    mataron los workers de este repo y la tercera corrida terminó (5 timeouts que pasan solos). Si se repite, revisar
    `scripts/test.mjs`.
  - Pendiente: recorridos visuales de 080, 099 y 072 (la extensión de Chrome no estaba conectada); ensayo del 078
    contra producción; 127.

- **2026-09-29 (sesión 52, desarrollo): mapeo de la reunión con Pauta y parche del Typeform de Tactical.**
  - **Nuevo documento: `docs/analytics.md`** (complemento del plan): lo pedido y lo medido, decisiones DP-1 a
    DP-25, grid de 66 requisitos, modelo de datos, fórmulas y orden (ola 0 de configuración, ola 1 y ola 2).
    ADR **0061** (estados de llegada por tabla; **retira el 0054**), **0062** (el anuncio es la llave: plantilla
    de Pauta con macros, `utm_id`, gasto por la API de Meta, área declarada por el closer) y **0063** (métricas
    y objetivos). Tickets **116 a 126**; 25 tickets enmendados; `plan-reparto.md` E5 a E8 rehechas (el corte
    deja de frenar las etapas de código; desarrollo: *"lo antes posible, sin fechas"*).
  - 🩸 **Bug vivo encontrado midiendo:** el Typeform de Tactical perdió sus reglas de `estado` el 29-sep entre
    11:26 y 11:40 (Bogotá), en la edición que metió el scoring. El CRM solo sube a `con_calendly` desde
    `setteo_no_calificado`, así que **ningún envío de Tactical abrió deal entre las 11:40 y el parche** (23
    envíos hasta las 20:11, 9 con cita, que quedaron como llamadas sueltas). La hoja no se rompió: su Estado lo escribe el Apps Script.
  - ✅ **Parche en producción (ok de desarrollo), 29-sep ~20:19:** una regla en la lógica de "¿Estás dispuesto...?"
    del Typeform de Tactical (`GmPGBOf9`) pone `estado = setteo_no_calificado` a todos (`op: always`). PUT del
    form completo con respaldo previo en el scratchpad de la sesión; verificado que el form quedó idéntico más
    esa regla, webhook intacto y form público. **Confirmado con dos envíos reales** (20:30 y 20:35: abrieron
    su deal en Agendado). **Falta:** reprocesar los envíos con el 117.
  - Medido (solo lectura): `utm_content` y `utm_term` viven en `respuestas`, no en sus columnas; Pauta de Retia
    manda hoy `facebook / cpc` con conjunto en content y anuncio en term; varios envíos con `{{campaign.name}}`
    sin expandir; no hay `utm_id`; los Typeform no tienen ese campo oculto; el webhook no recibe parciales;
    Insights de Typeform: [%] (Tactical) y [%] (ComunicArte) de quienes ven el Calendly no agenda. **La C3 no
    existe en la base** y Tactical vende C3 desde el 30-sep (O-5 en `plan.md` §7).

- **2026-09-29 (sesión 51, desarrollo): 0041 en producción, mapeo Typeform y fix del resumen del lead.**
  - **0041 aplicada en producción** con `npm run db:migrate` (ref `<ref-del-proyecto>`, conexión directa 5432,
    SQL leído antes). Las cuatro columnas (`lead_quality`, `lead_value` en `submissions` y `leads`) existen, nullable.
  - **Mapeo puesto** en las dos fuentes webhook activas con `editarFuente` (queda en `change_log`):
    `{ puntaje: "score", leadQuality: "tag_lead_quality", leadValue: "lead_value" }`, más la `agenda` que ya tenían.
    Tactical `e3007c99-…`, ComunicArte `f919d215-…`.
  - 🩸 **Se perdían envíos por el orden del deploy:** el código nuevo llegó a Vercel antes que la migración y 2 envíos
    reales de Tactical (19:30 y 19:42 UTC) fallaron al insertar. Estaban íntegros en `sobres_crudos`; se
    reprocesaron con `reprocesarSobre` (ok de desarrollo) y quedaron `procesado`. Pendientes de reproceso: 0.
    **Regla para el futuro: una migración aditiva se aplica ANTES de mergear el código que la usa.**
  - 🩸 **Bug: los valores no llegaban a `leads.*`.** `resumirEnvios` sacaba `puntaje`, `leadQuality` y `leadValue`
    del envío con `calificacion`; un High que aún no agenda trae `estado` vacío, y el lead quedaba en NULL aunque
    el submission tuviera el valor. Ahora salen de `decideValores` (misma precedencia, filtrando envíos con al
    menos un valor); `calificacion` no cambia. 4 tests en `tests/ingesta-escritura.test.ts`. Implementó Kiro.
  - **Auditoría (agregados, desde 29-sep 17:20 UTC):** Tactical 6 submissions con `score`, `tag_lead_quality`,
    `hvm_points`, `hvm_tier` y `lead_value` en `respuestas` (6/6); ComunicArte 3 con `score` y 2 con las otras cuatro
    (el tercero es anterior a que desarrollo B editara ese form, 17:58 UTC). Ningún envío es posterior al mapeo todavía:
    los 7 anteriores tienen `lead_quality`/`lead_value` en NULL en `submissions`, y los 2 reprocesados los traen.
  - **Leads anteriores recalculados (29-sep, con ok de desarrollo):** los sobres crudos desde 17:20 UTC se pasaron por
    `ingerirEntradas` SIN la regla de deals (upsert por fuente y token, y resumen del lead recalculado). Resultado:
    Tactical 6/6 submissions y 6/6 leads con `lead_quality`, `lead_value` y `puntaje`; ComunicArte 3 leads con
    `puntaje` y 2 con calidad y valor (el tercero es anterior a la edición del form: queda sin valor, no Low).
    Distribución en leads: MUY ALTO VALOR 3 (High), ALTO VALOR 2, VALOR MEDIO 1, BAJO VALOR 2 (Low).
  - **Falta:** verificar con un envío NUEVO (posterior al mapeo) que promueva de punta a punta, y ver los tags en Deals.
  - Validación: typecheck, lint y build limpios; `npm test` [n] pasando y 1 omitido, sin timeouts.
  - `.env.example` ahora nombra los tokens de dev: un solo `TYPEFORM_TOKEN` (por cuenta; ve los dos forms, verificado solo con lecturas el 29-sep) y `CALENDLY_ACCESS_TOKEN_COMUNICARTE/TACTICAL` (uno por programa, los reales; las `CALENDLY_PAT_LOCAL_*` no se usan).
    Solo local; ningún código los lee. Cada dev los pega en su `.env.local`.

- **2026-09-29 (sesión 50, desarrollo): valores de Typeform en Deals.**
  - Se añadió la migración 0041 con `lead_quality` y `lead_value` en `submissions` y `leads`.
  - El adaptador acepta las llaves configurables `leadQuality` y `leadValue` del mapeo de cada fuente;
    guarda los textos que llegan de Typeform sin interpretar ni limitar sus valores.
  - El Kanban muestra ambos como tags y ofrece filtros dinámicos por programa, derivados de los valores
    existentes en deals vigentes. Un valor nuevo aparece sin cambio de código.
  - Pasaron typecheck, lint, build y las pruebas focalizadas de ingesta/Kanban (57 tests). La suite
    completa pasó 1.481 tests y 1 skipped; un hook de `tests/acciones-programas.test.ts` agotó 20s al
    crear la base, fallo de timeout/entorno no relacionado con estos cambios.
  - Los nombres exactos confirmados por Typeform son `score`, `tag_lead_quality` y `lead_value`.
    En cada fuente, el mapeo debe quedar como `{ puntaje: "score", leadQuality: "tag_lead_quality",
    leadValue: "lead_value" }`. `hvm_points` y `hvm_tier` no se promueven.
  - La migración 0041 todavía no pudo aplicarse a producción desde la sesión: `DATABASE_URL` está
    oculto como secreto en Vercel y `vercel env pull/run` bloquea secretos para agentes. El proyecto
    correcto fue verificado como `<equipo-de-vercel>/retia-metrics`; no se simuló la aplicación.
  - 071 y 098 quedan cerrados: recorrido visual funcional a 390 px realizado con consola, filtros,
    menús, diálogos, enlaces, estados vacíos y llamadas sueltas revisados.

_Estado actual del trabajo. Lo mas reciente arriba._

- **2026-09-29 (sesión 49, desarrollo): 096 cerrado y login local corregido.**
  - En producción, desde `/ajustes/usuarios`, se creó closer B (`<correo-de-closer-B>`) como closer
    con membresía en ComunicArte y Tactical. Se vinculó `<correo-de-closer-B>` para ComunicArte y
    `<correo-del-equipo-de-Tactical>` para Tactical; la pantalla confirmó ambos guardados.
  - El proveedor local de Auth.js se invocaba como `local`, aunque Credentials registra la ruta como
    `credentials`; `LOGIN_LOCAL_ID` ahora usa el id correcto. `dev-local.ts` aporta un `AUTH_SECRET` efímero
    cuando no hay uno configurado.
  - Recorrido local de Calls/Inbox: se abrió el resultado, se pegó Grain, se buscó y asignó una llamada
    suelta; el Inbox dejó de mostrarla como suelta y apareció ligada al deal.

- **2026-09-29 (sesión 48, desarrollo): 098 implementado, aún no cerrado.**
  - Nueva tab `/p/<programa>/calls` con filtros por closer, resultado y fecha, enlaces al deal/Calendly/Grain,
    pegar Grain, resultados del motor y llamadas sueltas con asignación a un deal.
  - La consulta mantiene las llamadas sueltas con `vigente(deals)` en el `LEFT JOIN`, y el selector de
    closer incluye usuarios que solo aparecen en llamadas sueltas.
  - Verificado: `npm test` (1.482 tests, 1 omitido), `npm run typecheck`, `npm run lint` y `npm run build`.
  - El recorrido quedó bloqueado inicialmente por `InvalidProvider`; el problema se corrigió en la sesión 49.
  - **096 pasó al carril de desarrollo** y quedó cerrado en la sesión 49; K1 y K2 quedaron resueltas.

- **2026-09-29 (sesión 46, desarrollo B): 096 en pausa, mapeo del 077, ADR 0059 propuesto para el 078.**
  - 096: sin acceso a Calendly, todo lo que queda pasa para después. Anotado en el ticket: las cuentas
    dueñas de cada organización (TI `<correo-de-creador-D>`, CA `<correo-de-ComunicArte>`), que no se
    vinculan a ninguna closer, y que closer B usa `<correo-de-closer-B>`. Por confirmar: el correo de
    Calendly de cada closer parece distinto del de su usuario.
  - 077: las 7 pestañas de gestión leídas (solo encabezados y conteos, nada personal) y su mapeo escrito en
    el ticket. Lo que salió: los encabezados corridos de CA confirmados (col J), varias llamadas de TI sin
    correo, estudiantes de Julio/Agosto sin fecha, 10 Parcial sin monto, plataformas fuera del catálogo
    (Binance, `Bootcamp`). Lectura de producción: **solo closer A es closer con cuenta**, y hay varios deals vivos.
  - ADR 0059 (propuesta, grill con desarrollo B): el deal histórico nace en su etapa (actor `migracion`), huella con
    índice único, gana el deal vivo, extractor → template (fuera de git, lleva datos personales) →
    importador con ensayo. El orden para construirlo está en el ticket 078.

- **2026-09-29 (desarrollo B, sesión aparte fuera del repo): los dos Typeform ya mandan score, calidad y VALOR
  del lead. PARA desarrollo: esto tiene que llegar al CRM y verse en cada lead.** Nada de esto tocó código del
  repo; todo se cambió en Typeform por la API (PUT del form completo) y se probó con envíos reales.
  - **Forms tocados** (ambos ya con webhook a producción, sin cambios en el webhook):
    - Tactical: "De Cero a Tactical Investor", form `GmPGBOf9`
      (https://postulacioness.typeform.com/to/GmPGBOf9), webhook
      `/api/webhooks/formularios/e3007c99-35cc-4f27-889e-1b07d6c720d1`. Última edición 2026-09-29 17:20 UTC.
    - Comunicarte: "Postulación Evento Comunicarte", form `nkMLdeh8`
      (https://metodocomunicarte.typeform.com/to/nkMLdeh8), webhook
      `/api/webhooks/formularios/f919d215-9212-4f1b-9719-fdb957ac7747`. Última edición 2026-09-29 17:58 UTC.
    - **Los envíos ANTERIORES a esas horas no traen las variables nuevas** (`tag_lead_quality`, `hvm_*`,
      `lead_value`; Comunicarte tampoco traía `score`). El CRM debe mostrarlos como "sin valor", NUNCA como
      BAJO VALOR ni Low por defecto.
  - **Variables que ahora llegan en `form_response.variables`** (las mismas 6 en los dos forms):

    | Variable | Tipo | Valores | Qué es |
    |---|---|---|---|
    | `score` | number | 0, -100, -200, -300… | Calidad. Arranca en 0; -100 por cada respuesta descalificadora. |
    | `tag_lead_quality` | text | `High` / `Low` | High = llegó a la llamada (Calendly). Low = descalificado. Ya NO existe `Medium`. |
    | `hvm_points` | number | 0 a 50 | Puntos de capacidad (ingreso + situación profesional). Base del valor. |
    | `hvm_tier` | text | `A+` / `A` / `B` / `C` | Tier por `hvm_points`: A+ ≥45, A 30–44, B 15–29, C <15. |
    | `lead_value` | text | `MUY ALTO VALOR` / `ALTO VALOR` / `VALOR MEDIO` / `BAJO VALOR` | **La etiqueta a mostrar en el lead.** Matriz tier × calidad (abajo). |
    | `estado` | text | `descartado` / `setteo_no_calificado` / `""` | Ya existía; NO se tocó (ver problemas abajo). |

    Ejemplo real de lo que manda Typeform (envío de prueba, Tactical, lead A+ calificado):
    `[{key:"score",type:"number",number:0},{key:"tag_lead_quality",type:"text",text:"High"},
    {key:"hvm_points",type:"number",number:50},{key:"hvm_tier",type:"text",text:"A+"},
    {key:"lead_value",type:"text",text:"MUY ALTO VALOR"},{key:"estado",type:"text",text:""}]`
  - **Reglas exactas (para que el CRM no tenga que adivinar nada; el CRM NO recalcula, decisión A8):**
    - **Calidad (`score` → `tag_lead_quality`)**: -100 por cada descalificador. Los mismos descalificadores
      mandan al ending "¡Perfecto! Estamos analizando tu aplicación" y los demás pasan a Calendly. El tag
      `High` se asigna al pasar por el bloque de Calendly (`score >= 0`); el default es `Low`. En la práctica:
      **High ⇔ agendó/llegó a Calendly, Low ⇔ descalificado.** Todo lead en Setteo que llegó por Calendly
      tiene score 0: el score es binario a propósito (decisión de desarrollo B: "todos los que llegan a llamada
      son High").
      - Tactical descalifica: ingreso "Menos de [monto] USD"; urgencia "No es prioridad"; inversión [monto]
        "No, en este momento no cuento con los recursos".
      - Comunicarte descalifica: ingreso "Menos de [monto] USD" o "[monto] - [monto] USD"; urgencia "No es
        prioridad"; inversión [monto] "No…". **Antes descalificaba también "Estudiante"; desarrollo B pidió
        quitarlo el 29-sep**: la situación profesional ya no descalifica en ningún form.
    - **Puntos de valor (`hvm_points`)** = ingreso + situación profesional (NO afecta la calidad):
      - Ingreso Tactical: <[monto] 0 · [monto]–3k 10 · [monto]–10k 20 · >[monto] 30.
      - Ingreso Comunicarte (mismas posiciones, otros rangos): <[monto] 0 · [monto]–[n] 10 · [monto]–[n] 20 · >[monto] 30.
      - Situación profesional (igual en los dos): Estudiante 0 · Desempleado 0 · Pensionado 10 ·
        0–5 años 10 · 5–15 años 20 · +15 años 20.
    - **Matriz `lead_value`** (tier × calidad). "ALTO VALOR" es la regla que desarrollo B trajo de una captura
      del CRM (con Medium pasado a Low); los otros tres nombres los confirmó él:

      | Tier | High (llamada) | Low (descalificado) |
      |---|---|---|
      | A+ | MUY ALTO VALOR | ALTO VALOR |
      | A | MUY ALTO VALOR | ALTO VALOR |
      | B | ALTO VALOR | VALOR MEDIO |
      | C | VALOR MEDIO | BAJO VALOR |

      Ojo: un descalificado puede ser ALTO VALOR (p. ej. gana >[monto] pero "No es prioridad"). Es a propósito:
      el valor es un eje distinto de la calidad; ese lead vale la pena recuperarlo aunque no haya agendado.
      El tier y el valor se calculan ANTES del salto de descarte, así que los descalificados también los traen.
      En Comunicarte no existe C+High (todo C tiene ingreso descalificador).
  - **Cómo se verificó**: simulación de las 216 combinaciones de respuestas contra la lógica publicada (0
    casos donde calidad y ending no coincidan) y envíos reales desde Chrome a COPIAS temporales de cada form
    (sin webhook y con una pantalla en lugar de Calendly, ya borradas; no entró nada al CRM). Resultados leídos
    por la API de Typeform, todos como se esperaba: Tactical A+/High/MUY ALTO VALOR, A+/Low/ALTO VALOR,
    C/High/VALOR MEDIO; Comunicarte A+/High/MUY ALTO VALOR, (Estudiante) A/Low/ALTO VALOR, B/High/ALTO VALOR.
    **No se probó el camino webhook → CRM**: el primer lead real es la prueba.
  - **Qué hace HOY el CRM con esto, sin tocar código** (leído en `lib/ingesta/adaptador-typeform.ts`):
    - Todas las variables entran como columnas `variable:<key>` en `submissions.respuestas` (jsonb). O sea,
      desde ya se guardan `variable:score`, `variable:tag_lead_quality`, `variable:hvm_points`,
      `variable:hvm_tier` y `variable:lead_value`, pero **nada las muestra**.
    - `puntaje` (ticket 070, orden del Pendiente Setteo) sigue en null porque ninguna fuente tiene la llave
      `puntaje` en `sources.mapeoColumnas`. Es el "falta configurarlo en los forms" del 070: **ya está del lado
      de Typeform; falta el mapeo del lado del CRM.**
  - **Qué falta en el CRM (propuesta; decide desarrollo):**
    1. **Configuración, sin código:** en las dos fuentes, poner `puntaje` en `sources.mapeoColumnas`.
       **Recomendación: `"puntaje": "hvm_points"`, no `score`.** El Setteo solo tiene leads que llegaron a
       Calendly, y todos tienen `score` 0, así que ordenar por `score` no ordena nada. `hvm_points` (0–50) sí
       ordena por valor. Si prefieren un número que junte calidad y valor, se puede agregar en Typeform una
       variable más; pedírselo a desarrollo B.
    2. **Mostrar el valor en cada lead (código, ticket nuevo):** badge con `lead_value` en la tarjeta del
       Kanban, la Ficha del Deal (074) y las filas del Inbox (070/071), como la captura que trajo desarrollo B
       (badge azul "ALTO VALOR" con tooltip de la regla). Sugerencia de colores: MUY ALTO VALOR la más
       fuerte, luego ALTO, MEDIO y BAJO en gris; "sin valor" para envíos viejos. En el tooltip, `hvm_tier` +
       `tag_lead_quality` (p. ej. "Tier A+ · Low"). Dos caminos:
       - (a) Leerlo de `submissions.respuestas->>'variable:lead_value'` del "envío que decide" (misma regla
         que `puntaje`/`calificacion`). Sin migración, pero es un string dentro del jsonb.
       - (b) **Recomendado:** promoverlo como `puntaje`: una llave en el mapeo (p. ej. `valor` →
         `lead_value`, y si se quiere `tier` → `hvm_tier`), columna en `submissions` y resumen en `leads`
         por la regla del envío que decide. Así se puede filtrar y ordenar ("solo ALTO VALOR y más"). Necesita
         migración (la genera la sesión principal con el ok de desarrollo). Mismo molde que `variablePuntaje`:
         sin defecto, el mapeo nombra la variable. Si el texto no es uno de los 4 valores, null (no se adivina).
    3. Filtro por valor en el Inbox y en el Kanban: el caso de uso es que setteo priorice MUY ALTO/ALTO, y
       recuperar los descalificados ALTO VALOR (Low) que hoy se pierden en "descartado".
  - 🩸 **Problemas de `estado` que existían antes y NO se tocaron** (el Estado del CRM sale de esta variable):
    - **Tactical nunca asigna `estado`**: la variable existe con valor `""` y ninguna regla la cambia. Sus
      descalificados entran SIN Estado (los que agendan solo suben a `con_calendly` si la fuente tiene
      `campoAgenda` en su mapeo; no lo revisé en la base).
    - **Comunicarte** pone `descartado` solo cuando no puede invertir. Ingreso <[monto] o "No es prioridad"
      también descalifican, pero quedan en `setteo_no_calificado`.
    - Arreglo posible en Typeform (desarrollo B lo puede hacer por la API en minutos): en los dos forms,
      `estado = descartado` si `score < 0` y `setteo_no_calificado` si no. **Antes, desarrollo confirma qué
      significa cada Estado en el CRM**, porque cambia conteos del embudo.
  - Respaldos del JSON original de los forms: solo en el scratchpad de la sesión de desarrollo B (temporal). Si
    hay que revertir, la lógica de arriba basta para reconstruirla.

- **2026-09-29 (sesión 46, desarrollo, tercera parte): 114-A1 y 071 (el Inbox) hechos por Kiro.**
  - 114-A1: `ETAPAS_QUE_UNA_CITA_MUEVE_A_AGENDADO` en `lib/deals/etapas.ts` (1, 2, 3, 9, 11) y
    `RESULTADOS_FALLIDOS` en `mover-etapa.ts`, cada una en un solo lugar, con guardián.
  - 071: `lib/queries/inbox.ts` (`inboxDelPrograma`): llamadas de hoy sin resultado (arriba), sin dueño
    (070), llamadas sueltas con "Asignar a un deal" (K2) y "lo mío" en cinco cajas excluyentes (re-agenda sin
    fecha, compromiso vencido, pago vencido, re-envío sin atender DERIVADO, estancado por días hábiles). El
    closer aterriza en el Inbox de su primer programa VISIBLE (`destinoInicial` usa `programasVisibles`).
    `/mi-dia` sigue vivo: retirarlo va al 075.
  - Kiro corre en segundo plano y el agente que lo lanza regresa antes: esperar el pid de `kiro-cli chat` con
    un Bash en background, no el reporte del agente.

- **2026-09-29 (sesión 46, desarrollo, segunda parte): 070 hecho por Kiro; 0040 aplicada; auditoría 114.**
  - Inbox del programa en `/p/<programa>/inbox` (secciones sin dueño). El score lo manda Typeform: la fuente
    nombra la variable en la llave `puntaje` del mapeo; sin ella, null. **Falta configurarlo en los forms.**
  - 🩸 `duenosPosibles` exigía membresía también al developer: lo cazó un test de Kiro. El developer es dueño
    posible en todo programa (ADR 0025 punto 5).
  - Kiro trabajó en el worktree `../retia-metrics-070` (rama `kiro/070`) sin correr nada; la sesión trajo el
    cambio con `cherry-pick --no-commit` y verificó. Sigue: 114-A1 (la regla de Agendado copiada en tres
    archivos, la de la ingesta desactualizada), con el ok de desarrollo para tocar `lib/ingesta/`.
  - **Medido:** 1.440 tests, typecheck, lint y build limpios.

- **2026-09-29 (sesión 46, desarrollo): 074 hecho, la Ficha del Deal. E3 del carril de desarrollo cerrada.**
  - Implementó un subagente; la sesión principal revisó, corrigió y probó. **Desde aquí implementa Kiro y
    NO corre suites ni pruebas** (desarrollo, 29-sep): la verificación es de la sesión principal.
  - 🩸 **Dos defectos que la revisión cazó y los tests del implementador no:** (1) `editarDeal` dejaba poner
    de dueño a un closer de OTRO programa (solo pedía `trabajaLeads`); ahora la pregunta vive en
    `lib/deals/duenos.ts` y la usan la lista y la reja. (2) Anular un deal dejaba sus llamadas contando en el
    embudo (`vigente(calls)` no mira el deal); `anularDeal` las anula en cascada, con rastro.
  - Decisiones: K1 (se retira `buscarLlamadaDelDeal`, lo hace desarrollo B con el 096), K2 (la suelta se asigna en
    el Inbox), 079 cerrado por el traslado. 070: el Setteo se ordena por un SCORE que calcula Typeform
    y el CRM solo lee (A8; las bandas en el CRM se descartaron); falta configurarlo en los forms. 071: X = 3
    días hábiles por programa, migración 0040 (`programs.dias_sin_actividad`).
  - UI: dentro de un `DialogContent` (grid), el envoltorio del formulario necesita `min-w-0` o un Select
    con texto largo empuja el diálogo fuera de pantalla en celular.
  - **Medido:** 1.415 tests, typecheck, lint y build limpios.

- **2026-09-29 (sesión 45, desarrollo, cierre): docs consolidados contra el código.**
  - `plan.md` §2 reescrito con el estado de hoy; §4.3b y §7.1 decían abiertas D3, D4, R4, R5 y las
    preguntas del Estado, ya decididas; `AGENTS.md` daba el alcance del 094 como "por construir".
  - Calendly: el webhook ya está vivo, así que **no hay botón que apretar para traer llamadas**; lo que
    falta del 096 es configuración (cuentas de las closers, closer B) y la decisión K2.
  - Decisiones nuevas en `plan.md` §7: K1, K2, K3 (Calendly) y K4 (tono de Seguimiento, cerrada).

- **2026-09-29 (sesión 45, desarrollo B): el webhook de Calendly (A5) en producción, 0039 aplicada, 097 cerrado.**
  - **Webhook** (`086ba9a`): ruta `app/api/webhooks/calendly/[programa]/route.ts`; lo puro en
    `lib/calendly/evento-webhook.ts` (firma `t=,v1=` HMAC hex sobre `<t>.<cuerpo>`, lectura del evento); el efecto
    en `lib/calendly/eventos-de-cita.ts`; la caja negra compartida con el de formularios en
    `lib/ingesta/caja-negra.ts`; "Conectar Calendly" en `lib/calendly/suscripcion.ts` (único escritor de la clave,
    con guardián; la URL sale de `AUTH_URL`).
  - **0039** (ok de desarrollo, aplicada): `sobres_crudos.source_id` nulo + `program_id` (37 rellenados) + `origen`
    con CHECK. `entregasHuerfanas` ahora filtra por `program_id` nulo.
  - 🩸 **Fuga tapada:** `sinToken` no quitaba `calendly_signing_key` de la lectura de programas.
  - **Verificado en producción:** los dos programas conectados; una cita de prueba entró como suelta y su
    cancelación (por la API) la pasó a `cancelada`. Queda esa llamada de prueba (sin deal, no cuenta).
  - **Decisión (desarrollo):** el administrador vincula la cuenta de Calendly de cada closer, compartida o personal.
    En Calendly, closer A no tiene cuenta propia y closer B no tiene usuario en el CRM.
  - **097 cerrado:** celular revisado en producción (a 658 px y con el contenido a 390).
  - **Medido:** 1.335 tests, typecheck, lint, build y CI limpios.
- **2026-09-29 (sesión 45, desarrollo): 069 hecho, el Kanban de Deals. Primer ticket de E3 del carril de desarrollo.**
  - **Login local** (`lib/auth/login-local.ts`, `lib/db/es-local.ts`): "Entrar como (local)" solo con
    `AUTH_LOGIN_LOCAL=1` (lo pone `dev:local`) y una `DATABASE_URL` local; en producción no existe. Decisión
    de desarrollo: la UI se prueba contra la base de Docker, no contra producción.
  - **Kanban** en `/p/<programa>/deals` (`components/deals/`, `lib/queries/kanban.ts`, acción en
    `app/(app)/p/[programa]/deals/acciones.ts`). Decisión de desarrollo: arrastre nativo estilo HubSpot (todo el
    tablero reacciona al levantar una tarjeta) más menú "Mover a…" para celular; sin dependencia nueva.
    `ETAPAS_EN_ORDEN` en `lib/deals/etapas.ts` es el orden de pantalla (no el del enum).
  - **Recorrido hecho usándolo** (detalle en el cierre del ticket 069): requisito faltante, motivo, producto y
    fecha, arrastre permitido y prohibido, deal ajeno rechazado por el servidor, 390 px. Seis bugs de UI
    salieron ahí y no en los tests (Select con valor crudo y no controlado, orden de columnas, precio sin
    formato, T9 en el menú, menú en deals ajenos).
  - **Base local:** `docker-compose.yml` con `name: retia-metrics` (cada worktree chocaba por el contenedor).
    Turbopack no acepta un `node_modules` enlazado: un worktree con symlink no corre `next dev`.
  - **Kiro** implementó en un worktree a mano; la sesión principal revisó, corrigió y corrió la suite.
  - **Medido:** 1.365 tests, typecheck, lint y build limpios.
  - **Sigue en el carril de desarrollo de E3: el 074 (Ficha del Deal)**, que además debe prellenar la fecha
    límite con el inicio de clases en el diálogo de Compromiso Verbal. E3 no cierra sin él ni sin el 077/078
    de desarrollo B.

- **2026-09-28 (sesión 44, desarrollo B): el 096 sin el webhook, en `main` sobre la 0038 de desarrollo.**
  - **Migración:** propuse una 0038 propia (con el CHECK ya aflojado por la misma razón que desarrollo); al empujar,
    desarrollo ya había aplicado la suya (`0038_calendly-por-membresia-y-webhook.sql`, con `calendly_signing_key`). Al
    rebasar se descartó la mía: mismos nombres de columna, el código calzó sin cambios.
  - **Escritor** `lib/calendly/colgar-llamada.ts`: `registrarLlamadaDeCalendly` y `asignarLlamadaSuelta`.
    Empareja también por la llave del lead (`leads.email_normalizado`), que cuenta como confirmado.
    `huellaDeCita` es la única forma de armar `calendly:<uuid>`. Guardián nuevo con helper
    `tests/helpers/codigo-fuente.ts` (los guardianes viejos siguen con su copia de `sinComentarios`).
    Excepción nombrada en `tests/alcance-de-sesion.test.ts`: leer membresías para saber quién es la host no
    es acotar una sesión.
  - **Decisión de desarrollo B:** la cuenta de Calendly de cada closer la vincula un administrador, eligiéndola de
    la lista que devuelve el PAT (`GET /organization_memberships`); el servidor la vuelve a comprobar. El PAT
    no sabe qué closer es cada cuenta: la que tiene el mismo correo del login sale **sugerida**, sin
    guardarse sola. El campo global "Correo de Calendly" salió del formulario.
  - **PATs:** en producción los dos están en la base (verificado sin leer valores). Placeholders
    `CALENDLY_PAT_LOCAL_COMUNICARTE` / `_TACTICAL` para la base local (`.env.example`, `.env.local` vacíos);
    el seed lee de `.env.local` solo esas dos llaves.
  - **No se vio en navegador todavía:** falta el recorrido de `/ajustes/usuarios` contra producción.
  - **Medido:** 1.291 tests, typecheck, lint y build limpios.
- **2026-09-28 (sesión 43, sexta parte): migración 0038 aplicada, desbloquea el 096 de desarrollo B.**
  - Columnas `miembros_programa.calendly_email`, `calls.calendly_host_email` y `programs.calendly_signing_key`, el
    índice único parcial por programa y correo, y el CHECK `calls_crm_con_deal`. Validada contra los datos reales
    (las llamadas tienen deal), leída entera y aplicada con el ok de desarrollo; producción quedó en 39 migraciones.
  - 🩸 **El CHECK propuesto ("la suelta es la única Call sin deal") se aflojó** a "una llamada del CRM siempre tiene
    deal": rompía 15 tests viejos del dashboard y chocaba con E7. Se aprieta al terminar E7. Está en el ticket 096.
  - **Desarrollo B ya puede hacer pull y empujar el 096.**
  - **Medido:** 1.268 tests, typecheck, lint y build limpios.

- **2026-09-28 (sesión 43, quinta parte): costura de E2, borrar el onboarding y revisión de desarrollo B.** Sin migración.
  - **Revisión de desarrollo B a mi 060/061 (`7598185`):** T18 exige comprobante; producto en otra moneda se rechaza;
    `anularAbono` relee el abono tras bloquear el deal; `fechaEfectivaDePago` única; test de concurrencia contra
    Postgres real (el de PGlite no probaba el `for update`) y un servicio de Postgres en el CI. Bien hecho.
  - **`desmarcarOnboarded`** (pedido de desarrollo): borra la marca con su rastro; la hacen el closer dueño, el gerente
    y el developer; funciona aunque el deal ya no sea estudiante.
  - **`tests/costura-e2.test.ts`:** webhook con cita vigente → Agendado con llamada `calendly:<uuid>` → Grain →
    Atendido → abono → Abonado con cohorte asignada → acuerdo de pago con tope → cartera vencida → abono que
    salda → Completo → onboarding → anular ambos (A2 y A1), con historial, saldo, cartera y estudiantes
    coherentes en cada paso.
  - 🩸 **Hueco de desarrollo B resuelto (D3):** anular el abono de un Completo con OTRO deal abierto del lead reventaba
    con un error crudo de la base; ahora es un 409 claro y no escribe nada.
  - **Medido:** 1.259 tests, typecheck, lint y build limpios.

- **2026-09-28 (sesión 43, cuarta parte): 063 hecho, cierra el carril de desarrollo de E2.** Sin migración.
  - `lib/deals/estudiante.ts`, `lib/queries/estudiantes.ts`. Marca el onboarding el closer dueño o un
    administrador; el cambio de cohorte lleva motivo en texto y la venta cuenta donde asiste.
  - 🩸 **Nadie asignaba la cohorte al cerrar:** `registrarAbono` la asigna en el primer abono (la activa).
  - **Medido:** 1.231 tests, typecheck, lint y build limpios. El guardián del ADR 0012 cazó el nombre de un
    programa en un comentario: sin nombres de programa ni en comentarios de `lib/`.
  - **Carril de desarrollo de E2 terminado (060, 061, 063).** Falta lo de desarrollo B (097 hecho, 096 en curso) y la
    prueba de costura de E2 (una cita cae en su deal, el Grain lo pasa a Atendido, un abono a Abonado, el que
    salda a Completo, anular lo devuelve), que necesita el 096 de desarrollo B.

- **2026-09-28 (sesión 43, tercera parte): 061 hecho, acuerdo de pago y cartera vencida.** Sin migración.
  - `lib/deals/pago.ts` y `lib/queries/cartera.ts`. Decisión de desarrollo: el inicio de clases de la cohorte es
    SIEMPRE el tope del plazo de pago (prellena y limita); rige en la edición, en `moverEtapa` y en `abrirDeal`.
  - **Medido:** 1.215 tests, typecheck, lint y build limpios. Sigue el 063 (`onboarded_at` y cambio de cohorte).

- **2026-09-28 (sesión 43, segunda parte): 060 hecho, el dinero mueve el deal.** Sesión de desarrollo, sin migración.
  - `lib/deals/abonos.ts`: `registrarAbono` (reja de sobrepago con la cifra de `saldosDeDeals`, deal bloqueado
    `for update`, Abonado o Completo por el motor) y `anularAbono` (A2 y A1). `saldo-centralizado.test.ts`
    recreado. Decisiones de desarrollo en el ticket 060 (cierre).
  - 🩸 **Dos huecos del motor que solo salieron al usarlo:** (1) A1 y A2 exigían un motivo del catálogo que ninguna
    de las cuatro listas describe: desarrollo decidió quitarlo (la razón es la anulación del abono); (2) A1 no
    encontraba a dónde volver si el deal fue directo a Completo con un solo abono: `etapaALaQueVuelve` mira
    Abonado y Completo, con respaldo Compromiso Verbal.
  - **Ojo, desarrollo B está trabajando su carril (097, 096) sin haber empujado nada al cierre:** este commit toca
    `lib/deals/mover-etapa.ts`, `lib/deals/etapas.ts` y sus tests. Antes de tomar algo, `git fetch`.
  - **Medido:** 1.178 tests, typecheck, lint y build limpios. Sigue el 061 (prellenado de la fecha con el inicio
    de clases + cartera vencida) y el 063.

- **2026-09-28 (sesión 43): E1 cerrada, el traslado corrió en producción.** Sesión de desarrollo.
  - 🩸 **Causa de los 12 min:** `recalcularResumen` hacía un `UPDATE` y un `INSERT` de bitácora por lead a
    través del pooler. Ahora `actualizarResumenes` escribe un `UPDATE ... FROM (VALUES)` por lote de 200
    (casts explícitos, fechas en ISO: un `Date` crudo en `sql` lo rechaza postgres-js). Ensayo completo en
    ~2 min; el script imprime avance por fuente y desglosa los posibles duplicados.
  - **Cotejo antes de aplicar:** los leads nuevos del ensayo cuadran al lead con la hoja deduplicada por
    (programa, correo) menos las uniones por teléfono (ComunicArte 23, Tactical 46 menos 4).
  - **Aplicado con el ok de desarrollo:** ComunicArte varios leads / varios envíos / varios contactos; Tactical
    [n]. Segundo ensayo: 0 nuevos. Conciliación 0 en los dos ([n] y 3.304 tokens).
  - **Cerrados:** 048, 049, 050, 110, 111 (y la parte de datos del 079). Commit `9da3080` + docs.
  - **Medido:** 1.148 tests, typecheck y lint limpios. No se abrió `/ajustes/salud` en navegador: la
    conciliación se corrió con la misma función que usa la pantalla.

- **2026-09-28 (sesión 42): carril de desarrollo B en E0 y E1, hecho por la sesión de desarrollo con agentes.**
  - **112:** `.github/workflows/ci.yml` (npm ci, typecheck, lint, test, build en cada push y PR) y
    plantilla de PR con el checklist de contratos. La primera corrida **midió el lock roto en Linux**
    (faltaban `@emnapi/core` y `@emnapi/runtime` 1.11.3); se resincronizó (`649bf2c`). **Decisión de
    desarrollo: sin protección de `main` ni PR obligatorio, "necesitamos velocidad"**; el CI es alarma.
  - **113:** `npm run db:local` y `npm run dev:local` (Antigravity; revisado y corregido: `db-local.ts`
    corría su `main()` al importarse, así que `dev:local` no arrancaba la app y el seed se relanzaba en
    bucle). Probado de punta a punta con Docker. Falta un login local (Auth.js solo tiene Google).
  - 🩸 **Bug de producción que PGlite escondía:** `leerHechos` de `moverEtapa` pasaba un `Date` en una
    plantilla `sql` y postgres-js lo rechaza contra un Postgres real. Salió al sembrar la base local.
    Arreglado con `gte()` (`48ea5d3`) y anotado en AGENTS.md. En producción no había fallado nada (11
    sobres, 0 con error).
  - **110:** migración **0037** (`entregas_webhook` + enum `motivo_entrega`, con RLS) aplicada en
    producción con el ok de desarrollo. Kiro hizo la ruta (cada entrega con código y motivo, firma ausente vs
    inválida, purga de rechazos a 90 días), `procesarSobre` compartido con el reproceso, y la pantalla
    `/ajustes/salud`. Revisión: faltaba RLS en la 0037, la ruta había cambiado el contrato del sobre con
    error (vuelve a `{ ok: false, guardado: true }`) y la acción no usaba `normalizando`.
  - **111:** `npm run trasladar` (Kiro). Revisión: 🩸 **la hoja y el webhook traen el mismo token de
    Typeform**, pero la ingesta es idempotente por `(fuente, token)`: sin filtro, los envíos que ya
    entraron por webhook se habrían duplicado como envíos de la hoja. Ahora se apartan y se reportan.
  - **105:** los ids de las acciones se sacaron del bundle sin ejecutar nada. La invocación forjada la
    bloquea el modo automático de Claude Code (escritura sobre secretos) aunque desarrollo dio permiso por
    chat. El snippet quedó en el ticket 105 para que lo corra desarrollo.
  - **Segunda parte (misma noche):** desarrollo forjó el 105 como closer (cerrado). Bug de la conciliación:
    tomaba UNA hoja con `.limit(1)` sin orden y en ComunicArte le tocó `Forms viejo`; ahora junta todas
    (`tests/conciliacion-sheets.test.ts`). Prueba de costura de E1 escrita por Kiro y en verde. El
    ensayo real del traslado se cortó a los 12 min sin escribir nada (ver ticket 111). Desarrollo propuso un
    template de importación para la gestión: anotado en el 077 para E7. Sus observaciones de UI, en el 075.
  - **Agentes:** Codex sin cuota hasta el 12-oct. Con `isolation: worktree` el guard bloquea `kiro-cli`,
    y el worktree se borra al salir el subagente aunque Codex siga corriendo (quedaron procesos
    huérfanos, ya muertos). Lo que funcionó: `git worktree add` a mano + `kiro-rescue` sin aislamiento.

- **2026-09-28 (sesión 41): E0 del reparto y el carril de desarrollo de E1 (057, 058, 059).** Sesión de desarrollo.
  - **E0, carril de desarrollo:** §3 del reparto aplicado con el ok de desarrollo (069, 070, 074, 077, 079, 086
    cambian de dependencias; enmiendas en 048, 049, 064). Tickets nuevos 111 (traslado), 112 (CI), 113
    (base local, aprobada). `CRON_SECRET` y `SHEET_ID_*` fuera de Vercel. Closer A dada de alta por desarrollo
    en `/ajustes/usuarios`.
  - **Decisiones de desarrollo:** el deal es de la closer con quien agenda el lead (096); precio de lista de
    ComunicArte 797; respuestas a operaciones en `plan.md` §7.E (ROAS vuelve; Juanito es el bot de
    recordatorios y no toca UTM; nadie edita el Estado a mano; un deal no se cierra sin el pago
    completo; la hoja manda sobre los consolidados de C2). La comisión se verifica en E5. Reunión con
    Pauta, gerencia comercial y operaciones el 29-sep 8pm (UTM, checkouts, [%] sin UTM, áreas).
  - **E1, carril de desarrollo:** `lib/deals/llamadas.ts` con `agregarLlamada`, `completarAgendada`,
    `pegarGrain` y `marcarFallida`, todo en transacción con `moverEtapa()`. Implementado por Kiro; la
    sesión principal agregó la transacción de `agregarLlamada`. Migración **0036** (`calls.closer_user_id`,
    `link_calendly`, `link_grain`) aplicada en producción con el ok de desarrollo. **Desviación del reparto:**
    salió sola, sin la tabla del 110, para que la otra sesión construya sobre `main`; el 110 lleva la 0037.
  - 🩸 **La suite "se colgaba" 55+ min y no era el código.** El subagente del 057 seguía vivo y relanzaba
    Kiro y `npm test` cada vez que se mataban sus procesos; con tres suites a la vez y workers de vitest
    huérfanos (sobreviven a su padre) nada terminaba. Con la máquina limpia la suite tarda 45-66 s.
    Arreglo: `npm test` = `scripts/test.mjs` (candado por máquina, barre huérfanos, corte a 480 s),
    probado en los tres casos; convención en `AGENTS.md`. Probablemente explica también el cuelgue de la
    sesión 40.
  - ⚠️ `npm run build` falla en un worktree con `node_modules` enlazado (Turbopack no acepta el symlink):
    es entorno. Se construye en el repo principal.
  - **Medido:** 1.116 tests, typecheck, lint y build limpios; deploy de `fa648cc`.

- **2026-09-28 (sesión 40): 107 cerrado, la app avisa cuando una fuente deja de recibir.** Sesión de desarrollo.
  - **Chequeo inicial:** varios leads en producción (8 ComunicArte, 3 Tactical), cero sobres con error.
  - **Migración 0035** (sesión principal, aplicada en producción con el ok de desarrollo):
    `sources.umbral_sin_respuesta_horas` (48) y `umbral_muerta_horas` (120), en horas, con el CHECK
    `sources_umbrales_en_orden`. Aditiva: las cinco fuentes quedaron en 48/120.
  - **`lib/queries/salud-fuentes.ts`:** `saludDeFuente` (pura) y `saludDeFuentes`. Calculado desde
    `submissions.created_at` y `sobres_crudos`, nada guardado. Estados: `al_dia`, `volvio`,
    `sin_respuestas`, `muerta`, `sin_envios`. "Volvió" = el hueco entre los dos últimos envíos superó el
    umbral. Una fuente activa que nunca recibió se marca. El 110 reusa el módulo.
  - **Decisión de diseño:** los umbrales son OPCIONALES en zod. Al crear los pone la base; al editar se
    conserva el valor actual. Con `.default()` una edición que no los mandara los resetearía sin error.
  - 🩸 **El guardián de vigencia cazó una subconsulta** (`.from(alias)`): trata cualquier identificador
    desconocido como tabla posible. No se aflojó: el penúltimo envío se lee con una consulta simple por
    fuente activa (una por programa, ADR 0039).
  - **Pantalla vista** con datos reales: "recibiendo · último hace 36 min" y el formulario con los dos
    umbrales. No se guardó ninguna edición desde el navegador.
  - ⚠️ La primera corrida de `npm test` se colgó más de 20 min con un worker al 92% de CPU; las dos
    siguientes pasaron en ~130 s. Sin causa encontrada. Si se repite, correr con `--reporter=verbose`
    para ver qué archivo se queda.
  - **Medido:** 1.068 tests, typecheck, lint y build limpios.
  - **Overview dado a desarrollo:** 20 tickets v2 hechos + 107, 4 en curso, 47 por hacer (~29%); ritmo de ~3
    por día desde el 21-sep; lo que más frena son las decisiones (Pauta, closers, A4, A5, D3).

- **2026-09-28 (sesión 39): 108 cerrado, el sync de Sheets retirado.** Sin migración.
  - Fuera: cron, `POST /api/sync/[programa]`, botón, `lib/sheets/sync.ts`, `plan-sync.ts`,
    `lib/auth/origen.ts` (sin llamadores), scripts `sincronizar`/`backfill-fechas`/`cron-secret` y 4 tests.
    `sync_runs` queda como historial. Detalle en el ticket 108 y `docs/operations.md` §7.
  - ⚠️ `GOOGLE_SERVICE_ACCOUNT_JSON_B64` **no** se quita de Vercel: probar/activar una fuente de hoja la
    usa en vivo. Falta quitar `CRON_SECRET` y `SHEET_ID_*` (pedir ok a desarrollo).
  - `eslint.config.mjs` ignora `.claude/**` (los worktrees dejaban lint sin memoria).
  - Medido: 1.053 tests, typecheck, lint y build limpios. `/ajustes/fuentes` no se abrió en navegador.
  - El tracker marcaba el 110 como hecho por el nombre de un commit: solo existe el ticket, sigue `todo`.

> Las entradas anteriores al 27-sep citan documentos que se fundieron ese día (spec, plan v2, propuesta,
> revisión, glosario, insumos): `docs/plan.md` §8 dice dónde quedó cada uno.

- **2026-09-28 (sesión 38, noche): `npm test` de 409 s a 130 s** (commit `9e7d79e`, ya en `main`).
  Sesión de desarrollo, sin ticket: es infraestructura de tests, no cambia ninguna regla ni ningún test.
  - **Lo que se midió, y la causa no era la que se creía:** por cada base de prueba, `new PGlite()`
    (initdb) cuesta ~700 ms y las 35 migraciones solo ~150 ms. Arrancar desde un volcado cuesta ~150 ms
    en total porque se salta las dos cosas.
  - **El cambio, solo en `tests/helpers/base-de-prueba.ts`:** migra una vez por ARCHIVO de test (vitest
    aísla los módulos por archivo), vuelca con `dumpDataDir("none")` y cada base nace con
    `new PGlite({ loadDataDir })`. La firma `{ db, cerrar }` no cambió; ningún test se tocó. Sin gzip a
    propósito (volcado ~15x más lento, cada carga ~100 ms más).
  - **La garantía sigue:** una migración con SQL inválido tumba todos los tests de base del archivo.
    Probado con una copia rota de la 0034 fuera de `drizzle/` (34 rojos con `syntax error`).
  - **Descartado por ahora:** volcar una sola vez por corrida con un `globalSetup`. Ahorraría <10 s de
    reloj a cambio de un archivo temporal y más configuración.
  - Suite, typecheck, lint y build limpios antes del push. El worktree no traía `node_modules`: se
    instaló con `npm install --no-package-lock` (el lock sigue desincronizado, ver AGENTS.md).
  - Siguiente sesión: nada nuevo de aquí; sigue el prompt de arriba (106 ya cerrado). `/tdd` para el
    108/107.

- **2026-09-28 (CIERRE 37, tarde): los leads entran solos por Typeform; el 106 cerrado (ADR 0058).**
  Sesión de desarrollo; Kiro implementó el cierre, revisado por la sesión principal.
  - **Envío real:** desarrollo creó las dos fuentes webhook en producción (`/ajustes/fuentes`, mapeo
    `{"agenda": "agenda aqui tu entrevista"}`), desactivó las de Sheets y pegó URL y secret en Typeform.
    🩸 Las primeras entregas dieron **401**: el secret no estaba pegado en Typeform (sin él Typeform no
    firma). Ya entran leads reales de los dos programas (varios envíos al cierre, 3 de prueba).
  - **Lo que destapó el envío real, cerrado (ADR 0058):** el lead quedaba **sin nombre** (migración
    **0033**, rellenó lo ya entrado); el mapeo webhook ignoraba en silencio las llaves de producción y no
    heredaba la plantilla (ahora uno solo, `lib/ingesta/mapeo-webhook.ts`); solo se leía la variable
    `estado` (ahora todas entran como `variable:<nombre>` y el Estado es configuración); el cuerpo crudo
    solo se guardaba al fallar (**0034**: caja negra de cada envío); `xxxxx` del Forms Link entraba como
    UTM (ahora es sin UTM).
  - **Decisiones de desarrollo:** una re-agenda con cita vigente sobre un deal en 4-7 **crea su llamada** en el
    mismo deal (`agregar_llamada`; antes la fecha nueva se perdía). Agendó y después `descartado`: el deal
    **sigue en Agendado**, decide el closer.
  - **Matriz de casos** contra la ruta real (`tests/webhook-matriz.test.ts`), pedido de desarrollo: "testear
    todos los casos posibles para que en producción no se pierdan leads".
  - **Aclarado con desarrollo:** Typeform siempre dice `setteo_no_calificado` para quien agenda (no puede
    condicionar sobre Calendly); el CRM lo sube a `con_calendly` al ver el link. No es un bug.
  - La entrega de ComunicArte de las 12:24 que dio 401 no era un lead: no hay respuesta a esa hora en
    ningún Typeform (desarrollo). No se perdió ninguno.
  - **Pruebas borradas** con el ok de desarrollo (1 lead, 2 envíos, 3 contactos, 1 deal, 1 llamada, 1 historial y
    13 filas de `change_log`), en una transacción que verificó cada conteo. Quedan solo leads reales.
  - ⚠️ **Pendientes:** el
    Partial Submit Point lo decide el equipo; cancelar una cita en Calendly no toca la llamada (096).
  - **Medido:** 1.097 tests, typecheck, lint y build limpios. Migraciones 0033 y 0034 aplicadas en
    producción antes del deploy (son compatibles con el código anterior).

- **2026-09-28 (CIERRE 36, mañana): 109 y 052 hechos; el cron de Sheets metió varios leads y se apagó.**
  Sesión de desarrollo; Kiro implementó 109 y 052, revisados por la sesión principal.
  - **109 hecho** (`29da582`, migración **0030**): `programs.form_url` y `programs.calendly_token`. El
    token lo escribe solo `guardarTokenCalendly` (bitácora "(oculto)") y ninguna lectura lo devuelve
    (`sinToken`). **Pedido de desarrollo:** el formulario dice **Forms Link** y **Calendly Token**,
    obligatorios, el token con puntos y pegable; salieron del formulario `web_url` y `calendly_url`
    (vacías, sin lector; las columnas siguen). Desarrollo cargó los dos tokens desde la app y se borraron de
    `.env.local`. La revisión agregó la paginación de Calendly (un uuid en la página 2 salía `null` en
    silencio) y tapó `editarPlantillaLead`, que devolvía el token.
  - **Migración 0031** (`313efc4`): `programs.activo` nace en `false` y el CHECK
    `programs_activo_con_formulario_y_token` exige los dos valores. 34 archivos de tests pasaron a
    `PROGRAMA_DE_PRUEBA`.
  - 🩸 **Los "varios leads" eran [n].** El cron diario de Vercel (`/api/cron/sync`, 7:00 Bogotá) seguía
    vivo; su primera corrida contra Supabase (7:52) copió las dos hojas **sin un solo envío detrás**. Un
    webhook posterior habría recalculado el resumen de esos leads solo con el envío nuevo, sin error.
    **Apagado** (`9410442`, quitado de `vercel.json`, deploy verificado) y **borrados** los leads y
    las 2 corridas, con el ok de desarrollo, en una transacción que verificó los conteos. **Lección:** cambiar
    el `DATABASE_URL` de producción también redirige a los crons; revisar `vercel.json` cuando se cambia
    la base.
  - **052 hecho** (con la migración 0032 aplicada en producción; publicado al cierre): la ruta del webhook resuelve la cita
    **antes** de la transacción (`lib/calendly/resolver-cita.ts`, `citaDeCalendly` ahora dice si está
    cancelada). Vigente: Agendado, creando antes la llamada `agendada` sin closer, `origen calendly`,
    huella `calendly:<uuid>`; el motor pasa sin aflojarse y abrir directo en Agendado ya no queda sin
    llamada. Cancelada, no encontrada o error: **Pendiente Setteo con nota** (desarrollo). **Migración 0032**
    (sesión principal): `deal_actividades.user_id` nulo = el sistema, y un CHECK impide que el sistema
    registre un contacto. Probado contra Calendly real: vigente con fecha exacta, cancelada, no
    encontrada y error.
  - **Pedido de desarrollo, anotado en el 096:** que un lead sin cita no se quede así para siempre. Dropdown de
    llamadas de Calendly y botón "buscar llamada" en el deal; además, la llamada que llegue después se
    cuelga sola.
  - **Medido:** 1.017 tests, typecheck, lint y build limpios.
  - ⚠️ `.kiro/settings/lsp.json` es configuración local de Kiro: no va al repo.

- **2026-09-28 (CIERRE 35, madrugada): producción armada en la única base; 052 y 106 con código.**
  Sesión de desarrollo; Kiro implementó 052, 106 y bitácora + T2 en paralelo (repartidos por archivos),
  revisados por la sesión principal.
  - **Una sola base (desarrollo):** *"no necesitamos 2 proyectos, todo el backend dentro de ese"*. "CRM Retia"
    es producción: estaba limpio (solo configuración, cero leads, deals o abonos). El `DATABASE_URL` de
    Vercel Production **seguía apuntando a Neon** (13 días, de antes de Supabase): se cambió a CRM Retia y
    se redesplegó; desarrollo entró y el dashboard carga. El de Preview (también Neon) se borró: se trabaja en
    `main`. Regla nueva en AGENTS.md y enmienda del ADR 0047. El plan gratis permite 2 proyectos y el
    otro cupo es de `pipeline-creacion-contenido`.
  - **Decisiones cerradas:** A3 (producción), A6 (el sync de Sheets se descarta: 053-056 reemplazados,
    ticket **108** para retirar el código), A8 (el CRM no calcula nada: T2 borrado, ADR 0054).
  - **Migración 0029** (`sobres_crudos`, con RLS), aplicada. `.gitattributes` fuerza LF en las
    migraciones.
  - **Hashes (pendiente del cierre 34), resuelto:** las filas 0000-0020 se aplicaron desde un checkout de
    Windows (CRLF). Con CRLF casan todas; el contenido es idéntico. Nada que arreglar en la base.
  - **Bug de la bitácora, arreglado:** dos copias de `aTexto` con `String(valor)`. Además de escribir
    `[object Object]`, **editar solo el mapeo de una fuente no se guardaba**: el diff comparaba la cadena
    contra sí misma y cortaba antes del update. Ahora es una función, `textoDeBitacora`.
  - **052 (en curso):** la regla abre y mueve por el motor. 🔴 Setteo → Agendado lo rechaza el motor
    (exige llamada con fecha), pero abrir directo en Agendado sí se permite: asimetría. **El link de
    Calendly no trae la fecha** (leído en la hoja de Tactical): hay que pedírsela a la API de Calendly
    con un token (A5). Desarrollo eligió usar la fecha de Calendly; falta el token.
  - **106 (en curso):** ruta, adaptador y sobres crudos. La revisión arregló un id no-UUID que daba 500 y
    un comentario que contradecía al código. El payload de los tests es inventado: falta el envío real.
  - 🩸 **Lección:** Kiro reportó "todo limpio" corriendo solo sus tests, y el guardián de vigencia cazaba
    una lectura de `deals` sin `vigente()`. La revisión corre `npm test` completo, siempre.
  - **Medido:** 973 tests, typecheck, lint y build limpios.
  - **Más tarde, con desarrollo:** los tokens de Calendly de los dos programas están en `.env.local` y funcionan
    (rol owner; los 10 ids de invitado probados de la hoja de Tactical salen con fecha). **ADR 0057:** el
    programa guarda su link de formulario y su token de Calendly en la base (segunda excepción de
    secretos), y no se activa sin los dos; **ticket 109**. El 107 tiene umbrales (48 h marca, 5 días
    muerta, un envío en medio la revive) y el aviso va **solo en la app**; revisar el correo después
    (plan §7 A2). Los programas se crean en `/ajustes/programas` (gerente y developer).
  - **Publicado:** `aa89e98` en `main`, desplegado en producción el 28-sep con los cuatro chequeos
    limpios. La ruta `POST /api/webhooks/formularios/<id>` está viva: con un id falso o no-UUID responde
    404 en JSON (no redirige a `/login`). Todavía **no existe ninguna fuente webhook** en la base:
    crearlas es el primer paso del envío real del 106.
  - **Pendientes de desarrollo:** el JSON de enlaces de pago
    (`ENLACES_PAGO_JSON`) y dar de alta a los closers reales en producción (007). Las 2 filas de prueba
    en las hojas NO se borran (son pestañas sincronizadas; desarrollo, 28-sep).
- **2026-09-27 (CIERRE 34, noche): el Estado lo manda el formulario; 051 y 105 hechos.** Sesión de desarrollo.
  - **Desarrollo:** *"el CRM NO se encarga de calcular ni calificar ningún lead; se confía en los valores que
    vienen del forms"*, con los nombres de la hoja. Son tres: `descartado` (sin recursos e incompleto
    caen aquí), `setteo_no_calificado`, `con_calendly`. El form sabe si agendó porque el Calendly está
    embebido en él. **ADR 0054 enmendado**; T2 queda en el repo desconectado mientras se decide **A8**
    (¿form o función del CRM por programa?, desarrollo lo duda). **D4 cerrada:** el 052 lee `leads.calificacion`.
  - **ADR 0055:** sus dos puntos cerrados (sobre crudo + 200; aviso en la app). Tickets **105** (fuente
    webhook), **106** (ruta + adaptador de Typeform, hito A) y **107** (aviso de fuente sin envíos; 🔴 el
    umbral por defecto es de desarrollo). 051 reescrito y 052 enmendado (solo abre deals desde el webhook).
  - **Migración 0027** (enum de tres valores), aplicada en `dev`. 🩸 El borrador de drizzle-kit casteaba
    los valores viejos sin traducirlos: reescrita con el `UPDATE` en medio. En `dev` no había filas
    calificadas.
  - ⚠️ **Los hashes de `drizzle.__drizzle_migrations` no casan con los archivos 0000-0011, 0013, 0014 y
    0016-0020** (sí con 0012, 0015 y 0021-0026). drizzle solo mira la última, así que no bloquea; lo más
    probable es que esos archivos se editaran después de aplicarse (comentarios o finales de línea). Sin
    investigar.
  - **105 casi hecho** (`1e00020`): migración **0028** en `dev` (`tipo_fuente` webhook, `sources.proveedor`,
    `sources.secreto_webhook`, CHECK de proveedor). El secreto lo escribe solo `rotarSecretoDeFuente` y
    nunca pasa por el molde (el molde escribe cada campo en `change_log`). El sync de Sheets ahora solo lee
    fuentes de hoja. **Recorrido visual hecho** con la sesión de desarrollo: crear webhook, URL, activar sin
    secreto (422), generar secreto (se ve una vez), activar con otra fuente activa (409), editar con el tipo
    bloqueado; el secreto no aparece en el HTML al recargar (comparado por hash) ni en `change_log`. La fuente de
    prueba "Typeform prueba (105)" se borró de `dev` con su rastro (desarrollo, 27-sep); "Formulario anterior"
    sigue inactiva a propósito (ADR 0039: sus envíos apuntan a ella). Falta forjar la acción como closer.
  - 🩸 **Bug viejo visto en el recorrido:** el molde escribe los campos jsonb en `change_log` como
    `[object Object]` (`aTexto` = `String`). Tarea aparte propuesta; puede que además esconda ediciones del
    mapeo en el diff.
  - **051 hecho** (Kiro, revisado): `estadoDesdeTexto` en `lib/ingesta/estado.ts` acepta los tres valores y
    las cuatro etiquetas exactas del Apps Script; lo demás entra sin Estado y, si es un envío completo, se
    reporta en `sinCalificar`. ⚠️ Para el 106: `Envio.estado` sale de `estadoHoja`, así que el adaptador de
    Typeform pone la variable `estado` en ese campo (o se generaliza el nombre).
  - **Medido:** 922 tests, typecheck y lint limpios con el 051 y el 105 juntos.
  - **Typeform configurado (desarrollo, 27-sep noche):** los dos formularios tienen la variable `estado` (texto,
    SIN valor base) y dos cálculos en la pregunta de pago (`descartado` / `setteo_no_calificado`),
    publicados. Typeform no deja condicionar sobre la pregunta de Calendly, así que "agendó" lo lee el CRM
    del link (ADR 0054, segunda enmienda; se construye en el 106). La pregunta de Calendly es obligatoria y
    ahora autocompleta nombre y correo del form (sirve al emparejador del 096). La variable `estado` NO
    llega a la hoja (solo al webhook), y 🚫 **nunca se reconecta la integración con Sheets**: reordena las
    columnas. El Partial Submit Point y el webhook se configuran con el 106, no antes.
  - 🩸 **Incidente (27-sep, ~23:25 a ~00:03):** el cálculo activó el `score` de Typeform, que **insertó la
    columna "Score" en la O** de las dos hojas y corrió todo un lugar (Submitted = P, Token = Q, **Estado =
    R**). Los Apps Script leen por posición: el enrutador leía el Token como Estado, **saltaba cada lead
    nuevo sin error** y avanzaba su contador; KPIs y tableros leían mal. Lo detecté leyendo la hoja (no
    desarrollo) porque las pruebas no se procesaban. Desarrollo aplicó el arreglo en vivo (constantes +1, `panel.gs` de
    Tactical, `lastProcessedRow` = 2639 / 4204 y `procesarLeadsNuevos`). Verificado: las 3 filas afectadas
    quedaron clasificadas (1 lead real de ComunicArte, Con Calendly; 2 pruebas, Descartado). Detalle y
    reglas en `work/retia/apps-script-sheets/README.md` (la copia de los scripts quedó al día) y en
    `docs/operations.md` §9. **Lección: "no llega a la hoja" no era lo mismo que "no cambia la hoja".**
  - **Pendiente de desarrollo:** borrar las 2 filas de prueba ("PRUEBA CRM - BORRAR") de la hoja principal y de
    Descartados en las dos hojas.
  - **Siguiente:** el 052 (ya desbloqueado) y el 106.
- **2026-09-27 (CIERRE 33): merge de las dos sesiones y el 103.** Sesión de desarrollo, noche.
  - **Merge** (`17d279d`): quedó el E2 de desarrollo B (está en `dev`); se descartaron el 043 y el 044
    duplicados de la sesión de desarrollo; se conservaron el 094 y los ADR 0054/0055. Subido.
  - **103** (Kiro, revisado): migración **0026** (`deals.cohorte_destino_id`, `motivos.tipo` con cuatro
    listas; los 8 motivos de `dev` quedaron `perdida`), aplicada en `dev`. El motor: cohorte destino
    aparte (la de origen no se muda), motivo de la lista de la flecha (P perdida, T29 reagenda, T15
    retroceso, R recuperación; A1/A2 aceptan cualquiera), solo el dueño o un administrador mueven (el
    administrador también los sin dueño, confirmado por desarrollo), "la llamada sucedió" mira la más
    reciente (bug de la segunda llamada), `deals.motivo_id` al perder, y `datos` escritos en la misma
    transacción que el movimiento (si se rechaza, no queda nada).
  - 🩸 **Lección:** dos personas tomaron E2 el mismo día sobre el mismo `main`, sin saberlo. Antes de
    tomar un ticket: `git fetch` y mirar el tracker de `origin/main`.
  - **Medido:** 880 tests, typecheck y lint limpios.
  - **ADR 0056** escribe las decisiones del 103 (cohorte destino, cuatro listas, quién mueve, datos en el
    mismo movimiento, la llamada más reciente, motivo al perder).
  - **Motivos (ticket 104, bloqueado por los closers):** desarrollo preguntó en qué se fundamentaban. Las cuatro
    LISTAS salen de la tabla de transiciones; los 8 motivos de `dev` **no**: se sembraron el 16-sep (ticket
    012) sin leer las hojas. Se leyeron todas las pestañas fuente de las DOS hojas: el equipo ya tiene
    una taxonomía idéntica en ambas (`_ListasDropdown`: FIN-1/2, FIT-1/2/3, FU-1..5, RD-1, PRA), llenada
    solo en el 27% de las llamadas de Tactical y el 5% de las de ComunicArte, con el resto del porqué en
    texto libre. Criterio de desarrollo: **basarse en lo que ya usan, estandarizarlo y mejorarlo solo donde haga
    falta.** La propuesta y las preguntas están en el ticket; su tabla sirve además de mapa para la migración.
  - **104 hecho, por decisión de desarrollo** (*"las que usan, estandarizadas, agreguemos las necesarias,
    descriptivas; reduce si se puede"*): son 13 motivos en frases completas (6 de perdida, 2 de reagenda, 3
    de retroceso y 2 de recuperación), cargados en `dev` por el molde con `scripts/cargar-motivos.ts`
    (idempotente). Las 8 semillas viejas se borraron porque ninguna tenía uso. El mapa de las subcategorías
    de la hoja para la migración quedó en el ticket.
  - **Bug arreglado:** `lib/catalogo/motivos.ts` no declaraba quién lo referencia (`calls`, `deals`,
    `deal_etapa_historial`), así que borrar un motivo usado reventaba con la FK en vez de desactivarlo.
    Hay un test.
  - **Usuario nuevo en `dev`:** `<correo-de-desarrollo>` como developer, que es el actor de los scripts
    (`SCRIPT_ACTOR_EMAIL` en `.env.local`, que estaba vacío).
  - ⚠️ Las pestañas `Cartera` de las dos hojas no tienen encabezado: un script que filtre datos personales
    por nombre de columna los deja pasar. Leerlas con cuidado.

- **2026-09-27 (CIERRE 32): E2 cerrada, el motor de etapas existe.** Desarrollo B, sesión de la tarde.
  Commits `134d293` a `5087b6a`, todos en `main`.
  - **Lock** resincronizado (`134d293`). No se reprodujo la falla de `npm ci` en Windows con npm 11;
    el lock nuevo solo agrega entradas opcionales de `@emnapi` y pasa `npm ci` limpio.
  - **043:** Seguimiento entra al enum (migración **0024**). 🩸 **`dev` ya tenía una 0024 que no estaba
    en el repo** (`ADD VALUE 'seguimiento'`, aplicada ~12:28 del 27-sep, casi seguro por desarrollo): la fila de
    `drizzle.__drizzle_migrations` no casaba con ningún archivo. Se alineó el repo **byte a byte** con lo
    aplicado (mismo SQL, mismo hash `8fefdd19578a`, mismo `when`), por eso `seguimiento` queda al final del
    enum. **Si desarrollo sube su 0024, se conserva una de las dos**: el contenido es idéntico. La tabla de
    transiciones es dato en `lib/deals/etapas.ts`; su test recorre las 121 combinaciones contra una matriz
    escrita a mano desde `structure.md` §3.1.
  - **044:** `queLeFalta(de, a, hechos)` en `lib/deals/requisitos.ts`. El requisito es de la **flecha**, no
    de la etapa destino (volver a En Contacto por A1 no pide contacto). El motivo es el id del catálogo.
  - **045:** `moverEtapa()` en `lib/deals/mover-etapa.ts` (no en `etapas.ts`, que se queda pura; ADR 0037
    corregida). Transacción real; el rastro es `deal_etapa_historial` y **no** `change_log` (lo decía
    `lib/crm/rastro.ts`), así que el motor es la excepción nombrada del guardián de rastro. Los hechos los
    lee el motor, nunca el llamador; un `Actor` sistema o usuario (403 si toma una flecha ajena); reja de
    concurrencia `where etapa = de` (409). Migración **0025**: `deals.acuerdo_pago` y
    `deals.fecha_limite_pago` (ADR 0053, adelantadas del 061) y `deals.fecha_seguimiento`.
    `lib/queries/saldo.ts` vuelve (ADR 0024): con monedas mezcladas el saldo es `null`.
  - **Tres decisiones de la sesión, para que desarrollo las revise:** (1) cohorte destino **sin columna**:
    Próxima Cohorte exige que `deals.cohort_id` sea una cohorte `futuro`; (2) "la llamada sucedió" = una
    llamada vigente con resultado `show`, `compromiso_pago`, `cerrada` o `perdida` mientras `calls` no
    tenga Grain (058); (3) crear un deal **también** vive en el motor (`abrirDeal`, 047).
  - **046:** `tests/motor-etapas-guardian.test.ts` caza `update(deals)` con etapa, SQL crudo,
    `editarConRastro` con etapa y la llave `desdeElMotor: true` fuera del motor; y `lib/crm/rastro.ts`
    rechaza la etapa de un deal en tiempo de ejecución si no viene del motor. Mordido en los dos sentidos.
  - **047:** `abrirDeal()`: a mano nace en 1, 2 o 6 con quien lo crea de dueño (6 exige producto + fecha
    límite); el sistema abre en 1 o 4. Primera fila de historial (`de` nulo) + rastro en una transacción;
    el lead tiene que ser del mismo programa; un segundo abierto es 409.
  - **Queda para quien llame al motor:** el 052 (abrir y mover desde el sync), `deals.motivo_id` al perder
    (hoy el motivo vive solo en el historial) y la reja de permisos por rol en la acción (quién puede mover
    qué deal).
  - **Siguiente:** A1 y A2 (desarrollo) desbloquean E3; sin ellas, el 094.
- **2026-09-27 (CIERRE 32, sesión de desarrollo en paralelo): 043, 094 y A1/A2 cerradas.** El 043 y el 044 de esta sesión se descartaron al fusionar (CIERRE 33): quedaron los de desarrollo B.
  - **043 hecho (Kiro, revisado):** `lib/deals/etapas.ts` con la tabla de `structure.md` §3.1 como dato
    (55 flechas de 121; T11 fuera; P desde las nueve abiertas; R solo a 2, 4 o 9; Completo solo sale
    por A2). Test de las 121 combinaciones contra una lista escrita a mano
    (`tests/etapas-transiciones.test.ts`). Corregido a mano: el comentario decía "ocho" abiertas y son
    nueve (el ticket se escribió antes de Seguimiento). **A1 quedó como cuatro flechas** (de Abonado a
    las cuatro etapas que llegan a él): el 045 tiene que elegir la correcta mirando el historial.
  - **Migración 0024** (`ALTER TYPE etapa_deal ADD VALUE 'seguimiento'`), generada y aplicada en `dev`
    por la sesión principal. Producción no existe todavía.
  - **094 hecho (Kiro, revisado):** `lib/auth/alcance.ts` (`programasVisibles` y derivados, con
    `esAdministrador` y el rol de vista). Lo usan el dashboard, el selector, el sidebar,
    `buscarPersonas` y `historialDePersona`; un programa ajeno es 404. Guardián en
    `tests/alcance-de-sesion.test.ts`. **Fuera a propósito:** `programasGestionablesPorUsuario` (otra
    pregunta: dónde se edita) y `/recursos`, que sigue mostrando recursos de todos los programas a un
    closer (si desarrollo lo quiere acotar, es ticket aparte).
  - **Medido:** 710 tests, typecheck y lint limpios, con los dos juntos.
  - **A1 → ADR 0054.** Leído el Apps Script de las dos hojas (`work/retia/apps-script-sheets/`): las
    mismas cuatro reglas, no un puntaje. Typeform puede mandar una variable de texto en el webhook
    (verificado en el payload de ejemplo). Desarrollo: T2 se queda como validador.
  - **A2 → ADR 0055.** Desarrollo: el programa sale de la URL ("cada programa tiene su forms URL asignado");
    los parciales llegan con un partial submission point.
  - **Quedaron abiertos:** los dos puntos recomendados del ADR 0055; la carpeta `.claude/sdd-cache/`
    (dejada por Kiro, sin tocar).

- **2026-09-27 (CIERRE 31): plan consolidado y documentación centralizada.** Solo documentos (y
  comentarios del código que citaban rutas borradas); sin lógica ni migraciones.
  - **Por qué:** Comercial dio luz verde. Desarrollo pidió el plan completo en un solo lugar, sin inventar
    nada, y después toda la documentación de `docs/` centralizada, sin perder lo valioso y sin ruido.
    Granola no tiene reuniones del CRM después del 24-sep; la de ese día ya estaba en el repo.
  - **Quedó así:** `docs/plan.md` (plan de implementación: tracks, orden §5, criterios §6, decisiones
    abiertas §7 con las fichas técnicas en §7.1, mapa y equivalencias de referencias viejas §8),
    `docs/overview.md` (la herramienta de principio a fin, los programas, roles e historias de usuario,
    métricas, alcance, criterios, historia, vocabulario), `docs/structure.md` (operación de hoy, flujos,
    motor de etapas con la tabla de transiciones, arquitectura, modelo de datos, ingesta, atribución,
    pantallas, sistema de diseño Tinta, mapa de las hojas, migración) y `docs/operations.md` (entornos,
    **URLs de cada programa**, variables, base, scripts, despliegue, secretos, incidentes, deuda, datos
    de validación). Se fundieron y se borraron: spec, plan v2, diseño, sistema de diseño, mapa de las
    hojas, glosario, auditorías e insumos (siguen en `git show da68cdf:<ruta>`).
  - **ADR:** 38 vigentes, reescritos para decir la decisión actual sin capas de enmiendas (0004 y 0037
    cambiaron de nombre de archivo). 16 retirados; `docs/adr/README.md` es el índice y dice dónde quedó
    lo vivo de cada uno, porque el código los cita. Desarrollo decidió no empezar de cero: se conservan los
    números.
  - 🆕 **Decisiones nuevas de desarrollo:** el `Estado` lo asigna el formulario con su scoring (A1, choca con
    T2); el webhook es nuestro y estándar para cualquier formulario (A2); **las URLs de cada programa se
    guardan completas en el repo** (revierte S-13; las hojas se siguen compartiendo solo con cuentas
    concretas).
  - **Medido:** 681 tests en verde, typecheck y lint limpios. 🩸 **`npm ci` falla** (lock sin
    `@emnapi/*`); un `node_modules` viejo tira 46 tests por falta del driver `postgres`. `DB_PROD` sigue
    vacía: producción en Supabase no existe.
  - **Tracker:** solo estado; 048, 049, 050, 051 y 053 pasan a `en curso`. Sus secciones narrativas se
    movieron a plan, ADR, overview y operations.
  - ⚠️ **Quedó sin tocar `insumo-fuera-del-repo`:**
    no está en git ni en el vault (apareció el 27-sep a las 11:42) y es una versión previa de la
    propuesta del 24-sep, sin contenido propio. Borrarlo sería irreversible: lo decide desarrollo.
  - **Siguiente:** que desarrollo cierre A1 y A2 (van a ADR con `/grill-with-docs`); con eso se crean los
    tickets del webhook y del Estado. Sin esperar: el 043 y el 094.

- **2026-09-24 (CIERRE 30): reunión con los closers; el track de implementación queda desbloqueado.**
  Solo documentos, sin código ni migraciones.
  - **Reunión:** desarrollo con closer A, closer B y setter A, 24-sep 3:35 pm. Transcript (pegado por desarrollo; el
    conector de Granola no lo sirve en el plan gratuito) con quién dijo qué en
    `docs/insumos/fleeting/2026-09-24-reunion-closers-crm.md`.
  - **Resultado:** propuesta §0. Validado: las 11 etapas, Grain para Atendido, Calendly por closer y
    programa, Setteo por reclamo, onboarding con `onboarded_at`. Nuevo: el Setteo viene ordenado por
    ingreso declarado (más de [n], más de [n]...) y recencia; el dolor número uno es registrar
    después de varias llamadas seguidas; acuerdos de pago conversacionales, pagar todo antes del inicio
    del programa (máximo a la mitad), piden nota + fecha límite; los closers no traen leads propios.
  - **Pendientes con personas:** setter A consigue la reunión con Pauta (UTM, prioridad altísima). Desarrollo
    arregla los push de Juanito (fuera del repo).
  - **Actualizados:** propuesta (§0 nueva, §2.1, §2.5, §3.7, §5 puntos 17-22, §6), tracker (banner y
    decisiones pendientes), AGENTS.md, tickets 043, 061, 070, 071, 086, 096 y 099.
  - **Desarrollo adoptó las tres recomendaciones** el mismo día: tabla de transiciones completa (D2), ADR 0053
    (acuerdo de pago = nota + fecha límite, enmienda el 0041, ticket 061 reescrito) y P1.
  - **Siguiente:** arrancar E2 por el 043.

- **2026-09-24 (CIERRE 29): dirección de producto y UI, solo documentos.** Sin código ni migraciones.
  Preparación de la reunión con Comercial (closers). Lo que quedó escrito:
  - **Documento de referencia y guía del desarrollo:**
    `docs/auditorias/propuesta-crm-y-reunion-comercial-2026-09-24.md` (copia de trabajo de desarrollo en
    `~/Downloads`). Está sujeto a cambios después de la reunión.
  - **ADR 0048 a 0052:**
    - 0048: un closer ve solo los programas de su membresía, y "todos los programas" en el Dashboard
      suma solo lo sumable.
    - 0049: Calendly cuelga cada llamada de su deal; si hay duda, la llamada queda suelta.
    - 0050: navegación por objetos, con Inbox y una tab Dashboard.
    - 0051: convención de UTM (tres se leen, dos se capturan, el closer va en `utm_content`) y el
      builder de links.
    - 0052: el rol Paid Trafficker.
    - Enmiendas anotadas en los ADR 0009, 0015, 0021, 0025, 0037, 0039, 0043, 0044, 0045 y 0046.
  - **Tickets 094 a 102** nuevos, y enmiendas en unos 25 existentes.
  - **Decisión de desarrollo del mismo día:** Seguimiento es la etapa 11; un deal tiene muchas llamadas y nunca
    se duplica; la conversión cuenta deals distintos.
  - La tabla de transiciones (ticket 043) y el Inbox quedan 🟡 hasta validarlos con los closers.
  - Actualizados también: spec, plan v2 §13, glosario, tracker, AGENTS.md, la revisión del 22-sep §5c,
    `design.md`, `design-system.md` y `estructura-bbdd.md`.
  - **Siguiente:** bajar lo que digan los closers en la reunión (preguntas en el documento §6).

- **2026-09-23 (CIERRE 28): decisiones pendientes enviadas a desarrollo por WhatsApp.** Sin cambios de
  codigo. Se le pidio cerrar D2 (transiciones: 1->4, 3->5, 5->9, 6->9, 8->10, retrocesos como
  segunda lista, donde vive la "fecha prometida"), los deals historicos (~[n]), D3, D4, D5, y un
  si/no rapido a R2-R5, R7, P1, T4 y `tz_fechas='UTC'` en `dev`. Se le dijo que con D2 + historicos
  arranca la etapa 2.
  - **Al llegar la respuesta:** volcarla en las secciones `Respuesta` de
    `docs/auditorias/revision-modelo-hubspot-2026-09-22.md` y ajustar los tickets 043, 044, 047,
    052 y 058.
  - R1/R11 quedaron resueltas de hecho por la mudanza a Supabase (ADR 0047); falta marcarlas asi
    en el documento.
  - El tracker va atrasado: 048-050 y T2 estan en codigo pero siguen como `todo`.
  - Sin esperar a desarrollo se puede tomar el 093 (filtros UTM) o el CI (R4).

- **2026-09-23 (CIERRE 27): paleta de la agencia.** Gerencia pidio blanco, negro y morado:
  el morado de Nubank (`#820AD1`) sobre blanco y un lila (`#B57BFF`) sobre negro.
  - Tokens en `app/globals.css`, contrato en `docs/design-system.md`.
  - El morado es el unico acento, **incluido el boton principal**: antes era verde y los botones
    iban en tinta.
  - La tinta azulada paso a negro neutro.
  - El verde queda solo como tono `exito`.
  - Se intensifico un poco a pedido de desarrollo B: fondo de trabajo `#f6f4f9`; `secondary` y
    `accent` en lila suave; el item activo del marco con fondo lila.
  - **No hubo recorrido visual con clics:** la extension de Chrome no estaba conectada. Desarrollo B
    lo reviso en su navegador.
  - 🩸 El `next dev` de desarrollo B, con horas corriendo, murio con "Jest worker encountered 2 child
    process exceptions" en `/programas/[slug]`, probablemente despues de que se intento levantar
    un segundo `next dev` sobre la misma `.next`. **Antes de arrancar un servidor, mira si ya hay
    uno en el 3000.** Si aparece ese error, se reinicia el servidor: no es un error del codigo.

- **2026-09-23 (CIERRE 26): calificacion (T2) y motor de scoring (T4).** Sin commit.
  1. **`lib/ingesta/calificacion.ts`** aplica las cuatro reglas del Apps Script con la
     configuracion de `sources.calificacion` (por fuente). `ingerirEntradas` califica cada envio y
     el lead toma la calificacion de su envio completo mas reciente.
  2. **Validado contra el historico real:** parte de los envios coinciden con el Estado de la
     hoja. Las 3 diferencias, todas de Tactical, estan en la ficha T4.
  3. **Migracion 0023, aplicada en `dev`:** solo agrega columnas.
     - `sources.calificacion`;
     - `submissions.calificacion / puntaje / version_puntaje`;
     - `leads.calificacion / puntaje`;
     - enum `calificacion_envio`.

     `leads.estado` **no se toca** (D4 sigue abierta).
  4. **El puntaje no tiene pesos a proposito.** No hay datos de venta con que calibrar; la ficha
     **T4** en el documento de revision lleva opciones, recomendacion y preguntas para desarrollo.
  5. La configuracion real esta en `scripts/seed-datos.ts`. **En `dev` las fuentes siguen sin
     `calificacion`**, y `esquemaFuente` (`lib/catalogo/fuentes.ts`) todavia no la edita: cargarla
     por el molde del ADR 0029 es parte del traslado (T3).
  6. 681 tests en verde; typecheck y lint limpios.

- **2026-09-23 (CIERRE 25): la ingesta ya escribe.** Sin commit.
  1. **`ingerirEntradas`** en `lib/ingesta/ingerir.ts` hace esto, en una transaccion, por lotes
     e idempotente:
     - construye los envios;
     - resuelve la identidad;
     - crea los leads;
     - hace upsert de los envios;
     - escribe los contactos con su envio de origen;
     - **recalcula** el resumen del lead desde sus envios (`change_log` solo para leads que ya
       existian).

     La frontera de programa se enforza con un 422 y no se escribe nada. Tests:
     `tests/ingesta-escritura.test.ts` (11). Suite en **666** verdes; typecheck y lint limpios.
  2. 🩸 **Migracion 0022, aplicada en `dev`.** `submissions_fuente_token_idx` pasa a
     `(source_id, token, es_parcial)`. Con el indice viejo, la parcial y la completa del mismo
     token (ADR 0036 punto 4) no podian convivir. Se comprobo el test contra el indice viejo:
     falla. Produccion todavia no existe; cuando exista, la 0022 entra con las demas.
  3. **Decisiones tomadas en el codigo, a revisar:**
     - dos versiones de una misma parcial se funden (gana la ultima posicion);
     - un reintento no reasigna el lead de un envio que ya tenia uno;
     - `numAplicaciones` cuenta tokens distintos;
     - los campos de perfil (nombre, cargo, etc.) **no** se llenan todavia: quedan en `respuestas`.
  4. **Siguiente:**
     - T2, la regla del `Estado` por fuente, encima de `ingerirEntradas`;
     - T1, el webhook: falta el payload real de Typeform;
     - T3, el script de traslado con `entradasDesdeMatriz` → `ingerirEntradas`.

- **2026-09-23 (CIERRE 24): la base se mudo a Supabase y la app tiene sistema de diseno.**
  Commits `11c563a`, `a95e25a` y `1a45a1f`, sin push. Decisiones del chat con desarrollo del 22-sep en
  `docs/auditorias/revision-modelo-hubspot-2026-09-22.md` §5b (S1-S2, T1-T3).
  1. **Supabase (ADR 0047, reemplaza al 0018).**
     - Driver: `drizzle-orm/postgres-js` con `prepare: false`. `ejecutarJuntas` es una
       transaccion real y corre en orden. Sale `@neondatabase/serverless`.
     - Guardian nuevo `tests/base-portable.test.ts`: nada fuera de `lib/db/` importa el driver.
     - Proyecto `dev`: ref `<ref-del-proyecto>`, region `us-east-2`, org de Retia en plan
       gratis.
       - `DATABASE_URL` va por el pooler en modo transaction (6543).
       - `DATABASE_URL_DIRECTA` va por el pooler en modo session (5432): la conexion directa es
         solo IPv6 y no resuelve desde la red de desarrollo B.
       - `.env.local` arma las dos URLs desde `SUPABASE_DB_PASSWORD`.
     - **Todavia no existe el proyecto de produccion** (`DB_PROD` vacia).
     - Base VACIA por decision de desarrollo: 22 migraciones aplicadas; sembrado con `seed:datos` y
       `seed:users`.
     - Usuarios: `<correo-administrativo>` (gerente) y `<correo-de-desarrollo-B>`
       (developer). `<correo-de-desarrollo-B>` quedo inactivo.
     - **Faltan los enlaces de pago:** el JSON lo tiene desarrollo.
     - 🩸 **Recien migrada, las 25 tablas eran legibles por `anon`** con la llave publica. La 0021
       las cierra con RLS sin politicas + REVOKE, y `tests/rls-en-todas-las-tablas.test.ts` exige
       RLS en cualquier tabla futura.
     - Data API **apagada** en el dashboard de `dev` (confirmado por desarrollo B el 23-sep): segunda cerradura sobre la 0021. Repetir en produccion cuando exista.
     - 🩸 Al cambiar de driver se cayo el build: `recursos-pantalla.tsx` (cliente) importaba
       `MONEDAS` de un modulo que arrastra `lib/db`. Con Neon (`fetch`) el cliente de la base
       se empaquetaba en el navegador sin error. `MONEDAS` quedo en `lib/monedas.ts` y dejo de
       estar escrita dos veces.
     - Probado de punta a punta: login con Google y dashboards contra Supabase, sin errores de base.
  2. **Sistema de diseno "Tinta"** (elegido entre Pizarra, Tinta y Cabina; comparacion en
     https://claude.ai/artifact/KRmpzsKbSk7ry8PuT92rCh).
     - Contrato en **`docs/design-system.md`**, lectura obligatoria desde AGENTS.md antes de
       tocar una pantalla.
     - Tokens en `app/globals.css`.
     - 🩸 **La app nunca uso Geist:** `--font-sans: var(--font-sans)` era circular y todo caia a
       la fuente del navegador. Arreglado.
     - Marco oscuro con `data-zona="marco"`, que redefine los tokens dentro de la barra.
     - Hoja clara en `PageShell`, tarjeta con `shadow-tarjeta`, `Badge` con cinco tonos de
       estado, utilidad `cifra`, y la tabla etapa -> tono para el Kanban.
     - **Las pantallas de administracion no se repasaron una por una:** heredan los tokens.
  3. **Siguiente (parte 2, T1-T3):**
     - escritura de la ingesta sobre `lib/ingesta/`;
     - regla del `Estado` por fuente;
     - webhook de Typeform (firma, `form_id` -> fuente, excepcion en `proxy.ts`);
     - traslado desde Sheets.
     
     Para el webhook falta **un payload real de Typeform** y confirmar si Typeform manda los
     envios parciales.

- **2026-09-22 (CIERRE 23) — Lo que se pudo adelantar sin decisiones: verificacion, zona
  horaria, limpieza e ingesta pura.** Commits `a12c43e`, `3331f03`, `b7b18bd`, `b9c99a9`, sin
  push.
  1. **Verificacion.** `npm ci` fallaba: al lock le faltaban los esbuild 0.28.2 opcionales.
     Reparado con `npm install`, sin cambiar versiones directas. Typecheck y lint limpios. **650
     tests en verde** (611 + 39 nuevos). En la corrida completa 4 tests dan timeout por carga, pero
     pasan solos.
  2. **053, zona horaria por fuente.** `parsearFecha(celda, zona)`; el sync pasa
     `sources.tz_fechas` fila por fila; una zona inexistente es 422 antes de escribir. 🩸 **El
     desfase de 5 h esta CONFIRMADO por evidencia documentada**
     (`flujo-de-leads-y-closers-retia.md:251-256`: `Submitted At` 23:05 sellado a las 18:08 de
     Bogota), no medido aqui porque **este checkout no tiene `.env.local`**. El codigo es
     **inerte** hasta poner `tz_fechas='UTC'` en las dos fuentes reales. Eso es escritura en
     `production` y pide el ok de desarrollo; despues el sync repara solo, con bitacora, ~[n] fechas.
  3. **Limpieza.**
     - `esquemaAbono` valida `dealId`.
     - Comentarios que citaban archivos borrados.
     - El byte NUL de `lib/closers/identidad.ts` pasa a escape: ya no es "binario" para `grep`.
     - 🩸 **`lib/queries/saldo.ts` y `tests/saldo-centralizado.test.ts` NO EXISTEN desde el corte
       0020**, aunque AGENTS.md y el ticket 060 hablaban de ellos como vivos. Anotado en los dos:
       el 060 los **recrea** desde `git show 722a47f^:lib/queries/saldo.ts`.
  4. **Ingesta pura (048-050), en `lib/ingesta/`.** Todo pasa por `construirEnvio`, que convierte
     una entrada en un Envio (una fila de hoja y un webhook dan lo mismo);
     `entradasDesdeMatriz` es el adaptador de Sheets y `resolverIdentidad` decide a que lead va
     cada envio. **Nada escribe en la base**, y los tres tickets siguen en `todo` con su avance
     anotado. Decisiones a revisar, escritas en los tickets:
     - correo y telefono no se promueven y quedan en `respuestas`;
     - "parcial" = fecha nula;
     - un telefono con menos de 7 digitos es un centinela;
     - hay que pasar los contactos que hoy viven en `leads` como `conocidos`.

- **2026-09-22 (CIERRE 22) — Revision del modelo HubSpot, la arquitectura y el plan; D1
  decidida.** Sesion sin codigo. Entregable:
  **`docs/auditorias/revision-modelo-hubspot-2026-09-22.md`**, con una ficha por decision
  (contexto, opciones, recomendacion, que toca, esfuerzo, `Estado`, `Decide`). El tracker lleva un
  aviso arriba: no tomar el 043 ni abrir E1b hasta cerrar las fichas. Commits `4a86bde`, `9283e0f`,
  `6e31a61` y el de este cierre, **sin push**.

  **Metodo.** Se leyeron los 46 ADR, la spec, el plan v2, los tickets 036-093 y el codigo. Se leyo
  **por API y solo en lectura el HubSpot de 30X** (portal `<portal-de-30x>`), de donde salieron las 10
  etapas. La Personal Access Key se canjea en `POST /localdevauth/v1/auth/refresh`, y el token de
  usuario **no puede** leer pipelines, flows ni forms: las etapas se reconstruyeron de las
  propiedades `hs_v2_date_entered_*`. Codex no participo porque no tenia cuota. Tests y typecheck
  **no se corrieron**: este checkout no tiene `node_modules`.
  ⚠️ La respuesta del canje devolvio la llave y quedo en el log de la sesion: **conviene rotarla**.

  **Lo que ensena 30X.** Tiene 15 pipelines, uno por programa, con ~11 etapas copiadas en cada
  uno; ~190 propiedades custom con duplicados; el dinero en campos del deal mas un pipeline de
  Cobranza; cuatro juegos de UTM mas `fbclid` y Ad IDs; y Calendly integrado. Retia acierta con
  las etapas globales, el dinero en tablas y el `jsonb`.

  ✅ **D1 decidida por desarrollo: el setteo VIVE EN EL DEAL.** Se conservan las 10 etapas del ADR 0037,
  sin enmienda. Consecuencias que quedan abiertas:
  1. El primer sync v2 crearia **~varios deals** en Pendiente Setteo ([n] Tactical + 901
     ComunicArte). Hay que decidir si solo para leads nuevos desde el corte o tambien historicos.
  2. El Kanban lleva la etapa 1 como tabla para reclamar, no como columna (070). El embudo reporta
     la conversion desde Setteo **y** desde Agendado: asi el [%] contra [%] son dos metricas
     correctas y no una disputa (065).
  3. Setteos que nadie toca: decidir si caen solos a Perdido ("sin contacto") despues de X dias.
  4. Reportar lo Perdido segun **de que etapa venia** (sale de `deal_etapa_historial`, sin etapa
     nueva).

  **Opinion sobre las etapas (22-sep), para sumar a D2 antes de congelar el pgEnum:**
  a) **Atendido** no puede depender solo del link de Grain: una llamada por WhatsApp o sin grabar
     deja el deal trabado. Debe entrar con Grain **o** con el closer marcando "sucedio".
  b) **Proxima Cohorte** sin cohorte destino (o fecha de retomar) se vuelve un cementerio.
     Exigirla al entrar, y que el deal reaparezca cuando esa cohorte abra ventas.
  c) El numero de etapa **no es el orden del embudo** (Re-agenda es la 3 y viene despues de
     Agendado, la 4). El 052 dice "deal en 4 o mas": comparar numeros da resultados raros sin
     error. Toda regla nombra la lista explicita de etapas.

  **Sigue por decidir (fichas del documento):**
  - D2: la tabla del 043 tiene huecos. Falta 1->4, nada lleva a 9, falta 3->5, 8 "terminal" choca
    con Perdido, el retroceso del 047 choca con la lista blanca, y la "fecha prometida" no tiene
    columna.
  - D3: Abonado cuenta como deal "abierto" y bloquea un upsell. La clausula `anulado_en IS NULL`
    del indice no esta en el ADR 0037.
  - D4: tabla `estado_hoja -> accion` por programa.
  - D5: UTM duplicado entre `leads` y `submissions`.
  - R1 + R11: `node-postgres` con Pool (transacciones reales). Hoy los tests corren
    `db.transaction` y produccion `db.batch`: el camino de produccion no lo prueba nadie. De paso
    la base queda portable a Supabase. **Supabase se evaluo y hoy no compensa migrar**; la
    decision es no cerrarse la puerta.
  - R2: rastro por triggers. Ojo: `lib/closers/identidad.ts:80` tiene un byte NUL literal que hace
    que `grep` lo trate como binario.
  - R3: Vercel Pro. Hobby es de uso no comercial y el cron es diario.
  - R4: CI. R5: Playwright. R6: capturar `utm_content`/`fbclid` en el formulario aunque no se lean.
  - R7: webhook de Calendly en E4. R8: la ingesta pensada para el webhook.
  - P1: operacion antes que analitica. P2: correcciones a E1b (el indice unico **no** impide
    empates por los NULL). P3: reducir `AGENTS.md` y este handoff.

  🩸 **Posible bug de hoy, sin medir:** `parsearFecha` fija `-05:00` (`lib/sheets/mapeo.ts:147`)
  y `sources.tz_fechas` no lo lee nadie. Si las hojas de Typeform vienen en UTC (scaffold §5.2),
  **todas las fechas tienen 5 h de desfase**. Medir contra una fila con hora conocida.

- **2026-09-21 (CIERRE 21) — `docs/insumos/notas-segundo-cerebro/`: el second brain entra al repo
  como material crudo, sin tocar codigo.** Sesion de documentacion pura, pedida por desarrollo para que su
  companero de trabajo tenga el mismo contexto del refactor sin acceso al vault.

  **Que se copio (verbatim, con una nota de procedencia arriba de cada uno):**
  `crm-retia-modelo-hubspot-scaffold.md` (el diseno consolidado), `crm-explicado-simple.md` (la
  version para explicarlo sin abrir codigo) y `insumo-fuera-del-repo` (la nota reconciliada de
  desarrollo sobre esa reunion — distinta del insumo crudo de Granola que ya vivia en
  `insumo-fuera-del-repo`, un nivel menos procesada; no son
  el mismo archivo).

  **Que se fusiono:** `flujo-de-leads-retia.md` y `flujo-closers-retia-sheets.md` del vault
  reconstruian lo mismo el mismo dia (2026-09-20, leyendo los dos Sheets y los `.gs` de Apps
  Script) y se solapaban tanto que desarrollo pidio juntarlos en uno. Veredicto sobre cual era mas
  *accurate*: no eran contradictorios, sino de distinta profundidad — donde se solapan,
  `flujo-closers-retia-sheets` es la mas confiable porque cada afirmacion cita su prueba en el
  codigo o en los datos (timestamps, conteos, el incidente real de los leads perdidos), y el
  propio `flujo-de-leads-retia` ya remitia a ella para esa parte. Resultado en
  `flujo-de-leads-y-closers-retia.md`: la primera nota como columna vertebral (cubre todo el viaje,
  de anuncio a cartera y atribucion), con la evidencia de la segunda inyectada donde correspondia,
  sin repetir cifras. **Los originales del vault quedaron intactos** — la fusion vive solo en el
  repo; si mas adelante desarrollo quiere que tambien reemplace las dos notas sueltas alla, queda
  pendiente de que lo pida.

  **Por que en `docs/insumos/` y no una carpeta nueva:** el repo ya tenia esa convencion para
  material crudo sin reconciliar (`fleeting/`, `historico-c2/`); `notas-segundo-cerebro/` es
  el mismo patron para las notas de analisis de desarrollo. `AGENTS.md` gano un sexto documento de
  referencia explicandolo, para que una sesion futura sepa que existe sin tener que encontrarlo por
  casualidad.

  Sin cambios de esquema, codigo ni tickets.

- **2026-09-21 (CIERRE 20) — La reunion con gerencia comercial abre la etapa E1b: el origen y la
  atribucion.** Sesion sin una linea de codigo: extraccion, medicion, tres ADR y nueve tickets.

  **De donde salio.** Primera reunion de stakeholder del rol de Ops. ⚠️ **Sin transcript** (el plan
  de Granola es gratuito y no los sirve), asi que se trabajo sobre las notas privadas de desarrollo —que
  se cortan a mitad de frase— y el resumen automatico. De las siete preguntas preparadas, solo dos
  dejaron rastro; cuatro mas las contesto desarrollo despues por chat. Insumo crudo en
  `insumo-fuera-del-repo`.

  🩸 **El hallazgo que ordeno todo.** Retia se organiza en cuatro areas (Gerencial, Comercial,
  Pauta, Media) y el dolor de Gerencia es *"cantidad de leads por area"*. `grep` sobre `docs/`
  devolvia **cero** para "area". Y el numero pedido, calculado hoy, **mostraria Comercial en cero**:
  un lead que trae un closer no deja rastro en ningun UTM. **No falla: miente**, que es la clase de
  bug de la que este repo ya sangro tres veces.

  🩸 **El segundo hallazgo, medido contra el esquema.** `ad_spend` guarda la campana en **texto
  libre** y el lead trae `submissions.utm_*`. **No se pueden cortar con la misma llave**, asi que no
  hay CPL rebanado sin comparar cadenas entre dos sistemas que no se hablan — el ADR 0030 otra vez.

  🩸 **El tercero, medido contra los consolidados C2 de operaciones.** `utm_content` significa
  **anuncio** en ComunicArte y **conjunto** en Tactical. Cualquier codigo que escriba "utm_content
  es el anuncio" esta bien en un programa y mal en el otro, **sin lanzar un error**.

  **Lo que se midio en vez de opinar.** Desarrollo pregunto si convenia normalizar `(correo, programa)`
  con una tabla `personas`. Consulta de solo lectura contra `production` (rama
  `br-withered-mud-b4cvvg80`, verificada por `neon.branch_id`): **[n] filas, [n] correos
  distintos, y solo 5 correos en los dos programas ([%])**. Se descarto: normalizar costaria una
  junta en cada consulta, reabriria la identidad a escala de empresa —la regla del telefono del
  ADR 0035 empezaria a cruzar programas— y **construiria el puente por el que un `join` cruza la
  frontera**, todo para modelar cinco filas. La visibilidad cruzada se da con una **proyeccion**
  (`otrosProgramasDelCorreo`, ticket 091) que **ninguna metrica usa**.

  **Decisiones de desarrollo, todas del 21-sep:** el area entra al CRM y agrupa leads **y** deals; el
  origen acepta que un lead llegue por humano; a los closers se les ensena el CRM completo **sobre
  el modelo, no sobre la app** (la UI que corre es la del MVP, sobre el modelo que se reemplaza); el
  enlace de captacion es por closer **y programa**; el lead traido **no se auto-asigna**; y el
  significado de cada campo UTM **se estandariza**, igual para todos los programas.

  **Lo que se escribio:** **ADR 0043** (el area agrupa, el programa es frontera, y por que no se
  normaliza), **ADR 0044** (el origen humano, el enlace, y el CPL deja de preguntar por `entrada`),
  **ADR 0045** (la campana, el patron con su nivel, y el emparejamiento determinista). Tickets
  **083 a 091** y la etapa **E1b** en el tracker. `AGENTS.md` gana dos restricciones no-negociables
  y tres filas de Contratos. `docs/agents/context.md` gana la seccion *El origen y la atribucion*
  y marca como **superadas** las definiciones v1 de Lead y Persona, que contradecian al modelo v2.

  ⚠️ **Enmiendas a tickets vivos:** el **067** ya no decide el grano de `ad_spend` (lo fija el 084) y
  el **070** gana el origen a la vista, sin lo cual la regla de "el closer revisa el UTM antes de
  reclamar" es inaplicable.

  ⏳ **La ventana que hay que respetar:** los tickets **086 y 087 son de la etapa 3**, no de la 5. El
  origen lo escribe la ingesta (ticket 048) y **lo que entre antes no se puede reconstruir**, porque
  *"este lead lo trajo closer B"* no esta escrito hoy en ninguna parte. No es que este mal guardado: no
  existe.

  🟡 **Queda abierto, y es de negocio, no de codigo:** ¿un lead que trae un closer cuenta distinto
  para su comision o su meta? Y le faltan a desarrollo B los **success floors** (sin umbral, el tablero de
  Gerencia no puede pasar de tabla a estado) y el **mapeo UTM → area**.

  🩸 **Apendice del mismo dia: desarrollo encontro un hueco en el ADR 0044 preguntando por otra cosa.** Al
  proponer que el CRM cree campanas, conjuntos y anuncios para generar links, salio que **la URL
  publica del formulario no existe en el esquema**: `programs` tiene `calendly_url` y `web_url`, y
  `sources` tiene `sheet_id` y `tab` — o sea **donde CAEN las respuestas, no donde la gente LLENA**.
  `grep` de `typeform|formUrl|form_url` sobre `lib/`, `app/` y el esquema: **cero**. El enlace de
  captacion del ADR 0044 **no se puede calcular hoy**: el diseno era correcto y le faltaba el dato.

  🎯 **Y la propuesta arregla el agujero que el 0045 habia dejado abierto.** Ahi se escribio que el CRM
  **no puede** imponer el estandar de UTM porque las macros se configuran en Meta. Si el CRM **genera
  el link** y el trafficker lo pega, **si puede**. El beneficio de fondo es mayor que el estandar: con
  macros hay **dos actos independientes que tienen que coincidir** (configurar Meta, escribir el
  patron); con el link generado hay **uno solo**, porque crear el anuncio produce el link **y** su
  patron de la misma fila. **No pueden discrepar por construccion**, que es el molde de
  `crearConRastro`.

  **Y obligo a corregir el 0045 otra vez:** `ad_spend` cuelga de la **pieza**, no de la campana. Meta
  reporta gasto por anuncio; con el gasto en la campana y los leads en el anuncio, **las dos mitades
  del CPL vuelven a cortarse a distinto nivel**. Nunca se prorratea: con gasto solo de campana, el CPL
  por anuncio dice **"sin desglose"**.

  **Y la respuesta a "¿va en recursos?" es no:** un recurso es material que un closer le manda a **un
  lead**; un link de campana es **infraestructura que existe para ser rastreada**. Dos dominios, dos
  pantallas (ADR 0033). Lo que si se comparte es **el generador**, que es una sola funcion para el link
  del anuncio y el del closer. → **ADR 0046**, ticket **092**, y el **086** gana la dependencia.

  📊 **Segundo apendice: se midio que se puede hacer HOY y salio un hallazgo que nadie buscaba.** Desarrollo
  pidio *"analizar los Leads que ya tienen UTM, es solo filtros"*. Medido contra `production`: **si
  para `utm_source/medium/campaign`**, que ya son columnas de `leads` con **[n] de [n] ([%])** —de
  ahi el ticket **093, sin dependencias**—; **no para conjunto ni anuncio**, porque `utm_term` y
  `utm_content` **no existen ni en columna ni en `raw`** (cero filas) y hay que promoverlos en la
  ingesta (ticket 049). Y el limite duro: **`deals`, `calls`, `abonos`, `submissions` y `ad_spend`
  estan TODOS en cero**, asi que filtrar hoy contesta *cuantos registros trae cada canal* y nada mas:
  **ninguna tasa tiene numerador**.

  🎯 **El hallazgo suelto:** la brecha de atribucion es **muy desigual entre programas** — Tactical
  tiene **varios leads sin UTM de [n] ([%])** contra **23 de [n] ([%])** en ComunicArte. Uno de cada
  cuatro leads de Tactical no tiene origen. **No es un bug del dashboard: es una pregunta para Pauta**,
  de las que valen plata.

  ✂️ **Tercer apendice, y encogio el diseno: desarrollo quito `utm_term` y `utm_content`.** Textual:
  *"no es necesario, usemos los otros 3 que tienen mas sentido."* El estandar queda en **source,
  medium y campaign**, y con eso **se borran tres piezas de maquinaria escritas horas antes**: el
  `pgEnum nivel_utm`, la tabla `piezas` (conjuntos y anuncios) del ADR 0046, y la regla *"el codigo
  nunca pregunta que significa `utm_content`"*, que existia solo para reconciliar dos convenciones.
  Tambien **se revierte** la correccion que bajaba `ad_spend` al anuncio: sin ese nivel, el gasto y
  los leads cortan igual por campana. **La inconsistencia medida se disolvio en vez de resolverse.**

  **Lo que cuesta, y se dijo una sola vez:** *"que anuncio esta vendiendo"* —que desarrollo B nombro como
  metrica de Pauta— **deja de ser contestable**. No es un aplazamiento, es una salida de alcance.
  Las dos columnas **se quedan vacias y sin leer** en `submissions`, marcadas en el comentario del
  esquema: borrarlas costaria una migracion sobre una tabla ya en `production` y el dato sigue en la
  hoja. **Cablearlas no tapa ningun hueco porque no hay hueco.**

  🎯 **Y su ultima frase afino algo que estaba mal planteado:** pidio que *"sin utm"* fuera una
  categoria propia *"para no perder visibilidad de los que no tuvieron nunca"*. Al escribirlo aparecio
  que **son DOS huerfanos distintos y fundirlos era el error**: **sin UTM** es un problema de
  **captacion** —el link no estaba parametrizado, **irrecuperable** para lo que ya entro, hoy 726 de
  [n]— y **(sin clasificar)** es un problema de **configuracion** —trae UTM pero falta el patron, se
  arregla con una fila y **repara hacia atras**—. Un tablero que diga *"800 sin atribucion"* no dice
  cual de los dos problemas tiene el negocio. Las dos van **siempre visibles y separadas**, y **"sin
  UTM" no es un estado de error**: es un hecho del lead.

  🎯 **El dato mas util de toda la reunion, y cambia un diseno:** gerencia comercial dijo que lo tedioso de su dia
  es *"no saber que decisiones tomar"*. El dolor **no es recolectar el numero ni leerlo: es que el
  numero no dice que hacer.** Por eso el ticket 090 es un tablero de **estados con accion**, no una
  tabla de cifras — y por eso los filtros libres del 089 son la **salida de emergencia** y no la
  puerta de entrada: un lienzo en blanco le devuelve justo el trabajo que dijo que no sabe hacer.

- **2026-09-22 (CIERRE 19) — Etapa 1 CERRADA y fusionada a `main`: el esquema del modelo HubSpot,
  de un solo corte.** Siete tickets (036 a 042) en 8 commits, una sola migracion, aplicada y
  verificada en `dev` (varios leads) y en `production` (varios leads, el mismo numero que antes
  porque `people` se RENOMBRA y no se re-crea). 611 tests en 54 archivos.

  ⚠️ **La ventana que el ticket 042 no nombraba, y que la proxima migracion de este tipo va a
  volver a abrir:** migrar `production` ANTES de desplegar deja la app viva consultando tablas que
  ya no existen, o sea **rota entre el `migrate` y el deploy**. No es evitable en el otro orden —el
  codigo nuevo necesita `leads`, que no existe hasta migrar—, asi que lo unico que se puede hacer
  es acortarla: migrar y desplegar seguido. Medida el 22-sep: se migro con el ok de desarrollo y se
  fusiono/desplego en la misma sesion.

  Lo que se decidio sobre la marcha, que no estaba escrito en los tickets:
  - **Desarrollo, 21-sep:** amputar todo camino de escritura de ventas en vez de reapuntarlo. Razon:
    crear una venta hoy es crear o mover un DEAL, y mover una etapa solo puede pasar por
    `moverEtapa()`, que nace en la etapa 2. Escribir `deals.etapa` a mano habria sentado el
    precedente que el guardian de la etapa 2 existe para prohibir.
  - **Desarrollo, 22-sep:** las filas que hay hoy en `dev` y `production` no importan; al final se hace
    la migracion y el sync arranca como paso final. Eso NO cambio la migracion a un
    drop-and-create: una migracion que borra la tabla de leads queda como archivo permanente, y
    que hoy los datos no importen es comodidad, no razon para dejar un explosivo en el historial.
  - `submissions.lead_id` es NULLABLE: un parcial de Typeform abandonado antes del correo no
    tiene lead al que colgarse, y con `notNull` el sync tendria que tirarlo en silencio.
  - `leadsDelRango` filtrado por closer devuelve `null`, no un numero: sin `responsableCloserId`
    no hay con que atribuir un lead, y el conteo del programa bajo el nombre de un closer habria
    sido una cifra creible y equivocada.
  - El rastro de un `update` guarda **los campos tocados**, uno por fila (ADR 0042, anotado).

  🩸 **Lo que se aprendio midiendo, y que ya esta en AGENTS.md:**
  - **El SQL de `drizzle-kit generate` es un borrador.** La 0020 salio con cuatro defectos: dos
    destructivos (expresaba el rename `people`->`leads` como DROP+CREATE, que habria borrado
    varios leads en dev y [n] en production; y dejaba 271 filas de `change_log` hablando de una
    tabla inexistente) y dos que la hacian reventar (DROP CONSTRAINT despues del DROP TABLE
    CASCADE que ya se los llevo; el indice unico de `sources` antes de desactivar la fuente
    vieja). Se reescribio a mano. El snapshot describe el esquema FINAL, no el camino, asi que
    reescribir el SQL no lo rompe.
  - **`generate` necesita un TTY** y falla explicito sin el. Se le dio un pty propio; la opcion
    por defecto de cada prompt es `create`, que es la segura.
  - **El guardian de vigencia cazo TRES lecturas de `deals` sin predicado escritas esa misma
    sesion**, y una de ellas era una pregunta que me habia saltado (¿las llamadas de un deal
    anulado salen en la ficha? Si, `incluyendoAnulados`). Es la prueba de por que va en la etapa 1
    y no despues. **Ojo con izar el predicado a una variable**: el guardian lee cadena por cadena.
  - **El indice de `deals` necesitaba `AND anulado_en IS NULL`**, que el ticket no pedia. Sin eso,
    quien registra un deal sobre el lead equivocado y lo anula no puede crear el correcto.
  - `dev` tenia 4 calls, 3 sales y 5 abonos del recorrido visual (production: 0). Se borraron
    ANTES de migrar, con guardia de rama, y fuera del archivo de migracion.

- **2026-09-21 (CIERRE 18) — Etapa 0 del plan v2 CERRADA. Sigue sin haber una linea de codigo:
  677 tests intactos, esquema sin tocar.**

  **PARA QUIEN ABRA LA PROXIMA SESION:** arranca la etapa 1 (tickets 036 a 042). Todo lo que
  necesitas esta en el repo; **ya no hace falta abrir el insumo del vault** para reconstruir el
  modelo, que era el "done cuando" de esta etapa.

  - **E0-1 · Ocho ADR nuevos, 0035 a 0042.** Promueven D1 a D6 del plan a decisiones registradas:
    0035 el Lead y sus contactos (`people` → `leads`, el telefono **une y marca**, nunca fusiona);
    0036 el Envio con todas las columnas y el `jsonb` que **no repite** las promovidas;
    0037 el Deal, las diez etapas como tipo y el **motor unico** (`sales` se disuelve);
    0038 anular ≠ Cierre Perdido; 0039 un programa, una fuente de leads; 0040 el sync por capas;
    0041 las cuotas pactadas son filas; 0042 todo movimiento deja rastro **desde el dia uno**.

  - **E0-2 · `docs/spec.md` enmendada** con las cinco del insumo §11 + dos: el kanban ENTRA, del
    onboarding entra solo `onboarded_at`, la comision entra, la cedula no, el Calendly se cierra
    en **PAT por programa** (era un supuesto abierto), y el "historico de C2" crece hasta ser la
    migracion one-time. La cabecera dice que secciones quedaron desactualizadas y que **mandan los
    ADR 0035-0042** donde discrepen: una spec a medias que no avisa es peor que una vieja.

  - **E0-3 · Siete ADR vigentes anotados** (0004, 0007, 0015, 0019, 0021, 0027, 0032), cada uno
    con su seccion `## Enmienda 2026-09-21` diciendo **que se conserva** y que cambia. Ninguno
    queda `superseded`: el 0007, por ejemplo, no se reemplaza, **se rodea**.

  - **E0-6 · 47 tickets nuevos, 036 a 082**, uno por cada tarea E1-1 a E7-6 del plan, mas los dos
    que ya existian y aterrizan en sus etapas (035 en E4, 021 en E5). El tracker se reorganizo en
    dos epocas: **E1 a E7 es el trabajo vivo**, F0 a F4 queda como historia.

  - 🎯 **desarrollo cerro E1-4, la unica decision abierta** (textual): *"Borrar todas. Porque eso era
    solo para la migracion inicial ya que todo se manejaba manual en Sheets... cuando el CRM se
    vuelva el centro, las llamadas solo van a vivir aqui. Lo unico que va a entrar de afuera son
    Leads crudos que llenan un forms de un programa."* Y la asimetria de la pauta: *"el costo de
    una campana... si toca indicarlo manualmente o traerlo de los Paid Traffickers; las pautas
    deben poderse asignar un costo."* O sea: `sources` = solo intake, la columna `destino`
    desaparece, y **`ad_spend` sobrevive pero deja de entrar por Sheets: se captura en el CRM**
    (ADR 0039, tickets 039 y 067).

  - ⚠️ **Y una correccion medida al propio plan:** el plan v2 §10 dice "las 5 filas de `sources`
    con destino != people". **Son 7**, verificado contra `dev` con una consulta de solo lectura
    (el plan conto las 5 filas de ComunicArte, que incluyen 2 de leads). No cambia la decision,
    pero la migracion del ticket 039 borra 7 y no 5. Es la regla de siempre: **antes de trabajar
    un dato heredado, verificalo; cuesta un comando.**

  - ⚠️ **Lo que la etapa 1 no puede olvidar**, escrito en los tickets: `Forms viejo` **se desactiva
    pero NO se borra** (sus personas y sus envios de la etapa 7 necesitan una fuente a la que
    apuntar), y el indice unico parcial de `sources` se crea **despues** de desactivarlo, en la
    misma migracion. Al reves falla: hoy ComunicArte tiene dos fuentes de leads activas.

- **2026-09-21 (CIERRE 17) — Se abrio la epoca v2: el CRM pasa al modelo HubSpot. Sesion de
  planeacion, cero codigo. 677 tests intactos.**

  **PARA QUIEN ABRA LA PROXIMA SESION:** el plan completo esta en `docs/plan-crm-v2.md` y esta
  **aprobado**. No lo re-discutas: ejecuta la etapa 0.

  - 🎯 **EL HALLAZGO QUE ORDENA TODO EL PLAN: `calls`, `sales` y `abonos` tienen CERO filas en
    `production`.** El CRM lleva varios leads sincronizados y **ni un solo registro operativo**;
    ningun closer lo ha usado nunca. Eso convierte disolver `sales`, colgar `calls` del deal y
    mover `abonos` en **cambios de esquema sobre tablas vacias**, no en migraciones de datos. El
    costo esta entero en el codigo (27 archivos mencionan `sales`). Y significa que **esta es la
    ventana mas barata que va a existir**: con varias llamadas encima, el mismo corte es un
    strangler de semanas. Salio de abrir la tabla, que es la leccion del CIERRE 16 aplicada.

  - 🎯 **Mas cosas muertas que nadie habia mirado, todas medidas el 21-sep:** `people.estado` esta
    en el default `cola_setteo` en **[n] de [n]** filas (el `pgEnum` no carga un bit, confirma
    F-01); **0** personas tienen responsable; **0** entraron por `crm`. Y **Vercel es plan
    `hobby`** (team `<equipo-de-vercel>`, verificado por API), asi que el cron solo puede correr **una
    vez al dia**: los 15 minutos del insumo no existen sin pagar Pro.

  - 🩸 **Una contradiccion del insumo, cazada midiendo.** El insumo §2.10 pide un indice unico
    sobre `sources.program_id` ("un programa, una hoja"). **Ese indice no se puede crear hoy:**
    ComunicArte tiene 5 filas con el mismo `program_id`, dos de ellas fuentes ACTIVAS de leads
    sobre el mismo archivo de Sheets. Desarrollo decidio una sola fuente por programa (D2) y se midio
    lo que cuesta leyendo las dos pestanas: `New form` [n] filas / varias personas, VIVA;
    `Forms viejo` 67 filas / varias personas, **muerta desde el 22/7**; de esas 65, **55 no estan en
    New form**. No se pierden (el CRM nunca borra un lead): se recuperan en la etapa 7, que es
    donde el insumo ya pone las pestanas viejas.

  - **Seis decisiones de desarrollo, argumentadas en `plan-crm-v2.md` §3 (D1 a D6).** Todavia NO son
    ADRs: la etapa 0 las promueve. En corto:
    1. **D1** `people` → `leads`. Se hace ahora porque con las tablas operativas vacias cuesta
       casi cero y despues es caro.
    2. **D2** un programa, una fuente de leads. Enmienda medida al insumo §2.10.
    3. **D3** **anular NO es Cierre Perdido.** Cierre Perdido es un resultado del negocio y
       cuenta en el embudo; anular es una correccion de tecleo y no cuenta en ninguna metrica.
       Fundirlos haria que un error de dedo se vuelva una venta perdida y **la conversion
       mentiria sin lanzar un error**. `anulado` es marca ortogonal a la etapa, no una etapa 11.
    4. **D4** el sync se dispara por capas: `onChange` de Apps Script como mecanismo principal,
       perezoso, manual, y el cron diario de red. Webhook propio despues.
    5. **D5** cuotas en tabla, no dos campos en el deal. `valor_cuota = saldo / num_cuotas`
       **asume cuotas iguales**, y el dia que un plan real no lo sea el numero es falso y no falla.
    6. **D6** un deal se edita cuando haga falta, y todo movimiento del CRM deja rastro.
       ⚠️ **Con una correccion a lo que pidio desarrollo:** lo que va de ultimo es la PANTALLA en Nerd
       Stats, **no el rastro**. El rastro se escribe desde la etapa 1, por la razon del ADR 0029.
       Retrofitearlo al final deja sin historia todo lo escrito antes, y **un historial de
       auditoria fabricado se ve identico al de verdad** (los 5 enlaces de PayPal con
       `change_log` en 0 siguen ahi de testigo).

  - **Los cuatro tickets abiertos se reordenaron:** **034 reemplazado** (absorbido por el plan;
    su backfill desde `people.raw` ya no aplica porque `submissions` lo reconstruye el sync v2),
    **021 congelado** hasta la etapa 5, **007 partido** (cargar a closer A sigue vivo; probar
    `registrarLlamada` queda obsoleto), **035 mudado** a la etapa 4.

  - **Lo que desarrollo debe decidir y no bloquea:** E1-4, las 5 filas de `sources` con
    `destino != people`. El caso incomodo es `ad_spend`, que el reporting va a necesitar.

  - **Pendiente transversal nuevo: la REVISION PROFUNDA DE LA UI** (desarrollo, 21-sep), `plan-crm-v2`
    §11. No es la etapa 6: es una pasada completa sobre la app entera, **despues** de la etapa 5.
    Razon: la UI de hoy se construyo ticket por ticket sobre el modelo viejo, asi que tras la
    etapa 5 va a estar corriendo sobre deals **con la forma de la epoca anterior**. Y nunca ha
    existido un criterio de UI escrito en este repo: hay ADRs para el dinero, los roles y el
    catalogo, para la interfaz ninguno. Cubre navegacion, primera vez, estados vacios, errores,
    el dia completo de un closer, **el celular**, y consistencia entre pantallas.

  - **Notion al dia (21-sep):** se cerro *"Disenar el pipeline de etapas del lead en el CRM
    (modelo HubSpot)"* (el diseno quedo consolidado, lo que sigue es construir) y se abrieron
    tres: **CRM v2 etapa 0** (p1, next), **CRM v2 etapa 1** (p2, next) y **Revision profunda de
    la UI** (p3, someday).

- **2026-09-20 (CIERRE 16) — Barrida de pendientes: 4 cerrados, 3 de ellos por VERIFICACION y no
  por codigo. 637 tests. `production` al dia.**

  **PARA QUIEN ABRA LA PROXIMA SESION, leer esto primero:**

  - 🎯 **DE SEIS DEUDAS QUE EL TRACKER DABA POR PENDIENTES, TRES YA ESTABAN RESUELTAS.** Es el
    hallazgo de la sesion y se repitio tres veces el mismo dia:
    1. **La prueba de concurrencia contra Neon** la listaba el CIERRE 14 como pendiente y el
       CIERRE 13 del MISMO dia la reportaba hecha, con numeros. Dos entradas del mismo dia
       contradiciendose.
    2. **`/api/cron/sync`** decia "falta probarlo de punta a punta" y llevaba **tres dias
       corriendo solo y bien** a las 07:52 de Bogota, seis corridas, las seis `ok`. Lo unico que
       faltaba era abrir la tabla.
    3. **S-02** decia *"el callback `jwt` no es testeable sin extraerlo de Auth.js"*. Esa frase
       **describia el arreglo** y se leyo dos semanas como un impedimento.
    **Una deuda fantasma cuesta lo mismo que una real.** Verificar antes de trabajar.

  - ✅ **S-12 (CSRF) cerrado, y resulto ser DIEZ LINEAS.** La deuda decia "migrar las mutaciones a
    Server Actions" y esa migracion ya habia pasado: se conto y queda **UN** handler que muta,
    `POST /api/sync/[programa]`. `exigirMismoOrigen` en `lib/auth/origen.ts`, 4 tests.
    **Una deuda descrita mas grande de lo que es no se ataca nunca.**

  - ✅ **S-02 cerrado en sus dos mitades.** La operativa contra `dev` (usuario desechable:
    `activo` → `quitar` → `INACTIVO`, la fila NO se borra) y la de codigo extrayendo el callback a
    `lib/auth/revalidacion.ts`, 11 tests, **mordidos quitando el arreglo para verlos caerse**.

  - ✅ **`/api/cron/sync` disparado de verdad contra produccion.** 401 sin secreto; con secreto,
    2 programas sincronizados en 3,18s. Personas [n] → [n], 0 corridas colgadas. **Y la
    corrida de Comunicarte guardo LAS DOS fuentes con sus conteos** (67 + [n]): F-07 / ADR 0031
    visto en produccion, no en un test.

  - ⚠️ **TICKET 030: entregado como `done` y lo devolvi a `en curso`.** Kiro implemento bien y
    declaro el pendiente en su reporte, pero marco el ticket cerrado con **las seis casillas de
    "Done cuando" en `[x]`, y las seis eran CIERTAS**. El problema eran los criterios: los seis
    dicen *"un producto"* cuando el **Objetivo** dice *"un producto, categoria, motivo, origen,
    plataforma o recurso"*. El backend sirve a los seis; la UI solo esta en productos.
    🎯 **Unos criterios mas estrechos que el objetivo dejan pasar un ticket a medias sin que nadie
    mienta en ningun paso.** Se agrego el criterio que faltaba en vez de solo destildar casillas.
    (Y la UI faltante fue decision MIA: le prohibi tocar `/ajustes/catalogos` por el rediseno de
    plataformas.)

  - 🩸 **EL GUARDIAN DEL MOLDE ERA DECORACION, Y SE COMPROBO INYECTANDO EL BUG.** La conversion
    del test "el molde nunca borra" → "solo borra por `borrarSiNoSeUso`" dejo la rama de
    `molde.ts` comprobando unicamente que el archivo **contuviera** la cadena `borrarsinoseuso`.
    El archivo la contiene siempre: ahi se define la funcion. Se le metio un `db.delete()`
    clandestino en otro metodo del molde y **el guardian paso en verde**.
    Ahora exige UN solo `.delete(` en el archivo y que caiga DESPUES del inicio de
    `borrarSiNoSeUso`. Mordido en tres sentidos: no marca el codigo bueno, caza el DELETE
    clandestino, y caza un catalogo borrando a mano.
    **Un guardian que no se puede hacer fallar es decoracion, y se ve identico a uno que funciona.**

  - ✅ **Extraido `exigirAccesoAlPrograma` a `lib/catalogo/acceso-programa.ts`.** Estaba privado
    dentro de `productos.ts` y recursos lo necesitaba. Lo importan productos, recursos y
    enlaces-pago, con el mensaje de 403 parametrizado (a un brochure no se le dice "un programa
    donde no vendes").

  - **Decisiones de desarrollo del 20-sep, todas ya escritas donde corresponde:**
    1. **Plataformas de pago por TABLA PUENTE** (ADR 0034, migracion 0019). Y ojo con el camino
       descartado: meterle `program_id` a `plataformas_pago` obligaba a aflojar el indice unico
       sobre `lower(nombre)`, o sea **PayPal pasaba a ser dos filas** y una consulta de caja por
       plataforma mostraria dos medios de pago donde hay uno, sin lanzar un error.
    2. **Una plataforma SI puede existir sin programa** (queda invisible). Lo que no puede existir
       sin programa es el METODO de pago, o sea el ENLACE, **y eso ya se cumplia** desde el 022.
       Desarrollo corrigio mi mala lectura el mismo dia; el ADR 0034 lleva la correccion escrita.
    3. **La tabla puente se gana su lugar por los abonos SIN enlace** (transferencia, Zelle). Si
       todo cobro pasara por un link, el vinculo se derivaria de `enlaces_pago` y la tabla
       sobraria.
    4. **`/ajustes` deja de ser exclusivo de gerente**; la guarda baja a cada subpagina.
    5. **`estado` y `etapa` son DOS campos** (ver el ticket 034). Desarma la tension de "dos
       escritores sobre el mismo campo" sin negociar nada.
    6. **Comprobante por link Y por foto** → ticket 035, con el analisis de crecimiento y de
       control de acceso ANTES de codear.
    7. Closer A y la prueba de llamada real se posponen a la salida a produccion full.

  - **La migracion 0019 se aplico a `production` con el ok de desarrollo** y el backfill va DENTRO de la
    misma migracion: una plataforma sin vinculos es invisible, asi que entre crear la tabla y
    llenarla **los selectores de plataforma saldrian vacios en toda la app**. Y asocia todas con
    todas a proposito: derivar de `enlaces_pago` habria dejado PayPal solo en `comunicarte` y
    **Tactical Investor perderia PayPal sin que nadie lo decidiera**. Una migracion preserva el
    comportamiento de hoy; la decision de negocio la toma un humano en la pantalla.


- **2026-09-19 (CIERRE 15) — Documentacion de arquitectura sincronizada.** El PR #3 fue fusionado
  en `main` (commit `3887a8e`) y dejo **605 tests**, typecheck y lint limpios. Se agrego ADR 0033 y
  la regla durable en `AGENTS.md`: la estructura se organiza por dominio, no por tipo tecnico ni
  por cantidad de lineas; los tipos/helpers puros viven junto al dominio; las extracciones son
  incrementales, conservan contratos y requieren tests. El primer paso ya aplicado agrupa
  `components/admin/` y `components/resources/`. Quedan como deuda separada las fronteras de
  `mi-dia-registro`, dashboard y schema, que no deben moverse sin una frontera verificable.

- **2026-09-19 (CIERRE 14) — Cambios de auditoria aplicados y validados.** Se cerro el alcance
  servidor de `registrarLlamada`: usuario activo, membresia activa y `personId` perteneciente al
  programa. `/recursos` dejo de hacer N+1 al cargar historiales, y las etiquetas de anulacion de
  llamadas usan el dia de Bogota. `registrarAbono` ahora bloquea la venta y calcula/valida/inserta
  el abono en una sola sentencia SQL, con la bitacora del sobrepago dentro de la misma operacion;
  se corrigieron los valores nulos opcionales para que se emitan como `NULL` valido. Se agregaron
  fixtures y pruebas de regresion. **603 tests pasan, typecheck y lint limpios.** El cierre 15
  actualiza el conteo y documenta la reorganizacion inicial aplicada después.
  Sigue pendiente el ticket 034/ADR 0032 (ownership y categorias dinamicas del pipeline), las
  enmiendas de permisos de 013/023 y el snapshot 021.
  ⚠️ **Corregido el 20-sep:** esta entrada listaba tambien "una prueba de concurrencia contra
  Neon" como pendiente, y **estaba vieja**: el CIERRE 13 del MISMO dia ya la reporta hecha, con
  numeros (dos `sincronizarPersonas` en paralelo sobre el mismo programa, una devolvio [n]
  personas y la otra un 409, UNA sola fila en `sync_runs`, y el zombi de 30 minutos cerrado por
  el reaper). Dos entradas del mismo dia se contradecian. **Una deuda fantasma cuesta lo mismo
  que una real**, asi que se verifica antes de re-trabajarla.

- **2026-09-19 (CIERRE 13) — El 016 cerrado, F-04 y F-05 tachadas, y siete decisiones de desarrollo
  que convierten F-01 en el ticket 034. 598 tests.**

  **PARA QUIEN ABRA LA PROXIMA SESION, leer esto primero:**

  - ✅ **016 CERRADO** (Kiro implemento, esta sesion reviso y completo). `/ajustes/fuentes` deja de
    ser de solo lectura: se crean, editan, prueban y activan fuentes desde la pantalla, y el mapeo
    efectivo se combina **campo por campo** —fuente gana sobre la plantilla del programa, la
    plantilla sobre el defecto del codigo— en `lib/sheets/plantilla-lead.ts` (ADR 0019).
    Migracion **0018** (`programs.plantilla_lead`) aplicada en `dev`, **falta en `production`**.
    **Es lo que sostiene el criterio 4 de la spec**, el unico de los 6 que nunca se ha ejercido.

  - 🎯 **El hueco que dejo mi propio diseno, y lo encontro Kiro.** Yo decidi "probar al activar, sin
    bandera" justo para evitar estado rancio... y el estado rancio volvio por la otra puerta:
    **editarle el mapeo a una fuente ya activa la dejaba activa y rota.** El arreglo no es
    re-probar y desactivar, es **rechazar el cambio**: asi el invariante deja de ser "se probo al
    activar" y pasa a ser **"una fuente ACTIVA siempre tiene un mapeo que cuadra"**, que es mas
    fuerte y no tiene estado que envejecer. La edicion legitima (la hoja cambio un encabezado y el
    mapeo se ajusta) pasa la prueba, asi que la reja no estorba. Mordido en los dos sentidos y
    **probado quitando el arreglo para ver el test caerse**.

  - ✅ **F-04 hecha.** Los UPDATE del sync pasan por `ejecutarJuntas` en lotes de 200: **una
    peticion HTTP por lote** en vez de una por persona. No era un bug activo —una corrida normal
    actualiza ~6 filas— era una bomba: el dia que un ajuste de mapeo tocara a las [n] serian
    [n] viajes y ~235s contra un techo de 300s.
    **No se uso `UPDATE ... FROM (VALUES ...)`**: habria necesitado una plantilla `sql` con una
    tabla adentro, que es el footgun de las columnas sin calificar. `ejecutarJuntas` ya existia.
    ✅ **Verificado contra Neon, no solo contra PGlite** (son caminos DISTINTOS: batch vs
    transaccion): se ensuciaron 250 nombres en `dev` y el sync reparo 247 en 6,3s.
    🩸 **Y de paso me mordio a mi:** los 3 que no reparo son personas `entrada: crm`, que no estan
    en la hoja — el sync hace bien en no tocarlas—, pero yo ya les habia pisado el nombre sin
    forma de restaurarlo. **Me salvo `change_log`**, que tenia los tres nombres originales. Eran
    datos de prueba de recorridos viejos, asi que no se perdio nada real. **Leccion: ensuciar datos
    para probar algo exige saber de antemano como se restauran.**

  - ✅ **F-05 VERIFICADA MUERTA sin escribir codigo.** Se re-parseo con el parser de hoy el
    `raw.fechaAplicacion` de las personas de `production` con una sola aplicacion: **[n]
    coinciden exacto, 0 difieren**. Se auto-reparo el 18-sep al entrar las fechas en
    `CAMPOS_COMPARABLES`. 🎯 **Una deuda vieja se VERIFICA antes de trabajarla.**

  - 🎯 **F-01 cambio de direccion y se convirtio en el ticket 034 + ADR 0032.** La propuesta que
    dormia en el tracker era traducir los valores de la hoja a nuestro enum. **Desarrollo la rechazo:
    "no debe haber nada hard coded".** Lo que se midio para decidirlo: `people.estado` es un
    `pgEnum` **decorativo** —las personas estan en el default y **ningun `if` del codigo
    depende de su valor**—, y el dato de la hoja **ya esta en `people.raw` para varias personas**,
    asi que no hace falta re-sincronizar para poblarlo. El caso que justifica "combinar" aparecio
    solo en los datos: `📅 Con Calendly` y `📅 Con Calendly (Juanito)` son la misma categoria en
    dos programas. **Desarrollo lo quiere en su propia sesion.**

  - **Decisiones de desarrollo del 19-sep, todas ya escritas donde corresponde:**
    (1) F-01 sin nada hardcoded, en sesion propia → ticket 034 + ADR 0032.
    (2) F-04 de una → hecha.
    (3) **Todas las fechas son de Bogota** → regla dura nueva en AGENTS.md.
    (4) F-06: "desaparecio de la hoja" es una categoria mas → entra en el 034; **nunca se borra**.
    (5) Retencion: **para siempre**, ni el lead ni `raw`. La deuda pasa a ser de ESCALA (abajo).
    (6) CSRF: si, pero como fix rapido en sesion propia.
    (7) **Habeas data cerrado**: desarrollo hablo con el equipo, no hay obligaciones extra.

  - **Dos supuestos mas cerrados:** el snapshot en PDF lo toman **los dos roles** (el 021 deja de
    estar bloqueado, sigue de ultimo), y los closers **si** agregan recursos y crean plataformas de
    pago, con dos asimetrias declaradas (un closer no crea un recurso GLOBAL; una plataforma no
    tiene programa, asi que ahi no hay membresia que acote). **Las enmiendas a los tickets 013 y
    023 quedan SIN implementar.**

  - ✅ **TODO QUEDO EN `production` Y DESPLEGADO.** La 0018 se aplico con el ok de desarrollo **despues
    del push**, y ese orden importo: el codigo del 016 lee `programs.plantilla_lead`, y
    `sincronizarPersonas` selecciona TODAS las columnas de `programs`, asi que entre el push y la
    migracion **el sync de production habria reventado con *column does not exist***. No paso
    nada porque el cron corre a las 7am y la ventana fueron minutos, pero es la misma leccion de
    la 0016/0017 en la otra direccion.
    🎯 **La regla general que queda: una migracion aditiva se puede aplicar antes O despues del
    deploy, pero si el codigo nuevo LEE la columna, "despues" tiene una ventana. Mira que lee el
    codigo que estas desplegando, no solo si la migracion agrega o quita.**
    Verificado despues: 19 migraciones, `plantilla_lead` nullable, los dos programas en `null`
    (heredan el defecto), varias personas intactas, deploy `f1085fa` vivo.

  - 🔭 **PIPELINE DE ETAPAS: sesion propia, y es mas grande de lo que parecia** (desarrollo, 19-sep, al
    cerrar el dia). La pregunta que quedo del embudo —¿en que ORDEN van las categorias, y
    `📞 Setteo No Calificado` es una etapa o una salida?— **no se responde improvisando**: desarrollo
    quiere mirar como HubSpot modela etapas y pipelines y copiar el modelo probado, para que un
    closer vea exactamente donde esta cada lead y lo pueda mover. Tarea de Notion creada con
    prioridad 1; **bloquea el ticket 034**.
    ⚠️ **Al escribir esa tarea se destapo una tension de arquitectura que nadie habia visto:**
    el ADR 0004 dice que **Sheets es la fuente de verdad de los leads**, y el 034 asume que la hoja
    es la duena de `estado`. Un pipeline donde el CLOSER mueve el lead hace que el CRM sea el dueno
    de la etapa. Las dos a la vez son **dos escritores sobre el mismo campo**, la forma exacta de
    bug que este repo ya conoce: cifras que no cuadran **sin lanzar un solo error**. Hay que
    decidir quien manda antes de codear el 034.
    🎯 **Sale de una regla que vale para todo: cuando una funcion nueva implica que alguien
    ESCRIBA lo que hoy solo se LEE de una fuente externa, la pregunta "¿quien es el dueno del
    campo?" hay que hacerla antes, no cuando los numeros discrepen.**

  - ⚠️ **Kiro cerro sin reportar DOS veces hoy** ("tengo tareas en background corriendo"), y las dos
    veces habia trabajo real en disco. La segunda si entrego reporte completo despues. **Verifica
    por tu cuenta antes de creerle, y antes de darlo por muerto revisa `git status`.**

- **2026-09-19 (CIERRE 12) — F-03 y F-07 eran el MISMO bug, y el enunciado de la deuda estaba
  mal escrito desde agosto. ADR 0031, migraciones 0016 y 0017 en `dev` y `production`.**

  **PARA QUIEN ABRA LA PROXIMA SESION, leer esto primero:**

  - ✅ **F-03 y F-07 cerradas, con migracion aplicada en las DOS ramas.** Estaban anotadas como
    deudas sueltas y son la misma: `lib/sheets/sync.ts` documentaba desde siempre que las personas
    se sincronizan **por programa** (se leen todas las fuentes juntas y se deduplica sobre el
    conjunto), pero la corrida se guardaba colgada de `fuentes[0].id`. De ahi salen las dos: no
    habia llave por programa sobre la cual poner un candado (F-03) y la bitacora nombraba una
    fuente de varias (F-07). Una columna, `sync_runs.program_id`, cierra las dos.

  - 🩸 **EL HALLAZGO, y sale de mirar las filas de `production` en vez de releer el ticket:**
    F-07 estaba escrita como *"corrida atribuida a la primera fuente"*, y eso **no era cierto**.
    La consulta de fuentes **no tiene `ORDER BY`** —el `sort` por `orden` ocurre despues, solo para
    leer— asi que `fuentes[0]` era la fila que Postgres devolviera de primera: **la atribucion era
    NO DETERMINISTA**. En `production`, de las 3 corridas de Comunicarte una quedo bajo un
    formulario y dos bajo el otro, sin que nada hubiera cambiado. Yo mismo repeti el enunciado malo
    en dos mensajes antes de abrir los datos.
    🎯 **La leccion: el enunciado de un bug viejo es una hipotesis, no un hecho. Lee las filas
    antes de repetirlo.** "La primera" sonaba a una regla; no habia ninguna regla.

  - 🎯 **El candado es el INSERT, no un lock.** Indice unico parcial
    `sync_runs_una_corriendo_por_programa_idx ... WHERE estado = 'corriendo'`, mismo molde que
    `cohorts_una_activa_por_programa_idx`. Con `neon-http` no hay locks de sesion (ADR 0018), asi
    que la exclusion mutua vive en la base (ADR 0005). **No hay candado que pedir ni que acordarse
    de soltar:** la fila que dice "estoy corriendo" ES el candado. 23505 → `SyncEnCursoError` (409),
    que el cron cuenta como `omitidos` y no como `fallidos`: contar el candado funcionando como una
    rotura haria que el numero dejara de significar algo el dia que algo se rompa de verdad.

  - ⚠️ **El reaper es la mitad que no se puede olvidar.** Sin el, una funcion que se cae deja la
    fila `corriendo` para siempre y **el candado pasa de proteger a bloquear**: el sync no vuelve a
    correr nunca y nadie se entera. Cierra como `error` las corridas de mas de
    `MINUTOS_ANTES_DE_DAR_POR_MUERTA` (10 = 2x el `maxDuration = 300` de las rutas, no un numero
    de gusto).

  - 🎯 **LA TRAMPA, que es la pieza mas transferible: un guardia que escribe en el recurso que
    protege tiene que probar que NO lo toca cuando rechaza.** El `try/catch` grande de
    `sincronizarPersonas` termina marcando `corrida.id` como `error`. Meter el candado adentro
    parece lo natural y hace lo contrario de lo que el candado existe para hacer: un sync rechazado
    **marcaria como error la corrida VIVA de otro proceso**. El reaper y el insert van fuera, y hay
    un test que lo muerde (despues del 409 la primera sigue `corriendo` y sin `errores`).

  - ✅ **Mordido contra Neon de verdad, no solo contra PGlite.** Dos `sincronizarPersonas` en
    paralelo sobre el mismo programa: una devolvio varias personas y la otra un 409, con **una sola
    fila** en `sync_runs` (la rechazada no creo nada, la viva no se marco). Y un zombi insertado a
    mano con 30 minutos quedo cerrado como `error` con su motivo mientras la corrida nueva
    arrancaba. La corrida guardo **las dos** fuentes con sus conteos: `Formulario anterior (67)` +
    `Formulario actual ([n])` — F-07 vista de frente, porque con el codigo viejo esa corrida se
    habria etiquetado con UNA de las dos.

  - 🎯 **Afinada una regla de AGENTS.md midiendola, porque estaba escrita mas ancha de lo que es.**
    "Dentro de una plantilla `sql` las columnas salen SIN calificar" no es general: **lo que
    desactiva la calificacion es meter una TABLA en la plantilla** (`${people}`). Una plantilla que
    solo referencia columnas las sigue calificando — `sql`${syncRuns.fuentesLeidas}`` dentro de un
    select con join se renderiza `"sync_runs"."fuentes_leidas"`, comprobado con `.toSQL()`. La
    conducta no cambia (nada de subconsultas correlacionadas) pero no hay que desconfiar de un cast
    de tipo sobre una columna. **`query.toSQL().sql` cuesta un comando y responde de verdad.**

  - 🩸 **El guardian del ADR 0012 me mordio a MI.** El docblock que escribi en `lib/db/schema.ts`
    nombraba "Comunicarte", y `tests/contrato-extension.test.ts` prohibe nombres de programa en
    `lib/`, `app/` y `components/`. Lo detecto Kiro al correr el suite. Reformulado a "un programa
    con dos formularios activos". El guardian funciona incluso contra quien lo respeta de memoria.

  - ⚠️ **Esta migracion NO es aditiva, y por eso la regla del CIERRE 10 no alcanza.** `program_id`
    entra NOT NULL y `source_id` se va, asi que hay una ventana en la que el esquema y el codigo
    desplegado no se entienden **en cualquiera de los dos ordenes**. Se asumio con el radio medido:
    lo unico que toca `sync_runs` son `/nerd-stats` (developer) y `/ajustes/fuentes` (gerente) mas
    el sync; **ninguna pantalla de closer** (`/mi-dia`, `/programas/[slug]`, `/personas/[id]`,
    `/recursos`) lee esa tabla, y un sync que falla no deja nada a medias porque el insert de la
    corrida falla antes de escribir una sola persona y el siguiente recalcula desde cero.
    🎯 **Para la proxima migracion destructiva: la pregunta no es "¿migro antes o despues?", es
    "¿que pantallas leen esta tabla y quien las usa?".**

  - ✅ **`production` verificada DESPUES de migrar, contra el snapshot tomado ANTES:** 18
    migraciones, `source_id` fuera, `program_id` NOT NULL, el candado existe, las 6 corridas
    historicas conservan su programa exacto (3 comunicarte + 3 tactical, identico al snapshot),
    cero huerfanas, varias personas. Migrar sin tomar el snapshot antes habria dejado el backfill
    sin nada contra que comprobarse.

  - **Dos tareas de Notion cerradas** por el chequeo del embudo, las dos con trabajo terminado y
    tarea abierta: *ticket 028 "ver como" del developer* (hecho el 18-sep) y *Pedirle a operaciones el
    .env.local* (hecho el 16-sep). El patron del CLAUDE.md otra vez: **trabajo terminado que no
    cierra su tarea se ve identico al pendiente.**

  - **Kiro implemento el codigo y los tests; las migraciones las genero y aplico esta sesion**
    (regla de AGENTS.md). Ojo: **Kiro cerro sin reportar la primera vez** ("tengo tareas en
    background"), asi que la verificacion la corrio esta sesion por su cuenta antes de creerle;
    despues si llego su reporte y coincidio. **577 tests, typecheck y lint limpios.**

- **2026-09-18 (CIERRE 11) — El recorrido REAL en production destapo que `desarrollo` y `mani` eran
  dos closers. ADR 0030, migracion 0015 y un guardian. Queda un borrado por correr.**

  **PARA QUIEN ABRA LA PROXIMA SESION, leer esto primero:**

  - ✅ **LOS DATOS DE PRUEBA DEL RECORRIDO YA NO ESTAN.** Desarrollo corrio
    `scripts/_limpiar-recorrido-prod.ts -- --escribir` (el clasificador de permisos bloqueo el
    borrado desde la sesion, correctamente, igual que en el CIERRE 7). Se fueron 6 filas de negocio
    —2 llamadas, la venta de [monto], el abono de 800, la persona `hola@test.com` "Thisa Test" y
    el recurso "Test"— mas sus 11 filas de `change_log`. Cada una por su uuid exacto, no por un
    `where origen = 'app'` que se habria llevado tambien lo que el equipo registre manana.
    **Verificado despues por una consulta aparte**, no por la salida del script: `production` queda
    en 0 llamadas / 0 ventas / 0 abonos / 0 recursos / 0 personas del CRM, con las **personas
    reales** y toda la configuracion intactas (6 categorias, 5 enlaces de pago, 2 productos, 4
    cohortes), y el `change_log` conservando solo lo que es configuracion de verdad.
    El script era TEMPORAL y ya se borro del repo.

  - ✅ **EL RECORRIDO REAL CONTRA `production` ESTA HECHO, y las consultas corren.** Desarrollo cargo
    su `closer_id`, activo sus dos membresias, creo una persona a mano, registro una llamada `show`,
    luego una `cerrada` con venta ([monto], producto real) y abono ([monto], PayPal), y creo un
    recurso desde `/recursos`. **Criterios 1, 5 y 6 de la spec ejercidos contra la base de
    verdad.** Eso es lo que `/api/health` nunca pudo decir: devuelve un JSON constante.

  - 🩸 **EL HALLAZGO: el `closer_id` quedo en `mani` y el de la otra closer es `closer B`.**
    `closerId` se comparaba como texto crudo en cuatro sitios, asi que `desarrollo` y `mani` eran **dos
    closers en todas las metricas**: el comparativo mostraba dos filas donde hay una persona, el
    filtro devolvia la mitad de sus llamadas, `esCloserValidoEnPrograma` habria negado un programa
    donde si vende, y la reja de la anulacion le habria dicho *"la registro otro closer"* a quien la
    registro. **Ninguna de las cuatro lanza un error.** Es la familia del centinela del ano 1.
    Cerrado con el **ticket 033 / ADR 0030**: `lib/closers/identidad.ts` es la unica respuesta a
    "¿son el mismo closer?", el texto se sigue guardando como se escribio (la ortografia de la hoja
    es suya, ADR 0004), y un **indice unico sobre la forma normalizada** (migracion `0015`, aplicada
    en `dev` y `production`) impide dos cuentas reclamando el mismo closer. `users.closer_id` de
    desarrollo corregido a `desarrollo` en `production`, por el molde.

  - 🎯 **LA TRAMPA QUE CASI ENTRA, y es la leccion mas transferible del dia: un regex dentro
    de una plantilla `sql` pasa por DOS capas de escape.** La primera version normalizaba con
    `'\s+'` escrito en un template literal de JavaScript, que **se cocina a `'s+'`**: el regex que
    llegaba a Postgres colapsaba las **eses**, no los espacios. `Jose` se habria normalizado a
    `jo e` y `Vanessa` a `vane a`. Y peor: el indice y la consulta viven en archivos distintos y
    quedaron con escapes **distintos**, o sea el indice habria protegido una cosa y la consulta
    agrupado otra, que es la divergencia exacta que el modulo existe para impedir.
    Se atajo antes de aplicar nada. La expresion final es `'[[:space:]]+'` (sin backslash, nada que
    cocinar) y hay un test que **ejecuta** las dos normalizaciones contra Postgres y las compara en
    vez de leer los dos textos y darlos por iguales.

  - 🎯 **El guardian nuevo mordio mi propio arreglo, y eso mejoro el diseno.** La primera
    version marcaba `groupBy(claveDeCloserSql(calls.closerId))`, que es justo lo que el ADR pide.
    En vez de poner una excepcion —donde se esconde lo que no caza (ticket 028)— se hicieron dos
    cosas: el guardian borra las formas AUTORIZADAS antes de buscar las prohibidas, y **el
    comparativo paso a agrupar por la clave normalizada en SQL** en vez de agrupar por texto crudo y
    unir en memoria. Lo segundo funcionaba, pero dejaba el footgun puesto para la proxima consulta.
    El guardian se prueba mordiendo **en los dos sentidos**: que caza las cuatro formas malas y que
    **no marca la solucion**. Eso ultimo es nuevo y conviene copiarlo al resto.

  - **Dos cosas que parecian hallazgos y NO lo son**, comprobadas en el codigo antes de reportarlas:
    `sales.precio_lista_usd` en `null` esta fuera de alcance a proposito
    (`lib/mutations/registro.ts:217`), y un `recursos.program_id` en `null` significa **recurso
    global**, que aparece con cualquier filtro (`lib/queries/recursos.ts:77`). El criterio 6 se
    cumple igual.

  - **Lo que sigue pendiente de closer A:** su alta. Candidato `<correo-de-closer-A>`, sin
    confirmar por ella. Su `closer_id` es `closer A`.

- **2026-09-18 (CIERRE 10) — Tres decisiones cerradas, el 031 hecho, y el deploy dejo de ser
  inverificable.**

  **PARA QUIEN ABRA LA PROXIMA SESION, leer esto primero:**

  - ✅ **`848edee` ESTA VIVO en produccion, y ahora se sabe como comprobarlo.** El CIERRE 7 dejo
    escrito "no se pudo confirmar que commit quedo vivo" porque el conector MCP de Vercel pide
    OAuth. **La CLI de esta maquina si esta logueada** (`vercel whoami` -> `<cuenta-de-vercel>`)
    y alcanza `<equipo-de-vercel>/retia-metrics`, cuyo alias de produccion es
    `retia-metrics-seven.vercel.app`. El deploy se crea segundos despues del commit, asi que
    `vercel inspect` + `git log --format='%h %ci'` identifican el commit vivo: `848edee` a las
    11:59:07 -05 <-> deploy creado 11:59:10 -05.
    🎯 **La leccion de metodo: "el conector no arranca" no es lo mismo que "no es verificable".**
    Se dio por imposible una comprobacion por el primer camino que fallo, y quedo escrita como un
    hecho del entorno durante un dia entero.
  - ⚠️ **`/api/health` no prueba absolutamente nada de las consultas.** Leido el codigo: devuelve
    un JSON constante y no toca la base. Un 200 ahi dice que la funcion arranca. Nada mas.

  - 🩸 **EL HALLAZGO QUE CAMBIA EL ORDEN DE ARRANQUE: el bloqueo de la primera llamada real no
    es closer A, es el usuario de desarrollo.** En `production`, `<correo-de-desarrollo>` es
    `developer` con **`closer_id = null` y cero membresias**. `registrarLlamada` copia el closerId
    de la sesion (`closerDeLaSesion`, ADR 0011) y sin el tira 400 seco. **Aunque closer A se diera de
    alta hoy, la primera llamada la tiene que registrar desarrollo o closer B.** Y no necesita el 031:
    `developer` cumple `esAdministrador`, asi que ya puede cargarselo desde `/ajustes/usuarios`.
    Detalle aparte que va a morder despues: para ASIGNARSE como responsable de una persona,
    `esCloserValidoEnPrograma` exige membresia activa en el programa. Registrar una llamada no.

  - **Estado real de `production` al 18-sep** (lectura, rama `br-withered-mud-b4cvvg80`, distinta
    de la de `DATABASE_URL`): varias personas ([n] tactical · [n] comunicarte), **0 llamadas,
    0 ventas, 0 abonos, 0 recursos**, 6 categorias de recurso, 5 enlaces de pago (todos
    ComunicArte), 2 productos (los reales; los 3 de la semilla ya no estan), 3 usuarios, 4
    cohortes. `people.responsable_closer_id` esta en null en las [n].

  - ✅ **031 CERRADO (Kiro implemento, esta sesion reviso). Decision: opcion 1.** Solo quien cumple
    `esAdministrador` edita su `closerId`; un closer lo ve en lectura. **Por que no la opcion 2
    ("cualquiera, pero solo si esta vacio"): el momento de riesgo es el PRIMER valor, no el
    cambio.** Una cuenta recien creada con el campo vacio es exactamente la situacion de quien
    quisiera escribir `closer A` y heredar sus llamadas. Poner la reja despues de ese momento es
    ponerla donde no pasa nada. Y la opcion 2 haria que «¿puede este actor?» dependiera de si una
    columna esta en `null`: autorizacion mezclada con estado de la fila, justo lo que el ADR 0025
    empuja a no hacer. La 1 ademas no necesita predicado nuevo. 556 tests.
    `editarCloserIdPropio` **reusa el molde** en vez de duplicar el `db.update`, asi que el
    `change_log` sale por el mismo camino que un alta.
    ⚠️ **Y quedo con CERO clics humanos.** Ver el punto de metodo abajo.

  - 🎯 **ADR 0029 nuevo: una fila de catalogo se crea por el molde, tambien desde un script.**
    La pregunta que venia del CIERRE 7 —*¿un script de semilla debe dejar rastro?*— estaba mal
    planteada: mete en la misma bolsa sembrar una base **vacia** y meter cinco filas de negocio en
    una base **viva**. **La linea no es "script o pantalla", es si la base ya esta viva.**
    `cargar-enlaces-pago.ts` ahora llama `crearEnlacePago` en vez de `db.insert`, y el "quien" lo
    da `actorDelScript()` en `scripts/actor.ts` (`SCRIPT_ACTOR_EMAIL`), en un solo lugar, negandose
    a arrancar sin el. Excepciones nombradas: sembrar una base vacia y `npm run usuarios`, que
    existe justo para cuando no hay administrador con quien actuar.
    **Lo que NO se hizo, a proposito: no se les fabrico `change_log` a los 5 enlaces que ya estan
    en `production`.** Un rastro de auditoria inventado se ve identico al de verdad.
    **Y lo que queda sin decidir:** `seed-datos.ts` sobre una base viva sigue pudiendo insertar de
    mas (asi nacieron los 3 productos duplicados). La reja natural -cada seccion se niega a tocar
    una tabla que ya tiene filas que la semilla no puso— choca con un uso real: la seccion de
    `sources` **actualiza** filas existentes a proposito, y re-sembrar es como se ajusta el plan de
    sync en `dev`. Es su propia decision y no se tomo de paso.

  - **021: el formato es PDF** (decision de desarrollo, contra la recomendacion de la sesion, que era
    texto copiable por cero dependencias). Sigue de ultimo. Lo que arrastra esta escrito en el
    ticket: es el unico de los cuatro formatos que obliga a dependencia nueva (va DENTRO del
    ticket, ADR 0006), y el PDF **recibe el mismo objeto que pinto el dashboard**, no recalcula.

  - ✅ **RECORRIDO EN NAVEGADOR HECHO, y no se quedo en cargar pantallas.** Desarrollo se logueo a
    mitad de sesion y se probo clic por clic contra `dev`. **El menu de usuario abre sin tumbar el
    layout y sin un solo error en consola**, que era el riesgo real: el bug de
    `MenuGroupContext is missing` del CIERRE 7 vivio dias con 543 tests en verde. "Mi perfil"
    navega, la escritura real (`desarrollo` -> `desarrollo Prueba`) dio su toast y dejo **exactamente UNA**
    fila en `change_log` (`campo: closerId`, `origen: app`, con su `userId`), y en vista `closer`
    el input desaparece y queda texto plano.

  - 🎯 **LA PIEZA DE METODO DEL DIA: se probo que el SERVIDOR rechaza, no solo que el input
    no se pinta.** Hasta hoy, "el rol se enforza en el servidor" y "esconder un boton no es
    seguridad" eran contratos escritos que ningun recorrido habia medido: los recorridos miraban
    que el control no apareciera, que es justo lo que un atacante no hace.
    **Como se hizo, y sirve para el proximo:** se envuelve `window.fetch` en la pagina para
    capturar la cabecera `Next-Action` al enviar el formulario una vez; con ese id se invoca la
    server action **a mano, saltandose la interfaz entera**, desde la vista que NO deberia poder.
    Se mando `closerId: "closer A"` en vista `closer` (literalmente el ataque que describe el ticket
    031) y el servidor devolvio
    `{"ok":false,"error":"Solo un administrador puede editar el closer_id..."}` con la base
    intacta. Segunda mitad: se metieron un `id` y un `userId` ajenos en el cuerpo y **se ignoraron
    los dos**, porque el esquema zod solo admite `closerId` y la accion pasa `session.user.id`.
    🎯 **Un contrato que nadie mordio es una creencia.** Haceselo al proximo.
    Los cambios de prueba en `dev` quedaron revertidos (`closer_id` volvio a `desarrollo`).

  - 🔍 **closer A: candidato `<correo-de-closer-A>`**, encontrado en el Workspace de 30X (aparece
    en las listas de all-hands) y corroborado en WhatsApp ("Closer closer A" /
    "closer A ComunicArte"; el puente de Juanito la nombra en un push de Tactical Investor).
    **No se dio de alta: decision de desarrollo de confirmarselo a ella primero**, porque closer B entra con
    un Gmail personal, asi que el correo corporativo no es el patron de la casa y un usuario mal
    creado no puede loguearse. No hay ningun `@retiagrowth.com` humano para ella.

  - **No se pudo mirar como es el reporte diario de operaciones** (el que el PDF del 021 viene a
    reemplazar): el clasificador de permisos bloqueo la lectura del grupo *Ventas ComunicArte*, con
    razon, porque esos grupos tienen credenciales. Queda anotado en el ticket 021: sin ese formato
    a la vista, el PDF se va a inventar una estructura y el equipo va a seguir mandando el de operaciones.

  - 🔴 **Sigue sin resolver, y es de desarrollo:** la contrasena de la cuenta de PayPal de Retia sigue
    publicada en texto plano en *Ventas creador D* desde el 18-ago.

- **2026-09-18 (CIERRE 9) — Recorrido de interacciones TERMINADO (lo que faltaba del CIERRE 8).
  Un hallazgo de formato, arreglado. Prellenado de precio y fecha, pedido de desarrollo.**

  **PARA QUIEN ABRA LA PRÓXIMA SESIÓN, leer esto primero:**

  - 🟡 **HALLAZGO, arreglado: dos pantallas de `/ajustes` escribían el dinero en crudo.**
    `/ajustes/programas` mostraba *"ticket [monto]"* y *"[monto]"* —punto decimal, sin
    separador de miles— y `/ajustes/programas/[slug]` lo mismo con el precio de la cohorte y la
    TRM. Salían del string de la base **sin pasar por `lib/format.ts`**, mientras TODAS las demás
    pantallas muestran "[monto]". Incumplía el contrato de formato de AGENTS.md.
    🎯 **Por qué importa más de lo que parece:** es la misma enfermedad del ADR 0024 pero en
    presentación. La respuesta a "¿cómo se escribe un monto?" vive en un módulo, y dos pantallas
    la contestaron por su cuenta. Nadie lo vio porque **no falla: se ve casi bien.**
    Arreglado: `usd(Number(...))` y `num(Number(...), 2)` para la TRM.
  - ✅ **Prellenado (pedido de desarrollo, 18-sep).** Elegir el producto prellena *Precio aplicado* con su
    precio de lista, y las dos *Fecha del abono* (la del cierre y la del abono suelto) nacen con
    hoy. Ambos siguen editables a propósito: el precio aplicado no siempre es el de lista (la C2
    respeta el anterior a quien ya lo tenía cotizado) y a veces se carga un abono de ayer.
    ⚠️ **La fecha NO es `toISOString().slice(0,10)`**, que da el día en UTC: Bogotá va cinco horas
    atrás, así que **de 7pm a medianoche prellenaría mañana** y el abono caería en otro rango del
    dashboard. Vive en `hoyEnBogota()` en `lib/format.ts`, una sola definición para los dos
    formularios que la piden.

  - ✅ **"Copiar link" FUNCIONA** (desarrollo lo probó con un clic real, 18-sep). En el CIERRE 8 quedó
    como inconcluso porque en el panel automatizado el permiso `clipboard-write` sale `denied`, y
    la app respondía *"No se pudo copiar el link"*. **No era un bug: era el entorno.**
    🎯 **La lección de método, que vale para el próximo recorrido automatizado:** hay cosas que un
    agente NO puede concluir —portapapeles, descargas, notificaciones, cámara, cualquier cosa que
    dependa de un permiso del navegador o de un gesto humano real—. Cuando una de esas falle,
    **compruébalo con `navigator.permissions.query` antes de escribirla como hallazgo**, y si el
    permiso está denegado, pásasela a un humano en vez de reportar un bug que no existe.

  - ✅ **032 CERRADO el mismo día, y el arreglo de verdad fue el guardián.** `crearPersonaManual`
    decide con `trabajaLeads`; `asignarResponsable` quedó como predicado POSITIVO
    (`!esAdministrador`) en vez de literal —habría funcionado igual porque el rol ya viene
    proyectado, pero el predicado dice CAPACIDAD en vez de ROL, que es lo que pide el ADR 0025—; y
    `scripts/usuarios.ts` cuenta administradores con `esAdministrador`, no gerentes.
    **El guardián ahora caza cualquier `.rol` comparado con un literal, no solo
    `session.user.rol`, y recorre `scripts/`.** Se probó mordiendo las dos formas que antes se le
    escapaban y señaló archivo, línea y forma en las dos. Verificado además en el navegador: en
    vista `todo` crear persona responde "Persona creada". 545 tests.
    🎯 **Y hay un test nuevo que es el que impide que vuelva:** `vista "todo" es un superconjunto
    de vista "closer"`. No prueba un caso, prueba una PROPIEDAD. Los tres puntos ciegos del día
    salieron porque cada arreglo fijaba el caso concreto; esto fija la regla.
    Quedó UNA excepción nombrada, `lib/catalogo/usuarios.ts:80`, que es validación de formulario
    (qué campos exige el rol que se ASIGNA), no autorización de un actor.

  **LO QUE FALTABA RECORRER, y pasó todo:**

  - `/personas`: busca y encuentra gente de LOS DOS programas (el arreglo del CIERRE 5).
  - Dashboard de Tactical: estados vacíos manejados sin romperse ni mostrar NaN.
  - `/ajustes/catalogos`: las cuatro pestañas cambian, y las 6 categorías de recurso están.
  - `/ajustes/fuentes`: explica las fuentes "sin mapeo" inactivas y ofrece sincronizar.
  - **Reemplazar un recurso**: crea la versión nueva vigente y aparece *"Historial (1)"* con la URL
    anterior guardada. El versionado del ADR 0017 cumple.
  - **Abono suelto** sobre una venta existente, con su fecha ya prellenada.
  - 🎯 **La reja de sobrepago, que es la mejor pieza que vi hoy:** un abono de [n] sobre un saldo
    de 797 se BLOQUEA con el número exacto —*"deja la venta con un sobrepago de [monto]: el
    saldo pendiente es [monto]. Confirma el sobrepago si el pago entró de verdad."*— y ofrece
    confirmarlo. Al confirmar, la etiqueta CAMBIA: *"Abonado: [monto] · **sobrepago**: USD
    203,00"*, no "saldo pendiente de -203". Es `saldoLegible` haciendo exactamente lo que su
    comentario promete.

- **2026-09-18 (CIERRE 8) — RECORRIDO DE INTERACCIONES hecho contra `dev`, clic por clic. Casi
  todo pasa; sale UN bug real y el tercer punto ciego del mismo guardián.**

  **PARA QUIEN ABRA LA PRÓXIMA SESIÓN, leer esto primero:**

  - 🔴 **EL HALLAZGO: la vista `todo` es MENOS capaz que la vista `closer`.** Como developer en
    vista `todo` (la de por defecto, la más ancha), crear persona en `/mi-dia` falla con *"Registrar
    trabajo de venta es del closer."*; la misma acción con los mismos datos **funciona en vista
    `closer`**. Se probó seguido, en el navegador. Causa: `lib/mutations/personas.ts:236` compara
    `actor.rol !== "closer"` a mano, cuando la pregunta ya tiene función (`trabajaLeads`).
    **Es un bug por dos razones, y la segunda es la grave:** AGENTS.md dice que todo `rol === "..."`
    a mano que excluya al developer es un bug; y **invierte el modelo del 028**, porque si la
    proyección más ancha no es un superconjunto de las estrechas, "estrechar" dejó de significar
    algo. Ticket **032**.
  - 🩸 **TERCER punto ciego del guardián del 028, en un solo día.** Los dos anteriores (solo cazaba
    comparaciones literales; no recorría `lib/`) se arreglaron hoy. Este es distinto y **es una
    exención escrita a propósito**: el guardián exige `.user` antes de `.rol` para NO marcar
    `actor.rol === "closer"`, razonando que ese rol "ya viene proyectado". **Venir proyectado dice
    de dónde salió el valor, no si compararlo excluye al developer.** Y lo excluye.
    🎯 **La lección: un guardián se prueba mordiendo, y su lista de exenciones es donde se esconde
    lo que no caza.** Cada exención hay que leerla como una afirmación que puede ser falsa.
  - **Hermano, sin ticket propio (va dentro del 032):** `scripts/usuarios.ts:124-125` calcula la
    salvaguarda del último administrador con `rol === "gerente"`, pero AGENTS.md dice que esa
    pregunta es `esAdministrador` (gerente Y developer). Conservador, no abre hueco, pero
    contradice el documento. Y **el guardián no recorre `scripts/`**.

  **LO QUE PASÓ, y es la mayoría** (todo verificado clic a clic, no leyendo código):

  - ✅ **Criterio 1 de la spec, completo:** llamada cerrada + venta + primer abono en un solo
    registro, y en la base quedó con closer `desarrollo`, cohorte **C2**, programa y producto correctos.
    `calls` guarda bien las DOS cosas que se llaman origen: `origen = "app"` (procedencia, ADR 0010)
    y `origen_id → "Agenda del día"` (el catálogo). No se pisan.
  - ✅ **Criterio 6, completo:** recurso creado desde `/recursos` con categoría Drive, y aparece con
    Copiar / Abrir / Reemplazar / Desactivar. Una URL `http://` se rechaza con *"La URL debe empezar
    por https://."* (ADR 0017).
  - ✅ **Anulación (ADR 0026) verificada en vivo:** al anular el abono, *Abonado* pasó de [monto]
    a USD 0,00 y el saldo de 397,00 a 797,00 **en el acto**, y el abono siguió visible con quién,
    cuándo y por qué. Fuera de las métricas, dentro del historial.
  - ✅ **ADR 0013 confirmado en el dashboard:** con el abono anulado quedó *Caja recaudada* en "—"
    y *Ventas cerradas* en **1**. La anulación tocó la caja y no la venta: son dos métricas y se
    comportan como dos.
  - ✅ **El 028 funciona de verdad, en los dos sentidos.** Vista `closer`: el nav pierde Nerd Stats
    y Ajustes, y `/recursos` esconde los controles de creación. Vista `gerente`: **estando en
    `/mi-dia` la guarda expulsa** a `/programas/comunicarte`, y entrar por URL directa a `/mi-dia`
    o `/nerd-stats` también redirige. La vista estrecha la guarda, no solo el nav.
  - ✅ `/nerd-stats`: los conteos por programa **no dan cero** (el bug del 025 no volvió), los
    abonos figuran en 0 porque el único está anulado (o sea `vigente()` cumple), y la bitácora
    registró los 4 campos del recurso con quién y cuándo.
  - ✅ `/ajustes/usuarios` muestra y edita el `closer_id` de un developer (lo que el 029 arregló).
  - ✅ Todos los desplegables abren con datos: resultado (8), origen (7), producto, plataforma (7),
    categoría (6), y los tres comboboxes Base UI del dashboard.

  **DOS COSAS QUE NO SON BUGS PERO HAY QUE DECIDIR:**

  - Elegir un producto **no prellena** "Precio aplicado", y "Fecha del abono" no trae la de hoy.
    Probablemente deliberado (el precio aplicado puede diferir del de lista, ADR de la C2), pero
    son dos campos que el closer escribe a mano en cada venta.
  - **"Copiar link" falló, y NO se puede concluir que sea un bug:** el permiso `clipboard-write`
    está **denegado en el panel automatizado** (se comprobó: `permissions.query` devuelve `denied`).
    La app degradó bien, con *"No se pudo copiar el link"*. **Esto necesita un clic humano.**

  **LO QUE NO SE RECORRIÓ** (para que nadie lo dé por probado): `/personas` como pantalla propia,
  el dashboard de Tactical, `/ajustes/catalogos`, `/ajustes/fuentes`, `/ajustes/programas`,
  "Reemplazar" un recurso, el alta de abono suelto sobre una venta existente, y la reja de
  sobrepago.

  **Datos de prueba que quedaron en `dev`** (no en `production`): la persona
  `prueba.recorrido@ejemplo.com` con su llamada, venta y abono anulado, y el recurso "Carpeta Drive
  ComunicArte". Inofensivos; borrarlos si estorban.

- **2026-09-18 (CIERRE 7 del mismo día) — El 028 cerrado (543 tests, sin migración), los 5 enlaces
  de PayPal y las 6 categorías cargados en `production`, y un incidente propio con `seed:datos`
  que hay que terminar de limpiar.**

  **PARA QUIEN ABRA LA PRÓXIMA SESIÓN, leer esto primero:**

  - ✅ **`main` SÍ está pusheado.** `git ls-remote origin main` y `git rev-parse main` daban lo
    mismo al abrir la sesión. **La advertencia del CIERRE 5 ("SIGUE SIN PUSHEAR") está vencida**;
    no la creas sin comprobar, el fenómeno es intermitente y hay que medirlo cada vez.

  - 🩸 **EL INCIDENTE, y es el que más importa: `npm run seed:datos` NO es un no-op sobre una base
    viva.** Se corrió contra `production` para crear las 6 categorías de recurso (que faltaban) y
    **de paso insertó 3 productos** que duplican los 2 que el equipo había creado a mano desde
    `/productos` esa misma mañana: la semilla los busca **por nombre**, y sus nombres genéricos
    ("Programa completo", "Reserva de cupo") no coinciden con los reales ("Método ComunicArte",
    "De Cero a Tactical Investor"), así que no los reconoció y los agregó al lado.
    **La sesión verificó `programs`, `sources` y las cuatro ventanas de venta de las cohortes
    —las cinco coincidían exactamente— y NO verificó `productos`.** Afirmó que sería un no-op y no
    lo era. La lección no es "revisá mejor": es que **un script de semilla reconcilia por un campo
    que puede haber cambiado**, y sobre una base que ya vive eso inserta en vez de reconocer.
    ⚠️ **QUEDA PENDIENTE BORRAR ESOS 3.** El script está en `scripts/_limpiar-productos-semilla.ts`
    (TEMPORAL, borrarlo después de correrlo; simula por defecto, `-- --escribir` aplica, y solo
    toca filas con cero referencias). Los ids están dentro. **Mientras no se corra, el desplegable
    de producto al registrar una venta muestra 5 opciones y un closer va a elegir mal.** El borrado
    directo desde la sesión lo bloqueó el clasificador de permisos, correctamente.

  - 🎯 **028 cerrado, y la lección es sobre el GUARDIÁN, no sobre el selector.** La primera entrega
    arregló las tres comparaciones literales (`/mi-dia`, `/recursos`, `/productos`), escribió un
    guardián y se declaró completa. **Pero tres sitios más seguían pasando `session.user.rol` crudo
    a una función que decide alcance**, y el guardián no los veía porque solo cazaba comparaciones
    contra un literal: `personas/acciones.ts` (un developer en vista closer seguía buscando en
    TODOS los programas, incumpliendo un criterio explícito del ticket), el **segundo `actorDe`**
    de `productos/acciones.ts` (había dos funciones con el mismo nombre y solo se arregló una), y
    `anulaciones.ts`, que **tenía un comentario del autor del 029 pidiendo justo ese cambio** y
    quedó mintiendo. **La forma que sobrevive no es la que el guardián conoce.** El guardián final
    recorre `app/` Y `lib/`, borra comentarios y cadenas antes de analizar, caza las dos formas
    (comparación literal y valor crudo), y sus 7 excepciones están nombradas con su porqué.
    **Se probó adversarialmente:** se metió una violación real en un archivo nuevo bajo
    `lib/queries/`, el guardián falló señalando archivo, línea y forma, y se borró el archivo. Un
    guardián que no se prueba mordiendo es confianza falsa. **Hacé eso con el próximo.**

  - **La propiedad de seguridad del 028 se sostiene:** `proyectarRol` ignora la cookie entera si el
    rol no es de acceso total, así que un closer con una cookie `gerente` puesta a mano sigue siendo
    closer. El único efecto posible de la vista es que un developer PIERDA acceso. Sin migración:
    la cookie no es esquema.

  - **Los dos `actorDe` quedaron separados a conciencia.** Contestan la misma pregunta pero devuelven
    tipos distintos (el de personas lleva `closerId` por ADR 0011, el de productos no). Lo que se
    unificó fue la FUENTE del rol. Forzar una función con dos formas de retorno habría sido el error
    opuesto al que advierte el ADR 0024.

  - 💳 **Los 5 enlaces de PayPal de ComunicArte están cargados en `production`** (797, 697, 400, 300
    y [monto]), vigentes, activos y **sin producto** (decisión de desarrollo: los tres montos bajos son
    abonos parciales, no productos distintos). Salieron del grupo de WhatsApp *Ventas ComunicArte*,
    publicados por operaciones el 10-sep bajo el rótulo "LINKS PAYPAL COMUNICARTE".
    ⚠️ **El JSON quedó en el scratchpad de la sesión, que es efímero.** Si se necesita de nuevo,
    darle una casa estable fuera del repo y apuntar ahí `ENLACES_PAGO_JSON`. Ningún link vive en git.

  - 🔍 **Tactical Investor NO tiene catálogo de links, y eso rompe un supuesto de la spec.** Se
    revisó *Ventas creador D* del 18-ago al 18-sep: **los links se generan uno por venta y a pedido**
    ([monto] para setter A, 1500 para un correo puntual de closer A), desde una cuenta compartida. La
    entidad `enlaces_pago` modela un catálogo durable; la operación de Tactical es ad-hoc.
    **Decisión de desarrollo: dejarlo vacío por ahora.** El criterio 6 se cierra solo con ComunicArte.

  - 🔴 **HALLAZGO DE SEGURIDAD SIN RESOLVER: la contraseña de la cuenta de PayPal de Retia está
    publicada en texto plano** en el grupo *Ventas creador D*, desde el 18-ago, con el mensaje "con
    esta cuenta tenemos acceso al paypal de creador D". No se copió a ningún archivo. Rotarla y
    borrar el mensaje sigue pendiente, es decisión de desarrollo.

  - ⚠️ **`scripts/cargar-enlaces-pago.ts` hace `db.insert` en crudo y NO escribe en `change_log`**,
    saltándose el molde de catálogo. `crearEnlacePago` sí cumple el contrato del ADR 0012; el script
    no. Los 5 enlaces entraron sin rastro de auditoría (verificado: `change_log` de `enlaces_pago`
    está en 0). No falla, solo omite. Tampoco tiene alias en `package.json`: se corre con `npx tsx`.
    **Pregunta de diseño abierta: ¿un script de semilla debe dejar rastro, o no?** Hoy ninguno lo
    hace, así que la respuesta debe valer para todos, no solo para este.

  - **No hay camino de línea de comandos para crear un recurso**: el único que llama `crearRecurso`
    es la server action de la pantalla. **Y está bien que así sea**: el criterio 6 es sobre alguien
    USANDO `/recursos`, así que insertar la fila por detrás poblaría el dato sin probar el criterio.
    Ahora que las 6 categorías existen, crear el primer recurso desde la pantalla es la prueba.

  - **DECISIÓN DE desarrollo sobre los closers inactivos (cerrada, no volver a preguntar):** closer E, gerencia comercial,
    `closer G` y closer F **no se dan de alta**. Quedan solo como `closer_id` histórico: siguen
    apareciendo como closer asignado en las métricas, pero sin cuenta. Anotado en el ticket 007.

  - 🩸 **EL BUG QUE MÁS ENSEÑA DE TODO EL DÍA: el menú de usuario tumbaba el layout entero al
    ABRIRLO, y estaba roto DESDE ANTES del 028.** `DropdownMenuLabel` es `Menu.GroupLabel` de Base
    UI, que exige vivir dentro de un `Menu.Group` o un `Menu.RadioGroup`. La cabecera (nombre,
    correo, badge) estaba suelta → `MenuGroupContext is missing` → como el menú vive en el sidebar,
    o sea dentro del layout, **el error se llevaba puesta la página completa**.
    **543 tests en verde con el bug adentro.** Es un error de contexto de React en tiempo de
    ejecución: no existe test de este repo que lo vea. `git show 75b2201:components/user-menu.tsx`
    tiene el mismo label suelto, así que **el menú nunca se había abierto en un navegador**, ni en
    el "recorrido visual" del CIERRE 5. Se descubrió el 18-sep al hacerle clic por primera vez.
    🎯 **La lección, y es de método:** un recorrido visual que solo CARGA pantallas no es un
    recorrido visual. Lo que rompe son las interacciones —abrir un menú, desplegar un select— y
    esas no se ejercitan mirando. El 028 agregó un segundo label con el mismo defecto, así que
    arreglar uno no alcanzaba. Y esto es lo que **desbloqueó** el criterio del 028 "el selector se
    ve siempre": estaba escrito y era literalmente inalcanzable.

  - ✅ **Los 3 productos de la semilla BORRADOS de `production`** (con ok de desarrollo). Quedan los 2
    reales. Confirmación de la causa raíz: la misma semilla corrida contra `dev` **no duplicó nada**
    (`= ya existe, no se toca`), porque allá los productos SÍ habían nacido de la semilla y los
    nombres coincidían. El problema nunca fue el script: fue reconciliar por un campo que cambió.

  - 🧪 **`dev` está listo para el recorrido de desarrollo** (decisión suya: probarlo todo él antes de
    entregárselo al equipo). Su usuario allá ya es `developer` con `closer_id = "desarrollo"` y los DOS
    programas, hay cohortes C2 activas, productos, 8 motivos y 7 orígenes, y se le sembraron las 6
    categorías de recurso que faltaban. Solo hay 2 personas: para practicar la búsqueda conviene
    crear más desde el "Crear persona" de `/mi-dia`.

  - **El correo de closer A queda PENDIENTE por decisión de desarrollo** (18-sep), no por olvido. Sin él,
    `production` sigue con un solo closer activo (closer B).

  - 🚀 **Desplegado:** `main` pusheado hasta `677cf19`. `/api/health` responde 200 y la raíz da 307
    a login (nada público). ⚠️ **No se pudo confirmar QUÉ COMMIT quedó vivo:** el conector de
    Vercel pide OAuth y la sesión no lo tenía. Eso se mira en el dashboard.

  - 🆕 **Ticket 031 nuevo, pedido de desarrollo:** cargarse el `closerId` propio desde el perfil, sin pasar
    por `/ajustes/usuarios` (que es la pantalla de administrar A OTROS). **Tiene una decisión abierta
    que NO es cosmética:** `closerId` es la llave que ata un usuario a su historia, así que un closer
    que pudiera editarse el suyo se atribuiría las llamadas de closer A escribiendo su nombre en un
    campo de texto. Sin error y sin cifra rara. Las tres opciones están planteadas en el ticket.

- **2026-09-18 (CIERRE 6 del mismo día) — Las fechas de aplicación entran a `CAMPOS_COMPARABLES`:
  el sync se auto-repara. 511 tests. Verificado contra `production` sin escribir.**

  **PARA QUIEN ABRA LA PRÓXIMA SESIÓN, leer esto primero:**

  - **Decisión de desarrollo, cerrada:** `fechaPrimeraAplicacion` **y** `fechaUltimaAplicacion` están en
    `CAMPOS_COMPARABLES` (`lib/sheets/plan-sync.ts`). Van las dos y no solo la primera: son el
    mismo concepto, las escribe el mismo dedup y las corrompió el mismo centinela; dejar una fuera
    sería la clase de asimetría que se ve bien y falla sola.
  - **Qué cambia en la práctica:** un centinela reparado por `parsearFecha` ahora produce un diff, así
    que **el sync lo corrige solo** en la corrida siguiente, con su fila de bitácora.
    `npm run backfill-fechas` queda como herramienta de una sola vez (ya ejecutada), **no como pieza
    del diseño**. Su encabezado lo dice, para que nadie lo lea como el camino normal.
  - ⚠️ **EL RIESGO DE ESTE CAMBIO, y tiene test propio porque no falla, miente.** `compararCampos`
    compara `String(valor)`. Si una fecha leída de la base y la misma recién parseada de la hoja
    dejaran de dar la MISMA cadena, **cada sync vería un diff falso en cada persona y reescribiría
    la base entera —[n] filas y [n] de bitácora— todos los días, sin que nada fallara.** El test
    "la MISMA fecha no produce un diff falso" en `tests/plan-sync.test.ts` es el que se entera.
  - 🎯 **Y se midió contra `production`, no solo en tests:** se corrió `planificarSync` con los datos
    reales de las dos hojas **sin escribir**. Resultado: de varias personas el próximo sync
    actualizaría **6 filas, y ninguna por fecha** (3 `ingresoDeclarado`, 2 `nombre`, 2 `urgencia`,
    cambios de verdad en la hoja). Si la comparación fuera inestable, ahí saldrían miles. **Esa
    simulación es la forma de comprobar cualquier cambio futuro a `CAMPOS_COMPARABLES`.**
  - **Un test cambió de significado a conciencia:** el que decía *"cambiar un campo que no se compara
    (estado, fechas) no dispara escritura"* se partió en dos. `estado` sigue fuera (F-01 abierto);
    las fechas ahora sí disparan. El comentario *"si cambia, que sea consciente"* cumplió su función
    exactamente como estaba pensado: frenó a la sesión anterior, que lo dejó como decisión de desarrollo
    en vez de voltearlo por su cuenta.

- **2026-09-18 (CIERRE 5 del mismo día) — Los dos huecos de rol cerrados: nace `/personas` y
  `/recursos` deja de esconderle la edición al developer. 507 tests. Recorrido visual hecho.**

  **PARA QUIEN ABRA LA PRÓXIMA SESIÓN, leer esto primero:**

  - 🆕 **Existe `/personas`**, una ruta nueva: buscar un lead por nombre o correo y abrir su
    historial. La ven gerente y closer (ADR 0009) y ya está en el sidebar. **No es una pantalla de
    trabajo**: no toma personas ni registra, para eso sigue `/mi-dia`.
  - **Por qué nació:** `/personas/[id]` existía y su guarda dejaba entrar al gerente, pero el ÚNICO
    enlace hacia allá vivía dentro del buscador de `/mi-dia`, que es exclusiva de closer. **Faltaba
    la ruta, no el permiso.** Un gerente no podía abrir el historial de ningún lead.
  - 🩸 **Y debajo había un bug de la misma familia que los dos de ayer:** `buscarPersonas` filtraba
    SIEMPRE por membresía, sin mirar el rol. Un gerente no necesita membresías → no encontraba a
    nadie, nunca. **La pregunta era del rol y se contestaba con la membresía**, igual que
    `exigirAccesoAlPrograma` en productos. Ahora el alcance lo decide el rol: `esAdministrador` ve
    todos los programas activos, el closer sus membresías.
  - ⚠️ **Un test afirmaba el hueco como si fuera regla** (*"un gerente no puede buscar personas"*).
    Se cambió a conciencia y con el porqué escrito: lo que el ADR 0003 prohíbe es que el gerente
    REGISTRE, no que mire. **Cuidado con los tests que documentan un bug: se ven idénticos a los que
    documentan una decisión.**
  - **`buscarPersonasAccion` se MOVIÓ** de `mi-dia/acciones.ts` a `personas/acciones.ts`, con
    `requireRole("gerente","closer")`. La comparten las dos pantallas y la regla de quién puede
    buscar tiene que ser una sola, igual que la anulación que ya vivía ahí.
  - **`/recursos` arreglado:** la prop pasó de `esGerente` (`rol === "gerente"`) a `puedeEditar`
    (`esAdministrador`). El developer YA podía escribir —las server actions pasan por
    `puedeAcceder`— pero la pantalla no le ofrecía los controles: **podía hacerlo y no tenía cómo.**
  - 🎯 **La lección, y es reutilizable: el nombre de la variable era el bug.** `esGerente` para
    decidir un permiso ya contestó mal la pregunta, porque la pregunta nunca fue de qué rol es
    alguien sino de qué puede hacer. **Cuando una variable de permiso se llame como un rol,
    sospecha.** Está en AGENTS.md.
  - **Verificado en el navegador, no solo en tests:** `/personas` busca y devuelve gente de LOS DOS
    programas (antes, como developer sin membresías, habría dado cero), el botón Historial abre
    `/personas/[id]` con las anulaciones tachadas, `/recursos` ya muestra "Nuevo recurso" y "Nuevo
    enlace de pago", y la consola sale limpia.
  - **Los tres incumplimientos de la regla "al developer no se le restringe nada" quedaron
    cerrados** (productos, recursos, buscador). El **028** sigue valiendo, pero por su razón propia:
    unificar "¿con qué rol proyecto esta pantalla?" en `rolDeVista`, no tapar un agujero.

  ⚠️ **SIGUE SIN PUSHEAR.** Los commits de hoy están solo en local: el harness bloquea `git push`
  desde la sesión. Y ojo: una vez `main` apareció pusheado sin que nadie corriera el comando y otra
  vez no, así que el fenómeno es intermitente. **Comprobar `git ls-remote origin main` antes de
  asumir cualquier cosa sobre qué está desplegado.**

- **2026-09-18 (CIERRE 4 del mismo día) — El centinela del año 1 ARREGLADO y reparado en
  `production`: 0 filas dañadas, 839 fechas reales recuperadas. 500 tests.**

  **PARA QUIEN ABRA LA PRÓXIMA SESIÓN, leer esto primero:**

  - **El hallazgo del CIERRE 3 está cerrado.** `parsearFecha` tiene piso de plausibilidad
    (`ANO_MINIMO_PLAUSIBLE`, año 2000) y devuelve `null` ante un centinela. Los 3 tests se vieron en
    rojo antes. La reparación de lo ya escrito es `npm run backfill-fechas` (simula por defecto;
    `-- --escribir` aplica), **idempotente**: solo toca filas bajo el piso.
  - **Resultado real en `production`:** [n] afectadas → **839 recuperaron su fecha verdadera**,
    195 quedan en `null` porque TODAS sus filas traían centinela. Cero filas dañadas hoy.
  - ⚠️ **Y esto es lo que hay que entender antes de celebrar: el dashboard casi no se movió.**
    Los leads de la cohorte C2 de Tactical pasaron de 798 a **801**, +3. Lo recuperado es casi todo
    de junio y julio (julio: 327 → [n]), o sea ANTES de la ventana de la C2. El arreglo importa
    para la verdad del dato y para cualquier mirada histórica o de C1, **no** para la cifra que se
    está mirando hoy. Quien espere un salto en el dashboard se va a confundir.
  - 🎯 **La lección, y no es sobre fechas:** la regla vieja ("un mapeo que no cuadra falla
    ruidosamente") ataja lo que NO se puede leer. El agujero era lo que **sí se lee y no significa
    nada**. `1/1/0001` es sintácticamente una fecha perfecta. No hubo error, no hubo cifra rara, no
    hubo nada que revisar, y el [%] de un programa llevaba días invisible. Está en AGENTS.md como
    regla: **cuando entre un tipo de dato nuevo desde una hoja, preguntar cuál es el valor que esa
    fuente escribe cuando no sabe.**
  - 🩸 **El efecto de segundo orden fue peor que el directo.** El dedup conserva la fecha más
    antigua, así que el año 1 le ganaba siempre: **una sola fila envenenada le borraba la fecha real
    a alguien que sí la tenía.** 839 de las [n] eran eso, no filas genuinamente sin fecha.
  - 🧱 **El guardián del ADR 0012 cazó los comentarios del arreglo**, porque nombraban un programa
    dentro de `lib/`. Tenía razón dos veces: por la regla y por el fondo, el centinela es un
    problema de formato de datos y no de un programa. Los números concretos viven en este handoff.

  ✅ **DECISIÓN CERRADA el mismo día (desarrollo): SÍ entran a `CAMPOS_COMPARABLES`.** Ver el CIERRE 6
  arriba. Lo que sigue es el planteamiento tal como quedó cuando estaba abierta:

  🔓 **~~DECISIÓN ABIERTA~~: ¿`fechaPrimeraAplicacion` debe estar en `CAMPOS_COMPARABLES`?** Hoy no está (`lib/sheets/plan-sync.ts:17`), así que el sync **nunca**
  actualiza una fecha por sí sola: una persona cuyo único campo malo es la fecha no entra a
  `aActualizar`. Por eso hizo falta el script. Eso NO se cambió porque
  `tests/plan-sync.test.ts` dice explícitamente que la exclusión es a propósito (*"Hoy es así a
  propósito (F-01 y F-05 siguen abiertos). Si cambia, que sea consciente"*), y voltearla sin que
  desarrollo lo decida sería justo lo que ese comentario pide no hacer. **Si se mete a la comparación, el
  sync se auto-repara y el script sobra; si no, todo centinela futuro necesita backfill a mano.**

- **2026-09-18 (CIERRE 3 del mismo día) — Verificación del 029 contra `production` HECHA y pasada.
  Equipo y productos dados de alta en `production`. Un bug de rol encontrado y arreglado.
  Dos hallazgos nuevos sin tocar, uno de ellos grave. 496 tests.**

  **PARA QUIEN ABRA LA PRÓXIMA SESIÓN, leer esto primero:**

  - 👑 **REGLA NUEVA DE desarrollo, y gobierna todo: el developer es el DUEÑO, no se le restringe NADA.**
    Está en AGENTS.md y en el ADR 0025 punto 5. Operativamente: **todo `rol === "..."` escrito a
    mano que excluya al developer es un bug, no una decisión.** La proyección por rol existe para
    que una pantalla no le salga vacía, nunca para darle menos.
  - **El pendiente del 029 está cerrado.** Se corrieron contra `production` las MISMAS funciones
    que llaman las páginas (`conteosPorPrograma`, `armarVistaDelDashboard` ×4, `historialDePersona`),
    con el cliente apuntado allá. Ninguna reventó; 470 a 740 ms. **`conteosPorPrograma` da [n] y
    [n], no cero: la subconsulta correlacionada del 025 no volvió.** Se eligió ese camino en vez
    de apuntar el dev server a `production` porque contesta lo mismo y **no puede escribir**.
  - **`production` ya tiene equipo y productos** (escrituras con el ok de desarrollo, rama comprobada
    antes de cada una):

    | quién | rol | closer_id | programas |
    |---|---|---|---|
    | `<correo-administrativo>` | gerente | — | — |
    | `<correo-de-desarrollo>` | developer | — (no lo quiere) | — |
    | `<correo-de-closer-B>` | closer | `Closer B` | los dos |

    Productos: **Método ComunicArte** [monto] (Comunicarte) y **De Cero a Tactical Investor**
    [monto] (Tactical). Precios = los de la cohorte C2 activa, aprobado por desarrollo.
  - 🔑 **El `closer_id` NO se inventa ni se le pregunta a nadie: está en la columna "Closer" de la
    pestaña "Registro de llamadas" de cada hoja.** Valores reales: `closer A` (125 Tactical + 192
    Comunicarte), `closer B` (1 + 10), y además `closer E`, `gerencia comercial`, `closer G` (minúscula, ojo) y
    `closer F`, varias llamadas entre los cuatro, que operaciones no listó como activos. **Falta el correo
    de closer A y nada más**: su `closer_id` ya se sabe.
  - **Desarrollo NO quiere `closer_id` ni membresías.** Como developer solo quiere ver, y para ver no
    hace falta ninguna de las dos: los dashboards y `/nerd-stats` no filtran por usuario.

  🔴 **HALLAZGO GRAVE, SIN TOCAR: parte de las personas de Tactical Investor ([%]) tienen
  `fecha_primera_aplicacion` en el año 1, así que NO cuentan como lead en ninguna pantalla.**
  Comunicarte está limpio. La hoja de Tactical trae literalmente `1/1/0001 0:00:00` como centinela
  de "vacío"; `parsearFecha` lo lee **correctamente** como el 1 de enero del año 1, porque es una
  fecha válida, y no avisa. Peor: el dedup conserva la fecha **más antigua**
  (`lib/sheets/dedup.ts:103`), y el año 1 le gana a cualquier fecha real, así que **una sola fila
  envenenada le borra la fecha buena a alguien que sí tiene filas buenas**: 704 de los [n] son
  personas con 2+ aplicaciones. **Y no se cura solo:** `fechaPrimeraAplicacion` se escribe en el
  update pero NO está en `CAMPOS_COMPARABLES` (`lib/sheets/plan-sync.ts:17`) y el plan descarta a
  quien no tenga ningún diff (`plan-sync.ts:57`), así que arreglar el parser no repara lo escrito.
  Arreglo en tres piezas: piso de plausibilidad en `parsearFecha` (año 1 → `null`, y el dedup lo
  ignora solo), backfill desde `raw`, y decidir si `fechaPrimeraAplicacion` debe ser comparable.

  🐛 **EL BUG ARREGLADO, y la lección es que apareció fuera de los tests.** `exigirAccesoAlPrograma`
  en `lib/catalogo/productos.ts` preguntaba `actor.rol === "gerente"`, así que un developer caía al
  chequeo de membresía y recibía un **403 que además mentía**: *"no puedes gestionar productos de un
  programa donde no vendes"*, cuando el developer no vende en ninguno por definición. Se destapó
  **intentando cargar los productos reales de `production`**, no en un test. Arreglo: una línea,
  `esAdministrador(actor.rol)`, predicado que el repo ya tenía sin usar acá. Test de regresión con
  un developer **sin membresías**, visto en rojo con el mensaje exacto del bug antes de tocar nada.
  Los productos se cargaron **con la cuenta de developer**, que es la prueba real del arreglo.

  ⚠️ **Incumplimiento conocido de la regla nueva, sin tocar:** `app/(app)/recursos/page.tsx:41`
  decide `esGerente` con `rol === "gerente"` y le esconde al developer la creación de recursos y
  enlaces. Es del ticket **028**, que convierte esa pregunta en `rolDeVista`.

  🕳️ **HUECO DE DISEÑO, sin tocar: un gerente no puede abrir el historial de NINGÚN lead.** El
  único enlace a `/personas/[id]` está dentro del buscador de `/mi-dia`
  (`components/mi-dia-registro.tsx:216`), `buscarPersonas` filtra por membresía y `/mi-dia` es
  exclusiva de closer (ADR 0003). El gerente no tiene ruta. No es config, es diseño.

  **Corrección a algo que se creía:** en `/nerd-stats`, "Últimos cambios desde la app" **vacío era
  lo correcto** en `production`: filtra por `origen = "app"` y las 80 filas de `change_log` de allá
  eran todas del sync. Ya no: las altas de esta sesión dejaron 12 filas con `origen: app`.

  **Sigue pendiente de desarrollo:** el correo de closer A, los 5 enlaces de PayPal (el script los lee de un
  JSON fuera del repo vía `ENLACES_PAGO_JSON`, ADR 0017), decidir el 021, y los dos hallazgos de
  arriba. El 028 está listo para codear. ⏰ **Comunicarte C2 cierra ventas el 21-sep.**

- **2026-09-18 (CIERRE 2 del mismo día) — Ticket 029 cerrado: anular registros. ADR 0027 nuevo.
  Migraciones 0013 y 0014 en `dev` Y en `production`. Commiteado, pusheado y desplegado.
  Recorrido visual de la anulación hecho, 3 hallazgos, los 3 arreglados. 495 tests.**

  **PARA QUIEN ABRA LA PRÓXIMA SESIÓN, leer esto primero:**

  - **Las DOS ramas de Neon van en 15 migraciones.** `dev` (`br-withered-sun-b439zjof`) y
    `production` (`br-withered-mud-b4cvvg80`). Las 0013 y 0014 se aplicaron en `production` con el
    ok explícito de desarrollo, comprobando `neon.branch_id` antes de escribir (ADR 0018) y pasando la
    URL por el entorno del proceso, nunca por la línea de comandos.
  - **`main` está pusheado y desplegado.** Commit `8eff647`, verificado contra el remoto real con
    `git ls-remote`. Deploy de producción `Ready`; `/api/health` responde 200 y el dashboard sin
    sesión redirige al login con 307.
  - ⚠️ **El orden importó y quedó bien por poco.** El código de `main` consulta `anulado_en` y
    `sales.call_id` en cada consulta del embudo. Si se hubiera pusheado ANTES de migrar, el
    dashboard, `/mi-dia`, el historial y `/nerd-stats` habrían reventado con *column does not
    exist*. **Migrar primero y desplegar después es la regla**: las migraciones aditivas no rompen
    el código viejo (las columnas sobran hasta que llega quien las use), al revés sí.
  - **Forma de los datos de `production` (18-sep):** ~varias personas y **cero llamadas, cero
    ventas, cero abonos**. Solo leads. Por eso la anulación allá todavía no tiene nada que tocar, y
    por eso un dashboard en ceros allá es lo correcto, no un síntoma.
  - 🤔 **Algo pusheó `main` antes de que yo corriera `git push`**, que respondió "Everything
    up-to-date". No hay hooks de git en el repo. Sospecha: la integración del escritorio. No está
    confirmado; se deja anotado por si vuelve a pasar y confunde a alguien.
  - **El 029 está commiteado en `main`** (31 archivos, incluidas las dos migraciones y estos
    docs). Árbol limpio; typecheck, lint, build y 495 tests, todos limpios.
  - **En `dev` se gastaron los datos de prueba del recorrido anterior.** Las dos ventas de
    Ana Prueba y sus tres abonos quedaron anulados, más una venta nueva que se creó y se anuló para
    probar la cascada. Queda viva una llamada de compromiso de pago. Si hace falta ver
    `/personas/[id]` con contenido vigente, hay que registrar algo nuevo desde `/mi-dia`.
  - **A desarrollo se le cargó `closer_id = 'desarrollo'` en `dev`.** Estaba en `null` desde que volvió a
    `developer`, y sin eso `/mi-dia` rechaza cualquier registro. En `production` sigue sin cargar.

  **Qué es el 029, en una línea:** una llamada, una venta o un abono se ANULAN con motivo, dejan de
  contar en toda métrica, y siguen viéndose tachados en el historial de la persona.

  🎯 **LA LECCIÓN DE LA SESIÓN, y no es sobre anular: `revalidatePath` no refresca la pantalla que
  acaba de escribir.** Al anular un abono la base quedaba perfecta —anulado, con motivo, autor y su
  fila en `change_log`— y **la pantalla seguía mostrando el total anterior**. Escritura correcta y
  pantalla mintiendo, que es peor que fallar: quien lo viera volvería a anular "porque no funcionó".
  La causa: `revalidatePath("/personas", "layout")` no coincidía con nada (ruta dinámica, y
  `personas/` no tiene layout propio), así que esa línea parecía trabajo y no invalidaba nada, **sin
  error**. El arreglo es `router.refresh()` en el cliente para la ruta actual, y `revalidatePath`
  por PATRÓN (`"/personas/[id]", "page"`) para las otras. Está en AGENTS.md. **Ningún test lo
  habría cogido nunca**: es exactamente lo que el recorrido visual existe para encontrar.

  **Lo que se construyó:**

  - **`lib/queries/vigente.ts`** — `vigente(tabla)` es LA definición de "este registro cuenta", e
    `incluyendoAnulados(tabla)` es la marca explícita de que una consulta quiere ver lo anulado (el
    historial, ADR 0026 punto 4). Las 21 lecturas del embudo pasan por ahí.
  - **`tests/vigencia-centralizada.test.ts`** — el guardián, escrito ANTES y visto en rojo. La
    unidad de análisis es la **cadena de drizzle**, no el archivo ni el statement: dentro de una
    función no hay ningún `;` a profundidad cero, así que cortar por statements mete el archivo
    entero en una unidad y el guardián deja de poder señalar CUÁL consulta falla.
  - **`lib/mutations/anulaciones.ts`** — la cascada del ADR 0026 punto 2 en una escritura atómica,
    los permisos del punto 6 y una fila de `change_log` por registro anulado.
  - **UI**: `/personas/[id]` dejó de ser de solo lectura, y `/mi-dia` puede anular una venta desde
    la lista.

  **Tres cosas que el ticket NO pedía y que hubo que hacer:**

  1. 🩸 **`sales` no sabía de qué llamada nació**, así que la cascada "llamada cerrada → su venta"
     del ADR 0026 **no se podía cumplir**. Se agregó `sales.call_id` con índice único (una llamada
     cierra como mucho una venta, garantizado en la base) → **ADR 0027**. Las filas viejas y las de
     Sheets no tienen enlace: ahí se RECHAZA con mensaje en vez de adivinar por persona y fecha.
  2. **El guardián acabó mirando todo el código, no solo `lib/queries/`.** Ensancharlo destapó
     cuatro lecturas de esas tablas viviendo en `lib/mutations/`, fuera del alcance original.
  3. **`ventasDePersona` respondía dos preguntas distintas** con el mismo SQL: "¿sobre cuál puedo
     registrar un abono?" (`/mi-dia`) y "¿qué le pasó a esta persona?" (historial). Con la
     anulación dejan de tener la misma respuesta. Partida en dos funciones, sin un booleano.

  **Del 028, adelantado sin querer:** `trabajaLeads(rol)` (la tercera pregunta de la familia de
  roles) y **`/ajustes/usuarios` ya deja cargarle el `closer_id` y las membresías a un developer**.
  Preguntaba `rol === "closer"` a mano, así que el criterio del 028 "con el closerId cargado" era
  **imposible desde la app**. Y quedó DECIDIDO: **la vista del developer estrecha también la
  guarda**, no solo la proyección (razones en el ticket 028).

  **Los 3 hallazgos del recorrido visual de la anulación, todos arreglados:**
  1. 🔴 El refresco (arriba). El grande.
  2. **Tres botones "Anular" idénticos apilados** bajo cada venta: dos de abonos y uno que se lleva
     la venta entera. Ahora el de la venta dice "Anular la venta".
  3. **"Saldo pendiente: [monto]" en una venta anulada.** Tachada y aun así afirmando una deuda
     viva. El precio y lo abonado son hechos; el saldo es una afirmación sobre lo que alguien debe,
     y una venta anulada no reclama nada. Es el primo del "Saldo pendiente: USD -103" del cierre 1.

  **Lo que se verificó en vivo** (no solo en tests): la cascada con enlace real (toast *"Se anuló la
  llamada, su venta y 1 abono"*), la rama legacy de punta a punta (rechaza → anulas la venta → ahora
  sí), que un abono ya anulado **conserva su motivo original** cuando después se anula la venta, que
  `saldoLegible` pasó sola de "Sobrepago" a "Saldo pendiente", y que dashboard, `/mi-dia` y el
  historial cuentan la misma realidad después de anular.

  **Sigue pendiente de desarrollo, sin cambios:** cargar los 5 enlaces de PayPal, decidir el 021, el 007
  (⚠️ `production` tiene 0 productos, así que ningún closer podrá registrar una venta cerrada hasta
  que alguien los cargue), y mirar `/nerd-stats` contra `production`, que nunca se ha visto allá.

  **MINI PROMPT PARA LA PRÓXIMA SESIÓN** (copiar tal cual):

  > Retomamos el Retia CRM (retia-metrics-mani). Lee AGENTS.md y la entrada "CIERRE 2" del 18-sep
  > en docs/agents/handoff.md.
  >
  > Contexto: el ticket 029 (anular registros) está cerrado, commiteado (`8eff647`), pusheado y
  > desplegado. Las dos ramas de Neon van en 15 migraciones. 495 tests verdes, typecheck, lint y
  > build limpios.
  >
  > Lo único que quedó sin comprobar del 029: **abrir el dashboard desplegado con mi sesión.** El
  > build pasa y la app arranca, pero que las consultas nuevas corran bien contra la base de
  > `production` solo se ve pidiendo la página con sesión, y el login es mío. Dime exactamente qué
  > mirar y en qué orden; con `production` en cero llamadas y cero ventas, lo esperable es un
  > dashboard en ceros, no un error.
  >
  > Y de paso `/nerd-stats` contra production, que nunca se ha visto allá. El total de personas
  > debe rondar [n] y SUBE con cada corrida del cron, así que no compares contra un número fijo:
  > lo que importa es que los conteos por programa NO sean cero. Un cero ahí es la subconsulta
  > correlacionada del 025 volviendo.
  >
  > Después, en este orden: (1) el **007**, dar de alta al equipo en production — ojo que
  > `production` tiene **0 productos** y sin eso ningún closer puede registrar una venta cerrada;
  > (2) cargar los 5 enlaces de PayPal; (3) decidir el **021**.
  >
  > El **028** está listo para codear y ya tiene decidido que la vista estrecha también la guarda;
  > el 029 le adelantó `trabajaLeads` y el `closer_id` del developer en `/ajustes/usuarios`. El
  > 016 y el 030 pueden esperar.

- **2026-09-18 (CIERRE DE SESIÓN) — Se hizo el recorrido visual de `/mi-dia` de punta a punta.
  7 hallazgos, los 7 arreglados. Dos decisiones nuevas de desarrollo: "ver como" del developer (028) y
  poder anular/borrar desde la app (ADR 0026, tickets 029 y 030).**

  **PARA QUIEN ABRA LA PRÓXIMA SESIÓN, leer esto primero:**

  - **El recorrido visual de `/mi-dia` YA SE HIZO y pasó.** Era el pendiente número uno del cierre
    anterior. Lo que sigue sin mirarse: `/nerd-stats` **contra production** (en local sí se vio, y
    ahí los números no significan nada), y `/recursos` con contenido (está vacía en las dos ramas).
  - **Árbol limpio, todo en `origin/main`.** 477 tests, typecheck, lint y build limpios.
  - **Desarrollo volvió a `developer` en `dev`**, pero le quedaron **las dos membresías de programa
    activas**. Eso no es basura: el buscador de `/mi-dia` se filtra por MEMBRESÍA, no por rol, así
    que como developer en `dev` la búsqueda ahora sí devuelve resultados. En `production` no tiene
    membresías, así que allá sí daría 0.
  - **En `dev` quedaron datos de prueba a propósito:** 2 personas ("Ana Prueba" en Comunicarte,
    "Ana En Tactical"), 2 llamadas, 1 venta de [monto] y 2 abonos (400 + 500, con sobrepago
    confirmado). Sirven para mirar `/personas/[id]` con contenido. No se borran porque **no hay
    forma de borrarlos**, que es justo el hallazgo que originó el 029.

  🔴 **LO QUE DESTAPÓ EL RECORRIDO Y ES LO MÁS IMPORTANTE DE LA SESIÓN: no existe ni un solo
  `.delete(` en `lib/`, `app/` ni `scripts/`.** Un closer que le da a "Cerrada" por error inventa
  una venta permanente que cuenta en el embudo, en la caja y en el comparativo entre closers, para
  siempre. La única salida hoy es entrar a la base a mano. Desarrollo decidió que eso se arregla:
  **ADR 0026**, tickets **029** (anular registros) y **030** (borrar del catálogo lo no usado).

  **Los 7 hallazgos del recorrido, todos arreglados y verificados en el navegador:**
  1. 🟠 **"Persona creada" mentía cuando en realidad fue dedup.** El mismo toast verde en un alta
     real y en un correo repetido, con el nombre recién escrito descartado en silencio.
     `crearPersonaManual` ahora devuelve `{ persona, creada }` y el toast dice "Esa persona ya
     existía". El tipo `ResultadoAltaManual` obliga a distinguirlos.
  2. 🟠 **Al abono posterior le faltaba el campo Comprobante.** El estado y el envío a la acción
     existían, pero no había input: el soporte del primer pago se adjuntaba y el de los siguientes
     no. Estado muerto colgando.
  3. **404 en inglés** ("This page could not be found") en una app en español. Ahora hay
     `app/not-found.tsx` (raíz, sin sesión) y `app/(app)/not-found.tsx` (dentro del shell, con
     sidebar y salida).
  4. **Error de Base UI en consola** por `render={<Link/>}` con `nativeButton` en true: se pierde
     la semántica nativa de botón. Arreglado en `mi-dia-registro.tsx` y en `programas-admin.tsx`,
     que tenía el mismo patrón.
  5. **Mensajes de validación del navegador en inglés.** Se resolvió con
     `components/validacion-en-espanol.tsx`, montado UNA vez en el layout raíz, en vez de decorar
     los 32 inputs `required` repartidos en 7 componentes. Listener en fase de CAPTURA porque
     `invalid` no burbujea, y limpieza del mensaje al escribir o el campo queda inválido para
     siempre.
  6. **El dólar salía sin decimales** ("[monto]"). Ahora `usd` siempre lleva dos. El peso NO
     cambia: en Colombia no se cobra con centavos. Era una convención **testeada a propósito**, así
     que se cambió el test, no se rodeó.
  7. **"Saldo pendiente: USD -103"** tras confirmar un sobrepago, que le dice al closer que el
     cliente debe plata cuando pagó de más. `saldoLegible` en `lib/format.ts` devuelve **etiqueta y
     valor juntos** (un sobrepago cambia las dos) y lo importan las dos pantallas que lo preguntan.

  **Lo que el recorrido CONFIRMÓ que funciona** (nada de esto se había visto correr nunca):
  - 🎯 **La zona horaria.** Compromiso de pago con fecha 19 → `2026-09-19 17:00:00+00` (mediodía de
    Bogotá) → el historial dice "19 sep 2026". De punta a punta sin correrse un día.
  - 🎯 **La reja del sobrepago.** Rechaza con la cifra exacta, ofrece "Confirmar sobrepago" y al
    confirmar escribe. Era la garantía del ADR 0024 que nadie había ejercitado.
  - El dedup por (programa, correo) no duplica, no pisa el nombre existente y no ensucia
    `change_log`; el mismo correo en otro programa sí es otra persona.
  - El buscador: mínimo 2 caracteres, ILIKE, `%` escapado (con `%%` da "Sin resultados", no la base
    entera) y **el texto buscado nunca llega a la URL**.
  - `entrada: crm`, `num_aplicaciones: 0` explícito, responsable copiado de la sesión, cohorte
    activa asignada sola, `origen: app`, y venta+abono+llamada en una escritura atómica.
  - `/personas/[id]` da 404 limpio con id basura, **con un correo en la URL** y con uuid
    inexistente. Ningún 500.
  - El rol se relee de la base en cada emisión del token: cambiarlo surte efecto sin cerrar sesión.

  **Las dos decisiones nuevas de desarrollo (18-sep):**
  - **028 · "Ver como" del developer.** Estaba en "Futuro" y se sacó. La cookie guarda la vista y
    `rolDeVista(session)` pasa a ser LA definición de con qué rol se proyecta cada pantalla. Hoy esa
    pregunta está contestada a mano en tres sitios distintos (`/mi-dia`, `/recursos`, `/productos`),
    **y eso es exactamente por qué el hueco de `/recursos` sobrevivió al ticket 024**. El developer
    SÍ escribe cuando está en vista closer, con su propio `closerId` (decisión explícita de desarrollo);
    el truco para no tocar las mutaciones es que `actorDe` construya el actor con `rolDeVista`.
    **Queda UNA decisión abierta dentro del ticket:** si la vista estrecha también la GUARDA o solo
    la proyección. Recomendación escrita ahí: que estreche la guarda.
  - **ADR 0026 · anular y borrar.** Registros se ANULAN (soft, con quién/cuándo/motivo, nunca un
    booleano) y lo anulado desaparece de toda métrica pero se ve tachado en el historial. Del
    catálogo se BORRA de verdad solo lo que tiene cero referencias; lo demás se desactiva y la app
    dice por qué. Enmienda acotada al ADR 0012, ya reflejada en AGENTS.md.

  ⚠️ **El riesgo del 029, escrito para que nadie lo subestime:** lo difícil no es escribir la
  anulación, es **olvidar una consulta**. Una cifra inflada se ve creíble y no lanza ningún error.
  Por eso el predicado "está vigente" vive en un solo módulo y hay un test guardián que se escribe
  ANTES y se ve en rojo. Es la misma lección que la subconsulta correlacionada del 025.

  **Sigue pendiente de desarrollo, sin cambios:** cargar los 5 enlaces de PayPal, decidir el 021, y el
  007 (dar de alta al equipo en `production`). ⚠️ **Y un hallazgo nuevo para el 007:
  `production` tiene 0 productos**, así que cuando entre el equipo ningún closer va a poder
  registrar una venta cerrada hasta que alguien los cargue.

  ~~**MINI PROMPT PARA LA PRÓXIMA SESIÓN**~~ **OBSOLETO: ya se ejecutó.** El 029 se cerró el mismo
  18-sep; el mini prompt vigente es el de la entrada de arriba (CIERRE 2). Se deja el texto porque
  el razonamiento del orden sigue valiendo.

  > Retomamos el Retia CRM (retia-metrics-mani). Lee AGENTS.md y la entrada "CIERRE DE SESIÓN"
  > del 18-sep en docs/agents/handoff.md.
  >
  > Contexto: el recorrido visual de /mi-dia ya se hizo y pasó; los 7 hallazgos están arreglados.
  > Árbol limpio, todo en origin/main, 477 tests verdes. Soy `developer` en las dos ramas de Neon.
  >
  > Arranca por el ticket 029 (anular un registro, ADR 0026). Antes de tocar consultas, escribe el
  > test guardián de `lib/queries/vigente.ts` y muéstramelo en rojo: el riesgo del ticket no es la
  > anulación, es que se te escape una consulta del embudo y las cifras queden infladas sin error.
  > La migración la generas y aplicas tú en `dev`, nunca un subagente, y `production` solo con mi ok.
  >
  > Antes de empezar dime qué decides del 028: si la vista del developer estrecha también la guarda
  > o solo la proyección (tu recomendación quedó escrita en el ticket).
  >
  > Después: /nerd-stats contra production (nunca se ha mirado allá), cargar los enlaces de PayPal,
  > el 007 (ojo: production tiene 0 productos), decidir el 021. El 016 y el 030 pueden esperar.

- **2026-09-18 (cierre anterior, mismo día) — F4 cerrada, todo desplegado y vivo. Lo que falta NO es
  código: es abrir la app y mirarla.**

  **PARA QUIEN ABRA LA PRÓXIMA SESIÓN, leer esto primero:**

  - **El árbol está limpio y todo está en `origin/main`** (`f8aac63`). Sin ramas sueltas, sin
    stash, sin subagentes corriendo. El stash "wip 024 rol developer" que llevaba dos sesiones
    ahí **ya no existe**: se rescató el código y se descartó su migración (cierre 5).
  - **DESPLEGADO Y VERIFICADO.** Deploy de producción `Ready` el 17-sep 23:59, con el alias
    `retia-metrics-seven.vercel.app`. Verificado con la CLI de Vercel
    (`npx vercel ls retia-metrics --scope <equipo-de-vercel>`), que en esta máquina está logueada como
    `<cuenta-de-vercel>`. **Eso es nuevo y útil: la CLI SÍ sirve para leer deploys**, aunque el
    conector MCP de Vercel pida OAuth y no funcione en sesión no interactiva.
  - **Las dos ramas de Neon están idénticas: 13 migraciones cada una**, `dev`
    (`br-withered-sun-b439zjof`) y `production` (`br-withered-mud-b4cvvg80`), verificado por
    `neon.branch_id` y no por el nombre de la variable.
  - **Desarrollo es `developer` en LAS DOS ramas.** Con eso una sola cuenta ve las pantallas de todos
    los roles, sin cambiarse el rol en la base entre una y otra.
  - **`production` tiene UN solo usuario** (desarrollo). El equipo todavía no entra: eso es el 007.

  **Qué se cerró hoy:** **024** (rol developer, ADR 0025, migración 0012) y **025**
  (`/nerd-stats`). **Con eso F4 queda cerrada, y con ella F0–F4 completas en código.** Lo único
  abierto del CRM es el **016** (puede esperar), el **007** (operación) y el **021** (bloqueado
  por decisión de desarrollo). Detalle de cada uno en los cierres 5 y 6, abajo.

  🔴 **EL PENDIENTE NÚMERO UNO NO ES CÓDIGO.** Hay **cuatro pantallas en producción que nadie ha
  abierto nunca**: `/mi-dia`, `/personas/[id]`, `/recursos` y `/nerd-stats`. Desarrollo decidió
  explícitamente acumular toda la verificación para el final, con la advertencia sobre la mesa
  de que acumularla es lo que produjo este estado. Ahora todo está live y no hay nada que
  esperar. **`/mi-dia` es la que más urge:** es la pantalla de captura que alimenta todas las
  métricas, y un campo roto ahí ensucia la base antes de que el dashboard lo delate; ahí el
  arreglo ya no es solo de código. La sesión de recorrido merece checklist, no una pasada.

  **Tres cosas que sigue debiendo desarrollo y que nadie más puede hacer:**
  1. **El recorrido visual de las cuatro pantallas** (arriba).
  2. **Cargar los 5 enlaces de PayPal** (`scripts/cargar-enlaces-pago.ts` los lee de
     `ENLACES_PAGO_JSON`, fuera del repo; ningún link real vive en git).
  3. **Decidir el 021.**

  **Dos reglas nuevas que gobiernan de aquí en adelante:**
  - **ADR 0025:** `developer` es la única excepción a la disjunción de roles, y la excepción vive
    en UN solo lugar (`esAccesoTotal` dentro de `puedeAcceder`). **Nunca escribas `"developer"`
    en un `requireRole` ni en un `paginaConRol`.** Y pasar la guarda no es tener una pantalla
    útil: lo que la página proyecta adentro sigue decidiéndose por rol.
  - **La plantilla `sql` de drizzle no califica las columnas**, así que una subconsulta
    correlacionada devuelve **0 sin lanzar error**. Está en `AGENTS.md`. Costó la primera versión
    de los conteos del 025 y lo destapó un test, no una revisión.

  ~~**MINI PROMPT PARA LA PRÓXIMA SESIÓN**~~ **OBSOLETO: ya se ejecutó.** El recorrido visual que
  pedía se hizo el mismo 18-sep. El mini prompt vigente es el de la entrada de arriba. Se deja el
  texto porque el razonamiento del orden sigue valiendo.

  > Retomamos el Retia CRM (retia-metrics-mani). Lee AGENTS.md y la entrada "CIERRE DE SESIÓN"
  > de docs/agents/handoff.md.
  >
  > Contexto: F0 a F4 cerradas en código. Todo está en origin/main (f8aac63), árbol limpio, sin
  > stash ni subagentes. Desplegado y vivo en retia-metrics-seven.vercel.app. Las dos ramas de
  > Neon con 13 migraciones, y yo soy `developer` en las dos.
  >
  > No arranques código. Lo primero es el recorrido visual: hay cuatro pantallas en producción
  > que nadie ha abierto nunca (/mi-dia, /personas/[id], /recursos y /nerd-stats). Ármame un
  > checklist por pantalla, campo por campo, empezando por /mi-dia, que es la de captura.
  > Levanta el server local si hace falta (npm run dev, hay .claude/launch.json) y avísame qué
  > mirar; el login lo hago yo.
  >
  > Después de eso: cargar los enlaces de PayPal, decidir el 021, y el 007 (dar de alta al
  > equipo en production, que hoy tiene un solo usuario). El 016 puede esperar.

- **2026-09-17 (cierre 6) — Ticket 025: `/nerd-stats`. F4 cerrada. Sin migración.**

  **F4 queda cerrada.** Con el 024 y el 025 no queda ticket de F4 pendiente. Lo que sigue
  abierto en todo el plan es el **016** (fuentes configurables, puede esperar), el **007**
  (operación, no código) y el **021** (bloqueado esperando decisión de desarrollo).

  **Qué es `/nerd-stats`:** la salud de la herramienta sin abrir la base. Seis bloques:
  despliegue (entorno, commit, `CRON_SECRET` como sí/no y nunca su valor), usuarios activos
  por rol, registros por origen (hoja vs app — el canario de si el equipo está usando el CRM),
  conteos por programa, últimas corridas de sync y últimos cambios desde la app. Se renderiza
  entera en el servidor: es solo lectura, así que no hay componente cliente ni JS que enviar.

  **Es la primera ruta EXCLUSIVA del developer**, y salió gratis: `paginaConRol("developer")`
  cierra a gerente y closer por la misma función central que le abre todo lo demás al
  developer. El test la mira por el lado que faltaba, el restrictivo: gerente y closer,
  disjuntos entre sí, quedan los DOS afuera de la misma ruta.

  🩸 **El hallazgo de la sesión, y no estaba en el alcance: drizzle renderiza las columnas SIN
  CALIFICAR dentro de una plantilla `sql`.** La primera versión de `conteosPorPrograma` usaba
  subconsultas correlacionadas y se convertía en
  `select count(*) from "people" where "program_id" = "id"`. Ese `"id"` resuelve a la columna
  de la tabla INTERNA, así que compara una fila consigo misma: **todos los conteos devolvían 0
  y no lanzaba ningún error.** Una pantalla entera de ceros creíbles. Lo destapó el test de
  PGlite, que ya estaba escrito antes de correr nada. Reescrita con cinco consultas agrupadas
  unidas en memoria, que a esta escala es gratis y se lee obviamente correcto. **La trampa
  quedó en `AGENTS.md`** porque ningún linter la ve, y la lección general es la de siempre
  aquí: un número mudo en cero es peor que uno que revienta.

  **Dos consolidaciones por ADR 0024, ninguna pedida por el ticket:**
  - **"Últimas corridas de sync" ya existía** dentro de `estadoDeFuentes`. Dos pantallas
    (`/ajustes/fuentes` y `/nerd-stats`) haciendo la misma pregunta: se sacó a
    `ultimasCorridasDeSync` en `lib/queries/fuentes.ts` y las dos la importan. De paso ese
    módulo ganó inyección de base, que no tenía.
  - **`haceCuanto`** vivía suelto dentro de la página de fuentes; ahora está en
    `lib/format.ts` y lo importan las dos.

  **Privacidad, que era criterio de aceptación:** `ultimosCambiosDesdeLaApp` **no proyecta**
  `etiqueta` ni los valores, que es justo donde `lib/mutations/personas.ts` escribe el nombre
  y el correo de un lead. No es cuidado al pintar, es que la consulta no los pide: falla
  cerrado. El test siembra una fila de bitácora con datos de lead y verifica sobre la fila
  entera serializada, no columna por columna, así que una columna nueva con datos personales
  también lo rompe.

  **Rendimiento, el otro criterio:** medido contra `production` (varias personas), las cinco
  lecturas en paralelo tardan **356 ms**, contra **347 ms** que cuesta un `select 1` vacío
  desde la misma máquina. El trabajo de base son ~9 ms. **Salvedad honesta:** el primer golpe
  después de que el compute de Neon se duerme tarda ~1,4 s, y eso es Neon despertando.

  **Loops:** 474 tests (eran 462), typecheck, lint y build limpios. `/nerd-stats` aparece en
  el build.

  ~~🔴 **Nada de esto está desplegado todavía.**~~ **RESUELTO el 18-sep: pusheado y desplegado
  (`f8aac63`, deploy `Ready` 23:59, alias de producción), y desarrollo ya es `developer` en
  `production`.** Se deja el texto por el razonamiento del orden, que sigue siendo la regla si
  algún día se agrega otro rol. Cuando se escribió, los dos commits de hoy (024 y 025) estaban
  solo en local: desarrollo decidió dejar TODA la verificación visual para el final, con la app ya live.
  Lo que falta, en este orden: **pushear** → esperar el deploy → **poner a desarrollo `developer` en
  `production`** (la base ya lo acepta, las 13 migraciones están aplicadas en las dos ramas) →
  **sesión de recorrido de las cinco pantallas sin mirar**: `/mi-dia`, `/personas/[id]`,
  `/recursos` y `/nerd-stats`, más los enlaces de PayPal cuando los cargue.
  **El orden importa y no es negociable:** con el código viejo desplegado, un usuario con rol
  `developer` en la base cae en `esRolValido` → false → `token.rol = "closer"`, y desarrollo entraría
  como closer sin programas, o sea a una app vacía.

  ⚠️ **El riesgo que desarrollo ya aceptó por escrito:** acumular verificación es lo que produjo el
  estado actual, con pantallas en producción que nadie ha abierto. Ahora son cuatro. La sesión
  de recorrido merece checklist, no una pasada rápida.

- **2026-09-17 (cierre 5) — Ticket 024: rol `developer`. ADR 0025, migración 0012 en `dev`.
  El `git stash` de Kiro quedó cerrado.**

  **El stash ya no existe.** Se decidió (desarrollo) **rescatar el código y descartar la migración**. Por
  qué: estaba basado en `cc40d4e`, **26 commits atrás**, y su migración pedía el slot `0008`, que
  desde entonces ocupa `0008_registro_y_abonos`; el ADR que proponía como `0022` también quedó
  ocupado (ventana de venta). Un `git stash pop` ni siquiera era posible: colisionaban
  `_journal.json` y `0008_snapshot.json`. Se extrajo archivo por archivo (`git checkout stash@{0} --`
  para los cuatro que no se habían movido, `git apply -3` para los que sí), se regeneró la migración
  como **0012** y el ADR como **0025**, y se hizo `git stash drop`.

  **El código de Kiro era bueno y su decisión de diseño se conservó:** el "pasa todo" vive en un
  solo `puedeAcceder` (vía `esAccesoTotal`) y no repetido en cada guarda. Pero era ~60% del ticket.
  **Tres huecos que no cubría:**
  1. **`/mi-dia` quedaba inservible para el developer.** Pasaba la guarda, pero la página seguía
     con `programasGestionablesPorUsuario(..., "closer", ...)` hardcodeado: un developer no es
     miembro de ningún programa, así que entraba a una pantalla vacía. Kiro hizo esta misma
     inversión en `/productos` y se le olvidó aquí. **El test solo miraba la guarda.** De ahí salió
     el punto 4 del ADR 0025: *una guarda que se pasa no es una pantalla que sirve*.
  2. **`protegerAdministrador` (015) le impedía a un gerente ponerse developer a sí mismo.** Ahora
     pregunta por `esAdministrador`: gerente ↔ developer se permite (no se pierde administración),
     bajar a `closer` o desactivarse no.
  3. **Había una TERCERA definición del union de roles**, escrita a mano en `types/next-auth.d.ts`.
     La destapó `tsc`, no un test: la sesión y el token seguían creyendo que había dos roles. Es
     exactamente el ADR 0024 y estaba escondida en un `.d.ts`, que es donde nadie mira.

  **De paso dejaron de tener literales de rol** `/ajustes/usuarios` (opciones desde `ROLES`), el
  menú de usuario (`Record<Rol, string>` exhaustivo: un rol nuevo sin etiqueta rompe el typecheck) y
  el CLI de emergencia (cuenta administradores, no gerentes).

  **Base:** migración **0012 aplicada en `dev`** (`br-withered-sun-b439zjof`, verificado por
  `neon.branch_id` antes de escribir), 13 migraciones. `<correo-de-desarrollo>` quedó
  **developer en `dev`**.
  ~~🔴 **`production` sigue con 12 migraciones y desarrollo sigue de `gerente` allá.**~~ **RESUELTO el
  18-sep, con ok de desarrollo: 0012 aplicada en `production` (13 migraciones) y desarrollo es
  `developer` allá.** Ver la entrada de CIERRE DE SESIÓN arriba.

  **Loops:** 462 tests (eran 444), typecheck, lint y build limpios. Ningún test de disjunción
  gerente/closer cambió de resultado, que era el segundo criterio del "Done cuando".

  **Lo siguiente en F4 es el 025 (Nerd Stats)**, que ya está desbloqueado. `/nerd-stats` va a nacer
  con el developer cubierto sin escribir una línea para eso, porque la excepción vive en
  `puedeAcceder`.

  **Sigue pendiente de desarrollo, sin cambios:** cargar los 5 enlaces de PayPal, abrir `/mi-dia`,
  `/personas/[id]` y `/recursos` en un navegador, y decidir el 021. **El rol developer hace la
  segunda más fácil:** con una sola cuenta ya se ven las pantallas de los dos roles.

- **2026-09-17 (CIERRE DE SESIÓN) — Cuatro tickets (003, 006, 022, 023), dos refactors, ADR 0024.
  Estado del repo para no chocar en la próxima sesión.**

  **PARA QUIEN ABRA LA PRÓXIMA SESIÓN, leer esto primero:**

  - **El árbol está limpio y todo está en `origin/main`** (último commit `bc95e46`). No hay trabajo
    a medias en el working tree, no hay ramas sueltas, no hay subagentes corriendo. Se puede
    arrancar cualquier cosa sin heredar nada.
  - ~~**HAY UN `git stash` VIVO: `stash@{0}` "wip 024 rol developer".**~~ **RESUELTO el 17-sep
    en el cierre 5: rescatado y dropeado.** Se deja el texto por el razonamiento. Es avance de Kiro del 16-sep
    **sin revisar por nadie**, de un ticket que entonces no tocaba. Quien arranque el **024** tiene
    que decidir explícitamente si lo hace `pop` o lo descarta y empieza de cero. **No lo dejes ahí
    otra sesión más**: un stash sin dueño es la forma más fácil de perder trabajo o de re-hacerlo.
  - **La base está al día en las DOS ramas:** 12 migraciones en `dev`
    (`br-withered-sun-b439zjof`) y en `production` (`br-withered-mud-b4cvvg80`), verificado por
    `neon.branch_id`. Ninguna migración pendiente de aplicar.
  - **Archivos que se movieron mucho HOY** (si otra sesión corre en paralelo, que no los toque):
    `lib/queries/{personas,recursos,programas,saldo,ventas}.ts`, `lib/catalogo/{recursos,
    enlaces-pago,categorias-recurso,versionar,registro}.ts`, `lib/db/schema.ts`, `lib/nav.ts`,
    `app/(app)/{mi-dia,personas,recursos,documentos}/`, `components/{mi-dia-registro,
    historial-persona,recursos-pantalla,app-sidebar}.tsx`, y los tests de todos ellos.
  - **Sigue rigiendo el reparto por ARCHIVOS, no por el grafo de dependencias**, y las colisiones
    siguen siendo las mismas: migraciones (journal + snapshot + `schema.ts`),
    `docs/tasks/README.md`, este handoff y los commits.

  **Qué se cerró hoy:** **003** (`/mi-dia`), **006** (`/personas/[id]`), **022** (tablas de recursos
  y enlaces de pago + migración 0011) y **023** (pantalla `/recursos`). Con eso **F1, F2 y F3 quedan
  cerradas** salvo el **007**, que es operación y no código. Detalle de cada uno en las entradas de
  abajo.

  **Lo que NO es código y nadie más puede hacer (tres cosas de desarrollo):**
  1. **Cargar los 5 enlaces de PayPal.** `scripts/cargar-enlaces-pago.ts` los lee de
     `ENLACES_PAGO_JSON` (archivo fuera del repo). Ningún link real vive en git y así debe seguir.
  2. **Abrir en un navegador `/mi-dia`, `/personas/[id]` y `/recursos`.** Las tres salieron a
     producción y **ninguna ha sido vista por un humano**: exigen sesión de Google. `/mi-dia` es la
     que más urge, porque es la pantalla de captura que alimenta todas las métricas: si tiene un
     campo roto, ensucia la base antes de que el dashboard lo delate. Y el criterio de celular del
     023 está marcado `[~]`, no `[x]`, justo por esto.
  3. **Decidir el 021** (snapshot del dashboard), que sigue bloqueado esperando esa decisión.

  **Dos reglas nuevas que gobiernan de aquí en adelante:**
  - **ADR 0024 (con su enmienda del mismo día):** si dos lugares responden la MISMA pregunta, la
    respuesta vive en un módulo y los dos la importan. Nació del saldo (que estaba escrito dos
    veces: en la reja del sobrepago y en la pantalla) y se generalizó con los programas activos
    (que estaban escritos tres veces). **El matiz importa:** dos preguntas distintas que hoy dan el
    mismo SQL siguen siendo dos funciones — por eso `programasGestionablesPorUsuario` no se fusionó.
  - **`drizzle-kit generate` y `migrate` están permitidos en `.claude/settings.json`; `push` y
    `drop` están DENEGADOS a propósito.** `push` aplica el esquema sin dejar migración y se salta
    todo el historial.

  **Lección de proceso con subagentes, que costó tiempo hoy:** Kiro notificó "terminado" **antes**
  de estarlo y siguió editando archivos. Un `npm run lint` corrido en esa ventana reportó un
  warning que minutos después ya no existía, y casi se reporta como defecto un archivo a medio
  guardar. **Confirmar que el agente está `completed` (con `ListAgents`) antes de verificar nada.**
  Además dejó un proceso de polling vivo que siguió re-notificando con resultados vacíos; hubo que
  matarlo a mano. La verificación independiente de la sesión principal coincidió con su reporte
  cuando por fin llegó, así que el resultado es sólido — pero por poco.

- **2026-09-17 (cierre 3) — Ticket 023: la pantalla `/recursos`. F3 cerrada. Sin migracion.**

  **Siguiente sesión:** con esto F1, F2 y F3 quedan cerradas salvo el **007** (operación) y el
  **021** (bloqueado por decisión). Lo siguiente con código es **F4**: el **024** (rol developer),
  que tiene avance parcial **sin revisar** en `git stash` ("wip 024 rol developer"), y detrás el
  **025**. También sigue abierto el **016**, que puede esperar.

  **Código** (444 tests, typecheck, lint y build limpios). Lo implementó Kiro; la sesión principal
  revisó y corrió los cuatro loops:
  - `/recursos` con filtro por programa (incluye "Todos") y búsqueda por título, enlaces de pago
    agrupados por programa y producto, copiar/abrir e historial desplegable.
  - `/documentos` pasa a ser un `permanentRedirect` a `/recursos`; no había nada que conservar (era
    un `ProximaFase`). El ítem del sidebar se renombró a "Recursos" en `lib/nav.ts`, y con él la
    clave del icono en `components/app-sidebar.tsx`.
  - `lib/queries/recursos.ts` (solo SELECT) con los nombres de categoría y programa ya resueltos, y
    el historial por la cadena de `reemplazaA`.

  **Decisiones:**
  - **El filtro VA en la URL, al contrario que el buscador de `/mi-dia`.** No es incoherencia: allá
    lo que se teclea es el nombre o correo de un lead (dato personal, prohibido en query strings por
    `AGENTS.md`); el título de un brochure no lo es, así que aquí gana que el filtro sea compartible
    y recargable (ADR 0023). El programa viaja por **slug**, no por uuid.
  - **Leer lo pueden los dos roles; escribir solo el gerente.** No es como `/productos` (ADR 0016,
    específico de productos). Las seis acciones pasan por `requireRole("gerente")` y hay test de que
    un closer recibe `ok:false` en las seis: la barrera es de servidor, no un botón escondido.
  - Un recurso global (`programId` nulo) aparece con cualquier filtro de programa, con test.

  **Lo que NO se verificó, y es un criterio del ticket:** "en celular se usa sin scroll horizontal".
  El marcado se construyó mobile-first (sin tablas, sin anchos fijos, URLs con `break-all`) y se
  revisó por inspección, pero **nadie lo abrió en un teléfono**. Queda marcado `[~]` en el ticket,
  no `[x]`. Un test no ve un layout roto.

  **Nota de proceso:** Kiro notificó **tres veces**; las dos primeras sin reporte (avisos vacíos) y
  la tercera con el reporte completo, ya terminada la verificación de la sesión principal. Y siguió
  editando después de la primera notificación: un `npm run lint` corrido en ese momento reportó un
  warning (`plataformas` sin usar) que minutos después ya no existía, porque Kiro estaba cambiando
  ese formulario. **Una notificación no es señal de que el árbol esté quieto: hay que confirmar que
  el agente está `completed` antes de verificar**, o se verifica un estado que todavía se mueve. La
  verificación independiente de la sesión principal coincidió con el reporte cuando este llegó.

  **Deuda detectada Y arreglada en la misma sesión (desarrollo lo pidió al leer el reporte):**
  `lib/queries/programas.ts` tenía tres funciones que significaban "programas activos" y solo
  diferían en las columnas proyectadas. Quedaron en **una** `programasActivos` que devuelve id, slug
  y nombre; cada pantalla toma lo que necesita. El diff resta más de lo que suma (40 líneas fuera,
  24 dentro) y los 444 tests siguen verdes.
  - **`programasGestionablesPorUsuario` NO se fusionó**, aunque el SQL se parezca: no responde
    "cuáles están activos" sino "cuáles puede tocar esta persona" (membresía activa). Son dos
    preguntas distintas, y juntarlas por parecido sintáctico sería el error opuesto al que se estaba
    arreglando.
  - **El ADR 0024 se enmendó** con esto: la regla no era del dinero, era de las preguntas repetidas.
    Si dos lugares responden la misma pregunta, la respuesta vive en un módulo; la proyección es del
    llamador, el predicado es del módulo.

- **2026-09-17 (cierre 2) — Ticket 022: recursos y enlaces de pago. Migracion 0011 en `dev` Y en
  `production`.**

  **Siguiente sesión:** **023** (pantalla `/recursos`), que el 022 acaba de destrabar. Queda el
  **007** (operación) y el **021** bloqueado. Y dos cosas que solo puede hacer desarrollo: cargar los 5
  enlaces de PayPal, y abrir en el navegador `/mi-dia` y `/personas/[id]`.

  **Base de datos:** la **0011** está aplicada en las **dos** ramas, verificado por `neon.branch_id`
  y no por el nombre de la variable: `dev` (`br-withered-sun-b439zjof`) y `production`
  (`br-withered-mud-b4cvvg80`), las dos con 12 migraciones y las tres tablas nuevas. Se aplicó
  primero a `dev` y después a `production`, con el ok explícito de desarrollo. Es una migración
  puramente aditiva (tres `CREATE TABLE`): ningún código lee todavía esas tablas, así que
  aplicarla antes de que exista la pantalla no rompe nada.

  **Esquema (lo escribió la sesión principal; `drizzle-kit` no se delega):** `categorias_recurso`
  como catálogo del molde, `recursos` (link, no archivo) y `enlaces_pago` con monto y moneda al lado.
  - **Un recurso global tiene `program_id` NULL y Postgres considera dos NULL como DISTINTOS.** Un
    índice único ingenuo habría dejado pasar dos recursos globales vigentes con el mismo título, que
    es exactamente lo que el ticket prohíbe. `nullsNotDistinct` **no existe en drizzle 0.45**
    (verificado en `node_modules`), así que el índice va sobre
    `coalesce(program_id, <uuid de ceros>)`, y es PARCIAL para que el historial no ocupe cupo.
  - `vigente` (cuál es la versión de hoy) y `activo` (borrado suave del molde) son distintos y los
    dos hacen falta: una versión reemplazada queda `vigente = false` pero `activo = true`.

  **Código de Kiro** (420 tests, typecheck, lint y build limpios; revisado por la sesión principal):
  - `lib/catalogo/versionar.ts` con `reemplazarVersionado`, compartido por recursos y enlaces de
    pago **citando el ADR 0024**: las dos hacen lo mismo, así que lo hace un módulo y las dos lo
    importan. **El orden de las escrituras no es opcional:** primero el UPDATE que baja la vigente
    (libera el cupo del índice), después el INSERT de la nueva; al revés Postgres tira un `23505`
    que parece aleatorio.
  - `lib/catalogo/{categorias-recurso,recursos,enlaces-pago}.ts` sobre el molde, zod exigiendo
    `https://` (ADR 0017), y una línea en `lib/catalogo/registro.ts` para que las categorías salgan
    en `/ajustes/catalogos`.
  - Un duplicado sale como **409**, no 400: es lo que el molde ya hacía desde el ticket 011. El
    prompt de delegación decía 400; Kiro siguió el repo, que es lo correcto.

  **Los 5 enlaces de PayPal NO están cargados.** `scripts/cargar-enlaces-pago.ts` los lee de
  `ENLACES_PAGO_JSON` (archivo fuera del repo) y falla con mensaje explícito si falta. Ningún link
  real ni placeholder vive en el repo: son datos de pago y no van a git.

  **Permisos:** `.claude/settings.json` ahora **permite** `drizzle-kit generate` y `migrate`, y
  **deniega** `push` y `drop`. `push` aplica el esquema directo sin dejar archivo de migración: se
  salta el historial y la revisión, que es la disciplina que este repo enforza. La denegación es
  deliberada, no un olvido.

- **2026-09-17 (cierre) — ADR 0024: el saldo estaba escrito dos veces. Centralizado. Sin
  migracion.**

  **Siguiente sesión:** F1 y F2 cerradas salvo el **007** (operación, no código). Con código lo
  siguiente es **F3**: el **022** está listo, y detrás el **023**. El **021** sigue bloqueado.

  **Lo que lo destapó:** al cerrar el 006 se reportó que `historialDePersona` "compone
  `ventasDePersona` en vez de repetir el SQL del saldo". Desarrollo respondió la regla general (no dejar
  que el saldo se desincronice; priorizar bajo acoplamiento y centralización). Al revisarlo con eso
  en mente salió que la composición del 006 evitó una **tercera** copia, pero **ya había dos**, con
  el SQL idéntico palabra por palabra: `saldoDeVenta` (la reja que bloquea un sobrepago) y
  `ventasDePersona` (lo que el closer ve en pantalla). Una pantalla y una reja discrepando sobre el
  mismo número no se descubre hasta que el dinero no cuadra.

  **Código** (392 tests, typecheck, lint y build limpios):
  - `lib/queries/saldo.ts` nuevo: `ABONADO`, `SALDO` y `estaPagadaCompleta`, la única definición.
    `lib/queries/ventas.ts` y `lib/queries/personas.ts` ahora la importan; ninguna consulta escribe
    `sum(abonos.monto)` a mano.
  - `tests/saldo-centralizado.test.ts`: lee la misma venta por los dos caminos y exige que
    coincidan, con abonos parciales, sin abonos, sin precio de contrato y con sobrepago. **Un
    comentario pidiendo no separarlos no falla nunca; este test sí.**
  - Refactor sin cambio observable: misma salida, mismas columnas, ninguna migración.

  **ADR 0024** lo deja escrito, y la regla subió a `AGENTS.md` (Restricciones no-negociables):
  si dos lugares tienen que dar la misma cifra, la cifra vive en un módulo y los dos la importan.
  Es el mismo error que el ADR 0023 ya había evitado por otro lado (descartar
  `dashboard-por-closer.ts` para no duplicar el anclaje de fecha en Bogotá); ahora tiene nombre.

  **Glosario:** entraron *Saldo pendiente*, *Sobrepago* e *Historial de una persona*.

  **Pendiente que dejó abierto:** nadie ha verificado `lib/queries/dashboard.ts` contra esta regla.
  Hoy no parece duplicado, pero es una revisión que no se hizo, no una garantía.

  **Dudas de desarrollo resueltas en esta sesión** (quedan acá porque volverán a aparecer):
  - *"¿Cómo así que no lista personas?"* — **Persona** = un lead deduplicado por correo, el ser
    humano. El dashboard muestra **cuentas** (agendas, cierres, caja, comparativo), no nombres: no
    hay ninguna fila con un nombre en la que se pueda hacer clic. Por eso el enlace al historial
    salió del buscador de `/mi-dia`. Darle una lista de personas al dashboard es trabajo real
    (¿qué personas?, ¿del rango?, ¿paginadas?) y merece su propio ticket si se quiere.
  - *"¿Las dos decisiones son para atacar 500 y 404?"* — Solo una. **Quién ve la página** es
    permisos (gerente y closer, ADR 0009), no errores. **El guard de uuid** sí es de errores: un
    correo en la URL contra una columna uuid revienta en Postgres y saldría como **500**, que
    insinúa que el id existe y esconde que el problema era la URL; el **404** dice la verdad.

- **2026-09-17 (noche) — Ticket 006: `/personas/[id]`, el historial de una persona. Sin
  migración.**

  **Siguiente sesión:** F1 y F2 quedan cerradas salvo el **007** (alta de los closers reales, es
  operación, no código). Lo siguiente con código es **F3**: **022** (recursos + enlaces de pago),
  que está listo, y detrás el **023**. El **021** sigue bloqueado esperando decisión. Y sigue
  pendiente la prueba manual de `/mi-dia` y de esta pantalla con login real.

  **Código** (385 tests, typecheck, lint y build limpios; hecho en la sesión principal con TDD,
  rojo-verde-refactor de a un comportamiento):
  - `historialDePersona` en `lib/queries/personas.ts`: persona + llamadas + ventas con sus abonos.
    **Compone `ventasDePersona` (del 003) en vez de repetir el SQL del saldo**: el dinero se resta
    en un solo lugar, porque dos definiciones de "saldo" se desincronizan sin que nadie lo note.
    Los abonos de todas las ventas salen en UNA consulta con `inArray`, así el número de consultas
    no depende de cuántas ventas tenga la persona.
  - `app/(app)/personas/[id]/page.tsx` y `components/historial-persona.tsx`: **solo lectura**, sin
    componente cliente ni server action, porque editar o borrar registros pasados está fuera del
    alcance. Los motivos, orígenes y plataformas salen resueltos a su nombre (nunca el uuid), y los
    montos con su moneda al lado.
  - Los timestamps se pasan por `diaDeCalendario` antes de formatear: es la única definición de
    "qué día es" del proyecto, y Vercel corre en UTC mientras el equipo está en Bogotá.

  **Tres decisiones, con su argumento:**
  - **El enlace sale del buscador de `/mi-dia`, no del dashboard.** El objetivo del ticket decía
    "desde el dashboard, entrar a una persona", pero **el dashboard no lista personas**: muestra
    agregados. La puerta que el ticket suponía no existía. Ponerla ahí exigía agregarle una lista
    de personas al dashboard, que es una feature nueva. El buscador del 003 es hoy el único lugar
    donde se listan personas.
  - **La ven gerente y closer**, igual que el dashboard desde el que se entra (ADR 0009). Ningún
    ADR pide restringirla más, así que no se inventó una restricción.
  - **Un id que no es uuid es 404 sin tocar la base.** `where id = 'lead@correo.co'` sobre una
    columna uuid revienta en Postgres y saldría como 500, que además insinuaría que el id existe.
    Hay test de que en ese caso la query ni se llama.

  **Base de datos:** sin cambios. Ninguna migración nueva.

  **Verificado / no verificado:** `npm test` (385), typecheck, lint y `npm run build`. **No** se
  abrió en el navegador: la página exige sesión de Google.

- **2026-09-17 (noche) — Ticket 003: `/mi-dia` deja de ser un `ProximaFase`. Sin migración,
  sin mutaciones nuevas.**

  **Siguiente sesión:** **006** (historial de una persona), que ya tenía su dependencia (005)
  cerrada. Sigue pendiente la prueba de login real, lo único que no se puede verificar desde acá.

  **Código** (371 tests, typecheck y lint limpios; un solo commit). Lo implementó Kiro con TDD; la
  sesión principal revisó contra el "Done cuando" y corrió los tres loops:
  - **La pantalla no escribe nada por su cuenta.** Todo lo que toca la base ya existía: 002
    (`registrarLlamada`), 019 (`registrarAbono`), 026 (`asignarResponsable`, `crearPersonaManual`).
    El ticket aportó lectura, UI y server actions. `lib/db/schema.ts` y `lib/mutations/*` quedaron
    intactos.
  - `lib/queries/personas.ts` (solo SELECT): `buscarPersonas` acotada a los programas donde el
    closer tiene membresía **activa** (mismo join que `programasGestionablesPorUsuario`), ILIKE
    sobre nombre y correo con los comodines escapados, mínimo 2 caracteres y tope de 20 filas;
    `ventasDePersona` con lo abonado y el saldo **calculados en SQL sobre `numeric`** y devueltos
    como texto, igual que `saldoDeVenta` (el dinero nunca pasa por un float de JS).
  - `app/(app)/mi-dia/acciones.ts`: seis acciones, **todas con `requireRole("closer")`**, incluida
    la de tomar persona. `asignarResponsable` acepta gerente, pero esta pantalla es del closer
    (ADR 0003) y la barrera se declara en la ruta. Resultado serializable, nunca se lanza al
    cliente (patrón de `productos/acciones.ts`).
  - `components/mi-dia-registro.tsx`: buscador, alta manual, formulario con los campos
    condicionales de la tabla del ADR 0015, y abonos sobre las ventas existentes. Reusa
    `ProductoCrearEnLinea` tal cual (se escribió en el 017 pensando en esta pantalla). Los montos
    salen por `monto(valor, moneda)` y las fechas por `fecha(iso)`: nada formateado a mano.

  **Dos decisiones que tomó la sesión principal antes de delegar, para que no se inventaran:**
  - **El texto del buscador NO va a la URL.** Un correo o un nombre en un query string viola
    "ningún dato personal en URLs" de `AGENTS.md`. La búsqueda es una server action con el texto
    en estado local. No contradice el ADR 0023 (el filtro del dashboard sí vive en la URL): allá
    lo que viaja es un `closerId` y un preset de rango, no el dato de un lead.
  - **Las fechas del formulario se anclan al MEDIODÍA de Bogotá** (`T12:00:00-05:00`), en la
    acción y no en la mutación (que pide `z.date()` y no se toca). Con `new Date('2026-09-20')`
    —medianoche UTC— el día se lee como 19 en Bogotá y un compromiso de pago quedaría registrado
    un día antes del prometido. Hay test que lo fija leyendo la fila en `America/Bogota`.

  **Base de datos:** sin cambios. Ninguna migración nueva, ninguna escritura en `production`.
  Las 11 migraciones siguen siendo las del 17-sep; "aplicar el 003 en producción" no tocó la base
  porque el ticket no trajo esquema.

  **Desplegado:** commit `47e2413` empujado a `main` el 17-sep en la noche, con `npm run build`
  limpio antes del push. `main` es la rama de producción en Vercel, así que el push dispara el
  deploy. **El resultado del deploy no se verificó desde la sesión** (el MCP de Vercel pide
  autorización y la sesión era no interactiva): queda por confirmar en el panel.

  **Verificado / no verificado:** `npm test` (371), typecheck, lint y `npm run build`, corridos por
  la sesión principal además de por Kiro. **No** se abrió en el navegador: la página exige sesión
  de Google. `/mi-dia` salió a producción sin que ningún humano la haya visto renderizada; es una
  pantalla de captura del closer, así que la primera pasada manual es la prueba que falta.

  **Dos costuras conocidas, ninguna introducida por este ticket:**
  - El botón de confirmar sobrepago se activa detectando la palabra "sobrepago" en el mensaje de
    error de `registrarAbono`. Si alguien reescribe ese mensaje, el flujo de confirmación
    desaparece sin que nada falle. Se hizo así porque la mutación devuelve un string y este ticket
    no podía tocarla; el día que moleste, la mutación necesita un código de error, no la UI otra
    regex.
  - `ventasDePersonaAccion` y `registrarAbonoAccion` reciben un id y no comprueban membresía en el
    programa. Es exactamente lo que ya hacen el dashboard (`/programas/[slug]` abre a cualquier
    closer, ADR 0009) y `registrarAbono` desde el 019: es la política vigente, no un hueco nuevo.
    Si alguna vez se decide acotar por membresía, se decide para los tres a la vez.

  **Fuera del 003 a propósito:** seleccionar automáticamente el producto recién creado en línea.
  `crearProductoAccion` no devuelve el id del producto nuevo y cambiarla estaba fuera de alcance;
  hoy se refresca la lista y el closer lo elige.

- **2026-09-17 (tarde) — Ticket 005: el dashboard real en pantalla, con metricas individuales por
  closer. ADR 0023. Sin migracion.**

  **Siguiente sesion:** **003** (`/mi-dia`), que ya tiene todo lo que necesitaba (002, 019, 015,
  026). Despues **006** (historial de persona), que dependia del 005. Y sigue pendiente la prueba
  de login real, que es lo unico que no se puede verificar desde aca.

  **Codigo** (350 tests, typecheck, lint y `npm run build` limpios; un solo commit):
  - **005** `/programas/[slug]` deja de ser un `ProximaFase`: tarjetas (caja por moneda, ventas,
    llamadas y % show, % cierre, leads contra meta, compromisos), cohorte con su dia habil y su
    meta dinamica, comparativo entre closers, motivos y origenes. `components/dashboard-programa.tsx`
    no calcula ni consulta nada, y `components/filtro-dashboard.tsx` solo escribe en la URL.
  - **Decision de desarrollo que cambio el diseno a mitad de camino (ADR 0023):** el filtro por closer
    NO se queda en el comparativo. Baja hasta `lib/queries/dashboard.ts`, que pasa de
    `(programId, rango, db)` a `Alcance = { programId, rango, closerId? }`. Con eso quedan
    individuales tambien los leads (por `people.responsableCloserId`), los compromisos, los
    motivos, los origenes y la contribucion a la cohorte. Se descarto el modulo aparte
    (`dashboard-por-closer.ts`) para no tener dos implementaciones del anclaje de fecha en Bogota
    y del agrupado por moneda.
  - **Lo que NO se invento:** no hay meta individual. `vistaDeCohorteActiva` suma
    `vendidosDelCloser` como contribucion y deja la meta, la meta dinamica y el cumplimiento
    medidos contra la cohorte completa (ADR 0022). Y como "sin responsable" es valido (ADR 0021),
    la suma de leads de los closers no da el total del programa: la pantalla lo dice.
  - **El comparativo no se puede filtrar y lo impide el compilador:** el alcance de
    `embudoPorCloser` es `Omit<Alcance, "closerId">`. Es la garantia de "todos ven todo" (ADR
    0009) escrita en el tipo, no en un comentario.
  - `lib/rangos.ts` (puro, 11 tests): hoy, semana (lunes a hoy), mes (dia 1 a hoy), cohorte (su
    ventana de venta hasta hoy, sin pasarse del cierre) y personalizado. Un preset imposible cae a
    "hoy" **y el selector muestra "hoy"**: nunca dice que estas viendo algo distinto de lo que ves.
  - `lib/format.ts`: `monto(valor, moneda)` (la moneda siempre al lado, la caja una linea por
    moneda) y `fecha(iso)` → "14 ago 2026" (se parte el string, no se construye un `Date`, porque
    la fecha es un dia de calendario y no un instante). `Intl` en es-CO daba "14 de ago de 2026" y
    "sept", que no es como escribe el negocio.
  - `lib/dias-habiles.ts`: el helper privado `isoBogota` se exporto como `diaDeCalendario`. Es la
    unica definicion de "que dia es hoy" del proyecto; la pagina la usa sobre `new Date()` para no
    depender de la zona del servidor (Vercel corre en UTC).
  - **El filtro vive en la URL, nunca en la sesion.** `armarVistaDelDashboard` no recibe rol ni
    sesion, y `tests/paginas.test.ts` corre la pagina como gerente y como closer y compara con que
    argumentos pide la vista. Si alguien mete una diferencia por rol, ese test falla.

  **Base de datos:** sin cambios. Ninguna migracion nueva, ninguna escritura en `production`.

  **Verificado / no verificado:** tests, typecheck, lint y build, mas un render del componente a
  HTML con datos de forma real (dos monedas, tasas nulas, cohorte con ventana, fila "sin closer").
  **No** se abrio en el navegador: la pagina exige sesion de Google y eso lo tiene que probar desarrollo.

  **Fuera del 005 a proposito:** la pauta (ninguna consulta del 004 la lee, aunque el texto viejo
  del `ProximaFase` la prometia) y las graficas.

- **2026-09-17 — Seis tickets cerrados (018, 027, 002, 026, 004 + esquema del 026), ADR 0022,
  migraciones 0008-0010 en las dos ramas, y la primera tanda de sesiones en paralelo.**

  **Siguiente sesion:** **019** (registrar abono, ya destrabado por el 002) y **005** (dashboard
  en pantalla, destrabado por el 004). Despues **003** (`/mi-dia`), que necesita 002, 019 y 026.
  Prompts listos en el historial de la sesion del 17-sep.

  **Codigo** (306 tests, typecheck y lint limpios; un commit por ticket):
  - **018** esquema del registro y abonos: `resultado_llamada` a 8 valores, `calls` con
    `fechaSeguimiento`/`motivoId`/`origenId`, `sales` con `productoId`, tabla `abonos` con
    `onDelete: restrict`, y `lib/abonos/esquema.ts` (solo USD). **Decision de desarrollo:
    `sales.esPagoCompleto` se elimina**, no queda como cache: todo derivado se calcula (enmienda
    en el ADR 0013). La 0008 copia cada `montoAbonado` viejo a un abono; habia 0 ventas.
  - **027** ventana de venta por cohorte (**ADR 0022**, sale de `/grill-with-docs`). Los reportes
    diarios desmienten las dos reglas que el glosario daba por buenas: el inicio no se deduce del
    cierre de la cohorte anterior (Comunicarte C2 arranca 14-ago, no 12-ago) y el cierre no se
    deduce del inicio de clases (un programa cierra el mismo dia, el otro la vispera). Ahora
    `cohorts.fechaInicioVentas` es dato editable y un `CHECK` impide una cohorte activa sin el; el
    cierre de Comunicarte C2 se corrigio a 21-sep. Verificado: 27 habiles y el 15-sep es el dia 23.
  - **002** `cohorteActiva` y `registrarLlamada` (`lib/mutations/registro.ts`): inserta la llamada
    con `origen="app"` y el `closerId` de la sesion; si el resultado es `cerrada`, la venta y su
    primer abono van en el mismo lote atomico. Rechaza producto de otro programa, producto
    desactivado y plataforma desactivada.
  - **026** `asignarResponsable` y `crearPersonaManual` (`lib/mutations/personas.ts`): una sola
    regla de asignacion (el closer destino vende en ese programa y esta activo) que de paso impide
    que un closer ajeno se lleve personas. El sync no incluye `responsableCloserId` en su
    registro, asi que no lo pisa, y una persona `crm` que reaparece en el formulario pasa a
    `formulario` con rastro en la bitacora. Un closer sin `closerId` recibe 400, no un 403 enganoso.
  - **004** `lib/queries/dashboard.ts`: caja por fecha del abono y agrupada por moneda (nunca
    mezcla dos), tasas `null` en vez de `NaN` con 0 agendas, anclaje de fechas en Bogota
    (02:00Z del 16 es el 15), leads solo de entrada `formulario`, y una cohorte sin inicio de
    ventas devuelve `null` en vez de inventar ventana.
  - `vitest.config.mts`: `testTimeout` y `hookTimeout` a 20s. Los tests con PGlite aplican todas
    las migraciones; con varias sesiones compitiendo por la maquina el suite se caia en cascada
    por el reloj, no por el codigo. **Un fallo de timeout aca no es una regresion: re-corre el
    archivo solo antes de investigar.**

  **Base de datos:** `dev` y `production` con 11 migraciones (0008, 0009 y 0010). `production`
  tiene **varias personas** reales; `dev` tiene 0, asi que una prueba manual contra `dev` necesita
  sembrar datos primero.

  **Proceso, tres cosas que costaron tiempo y no se repiten:**
  - **Las migraciones las genera y aplica la sesion principal, nunca un subagente** (regla ya en
    `AGENTS.md`). `drizzle-kit generate` es interactivo: pregunta si una columna es un renombre
    cuando una se va y otra llega, y dejo a Kiro colgado 12 minutos sin poder contestar. Desde la
    sesion principal se responde con `expect`.
  - **Un `CHECK` nuevo se crea DESPUES de arreglar los datos**, en la misma migracion. El de la
    0009 habria fallado con las dos cohortes activas que estaban sin inicio de ventas.
  - **El reparto en paralelo se hace por ARCHIVOS, no por el grafo de dependencias.** El 17-sep
    corrieron tres sesiones (002, 004, 026; una en otra cuenta) sin un solo choque. Los puntos de
    colision son las migraciones (journal + snapshot + `schema.ts`), `docs/tasks/README.md`,
    `docs/agents/handoff.md` y los commits. Reglas: nadie corre `drizzle-kit`, nadie edita el
    tracker ni el handoff, cada sesion commitea nombrando sus archivos (nunca `git add -A`), y el
    coordinador revisa contra el "Done cuando", marca y migra. **No van en paralelo dos tickets
    que escriben la misma logica** (019 y 002 comparten el insert del abono) ni dos que necesiten
    migracion (016 y 022).

- **2026-09-16 (cierre) — ADR 0021, tickets 012, 013, 015, 014, 017 y 020, migraciones
  0004-0007 en las dos ramas, incidente de `.env.local` resuelto.**

  **Siguiente sesion:** seguir **Now** en orden, por partes. El 024 (rol developer) **no** va
  ahora: es de F4 y espera su turno (su avance parcial esta en un stash, ver abajo).

  **Codigo** (Kiro con TDD, cada ticket revisado contra su "Done cuando", un commit por ticket;
  235 tests, typecheck y lint limpios):
  - `/grill-with-docs` sobre el responsable del lead: **ADR 0021** (responsable y alta manual
    viven en el CRM; las hojas no tienen columna de closer). Ticket nuevo **026** (depende de 015,
    bloquea 003). Glosario: Responsable, Alta manual.
  - **012** catalogos `motivos` y `origenes` (migracion 0004).
  - **013** `/ajustes/catalogos` sobre `lib/catalogo/registro.ts` (un catalogo nuevo = una
    linea); el molde gano `reactivar`; un id no-uuid da 400.
  - **015** `/ajustes/usuarios`, `users.calendlyEmail`, `miembros_programa` (migracion 0005).
    Un solo esquema para la pantalla y el CLI. Deuda y respuestas a desarrollo en el ticket: el CLI
    ahora pide uuid de programa para un closer; "usuario" es la cuenta que entra (closer o
    gerente, no un lead) y su fila y sus programas se guardan en dos lotes (no atomico).
  - **014** `/ajustes/programas` y `/ajustes/programas/[slug]`; indice unico parcial "una
    cohorte activa por programa" (migracion 0006). Cerrar una cohorte es su "desactivar".
  - **017** `/productos` para gerente y closer (el closer solo en sus programas), tabla
    `productos` (migracion 0007). Semillas en `seed-datos.ts`, solo insertan lo que falta.
  - **020** `lib/dias-habiles.ts`: dias habiles en Bogota, meta dinamica y lineal.

  **Base de datos (verificado con `neon.branch_id`):**
  - **Incidente:** `DATABASE_URL` de `.env.local` era la misma URL que `DB_PROD`, asi que todo lo
    local escribia en `production`. Desarrollo lo arreglo: hoy `DATABASE_URL` = `dev`
    (`br-withered-sun-b439zjof`) y `DB_PROD` = `production` (`br-withered-mud-b4cvvg80`).
    Detalle en el ADR 0018; regla nueva en `AGENTS.md`: comprobar la rama antes de escribir.
  - 0004-0007 aplicadas a `production` (por decision de desarrollo, antes de arreglar `dev`) y luego a
    `dev`. Las dos ramas: 8 migraciones, 7 plataformas, 8 motivos, 7 origenes.
  - `dev` sembrada (2 programas, 4 cohortes, 3 productos, 10 fuentes). `production` **sin
    productos**. En las dos, el unico usuario es desarrollo como `gerente`;
    `<correo-administrativo>` no esta cargado.

  **Hallazgo:** la ventana de venta de Comunicarte C2 del reporte (14-ago a 21-sep) no coincide
  con la semilla (inicio implicito 12-ago, cierre 22-sep). Decision pendiente en el tracker;
  bloquea 004.

  **Pausado:** desarrollo pidio ser `developer`, pero ese rol es el ticket 024 (F4). Kiro alcanzo a
  empezarlo y se detuvo; su avance **sin revisar** esta en `git stash` ("wip 024 rol developer").
  No se aplico nada en ninguna base. Retomarlo cuando le toque (notas en el ticket).

- **2026-09-16 (noche) — F0 arranca: tickets 008-011 hechos, migraciones en las dos ramas, Google
  Cloud y login pasados a Retia, respuestas de operaciones bajadas.**

  **Codigo** (Kiro implementa con TDD en segundo plano; cada ticket se reviso contra su "Done
  cuando" y va en su propio commit; 94 tests, typecheck y lint limpios):
  - **008** Corte → Cohorte. Migracion `drizzle/0002_*` escrita a mano, solo `RENAME`.
  - **009** `tests/contrato-extension.test.ts`: falla si un programa aparece escrito en `lib/`,
    `app/` o `components/` (contenido **y** rutas).
  - **010** Programas desde la base: `app/(app)/programas/[slug]`, `lib/queries/programas.ts`,
    `lib/nav.ts` puro, `destinoInicial()` en `lib/auth/page-guards.ts`; las rutas viejas
    redirigen desde `next.config.ts`. La descripcion del dashboard ya no trae la fecha de C2;
    vuelve con `cohorteActiva()` (002).
  - **011** Molde `lib/catalogo/molde.ts` (listar/crear/editar/desactivar, `change_log` con
    `userId`, nunca `DELETE`) estrenado con `lib/catalogo/plataformas.ts`. Migracion `0003_*`
    con 7 plataformas. La base entra por parametro; `lib/db/ejecutar-juntas.ts` usa `batch`
    (neon-http) o `transaction` (PGlite). Deuda: un id que no es uuid da 500 (validar en 013).
  - **ADR 0020 (desarrollo):** tests de base con PGlite en memoria; `tests/helpers/base-de-prueba.ts`
    aplica todas las migraciones.
  - **Bug evitado:** el `when` de 0002 en el journal era mayor que el de 0003 y el migrador se
    habria saltado 0003. Corregido; `tests/migraciones.test.ts` lo vigila.
  - `npm run cuenta-servicio -- <ruta>` acepta la ruta de la llave.

  **Infraestructura (verificado):**
  - Migraciones 0002 y 0003 aplicadas en `dev` (`npm run db:migrate`) y en `production` (SQL
    Editor de Neon, una transaccion, con las filas de `drizzle.__drizzle_migrations` y los mismos
    hash que `dev`). Ambas: 4 migraciones, 7 plataformas.
  - `DATABASE_URL` de Vercel Production recargada por desarrollo con la rama `production`.
  - Google Cloud: todo lo de la app vive en el proyecto **`retia-growth`**. Cuenta de servicio
    `<correo-de-la-cuenta-de-servicio>` en `.env.local` y Vercel
    Production; las dos hojas compartidas y `npm run descubrir` las ve. El **login** se movio a
    un cliente OAuth web de `retia-growth` (antes vivia en el proyecto personal
    `google-workspace-mcp`); Google acepta las URIs de produccion y `localhost:3000`, y
    `.env.local` y el deploy de produccion usan el mismo cliente. `AUTH_URL` en Production.
  - Produccion desplegada y sana (`/api/health` 200, redirecciones 308 ok).
  - **`production` sembrada** (`seed:datos`): 2 programas, 4 cohortes, 10 fuentes (3 activas).
    Estaba vacia.
  - **Enmienda al ADR 0018 (desarrollo):** la URL de `production` vive en `.env.local` como
    `DB_PROD`. Ningun codigo la lee; lectura libre, escritura solo con ok de desarrollo.

  **Decisiones de negocio** (detalle en `insumo-fuera-del-repo` y el
  tracker): closers activos closer A y closer B; los usuarios reales (closers y managers) se cargan
  desde la UI del 015 al salir a produccion; abonos siempre en USD y el closer convierte al
  registrar; snapshot de ultimo, parecido al reporte diario actual; `Estado` es la clasificacion
  del lead (valores contados y mapeo propuesto en F-01). **Alcance nuevo:** todo lead tiene un
  closer responsable que se asigna en el CRM, y eso choca con ADR 0004.

  **Hallazgos:** la hoja de Tactical tiene pestanas que `docs/estructura-bbdd.md` no documenta
  (`🚨 Urgencias`, `_urg_data`, `Leads interesados en prox. Cohort`, `Lead Magnet Ruta`,
  `BK_*_20260905_1650`). `New form` devuelve justo [n] filas (eran [n] el 19-ago): revisar
  si son filas vacias con formula.

  **Siguiente sesion, en orden:** ver **Now** abajo.
  Skills sugeridas: `/grill-with-docs` (responsable del lead vs ADR 0004), `/tdd` por ticket
  delegando a Kiro.

- **2026-09-16 (tarde) — Sesion de riesgos: S-14, CRON_SECRET, B-01, decisiones de negocio.**

  **Siguiente sesion, en orden** (_todo resuelto en la sesion de la noche salvo F-03 + F-07_):
  1. Cargar `GOOGLE_SERVICE_ACCOUNT_JSON_B64` (`npm run cuenta-servicio`, necesita el JSON de
     Google Cloud) en `.env.local` y en Vercel Production.
  2. S-10: `AUTH_URL=https://retia-metrics-seven.vercel.app` en Production + callback en Google OAuth.
  3. Redeploy de produccion y probar `/api/cron/sync` (hoy responde 500: falta `CRON_SECRET` en el
     deploy activo, falla cerrado, esperado).
  4. Confirmar que la `DATABASE_URL` de Production es la rama `production` (ADR 0018).
  5. F-03 + F-07 juntos, con migracion en `dev` (diseno en el tracker).
  6. Tickets 008 y 009. Cuando operaciones responda, bajar sus respuestas al tracker y los tickets.

  **Hecho:**
  - **S-14 (ADR 0018):** la base de `.env.local` es el proyecto Neon `retia-metrics-crm` (org
    Retia-Agencia, creado el 15-sep), del fork y casi vacio (0 personas, 1 usuario). Rama `dev`
    creada; `.env.local` y Vercel Preview la usan; Production conserva su `DATABASE_URL`.
    `neonctl` quedo autenticado en esta maquina (`npx neonctl ...`).
  - **Vercel:** proyecto `<equipo-de-vercel>/retia-metrics` (cuenta de gerencia, dominio
    `retia-metrics-seven.vercel.app`). La CLI de esta maquina quedo logueada como
    `<cuenta-de-vercel>`; para volver a `<usuario-de-github>`: `vercel logout` + `vercel login`. Repo
    enlazado con `.vercel/repo.json`.
  - **CRON_SECRET:** `npm run rotar` no lo genera (se corrigio esa instruccion). Nuevo
    `npm run cron-secret` (sin eco, con respaldo, `-- --vercel` sube por la API). Esta en
    `.env.local` y en Vercel Production; aplica con el proximo deploy.
  - **B-01:** la decision del sync vive en `lib/sheets/plan-sync.ts` (`planificarSync`, pura) y
    `sync.ts` solo escribe. 6 tests verificados con mutaciones; 77 en total.
  - **F-03 no se hizo:** con `neon-http` no hay advisory locks de sesion; necesita indice unico
    parcial (migracion).
  - **Decisiones:** sync de leads con Sheets **si** (operaciones); "todos ven todo" **si** e importar
    el historico de C2 **si** (desarrollo). Idea de desarrollo convertida en ADR 0019: plantilla de lead por
    programa, heredada y ajustable por fuente, campos fijos en codigo y extras a `raw`; se
    construye en el ticket 016. Las hojas **no** se estandarizan.
  - **Mensaje a operaciones** (`insumo-fuera-del-repo`): **enviado por desarrollo el
    16-sep**, esperando respuesta sobre closers y correos, moneda de abonos, leads fuera del
    formulario, formato del snapshot y valores de `Estado`.
  - Tarea de Notion del CRM actualizada con el estado. El respaldo `.env.local.bak-*` se borro.
  - Los push a `origin/main` los hace desarrollo a mano; `main` despliega a produccion en Vercel.

- **2026-09-16 — Overview del CRM, contrato de extension y re-plan completo en 5 fases.**
  Se reviso el repo entero, los grupos de WhatsApp "Ventas ComunicArte" y "Ventas creador D", y
  los 5 reportes diarios de operaciones (1 al 15 de sep, en Downloads). Hallazgos que cambiaron el
  modelo: una venta puede tener varios pagos (lead Q pago [monto] el 15-sep sobre un cupo del
  31-ago); las plataformas de pago crecen (Zelle, DollarApp, Addi); los links de pago y los
  brochures se pierden en el chat; Juanito tiene closers de Calendly escritos en su codigo;
  closer A vende en los dos programas; el reporte gira sobre origen del cierre, motivos,
  compromisos de pago con fecha y meta dinamica; hay mas de un producto por programa.

  **Decisiones de desarrollo (16-sep), ya bajadas a ADR:** 0012 contrato de extension (instancias en
  base, tipos en codigo; reemplaza el ticket 001), varios abonos separados de ventas, 0014 "Corte"
  pasa a "Cohorte" en todo, 0015 resultado ampliado (`compromiso_pago`, `cancelada`) y motivos
  como catalogo, 0016 productos por programa que crean gerentes **y** closers, 0017 recursos y
  comprobantes solo como links (descarta Vercel Blob de `docs/design.md`).

  **Documentos reescritos:** `docs/spec.md` (4 pilares + contrato, 6 criterios), `docs/plan.md`
  (fases F0-F4, modelo de datos, grafo de tickets), `docs/agents/context.md` (Cohorte, Abono,
  Producto, Recurso, Catalogo, Instancia/Tipo...), `AGENTS.md` (restriccion y contrato nuevos).
  Tickets 001-007 actualizados y 008-025 creados. **Tracker unico: `docs/tasks/README.md`.**
  Orden acordado: F0 contrato → F1 llamadas y ventas → F2 metricas → F3 recursos → F4 Nerd Stats.

  **Pendientes de negocio para operaciones** (en el tracker): lista y correos de closers activos,
  moneda de los abonos por Bancolombia/MercadoPago, lead que no esta en el sync, formato del
  snapshot, confirmacion de "todos ven todo", que importar del historico C2.
  **Propuestas de Notion sin aplicar** (desarrollo no las aprobo aun): enlazar el tracker en la tarea
  del CRM y cerrar "Pedirle a operaciones el .env.local" (el archivo ya existe).

  **No se toco codigo en esta sesion.** Siguiente paso: tickets 008 y 009 (listos). Ojo con S-14
  antes de aplicar cualquier migracion. Tarea de Notion asociada: "Definir arquitectura y
  construir dashboard CRM para closers de Retia".

- **2026-09-15 — Sesion de diseno: se creo `docs/design.md`** (vista de diseno del CRM que faltaba:
  actores, servicios por rol, propuesta de valor, layout de 3 capas, C4, secuencia por actor). Es un
  BORRADOR vivo, voz de desarrollo como principal, con etiquetas 🎯 MVP / 🔮 futuro / ⚔️ choca-con-ADR.
  Partio del raw de ideas de desarrollo (recuperado tras un incidente: el agente sobrescribio el archivo
  con `create` sin releer — leccion guardada, no repetir).

  **Decisiones de negocio nuevas tomadas por desarrollo en esta sesion (aun NO bajadas a spec/ADR/tickets):**
  1. **PDF -> snapshot.** El dashboard es el reporte en vivo; se permite un snapshot descargable a
     demanda (refleja, no re-calcula). YA aplicado en `docs/spec.md` §2. Reemplaza la restriccion
     anterior de "ningun reporte exportable". Formato (PDF/PNG/CSV) y quien lo toma: sin decidir.
  2. **Tercer rol: Developer.** All-around user (ve todo, cambia de vista, salud de la herramienta,
     settings dev). El ROL entra al MVP; las CAPACIDADES son post-scaffold. Requiere ampliar
     `rolEnum` (hoy `["gerente","closer"]`) + guards + tests + nav -> **actualiza ADR 0003
     conscientemente** (no re-litigar en silencio). Sin ticket aun.
  3. **Cuentas (cierra el bloqueante que tenia el registro por closer):** cada CLOSER entra con su
     propia cuenta Google (asi `closerId` se copia limpio de la sesion, ADR 0011 funciona); los
     MANAGERS comparten `<correo-administrativo>`; los DEVELOPERS usan cualquier cuenta.
  4. **Comprobante como archivo:** ademas de los datos de venta, ofrecer subir el comprobante como
     archivo. Recomendacion: Vercel Blob (`sales.comprobanteUrl` + endpoint upload) si el deadline
     lo permite; si aprieta, cae a post-lanzamiento. No bloquea el registro de la venta. Sin ticket.
  5. **Ambicion:** el CRM REEMPLAZA la operacion (estandarizar + automatizar + persistir), no es
     solo un dashboard de lectura.
  6. **Futuro (🔮) validado, fuera de MVP:** intake automatico por DTO+crontab desde Typeform/
     Calendly/Kapso; mapeo enriquecido de leads (perfil, notas, estado frio/caliente); calendar
     view en la pestana Calls del gerente; cambio de vista del developer.

  **Insumos guardados en el repo esta sesion:**
  - `docs/insumos/fleeting/2026-09-14-reunion-jefes-retia.md` — notas crudas de la reunion.
  - `docs/insumos/historico-c2/comunicarte-c2-consolidado.md` y `…/tactical-investor-c2-consolidado.md`
    — los dos MD historicos de operaciones (backlog hasta que se inyecten; NO son insumo limpio 1:1,
    ver `docs/spec.md` §7).

  **Lo que este diseno DESTAPO y falta hacer (deuda de reconciliacion):** el diseno introduce un
  rol y 3 features que el spec/plan/tickets actuales NO cubren. Antes de codear hay que reconciliar:
  _(Nota del 16-sep: estos numeros se reasignaron. Snapshot = ticket 021; comprobante como
  archivo = descartado por ADR 0017, queda como link; rol Developer = ticket 024.)_
  - **Ticket 008** (falta escribir): snapshot descargable. Decidir formato y permiso primero.
  - **Ticket 009** (falta escribir): comprobante como archivo (Vercel Blob).
  - **Ticket 010** (falta escribir): rol Developer (enum + guards + tests + nav) + actualizar ADR 0003.
  - **`docs/spec.md`**: sumar Developer, snapshot (ya), comprobante; mover a §2/§7 lo que sea futuro.
  - **Pendiente de negocio:** operaciones va a mandar ejemplos de reportes reales para alimentar la
    pestana de metricas del gerente. Sin recibir.

  **Decisiones abiertas** (ver `docs/design.md` §8): formato del snapshot; quien lo toma; comprobante
  en MVP o post; + los supuestos que ya venian en `docs/spec.md` §7 (todos-ven-todo sin confirmar por
  operaciones, import historico con discrepancias, lead que no esta en el sync, marco regulatorio de
  datos financieros, Calendly individual vs compartido).

- **2026-09-14/15 — Se definio que se construye: el repo se convierte en el Retia CRM.** Reunion
  de Tech Retia del 14 sep (operaciones, gerencia comercial, desarrollo B Davila, via Granola)
  detono el cambio: los closers dejan WhatsApp y el calendario compartido, y registran llamadas y
  ventas directo en la app. `docs/spec.md` (primer spec del repo) documenta el alcance: registro de
  llamada+venta en una pantalla, dashboard en vivo sin PDF, "todos ven todo" (comparativo, caja y
  pauta visibles para cualquier closer, no solo gerente).

  `/grill-with-docs` encontro y resolvio dos contradicciones reales entre el codigo y lo que se
  estaba especificando: `calls`/`sales` ya existian pero disenadas solo para filas de Sheets
  (`huellaFila`, `closerId` de texto), y `resultadoLlamadaEnum` ya era un unico estado cuando el
  spec pedia dos casillas (show/cierre) por separado. Se resolvio a favor del codigo existente.
  Cuatro ADR nuevos documentan las decisiones: **0008** (Sheets deja de ser fuente de
  llamadas/ventas, sigue siendolo para leads), **0009** (el dashboard abre a closer lo que ADR 0003
  prohibia — cambio ya aplicado en codigo: `AGENTS.md`, `lib/nav.ts`, ambas paginas de programa y
  sus tests), **0010** (se reusan `calls`/`sales` con `origen="app"`, no tablas nuevas), **0011**
  (`closerId` en escrituras nativas se copia de `session.user.closerId`, no un FK nuevo). El
  glosario (`docs/agents/context.md`) ya refleja el nuevo lenguaje.

  `/plan` produjo `docs/plan.md` (arquitectura, diagrama de flujo, modelo de datos) y 7 tickets en
  `docs/tasks/` (001 a 007), del campo de plataforma de pago que falta hasta el onboarding de
  `closerId` para closer A/closer B/setter A. Deadline de negocio: antes de que cierren los C2 actuales
  (Comunicarte 22 sep, Tactical 29 sep de 2026).

  **Supuestos sin validar con el negocio** (ver `docs/spec.md` §7): "todos ven todo" no lo confirmo
  operaciones ni gerencia comercial directamente; el import historico (dos MD consolidados que operaciones
  ya paso, en Downloads al momento de escribir esto) tiene discrepancias documentadas entre si y
  necesita una decision de reconciliacion antes de migrarse; Calendly individual vs cuenta
  compartida, sin confirmar.

- **2026-09-14 — Repo scaffolded.** Se borro la documentacion heredada (los siete prompts de
  fase del master prompt original, el informe de revision externa y su plan de remediacion,
  2.670 lineas entre los dos, y `DEPENDENCIES.md`) y el conocimiento que valia se destilo a esta
  estructura: glosario en `context.md`, constitucion y convenciones en `AGENTS.md`, decisiones en
  `docs/adr/`, deuda en el roadmap de abajo. Todo lo borrado vive en el commit `269aa6c`.
  **El plan de construccion anterior se descarto a proposito**: era el metodo de otra persona.
  Lo que viene se define con `/spec`.

- **Lo que existe y funciona hoy** (verificado: `npm test` 68 verdes, `npm run typecheck` limpio):
  - `lib/auth/` — Auth.js v5 con Google OAuth, allowlist estricta contra la tabla `users`, rol
    revalidado contra la base en cada emision de token, guards para APIs y para paginas.
  - `lib/db/schema.ts` — 10 tablas: `users`, `programs`, `cohorts`, `sources`, `people`, `calls`,
    `sales`, `ad_spend`, `sync_runs`, `change_log`.
  - `lib/sheets/` — el motor de sincronizacion: lee una pestana, resuelve columnas por texto del
    encabezado, deduplica por correo, inserta por lotes y escribe la bitacora de cambios.
  - `proxy.ts` — protege todo salvo `/login`, `/api/auth/*` y `/api/health`.
  - `POST /api/sync/[programa]` (gerente) y `GET /api/cron/sync` (con `CRON_SECRET`, falla cerrado).
  - `/ajustes/fuentes` — la unica pantalla con contenido real. Las otras cinco son placeholders.
  - 13 scripts de CLI: setup de `.env.local`, rotacion de secretos, diagnostico de hojas, seeds,
    sync manual y gestion de usuarios. Ninguno de los de diagnostico imprime datos personales.

- **Verificado contra datos reales** (2026-08-19): Comunicarte [n] filas -> varias personas
  (5,1% duplicados); Tactical Investor [n] -> [n] (38,0%). El motor reproduce el ratio
  documentado. La segunda corrida deja `change_log` intacto. Carga en frio de varias personas en
  4,0 segundos.

- **Incidente de seguridad, 2026-08-18.** Una captura de pantalla de `.env.local` abierto en
  TextEdit expuso la contrasena de Neon, el secreto de OAuth y el `AUTH_SECRET`. Se rotaron el
  mismo dia, y otra vez el 6 de septiembre junto con seis secretos mas. De ahi salen
  `npm run setup` y `npm run rotar`, que leen los secretos sin eco: **nunca se abre `.env.local`
  en un editor**.

- **Este repo es un fork independiente.** El deployment original (`retia-metrics.vercel.app`,
  bajo operaciones) no se hereda. Desde el 14-sep el fork se despliega en `<equipo-de-vercel>/retia-metrics`
  (`retia-metrics-seven.vercel.app`) con su propia base Neon (ADR 0018).

## Roadmap

> **27-sep: esta sección ya no guarda contenido propio.** Lo que sigue y en qué orden:
> [`docs/plan.md`](./plan.md) §5 (orden por pasos) y §7 (decisiones abiertas). El estado de cada
> ticket: [`docs/tasks/README.md`](../tasks/README.md). Lo que vivía aquí (detalles del entorno, datos
> de validación de C1, deuda heredada, pendientes de seguridad) está en
> [`docs/operations.md`](../operations.md). El texto anterior: `git show da68cdf:docs/agents/handoff.md`.

### Now

- 🧭 **24-oct, Hub › Origen y No agendaron cerrados** (311, 313): recorridos en local (escritorio, 375 px, closer con
  y sin membresía, Pauta). En el recorrido salió que la lista de registros (309) colgaba el deal solo por
  `submission_origen_id` y mostraba "Sin deal" a quien sí tenía uno (medido en producción, 30 días: 295 de 305 en
  Comunícate con Confianza, 187 de 786 en ComunicArte, 202 de 683 en Tactical). Ahora "¿cuál es el deal de esta
  persona?" vive en `lib/queries/deal-de-la-persona.ts` (abierto, si no el más reciente) y lo usan esa lista y No
  agendaron. Deuda: la lista de `leads` en `metricas-con-filas.ts` responde lo mismo con otra regla (el más reciente,
  sin preferir el abierto); casi siempre coinciden, pero son dos respuestas.

- 📅 **23-oct, dCal como reemplazo de Calendly** (ticket 308, `docs/tasks/README.md` §17): evaluado con docs y
  código; no se migra hasta el piloto. Fases 1 y 2 hechas; falta el reparto con el segundo host activo y el webhook.

- 🕵️ **23-oct, envíos falsos** (ADR 0105, tickets 301 a 307, `docs/tasks/README.md` §16): solo diseño, nada
  implementado. Listos para arrancar: **301** (migración, la primera de la cola) y **303** (puro, en paralelo).
  Antes de anular al troll de Tactical (su cita es una suelta en el Inbox), creador D o Gerencia guardan la evidencia.

- 🚦 **15-oct, el semáforo de pauta por WhatsApp está encendido** (tickets 259 a 269, ADR 0089 con sus enmiendas):
  los tres programas a las 8, 11, 14 y 17 h y el cierre a las 20 h, un solo mensaje por hora al grupo "Alertas Paid
  Media - Retia". Cómo se opera: `docs/operations.md` §3.1. Pendiente: confirmar que el envío de las 17:00 del 15-oct
  llegó como un solo mensaje; el presupuesto del día en el mensaje espera la respuesta de Pauta.

- 🧭 **14-oct, el Hub de métricas: audit, plan y tickets** (`docs/hub.md`). Decisiones de desarrollo en ADR 0086 a 0090: el
  Hub reemplaza Dashboard y Metas (Hoy · Comercial · Dinero · Pauta · Origen), "Comparar con" en vez de A/B, área por
  regla + árbol de Meta (los canales se definen solos), costo por agenda con agendas del CRM y TRM de cada día (A12
  cerrada), el CRM calcula el semáforo y Juanito lo manda, acciones en el CRM. Contratos C-1 y C-2 en `AGENTS.md`.
  Tickets nuevos 244 a 262; enmendados 119, 120, 122 a 125; 067 y 090 reemplazados. Decisiones abiertas: `plan.md` §7
  E (HQ-1 a HQ-8). Hecho en Ops: `ad_id`, `adset_id` y `campaign_id` como campos ocultos en los tres Typeform (con
  respaldo; se revirtió un minuto por el riesgo de las hojas y se reaplicó cuando desarrollo confirmó que ya no se usan).
  Para arrancar: ola **O10** (`plan-reparto.md` §4), carriles A y B; listos sin esperar a nadie: 250, 246, 119 y 255.

- ✅ **7-oct, ticket 204:** el selector de programa conserva la pestaña de objeto y la subpestaña
  (`?seccion=`), también al entrar o salir de Todos; filtros, paginación e ids del programa anterior
  se siguen soltando. Tests de navegación y typecheck en verde; lint sin errores (una advertencia previa)
  y build de producción completo con webpack (Turbopack no pudo enlazar un puerto en el sandbox).
- 🧭 **2-oct (noche): la operación comercial para los closers nuevos.** El 156 en `main` esperando CI y recorrido; el
  157 (handoff del setter, migración) listo detrás; el 158 bloqueado por objeciones. Los programas de closer C y
  creador C tienen que estar montados antes del lunes 5-oct (tarea en Notion).
- 🎯 **2-oct, EL MÉTODO COMERCIAL: el ciclo de vida de 30X es como se maneja Retia** (desarrollo). Transcrito en
  `docs/insumos/30x-ciclo-de-vida.md`; manual aprobado (`docs/manual-gestion-comercial.md`, su §0 es el punto de
  entrada) y dudas D-1 a D-9 y QM-12 en el ADR 0071. **El 142 está desbloqueado y al frente de la cola de
  migraciones (142 → 092 → 102).** M-1 a M-6 contestadas el mismo día (ADR 0072: una pregunta por etapa, arrastre
  con la pregunta, solo alertas, Lead Value ordena). Para retomarlo: el 142 a Codex con `/delegate` (la migración la genera y aplica la sesión principal),
  y el orden hasta el corte está en el manual §0. **Al 2-oct (madrugada): el 142 completo en `main` y la 0058
  aplicada en producción; falta el checkpoint verde.**
- ✅ **2-oct, checkpoint `cp-20261002-2`** (`3f8509a`, CI verde, producción sirve ese commit): 142, 140, 100, 073 y
  091 done. Desbloqueados 143, 128 y 118.
- ✅ **2-oct, checkpoint `cp-20261002-1`** (`526a105`, CI verde, producción sirve ese commit): 139 y 150 done
  (095 y 135 ya estaban en `cp-20261001-1`).
- 🌊 **1-oct: olas y checkpoints** (`docs/plan-reparto.md` §1, §4 a §6). Ola O1 abierta; camino crítico: QM-10 y el
  manual de gestión comercial (QD-8) → 142. Cola de migraciones: ~~0057~~ (aplicada el 1-oct) → 092 → 102 → 142. Manual de
  gestión comercial en borrador (desarrollo B, `docs/manual-gestion-comercial.md`): falta que desarrollo lo apruebe.
- **1-oct, documentación reconectada:** `plan.md` §2 re-medido (58 migraciones, 0057 sin aplicar; C3 y comisión %
  verificadas en producción), O-5 cerrada, A12 nueva (TRM del ROAS, antes de E7), `comercial.md` §8 al día, A-01
  marcada obsoleta (134), 092 con el ADR 0068 en la cola, ticket 150 (tests rápidos) creado.

#### Antes del 1-oct (historia)

- 🎯 **30-sep, PRIORIDAD: el norte comercial de Gerencia** (`docs/comercial.md`, tracker arriba de todo). Pasos 1 y
  2 hechos (1-oct). Sigue el **lote 1** (sin gerencia) en paralelo al mensaje a gerencia; el **lote 2** (etapas de 30X)
  espera el manual. El `--aplicar` del 078 espera al lote 2.
- **30-sep:** E6 abierta. Carril de desarrollo: 089 (acotado) → 118 (espera el 117); 083, 101, 085, 087 y 121 done, 084
  reemplazado. Carril de desarrollo B: cerrar 072 (recorrido) y 078 (resolver sus tres hallazgos y `--aplicar`), después 092,
  117, 119/120 y 102; 127, 116, 080 y 099 done. El orden completo, en el prompt de arriba y en `plan-reparto.md` §4.
- **Dapta Forms (1-oct):** 131 y 130 done; ComunicArte recibe por Dapta en producción. Antes de repartir el link:
  la pantalla final (respuesta de Dapta al `id` del outcome). Memorable espera su Calendly. Ver `docs/dapta/README.md`.
- Vigilar que los leads reales sigan entrando por webhook: `/ajustes/salud` (110). Los pares sin canal:
  `/ajustes/canales` (101).

- **2026-10-30 — Links de pago por abono:** el registro y la corrección de abonos eligen
  un link vigente del mismo programa, guardan `enlace_pago_id` y derivan la plataforma.
  Programa administra nombre, monto, moneda y URL; Recursos los muestra en solo lectura.
  Se preservaron sin tocar el esquema y la migración 0112 que ya estaban en el árbol.
  Verificación de cierre: typecheck, lint, 181 tests del cambio y `npm run build` limpios; migración 0112 aplicada a producción (30-oct). Falta la prueba visual con `dev:local` (Docker apagado).
  Ajuste posterior: selector plataforma → link, monto bloqueado y validado contra el link,
  creación inline con el permiso por membresía y asociación posterior para abonos sin link.
