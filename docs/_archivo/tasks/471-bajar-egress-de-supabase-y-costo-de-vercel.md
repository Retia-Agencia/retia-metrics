---
status: done  # 9-dic (decisión de Mani): panel de Supabase del 9-dic: 5,59 GB del 1 al 9-dic (~0,66 GB/día); la meta del −60 % no se cumplió, pero con Pro (250 GB por ciclo) basta
---

# 471 — Bajar el egress de Supabase y el costo de Vercel

> **Absorbe del 442** (fusionado el 7-dic): la política de precarga: un solo componente de enlace; filas, tarjetas y filtros sin precarga automática, con precarga al pasar el cursor.

> **Absorbe del 441** (fusionado el 7-dic): la cuenta de conexiones escrita en AGENTS.md y el tamaño del pool del pooler; la región `cle1` ya es su punto 7.

## Objetivo

Que el CRM lea de la base solo lo que cada pantalla y cada proceso necesitan, para que el egress crezca con lo que
se muestra y no con todo lo guardado, y que Vercel deje de pagar por compilaciones y funciones que no sirven.
Meta medible: el egress diario del proyecto `CRM Retia` en un día hábil baja al menos 60 % frente al ritmo del
16 al 30-nov (~0,54 GB por día para toda la organización), y el uso de Vercel queda dentro de los 20 USD que trae Pro.

## Por qué (medido el 29 y 30-nov)

- Panel de uso de Supabase, organización "Agencia - Dani" (plan gratis): **15,68 GB de 5 GB** en el ciclo del
  13-nov al 13-dic. Storage responde 402 desde el 27-nov (comprobantes caídos; ver handoff del 27-nov). El pooler
  todavía responde, pero la restricción puede escalar a pausa o solo lectura.
- Lo que gasta egress hoy, restando la foto de `pg_stat_statements` del 27-nov
  (`~/Desktop/mani/work/retia/diagnosticos/pg_stat_statements-2026-11-27.csv`) contra la del 30-nov, 75 horas:
  - **~60 %: el árbol de campañas de Meta** (`pauta_objetos`). El mayor es `arbolesDePauta` (`lib/pauta/arbol.ts:33`),
    ~300 llamadas al día de ~3.300 filas cada una, desde `saludDeFuentes` (`lib/queries/salud-fuentes.ts:225`), que corre
    en `/api/semaforo/envios` (Juanito), Mi espacio, alertas, Nerd Stats, ficha de programa, cierre de salud y la vista
    previa del reporte de WhatsApp. Le siguen las lecturas por programa de `origen.ts`, `objetos-para-atribucion.ts`,
    `traza-por-anuncio.ts`, `opciones-de-corte.ts`, `costo-por-agenda.ts` y la de `nivel = $1` del cron de Meta CAPI.
  - **~22 %: deals del programa completo** por carga (tablero, bandeja, Hub).
  - Respuestas completas del formulario: `columnasUtmDelEnvio` (`lib/atribucion/utm-del-envio.ts`) trae el JSON entero de
    `respuestas` aunque solo se usen los UTM; la versión liviana `columnasUtmDelEnvioLiviano` ya existe y solo la usa
    salud de fuentes. Pesa poco esta semana, pero crece con cada lead y fue la causa histórica (alarmas de Calendly, ya
    arregladas el 15-nov).
- Vercel, noviembre: 13,36 USD de uso; **Build CPU 9,20 USD**, y 69 de los últimos 100 deploys fueron previews, que no
  tienen `DATABASE_URL`. Memoria de funciones 2,75 USD; el handoff del 27-nov anota `POST /api/mcp` que muere a los 60 s
  cada minuto. Las funciones corren en `iad1` y la base está en `us-east-2`.
- Informe completo: https://claude.ai/artifact/6Xg1hejJWoUjr2RPBry3Te

## Alcance, en orden

1. **Árbol de Meta: una sola lectura compartida y cacheada por programa.** Una función responde "el árbol de Meta del
   programa" y todos los lectores la usan (regla de definición única). El árbol solo cambia cuando escribe la
   sincronización de pauta (`/api/cron/pauta` y la sincronización manual), así que se cachea y esa escritura lo invalida.
   Antes de escribir, leer la guía de caché de esta versión de Next en `node_modules/next/dist/docs/`. `saludDeFuentes`
   pide solo lo que usa (anuncios activos y sus padres), no el árbol entero.
