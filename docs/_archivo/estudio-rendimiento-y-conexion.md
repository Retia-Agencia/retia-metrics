# Estudio: conexión a la base, rendimiento de consultas y navegación

> **Estado (17-nov):** hallazgos del 14-nov (sesión del ticket 243). El plan está aprobado y vive en los tickets 435 a 447
> (`docs/tasks/README.md`); lo hecho está en la §14. Fue el insumo de una sesión propia de estudio y diseño. Rango N8: documento de investigación; manda el código sobre qué hace hoy, y un ADR o un
> ticket sobre qué debería hacer. Toda cifra de aquí se midió contra producción **solo con lecturas**, con scripts
> desechables que ya se borraron; lo que es inferencia lo dice ("*sin fuente verificada*").

## 0. Cómo retomar

Abrir una sesión nueva en este repo y pegarle esto:

> Lee `AGENTS.md` y `docs/estudio-rendimiento-y-conexion.md` completo. Es el insumo de un estudio de rendimiento del
> CRM con tres frentes: (1) arreglar la conexión a la base (causa raíz del ticket 243; desarrollo se inclina por el driver
> `pg`), (2) optimizar las consultas y la navegación actuales, y (3) definir un contrato de rendimiento para todo lo
> nuevo, que aguante concurrencia de usuarios, muchas peticiones y crecimiento. Empieza por la §9 (lo que falta medir)
> y la §10 (decisiones abiertas): mide antes de proponer, y proponme el orden de trabajo y los tickets antes de tocar
> código. El código lo implementa Codex (`/delegate`); las migraciones y el cambio de variables en Vercel los hago yo.

Orden sugerido para esa sesión, cada paso con su forma de verificar:

1. **Conexión (bloqueante, va primero):** reproducir el bucle de la §3.3 contra producción, prototipar `pg` en una rama
   y correr el mismo bucle hasta que dé 0 cuelgues y 0 parámetros cruzados (§5). Sin esto, toda medición de
   rendimiento está contaminada por cuelgues de 300 s.
2. **Inventario medido:** cuántas consultas y cuánto tiempo cuesta renderizar cada una de las 37 páginas (§9.1).
3. **Arreglos por patrón** (N+1, conteos sobre todo, prefetch), de mayor a menor costo medido (§6, §7).
4. **Contrato** (§8) escrito en `AGENTS.md` › Contratos, con su guardián en `tests/`, igual que los demás.

## 1. Resumen

- **El síntoma:** `/nerd-stats` se queda cargando y a los 300 s Vercel responde **504 `FUNCTION_INVOCATION_TIMEOUT`**
  (reproducido el 14-nov 21:10 con la sesión de desarrollo). El 14-oct el mismo origen dio otra cara:
  `invalid input syntax for type bigint: "f"` (22P02). Las dos son el mismo bug.
- **La causa raíz no es de Nerd Stats: es la conexión.** El pooler de Supabase en modo *transaction* (Supavisor, puerto
  6543) rompe las consultas con parámetros que `postgres-js` manda en dos idas cuando `prepare: false` (§3).
- **Alcance:** toda pantalla y ruta que consulte con parámetros, y más mientras más consultas haga. Explica los 504 de 7
  días en `/p/[programa]/programa`, `/api/salud/alertas` y `/api/salud/cierre` (§4).
- **Encima de eso, hay un problema de rendimiento propio:** renderizar `/nerd-stats` son **52 consultas y ~10 s** sobre
  tablas de menos de [n] filas. El volumen no es el problema; lo son las idas y vueltas y los patrones N+1 (§6).
- **Y la navegación multiplica la carga:** abrir la app dispara ~20 renders completos de páginas en 2 s (prefetch), cada
  uno con sus consultas (§7).

## 2. Cronología del incidente

| Fecha | Qué pasó | Fuente |
|---|---|---|
| 14-oct 00:20 | `GET /nerd-stats` falla con `22P02 invalid input syntax for type bigint: "f"` sobre `limit [monto]`, con `params: [8]` del lado de la app | Ticket 243, "Lo medido" |
| 14-oct | La consulta sola funciona 3 de 3 veces; las seis juntas desde un script local "se quedaron colgadas más de 7 minutos" | Ticket 243 |
| 9-nov | Se borra `ultimasCorridasDeSync` (la consulta del error de octubre) con el 401 M13 | `git show 5e368505` |
| 14-nov 16:50 a 20:33 | 50 peticiones `GET /nerd-stats`, todas 200 en los logs | `vercel logs --query nerd-stats` |
| 14-nov 21:04:13 y 21:04:38 | Dos `GET /nerd-stats` sin respuesta (status 0): desarrollo la abre y se queda cargando | `vercel logs`, ids `bj6zc-…` y `brhzk-…` |
| 14-nov ~21:10 | Abierta desde el navegador del agente con la sesión de desarrollo: **504 a los 300 s**. `/nerd-stats/bitacora` entrando directo carga | Navegador del agente |

🩸 **Lección de diagnóstico:** "200 en los logs de hoy" no prueba nada en un fallo intermitente, y un 504 por tiempo no
deja mensaje de error: buscar `22P02` en los logs dio 0 aunque el bug estaba vivo. Para este tipo de fallo, la única
prueba es un bucle que lo reproduzca (§3.3).

## 3. Causa raíz: el pooler en modo transaction y las dos idas de `postgres-js`

### 3.1 La configuración de hoy

`lib/db/index.ts`:

```ts
// Supabase (ADR 0047). La app entra por el pooler en modo *transaction* (puerto 6543)...
const cliente = postgres(connectionString, { prepare: false });
return drizzle(cliente, { schema, logger: loggerDeConsultasMcp });
```

- `DATABASE_URL` → `aws-0-us-east-2.pooler.supabase.com:6543` (Supavisor, modo transaction).
- `DATABASE_URL_DIRECTA` → el mismo host en `:5432` (Supavisor, modo sesión), que hoy usa solo `drizzle-kit`.
- Versiones: `postgres` 3.4.9, `drizzle-orm` 0.45.2, `next` 16.4.6. Postgres 17.6, `max_connections` = **60**.
- El driver solo se importa en `lib/db/` (`index.ts`, `cliente-de-script.ts`, `tipos.ts`): ADR 0047 punto 8 se cumple, y
  eso hace que cambiar de driver sea un cambio localizado.

### 3.2 El mecanismo, en el código de `postgres-js`

Con `prepare: false`, **toda consulta con parámetros** se manda en dos idas
(`node_modules/postgres/cjs/src/connection.js`):

