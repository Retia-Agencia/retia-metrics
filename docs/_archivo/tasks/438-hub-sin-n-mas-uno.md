---
id: 438
etapa: rendimiento
serves: "docs/estudio-rendimiento-y-conexion.md §13.3 (N+1 del Hub) · C-2 (docs/hub.md §8) · contrato de rendimiento"
depends: [437]
status: done  # 8-dic: cerrado en consultas por decisión de desarrollo; el p95 de Pauta (11,5 a 13,8 s, CPU del render y no consultas) pasó al 524
---

# 438 — El Hub consulta por conjunto, no por elemento

## Qué
Quitar los patrones "una consulta por cohorte, por closer, por semana, por campaña o por deal" del Hub (todos y por
programa) y de `/hub/reporte`. Después del 437 quedan las consultas con parámetros distintos: esas son este ticket.

## Por qué (medido el 14-nov, base local con 3 programas; estudio §13.3)
| Ruta | Consultas | N+1 |
|---|---:|---:|
| `/p/[programa]/hub?seccion=pauta` | [n] | [n] |
| `/hub?seccion=comercial` | 278 | 90 |
| `/hub` | 286 | 78 |
| `/hub?seccion=pauta` | [n] | [n] |
| `/hub?seccion=dinero` | 154 | 52 |
| `/p/[programa]/hub?seccion=comercial` | [n] | [n] |

Con varias personas abriendo Hub › Pauta a la vez, el servidor local tardó 18 s (0,7 s una sola): crece lineal porque
25.000 consultas hacen fila en el pool. En producción cada consulta suma además una ida y vuelta de red.

Firmas vistas en el registro (sentencia y veces por render):
- `select "deal_id","moneda",sum("monto") … from "abonos" where "deal_id" in ([monto])` ×18 y
  `select "id","valor_vendido_usd" from "deals" where "id" in ([monto])` ×18: `saldosDeDeals` (`lib/queries/saldo.ts`)
  llamada **con un deal a la vez** desde un bucle. La función ya acepta una lista.
- `select ("created_at" AT TIME ZONE 'America/Bogota')::date, count(*) from "calls" where program_id = [monto] …` ×12: una
  serie por closer o por tipo.
- `select null::text, … min(coalesce("users"."closer_id", …))` ×12 y la de comisión
  (`deals left join users … comision_porcentaje`) ×8 a ×10: una por closer o por cohorte.
- En el Hub de todos, `Promise.all(programas.map(async …))` en `app/(app)/hub/page.tsx`, `secciones.tsx`, `pauta.tsx`
  y `lib/queries/vista-todos.ts`, `escalera-todos.ts`: correcto por la frontera de programa (ADR 0043), pero cada
  programa repite el árbol entero de consultas.

## Archivos (mapa de dónde está el olor: `.map(async` con base adentro)
`app/(app)/p/[programa]/hub/page.tsx` (788 líneas) · `app/(app)/hub/page.tsx`, `secciones.tsx`, `pauta.tsx` ·
`app/(app)/hub/reporte/page.tsx` · `components/pauta/tabla-semanal.tsx` · `lib/queries/dashboard.ts`,
`vista-metrica.ts`, `metricas-con-filas.ts`, `vista-todos.ts`, `escalera-todos.ts`, `hechos/pauta-semanal.ts`,
`roas-de-pauta.ts`, `comision.ts`, `saldo.ts` · `tests/presupuesto-de-consultas.test.ts`.

## Cómo
Tres moldes, en este orden de preferencia:

**1. Pasar la lista entera a la función que ya la acepta.**

```ts
// antes: un viaje por deal
const saldos = await Promise.all(deals.map((d) => saldosDeDeals(db, [d.id])));
// después: un viaje
const saldos = await saldosDeDeals(db, deals.map((d) => d.id));
```

**2. Agrupar en SQL por la dimensión, en vez de una consulta por valor** (es el contrato C-2: una métrica es una
agregación sobre un hecho, agrupada por una lista blanca de dimensiones).

```ts
// antes: una serie por closer
const series = await Promise.all(closers.map((c) => serieDeLlamadas(db, programId, rango, c.id)));
// después: una consulta agrupada, repartida en memoria
const filas = await db
  .select({ closer: calls.closerUserId, dia: diaBogota(calls.createdAt), n: sql<number>`count(*)::int` })
  .from(calls)
  .where(and(eq(calls.programId, programId), vigente(calls), enRango(calls.createdAt, rango)))
  .groupBy(calls.closerUserId, diaBogota(calls.createdAt));
const porCloser = Map.groupBy(filas, (f) => f.closer);
```

