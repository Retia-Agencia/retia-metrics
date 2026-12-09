# Contrato de métricas y datos

> **Qué es.** Las reglas para agregar, cambiar, probar y retirar una métrica, una tabla o una columna, con el guardián que
> hace cumplir cada una. Es el par de `docs/mcp.md` §4 para la capa de datos. Nació en el ticket 385 (F6, 7-nov-2026), que
> es auditoría: este documento es **redactado, no implementado**. Marca con 🔒 lo que hoy hace cumplir un test de `tests/`,
> con 🟡 lo que **solo se propone** (el test no existe todavía) y con 👁 lo que queda en **revisión manual**, con su olor
> nombrado. Nada de lo marcado 🟡 está construido: lo construyen los hijos de F7 (§8 dice cuáles ya lo están).
> **Puesto al día el 12-nov-2026** (385 F6): cada 🔒 nombra su test, verificado en `tests/` ese día; lo que construyeron 394,
> 395, 397 y 403 pasó de 🟡 a 🔒, y en 🟡 quedó solo lo que sigue sin guardián.
>
> **Qué NO es.** No redefine ninguna cifra (eso es `docs/metricas.md`, único diccionario) ni sustituye al ADR 0115 (N1 a
> N9, la vara). Lo que esas reglas ya dicen se cita, no se copia.

## Resumen: dónde está la verdad y cómo se toca

**Regla única:** una cifra tiene UNA definición escrita, UNA función y UN guardián. Quien necesite la cifra importa la función;
nadie escribe su propio `count(` o `sum(` sobre filas de negocio. Una cifra que dos lugares calculan por separado es el bug.

**Dónde vive cada cosa (source of truth)**

| Qué | Dónde | Quién lo vigila |
|---|---|---|
| Qué significa una cifra (tabla, ancla, unidad, moneda, qué cuenta y qué no) | `docs/metricas.md` (único diccionario) | N8: el código manda sobre "qué hace hoy"; ADR vigente sobre "qué debería". 🔒 `tests/registro-de-metricas.test.ts` (registro contra diccionario, trinquete en 0, 403) |
| Cómo se llama (nombre de negocio) | `docs/overview.md` §11 | 🔒 `hub-vocabulario-guardian` (solo jerga en el Hub); 🔒 `rotulos-sinonimos-guardian` (ningún sinónimo nuevo en ninguna superficie) |
| **La consulta que la calcula** | `lib/queries/`: un módulo por **hecho** en `lib/queries/hechos/` (envío, agenda, cita, venta, abono, gasto) y por concepto transversal (`vigente.ts`, `saldo.ts`, `metricas-filtros.ts`, `hechos/fechas.ts`, `lib/dias-habiles.ts`, `lib/pauta/convertir-gasto.ts`). La tabla "Conceptos" de `metricas.md` §0 dice qué módulo es el canónico de cada concepto | guardianes 🔒 por concepto (§1 paso 4) |
| La lista detrás de la cifra | la misma consulta sin agrupar (`metricas-con-filas.ts`) | 🔒 `metricas-con-filas.test.ts` |
| Qué se decidió y por qué | `docs/adr/` (vigente > ticket > documento de reunión) | revisión + N8 |
| Forma de los datos | `lib/db/schema.ts` y migraciones (la base garantiza con `NOT NULL`, `CHECK`, únicos) | 🔒 `modelo-crm-indices`, `migraciones` |
| Fichas estructuradas de cada concepto (unidad, ancla, moneda, dimensiones, función, cobertura) | **`lib/metricas/registro.ts`** (ADR 0120, `docs/_archivo/diseno-registro-de-metricas.md`); lo que falta migrar está en `lib/metricas/pendientes.ts`; el bloque de `docs/metricas.md` §3.0 se genera con `npm run docs:metricas` | 🔒 `registro-de-metricas.test.ts`. Lo leen la Cifra (`lib/metricas/cifra.ts`, `lib/metricas/ficha.ts`) y la salida del MCP (`lib/mcp/salidas/campos.ts`); 🟡 el mensaje de WhatsApp todavía no lo lee, y ningún test exige que una superficie lo consuma |

**Cómo se amplía o modifica** (cada flujo detallado abajo)