```js
// :238  describeFirst = true para toda consulta con parámetros que no esté preparada
q.describeFirst = q.onlyDescribe || (parameters.length && !q.prepared)

// :185  primera ida: Parse + Describe + Flush (sin Sync)
: q.describeFirst
  ? Buffer.concat([describe(q), Flush])

// :633  cuando Postgres devuelve los tipos de los parámetros, segunda ida: Bind + Execute
query.describeFirst && !query.onlyDescribe && (write(prepared(query)), query.describeFirst = false)
```

El pooler en modo transaction asigna un backend de Postgres por transacción y lo devuelve cuando la transacción
termina. Entre la primera ida y la segunda **no hay `Sync`**, y lo que medimos (§3.3) es compatible con que Supavisor
entregue la conexión a otro backend en ese hueco (*sin fuente verificada en su documentación: es inferencia sobre la
medida*). Las dos consecuencias observadas:

1. **Parámetros cruzados:** el `Bind + Execute` llega a un backend donde la sentencia sin nombre es la de otra consulta.
   De ahí el `"f"` (un booleano de otra consulta) como `limit [monto]` el 14-oct, y el `"calendly"` como `uuid` el 14-nov.
2. **Cuelgue:** el backend que recibió el `Parse + Describe` se queda esperando el resto del mensaje para siempre. La
   función no responde y Vercel la corta a los 300 s.

### 3.3 La evidencia (el bucle que lo reproduce)

Todas las corridas desde la máquina de desarrollo contra producción, solo lectura, llamando las funciones reales de
`lib/queries/nerd-stats.ts` con un cliente de drizzle igual al de la app:

| Prueba | Resultado |
|---|---|
| Cada consulta de la página, una por una, por 6543 | Todas terminan; la más lenta `saludDeFuentes`, 6 a 8 s |
| Las cinco funciones de la página en `Promise.all`, por 6543 | Ronda 1 ok, luego **cuelgue** (en todas las corridas), y una vez `22P02 invalid input syntax for type uuid: "calendly"` (`where: unnamed portal parameter [monto]`) |
| Igual, con `max_pipeline: 1` | Cuelga igual: el pipelining **no** es la causa |
| **Una sola conexión y consultas en serie** (`max: 1, max_pipeline: 1`), por 6543 | **Cuelga en la ronda 1**: no es la concurrencia de la página; basta con la carga de los demás clientes del pooler |
| Las cinco en `Promise.all`, por 5432 (modo sesión) | 5 de 5 rondas ok |
| Dos páginas a la vez (10 funciones), por 5432, 6 rondas | **0 fallos** |
| Las consultas de la Bitácora en paralelo, por 6543 (con `postgres` crudo, `sql\`\``) | 5 de 5 ok (sus consultas son pocas; el fallo es probabilístico) |

`pg_stat_activity` leído por 5432 **durante** un cuelgue:

```
active  Client  ClientRead  45s  select count(*) from "lead_contactos" inner join "leads" ... left join ...
active  Client  ClientRead  45s  select "id" from "sources" where ("sources"."activo" = [monto] and "sources"."estado" = [monto])
```

`active` + `ClientRead` = Postgres está a mitad de una consulta esperando bytes del cliente que nunca llegan.

El arnés, para repetirlo (un script desechable en `scripts/`, se corre con `npx tsx` y se borra; AGENTS.md › 🔑):

```ts
import "./load-env";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "@/lib/db/schema";
import * as q from "@/lib/queries/nerd-stats";

async function main() {
  const url = process.argv[2]; // DATABASE_URL (6543) o DATABASE_URL_DIRECTA (5432)
  const db = drizzle(postgres(process.env[url]!, { prepare: false }), { schema }) as any;
  for (let r = 1; r <= 8; r++) {
    const a = Date.now();
    const res = await Promise.race([
      Promise.allSettled([q.conteosPorPrograma(db), q.fuentesConSalud(db), q.conteosPorOrigen(db),
        q.ultimosCambiosDesdeLaApp(15, db), q.usuariosActivosPorRol(db)]),
      new Promise((ok) => setTimeout(() => ok("colgado"), 90_000)),
    ]);
    if (res === "colgado") { console.log("ronda", r, "COLGADA"); break; }
    const errs = (res as PromiseSettledResult<unknown>[]).filter((x) => x.status === "rejected");
    console.log("ronda", r, Date.now() - a, "ms", errs.length ? errs.map((e: any) => e.reason?.cause?.message) : "ok");
  }
  process.exit(0);
}
main();
```

⚠️ Dos trampas que salieron armándolo: `tsx` compila a CJS y **no acepta `await` de nivel superior** (va dentro de
`main()`), y un regex con `\s` dentro de una plantilla `sql` pierde el backslash (AGENTS.md › Arquitectura): para
limpiar espacios en `pg_stat_activity` usa `[[:space:]]`.

## 4. Alcance: qué más está afectado

**Los 5xx de producción en 7 días** (`vercel logs --status-code 5xx --since 7d`, 14-nov):

| Ruta | Error | Relación |
|---|---|---|
| `GET /p/comunicate-confianza/programa`, `POST /p/liderarte/programa` | 504 a los 300 s | Llaman `saludDeFuentes` (`lib/queries/ficha-programa.ts:238`) |
| `POST /api/salud/alertas` | 504 a los 300 s | `saludDeFuentes` (`lib/alertas/registro.ts:90`) |
| `POST /api/salud/cierre` | 504 a los 300 s | `saludDeFuentes` (`lib/salud/cierre.ts:28`) |
| `GET /api/cron/calendly` | 500 diario: `Cannot read properties of undefined (reading 'ownerUserId')` | **Otro bug**, no de conexión (§11) |

**`saludDeFuentes` es el factor común de todos los 504.** Tiene sentido: es la función que más consultas lanza (29, §6),
así que es la que más veces se juega la lotería del §3.2. Sus llamadores (todos expuestos):

`app/(app)/ajustes/salud/page.tsx:99` · `components/mi-espacio/tab-por-decidir.tsx:40` ·
`lib/queries/ficha-programa.ts:238` · `lib/queries/nerd-stats.ts:194` · `lib/alertas/registro.ts:90` ·
`lib/salud/cierre.ts:28` · `lib/reporte-whatsapp/vista-previa.ts:37` · `app/api/semaforo/envios/route.ts:96`.

**Superficie del patrón de consultas en paralelo:** `Promise.all` aparece 41 veces en 23 archivos de `app/`, 167 en 97
de `lib/` y 7 en 5 de `components/`. No es el disparador (el cuelgue ocurre también en serie), pero multiplica cuántas
consultas por petición se exponen.

**Lo que no está probado:** si `db.transaction` (89 usos en `lib/`, `app/` y `scripts/`) también se ve afectado. Dentro
de una transacción el backend queda fijo, así que en teoría no; *sin fuente verificada*, hay que medirlo (§9).

## 5. Opciones para la conexión