2. **UTM sin el JSON completo.** Donde solo se necesitan UTM, usar la proyección liviana (`columnasUtmDelEnvioLiviano`)
   o volverla la única; `respuestas` completo solo donde se muestra (ficha del lead).
3. **Deals por programa.** Medir qué pantalla trae todos los deals en cada carga y traer solo columnas y filas que
   muestra. Si no hay frontera clara, dejarlo medido y anotado aquí.
4. **Limpieza en la base (con ok de Mani, migración):** quitar el trabajo de pg_cron `form30x`, que llama cada 30 min a
   `/api/cron/form30x` y recibe 404 (lo creó `drizzle/0092_form30x-pg-cron.sql`), y programar la poda de
   `cron.job_run_details` (8 MB y crece cada 5 min).
5. **Vercel: no compilar previews.** Que solo `main` (producción) dispare build; revisar en la documentación vigente de
   Vercel si va por `ignoreCommand` en `vercel.json` o por la configuración de Git del proyecto.
6. **Vercel: `POST /api/mcp` que vive 60 s cada minuto.** Encontrar qué cliente lo abre y por qué no cierra; que la
   respuesta termine o tenga un tope corto.
7. **Región.** Medir el tiempo de Nerd Stats y de una carga del Hub, mover las funciones a `cle1` (Cleveland, junto a la
   base en `us-east-2`) y medir de nuevo. Si no mejora, revertir y anotarlo.

## Fuera de alcance

7-dic: Supabase Pro ya se paga (Mani); no queda decisión pendiente sobre Pro. Quedan fuera de alcance: decidir qué pasa con el proyecto `pipeline-creacion-contenido` (en Pro cuesta ~10 USD más de cómputo
al mes por ser el segundo proyecto de la organización) y el presupuesto de gasto de Vercel: son decisiones de Mani y
Daniel en los paneles.

## Verificación

- Antes de cambiar nada: foto de `pg_stat_statements` (solo lectura, `DATABASE_URL_DIRECTA`). Después del despliegue,
  otra foto a las 24 h y restar por `queryid`; anotar aquí las filas y GB por consulta antes y después.
- Panel de uso de Supabase, egress por día, filtrado al proyecto `CRM Retia`, un día hábil antes y uno después.
- `vercel usage --scope agencia-dani --breakdown weekly`: Build CPU y memoria de funciones de la semana siguiente.
- Las cifras del Hub y de salud de fuentes no cambian: mismo resultado antes y después en una fecha fija.
- `npx tsc --noEmit` y ESLint sobre los archivos tocados; las pruebas corren en CI (regla del repositorio).

## Resultados

### 5. Previews (30-nov)