- **Métrica nueva** → §1: glosario → fila en el diccionario → hecho y función única → (registro) → paridad → lista → superficies.
- **Fórmula distinta** → §2: ADR, diccionario, vocabulario, dorados y tests **en el mismo commit**.
- **Tabla o columna** → §3: justificación, `CHECK`, `vigente()`, programa, `EXPLAIN`, rastro; migra la sesión principal.
- **Probar** → §4: paridad entre funciones reales sobre base sembrada. **Retirar** → §5: reemplazar es borrar.

**Antes de escribir una consulta nueva:** busca el hecho en `lib/queries/hechos/` y el concepto en `metricas.md` §0. Si existe,
impórtala o extiéndela con una dimensión de su lista blanca. Si no existe, se crea **ahí**, con su fila en el diccionario, nunca
dentro de una pantalla, de `lib/mcp/` o de un script.

## 0. Estado de este documento (leer primero)

- **Decisiones de Mani del 7-nov** (ticket 385 §4, no se reabren): (1) **registro tipado de métricas en código** como fuente
  de verdad, con test de que `docs/metricas.md` no diverge; (2) **números dorados como test sobre una base sembrada
  determinista**, no sobre producción; (3) **tablas de hechos primero**; (4) **cifras antes de F4** (353, 354 y lo que queda
  del 351), **forma después de F5** (358 a 361).
- **El registro tipado (F4) está completo** (ADR 0120, ticket 403): toda clave del vocabulario tiene ficha en
  `lib/metricas/registro.ts`; `PENDIENTES_DE_REGISTRO` está vacío y `TOPE_DE_PENDIENTES` es 0 (`lib/metricas/pendientes.ts`),
  así que una clave nueva sin ficha rompe `tests/registro-de-metricas.test.ts`. (Hasta el 10-nov era un esqueleto de cinco
  conceptos y 35 pendientes.)
- **Los números dorados de F0** (`docs/_archivo/auditoria-datos-2026-11/f0-linea-base.md`) son una foto de producción del 7-nov, útil
  para comparar fases. **No** son el test de regresión: F2 midió que 7 de los 11 casos adversariales no existen en
  producción (`f2-paridad.md` §3), así que el test se escribe sobre datos sembrados (§4).
- Hallazgos que motivan reglas, por id: F1 (`f1-inventario.md`, H-01 a H-18), F2 (`f2-paridad.md`, F2-01 a F2-07), F3
  (`f3-modelo-de-datos.md`, F3-01 a F3-19).

## 1. Agregar una métrica

Orden obligatorio. Cada paso dice qué falla si se omite.