### 5.1 Driver `pg` (node-postgres) por el pooler en modo transaction (la que prefiere desarrollo)

**La idea:** `pg` manda una consulta con parámetros como `Parse + Bind + Describe + Execute + Sync` de una vez, sin
esperar los tipos, así que no hay un hueco donde el pooler suelte la conexión. *Sin fuente verificada: confirmarlo
leyendo `node_modules/pg/lib/query.js` (`prepare`) y `pg-protocol` tras instalarlo, y sobre todo con el bucle del §3.3.*

**Lo que cambia** (localizado gracias al ADR 0047 punto 8):

- `lib/db/index.ts`: `drizzle-orm/node-postgres` con un `Pool` de `pg`.
- `lib/db/cliente-de-script.ts`: lo mismo para los scripts de medición (y su puerta de SQL crudo, que hoy usa
  `cliente.unsafe`).
- `lib/db/tipos.ts`: `Db = NodePgDatabase<typeof schema> | PgliteDatabase<typeof schema>`.
- `package.json`: `pg` y `@types/pg`; quitar `postgres` si nadie más lo usa (N7).
- ADR 0047: enmienda del punto 1 (driver) y la nota del 🩸 sobre `prepare: false`, en el mismo commit (N8).

**Riesgos que hay que medir antes de mezclar:**

1. **Tipos devueltos.** `pg` y `postgres-js` no convierten igual: `bigint`/`count(*)` sin cast, `numeric`, `date`,
   `timestamptz`, `jsonb`, arreglos. El código ya castea muchos conteos a `::int`, pero hay que buscar cada lectura que
   dependa del tipo. Un número que llega como texto **no lanza error**: concatena o compara mal. Guardián candidato:
   correr la suite contra Postgres real (`DATABASE_URL_PRUEBA_POSTGRES`, que ya existe en el CI) con el driver nuevo.
2. **Transacciones.** `db.transaction` de drizzle funciona igual sobre `node-postgres` (*sin fuente verificada para
   0.45.2*); `ejecutarJuntas` no debería cambiar.
3. **Pool en serverless.** Tamaño del `Pool` por instancia, `idleTimeoutMillis`, y en Vercel Fluid,
   `attachDatabasePool` de `@vercel/functions` para cerrar conexiones ociosas al suspender la instancia (*sin fuente
   verificada; buscarlo en la documentación de Vercel*).
4. **PGlite no ve nada de esto:** la prueba de verdad es el bucle del §3.3 contra Supabase, más la suite contra Postgres
   real del CI.

### 5.2 Modo sesión (5432) con `postgres-js`

- **A favor:** es la única opción ya probada (0 fallos, §3.3) y es un cambio de una variable.
- **En contra, y es serio:** en modo sesión cada conexión de cliente toma un backend entero mientras vive.
  `max_connections` = 60 (con 12 ocupadas en reposo por Supabase y el pooler). Con el `max` por defecto de `postgres-js`
  (10) bastan unas 5 instancias de función a la vez para agotarlo, y entonces la app falla con "too many clients"
  (*sin fuente verificada el texto exacto de Supavisor*). Con `max` 2 o 3 y `idle_timeout` corto alcanza para el tráfico
  de hoy (5 usuarios), pero es el techo de escala que el estudio quiere evitar.

### 5.3 Otras a evaluar

- **`prepare: true` con nombres:** no sirve en modo transaction (por eso el ADR 0047 puso `false`).
- **Un pooler distinto** (el PgBouncer dedicado de Supabase, en planes pagos): *sin fuente verificada*; preguntar si el
  plan lo incluye.
- **Reintento ante 22P02:** no. Esconde el síntoma y no cubre el cuelgue.

## 6. Rendimiento de las consultas

### 6.1 Lo medido

Por 5432 (sin cuelgues), desde la máquina local (una ida y vuelta `select 1` = **109 ms**; en producción la función
corre en `iad1` y la base en `us-east-2`, mucho más cerca, así que los tiempos absolutos de Vercel serán menores: hay
que medirlos allá, §9):

| Función | Consultas | Tiempo |
|---|---:|---:|
| `conteosPorPrograma` | [n] | 1,7 s |
| `saludDeFuentes` | 29 | 5,6 s |
| `fuentesConSalud` (envuelve la anterior) | 30 | 6 a 10 s |
| **Render completo de `/nerd-stats`** | **52** | **~10,5 s** |

Las tablas son chicas (`pg_stat_user_tables`, 14-nov): `change_log` [n] filas, `entregas_webhook` [n],
`sobres_crudos` [n], `lead_contactos` [n], `submissions` [n], `deal_etapa_historial` [n], `deals` [n],
`leads` [n]. **El costo no es el volumen: son las idas y vueltas, y alguna consulta lenta dentro de
`saludDeFuentes`** (29 consultas × 109 ms explican ~3 s de los 5,6). Falta el `EXPLAIN ANALYZE` de cada una (§9).

### 6.2 Patrones N+1 encontrados (una consulta por elemento de una lista)

**a) `conteosPorPrograma` llama la lista completa de duplicados de cada programa** (`lib/queries/nerd-stats.ts:84`):

```ts
const unidos = new Map(await Promise.all(lista.map(async (p) => {
  const { filas } = await posiblesDuplicadosDelPrograma(db, p.id, { porPagina: Number.MAX_SAFE_INTEGER });
  return [p.id, new Set(filas.map((f) => f.leadId)).size] as const;
})));
```

Trae **todas las filas** de cada programa para contarlas en memoria. Con 5 programas son 5 llamadas, cada una con sus
propias consultas. La regla de "una respuesta, un módulo" (AGENTS.md) obliga a reusar el predicado, pero se puede
reusar como conteo en SQL en vez de como lista.

**b) `saludDeFuentes`: el penúltimo envío, una consulta por fuente** (`lib/queries/salud-fuentes.ts:209`):

```ts
const penultimoDe = new Map(await Promise.all(fuentes.map(async (f) => {
  const [fila] = await db.select({ penultimo: max(submissions.createdAt) }).from(submissions)
    .where(and(eq(submissions.sourceId, f.sourceId), lt(submissions.createdAt, ultimo)));
  ...
})));
```

Una sola consulta con una función de ventana (`row_number() over (partition by source_id order by created_at desc)`)
devuelve último y penúltimo de todas las fuentes.

**c) `saludDeFuentes`: árbol de pauta y alarmas de Calendly, una tanda por programa** (`:178` y `:181`):
`arbolDePauta(db, programId)` y `alarmasCalendly(db, programId, ahora)` dentro de `programas.map`. Medir cuántas
consultas lanza cada una.

**d) `saludDeFuentes` trae todos los envíos de las últimas 24 h con sus UTM** para clasificarlos en memoria
(`enviosRecientes`). A la escala de hoy es poco; crece con el tráfico de pauta.