El predicado (`vigente`, ancla de fecha, qué es una venta) sigue saliendo de su módulo (N1): cambia la forma de la
consulta, no la definición. Si la función por elemento tiene llamadores que sí necesitan un solo elemento, deja la
versión por conjunto como la de verdad y que la de un elemento la llame con una lista de uno.

**3. Varios programas: una consulta con `program_id in (…)` y `group by program_id`**, repartida por programa en
memoria. La frontera de programa se conserva porque **ninguna cifra cruza**: se agrupa por programa en SQL y cada
programa recibe solo sus filas. Aplica a conteos, caja y gasto del Hub de todos (ADR 0048). Las tasas siguen
calculándose por programa a partir de sus propios conteos.

No cambies qué muestra ninguna pantalla ni ninguna definición de `docs/metricas.md`.

## Guardián
- Topes nuevos en `tests/presupuesto-de-consultas.test.ts`, y la prueba de 3 contra 6 programas, cohortes y closers:
  el número de consultas de cada función del Hub **no crece** con el número de elementos.
- Paridad (N2): por cada función reescrita, un test compara la salida vieja contra la nueva sobre la misma siembra
  antes de borrar la vieja (N7: reemplazar es borrar).

## Done cuando
- [x] Topes, medidos con el 436 en `dev:local` y fijados en el test (pegar la tabla aquí):
      Hub › Pauta de un programa ≤ 60 consultas · las demás secciones del Hub ≤ 40 · Hub de todos ≤ 40 + 10 por
      programa. Si un tope no se alcanza, se escribe por qué y cuál consulta lo impide.
      (7-dic: tabla y porqué en «Avance 7-dic, cierre del Done»; el cargador de Pauta cumple, el resto no y dice por qué.)
- [x] ~~30 peticiones concurrentes a Hub › Pauta contra `next start` y la base local: p95 ≤ 3 s (hoy 18 s).~~
      Pasa al [524](./524-p95-de-pauta.md) (desarrollo, 8-dic). Medido el 7-dic: 11,5 a 13,8 s; el perfil de CPU mostró que la
      causa no son las consultas sino el render (43 % en crear formateadores de fecha), fuera del tema de este ticket.
- [x] Las cifras del Hub son idénticas antes y después (tests de paridad y comparación visual de un programa en
      `dev:local`, en claro y oscuro).
      (7-dic: Comercial idéntico; Pauta con dos diferencias que vienen del 523 y del 420, no del 438.)
- [x] `docs/metricas.md` sin cambios de definición; si cambió el nombre de una función citada ahí, se actualiza.
      (7-dic: la única función retirada, `ventanasAnterioresDeCohorte`, no se cita ahí.)