| # | Paso | Guardián |
|---|---|---|
| 1 | **Nombre de negocio** nuevo en el glosario de `docs/overview.md` §11. Un nombre por concepto; si el universo difiere de una cifra vecina, **el nombre lo dice** (caso F2-01: "Ventas" y "% de cierre" medían universos distintos con rótulo casi igual). | 🔒 `tests/hub-vocabulario-guardian.test.ts` (solo jerga visible en el Hub). 🔒 `tests/rotulos-sinonimos-guardian.test.ts`: por concepto, los rótulos que conviven hoy (H-09, H-10, H-11: "Show", "Realizadas", "Asistencia"; "Recaudado", "Caja", "Entró a caja") son una lista nombrada que F5 reduce, y un sinónimo nuevo rompe. No sabe cuál es el canónico: eso lo fija el glosario de F5. Olor 👁: dos rótulos distintos con la misma función detrás que el guardián no conoce. |
| 2 | **Fila completa en `docs/metricas.md`**: de qué tabla sale, qué cuenta y qué no, **unidad** (persona, deal o cita), **ancla de fecha**, moneda, vigencia, dimensiones que admite y las que **no** (con la razón), cobertura. Una métrica nueva entra aquí antes de llegar a una pantalla. | 🔒 `tests/registro-de-metricas.test.ts` para todos los conceptos (la fila de prosa existe, cita la función y coincide en sumar entre programas); el trinquete de `lib/metricas/pendientes.ts` está en 0. Olor 👁: métrica visible sin clave en el vocabulario (y por tanto sin ficha) (F1 §3 "Métricas sin definición", categoría D). |
| 3 | **Un hecho de origen** de `lib/queries/hechos/` (envío, agenda, cita, venta, abono, gasto). La métrica es una agregación sobre el hecho, con una **lista blanca de dimensiones**; la lista detrás de la cifra es la misma consulta sin agregar (C-2, `docs/_archivo/hub.md` §8). | 🔒 `tests/metricas-con-filas.test.ts` (cifra contra todas las páginas de su lista). 👁 olor: una consulta suelta para una métrica, o filtrar en memoria lo que puede filtrar la base. |
| 4 | **UNA función (SQL) y su gemela TS**, en el módulo que la tabla "Conceptos" de `docs/metricas.md` §0 nombra para ese concepto. Nadie reescribe el predicado (N1). | 🔒 por concepto donde existe: `tests/venta-una-definicion.test.ts` (venta), `tests/vigencia-centralizada.test.ts` (vigente), `tests/saldo-centralizado.test.ts` (dinero), la regla de lint en `eslint.config.mjs` (`AT TIME ZONE` solo en `hechos/fechas.ts`), la regla de lint en `eslint.config.mjs` (calendario solo en `lib/dias-habiles.ts`), `tests/closer-identidad.test.ts`. 🔒 también `tests/lead-y-registro-guardian.test.ts` (lead y registro, H-04), `tests/sin-utm-guardian.test.ts` ("sin UTM", H-17) y el guardián de `tests/agendas-una-pregunta.test.ts` (el filtro de área de las agendas en un solo módulo, H-02), los tres del 403. 🟡 los conceptos que siguen sin guardián: show/ocurrió (H-15) y cita sin resultado (H-07); `tests/show-por-cita.test.ts` y `tests/sin-resultado-compartido.test.ts` prueban escenarios y paridad, no impiden una segunda fórmula. |
| 5 | **Entrada en el registro tipado** (nombre de negocio, tipo simple/razón/derivada, hecho, dimensiones permitidas, ancla, unidad, moneda, vigencia, cobertura, función y gemela). Una **razón** se define como numerador y denominador que ya son métricas del registro. | 🔒 `tests/registro-de-metricas.test.ts`: cada clave del vocabulario está registrada o pendiente, la forma de la ficha es coherente, la función existe y tiene llamador fuera de `tests/`, §3.0 está al día y el nombre está en `overview.md` §11. Se registra con `docs/_archivo/diseno-registro-de-metricas.md` §5. 35 de 40 claves siguen pendientes. |
| 6 | **Programa como frontera.** Una tasa, meta, costo o ROAS **no compila** en la vista "todos los programas"; solo se suman conteos, caja USD y gasto. | 🔒 el tipo de `lib/queries/agregado-programas` (ADR 0048). 🔒 `tests/matriz-hechos-dimensiones-guardian.test.ts`: la rejilla hechos × dimensiones (§7.2) contra las listas blancas de `hechos/`, y ningún hecho admite el programa como dimensión. |
| 7 | **Vigencia.** Toda lectura de `calls`, `deals`, `abonos`, `deal_actividades` pasa por `vigente()` o `incluyendoAnulados()`. | 🔒 `tests/vigencia-centralizada.test.ts`. |
| 8 | **Moneda a la vista**, sin conversión silenciosa; formato solo por `lib/format.ts`. | 🔒 `tests/format.test.ts`, `tests/gasto-paridad.test.ts` (gasto convertido). 🔒 `tests/moneda-check.test.ts` (395, ADR 0124): la base rechaza una moneda fuera de COP y USD, el saldo con un abono en COP da `null` con su razón y el gasto COP más USD del mismo día suma con la TRM o dice que no puede. |
| 9 | **Cobertura (N3).** Toda razón devuelve qué parte del universo no pudo calcular; la pantalla dice "parcial" o "—", nunca una razón con medio dato. Hoy solo ROAS y costo por agenda usan `RazonConCobertura` (H-13). | 🔒 `tests/cobertura.test.ts` para el tipo. 🔒 `tests/razon-con-cobertura-guardian.test.ts`: una razón nueva con número pelado rompe; las de hoy son una lista nombrada con ticket (353 y F4). Hoy tres formas conviven (H-13). |
| 10 | **Paridad probada** con el caso que haría divergir dos implementaciones (§4). | 🔒 un test comparativo por concepto donde existe; 🟡 por métrica nueva, lo exige la revisión de este contrato (el registro no lo comprueba). |
| 11 | **Lista detrás de la cifra** y `urlDeLista` con `origen`. | 🔒 `tests/metricas-con-filas.test.ts`, `tests/volver-de-listas.test.ts`. |
| 12 | **Superficies que la exponen**: pantalla, MCP, WhatsApp, CSV, gráfica. Cada una importa la función; ninguna agrega por su cuenta. La del MCP se escribe con `docs/mcp.md` §5. | 🔒 `tests/mcp-guardian.test.ts` (sin SQL en `lib/mcp/`), la regla de lint en `eslint.config.mjs`, `tests/semaforo-endpoint.test.ts`. 👁 olor: `count(`, `sum(` o reducciones sobre filas de negocio fuera de los módulos del diccionario (F1 método (b)). |
| 13 | **Toda fecha de negocio sale de Bogotá**: `hoyEnBogota()` y `parsearFecha`; un `Date` nunca va interpolado en una plantilla `sql`. | 🔒 la regla de lint en `eslint.config.mjs`, `tests/fecha-cruda-guardian.test.ts`. |