### 6.3 Lo que no hay

- **Ninguna caché de datos:** una sola coincidencia de `unstable_cache`/`"use cache"`/`cache(` en `app/` y `lib/`.
  32 páginas declaran `export const dynamic = "force-dynamic"`. Toda visita recalcula todo.
- **Ningún presupuesto por pantalla:** nada mide ni limita cuántas consultas o milisegundos cuesta un render. El
  `loggerDeConsultasMcp` (`lib/mcp/contador-de-consultas.ts`) ya cuenta consultas para el MCP: es el punto de partida
  natural para medir las páginas.

## 7. Navegación y carga entre el navegador y el servidor

- **Ráfaga de prefetch medida:** al entrar a la app (14-nov 21:04:39 a 21:04:41) llegan ~20 `GET` de páginas completas
  en 2 s: `/`, `/mi-espacio`, `/ajustes`, `/media` y las 10 pestañas del programa (`hub`, `leads`, `deals`, `calls`,
  `inbox`, `students`, `proxima-cohorte`, `programa`, `recursos`). Son renders del servidor (`source: serverless`), con
  sus consultas, de pantallas que el usuario quizá nunca abre. Con el bug del §3 cada una es una lotería más; sin él,
  sigue siendo carga multiplicada por usuario. *Hipótesis: es el prefetch por defecto de `<Link>` del menú lateral y de
  `components/layout/pestanas.tsx`; confirmarlo en `node_modules/next/dist/docs/` (la versión 16 cambió el prefetch) y
  con la pestaña de red del navegador.*
- **`experimental.staleTimes.dynamic = 15`** (`next.config.ts`): volver a una pestaña dentro de 15 s sale del caché del
  cliente. Ayuda a A→B→A, no a la primera visita.
- **El contrato de `loading.tsx`** (AGENTS.md › Contratos) da respuesta visual inmediata, pero no reduce el trabajo del
  servidor.
- **Tiempo máximo de función:** las páginas usan el de Vercel por defecto (300 s); solo los webhooks (60 s) y dos crons
  (300 s) lo declaran. Un render que tarda más de unos segundos debería fallar rápido y con un mensaje, no colgar 5
  minutos. Candidato: `statement_timeout` en la conexión de la app y `maxDuration` corto en las páginas.

## 8. Contrato de rendimiento (borrador para decidir en la sesión)

Lo que se propone discutir, en el molde de los demás contratos (estándar, dónde vive, cómo se enforza):

1. **Conexión.** Un solo cliente en `lib/db/`, compatible con el pooler en modo transaction, con un bucle de
   concurrencia contra Postgres real que lo vigile en el CI (el del §3.3, reducido).
2. **Presupuesto por render.** Toda página y ruta tiene un tope de consultas y de tiempo; un test cuenta las consultas
   con un logger de drizzle sobre la base de prueba y falla al pasarse. Cifras a decidir con la medición del §9.1.
3. **Prohibido el N+1.** Una consulta por elemento de una lista (`lista.map(async … db.select …)`) es el olor; el
   guardián lo caza leyendo el código, como `tests/vigencia-centralizada.test.ts`. Excepciones nombradas.
4. **Contar en SQL, no en memoria.** Una cifra que es un conteo no trae las filas para contarlas
   (`porPagina: Number.MAX_SAFE_INTEGER` es el olor).
5. **Índices justificados con `EXPLAIN` a 10× el volumen de hoy** (ya lo pide C-2 para las métricas; se extiende a toda
   consulta).
6. **Caché con dueño.** Lo que no cambia por usuario ni por minuto (catálogos, árbol de pauta) se cachea con una
   invalidación explícita; lo que sí cambia, nunca. Hay que decidir el mecanismo con la documentación de Next 16.
7. **Prefetch decidido, no por defecto.** Qué enlaces precargan y cuáles no.
8. **Fallar rápido.** `statement_timeout` y `maxDuration` acotados: un render no espera 300 s.
9. **Escala.** Presupuesto de conexiones: (instancias de función × tamaño del pool) ≤ lo que admite el pooler, con la
   cuenta escrita y revisada cuando crezcan los usuarios.

## 9. Lo que falta medir

1. **Inventario por página:** consultas y milisegundos de render de las 37 `page.tsx` y de las rutas de `app/api/`, con
   el logger de drizzle, por 5432 para que el §3 no contamine. Tabla ordenada por costo.
2. **`EXPLAIN (ANALYZE, BUFFERS)`** de las consultas de `saludDeFuentes` y de las páginas más caras.
3. **Tiempos en Vercel, no en local:** la latencia local (109 ms por ida y vuelta) infla todo. Medir en producción
   (`vercel logs` con duración, o un log temporal etiquetado).
4. **`pg` contra el bucle del §3.3:** 0 cuelgues y 0 parámetros cruzados en N rondas, por 6543.
5. **¿`db.transaction` también cuelga por 6543?** Bucle con transacciones concurrentes.
6. **El prefetch:** confirmar qué lo dispara y cuánto pesa por usuario.
7. **Carga concurrente:** varias sesiones a la vez contra un despliegue de prueba para ver el techo real (cuidado: la
   base es producción, AGENTS.md; solo lecturas).

## 10. Decisiones abiertas (de desarrollo)

1. **Driver `pg` o modo sesión** (§5). Desarrollo se inclina por `pg` (14-nov); falta la medición del §9.4.
2. **Presupuestos concretos** del contrato (consultas y ms por render).
3. **Qué se cachea** y con qué frescura (las cifras del Hub tienen la regla de "métricas dinámicas": la meta del día
   descuenta las ventas de hoy).
4. **Prefetch:** qué pantallas precargan.
5. **¿Cambiar de plan de Supabase o de pooler?** Solo si la medición lo pide.

## 11. Otros hallazgos de la misma revisión

- **`/api/cron/calendly` falla todos los días** (8 al 14-nov) con
  `TypeError: Cannot read properties of undefined (reading 'ownerUserId')`. Bug propio, sin relación con la conexión.
  Merece su ticket.
- **El ticket 243** queda con la causa raíz escrita; su arreglo es el paso 1 del §0.

## 12. Referencias

