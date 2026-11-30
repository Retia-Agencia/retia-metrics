---
status: en curso
---

# 471 — Bajar el egress de Supabase y el costo de Vercel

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
- Pendiente tras desplegar: que en `vercel logs` no aparezcan más `Task timed out after 60 seconds` en `/api/mcp`.