## 2. Cambiar una fórmula (N8)

Una enmienda se reescribe **en el mismo commit**, o no se hace (ADR 0115 N8; sobre qué hace el código manda el código, sobre
qué debería hacer manda ADR vigente > ticket > documento de reunión):

1. El **ADR** vigente: título **e** índice (`docs/adr/README.md`). Si no hay ADR que la cubra, uno nuevo con el siguiente número libre.
2. La **fila de `docs/metricas.md`** y, si cambia el significado, `docs/overview.md` §11 (vocabulario).
3. La **entrada del registro** (`lib/metricas/registro.ts`; 🔒 `tests/registro-de-metricas.test.ts`).
4. Los **números dorados** (§4) que la cifra toca, con el motivo del cambio en el mensaje del commit.
5. Los **tests** de paridad y de la lista detrás de la cifra.
6. Cualquier **superficie** que repita el texto de la definición (MCP, WhatsApp).

Guardián: 🟡 propuesto: un test que compare el título del ADR citado por la fila con el título del ADR (hoy 👁; olor: una
fila de `metricas.md` que cita un ADR cuyo título ya no dice lo que ella dice).

**El histórico.** Las cifras se calculan al leer desde los hechos, no se guardan; cambiar la fórmula **reclasifica hacia atrás**
(como `resolverCanal`, ADR 0087, que deriva el área al leer). Eso es lo deseado salvo para dos cosas, que **se congelan al
escribir**: la comisión (porcentaje congelado en la venta) y todo lo que ya es un hecho escrito. Una fórmula que necesite un
valor que no se guardó **no se retro-calcula inventando**: se declara cobertura parcial desde la fecha en que el dato existe
(N3; caso real: el gasto de Meta empieza el 1-oct y los deals el 6-oct, `f3` §0). 🔒 "regla de la fecha ancla": toda métrica
nombra su ancla en el registro, porque `anclaDeFecha` es un campo obligatorio de la ficha (`lib/metricas/registro.ts`, lo
exige el compilador); cambiarla es cambiar la fórmula y sigue este mismo paso. Fuente: ticket 385 F6 punto 2 y
ADR 0115; la regla del histórico es lectura del diseño actual, **sin fuente verificada** de que se haya decidido por escrito.

## 3. Agregar una tabla o una columna

Antes de proponerla, **busca qué quitar** (ADR 0077). Un catálogo existe solo si el código decide con su valor o una métrica lo
agrupa (ADR 0012). Checklist:

1. **Forma normal justificada.** 1FN (sin jsonb ni arreglos donde debería haber filas), 2FN/3FN (cada atributo depende de la
   llave). La justificación va en la migración y en `docs/structure.md`.
2. **`NOT NULL` y `CHECK` donde un nulo significa "no sé" y rompe una métrica (N6: se exige al escribir, no se parcha al leer).**
   Caso F3-02: `calls.resultado` es `NOT NULL DEFAULT 'agendada'`, y "agendada" y "no sé qué pasó" son el mismo valor; 730 citas
   pasadas siguen así. Una columna cuyo valor por defecto es también el valor "sin dato" es el olor. Moneda: `CHECK` sobre el
   conjunto de monedas (F3-12: seis tablas con moneda en texto libre).
3. **`vigente()`** si el registro se anula, con quién, cuándo y por qué.
4. **Programa como frontera:** la columna `program_id` y, para un hijo de una tabla con programa, una **FK compuesta
   `(padre_id, program_id)`** (propuesta F3-03: hoy la garantía vive solo en el código; 0 filas divergen, pero nada lo impide).