- Ticket `docs/tasks/243-nerd-stats-revienta.md` (Avance del 14-nov).
- ADR 0047 (`docs/adr/0047-la-base-se-muda-a-supabase.md`), puntos 1, 2 y 8.
- `lib/db/index.ts`, `lib/db/cliente-de-script.ts`, `lib/db/tipos.ts`, `lib/db/ejecutar-juntas.ts`.
- `lib/queries/nerd-stats.ts`, `lib/queries/salud-fuentes.ts`, `lib/queries/leads.ts:407`.
- `node_modules/postgres/cjs/src/connection.js:185`, `:238`, `:455` (`max_pipeline`), `:633`.
- `next.config.ts` (`staleTimes`), `components/layout/pestanas.tsx`.
- AGENTS.md: Feedback loops, 🔑 tokens compartidos, "La base es Supabase…", "Rendimiento y escala", C-2.
- Logs: `vercel --scope `<id-del-equipo>` logs --project `<id-del-proyecto>`
  --environment production --json --since 7d --query <texto>` (el MCP de Vercel responde 403 para este proyecto; la
  CLI sí funciona). El límite es de 100 filas por llamada: filtra con `--query` o `--status-code` o te corta la ventana.

## 13. Mediciones del 14-nov (noche): lo que la §9 pedía

> Método. **Conexión y costo por consulta:** scripts desechables contra producción, solo lectura (ya borrados; `pg` se
> instaló con `--no-save` y se quitó). **Inventario por página, prefetch, peso de cliente y carga:** la app contra la
> base local de Docker (`db:local`: 3 programas, 2 fuentes, varios leads, varios deals), porque renderizar páginas contra
> producción escribe. Los **conteos de consultas** son estructurales y valen; los **milisegundos locales no** (latencia
> ~0 y pocos datos). Los tickets que salen de aquí son el 435 a 446 (`docs/tasks/`).

### 13.1 Conexión (§9.4 y §9.5): `pg` no cuelga

| Prueba (producción, pooler 6543) | Resultado |
|---|---|
| `postgres-js`, 5 funciones de Nerd Stats en paralelo (control) | Colgada en la ronda 1 |
| `pg`, mismo bucle, 12 rondas | 12 ok, 52 consultas por ronda, mediana 11,8 s |
| `pg`, una conexión (`max: 1`), 6 rondas | 6 ok |
| `pg`, 10 transacciones concurrentes con chequeo de parámetro cruzado, 105 rondas ([n] transacciones) | 104 ok; **1 ronda con error no capturado** (el arnés aún no lo imprimía; no reapareció en 90 rondas) |
| `postgres-js`, mismas transacciones, 15 rondas | 15 ok: `db.transaction` **no** cuelga (el backend queda fijo) |
| Tipos devueltos, `pg` contra `postgres-js`, las 5 funciones | 0 diferencias |

Mecanismo confirmado en el código: `node_modules/pg/lib/query.js`, `submit()` hace `cork()` y `prepare()` escribe
Parse + Bind + Describe + Execute + Sync antes de `uncork()`: una sola ida, sin hueco.

### 13.2 Costo por consulta y `EXPLAIN` (§9.2)

- Ida y vuelta `select 1` desde la máquina local: **101 ms**. Las consultas en la base tardan **0,06 a 23 ms**
  (`EXPLAIN (ANALYZE, BUFFERS)`): el tiempo es latencia y transferencia, no ejecución.
- `conteosPorPrograma`: 19 consultas, 2,0 s. `fuentesConSalud`: 30 consultas, 4,2 s.
- Las más lentas (800 a 900 ms cada una) son `select lead_id, respuestas from submissions … where program_id = [monto]`,
  **una por programa**: bajan el JSON de respuestas (varios envíos, **5,96 MB** en total) para contar en memoria. En la
  base: 23 ms, `Seq Scan` de `submissions`.
- `entregas_webhook`: [n] `seq_scan` contra 120 `idx_scan` ([n] filas): candidata a índice.
- `statement_timeout` del rol: **2 min**. `max_connections`: 60, **29 ocupadas en reposo**.

### 13.3 Inventario por página (§9.1), base local, rol developer

`idénticas` = misma consulta con los mismos parámetros repetida en el mismo render (trabajo tirado). `N+1` = misma
consulta con parámetros distintos. Base por petición: 4 consultas (sesión, alcance y layout).

| Ruta | Consultas | Distintas | Idénticas | N+1 |
|---|---:|---:|---:|---:|
| `/p/[programa]/hub?seccion=pauta` | [n] | [n] | [n] | [n] |
| `/hub` (todos, Hoy) | 286 | 69 | 139 | 78 |
| `/hub?seccion=comercial` | 278 | 81 | 107 | 90 |
| `/p/[programa]/hub?seccion=comercial` | [n] | [n] | [n] | [n] |
| `/hub?seccion=pauta` | [n] | [n] | [n] | [n] |
| `/p/[programa]/hub?seccion=dinero` | [n] | [n] | [n] | [n] |
| `/hub?seccion=dinero` | 154 | 61 | 41 | 52 |
| `/p/[programa]/hub` (Hoy) | [n] | [n] | [n] | [n] |
| `/hub/reporte` | 136 | 55 | — | — |
| `/p/[programa]/deals/[id]` | 74 | 66 | 7 | 1 |
| `/p/[programa]/programa` | [n] | [n] | [n] | [n] |
| `/mi-espacio` (closer) | 47 | 27 | 19 | 1 |
| `/nerd-stats` (52 en producción) | 37 | 28 | 0 | 9 |
| `/ajustes/salud` | 37 | 30 | 2 | 5 |
| `/p/[programa]/inbox` | [n] | [n] | [n] | [n] |
| `/p/[programa]/deals` | [n] | [n] | [n] | [n] |
| `/media` | 20 | 11 | 7 | 2 |
| `/p/[programa]/students` | [n] | [n] | — | — |
| `/p/[programa]/leads`, `/calls` | [n] | [n] | [n] | [n] |
| `/ajustes/usuarios` | 12 | 10 | — | — |
| `/nerd-stats/bitacora`, `/p/[programa]/leads/[id]` | 11 | 11 | 0 | 0 |
| `/ajustes/catalogos`, `/p/[programa]/proxima-cohorte` | [n] | 7 a 8 | — | — |
| `/ajustes/migracion` | 7 | 6 | — | — |
| `/mi-espacio` (developer), `/p/[programa]/recursos` | [n] | [n] | [n] | [n] |
| `/recursos` | 5 | 4 | — | — |
| `/`, `/mi-dia`, `/perfil`, `/ajustes`, `/ajustes/canales`, `/dashboard*`, `/metas`, `/hub/lista` sin filtros, `/p/[programa]` | 2 a 4 | — | [n] | [n] |
| `/api/me`, `/api/admin/ping` | 1 | 1 | 0 | 0 |

Las repeticiones que más pesan en Hub › Pauta de un programa (846): `tasasDelRango` ×74, `coberturaDeGasto` ×67 (dos
consultas cada vez), `diasParaMadurarDe` ×57. En el Hub de todos: la cohorte del programa ×14, `ventas_de_la_cohorte`
×14, la consulta de llamadas con closer ×14 a ×21. En Dinero: `saldosDeDeals` ×18 con un solo deal por llamada.

