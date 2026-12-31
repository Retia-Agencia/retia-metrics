# Auditoría 9-dic-2026 · Frente 2: alcance, redundancia, acoplamiento y código muerto

Repo en `main` a5a8e5ea (después del ticket 535, que ya hizo un barrido de código muerto hoy). Solo lectura: nada
de este informe cambió código. Comandos de medición al final de cada tabla; los artefactos crudos de knip quedaron
fuera del repo (scratchpad de la sesión).

Herramientas usadas: `npx knip@latest --reporter json` (modo normal: tests y scripts de `package.json` cuentan como
entradas) y `npx knip@latest --production` (solo la app), un script con la API de TypeScript para contar parámetros
y props, y `grep`. `npx tsc --noEmit` corrió una vez (42 s): sus únicos errores son del entorno local, no del código
(`node_modules/@tanstack/react-virtual` no está instalado y `.next/types/validator.ts`). ESLint no se corrió: el hook
de admisión bloqueó comandos pesados por memoria crítica de la máquina.

## Resumen ejecutivo

- **Código muerto seguro: ~1.350 líneas** en `lib/` y `components/` (58 exportaciones sin ningún lector, ~490 líneas;
  ~480 líneas de funciones y un componente que solo usan los tests; 4 archivos de `lib/` que solo importan los tests,
  ~250 líneas; 2 archivos de test que nunca corren, 122 líneas). Arrastran **~1.100 líneas de tests** que los cuidan.
- **Código dormido que pide decisión de desarrollo: ~8.800 líneas** (migración de gestión y traslado desde Sheets que no se
  ejecutará para los programas actuales, cockpit en pausa, backfills de una vez ya corridos, venta de la pasarela sin
  llamador) más **~3.300 líneas de tests** sobre ese código.