5. **Índice justificado con `EXPLAIN` a 10× el volumen de hoy** (C-2). Un índice con 0 usos en `pg_stat_user_indexes` es muerto
   (F3-04: `calls_cohorte_closer_idx`).
6. **Rastro en `change_log`** por `crearConRastro`/`editarConRastro` y `textoDeBitacora`; toda columna con rastro se clasifica
   en `lib/deshacer/registro.ts`.
7. **Qué métricas toca**, listadas en el ticket y en `docs/metricas.md`.
8. **Denormalización: solo con justificación escrita** que responda tres preguntas: ¿qué se rompe si se quita?, ¿qué garantiza
   que no diverge de su fuente?, ¿tiene test que compare la copia con su fuente? Las existentes están en `f3` §2.1 (por ejemplo
   `lead_contactos.program_id`, el resumen del lead, `deals.etapa` con su historial). Un `text` copiado donde existe una FK
   (`closer_id` frente a `owner_user_id`, ADR 0030) se resuelve por `lib/closers/identidad.ts`, nunca por comparación cruda.
9. **Migración:** `SET lock_timeout = '5s'` si hay DDL sobre tabla caliente; el SQL de `drizzle-kit generate` se **lee** antes
   de aplicar; si quita columnas, primero se despliega el código sin ellas; **la genera y aplica la sesión principal**, no un
   subagente (AGENTS.md).

| Garantía | Guardián |
|---|---|
| Índices únicos de dedup y de cupo del deal | 🔒 `tests/modelo-crm-indices.test.ts` |
| Migraciones aplican limpias y una sola escritura de datos por script | 🔒 `tests/migraciones.test.ts`, la regla de lint en `eslint.config.mjs` |
| Toda escritura del CRM deja rastro | 🔒 `tests/rastro-operativo.test.ts`, `tests/bitacora-jsonb.test.ts`, `tests/texto-de-bitacora.test.ts` |
| Fila de catálogo se borra solo si no se usó | 🔒 `tests/catalogo.test.ts` |
| Ningún programa escrito en el código | 🔒 `tests/contrato-extension.test.ts` |
| Cada tabla/columna nueva tiene su justificación, su `CHECK` y sus lectores | 👁 revisión de la migración. Olor: columna sin lector a los 30 días, texto libre donde hay conjunto cerrado, copia sin test contra su fuente. 🔒 `tests/columnas-sin-lector-guardian.test.ts`: una columna de las tablas de hechos sin lector fuera de `schema.ts` debe estar en una lista nombrada (F3-04, F3-06, F3-13, F3-14, F3-16). Heurístico: para nombres genéricos solo ve `tabla.campo`; es alarma para lo nuevo, no prueba de muerte. |
| Garantía de programa entre tabla hija y padre | 🔒 FK compuestas `(x_id, program_id)` y `programs` con `restrict` (F3-03, 394, ADR 0125): `tests/programa-garantizado.test.ts`. |

## 4. Cómo se prueba una cifra

1. **Base sembrada determinista, no producción.** Los números dorados de F0 se **regeneran** sobre un conjunto de datos
   fabricado a mano y versionado, que incluye los casos que producción no tiene (F2 §3): venta que pasa de Abonado a Cierre
   Perdido, venta sin cohorte, sin valor vendido, cortesía, abono en otra moneda y devolución, rango que cruza
   cohortes, cohorte cerrada sin `fechaInicioVentas`, anuladas, venta entre las 7 p. m. y la medianoche de Bogotá, mismo correo
   en dos programas. Las bases de los tests ya son PGlite con todas las migraciones (`tests/helpers/base-de-prueba.ts`, ADR 0020).
   🔒 Construido (hija A del 385): la semilla es `tests/helpers/semilla-dorada.ts` (dos programas, cuatro cohortes, 13 deals,
   fechas absolutas, sin `now()`; nunca toca producción) y los dorados son `tests/numeros-dorados.test.ts`: Hub Comercial y
   Dinero, Metas y cohorte, Students y MCP (`resumen_del_hub` y `consultar_metrica`) sobre tres periodos fijos (mes cerrado,
   mes en curso, 14 días que cruzan mes y cohorte), con valores escritos a mano y el escalón conteo y luego claves de deal.
   **Los esperados no se regeneran**: se editan a mano en el mismo commit que cambia una fórmula o la semilla (N8). 🔒 Ampliados por el 403
   sobre la misma semilla: `tests/numeros-dorados-pauta.test.ts` (las filas de la tabla semanal de Pauta, agendas y
   asistencia incluidas; gasto, ROAS, el costo por agenda del semáforo y el CSV) y `tests/lead-y-registro-paridad.test.ts`
   (leads y registros). 🟡 Todavía fuera: llamadas, shows y citas sin resultado del Hub Comercial (fuera de Pauta) y el
   mensaje del semáforo de WhatsApp entero. La foto de producción de F0 sigue siendo solo comparación entre fases, no se corre en CI.