**No medido aquí:** rutas de máquina con escritura o servicios externos (`/api/cron/*`, webhooks, `/api/mcp`,
`/api/oauth/*`); `/hub/lista` y `/dashboard/lista` con filtros reales; las rutas de salud y semáforo solo en tiempo
(11 a 33 ms locales), no en conteo. Lo cubre la instrumentación del ticket 436.

### 13.4 Conexiones por proceso y carga concurrente (§9.7)

- **Build de producción, un proceso (`next start`, base local):** tras recorrer todas las rutas en serie quedan **15
  conexiones** abiertas: más de un pool de 10 dentro del mismo proceso (el módulo `lib/db` se instancia más de una vez).
- **`next dev`:** el servidor agotó las 100 conexiones del Postgres local ("too many clients already") tras ~150
  peticiones; un closer perdió la sesión por eso. El pool se recrea en cada recompilación y nunca se cierra.
- **30 peticiones a la vez, build de producción, base local (latencia ~0):** Hub › Pauta de un programa 0,7 s sola,
  6,2 s con 10 y **18 s con 30** (escala lineal: 25.000 consultas por 10 conexiones). `/hub` 3,0 s, Deals 1,2 s,
  Leads 0,6 s.
- **`pg` contra el pooler de producción, N instancias × pool:** 1×10 con 4 renders de Nerd Stats: ok (23 s). 4×10 con
  16 renders: 13 de 16 ok, con `ECHECKOUTTIMEOUT: unable to check out connection from the pool after 15000ms in
  Transaction mode`. 8×5, 20×3 y 40×2: la mayoría falla por tiempo de conexión. Pico de conexiones en Postgres: **25**.
  La prueba la domina la descarga del JSON por el enlace local, pero muestra el techo: el pooler reparte ~15 backends y
  **una consulta que baja megas retiene uno mientras transfiere**. ⚠️ Esta prueba cargó el pooler de producción unos
  5 minutos (23:15); no repetirla contra producción.

### 13.5 Prefetch (§9.6)

Confirmado en el navegador contra el build de producción local: la primera carga de `/p/[programa]/leads` dispara **43
precargas**: el menú lateral, las pestañas del programa, los enlaces de filtros **y cada fila visible de la tabla, dos
veces por fila**. Deals tiene 130 enlaces internos (114 tarjetas). Ningún `<Link>` de los 100 del código declara
`prefetch`. Según `node_modules/next/dist/docs/01-app/03-api-reference/02-components/link.md`, en una ruta dinámica el
valor por defecto precarga hasta el `loading.tsx` más cercano: cada precarga es una invocación con la sesión y el
layout (2 a 4 consultas), no el render completo. Una carga de Calls en el navegador costó 34 transacciones contra 21
sin precargas. El costo exacto en Vercel queda para el 436.

### 13.6 Cliente

| Ruta (build de producción) | JS descargado | JS comprimido | HTML | Nodos del DOM |
|---|---:|---:|---:|---:|
| `/mi-espacio` | 925 KB | 286 KB | 64 KB | 320 |
| `/p/[programa]/leads` | 907 KB | 284 KB | 353 KB | — |
| `/p/[programa]/deals` (Kanban) | 959 KB | 301 KB | **531 KB** | [n] |
| `/p/[programa]/hub?seccion=pauta` | 949 KB | 297 KB | **663 KB** | [n] |
| `/login` | 508 KB | 159 KB | 4 KB | — |

Toda ruta carga ~290 KB comprimidos de JavaScript aunque no tenga gráficas. 93 de 164 componentes son cliente; un solo
`next/dynamic`; 3 `<Suspense>`.

### 13.7 Verificado en documentación