- **Redundancias: 14 preguntas de negocio con 2 a 10 implementaciones** (la peor: "qué día y hora de Bogotá es este
  instante", con 9 formateadores locales fuera de los dos módulos centrales que exige `restricciones.md#fechas-de-bogota`).
- **36 archivos de más de 500 líneas** (lib, app, components, scripts), 25 módulos con más de 20 exportaciones,
  46 funciones con más de 5 parámetros (6 en `lib/queries/kanban.ts`), 17 componentes con más de 10 props.
- Tres reglas escritas están incumplidas o desactualizadas (S-14, S-15, S-16). No hay barrels que re-exporten todo.

## Inventario de código muerto

Leyenda de acción: **borrar** (sin decisión), **mover** (a tests/helpers o a historia), **confirmar** (desarrollo decide).

| Archivo / símbolo | Tipo | Evidencia | Acción | Riesgo |
|---|---|---|---|---|
| `tests/142-nuevas-deal-etapas.ts` (57 l), `tests/142-nuevas-deal-requisitos.ts` (65 l) | test que nunca corre | `vitest.config.mts:37` incluye solo `tests/**/*.test.ts`; knip `--production` y `imp.py` sin importadores; además viola `tests.md:55` (nombre por ticket) | borrar | nulo: no corren hoy |
| `components/dashboard/proyeccion.tsx` `Proyeccion` (l. 68, ~111 l del componente) | componente sin pantalla, solo tests | `grep -rlw Proyeccion app components lib` solo da el propio archivo y comentarios; `tests/proyeccion.test.ts:4` lo importa (302 l de test). `rangoLegible` del mismo archivo sí lo usa `components/dashboard/objetivos.tsx:4` | borrar el componente y su test; mover `rangoLegible` a `lib/format.ts` (ver R-05) | bajo |
| `lib/sheets/dedup.ts` (149 l: `deduplicarPorCorreo`, `filasDesdeMatriz`) | archivo solo tests | importado solo por `tests/dedup.test.ts` y `tests/zona-por-fuente.test.ts`; ni el traslado lo usa (`grep dedup lib/sheets/traslado.ts` solo da comentarios). El dedup real es el índice `leads_programa_email_idx` (`restricciones.md:11`) | borrar con `tests/dedup.test.ts` (329 l) y el bloque de dedup de `zona-por-fuente.test.ts:60` | bajo: regla 3 de "Cuándo un test sale" (`tests.md`) |
| `lib/series-alineadas.ts` (64 l) | archivo solo tests | importador único `tests/series-alineadas.test.ts` | borrar con su test | nulo |
| `lib/queries/calor-escalera.ts` (17 l) | archivo solo tests | importador único `tests/calor-escalera.test.ts` (100 l) | borrar con su test, o conectarlo a `components/dashboard/escalera.tsx` si el calor sigue pedido (confirmar) | bajo |
| `lib/contexto-de-cifra.ts` (19 l) | archivo solo tests | importador único `tests/cifra-de-metrica.test.ts` (4 usos) | borrar y quitar esos casos | nulo |
| `lib/archivos/memoria.ts` (29 l), `lib/archivos/espejo-memoria.ts` (72 l) | dobles de prueba viviendo en `lib/` | importados solo por `tests/archivos.test.ts`, `tests/comprobante-archivo.test.ts`, `tests/respaldo-comprobantes.test.ts` | mover a `tests/helpers/` | nulo |
| `lib/reporte-whatsapp/conceptos.ts` (19 l) | entrada de guardián | solo `tests/reporte-whatsapp-registro.test.ts`; su propio comentario (l. 5-9) dice que es para el guardián | se deja (decisión 535: entradas de guardianes) | n/a |
| 5 × `contarGrupos` en `lib/queries/hechos/{agenda:213,venta:108,cita:116,gasto:64,abono:129}.ts` | export sin uso | knip; el nombre aparece una sola vez en cada archivo. Tres usan `unaVezPorSolicitud` y dos no | borrar | nulo |
| `components/hub/info-de-pagina.tsx` `InfoDePagina` (60 l), `components/dashboard/dinero-de-ventas.tsx` `TarjetaVendido` (56 l), `components/graficas/barras.tsx` `BarrasHorizontales` (42 l), `components/pauta-roas.tsx` `PautaRoas` (36 l), `components/metas/vamos-a-llegar.tsx` `VamosALlegarVista` (34 l), `components/deals/inbox-sin-dueno.tsx` `InboxSinDueno` (25 l), `components/dashboard/piezas.tsx` `Tarjeta` (23 l), `components/dashboard/escalera.tsx` `DetalleDeEscalera` (18 l) | componentes exportados sin uso | knip + `grep -rlw <Símbolo> app components lib tests` da solo el propio archivo | borrar (si el archivo queda vacío, el archivo) | bajo |
| `lib/catalogo/enlaces-pago.ts:179` `editarEnlacePago`, `lib/catalogo/recursos.ts:179` `editarRecurso`, `lib/queries/dinero-de-ventas.ts:141` `sumarDineroDeVentas`, `lib/atribucion/canal.ts:102` `nombreDeCanal`, `lib/pauta/sincronizar.ts:337` `ultimaSincronizacionPauta`, `lib/auth/guards.ts:204` `requirePautaGlobal`, `lib/auth/index.ts:20` `signOut` | funciones sin uso | knip modo normal; nombre aparece una vez en su archivo | borrar | bajo |
| `lib/deals/etapas.ts:57-58` `COLUMNAS_EN_ORDEN`, `NOMBRE_DE_COLUMNA`; `lib/atribucion/canal.ts:14` `ETIQUETA_DE_AREA`; `lib/oauth/origen.ts:14` `issuer` | alias duplicado | knip `duplicates`; `COLUMNAS_EN_ORDEN` solo vive en su archivo | borrar el alias y usar el nombre original | bajo |
| `lib/queries/escalera.ts:18-21` re-exporta `ESCALONES`, `NOMBRE_DE_GRUPO_DE_CIERRE` de `lib/escalones.ts` | re-export sin uso | knip: `NOMBRE_DE_GRUPO_DE_CIERRE` sin lector por esa vía | quitar el re-export | nulo |
| Resto: 58 exportaciones sin ningún lector (~488 l) y 364 que solo se usan en su propio archivo | export sin uso | knip modo normal: 273 valores + 149 tipos; clasificación con la API de TS (nombre con 1 aparición en su archivo = sin uso) | borrar las 58; quitar `export` a las 364 | nulo |
| Funciones solo usadas por tests, que su archivo no usa: `lib/deals/lineas.ts:207` `crearLineaSinClasificar`, `lib/catalogo/usuarios.ts:797` `editarCloserIdPropio` (ya señalado en 535), `lib/ingesta/envio-de-origen.ts:45` `enviosDeOrigenPorLead`, `lib/pauta/dia-en-curso.ts:190` `gastoAEstaHora`, `lib/db/medidor.ts:282` `medir`, `lib/notificaciones-calendly/notificaciones.ts:160` `abrirNovedadCalendly`, `lib/catalogo/recursos.ts:249` `reactivarRecurso`, `lib/catalogo/enlaces-pago.ts:277` `reactivarEnlacePago`, `lib/series-pasos.ts:211,223`, `lib/variacion.ts:57,79,90`, `lib/queries/metas.ts:144` `moverMes`, `lib/deals/resultados-de-llamada.ts:56` `esShow`, `components/deals/pregunta-de-etapa.ts:216,334` `queHace`, `cambiaLaEtapa`, y otras (51 en total, ~578 l, de las cuales ~95 l son entradas de guardianes legítimas: `lib/mcp/cobertura.ts:198,316,374`, `lib/mcp/vocabulario.ts:3`, `lib/vocabulario-metricas.ts:225`, `lib/metricas/pendientes.ts:46`) | solo tests | knip `--production` menos knip normal (312), menos lo que usan scripts (288), filtrado a nombres con 1 aparición en su archivo (51) | borrar con sus casos de test, salvo entradas de guardián | bajo; revisar que la restricción conserve su test dueño |
| `lib/rangos.ts:76` `resolverRango`, ramas `cohorte` y `custom` (l. 94-108) y tipo `PresetDeRango` | rama muerta | únicos llamadores de producción `lib/periodo.ts:448,452,475` pasan `mes`, `semana`, `hoy`; las ramas solo las ejercita `tests/rangos.test.ts:55-91` | reducir a las tres ramas vivas o absorber en `lib/periodo.ts` | bajo |
| `app/api/me/route.ts` | ruta sin llamador | `grep -rn "/api/me" lib components app proxy.ts e2e scripts` sin resultados fuera del handler; detrás de sesión (no es pública: `proxy.ts:25-57` no la lista) | borrar (confirmar que ningún cliente externo la usa) | bajo |
| `app/api/admin/ping/route.ts` | ruta de referencia solo para tests | su comentario (l. 5-9) y `tests/guards.test.ts:47-80`; ninguna pantalla la llama | confirmar: el patrón ya lo cumplen 40 handlers reales; la matriz de `tests/guards.test.ts` podría usar uno real | bajo |
| `app/(app)/dashboard/page.tsx`, `app/(app)/dashboard/lista/page.tsx`, `app/(app)/p/[programa]/dashboard/page.tsx`, `.../dashboard/lista/page.tsx` | rutas de redirección (ticket 250) | cada una solo hace `redirect` al Hub (p. ej. `app/(app)/p/[programa]/dashboard/page.tsx:18-21`) | confirmar: sirven a enlaces viejos guardados; fijar fecha de retiro | bajo |
| `app/api/cron/meta-capi/route.ts` | cron sin agenda en el repo | no está en `vercel.json` ni en `docs/operations.md`; es `POST` (los crons de Vercel envían `GET`); lo llama `pg_cron` según `docs/agents/handoff.md:1310` | no borrar; documentarlo en `operations.md` | medio si alguien lo "limpia" |
| 15 archivos de `scripts/` sin entrada en `package.json`: `376-adicionales.ts`, `376-cohortes-activas.ts`, `376-recalcular-etapas.ts`, `cargar-enlaces-pago.ts`, `contar-bitacora-sql.ts`, `cuadre-del-hub.ts`, `explain-hechos.ts`, `partir-reagendas-historicas.ts`, `recolgar-abonos.ts`, `rellenar-contactos-de-altas-389.ts`, `rellenar-gasto-de-pauta.ts`, `rellenar-origen-de-deals.ts`, `respaldo-463.ts` (y `lib/db/cliente-de-script.ts`, que solo usa `explain-hechos.ts`) | script de una vez | knip `files`; 1.024 l de scripts | confirmar: 535 los dejó como "evidencia de lo que se corrió"; propuesta: registrar en `operations.md` y borrar (git guarda la evidencia) | bajo |
| `lib/calendly/partir-reagendas-historicas.ts` (310 l), `lib/deals/recolgar-abonos.ts` (93 l), `lib/deals/rellenar-origen.ts` (96 l) | lógica de backfill en `lib/` | importadores: su script y su test (`imp.py`) | confirmar con los scripts; con ellos salen `tests/partir-reagendas-historicas.test.ts` (158 l), `tests/recolgar-abonos.test.ts` (35 l) y la parte de backfill de `tests/origen-del-envio.test.ts` | bajo, regla 2 de salida de `tests.md` |
| `lib/deals/venta-de-la-pasarela.ts` (227 l) y `lib/cohortes/vendiendo.ts` (18 l) | archivo solo tests | importadores: `tests/venta-directa.test.ts`, `tests/venta-directa-sin-sku.test.ts`, `tests/cohortes-vendiendo.test.ts` (422 l de test); el webhook `app/api/webhooks/pagos/[fuente]/route.ts:7` usa `procesarCompra`, no esta puerta | confirmar (535 la dejó: "retirarla es decisión de desarrollo") | medio: es el plan para Hotmart sin SKU |
| `lib/migracion/` (2.185 l, incluido `cockpit/` 685 l), `scripts/migrar-gestion.ts` (268 l), `scripts/trasladar-cockpit.ts` (136 l), `app/(app)/ajustes/migracion/page.tsx`, scripts `migracion:*` y `cockpit:*` | código dormido | `docs/operations.md:427-432`: ComunicArte y Tactical "no migran" (decisión del 7-oct, ticket 203), el procedimiento "se conserva para otro programa"; `docs/agents/handoff.md:136`: "no se corre `cockpit:importar --aplicar`" | confirmar: si no hay programa que vaya a migrar, mover a una rama o tag `historia/migracion-gestion` y borrar con sus ~2.600 l de tests (`migracion-*.test.ts`, `traslado-cockpit.test.ts`, `costura-e*.test.ts`) | medio: es reversible desde git |
| `lib/sheets/traslado.ts` (231 l), `scripts/trasladar-desde-sheets.ts` (304 l), scripts `descubrir`, `inspeccionar`, `comparar`, `trasladar` (205 l) | código de un solo uso | `restricciones.md:325-330`: lib/sheets "sirve para leer una hoja UNA vez: el traslado y la migración"; `operations.md:243` los documenta | confirmar junto con el anterior | bajo |
| 7 tablas del cockpit: `tematicas`, `referentes_tematicas`, `referentes_sugeridos`, `referentes_sugeridos_tematicas`, `calificaciones`, `guiones_limpios`, `colecciones_videos`, `videos_referentes`, `videos_grabados`, `traslado_cockpit` | tabla sin lectura en la app | `grep -rlw <tabla> lib app components` solo da `lib/migracion/cockpit/importar.ts` y `deshacer.ts`; `lib/media/*` lee `creadores`, `piezas`, `tiposPieza` | confirmar (traslado en pausa, `handoff.md:136`) | medio |
| `cuotas_pactadas` | tabla sin escritura ni lectura de negocio | único uso: un `select` de borrado en `lib/migracion/deshacer.ts:233`; `docs/tasks/061-*.md:76` la dejó fuera | confirmar y retirar en dos tiempos (memoria "borrar columna en dos tiempos") | bajo |
| `.env.example`: `TYPEFORM_TOKEN`, `CALENDLY_ACCESS_TOKEN_COMUNICARTE`, `CALENDLY_ACCESS_TOKEN_TACTICAL`, `DB_PROD`, `SUPABASE_DB_PASSWORD` | env definida y nunca leída | `grep -rn <VAR> lib app proxy.ts scripts *.config.ts` sin resultados; los tokens viven en la base (`restricciones.md#secretos`) | borrar de `.env.example` | nulo |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `DRIVE_COMPROBANTES_ID`, `AUTH_LOGIN_LOCAL`, `DATABASE_URL_MCP_LECTURA` (doc parcial), `SEMAFORO_SECRETO` | env leída y no declarada en `.env.example` | leídas en código (`grep -rhoE "process\.env\.[A-Z_]+"`, `lib/semaforo/secreto.ts:8`); `.env.example` no las tiene (las 4 primeras y `SEMAFORO_SECRETO` sí están en `operations.md`) | agregarlas a `.env.example` con comentario | bajo |
| `@auth/core` | dependencia no declarada | knip `unlisted`: `lib/auth/revalidacion.ts`, `tests/campos-de-sesion.test.ts`, `tests/revalidacion-sesion.test.ts` | importar tipos desde `next-auth` o declararla | bajo |
| `docs/dapta/generar-base.mjs`, `lo-que-toca-hacer.md` (raíz, plan del weekly del 4-nov) | archivo suelto | knip `files`; `git ls-files` | mover a `docs/` histórico o borrar (frente 4) | nulo |

Dependencias de `package.json`: ninguna sin uso (knip no reportó `dependencies` ni `devDependencies`; conteo de
importadores con `grep`). Uso concentrado pero justificado: `echarts` (1 importador, por contrato ADR 0091),
`@tanstack/react-virtual` y `mcp-handler` (1 cada una), `clsx`/`tailwind-merge` (1, en `lib/utils.ts`). `googleapis`
(3 importadores de app: `lib/sheets/leer.ts`, `lib/sheets/auth.ts`, `lib/archivos/espejo-drive.ts`) queda viva por el
respaldo en Drive aunque se retire el traslado.

## Inventario de redundancias

| Pregunta de negocio | Implementaciones (file:line) | Diferencias | La única debería ser | Esfuerzo |
|---|---|---|---|---|
| R-01 ¿Qué día de Bogotá es este instante? | `lib/format.ts:245` `fechaDeInstanteEnBogota`; `lib/dias-habiles.ts:33` `diaDeCalendario` (su comentario l. 29 dice "única definición"); `lib/queries/kanban.ts:347` y `:792` (crean un `Intl.DateTimeFormat` por llamada); `lib/queries/ultima-actividad.ts:86` | `diaDeCalendario` acepta string y lo recorta; las de kanban recrean el formateador por llamada, lo que `lib/format.ts:166-169` midió como 43 % de CPU en otro render (ticket 524) | `diaDeCalendario` (o `fechaDeInstanteEnBogota` llamándola) | S |
| R-02 ¿Qué hora de Bogotá es? | `lib/format.ts:274` `horaEnBogota`, `:286` `horaDelDiaEnBogota`; `lib/reporte-whatsapp/que-toca.ts:19`; `lib/semaforo/semaforo.ts:83` `partesDeHoraEnBogota`; `lib/pendientes-de-closer/texto.ts:33` | iguales en salida "HH:MM"; semaforo recrea el formateador por llamada | `lib/format.ts` | S |
| R-03 Fecha legible "lunes 5 ene" | `lib/format.ts:291` `diaLegibleEnBogota`; `lib/salud/cierre.ts:11` `fechaDelCierre`; `lib/reporte-whatsapp/mensaje.ts:206` `fechaDeCierre`; `lib/pendientes-de-closer/texto.ts:32` | salud y reporte son casi idénticas entre sí (formatToParts con `weekday long, day numeric, month short`) y distintas de `format.ts` (que fija los meses porque el "de" cambia con la versión de ICU, `format.ts:294`) | `lib/format.ts`, con una variante si el texto de WhatsApp lo pide | S |
| R-04 Días de calendario entre dos fechas AAAA-MM-DD | `lib/queries/cartera.ts:57` `diasEntre`; `lib/queries/roas-de-pauta.ts:118` `diasEntre`; `lib/queries/tasas-del-grupo.ts:152` `numeroDeDia`; `lib/queries/metas.ts:94` `numeroDeFecha`; `lib/queries/metricas-con-filas.ts:793` y `:1168`; `lib/mcp/herramientas/metricas.ts:74`; `lib/migracion/celdas.ts:90`; `lib/queries/kanban.ts:346`; `lib/mi-espacio/pendientes.ts:99`; `lib/dias-habiles.ts:70` (privada) | `roas-de-pauta` recorta a 0, `cartera` no; `metricas-con-filas:1168` ancla a mediodía `-05:00` | exportar `diasEntre` desde `lib/dias-habiles.ts` y extender la regla ESLint de `eslint.config.mjs:44` a ese nombre | S |
| R-05 Lista de días de un rango | `lib/queries/hechos/pauta-semanal.ts:479` y `lib/pauta/cuadre.ts:36`, ambas `diasEntre(desde, hasta): string[]` | idénticas byte a byte salvo el nombre de la variable | `lib/dias-habiles.ts` (`diasDelRango`) | S |
| R-06 Último día de un mes / rango del mes | `lib/periodo.ts:88` `rangoDeMes`; `lib/series-pasos.ts:91` `finDeMes`; `lib/queries/vamos-a-llegar.ts:99` `ultimoDiaDelMes`; `lib/queries/metas.ts:99` `rangoDelMes`; `lib/rangos.ts:55` `primeroDelMes`; `lib/queries/proyeccion-roas.ts:186` `rangoDelMesHastaHoy` | `rangoDeMes` valida con zod y devuelve `null`; las demás no validan | `lib/dias-habiles.ts` (aritmética) y `rangoDeMes` (URL) | S |
| R-07 Día corto "4 nov" y nombres de mes | `lib/series-pasos.ts:82` `diaCorto` con su copia `MESES_CORTOS` (`:79`) del arreglo `MESES` de `lib/format.ts:164`; `components/dashboard/proyeccion.tsx:21` `dia` (misma salida "27 oct"); `lib/format.ts:307` `fechaCorta` ("3-oct", otro formato) | dos formatos cortos distintos en pantalla ("4 nov" y "3-oct") | uno en `lib/format.ts`; es lo que pide el guardián `tests/formato-local-guardian.test.ts` (358) | S |
| R-08 Periodo anterior de la misma duración | `lib/mcp/herramientas/metricas.ts:73` `periodoAnteriorDe`; `lib/periodo.ts:383` `mismoPuntoHabil` y la comparación "anterior" de `resolverPeriodo` (`:406`) | el MCP compara días de calendario; la app compara "al mismo hábil" (ADR 0067). Sin fuente verificada de que el MCP lo use para una cifra que también muestra la app | confirmar si la diferencia es pedida; si no, `lib/periodo.ts` | M |
| R-09 Resolver un periodo desde la URL | `lib/periodo.ts:406` `resolverPeriodo` (vivo) y `lib/rangos.ts:76` `resolverRango` (solo 3 ramas vivas, S-07) | dos vocabularios de atajos: `atajosDePeriodo` (`periodo.ts:8`) y `PresetDeRango` (`rangos.ts:18`) | `lib/periodo.ts` | S |
| R-10 ¿Esta llamada es una cita agendada vigente? (en memoria) | `estaAgendada` existe en `lib/deals/resultados-de-llamada.ts:41`, pero hay 14 comparaciones literales `resultado === "agendada"` (`lib/queries/kanban.ts:621,649`, `lib/queries/ficha-deal.ts:786`, `lib/deals/estado-de-llamada.ts:145`, `lib/deals/mover-etapa.ts:901`, `lib/deals/llamadas.ts:713`, `components/deals/ficha/ficha-transicion.tsx:74`, `ficha-llamadas.tsx:81`, `acciones-de-llamada.tsx:109-120`...) y ~15 filtros `anuladoEn == null` en memoria (`lib/students/moneda.ts:41`, `lib/queries/pagos-de-students.ts:187`, `app/(app)/p/[programa]/students/page.tsx:123`, `components/deals/pagos-de-student.tsx:17`...) | iguales hoy; el riesgo es que cambie el valor del resultado o la regla de vigencia y una copia no | `estaAgendada` + un `esVigente(fila)` en `lib/queries/vigente.ts` para memoria | M |
| R-11 Normalizar un correo (la llave del dedup) | una sola función, `normalizarEmail` en `lib/sheets/mapeo.ts:96`, pero la importan 11 módulos vivos (ingesta, Calendly, pagos, inbox, `csv-reclamo`) desde un módulo cuyo propósito es el retirado sync de Sheets | no hay dos versiones; el problema es el lugar (S-05) | moverla a `lib/leads/` o `lib/ingesta/identidad.ts` | S |
| R-12 Quitar tildes | `lib/busqueda-sin-tildes.ts:17` `sinTildes` y `lib/deals/csv-reclamo.ts:56` `sinTildes` | la de csv además hace `trim()` y usa `[̀-ͯ]` en vez de `\p{M}` | la central, con `.trim()` en el llamador | S |
| R-13 Validar el secreto de Juanito | `lib/semaforo/secreto.ts:7` `secretoDeSemaforoValido` existe, pero `app/api/cierre-de-ventas/route.ts:13`, `app/api/pendientes/avisos/route.ts:11` y `.../confirmar/route.ts:11` repiten `secretoDeMaquinaValido(request, { header: "x-semaforo-secreto", variable: "SEMAFORO_SECRETO" })` | iguales | `secretoDeSemaforoValido` | S |
| R-14 Componer el Hub de un programa | `lib/hub-programa/cargar-datos.ts:66` (pantalla) y `lib/mcp/herramientas/metricas.ts:142-200` (`resumen_del_hub`), que repite a mano 9 lecturas en paralelo (pauta semanal, escalera, proyección, cumplimiento, ROAS, show por cita, citas y ventas por tipo, desglose por SKU) | sin corte son las mismas llamadas; con corte la pantalla pasa `corteDeRoas` y `tasasDelPrograma` (`cargar-datos.ts:333-339`) y el MCP no tiene corte. Hoy iguales; cada lectura nueva del Hub hay que agregarla dos veces | que el MCP llame al cargador (o a un núcleo compartido) y proyecte su salida, como pide la memoria "MCP sin hardcode ni duplicación" | M |

Lo que NO es redundancia (revisado): `lib/hub/`, `lib/hub-programa/`, `lib/hub-todos/`, `lib/metricas/` y
`lib/queries/` son capas distintas (constructores de cifras, cargadores de página, registro de métricas y hechos),
no tres formas de calcular lo mismo. La identidad de closer tiene una sola implementación y la vigilan ESLint
(`eslint.config.mjs:172-174`) y `tests/closer-identidad.test.ts`. El formato de dinero y porcentaje está centralizado
en `lib/format.ts` (fuera de él solo hay `toFixed(2)` para serializar montos a la base, ver S-17). Las vistas
`mcp_lectura` tienen prueba de paridad con `lib/queries` (`tests/mcp-definicion-unica.test.ts`,
`tests/mcp-lectura-vistas.test.ts:183`).

## Hallazgos

### S-01 · Nueve formateadores de fecha y hora de Bogotá fuera de los módulos centrales
- **Qué:** `restricciones.md:122-124` dice que dos lugares implementan la fecha de Bogotá "y no debe haber un tercero".
  Hay al menos 11 lugares que construyen `Intl.DateTimeFormat({ timeZone: "America/Bogota" })` (R-01, R-02, R-03).
- **Dónde:** `lib/queries/kanban.ts:347,792`, `lib/queries/ultima-actividad.ts:86`, `lib/salud/cierre.ts:11`,
  `lib/reporte-whatsapp/mensaje.ts:209`, `lib/reporte-whatsapp/que-toca.ts:19`, `lib/semaforo/semaforo.ts:84`,
  `lib/pendientes-de-closer/texto.ts:32-33`, más `lib/dias-habiles.ts:18` y `lib/format.ts:171-194`.
- **Evidencia:** `grep -rn 'timeZone: "America/Bogota"' lib components app | grep -v "lib/format.ts\|lib/dias-habiles.ts"` da 9.
- **Por qué importa:** una regla escrita que el código no cumple deja de proteger; además kanban recrea el formateador
  por fila, el patrón que costó 43 % de CPU en Pauta (`lib/format.ts:166-169`).
- **Severidad:** alta. **Acción:** mover todo a `lib/format.ts`/`lib/dias-habiles.ts` y agregar a `eslint.config.mjs`
  un `no-restricted-syntax` sobre `Property[key.name='timeZone'][value.value='America/Bogota']` fuera de esos dos
  archivos (hoy solo se prohíbe la versión SQL, `eslint.config.mjs:35-36`). Corregir `restricciones.md:122` para
  nombrar los módulos reales (incluye `lib/queries/hechos/fechas.ts` para SQL). **Esfuerzo:** S. **Riesgo:** bajo; los
  textos de WhatsApp tienen contrato (`tests/semaforo-*.test.ts`), correr esos tests.

### S-02 · Diez copias de "días entre dos fechas" y seis de "fin de mes"
- **Qué/Dónde:** R-04, R-05, R-06. **Evidencia:** `grep -rnE "function (diasEntre|numeroDeDia|numeroDeFecha|finDeMes|ultimoDiaDelMes|rangoDelMes)" lib`.
- **Por qué importa:** la regla ESLint de `eslint.config.mjs:44` prohíbe duplicar `sumarDias` y `lunesDe` pero no estas;
  las copias ya difieren (una recorta a cero, otra ancla al mediodía), así que una "antigüedad de N días" puede dar
  distinto en cartera y en ROAS.
- **Severidad:** media. **Acción:** exportar `diasEntre`, `diasDelRango` y `finDeMes` desde `lib/dias-habiles.ts`,
  reemplazar las copias y sumar sus nombres al selector de `eslint.config.mjs:44`. **Esfuerzo:** S. **Riesgo:** bajo.

### S-03 · Un componente de pantalla completo vive solo para su test
- **Qué:** `Proyeccion` (`components/dashboard/proyeccion.tsx:68`) no lo monta ninguna página; lo prueba
  `tests/proyeccion.test.ts` (302 l) con `renderToStaticMarkup`.
- **Evidencia:** `grep -rlw Proyeccion app components lib`. **Por qué importa:** 302 líneas de test protegen una
  pantalla que el usuario no ve (filtro 1 de `tests.md`: no atrapa ningún bug de negocio).
- **Severidad:** media. **Acción:** borrar componente y test; mover `rangoLegible` a `lib/format.ts`. **Esfuerzo:** S.
  **Riesgo:** bajo; si la proyección vuelve a pantalla, git la tiene.

### S-04 · 2 archivos de test con nombre de ticket que nunca se ejecutan
- **Qué/Dónde:** `tests/142-nuevas-deal-etapas.ts`, `tests/142-nuevas-deal-requisitos.ts` (122 l).
- **Evidencia:** `vitest.config.mts:37` (`include: ["tests/**/*.test.ts"]`); viola `tests.md:55`.
- **Por qué importa:** parecen protección y no corren; afirman el nombre "Ganado Pagado Completo" y el orden del Kanban,
  que ya puede haber cambiado sin que nadie lo note. **Severidad:** baja. **Acción:** borrar. **Esfuerzo:** S. **Riesgo:** nulo.

### S-05 · La llave del dedup vive en el módulo del sync retirado
- **Qué:** `normalizarEmail`, `limpiar`, `normalizarTexto`, `parsearFecha` y `MapeoColumnas` están en
  `lib/sheets/mapeo.ts`, y los importan la ingesta del webhook, Calendly, pagos, inbox y catálogo (22 importaciones en
  `lib/` y `app/` fuera de `lib/sheets` y `lib/migracion`).
- **Evidencia:** `grep -rn 'from "@/lib/sheets' lib app components | grep -v "^lib/sheets\|^lib/migracion"`.
- **Por qué importa:** `restricciones.md:325-330` dice que lo que queda de `lib/sheets/` sirve para leer una hoja una
  vez. El nombre engaña: quien retire Sheets rompe el dedup de toda la app. Mezcla dos responsabilidades: identidad del
  lead y lectura de hojas.
- **Severidad:** alta. **Acción:** mover `normalizarEmail`/`limpiar`/`normalizarTexto` a `lib/leads/identidad.ts` (o
  `lib/ingesta/identidad.ts`, que ya existe), `parsearFecha` a `lib/dias-habiles.ts` o `lib/ingesta/`, y `MapeoColumnas`
  a `lib/ingesta/mapeo-webhook.ts`; dejar re-exports durante la migración (`restricciones.md#organizacion-por-dominio`).
  **Esfuerzo:** M. **Riesgo:** medio (toca la ingesta; la cubren `tests/ingesta-*.test.ts` y `tests/webhook-matriz.test.ts`).

### S-06 · El MCP recompone el Hub a mano
- **Qué/Dónde:** R-14. `lib/mcp/herramientas/metricas.ts:142-200` frente a `lib/hub-programa/cargar-datos.ts:66-360`.
- **Por qué importa:** viola la regla de la memoria del repo "una fuente compartida página↔herramienta" y
  `restricciones.md#definicion-unica`. Cada lectura nueva del Hub se olvida en una de las dos puertas.
- **Severidad:** media. **Acción:** extraer de `cargarDatosDelHubDelPrograma` un núcleo `lecturasDelHub(db, entrada)`
  que use también `resumenDelHubMcp`, y un test de paridad por la puerta pública (cifra de la página = cifra del MCP).
  **Esfuerzo:** M. **Riesgo:** medio; tope exacto de consultas en `tests/consultas-por-pagina.test.ts`.

### S-07 · `resolverRango` conserva dos ramas que solo prueban los tests
- **Qué/Dónde:** `lib/rangos.ts:94-108` (`cohorte`, `custom`) y `PresetDeRango` (`:18`). Únicos llamadores:
  `lib/periodo.ts:448,452,475`. **Evidencia:** `grep -rn "resolverRango(" app components lib tests`.
- **Por qué importa:** dos vocabularios de periodo (R-09) confunden a quien agrega un atajo. **Severidad:** baja.
- **Acción:** dejar en `lib/rangos.ts` solo `semanasDelRango`, `rangoUnionPorPrograma`, `esFecha` y mover las tres ramas
  vivas a `lib/periodo.ts`; recortar `tests/rangos.test.ts:55-99`. **Esfuerzo:** S. **Riesgo:** bajo.

### S-08 · `tests/paginas.test.ts` mockea 37 módulos propios
- **Qué/Dónde:** `tests/paginas.test.ts` (2.055 l, 47 `vi.mock`, 89 `it`), con mocks de `@/lib/queries/*`,
  `@/lib/hub-todos/*`, `@/lib/hub-programa/lista/cargar-datos`, etc. Otros 19 archivos mockean módulos internos
  (`@/lib/format` en 4, `@/lib/ingesta/regla-de-deals` en 4, `@/lib/db/por-solicitud` en 3).
- **Evidencia:** `grep -c "vi.mock" tests/paginas.test.ts`; lista completa con
  `grep -lE "vi\.mock\([\"']@/lib/(queries|deals|hub|format|ingesta/regla-de-deals|db/por-solicitud)" tests/*.test.ts`.
- **Por qué importa:** `tests.md:31` prohíbe mockear módulos propios; la memoria del repo lista "mocks de paginas.test"
  entre los guardianes que rompen el CI. Cada cargador nuevo obliga a tocar este archivo, y un mock que devuelve un mock
  no puede fallar por un bug real. Explica también envoltorios vacíos como `lib/hub-programa/lista/cargar-datos.ts`
  (6 l, solo reenvía a `vistaDeLista`).
- **Severidad:** alta (costo de cada cambio). **Acción:** separar lo que el test protege (guarda de rol por página, que es
  contrato) y probarlo forjando sesiones contra PGlite como `tests/roles.test.ts`, sin mockear cargadores. **Esfuerzo:** L.
  **Riesgo:** medio; antes de borrar, confirmar que la matriz rol × página conserva su test dueño.

### S-09 · 26 guardianes reimplementan el recorrido del código
- **Qué:** `tests/helpers/codigo-fuente.ts:6` admite "Los guardianes viejos tienen su copia". 26 de 44 tests guardianes
  traen su propio `readdirSync` (p. ej. `tests/vigencia-centralizada.test.ts`, `tests/mcp-guardian.test.ts:35-42`,
  `tests/loading-guardian.test.ts`, `tests/frontera-cliente-guardian.test.ts`).
- **Evidencia:** conteo `own=`/`imp=` por archivo (tabla de la sección de tests).
- **Por qué importa:** cada copia decide distinto si quita comentarios o qué extensiones lee; un guardián que no quita
  comentarios falla por un comentario (filtro 5 de `tests.md`). **Severidad:** baja. **Acción:** migrar los 26 a
  `codigo-fuente.ts`. **Esfuerzo:** M. **Riesgo:** nulo.

### S-10 · Guardianes por regex que caben en ESLint o en el tipo
- **Qué/Dónde:** `tests/mcp-guardian.test.ts:33-45` (prohibir `next/headers`, `rolDeVista`, `alcanceDeDeals` en
  `lib/mcp/`: es `no-restricted-imports` con `importNames`); `tests/integraciones-guardian.test.ts:29-36` (solo
  `lib/meta-capi` importa `credencialesMetaCapi`: `no-restricted-imports` con override); `:39-47` (nadie nombra
  columnas que ya no existen en el esquema: lo atrapa el typecheck); `tests/mcp-guardian.test.ts:23-30` (afirma texto
  literal de `lib/mcp/servidor.ts`: falla por un refactor sin cambio de comportamiento).
- **Por qué importa:** `tests.md:58` y la regla 4 de salida: "guardián por regex cuya regla ya enforza el lint o el
  tipo" se borra. **Severidad:** baja. **Acción:** pasar a `eslint.config.mjs` los dos primeros, borrar el tercero,
  reescribir el cuarto contra `HERRAMIENTAS` registradas (puerta pública). **Esfuerzo:** S. **Riesgo:** nulo.

### S-11 · Tests y código del traslado y la migración que la decisión del 7-oct dejó sin uso
- **Qué:** ~2.900 l de `lib/` y `scripts/` y ~3.300 l de tests (`migracion-*.test.ts`, `traslado*.test.ts`,
  `costura-e1/e2.test.ts`, `dedup.test.ts`, `zona-por-fuente.test.ts`) protegen un procedimiento que no se ejecutará
  para los programas actuales (`docs/operations.md:427-432`) y un traslado del cockpit en pausa (`handoff.md:136`).
- **Por qué importa:** es ~4 % de la suite (`cat tests/*.test.ts | wc -l` = 83.309) corriendo en cada PR, y parte usa
  PGlite (el 94 % del tiempo, `tests.md:8-10`). **Severidad:** media. **Acción:** decisión de desarrollo: si ningún programa
  migrará desde Sheets en el corto plazo, crear el tag `historia/migracion-gestion`, borrar el código y sus tests, y
  dejar en `operations.md` el puntero al tag. `costura-e1/e2` prueban también la ingesta: revisar qué casos son de la
  ingesta viva antes de borrar. **Esfuerzo:** M. **Riesgo:** medio (reversible desde git).

### S-12 · Backfills de una vez con lógica en `lib/` y tests vivos
- **Qué/Dónde:** 13 scripts sin entrada en `package.json` (knip `files`), y su lógica en `lib/calendly/partir-reagendas-historicas.ts`,
  `lib/deals/recolgar-abonos.ts`, `lib/deals/rellenar-origen.ts` con 3 tests.
- **Por qué importa:** regla 2 de salida de `tests.md` (migración de datos ya aplicada). 535 los dejó como evidencia,
  pero la evidencia ya está en git y en el ticket. **Severidad:** baja. **Acción:** registrar cada uno en
  `operations.md` (fecha, ticket, commit) y borrar script, lógica y test. **Esfuerzo:** S. **Riesgo:** bajo.

### S-13 · Archivos y funciones que solo existen para los tests
- **Qué:** 4 archivos de `lib/` (dedup, series-alineadas, calor-escalera, contexto-de-cifra) y 51 funciones (~480 l sin
  contar entradas de guardianes) que la app no usa. Ver tabla de muertos.
- **Evidencia:** `knip --production` menos `knip` normal. **Por qué importa:** cada uno tiene tests que cuestan suite y
  no protegen comportamiento visible. **Severidad:** media. **Acción:** borrar con sus casos. **Esfuerzo:** S.
  **Riesgo:** bajo.

### S-14 · `restricciones.md` describe una tabla que ya no existe
- **Qué/Dónde:** `docs/agents/restricciones.md:327`: "`sync_runs` queda como historial de solo lectura". La migración
  `drizzle/0139_retiro_de_sync_runs.sql` hizo `DROP TABLE "sync_runs"`.
- **Por qué importa:** un agente lee las restricciones antes de actuar (`AGENTS.md`); una frase falsa lo hace buscar o
  recrear algo retirado. **Severidad:** baja. **Acción:** texto en la sección de propuestas. **Esfuerzo:** S.

### S-15 · El techo de tiempo de la suite tiene dos números
- **Qué/Dónde:** `docs/agents/tests.md:82` dice 2 min por shard (6 shards); `docs/agents/restricciones.md:396` dice
  4 min. **Por qué importa:** el revisor no sabe cuál aplicar. **Severidad:** baja. **Acción:** unificar en el valor
  de `tests.md` (es el más reciente y el que se cita en CI). **Esfuerzo:** S.

### S-16 · `lib/dias-habiles.ts` dice ser la "única definición" del día y no lo es
- **Qué/Dónde:** `lib/dias-habiles.ts:29` frente a `lib/format.ts:245` y las copias de S-01. **Severidad:** baja (parte
  de S-01). **Acción:** al consolidar S-01, dejar una sola y corregir el comentario.

### S-17 · Serializar un monto a la base no tiene función central
- **Qué/Dónde:** `toFixed(2)` para escribir `numeric` en `lib/catalogo/skus.ts:95`, `lib/pauta/sincronizar.ts:31`,
  `lib/migracion/celdas.ts:76`, `lib/catalogo/objetivos.ts:32`, `lib/catalogo/umbrales.ts:38`,
  `lib/catalogo/plan-inversion.ts:38`, `lib/pauta/dia-en-curso.ts:170`, `lib/deals/lineas.ts:129`; existe
  `lib/dinero.ts:2` `redondearUsd` (4 l) y `lib/monedas.ts` (20 l) por separado.
- **Por qué importa:** baja hoy (todas dan lo mismo); la regla "todo dinero derivado tiene UNA definición"
  (`restricciones.md:86`) invita a centralizar. **Severidad:** baja. **Acción:** `montoParaLaBase(n)` en un único
  `lib/dinero.ts` que absorba `monedas.ts`. **Esfuerzo:** S. **Riesgo:** nulo.

### S-18 · Funciones con muchos parámetros posicionales concentradas en el tablero
- **Qué:** 46 funciones con más de 5 parámetros; `lib/queries/kanban.ts` tiene 6 (`:377,480,766,859,878,914,958`),
  la peor `lib/queries/hechos/pauta-semanal.ts:312` `celdasDelRango` con 11 y `lib/semaforo/costo-por-agenda.ts:252`
  `completar` con 10. `lib/queries/roas-de-pauta.ts:199` `cargarRoasDePauta` tiene 7, con dos `null` posicionales en
  sus llamadores (`lib/hub-programa/cargar-datos.ts:333,346`).
- **Evidencia:** script con la API de TypeScript sobre `lib`, `app`, `components`.
- **Por qué importa:** con 7 posicionales, intercambiar `hoy` y `ahora` compila (los dos son string/Date) y da una
  cifra mala sin error. **Severidad:** media. **Acción:** objeto de entrada con nombre en las de `lib/queries/` que
  reciben fechas; el resto se deja. **Esfuerzo:** M. **Riesgo:** bajo.

### S-19 · Módulos que mezclan dos responsabilidades
- **Qué/Dónde:** `lib/catalogo/usuarios.ts` (1.293 l, 34 exportaciones): usuarios, membresías y configuración de
  Calendly por membresía (`gestionarCalendlyExtra`, `asignarCalendlyDeMembresia`, `autoAsignarEventoPersonal`,
  `membresiasConCalendly`); `lib/deals/llamadas.ts` (1.147 l, 45): alta, completar, Grain, confirmación, show,
  reagenda y fallida; `app/(app)/p/[programa]/deals/[id]/acciones.ts` (831 l, 55 acciones de servidor de todo el deal).
- **Por qué importa:** quien toca Calendly abre un archivo de 1.300 líneas de usuarios; el diff de dos tickets sin
  relación choca. **Severidad:** media. **Acción:** ver tabla de los 30 más grandes. **Esfuerzo:** M. **Riesgo:** bajo.

### S-20 · La raíz de `lib/` tiene 25 archivos sueltos, varios de dominio
- **Qué/Dónde:** `lib/cohortes-por-defecto.ts` (6 l, debería estar en `lib/cohortes/`), `lib/criterios-de-closer.ts`
  (7 l, en `lib/metricas/` o `lib/closers/`), `lib/leads-calidad.ts` (10 l, en `lib/leads/`),
  `lib/programa-preferido.ts` y `-servidor.ts` (en `lib/programas/`), `lib/escalones.ts` (en `lib/deals/` junto a la
  escalera), `lib/dinero.ts` (4 l) y `lib/monedas.ts` (20 l) separados, `lib/claves-de-fecha-lista.ts` (11 l, claves de
  URL de periodo: pertenece a `lib/periodo.ts`), `lib/contexto-de-cifra.ts` (muerto). Además hay dos carpetas
  `lib/programa/` (1 archivo) y `lib/programas/` (4), y tres módulos de navegación: `lib/nav.ts` (389 l),
  `lib/navegacion/` y `lib/hub-todos/navegacion.ts`.
- **Respuesta a la pregunta del brief:** `utils.ts` (solo `cn`, propósito claro), `format.ts` (números Y fechas de
  Bogotá: dos responsabilidades), `tiempos.ts` (topes de timeout, no fechas: nombre engañoso), `periodo.ts` (periodo de
  la URL), `rangos.ts` (semanas y unión de rangos más una rama muerta) y `claves-de-fecha-lista.ts` (claves de URL). Son
  cuatro maneras de hablar de fechas (`format`, `dias-habiles`, `periodo`, `rangos`) más una de timeouts mal nombrada.
  Y el tipo `Rango` vive en `lib/queries/dashboard.ts:81`, que 22 archivos importan solo para el tipo.
- **Severidad:** media. **Acción:** `lib/fechas/` con `bogota.ts` (instante a día y hora, hoy), `calendario.ts` (hoy
  `dias-habiles.ts`), `periodo.ts` (URL y comparación, absorbe `rangos.ts` y `claves-de-fecha-lista.ts`) y `rango.ts`
  (el tipo); `lib/format.ts` se queda con números y textos; `tiempos.ts` pasa a `lib/db/topes.ts`. Mover por pasos con
  re-exports (`restricciones.md#crecimiento-medido`). **Esfuerzo:** M. **Riesgo:** bajo si se hace con re-exports.

## Los 30 archivos más grandes

Medido con `find lib components app scripts -name '*.ts' -o -name '*.tsx' | xargs wc -l | sort -rn`; exportaciones con
`grep -cE '^export '`. "Está bien así" solo cuando el tamaño es un registro o catálogo de una sola responsabilidad.

| # | Archivo | Líneas | Exports | Propuesta |
|---|---|---|---|---|
| 1 | `lib/db/schema.ts` | 3.216 | 166 | Está bien así: drizzle-kit lee un esquema; partirlo por dominio (`schema/deals.ts`...) es posible pero cambia `drizzle.config.ts` y no reduce acoplamiento. Retirar las tablas muertas (cockpit, `cuotas_pactadas`) sí lo baja |
| 2 | `lib/metricas/registro.ts` | 1.737 | 22 | Está bien así: es el registro tipado de métricas (ADR 0120), una sola responsabilidad |
| 3 | `lib/queries/metricas-con-filas.ts` | 1.448 | 23 | Separar las proyecciones por rol (`proyectarParaTablero`, `proyectarParaPauta`, `:273,291`) y la clave de caché de la lista; usar `diasEntre` central (`:793,1168`) |
| 4 | `scripts/seed-local.ts` | 1.431 | 1 | Está bien así como semilla; si crece, partir por dominio de datos |
| 5 | `lib/catalogo/usuarios.ts` | 1.293 | 34 | Sacar `lib/catalogo/membresias-calendly.ts` (todo lo de Calendly por membresía) y `membresias.ts`; borrar `editarCloserIdPropio` (S-13) |
| 6 | `lib/queries/kanban.ts` | 1.247 | 33 | Separar filtros/URL del tablero de la consulta; entrada por objeto en las 6 funciones de S-18; usar `diaDeCalendario` (S-01) |
| 7 | `lib/deals/llamadas.ts` | 1.147 | 45 | Partir por verbo: `llamadas/agregar.ts`, `completar.ts`, `reagendar.ts`, `fallida.ts`, `confirmacion.ts`, conservando el índice como re-export temporal |
| 8 | `lib/deals/mover-etapa.ts` | 1.097 | 23 | Está bien así por contrato (`moverEtapa` es la única puerta, `restricciones.md#deal-central`); revisar solo los helpers puros que podrían ir a `etapas.ts` |
| 9 | `lib/queries/dashboard.ts` | 1.086 | 37 | Sacar el tipo `Rango` (S-20) y renombrar el módulo a su concepto (es el Hub, ya no "dashboard") |
| 10 | `lib/queries/hechos/pauta-semanal.ts` | 974 | 14 | Extraer el armado de celdas (`celdasDelRango`, 11 parámetros) a un objeto de contexto; quitar `diasEntre` duplicado (R-05) |
| 11 | `lib/queries/ficha-deal.ts` | 931 | 14 | Está bien así: un cargador de una pantalla; solo cambiar la comparación literal de `:786` por `estaAgendada` |
| 12 | `components/admin/fuentes-admin.tsx` | 912 | 4 | Separar el diálogo de mapeo y el de secreto en componentes propios dentro de `components/admin/fuentes/` |
| 13 | `scripts/seed-recorrido.ts` | 841 | 1 | Está bien así (semilla del recorrido visual) |
| 14 | `app/(app)/p/[programa]/deals/[id]/acciones.ts` | 831 | 55 | Partir por objeto: `acciones-lineas.ts`, `acciones-abonos.ts`, `acciones-llamadas.ts`, `acciones-deal.ts` |
| 15 | `lib/calendly/colgar-llamada.ts` | 813 | 24 | Separar la decisión pura (sin duda / suelta) de la escritura; 3 funciones con 6-7 parámetros (S-18) |
| 16 | `lib/ingesta/ingerir.ts` | 803 | 6 | Está bien así: una transacción con un contrato (`contratos.md`, "Quien escribe un envio") |
| 17 | `components/usuarios-admin.tsx` | 760 | 2 | Sacar `FormularioUsuario` (`:479`, 14 props) a su archivo |
| 18 | `lib/queries/inbox.ts` | 763 | 15 | Medir antes de partir; usar `normalizarEmail` desde su nuevo hogar (S-05) |
| 19 | `lib/queries/roas-de-pauta.ts` | 731 | 17 | Entrada por objeto en `cargarRoasDePauta` (S-18); `diasEntre` central |
| 20 | `lib/queries/metricas-filtros.ts` | 698 | 50 | Muchas exportaciones por diseño (universo de cada métrica, contrato ADR 0067); está bien así |
| 21 | `app/(app)/p/[programa]/programa/plataformas-del-programa.tsx` | 665 | 3 | Separar la lista y el diálogo de alta |
| 22 | `app/(app)/p/[programa]/programa/page.tsx` | 641 | 3 | La lectura debe ir a un cargador en `lib/programa/cargar-datos.ts` (contrato 447, "Dónde vive una consulta") |
| 23 | `lib/deals/abonos.ts` | 628 | 22 | Está bien así (reja del sobrepago y registro de abono juntos por definición única) |
| 24 | `lib/catalogo/fuentes.ts` | 626 | 16 | Está bien así; mover `MapeoColumnas` (S-05) |
| 25 | `components/deals/ficha/ficha-pago.tsx` | 616 | 1 | Separar el formulario de abono del listado |
| 26 | `lib/queries/embudo-etapas.ts` | 610 | 24 | `MS_POR_DIA` local (`:174`) al central; por lo demás bien |
| 27 | `components/deals/dialogo-mover.tsx` | 585 | 4 | `DialogoMover` con 16 props: agrupar en un objeto de deal y otro de permisos |
| 28 | `components/resources/recursos-pantalla.tsx` | 578 | 2 | Separar tabla y diálogo |
| 29 | `lib/queries/escalera.ts` | 567 | 29 | Quitar re-exports de `lib/escalones.ts` (`:18-21`) |
| 30 | `lib/queries/vista-metrica.ts` | 566 | 20 | Está bien así; `sinListas` y `CELDAS_DEL_COMPARATIVO` solo los usan tests (revisar) |

Por encima del umbral también: `lib/queries/proyeccion.ts` 558, `lib/periodo.ts` 548, `lib/semaforo/costo-por-agenda.ts` 537,
`lib/ingesta/regla-de-deals.ts` 535, `components/deals/tablero-kanban.tsx` 522, `lib/pauta/meta-api.ts` 509 (36 en total).

Componentes con más de 10 props (17): `components/dashboard-programa.tsx:26` (20), `components/deals/tablero-kanban.tsx:102`
(17), `components/app-sidebar.tsx:73`, `components/deals/dialogo-mover.tsx:151`, `components/deals/filtro-kanban.tsx:76`,
`components/hub/cuerpo-del-hub.tsx:235` (16 cada uno), y 11 más entre 11 y 15.

## Tests: medición frente al contrato

- Suite: 452 archivos `.test.ts`, 83.309 líneas, ~3.887 `it`/`test` (conteo de `^\s*(it|test)(\.each)?\(`; `it.each`
  multiplica). `tests.md:8` midió 4.975 el 26-nov.
- Guardianes que leen el código fuente: 44 archivos. Regla que fiscaliza cada uno: ver lista abajo. 26 traen su propio
  recorrido (S-09); 4 casos caben en ESLint o en el tipo (S-10).
- Fixtures duplicadas: 13 archivos definen su propio `crearDeal` (7) o `crearPrograma` (5) local aunque existen
  `tests/helpers/programa-de-prueba.ts`, `crear-lead-de-prueba.ts` y `catalogo-de-prueba.ts`
  (`grep -ohE "^(async )?function (crear|sembrar)[A-Za-z]+" tests/*.test.ts | sort | uniq -c`). No hay duplicados en
  `tests/fixtures/` (12 JSON de proveedores distintos).
- `describe` repetidos entre archivos: `registrarActividad` (`tests/actividades-del-deal.test.ts`,
  `tests/ficha-deal-mutaciones.test.ts`), "la entrega de prueba de Typeform" (`tests/adaptador-typeform.test.ts`,
  `tests/webhook-matriz.test.ts`), `buscarLeads` (`tests/leads-tab.test.ts`, `tests/mi-dia.test.ts`): candidatos a
  "un solo test dueño" (filtro 2); sin fuente verificada de que afirmen exactamente lo mismo, revisar caso por caso.
- Mocks de módulos propios: 20 archivos (S-08).
- Tests de código muerto o dormido: ~1.100 l (S-03, S-13) y ~3.300 l (S-11, S-12).

Guardianes por regla (archivo → regla): `vigencia-centralizada` → registros anulados; `rastro-operativo` → toda
escritura deja rastro (ADR 0042); `motor-etapas-guardian` → solo `moverEtapa` escribe la etapa; `n-mas-uno-guardian` →
consultar por conjunto (445); `consultas-por-pagina` → tope exacto de consultas (447); `frontera-cliente-guardian` →
servidor no importa valores de cliente; `loading-guardian` → toda página con `loading.tsx`; `catalogo` → solo
`borrarSiNoSeUso` borra; `contrato-extension` → ningún programa en el código (ADR 0012); `formato-local-guardian` → un
solo formato (358); `rotulos-sinonimos-guardian` → un nombre por concepto (N4); `razon-con-cobertura-guardian` → toda
razón con cobertura (N3); `columnas-sin-lector-guardian` y `diccionario-llamadores-guardian` → N7; `columnas-retiradas-guardian`
→ 463; `lead-y-registro-guardian`, `show-y-sin-resultado-guardian`, `sin-utm-guardian` → N1; `jerga-visible-guardian` y
`hub-vocabulario-guardian` → vocabulario (359, 374); `mcp-cobertura-guardian` y `mcp-guardian` → MCP; `integraciones-guardian`
→ secretos; `calendly-escritura-guardian` → escritores de Calendly (ADR 0049); `matriz-hechos-dimensiones-guardian` →
§7.2; `universo-de-envios-guardian` → 429; `tiempo-maximo-guardian` → topes de `lib/tiempos.ts`; `reja-solo-lectura*` →
suplantación (172); `saldo-centralizado` y `venta-una-definicion` → definición única; `base-por-archivo-guardian`,
`fecha-cruda-guardian`, `lead-de-prueba-guardian` → higiene de la suite; `patron-de-ruta`, `proxy-semaforo` → rutas
públicas; `adr-de-las-filas`, `registro-de-metricas`, `agendas-una-pregunta`, `atribucion-emparejador`,
`llamada-sin-deal-anulado`, `resultados-de-llamada`, `configuracion-hoy-acciones`, `nerd-stats` → mezclan casos de
comportamiento con un caso de fuente.

## Qué está bien y no hay que tocar

- No hay barrels que re-exporten todo: los seis `index.ts` (`lib/auth`, `lib/db`, `lib/integraciones`, `lib/archivos`,
  `lib/mcp/acciones`, `lib/mcp/herramientas`) tienen lógica o registros, y solo `lib/db/index.ts` re-exporta una vez.
- Ninguna dependencia sin uso (knip).
- Ningún componente huérfano en archivo propio después del 535 (knip `files` no da nada en `components/`).
- Identidad de closer, vigencia en SQL (`vigente()`), búsqueda sin tildes en SQL, formato de números y moneda, errores de
  Postgres (`lib/db/errores.ts`) y de zod (`lib/errors-zod.ts`): una implementación cada uno, con guardián o lint. Los
  envoltorios locales `normalizando` de `lib/catalogo/skus.ts:98` y `normalizarEscritura` de `lib/catalogo/objetivos.ts:178`
  delegan en el central y agregan traducciones propias: correcto.
- Las vistas `mcp_lectura` tienen paridad probada con `lib/queries`.
- Las rutas públicas de `proxy.ts:25-57` coinciden con la lista de `restricciones.md#nada-publico`; todas las demás
  rutas de `app/api/` piden sesión o secreto.
- Las capas del Hub (`lib/hub`, `lib/hub-programa`, `lib/hub-todos`, `lib/metricas`, `lib/queries/hechos`) tienen
  responsabilidades distintas.

## Propuestas para AGENTS.md y docs/agents

Reglas actuales incumplidas: `restricciones.md#fechas-de-bogota` (S-01), `#definicion-unica` en R-04 a R-10 y R-14,
`tests.md:31` (mocks propios, S-08), `tests.md:55` (archivos por ticket, S-04), `tests.md:58` (guardianes que caben en
lint, S-10), `restricciones.md#organizacion-por-dominio` (S-05, S-20). Desactualizadas: `restricciones.md:327` (S-14),
`restricciones.md:396` frente a `tests.md:82` (S-15).

**1. AGENTS.md, nueva línea en "Restricciones no-negociables" (después de "La misma pregunta tiene una sola definición"):**

```
- Antes de escribir una función, busca la que ya responde esa pregunta (`rg -n "function <verbo>" lib`) y extiéndela; una segunda copia se borra en el mismo PR. (detalle: docs/agents/restricciones.md#buscar-antes-de-crear)
- Lo que la app no usa se borra en el mismo PR que lo deja sin uso: `npx knip --production` no suma hallazgos nuevos. (detalle: docs/agents/restricciones.md#sin-codigo-muerto)
- Un script de una sola vez se borra después de correrlo en producción y deja su registro en docs/operations.md. (detalle: docs/agents/restricciones.md#scripts-de-una-vez)
```

**2. `docs/agents/restricciones.md`, anclas nuevas:**

```
<a id="buscar-antes-de-crear"></a>
- **Buscar antes de crear (auditoría 9-dic, frente 2).** Antes de escribir una función de fecha, dinero, vigencia,
  normalización o periodo, busca la existente: `rg -n "function (dias|fecha|hora|mes|rango|periodo|normalizar|sinTildes|monto)" lib`.
  Si responde la misma pregunta, se importa; si le falta un caso, se extiende allí. Medido el 9-dic: 10 copias de
  "días entre dos fechas", 6 de "fin de mes", 9 formateadores de Bogotá fuera de lib/format.ts y lib/dias-habiles.ts.
  El helper privado dentro de un archivo también cuenta como copia.
<a id="sin-codigo-muerto"></a>
- **Sin código muerto.** Un export que nadie importa pierde el `export` o se borra; una función que solo usan los tests
  se borra con sus casos, salvo que sea la entrada declarada de un guardián (se dice en su comentario). Se mide con
  `npx knip --production --reporter json` (lo que la app no alcanza) y `npx knip` (lo que nadie alcanza). Un PR no
  suma hallazgos a ninguno de los dos.
<a id="scripts-de-una-vez"></a>
- **Un script de una sola vez vive hasta que corre.** Después de `--aplicar` en producción, el PR que lo cierra borra
  el script, su lógica de `lib/` y su test, y agrega a `docs/operations.md` §Historial una fila: fecha, ticket, commit
  y qué cambió. Git es la evidencia. Solo los scripts de `package.json` son operación viva.
<a id="tamano-de-archivo"></a>
- **Tope de 600 líneas por archivo de `lib/`, `app/` y `components/`.** Pasarlo exige una línea en la cabecera que diga
  por qué es una sola responsabilidad (registro, esquema, puerta única como `moverEtapa`). Excepciones nombradas hoy:
  `lib/db/schema.ts`, `lib/metricas/registro.ts`, `lib/deals/mover-etapa.ts`, `lib/ingesta/ingerir.ts`, semillas de
  `scripts/`. Una función con más de 5 parámetros recibe un objeto con nombre.
```

**3. Reemplazos en `restricciones.md`:**

- Línea 122-124, cambiar "Dos lugares lo implementan y no debe haber un tercero: `parsearFecha` en `lib/sheets/mapeo.ts`
  (lo que entra desde las hojas) y `hoyEnBogota()` en `lib/format.ts` (lo que la app prellena)." por:
  "En memoria, `lib/format.ts` (hoy, instante a hora y texto) y `lib/dias-habiles.ts` (día de calendario y aritmética);
  en SQL, `lib/queries/hechos/fechas.ts`; lo que entra de una hoja, `parsearFecha`. Ningún otro archivo construye un
  `Intl.DateTimeFormat` con `timeZone: "America/Bogota"` (regla de ESLint)."
- Línea 326-328, cambiar "`sync_runs` queda como historial de solo lectura (nadie escribe en ella) y su molde de
  exclusion mutua (el INSERT como candado contra un indice unico parcial) sigue en el ADR 0005." por: "`sync_runs` se
  borró en la migración 0139; su molde de exclusión mutua queda descrito en el ADR 0005."
- Línea 396, cambiar "Ningún shard del CI pasa de 4 min" por "Ningún shard del CI pasa de 2 min (`tests.md`)".

**4. `docs/agents/tests.md`, en "Cuándo NO entra":**

```
- **Un test sobre código que la app no alcanza.** Si `knip --production` marca la función o el archivo, el test sale
  con ella (regla 3 de "Cuándo un test sale"). Un componente se prueba solo si una página lo monta.
- **Un guardián con recorrido propio.** Todo guardián lee el código con `tests/helpers/codigo-fuente.ts`.
```

**5. `eslint.config.mjs`** (propuesta para la sesión que implemente S-01 y S-02): extender el selector de `:44` a
`/^(sumarDias|lunesDe|diasEntre|finDeMes|ultimoDiaDelMes|diasDelRango)$/` y agregar
`Property[key.name='timeZone'][value.value='America/Bogota']` fuera de `lib/format.ts` y `lib/dias-habiles.ts`.

## Backlog para sesiones futuras

1. **Borrar lo muerto sin decisión** (cierra S-03, S-04, S-07, S-13 y la parte segura del inventario).
   Archivos: `tests/142-*.ts`, `components/dashboard/proyeccion.tsx` (componente) y su test, `lib/sheets/dedup.ts`,
   `lib/series-alineadas.ts`, `lib/queries/calor-escalera.ts`, `lib/contexto-de-cifra.ts`, los 5 `contarGrupos`, los 8
   componentes y 7 funciones sin uso, los alias duplicados, y quitar `export` a las 364 exportaciones usadas solo en su
   archivo. Mover `lib/archivos/memoria.ts` y `espejo-memoria.ts` a `tests/helpers/`.
   **Hecho cuando:** `npx knip` (modo normal) devuelve 0 `files` en `lib/`, `components/`, `tests/` y 0 `exports`
   "sin uso" en `lib/` y `components/`; CI verde.
2. **Fechas de Bogotá en un solo lugar** (S-01, S-02, S-16, R-01 a R-07, R-09).
   Archivos: `lib/format.ts`, `lib/dias-habiles.ts`, `lib/rangos.ts`, `lib/periodo.ts`, las 9 copias de S-01 y las 10 de
   S-02, `eslint.config.mjs`. **Hecho cuando:** `grep -rn 'timeZone: "America/Bogota"' lib components app` solo da
   `lib/format.ts` y `lib/dias-habiles.ts`; `grep -rnE "function (diasEntre|finDeMes|ultimoDiaDelMes|rangoDelMes|numeroDeDia|numeroDeFecha)" lib`
   solo da `lib/dias-habiles.ts`; la regla ESLint nueva falla con una copia sintética.
3. **La identidad del lead sale de `lib/sheets`** (S-05, R-11, R-12).
   Archivos: `lib/sheets/mapeo.ts` y sus 22 importadores. **Hecho cuando:** `grep -rn 'from "@/lib/sheets' lib app components | grep -v "^lib/sheets\|^lib/migracion\|lib/archivos/espejo-drive\|lib/catalogo/fuentes\|probar-fuente"` no da nada.
4. **Decisión de desarrollo sobre lo dormido** (S-11, S-12, venta de la pasarela, tablas del cockpit, `cuotas_pactadas`,
   rutas de redirección `/dashboard`, `/api/admin/ping`, `/api/me`). Una lista con sí/no por ítem.
   **Hecho cuando:** cada ítem tiene decisión escrita en su ticket; lo que sale, sale con tag de git y fila en
   `operations.md`; `knip --production` baja en la cifra correspondiente.
5. **El MCP usa el cargador del Hub** (S-06, R-14). Archivos: `lib/mcp/herramientas/metricas.ts`,
   `lib/hub-programa/cargar-datos.ts`. **Hecho cuando:** `resumenDelHubMcp` no llama directo a `cargarPautaSemanal`,
   `vistaDeEscalera`, `leerProyeccion`, `cargarRoasDePauta`, ni `showPorCitaDelRango`; un test de paridad compara una
   cifra de la página y del MCP con los mismos datos.
6. **`paginas.test.ts` sin mocks propios** (S-08). **Hecho cuando:** `grep -c "vi.mock" tests/paginas.test.ts` solo
   cuenta bordes (`@/lib/auth*`, `next/*`); la matriz rol × página sigue con un test dueño.
7. **Guardianes con un solo recorrido y los que caben en lint, al lint** (S-09, S-10).
   **Hecho cuando:** `grep -l readdirSync tests/*guardian*.test.ts tests/vigencia-centralizada.test.ts` vacío;
   las dos reglas nuevas en `eslint.config.mjs` muerden una fuente sintética.
8. **Vigencia y "cita agendada" en memoria con una función** (R-10). **Hecho cuando:**
   `grep -rn 'resultado === "agendada"' lib components app` y `grep -rn "anuladoEn == null\|anuladoEn === null" lib components app`
   solo dan los módulos dueños.
9. **Cortes de archivos grandes por responsabilidad** (S-18, S-19, S-20): `lib/catalogo/usuarios.ts`,
   `lib/deals/llamadas.ts`, `app/(app)/p/[programa]/deals/[id]/acciones.ts`, entrada por objeto en `lib/queries/kanban.ts`
   y `cargarRoasDePauta`, mudanza de archivos sueltos de la raíz de `lib/`. **Hecho cuando:** ningún archivo de `lib/`,
   `app/` o `components/` pasa de 600 líneas sin la línea de excepción de su cabecera; las funciones de S-18 en
   `lib/queries/` reciben un objeto.
10. **Docs al día** (S-14, S-15, propuestas de reglas). Solo docs: directo a `main` (memoria "Docs directo a main").
    **Hecho cuando:** las tres anclas nuevas existen en `restricciones.md`, las tres líneas en `AGENTS.md`, y los
    reemplazos de las líneas 122, 326 y 396 están hechos; `.env.example` lista las 6 variables leídas y no las 5 muertas.

## Para otros frentes

- **Frente 1, arquitectura:** `lib/queries/` tiene 85 archivos agrupados por tipo técnico, no por dominio
  (`restricciones.md:268-276` pide dominio); el tipo `Rango` en `lib/queries/dashboard.ts:81` acopla 22 archivos a un
  módulo de consultas; `lib/programa/` frente a `lib/programas/`; tres módulos de navegación (`lib/nav.ts`,
  `lib/navegacion/`, `lib/hub-todos/navegacion.ts`); el nombre "dashboard" sobrevive en `lib/queries/dashboard.ts`,
  `lib/queries/vista-dashboard.ts` y `components/dashboard-programa.tsx` aunque la pantalla es el Hub; el cron
  `app/api/cron/meta-capi/route.ts` depende de `pg_cron` fuera del repo y no figura en `vercel.json` ni en `operations.md`.
- **Frente 3, sobre-ingeniería frente a un CRM interno:** 44 guardianes de fuente más 502 líneas de `eslint.config.mjs`
  con ~40 selectores; `lib/mcp/` suma 10.090 líneas (más que `app/`, 13.099 con todas las páginas);
  `lib/deshacer/registro.ts:49-144` con seis funciones de 6 parámetros para el registro de deshacer;
  `tests/consultas-por-pagina.test.ts` (586 l) con trinquete exacto por página.
- **Frente 4, docs y comentarios:** `docs/` versiona 112.507 líneas (`git ls-files docs | xargs cat | wc -l`), 507 tickets
  en `docs/tasks/`; `docs/agents/handoff.md` tiene 6.184 líneas; `lo-que-toca-hacer.md` suelto en la raíz;
  comentarios de cabecera largos con historia de tickets en módulos pequeños (p. ej. `lib/reporte-whatsapp/conceptos.ts:4-9`,
  `lib/queries/calor-escalera.ts:4-8`, `lib/sheets/dedup.ts:3-12`).