2. **Paridad entre superficies = un test que invoca las dos funciones reales con la misma base y compara.** Es el patrón de
   `saldo-centralizado` (ADR 0024) y de N2. Escalón (de `audit_helper`, §7.4): primero el **conteo**; solo si difiere, la **lista
   de ids** que sobran y faltan, para que el fallo diga qué filas explican la diferencia y no solo "17 distinto de 11".
3. **El caso adversarial se escribe como fixture antes que el arreglo** (regresión de un error ya visto).
4. **No se prueban agregaciones triviales por separado**; sí cada borde que haga divergir dos implementaciones correctas
   (anulados, 7 p. m. a medianoche, cohorte, moneda).
5. **Reconciliación contra producción = auditoría puntual (F2), no test de CI:** un `SELECT` independiente que no importe nada
   de `lib/queries/`, solo lectura, con ids opacos, mirando el ref de la connection string (`hfqmiyiuyqapdsbywrag`).
6. **Un test de paridad solo caza la divergencia que su fixture contiene.** La defensa es acumular cada divergencia hallada
   como fixture. Y una función de `lib/` que nadie llama puede estar mal desde el día que se escribió: antes de darla por
   probada, `grep` de sus llamadores (AGENTS.md, recorrido del 20-sep).
7. **La suite completa no se corre en local**: la valida el CI de cada push y el checkpoint (AGENTS.md "Feedback loops").

Guardianes: 🔒 `tests/gasto-paridad.test.ts`, `tests/tasas-del-grupo.test.ts`, `tests/series-alineadas.test.ts`,
`tests/preguntas-disponibles-paridad.test.ts`, `tests/mcp-metricas.test.ts` (MCP contra pantalla).

## 5. Cómo se retira algo

**Reemplazar es borrar** (N7). Al introducir la función canónica, el mismo cambio borra las vecinas.

1. **Cada función que cita el diccionario tiene un llamador fuera de `tests/`.** Una que solo llama un test está muerta y no
   cuenta como cobertura. (F1 categoría E.)
2. Primero se **cambia a los llamadores**, luego se borra la función, el export, su fila en el diccionario y su test.
3. Columna o tabla muerta: se cuentan las **lecturas** en `lib/`, `app/`, `components/` y `scripts/` (conteo en el ticket);
   **0 lecturas y 0 filas pobladas** se elimina; con referencias solo se desactiva (ADR 0026). Ejemplos con conteo en F3:
   `sync_runs` (F3-15), `canales` (F3-16), columnas de `leads` (F3-06), `estados_llegada` (migración 0059).
4. Un campo de **salida** (MCP, endpoint del semáforo) que se quita o renombra, o cuyo unidad o moneda cambia, es un **cambio que
   rompe** y exige enmienda y números dorados (§2). Separar así forma de contenido sigue a dbt (§7.3).
5. Una pantalla que se retira deja un `redirect` temporal solo si hay enlaces vivos; el `redirect` también se retira cuando
   no quedan.

Guardianes: 🔒 `tests/vigencia-centralizada.test.ts` (nadie vuelve a leer lo retirado sin decidir), `tests/ingesta-estado.test.ts`
(nadie vuelve a leer `estadosLlegada`), `tests/contrato-extension.test.ts`, 🔒 `tests/diccionario-llamadores-guardian.test.ts` (toda función o constante citada en
`docs/metricas.md` existe y tiene llamador fuera de `tests/`; las de hoy son una lista nombrada que retira el 361/353). Olor 👁:
función exportada de `lib/queries/` con un solo llamador en `tests/` que el diccionario no cita.

## 6. Dónde vive este contrato