- [x] `/p/[programa]/hub` entra a `PAGINAS` en `tests/consultas-por-pagina.test.ts` (con cargador compartido) y `PENDIENTES_447` queda vacía; con eso el 447 pasa a `done`.
- [x] Typecheck, lint, tests del cambio, build; tracker y `status:` iguales.
      (7-dic: CI verde en los PR de los cuatro cortes, #181, #186, #189 y #191.)

## Nota para quien implementa
Es el ticket más grande del frente. Pártelo por sección (Pauta, Comercial, Dinero, Hoy, Todos) y entrega cada una con
su medición antes y después; no reescribas dos secciones en el mismo commit.

## Avance (17-nov, PR 31)
Hecho, con evidencia del CI:
- **Fase A.** El Hub de un programa lee por `lib/hub-programa/cargar-datos.ts` (`cargarDatosDelHubDelPrograma`); la página conserva el JSX, la guarda y los `Suspense`, y `SeccionPauta` sigue leyendo dentro de su componente. Las cuatro secciones entraron a `PAGINAS` con topes exactos medidos en el CI (3 programas sembrados): Hoy 66, Comercial 82, Pauta 22, Dinero 55. `PENDIENTES_447` quedó vacía.
- **Guardián de variedad.** `tests/consultas-por-pagina.test.ts` siembra closers, cohortes y campañas de más y exige el mismo número de consultas con 1 y con 4 (y 0 idénticas), y dice qué sentencias crecen. Se compara 1 contra 4 porque una página vacía salta ramas (listas sin filas no consultan): contra 0 daba +6 que no eran N+1.
- **B1 (Comercial).** `detallesDelComparativo` y el dinero por closer (`dineroPorCloserDelRango`) leen una vez para todos los closers y reparten en memoria por la identidad central de closer. Medido antes de B1: 82 consultas con 0 closers extra y 107 con 4 (+25, unas 6 por closer). Paridad celda a celda y dinero por closer en `tests/comparativo-por-conjunto.test.ts` (con anulado, otro programa, identidad histórica y dos monedas). `personasDeDeals` pasó a una lectura por solicitud y conjunto de ids (dos listas de evidencia pedían los mismos deals).

Falta (no marcado):
- Pauta: `components/pauta/tabla-semanal.tsx` y `lib/queries/hechos/pauta-semanal.ts` leen desde el componente, así que el guardián no los ve (el tope de Pauta 22 no incluye la tabla). Hay que llevar esa lectura a una función de `lib/` por conjunto (métricas × semanas) y meterla al cargador.
- `detallesPorCohorte` (Dinero) y los `listaDeMetrica` de evidencia.
- Hub de todos (`hub-todos.ts`, `vista-todos.ts`, `escalera-todos.ts`): una consulta con `program_id in (…)`.
- Topes del ticket (Pauta ≤ 60, demás ≤ 40, todos ≤ 40 + 10 por programa), p95 de 30 peticiones concurrentes y comparación visual: sin medir.
- `dineroDelRango` por closer sigue existiendo solo como referencia de la prueba de paridad (N7: borrar cuando el 438 cierre).

## Avance (7-dic, `438-pauta-semanal-por-conjunto`)
Hecho: `dineroDeConjuntosDeVentas` (`lib/queries/dinero-de-ventas.ts`) lee deals y saldos una vez para la unión de ids y suma cada conjunto en memoria con la misma función que `dineroDeVentas` (molde 1 y 2). `cargarPautaSemanal` (`lib/queries/hechos/pauta-semanal.ts`) la usa para todas sus columnas: antes eran 2 a 3 consultas por columna y por programa, ahora son 2 a 3 por programa. Paridad en `tests/dinero-de-ventas.test.ts` («varios conjuntos con una lectura»). El tope de `/hub?seccion=pauta` en `tests/consultas-por-pagina.test.ts` sigue en 145 hasta que el CI diga el número nuevo (no se corrió en local).

NO queda cumplido el «Done cuando». Por qué `/hub?seccion=pauta` sigue creciendo con los programas: `lib/hub-todos/cargar-datos.ts:102` llama `cargarPautaSemanal` una vez por programa, y por dentro cada programa lee con funciones que solo aceptan UN `programId`:
- el motor de hechos `agenda`, `envio` y `venta` (`lib/queries/hechos/*.ts`: `eq(calls.programId, …)`, `condicionDeSkuParaDeal(db, programId, …)`), usados por `agendasDePauta`, `envio.agrupar` y `leerTodasLasVentas`;
- por columna: `gastoConvertido` (`hechos/gasto.ts:111`), `costoPorAgendaDeVentana` (`lib/semaforo/costo-por-agenda.ts:364`), `cargarRoasDePauta` (`lib/queries/roas-de-pauta.ts:209`) y `showPorCitaDelRango` (`lib/queries/tasa-show-por-cita.ts:26`).
Un cargador con número fijo de consultas exige que cada una acepte `program_id in (…)` y agrupe por programa, respetando la frontera (cada programa con su rango, cohorte y corte). Es un trabajo por función con su paridad; el siguiente corte natural es `showPorCitaDelRango` y `gastoConvertido` (planas), luego el motor de hechos, y al final `cargarRoasDePauta` y el costo por agenda.

Otros `Promise.all(x.map(async …))` en `lib/hub-todos/cargar-datos.ts`: `:49` (el contexto de cada programa, una resolución por programa: no es molde 1) y `:119`, `:138`, `:146` (Comercial, Dinero y Objetivos llaman al cargador de un programa por programa). Ninguno pasa una lista a una función que ya la acepte, así que no se tocaron.

## Avance (7-dic, corte 1, `438-gasto-y-show-por-conjunto`)
Hecho:
- `unaVezPorElemento` (`lib/db/por-solicitud.ts`) lee un conjunto en una llamada y recuerda cada elemento con la clave de su versión de uno: quien lo pida suelto después no vuelve a la base.
- `gastoConvertidoDeRangos` (`lib/queries/hechos/gasto.ts`), `coberturaDeGastoDeRangos` (`lib/pauta/cobertura-de-gasto.ts`), `tasasDeRangos` (`lib/trm/consultar.ts`) y `showPorCitaDeRangos` (`lib/queries/tasa-show-por-cita.ts`) aceptan varios programas y rangos (molde 3: OR por programa con su rango unión, reparto en memoria por día). La versión de uno es el caso N=1, con la misma firma.
- `cargarPautaSemanal` las usa una vez para todas sus columnas; la TRM de la serie diaria sale de la del periodo.
- Paridad (conjunto = cada pedido solo): `tests/gasto-paridad.test.ts`, `tests/show-por-cita.test.ts`, `tests/por-solicitud.test.ts`.
- Foto de cifras contra la base local (342 combinaciones de programa, cohorte, rango, paso y «Por cuenta», más el Hub de todos en tres periodos): igual a `main`. Único cambio: el gasto crudo se lee ordenado por fecha e id, para que la suma en coma flotante no dependa del orden físico. Con más gasto en la base local (repetida el 7-dic en la tarde) ese orden mueve 620 valores en el último decimal (diferencia relativa menor a 1e-9); la pantalla redondea y muestra lo mismo.
- Recorrido en `dev:local` (`/hub?seccion=pauta` y `/p/<programa>/hub?seccion=pauta`, tres periodos): mismo texto antes y después.

Falta: motor de hechos multi programa y `cargarPautasSemanales` (corte 2), costo por agenda y ROAS por rangos (corte 3), contextos del Hub de todos por conjunto (corte 4) y el guardián del 445. El tope de `/hub?seccion=pauta` lo fija el CI de este PR.

## Avance (7-dic, corte 4, `438-contextos-por-conjunto`)
Hecho:
- `resolverContextosDeVista` (`lib/queries/vista-dashboard.ts`) resuelve el contexto de todos los programas del Hub de todos con lecturas que no crecen con los programas: cohorte activa (`cohortesActivasDeProgramas`, `lib/queries/cohortes.ts`), cohortes del Hub y vida de los programas sin cohorte (`cohortesDelHubDeProgramas`, `iniciosDeLaVidaDeProgramas`, `lib/queries/cohorte-del-hub.ts`) y las ventas de la activa, del closer y del filtro en una sentencia (`ventasDePedidos`, `UNION ALL` con el índice de cada pedido, `lib/queries/ventas-de-la-cohorte.ts`). `resolverContextoDeVista` es su caso de uno, con las mismas claves de memoria.
- La cohorte anterior sale de las cohortes ya leídas (`ventanasAnterioresEn`, `lib/queries/ventanas-de-cohortes.ts`) con el orden y el `lt` de la consulta que reemplaza; `ventanasAnterioresDeCohorte` se retiró.
- `contextosDelHubDeTodos` (`lib/hub-todos/cargar-datos.ts`) la llama una vez para todos los programas.
- Paridad y memoria: `tests/filtros-del-hub.test.ts` (programa sin cohortes, cohorte por definir, deal multi SKU, anulado, closer, otro `hoy` y cohorte de otro programa).
- Foto de cifras (342 combinaciones): igual al corte 1. Recorrido en `dev:local`, 14 URLs (Pauta, Comercial, Dinero y Objetivos de `/hub` y `/p/<programa>/hub`; periodo por defecto, fechas elegidas y «Desde el inicio»): mismo texto que `main`.

- Topes de `tests/consultas-por-pagina.test.ts` con tres programas, fijados con el CI: Comercial 160, Pauta 105, Dinero 126 y Objetivos 93 (diez menos cada una); `/p/[programa]/hub*` no cambia.

Falta: cortes 2 y 3 y el guardián del 445.

## Avance (7-dic, corte 2, `438-pautas-por-conjunto`)
Hecho:
- `cargarPautasSemanales(db, entradas)` (`lib/queries/hechos/pauta-semanal.ts`) lee la tabla de Pauta de todos los programas en una tanda; `cargarPautaSemanal` es su caso de uno, con la misma firma y la misma clave de memoria (el MCP no cambia). El Hub de todos la llama una vez (`lib/hub-todos/cargar-datos.ts`).
- Motor de hechos por conjunto: `agendasDePautaDeProgramas` y `agruparDeProgramas` (`agenda.ts`, `envio.ts`), `listarDeProgramas` (`venta.ts`, paginada por filas, nunca por programas) y `cuentasDeProgramas` (`gasto.ts`). Cada SQL es el OR del predicado de cada programa con su rango, SKU y cohorte, más `program_id` en el select; `repartirPorPrograma` (`consultar.ts`) separa las filas.
- Lo que solo existe con corte de pauta sigue por entrada: el corte solo vive en la página de un programa.
- Paridad (conjunto = cada programa solo): `tests/pauta-semanal.test.ts` (con `paso: "dia"` y «Por cuenta» en el mismo lote), `tests/agendas-una-pregunta.test.ts` y `tests/capa-hechos.test.ts`.
- Tope de `/hub?seccion=pauta` con tres programas, fijado con el CI: 105 a 87.
- Foto de cifras (342 combinaciones) de los cortes 4 y 2 juntos contra `main` (f1d3c38f): cero diferencias. Recorrido en `dev:local` del corte 2 sobre el corte 1: mismo texto que `main` de ese momento.

Falta: corte 3 (ROAS y costo por agenda de cada columna) y `escalaConProgramas: false` para `/hub?seccion=pauta`.

## Avance (7-dic, corte 3, `438-roas-y-costo-por-conjunto`)
Hecho:
- `cargarRoasDeRangos(db, pedidos)` (`lib/queries/roas-de-pauta.ts`) lee el ROAS de todas las columnas de Pauta sin corte en una tanda: envíos, parejas, deals y citas con el OR de cada programa y su rango, y el gasto con `cuentasDeProgramas`. `cargarRoasDePauta` es su caso de uno, con la misma clave de memoria. Con corte de pauta sigue por columna (`cargarRoasDePautaConCorte`): el corte solo vive en la página de un programa.
- `costoPorAgendaDeVentanas(db, pedidos)` (`lib/semaforo/costo-por-agenda.ts`) calcula el costo por agenda de todas las columnas en una tanda; cada pedido trae las agendas del CRM que `leerPautasSemanales` ya leyó (`lib/queries/hechos/pauta-semanal.ts`). `costoPorAgendaDeVentana` es su caso de uno y lee sus propias agendas.
- Orden fijo por registro en las lecturas del ROAS (envíos por id, parejas por id del parcial y del completo, deals y citas por id). Antes dependía del orden físico de la tabla, y con él el orden de las filas «por canal» y «por cuenta» cuando empatan. Decisión de desarrollo del 7-dic a las 18:54 (Bogotá): eligió «Fijo por registro» cuando se le preguntó qué orden quería para la tabla «por canal» (sesión del 438, transcript `896ee2fb-abd0-4545-9862-8a3c0b8268b4.jsonl`, líneas 6610 y 6611).
- Paridad (conjunto = cada columna sola): `tests/roas-de-pauta.test.ts` y `tests/gasto-paridad.test.ts` (con un programa sin pauta).
- `/hub?seccion=pauta` en `tests/consultas-por-pagina.test.ts`: `escalaConProgramas: false`, con seis programas lee lo mismo que con tres. Topes con tres programas, fijados con el CI: `/hub?seccion=pauta` de 87 a 29 (meta 70), `/p/[programa]/hub?seccion=pauta` de 22 a 20 (meta 60) y `/ajustes/salud` de 22 a 20.
- Foto de cifras (342 combinaciones) contra `main` (f1d3c38f): mismos valores; cambian el orden de las filas empatadas por canal y por cuenta (por el orden fijo) y el último decimal de algunas sumas en USD (otro orden de suma).
- Recorrido en `dev:local`, 12 URLs (Pauta de `/hub` y de `/p/<programa>/hub` con periodo por defecto, fechas elegidas, «Por cuenta» por día y calidad por canal; Comercial, Dinero y Objetivos de `/hub`; Objetivos de un programa): mismo texto que `main`, salvo el orden de las filas por canal de «Origen y calidad».

Falta para `done` (Done cuando):
- Topes contra la meta: Pauta ya la cumple (29 y 20). Con tres programas el Hub de todos lee Comercial 160, Dinero 126 y Objetivos 93 (meta 70, 40 más 10 por programa), y el Hub de un programa lee Comercial 63 y Dinero 54 (meta 40). Falta escribir, con el medidor del 436, qué consultas lo impiden.
- 30 peticiones concurrentes a Hub › Pauta contra `next start`: p95 sin medir.
- Comparación visual en claro y oscuro: el recorrido comparó el texto.

## Avance (7-dic, cierre del Done)
Medido sobre `main` c5c20672 (cortes 1 a 4) en la base local, usuario developer, host `retia438.localhost`. La base
es `retia_438`, copia de `retia_local` con las migraciones 0172 y 0173 aplicadas: sin ellas, `main` falla la consulta
del semáforo (`cuentas_publicitarias.sincronizada_ok_en`) en cada carga del Hub.

### 1. p95 con 30 peticiones: no cumple
Método del estudio §13.4 (`docs/estudio-rendimiento-y-conexion.md:449`): `next start` con el build de producción,
una petición de calentamiento, una sola y tres rondas de 30 a la vez. p95 por rango más cercano.

| Página | Sola | p95 con 30 (tres rondas) | Consultas (medidor, `next start`) |
|---|---:|---|---:|
| `/p/[programa]/hub?seccion=pauta` | 0,39 s | 11,8 · 12,5 · 12,7 s (una cuarta: 11,5 s) | 299 (N+1: 220) |
| `/hub?seccion=pauta` | 0,42 s | 12,8 · 13,8 · 13,2 s | 293 a 294 (N+1: 216) |

El 14-nov la de un programa daba 0,7 s sola, 18 s con 30 y 846 consultas. Bajó, pero la meta es 3 s.

Por qué no baja más: ya no es la base, es la CPU del servidor.
- Las 30 terminan juntas (p50 casi igual al p95): esperan su turno en un solo hilo, no en el pool.
- En la cuarta corrida (calentamiento, una sola y 30 a la vez) el proceso gastó 13,3 s de CPU en 12,4 s de reloj:
  un núcleo lleno. Cada render cuesta ~0,4 s de
  CPU y 30 × 0,4 s ≈ 12 s, lo que se mide.
- Pauta pesa 1,5 a 1,7 MB de HTML, de los que 1,0 a 1,2 MB son el payload de React Server Components. Comercial pesa
  0,18 a 0,21 MB y responde en 60 a 70 ms.
- Para un p95 de 3 s con 30 a la vez en un proceso, cada render debe costar 0,1 s de CPU o menos.

Lo que más pesa, inferido (sin perfil de CPU): `TablaSemanalDePauta` arma la evidencia de cada celda dentro de la
página, una `listaDelRango` por métrica y por columna (`components/pauta/tabla-semanal.tsx:128`), y la manda con el
HTML. Es la misma pieza que hace ~234 de las ~295 consultas (punto 3).

Siguiente paso, para decidir: (a) leer esa evidencia por conjunto, una `listaDeMetrica` por métrica para todas las
columnas (molde 1). Quita ~234 consultas, pero no asegura menos CPU. (b) Leer la evidencia de una celda cuando se
abre, no con la página: cambia cuándo se lee, no qué se muestra. (c) Cerrar el 438 en consultas y llevar el p95 a su
propio ticket. Antes de elegir conviene un perfil de CPU de un render de Pauta.

### 2. Claro y oscuro: Comercial idéntico, Pauta sin diferencias del 438
Antes: `main` f1d3c38f (con el corte 1) sobre `retia_local`. Después: `main` c5c20672 sobre `retia_438`. Las dos en
`next dev`. De cada elemento visible de `main` se guardó etiqueta, color, fondo, borde, relleno, trazo, tamaño y
peso de letra, ancho, alto y texto propio, y se compararon antes y después como multiconjunto.

| Página | Claro | Oscuro |
|---|---|---|
| `/hub?seccion=comercial` | idéntica (574 elementos) | idéntica |
| `/p/comunicarte-local/hub?seccion=comercial` | idéntica (491) | idéntica |
| `/hub?seccion=pauta` | 2 diferencias ([n]) | las mismas 2 |
| `/p/comunicarte-local/hub?seccion=pauta` | 2 diferencias ([n]) | las mismas 2 |

Las dos diferencias de Pauta vienen de otros tickets:
- Sale la alerta «La última sincronización con Meta falló» con su etiqueta «Problema»: el 523 (#194, `18fed5be`) la
  deja solo en el programa cuya cuenta falló. Por eso las cajas que la contienen bajan 25 px.
- El título oculto de la tabla (`sr-only`) dice «Paid» en vez de «Paid Media»: el 420 (#179, `efb706a7`), con
  `universoDelCorte` en `components/pauta/tabla-semanal.tsx:189`.

Cifras, gráfica y colores: iguales. El corte 1, que ya está en el «antes», se comparó contra el `main` previo en su
propio avance (foto de 342 combinaciones y recorrido).

### 3. Por qué cada tope sigue sobre la meta
Topes de `tests/consultas-por-pagina.test.ts:142-152` (el CI siembra tres programas y cuenta solo el cargador). En
`dev:local` se contó la página completa en el log de Postgres; la base local tiene 2 programas activos, así que la
meta del Hub de todos ahí es 60.

| Página | Tope del test | `dev:local` | Meta | Qué lo impide |
|---|---:|---:|---:|---|
| `/hub?seccion=pauta` | [n] | [n] | [n] | El cargador cumple. La página no: la tabla semanal lee dentro del componente (`components/pauta/tabla-semanal.tsx:118`, desde `components/hub/cuerpo-del-hub.tsx:289`), 7 consultas por columna × 29 columnas más saldos, ~234. Sin la tabla serían ~59. Crece con las columnas del periodo, no con los programas, y el guardián no la ve. |
| `/p/[programa]/hub?seccion=pauta` | [n] | [n] | [n] | Igual: ~234 de la tabla y ~65 el resto. |
| `/hub?seccion=comercial` | 160 | 118 | [n] | `lib/hub-todos/cargar-datos.ts:122` corre el cargador de un programa por programa: 12 fijas y 53 por programa. Esas lecturas aceptan un solo `programId`: `armarVistaDelDashboard` (`lib/queries/vista-dashboard.ts:288`, ~22), `detallesDelDashboard` (`lib/queries/vista-metrica.ts:219`, una consulta por cada una de sus 18 cifras), comparativo, embudo y escalera. |
| `/hub?seccion=dinero` | 126 | 95 | [n] | `cargar-datos.ts:141`: 13 fijas y ~41 por programa. Lo mismo que Comercial, más `detallesPorCohorte` (`lib/hub-programa/cargar-datos.ts:202`), una lectura por cohorte con ventas: el único N+1 que queda, pendiente desde el 17-nov. |
| `/hub?seccion=objetivos` | 93 | 86 | [n] | `cargar-datos.ts:149`: 13 fijas y ~36 por programa. Además `armarDatosDeObjetivos` (`lib/queries/objetivos.ts:51`) y `listaDelDia` (`lib/hub-programa/cargar-datos.ts:75`) leen el mismo periodo con otra clave de memoria: 9 formas de sentencia corren dos veces. |
| `/p/[programa]/hub?seccion=comercial` | [n] | [n] | [n] | Costo fijo por cifra, no N+1 (con 1 y con 4 closers cuesta lo mismo, lo vigila el guardián de variedad): las 18 cifras, la vista del periodo, comparativo, embudo comercial, escalera y 7 listas de evidencia. Bajarlo pide leer varias cifras en una consulta, un rediseño de `lib/queries/metricas-con-filas.ts` que este ticket no planteó. |
| `/p/[programa]/hub?seccion=dinero` | [n] | [n] | [n] | Lo mismo que Comercial, más `detallesPorCohorte`. |
| `/p/[programa]/hub?seccion=objetivos` | [n] | [n] | [n] | El test cumple. En `dev:local` suben la lectura doble de Objetivos (~9) y ramas con datos que el test no siembra. |

`dev:local` no coincide con el test por cuatro razones: la página completa suma sesión, menú, filtros y semáforo
(12 a 15 consultas); las listas vacías del test no consultan; el Hub de todos local tiene 2 programas y no 3; y el
test no ve la tabla semanal. El medidor del 436 en `next start` da lo mismo en Pauta (299 y 293 a 294). Los repartos
con «~» salen de la forma de la SQL y del código (la pila de `Promise.all` pierde el origen); los totales son exactos.

Falta para `done`: el p95 (punto 1).

## Cierre (8-dic)
El perfil de CPU de un render de Pauta (sesión del 438, 7-dic) mostró que el p95 no depende de las consultas: el 43 %
del hilo es crear un `Intl.DateTimeFormat` en cada llamada, y la evidencia de la tabla semanal pesa 72 ms de hilo. Desarrollo
eligió el 8-dic cerrar este ticket en consultas y llevar el p95 al [524](./524-p95-de-pauta.md), con dos pasos medidos:
formateadores reutilizados (11 a 5,7 s) y evidencia leída al abrir la celda (con los dos, 2,2 a 2,5 s).
