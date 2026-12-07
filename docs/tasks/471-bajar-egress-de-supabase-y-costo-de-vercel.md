---
status: en curso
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

Pagar Supabase Pro, decidir qué pasa con el proyecto `pipeline-creacion-contenido` (en Pro cuesta ~10 USD más de cómputo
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

### Después

Pendiente: foto de `pg_stat_statements` 24 h después del despliegue de producción del 30-nov (#107 fue el último),
restada contra `pg_stat_statements-2026-11-30-1728.csv`, más el panel de Supabase de un día hábil.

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
- **Pendiente:** confirmar con un día hábil de tráfico real con `bajar-costo-por-pagina.sh` y
  `agregar-costo-por-pagina.py` (en `diagnosticos/`), contra la tabla de `iad1` de arriba, y revertir el #108 si el
  p50 de `ms/consulta` no baja.