- **Este documento**, enlazado desde `AGENTS.md` junto a `docs/mcp.md`.
- **Definiciones:** `docs/metricas.md` (única). **Vocabulario:** `docs/overview.md` §11. **Decisiones:** `docs/adr/`.
- **Registro tipado** (F4, ADR 0120): `lib/metricas/registro.ts`, del que se verifica el diccionario
  (🔒 `tests/registro-de-metricas.test.ts`). Sobre qué hace hoy una cifra manda el código; sobre qué debería, el ADR (N8).
- **Guardianes en `tests/`:** los marcados 🔒 arriba existen hoy. **Los 🟡 solo se proponen:** no se implementan en 385. Los
  👁 se revisan al revisar el cambio, con el olor nombrado.
- **Revisión:** la hace otra sesión o modelo distinto del que escribió el código, contra el "Done cuando" del ticket y este contrato.

## 7. Investigación previa, con fuentes verificadas

Detalle y límites en `docs/_archivo/auditoria-datos-2026-11/f6-investigacion.md` (7-nov-2026, cada URL abierta ese día). Aquí solo lo que
fundamenta una regla. Lo no abierto o no dicho por la página queda **sin fuente verificada**.

1. **Registro de métricas como código, sin instalar su motor.** MetricFlow define cada métrica una vez en YAML versionado en
   git, con `name`, `type`, `filter` y `agg_time_dimension` (el ancla de fecha); el grano se elige al consultar:
   https://docs.getdbt.com/docs/build/about-metricflow y https://docs.getdbt.com/docs/build/metrics-overview. Cube (medidas,
   dimensiones, vistas como fachada): https://docs.cube.dev/docs/data-modeling/overview. LookML:
   https://docs.cloud.google.com/looker/docs/lookml-terms-and-concepts. **Se toma la anatomía, no el motor**: dbt exigiría un
   proyecto y un segundo lenguaje de modelado (Postgres solo con "dbt v1 only"; la especificación nueva pide dbt 1.12), y Cube
   sería un servicio aparte que duplicaría roles, alcance y frontera de programa (ADR 0006, 0048). Si el Semantic Layer exige
   plan de pago: **sin fuente verificada**. Bases y preagregaciones de Cube: **sin fuente verificada**.
2. **Dimensiones conformes y matriz de bus (Kimball).** Dimensiones definidas una vez y reutilizadas en todos los hechos:
   https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/conformed-dimension/;
   matriz procesos × dimensiones:
   https://www.kimballgroup.com/data-warehouse-business-intelligence-resources/kimball-techniques/dimensional-modeling-techniques/enterprise-data-warehouse-bus-matrix/.
   Se adopta como **tabla hechos × dimensiones en `docs/metricas.md`** con test contra las listas blancas de `lib/queries/hechos/`
   (🔒 `matriz-hechos-dimensiones-guardian`, con la tabla viviendo en el test hasta que el registro de F4 la absorba). El programa es la excepción propia del repo (frontera, no dimensión que se suma): **sin fuente verificada** de que
   Kimball trate ese caso; es decisión del repo. No se adopta el modelo estrella.
3. **Contratos de datos.** Forma frente a contenido; los cambios que rompen son quitar una columna, cambiar un tipo o quitar una
   restricción: https://docs.getdbt.com/docs/mesh/govern/model-contracts. ODCS fija los campos de un contrato (esquema,
   calidad, SLA, equipo): https://bitol-io.github.io/open-data-contract-standard/latest/ (versión y mantenedor vigentes:
   **sin fuente verificada**). `datacontract-cli` valida contra datos: https://github.com/datacontract/datacontract-cli
   (contenido de datacontract.com: **sin fuente verificada**). Se toma el **vocabulario** (dueño, esquema, calidad, frescura)
   para la ficha de cada métrica; **no** el YAML ni la CLI, que serían una dependencia Python sin consumidor externo. Se reevalúa
   si aparece uno estable. En este repo la forma ya la dan la base (`NOT NULL`, `CHECK`, únicos) y el `outputSchema` zod
   `.strict()`.
4. **Pruebas.** Las unitarias de dbt validan lógica con entradas estáticas, sirven para fechas, `case`, bugs ya reportados y
   casos que aún no existen en los datos, y no para agregaciones simples: https://docs.getdbt.com/docs/build/unit-tests.
   `audit_helper` compara dos salidas (conteo de filas, luego fila a fila): https://github.com/dbt-labs/dbt-audit-helper (su
   README marca `compare_queries` y `compare_relations` como "legacy"). El cierre de `data-diff` de Datafold es un resultado de
   búsqueda no abierto: **sin fuente verificada**. Cualquier cifra de rendimiento a esta escala: sin fuente, se mide con
   `EXPLAIN` (C-2).