- Vercel `iad1` = `us-east-1`; la base está en `us-east-2` = **`cle1`** (https://vercel.com/docs/regions).
- `attachDatabasePool` de `@vercel/functions` cierra las conexiones ociosas antes de suspender la instancia; se
  recomienda pool global e `idleTimeoutMillis` bajo, ~5 s (https://vercel.com/kb/guide/connection-pooling-with-functions).
- En Supabase el tamaño del pool se cambia en el panel; el máximo de clientes lo fija el tamaño del cómputo
  (https://supabase.com/kb/troubleshooting/how-do-i-update-connection-pool-settings-in-my-dashboard-wAxTJ_).
- Los logs de Vercel (`vercel logs --json`) **no traen duración**.

### 13.8 Tiempos en Vercel (17-nov): p50 y p95 de 24 h de logs reales

El 436 está en producción: cada petición escribe `{"costo":{…}}` y se lee con `vercel logs --query costo`. Muestra: 199
peticiones de producción de las últimas 24 h (17-nov, 16:40 hora local), `GET` y `POST` de la misma ruta juntos (un `POST` es
una acción del servidor que re-renderiza). `ms` es el total de la petición dentro de la función; `ms en base` va aparte en
cada línea del log. Percentil por rango más cercano; con menos de 20 peticiones el p95 es indicativo, no estadístico.

| Ruta (patrón) | n | ms p50 | ms p95 | consultas p50 | consultas p95 | idénticas (máx.) |
|---|---:|---:|---:|---:|---:|---:|
| `/p/[programa]/deals/[id]` | 98 | [n] | [n] | 77 | 87 | 19 |
| `/p/[programa]/students` | [n] | [n] | [n] | [n] | [n] | [n] |
| `/p/[programa]/deals` | [n] | [n] | [n] | [n] | [n] | [n] |
| `/p/[programa]/calls` | [n] | [n] | [n] | [n] | [n] | [n] |
| `/p/[programa]/leads/[id]` | 17 | 334 | 411 | 12 | 12 | 0 |
| `/p/[programa]/programa` | [n] | [n] | [n] | [n] | [n] | [n] |
| `/p/[programa]/hub` | [n] | [n] | [n] | [n] | [n] | [n] |
| `/mi-espacio` | 2 | 789 | [n] | 34 | 35 | 1 |
| `/p/[programa]/leads` | [n] | [n] | [n] | [n] | [n] | [n] |
| `/ajustes/usuarios` | 2 | 187 | 203 | 12 | 12 | 4 |

Lectura:
- **El costo está en la ficha del deal, no en las listas.** `deals/[id]` pide 77 consultas (87 en p95) y repite 19 idénticas;
  es además la ruta más visitada (las acciones de registrar abono, llamada y etapa re-renderizan la ficha). Es la primera
  candidata de la fase 2 del 445 y del 438.
- `programa` repite 21 idénticas; el guardián del 447 todavía no la cubre (está en `PENDIENTES_447`).
- Las listas (`calls`, `leads`, `deals`, `students`) están en 12 a 29 consultas y por debajo de 850 ms en p95.
- Las rutas con pocas peticiones (`hub`, `mi-espacio`, `ajustes/usuarios`) salieron porque el equipo casi no las abrió en
  esas 24 h; hay que repetir la tabla cuando haya más tráfico. No hay filas de `/nerd-stats` ni de `/p/[programa]/programa`
  con sesión de desarrollo.
- La CLI de Vercel devuelve 50 líneas por consulta: la tabla se armó con 24 ventanas de una hora (`--since Nh --until Mh`).
  Reproducir: `vercel logs --query costo --json --since 2h --until 1h`, una vez por hora.

### 13.9 Lo que sigue sin medir

El peso del prefetch en producción (invocaciones por carga de página, ticket 442) y los tiempos de `/nerd-stats` y
`/p/[programa]/programa` con sesión: el navegador del agente no tiene sesión de Google. Los demás tiempos ya salen del
log del 436 (§13.8).

## 14. Cerrado (17-nov): lo medido antes y después, y lo que sigue abierto

Solo se escribe lo que tiene evidencia. El **antes** sale de la §13.3 (`dev:local`, 3 programas, rol developer); el
**después** sale de cada ticket y se dice con qué se midió. Los topes del guardián son de **otro escenario** (la siembra
mínima de `tests/consultas-por-pagina.test.ts`, 3 programas) y no se comparan con la columna del antes.

### 14.1 Consultas por ruta

| Ruta | Antes (§13.3) | Después | Fuente |
|---|---|---|---|
| `/p/[programa]/hub?seccion=pauta` | 846 consultas, 515 idénticas | 323 consultas, 1 idéntica (`dev:local`, 15-nov) y **0 idénticas** en el guardián | [n] |
| Rutas del §13.3 en general | idénticas 515, 139, 107, 84, 83 en las cinco peores | `identicas = 0` en todas (`dev:local`, 15-nov) | 437 |
| `/nerd-stats` | 52 en producción | ≤ 15 en las funciones (`conteosPorPrograma` ≤ 6, `fuentesConSalud` ≤ 8), iguales con 3 y 6 programas; la página tiene tope 17 | 439 |
| `saludDeFuentes` | 29 | ≤ 8 | 439 |
| Hub de un programa, Comercial | +25 consultas al sumar 4 closers (82 → 107, CI del 17-nov) | costo fijo con 1 y con 4 closers (el test compara 1 contra 4 porque una página vacía salta ramas) | 438, PR 31 |
| Las 31 secciones de página del guardián | sin tope | tope exacto por sección (tabla de la §14.3) | 447 |

### 14.2 Milisegundos y JavaScript
- **Vercel:** solo existe el después. El medidor del 436 entró en producción el 17-nov y la §13.8 es la tabla p50/p95 de 24 h
  (199 peticiones). El antes en producción no se midió: la §13.2 es de local y la latencia local (101 ms por ida y vuelta)
  no es comparable. `/nerd-stats` en producción: 1,4 a 1,6 s contra ~6 s (439, medido desde local por el pooler).
- **Conexión (435):** 0 cuelgues y 0 parámetros cruzados en 30 rondas de 52 consultas y 60 de transacciones; máx. 5 conexiones
  por proceso tras 48 peticiones concurrentes.
- **Fallar rápido (440):** `pg_sleep(20)` corta a 15,5 s; con el pool lleno la segunda consulta falla a los 10,0 s.
- **JavaScript de primera carga:** **sin medir** (el 443 está en `todo`).

### 14.3 Inventario de las páginas con su tope (guardián, 17-nov, escenario de 3 programas)

| Página (sección) | Tope de consultas | Crece con los programas |
|---|---:|---|
| `/hub` | 179 | sí (deuda del 438) |
| `/hub?seccion=comercial` | 260 | sí (deuda del 438) |
| `/hub?seccion=pauta` | [n] | sí (deuda del 438) |
| `/hub?seccion=dinero` | 167 | sí (deuda del 438) |
| `/p/[programa]/hub` | [n] | no |
| `/p/[programa]/hub?seccion=comercial` | [n] | no |
| `/p/[programa]/hub?seccion=pauta` | [n] | no |
| `/p/[programa]/hub?seccion=dinero` | [n] | no |
| `/mi-espacio (closer)` | 31 | no |
| `/ajustes/catalogos` | 4 | no |
| `/ajustes/migracion` | 3 | no |
| `/ajustes/salud` | 23 | no |
| `/ajustes/usuarios` | 7 | no |
| `/hub/lista` | 6 | sí (deuda del 438) |
| `/hub/reporte` | 139 | sí (deuda del 438) |
| `/media` | 3 | no |
| `/nerd-stats/bitacora` | 6 | no |
| `/nerd-stats` | 17 | no |
| `/recursos` | 1 | no |
| `/oauth/autorizar` | 1 | no |
| `/p/[programa]/calls` | [n] | no |
| `/p/[programa]/deals` | [n] | no |
| `/p/[programa]/deals/[id]` | 48 | no |
| `/p/[programa]/inbox` | [n] | no |
| `/p/[programa]/hub/lista` | [n] | no |
| `/p/[programa]/leads` | [n] | no |
| `/p/[programa]/leads/[id]` | 9 | no |
| `/p/[programa]/programa` | [n] | no |
| `/p/[programa]/proxima-cohorte` | [n] | no |
| `/p/[programa]/recursos` | [n] | no |
| `/p/[programa]/students` | [n] | no |
| 12 páginas sin consultas propias (`SIN_CONSULTAS`) | 0 | no |

Ninguna página supera su tope: el guardián es un trinquete (si usa menos, falla y pide bajarlo). La pregunta que el estudio
hacía en la §13.8 (el tiempo real por ruta) la responde `vercel logs --query costo`, no esta tabla.

### 14.4 Decisiones de la §10
1. **Driver:** `pg` por el pooler en modo transaction (435, en producción; ADR 0047 enmendado). Respondida.
2. **Presupuestos concretos:** consultas por página, el tope exacto del guardián (447); tiempos, `lib/tiempos.ts` (440).
   Los topes pedidos en el 438 (Pauta ≤ 60, demás ≤ 40, todos ≤ 40 + 10 por programa) **no están medidos**: el Hub de todos
   sigue en 167 a 260 y crece con los programas. Parcialmente respondida.
3. **Qué se cachea:** sin decidir; es el 444 (`todo`).
4. **Prefetch:** código listo (442), falta medirlo con el 436 en producción.
5. **Cambiar de plan o de pooler:** sin cambio; la cuenta de conexiones y la región son el 441 (`todo`, sesión principal).

### 14.5 Lo que sigue abierto (8-dic)
- **443** (JavaScript de primera carga por ruta, sin medir) y **444** (qué se cachea, no existe `lib/cache/`): siguen como
  tickets propios; el 445 se cerró sin ellos por decisión de desarrollo del 8-dic y sus filas en `docs/agents/contratos.md` dicen
  "pendiente".
- **Decisiones de la §10 que cambiaron desde el 17-nov:** la 4 (prefetch) la cerró el 471: `<Enlace precarga>` con una regla
  de ESLint, sin medir el peso en producción; la 5 (plan, pooler, región) se movió al 471: la región es `cle1` (medida el
  4-dic, `ms/consulta` −42 % a −77 %) y la cuenta de conexiones con números **sigue sin escribirse**.
- **La brecha de la §14.6** (producción contra topes del guardián) la lleva el [526](../tasks/526-cero-duplicacion-y-todo-rapido.md) (desarrollo, 8-dic).

### 14.6 Inventario de Vercel con el medidor del 436 (8-dic-2026)

**Cómo se midió.** `vercel logs --query costo --json --environment production`, producción, del 7-dic 13:23 al 8-dic 11:16
(hora de Bogotá; la ventana pedida fue de 24 h y las últimas dos horas no trajeron líneas), **391 peticiones únicas** (por
`id` de log). La CLI devuelve como máximo 50 líneas por consulta: se pidieron ventanas de 1 h y las que llegaron a 50 se
partieron en 15 min, 3 min y 1 min hasta quedar por debajo (la más densa, de 3 min, trajo 56 en tres ventanas de 1 min).
`GET` y `POST` de la misma ruta van juntos (un `POST` re-renderiza). `ms` es el total dentro de la función; percentil por
rango más cercano; con menos de 20 peticiones el p95 es indicativo, no estadístico. El patrón de la ruta no distingue
`?seccion=`: el Hub de un programa mezcla sus secciones.

| Ruta (patrón) | n | ms p50 | ms p95 | consultas p50 | consultas p95 | idénticas (máx.) | Tope del guardián | ¿Sobre el tope? |
|---|---:|---:|---:|---:|---:|---:|---|---|
| `/p/[programa]/deals` | [n] | [n] | [n] | [n] | [n] | [n] | [n] | sí |
| `/p/[programa]/deals/[id]` | 114 | 623 | [n] | 81 | 92 | 17 | 51 | sí |
| `/p/[programa]/calls` | [n] | [n] | [n] | [n] | [n] | [n] | [n] | sí |
| `/p/[programa]/hub` | [n] | [n] | [n] | [n] | [n] | [n] | 20 a 63 según sección | sí |
| `/p/[programa]/students` | [n] | [n] | [n] | [n] | [n] | [n] | [n] | sí |
| `/mi-espacio` | 8 | 577 | [n] | 49 | 228 | 180 | 41 (closer) | sí |
| `/p/[programa]/leads/[id]` | 7 | 70 | 105 | 14 | 14 | 1 | 10 | sí |
| `/p/[programa]/leads` | [n] | [n] | [n] | [n] | [n] | [n] | [n] | sí |
| `/p/[programa]/programa` | [n] | [n] | [n] | [n] | [n] | [n] | [n] | sí |
| `/hub` (todos los programas) | [n] | [n] | [n] | [n] | [n] | [n] | 29 a 160 según sección | sí |
| `/` | 3 | 90 | 101 | 2 | 5 | 1 | 0 (`SIN_CONSULTAS`) | sí |
| `/ajustes/usuarios` | 3 | 47 | 68 | 10 | 14 | 4 | 7 | sí |
| `/ajustes` | 2 | 204 | 306 | 1 | 4 | 0 | 0 (`SIN_CONSULTAS`) | sí |
| `/nerd-stats` | 1 | 654 | 654 | 24 | 24 | 0 | 16 | sí |

**Lectura (solo lo medido).**
- **El tope del guardián no es comparable con esta tabla.** El guardián mide el cargador de la página con una siembra mínima
  (3 programas, rol closer o developer según la fila) y el medidor cuenta todas las consultas de la petición real: layout,
  sesión, menú, acciones `POST` y filas reales. Por eso las 14 rutas con tráfico aparecen sobre su tope y eso **no** prueba una
  regresión; tampoco prueba lo contrario. Hasta que alguien lo investigue, el criterio "ninguna sobre su tope" del ticket 445
  no se puede afirmar con esta evidencia ni negar. `/` y `/ajustes` (0 en el guardián, 1 a 5 aquí) dan una cota de lo que cuesta
  el marco de una petición.
- **`identicas > 0` en producción** (`/mi-espacio` 180, `/p/[programa]/hub` 73, `deals/[id]` 17) mientras el guardián exige 0.
  Es un hallazgo sin causa verificada: puede venir de una acción `POST`, de un rol que el guardián no siembra o de un camino que
  no cubre. `/mi-espacio` y `/hub` tienen 8 y 3 peticiones: cifras indicativas.
  **Causa (8-dic, reproducida en `dev:local`):** el re-render que sigue a una server action (`POST`) corría sin memoria por
  solicitud, porque la memoria se apagaba con la cabecera `next-action` y esa cabecera sigue puesta durante ese render. Medido:
  `/mi-espacio` tras una acción, 230 consultas con 181 idénticas; Hub del programa (Objetivos) 110 con 38; ficha de un deal 85
  con 11. Ahora decide solo `cache` de React (el cuerpo de la acción no recuerda; su re-render es otro render): 49, 67 y 74, con
  0 idénticas. Las pocas idénticas de un `GET` venían del layout y la página leyendo los programas visibles y el alcance por dos
  caminos, de la cortesía y los nombres de usuario leídos por dos funciones, y de la unión de las semanas de Pauta, que es el
  rango del periodo; también quedan en 0. El marco (`cargarDatosDelMarco`) entra al guardián en la fila de `/mi-espacio`.
- **Milisegundos contra el 17-nov (§13.8), tráfico y base distintos, n pequeña:** `deals/[id]` p50 [n] → 623 y p95
  [n] → [n]; `students` 304 → 162 y 574 → 494; `deals` 250 → 169 y 836 → 496; `calls` 283 → 114 y 544 → 199; Hub del
  programa [n] → 863 y [n] → [n]. La región `cle1` (4-dic, 471) explica parte; las consultas por ruta **no bajaron**
  (`deals/[id]` 77 → 81 en p50, `students` 14 → 18, `deals` 26 → 31). `programa` sí bajó (48 → 38).
- **No tuvieron tráfico en la ventana** el resto de las páginas del guardián (31 secciones y 12 sin consultas, §14.3): no se
  midieron en producción.
- **Sigue sin medirse:** JavaScript de primera carga (443) y el peso del prefetch en producción.
- Reproducir: el comando de `docs/agents/feedback-loops.md` (« Medir una pantalla en producción»), una vez por ventana.