- **Decisión: `git.deploymentEnabled` en `vercel.json`, no `ignoreCommand`.** Documentación vigente
  (https://vercel.com/docs/project-configuration/git-configuration, consultada el 30-nov): acepta globs minimatch por
  rama y, si una rama cumple varias reglas, despliega cuando al menos una es `true`. Con `{"**": false, "main": true}`
  solo `main` despliega; `**` cubre también ramas con `/` (`claude/...`). `ignoreCommand` igual crea el despliegue y
  arranca la máquina de build para correr el comando; `deploymentEnabled` ni lo crea.
- Las previews no sirven hoy: no tienen `DATABASE_URL` y el CI (`.github/workflows/ci.yml`) no depende de Vercel.
- Efecto esperado: Build CPU de noviembre 9,20 USD, 69 de 100 deploys eran previews → ~6 USD menos al mes. Se
  verifica con `vercel usage --scope agencia-dani --breakdown weekly` la semana siguiente.
- Vercel lee el `vercel.json` de la rama empujada: una rama vieja, cortada antes de este cambio, todavía hace preview
  hasta que se rebase sobre `main`.

### 6. `POST /api/mcp` de 60 s (30-nov)

- **Medido:** `vercel logs` de producción, 30-nov 11:35 a 12:28 (hora Bogotá): un `POST /api/mcp` termina en
  `Vercel Runtime Timeout Error: Task timed out after 60 seconds` y el cliente abre otro al instante, cada minuto, mientras
  haya un cliente MCP conectado.
- **Causa:** `mcp-handler` 2.4 sirve la especificación MCP 2026-07-28. En ella el cliente abre `subscriptions/listen`
  (un POST que responde con SSE) para enterarse de `tools/list_changed` y `prompts/list_changed`. El SDK registra
  herramientas y prompts con `listChanged: true` por defecto, así que acepta la suscripción y deja el stream abierto con
  un keep-alive cada 15 s. Nadie puede notificar nada: el servidor se arma por petición (`app/api/mcp/route.ts`), y su
  bus de eventos muere con ella. Vercel lo corta a los 60 s (`maxDuration`) y el cliente reconecta.
- **Reproducido localmente** con el registro real de `registrarHerramientas` (sin base): antes, abierto a los 17 s con
  `: keepalive`; después, `notifications/subscriptions/acknowledged` vacío y `resultType: complete` en 7 ms.
- **Arreglo:** el servidor declara `capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } }`. Es
  verdad (la lista se fija por rol al armar el servidor) y es la respuesta del spec: la suscripción se reconoce vacía y
  termina. Se descartó `maxSubscriptions: 0`: el cliente recibe un error `-32603` en vez de un cierre limpio.
- **Desplegado (PR #106, 30-nov 12:41 Bogotá) y verificado:** `/api/mcp` tuvo 26 `Task timed out after 60 seconds`
  entre las 11:30 y las 12:30; desde el despliegue, 0 timeouts en 12 peticiones (con un cliente MCP conectado y
  llamando herramientas). El PR #106 tampoco generó preview de Vercel, ni el #108 después de rebasarse: el punto 5
  funciona.

## Medición

Método: resta por `queryid` de dos fotos de `pg_stat_statements` (solo lectura, `DATABASE_URL_DIRECTA`) en
`~/Desktop/mani/work/retia/diagnosticos/`. MB = filas × ancho medio medido con `pg_column_size` sobre la misma
proyección (30-nov). Sirve para ranquear: frente al panel de Supabase se queda corto ~2x.

### Antes (27-nov 13:48 UTC → 30-nov 17:28 UTC, 75,7 h; foto `pg_stat_statements-2026-11-30-1728.csv`)

| Consulta (origen) | Llamadas/día | Filas/día | B/fila | MB/día |
|---|---:|---:|---:|---:|
| Árbol de Meta, 5 columnas, todos los programas (`arbolesDePauta`, salud de fuentes) | 306 | 1.048.800 | 104 | 109 |
| Objetos de pauta, 8 columnas por programa (`objetosParaAtribucion`, costo, origen) | 172 | 262.300 | 133 | 35 |
| Tablero del closer, 23 columnas (contador "sin ver" de Mi espacio) | 187 | 78.300 | 208 | 16 |
| Ids de campañas, todas (`idsDeCampanas`) | 536 | 239.700 | 41 | 10 |
| Tablero del programa, 23 columnas (gerencia) | 22 | 43.200 | 208 | 9 |

Punto 3 (deals): la lectura de deals con frontera clara es el contador "sin ver" del menú
(`/api/mi-espacio/sin-ver` → `conteoSinVer`), que arma el tablero completo del closer para contar tres condiciones.
El resto (tablero y Hub de gerencia, historial de etapas y líneas por lista de deals) sí muestra lo que lee: queda medido
aquí y sin cambio en este ticket.

pg_cron (30-nov): `leer-form30x` cada 30 min contra una ruta que ya no existe; `cron.job_run_details` 8,4 MB y 14.004
filas desde el 16-oct.

### Lo que entró (30-nov)

| Punto | PR | Qué cambia |
|---|---|---|
| 1 | #107 (03187d01) | `objetosDePautaDelPrograma`: una lectura de `pauta_objetos` por programa en `unstable_cache` (etiqueta `pauta-objetos`, techo 20 min) para todos los lectores; sincronización de pauta y propósitos por WhatsApp invalidan. Solo cachea dentro de Next (`NEXT_RUNTIME`); sin caché, varios programas en una consulta. Salud de fuentes lee una vez para árboles y anuncios activos. |
| 2 | #109 (40c2c8d1) | `columnasUtmDelEnvio` es la proyección liviana; el JSON completo de `respuestas` solo en fichas de lead y deal. |
| 3 | #110 (e1defcb4) | El contador "sin ver" lee 5 columnas de `deals` sin joins (misma frontera del tablero) en vez del tablero completo. |
| 4 | #105 (42145eab) | Migración 0163 aplicada en producción el 30-nov con el ok de Mani: sin `leer-form30x`; `podar-historial-de-cron` (04:17 UTC, 7 días). |

- Techo de 20 min, no 1 h: el Hub refresca el árbol durante el render y Next no deja invalidar ahí
  (`createRevalidateDuringRenderError`); con el ritmo de las fotos de pauta nada queda más viejo que antes.
- Los guardianes de consultas bajaron su tope: `/ajustes/salud` 23→22, `/nerd-stats` 17→16, ficha del programa 30→29.

### Después (7-dic)

Fotos: `pg_stat_statements-2026-12-01-1712.csv` (24 h después del despliegue; resta por `queryid` contra la del 30-nov 17:28 UTC,
23,7 h) y `pg_stat_statements-2026-12-07-1832.csv`. `pg_stat_statements_info.stats_reset` marca el 1-dic 17:12:49 UTC (reset
del ticket 472), así que la foto del 7-dic ya es la semana (145,3 h) y no se resta. Los #105 a #110 se desplegaron el 30-nov
entre 17:41 y 18:00 UTC (`git log`): la ventana de 24 h los cubre enteros. Todo va por día, con los mismos anchos con
`pg_column_size` sobre la misma proyección (hoy volvieron a dar 104, 133 y 41 B de la tabla Antes).

| Consulta | B/fila | Llamadas/día (antes, 24 h, semana) | Filas/día (antes, 24 h, semana) | MB/día (antes, 24 h, semana) |
|---|---:|---|---|---|
| Árbol de Meta, 5 col, todos los programas | 104 | 306, 21, 0 | 1.048.401, 72.946, 0 | 109,0, 7,6, 0 |
| Objetos de pauta por programa (antes 8 col; ahora 10 col, `objetosDePautaDelPrograma`) | 133 antes, 190 ahora | 172, 285, 436 | 262.240, 282.395, 437.982 | 34,9, 53,7, 83,2 |
| Tablero del closer, 23 col | 208 | 187, 548, 265 | 78.262, 293.746, 108.639 | 16,3, 61,1, 22,6 |
| Ids de campañas, todas | 41 | 536, 282, 457 | 239.570, 126.358, 206.339 | 9,8, 5,2, 8,5 |
| Tablero del programa, 23 col | 208 | 22, 41, 1 | 43.229, 81.210, 2.394 | 9,0, 16,9, 0,5 |
| Contador "sin ver" nuevo (#110), 5 col | 62 | no existía, 691, 190 | 409.298, 65.912 | 25,4, 4,1 |
| **Total del top** | | | | **179,0, 169,8 (−5 %), 118,9 (−34 %)** |
| Solo el bloque de Meta (primeras dos filas) | | | | 143,9, 61,2 (−57 %), 83,2 (−42 %) |

**¿Se cumplió el −60 %? No se puede afirmar, y por este ranking no.** El árbol de Meta, que era el 60 % del egress, bajó
−57 % en las primeras 24 h y −42 % en la semana; el top completo bajó −5 % y −34 %. Es un ranking de cinco consultas, no el
egress real (el real solo está en el panel de Supabase y el ranking se queda corto ~2x).

- **Lo que funcionó:** el árbol de 5 columnas de todos los programas casi desaparece (306 llamadas/día, 21, 0). Las
  lecturas por programa quedan en la lectura cacheada de 20 min (`lib/pauta/objetos-del-programa.ts`). El techo de la
  caché es 72 lecturas por día y programa; con los 4 programas que muestra la consulta vieja (`in ($1..$4)`) son 288, y las
  24 h dan 285 (inferencia, sin fuente verificada). En la semana subió a 436 llamadas/día; no la pude atribuir (el cron de
  pauta corre una vez al día, `vercel.json:18`, y no invalida seguido). Además pesa más cada fila: 190 B contra 133 B por
  las columnas `url_tags` y `evento_optimizacion`.
- **Lo que no baja es el tablero del closer.** Pese al contador "sin ver" liviano (#110), la consulta de 23 columnas sigue
  con 265 llamadas/día en la semana. Por llamada pesa lo mismo: ~87 KB antes, ~111 KB en las 24 h y ~85 KB en la semana. La
  subida de llamadas es tráfico: la ventana Antes fue viernes por la tarde, sábado, domingo y lunes por la mañana, y las
  24 h fueron un día hábil completo. Esa diferencia de tráfico mezcla el efecto con la comparación; la semana (martes a
  lunes) también incluye el fin de semana.
- **Lo que sigue gastando en la semana (siguiente candidato del punto 3, sin frontera clara):** la carga del Hub trae el
  historial de etapas de todo el programa (`deal_etapa_historial` unido a `deals`, 98 llamadas/día de ~2.830 filas, dos
  consultas, ~35 MB/día; las versiones por cohorte, 201 llamadas/día, ~16 MB/día) y los deals del programa con joins
  (98 llamadas/día, 165.281 filas, 135 B, ~22 MB/día): ~74 MB/día que en el Antes eran 18 llamadas/día. Anchos medidos con
  `pg_column_size` el 7-dic: 56 B (3 col) y 72 B (5 col) el historial, 135 B los deals.

**Pendiente de Mani (panel de Supabase, organización "Agencia - Dani", proyecto `CRM Retia`):** (1) egress por día de un día
hábil antes del 30-nov (jueves 26-nov) y uno después (jueves 3-dic); (2) el uso acumulado del ciclo hoy 7-dic frente a los
15,68 GB del 29 y 30-nov (la resta entre ambos, dividida por los días, es el ritmo real nuevo). Ya no decide Pro (8-dic, Mani: Supabase ya está en Pro); solo confirma que el egress bajó. Con
0,16 GB por día el ciclo del 13-dic al 13-ene cabe en 5 GB, y el ritmo anterior era ~0,54 GB por día.

#### Vercel (`vercel usage --scope agencia-dani --breakdown weekly`, CLI 59.11.7 sí tiene el comando)

| Semana ISO | Build CPU (USD) | Memoria de funciones (USD) | Uso sin la cuota Pro (USD) |
|---|---:|---:|---:|
| W46 (9 al 15-nov) | 2,79 | 0,81 | 3,90 |
| W47 (16 al 22-nov) | 4,44 | 0,96 | 5,98 |
| W48 (23 al 29-nov) | 1,97 | 1,06 | 3,62 |
| **W49 (30-nov al 6-dic, después)** | **1,53** | **0,65** | **2,75** |

W46 a W48 suman los 9,20 USD de Build CPU de noviembre. W49 contra el promedio semanal de noviembre: Build CPU −50 %
(3,07 → 1,53), memoria −31 % (0,95 → 0,65). Con el ritmo de W49 el uso mensual sin la cuota queda cerca de 12 USD, dentro de los
20 USD que trae Pro (`Billed Cost` de todos los conceptos de uso es 0 en estas semanas). No se midió el número de despliegues
por semana, así que el efecto de no compilar previews (punto 5) y el de menos commits a `main` no se separan. W50 solo
trae el 7-dic.

### 7. Región (30-nov, antes del cambio)

- **Cómo se mide:** cada página con guarda escribe en el log una línea `{"costo":{ruta, consultas, msEnBase, ms}}`
  (`lib/db/medidor.ts`). `ms/consulta` (tiempo en base sobre consultas) es la señal de la distancia a la base: no
  depende de cuántas consultas haga cada pantalla. Se baja con `vercel logs --query msEnBase` en ventanas de 3 h (la
  CLI devuelve 50 líneas por consulta) y se agrega por ruta. Scripts y datos crudos en
  `~/Desktop/mani/work/retia/diagnosticos/` (`bajar-costo-por-pagina.sh`, `agregar-costo-por-pagina.py`,
  `costo-por-pagina-iad1-2026-11-23-al-28.jsonl`). Ocho ventanas tocaron el tope de 50: la muestra es parcial, no total.
- **Antes, `iad1`, 23 al 28-nov, 781 cargas (p50):**

  | Ruta | n | ms | msEnBase | ms/consulta | consultas |
  |---|---|---|---|---|---|
  | Todas | 781 | 667 | 779 | 20,7 | 31 |
  | `/p/[programa]/hub` | 7 | 1.400 | 2.725 | 25,5 | 108 |
  | `/p/[programa]/deals` | 377 | 331 | 522 | 17,1 | 30 |
  | `/p/[programa]/deals/[id]` | 207 | 1.433 | 1.869 | 22,8 | 79 |
  | `/mi-espacio` | 68 | 948 | 728 | 18,5 | 40 |

  (`msEnBase` puede superar a `ms`: las consultas corren en paralelo y se suman.)
- **Nerd Stats:** sin visitas en la muestra; se midió a mano, con sesión, antes y después.
- **Criterio:** con `cle1` se espera que `ms/consulta` baje (la base está en `us-east-2`, Ohio; Cleveland queda en el
  mismo estado). Si el p50 de `ms/consulta` y el `ms` del Hub no bajan tras un día hábil, se revierte el commit de
  región (PR #108, aparte de los puntos 5 y 6 para revertirlo solo).

### 7. Región: después (30-nov, `cle1` desde el PR #108, 12:50 Bogotá)

Medición a mano, mismo método antes y después: 6 cargas seguidas de cada página desde el navegador con sesión
(Bogotá), la primera descartada por arranque en frío, más las líneas `costo` del servidor de esas mismas cargas.
`x-vercel-id` confirma la región (`iad1::iad1` antes, `iad1::cle1` después). Mediana de las cargas tibias:

| Página | ms servidor antes → después | msEnBase antes → después | Navegador total antes → después |
|---|---|---|---|
| Hub (`/p/comunicarte/hub`, 110 consultas) | 907 → 585 (−35 %) | 1.144 → 612 (−47 %) | 1.009 → 691 (−32 %) |
| Nerd Stats (22 consultas) | 327 → 283 (−13 %) | 344 → 285 | 457 → 445 (≈ igual) |

- **Se queda en `cle1`.** El Hub, que hace 110 consultas, gana más porque cada viaje a la base se acorta. En Nerd Stats
  el servidor baja un poco y el total del navegador casi no cambia: ahí pesa el trayecto Bogotá → Virginia, que la
  región de las funciones no toca (la entrada sigue en `iad1`).
- **Ojo con la atribución:** entre las dos mediciones también se desplegó el PR #109 (UTM sin el JSON completo), que
  aligera lecturas del Hub. La baja de Nerd Stats no depende de él; la del Hub puede ser en parte suya. Las muestras
  son chicas (3 a 6 cargas).
### 7. Región: día hábil real (viernes 4-dic, `cle1`)

Se corrieron `bajar-costo-por-pagina.sh` (ventanas de 15 min en vez de 1 h) y `agregar-costo-por-pagina.py` sobre el
viernes 4-dic, 09:00 a 19:00 Bogotá (`diagnosticos/costo-por-pagina-cle1-2026-12-04.jsonl`, 170 cargas). Ninguna ventana
llegó al tope de 50, la franja está completa. La región es `vercel.json:3`. p50 por ruta, `iad1` (23 al 28-nov) → `cle1`:

| Ruta | n | ms/consulta | ms | msEnBase |
|---|---|---|---|---|
| Todas | 781 → 170 | 20,7 → 8,7 (−58 %) | 667 → 152 | 779 → 140 |
| `/p/[programa]/hub` | 7 → 11 | 25,5 → 14,7 (−42 %) | 1.400 → 768 | 2.725 → 1.162 |
| `/p/[programa]/deals` | 377 → 27 | 17,1 → 6,4 (−63 %) | 331 → 168 | 522 → 193 |
| `/p/[programa]/deals/[id]` | 207 → 13 | 22,8 → 9,3 (−59 %) | 1.433 → 688 | 1.869 → 731 |
| `/p/[programa]/students` | 21 → 75 | 20,4 → 9,4 (−54 %) | 365 → 156 | 352 → 156 |
| `/mi-espacio` | 68 → 11 | 18,5 → 4,2 (−77 %) | 948 → 123 | 728 → 16 |

- **Criterio cumplido: el p50 de `ms/consulta` baja en cada ruta con muestra (−42 % a −77 %) y el `ms` del Hub baja 1.400 → 768.
  Se queda en `cle1`; no se revierte el #108.**
- Cuidado al leerlo: las consultas por página cambiaron (Hub 108 → 79, Mi espacio 40 → 4 por #107 y #110), por eso `ms` y
  `msEnBase` mezclan región y menos consultas; `ms/consulta` es la señal de la región. Muestras de semanas distintas, la
  del `iad1` con 8 ventanas topadas y sin separar cargas en frío; el `n` del Hub y de `/leads/[id]` antes es chico.