**Descartado a esta escala:** dbt + MetricFlow, Cube, Looker, Malloy (https://docs.malloydata.dev/documentation/, descrito como
trabajo en progreso), `datacontract-cli`, YAML ODCS, Datafold y el modelo estrella físico. Razones en `f6-investigacion.md` §6.
Un contrato que no se puede hacer cumplir con un test es una creencia (AGENTS.md): por eso cada regla de arriba trae su guardián o
su olor.

## 8. Guardianes: construidos y pendientes

**Construidos (hija C del 385, 7-nov, `de0ab92f`; cada uno con excepciones nombradas y sin excepciones zombi, mordido en los dos sentidos):**

- 🔒 **Rótulos** (`rotulos-sinonimos-guardian`): desde el 397, solo el nombre canónico de cada concepto (H-09, H-10, H-11).
- 🔒 **Matriz hechos × dimensiones** (`matriz-hechos-dimensiones-guardian`, §7.2).
- 🔒 **Toda razón declara su cobertura** (`razon-con-cobertura-guardian`, H-13): las razones sin cobertura son una lista nombrada con su ticket (26 el 7-nov, 14 el 12-nov).
- 🔒 **Funciones del diccionario con llamador** (`diccionario-llamadores-guardian`, N7, F1 H-29).
- 🔒 **Columnas sin lector** (`columnas-sin-lector-guardian`, F3-04, F3-06, F3-13, F3-14, F3-16).

**Construidos después (hijos de F7):** 🔒 registro contra diccionario con el trinquete en 0 (`registro-de-metricas`, ADR 0120,
403); 🔒 lead y registro, "sin UTM" y el filtro de área de las agendas (`lead-y-registro-guardian`, `sin-utm-guardian`,
`agendas-una-pregunta`, 403); 🔒 dorados de Pauta y de leads y registros (`numeros-dorados-pauta`, `lead-y-registro-paridad`,
403); 🔒 show/ocurrió y cita sin resultado (`tests/show-y-sin-resultado-guardian.test.ts`, 390); 🔒 dorados de Comercial
(`tests/numeros-dorados-comercial.test.ts`, 390); 🔒 moneda (`moneda-check`, 395); 🔒 programa garantizado por la base (`programa-garantizado`, 394).

**Rendimiento (17-nov; el estudio los proponía, hoy existen):** 🔒 conexión por el pooler (`conexion-pooler`, 435, Postgres real en el CI) y un solo pool (regla de ESLint que reemplazó a `tests/base-portable.test.ts`); 🔒 tiempos máximos (`tiempo-maximo-guardian`, 440); 🔒 cada página con su tope exacto de consultas, 0 idénticas y sin crecer con las filas, con los programas (salvo `escalaConProgramas`) ni, en el Hub de un programa, con closers, cohortes y campañas (`consultas-por-pagina`, 437, 447, 438); 🔒 una lectura por solicitud con claves honestas (`por-solicitud`, 437); 🔒 presupuesto de las funciones de Nerd Stats y salud de fuentes (`presupuesto-de-consultas`, 439); 🔒 ninguna consulta dentro de `.map(async` ni `porPagina: Number.MAX_SAFE_INTEGER` (`n-mas-uno-guardian`, 445); 🔒 enlaces con política de precarga (regla de ESLint de `<Enlace>`, 442 en 471). Las filas con sus números están en `docs/agents/contratos.md`.

**Pendientes (🟡), verificados en `tests/` el 12-nov:**

1. **Título del ADR contra la fila del diccionario** (§2): no hay test; hoy 👁.
2. **Que toda superficie consuma el registro:** la Cifra y el MCP lo leen; el mensaje de WhatsApp no, y ningún test lo exige.
3. **Endurecer los de arriba cuando se retiren sus excepciones:** cada lista nombrada se vacía con su ticket.
4. **Rendimiento (445, cerrado el 8-dic):** faltan solo el de peso de cliente (443) y el de caché (444), que siguen en sus tickets abiertos; tampoco hay guardián para columnas `jsonb` enteras ni para el presupuesto de conexiones (regla de revisión).
