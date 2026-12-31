---
id: 528
etapa: mcp
serves: "restricciones.md (escala real, diseña para diez veces) · docs/mcp.md §4 regla 7 (listas largas se paginan en SQL) · pedido de desarrollo del 9-dic: todo el equipo usará el MCP y no puede estar hecho a fuerza bruta"
depends: [526]
status: done  # 16-dic: p95 medido
---

# 528 · Las lecturas del MCP sin fuerza bruta: el Hub y las listas a la escala del equipo

> Pedido de desarrollo, 9-dic, tras el brief «Estado del MCP del CRM de Retia»: todo el equipo de Retia empieza a usar el MCP; tiene que
> ser un sistema que aguante, no uno armado a fuerza bruta.

## Por qué
Medido en producción (`mcp_llamadas`, últimos 30 días al 9-dic, solo lectura):

| Herramienta | Mediana | p95 | Consultas SQL por llamada |
|---|---|---|---|
| `resumen_del_hub` | 0,9 s | 6,8 s | mediana 207, máx. 470 |
| `ficha_de_deal` | 1,5 s | 2,8 s | [n] |
| `tablero_de_deals` | 0,7 s | 2,0 s | [n] |

Además, cuatro listas se arman completas y se cortan en memoria: `students` (`lib/mcp/herramientas/students.ts:53`),
`cartera_vencida` (`decisiones.ts:74`), `bandeja` (`operacion.ts:312`) y `consultar_hechos` agrupado por SKU (`hechos.ts:163`).
Cada página relee todo el programa. Hoy son pocos usuarios; con el equipo completo la carga es personas × páginas × llamadas, y
cada llamada del Hub ocupa una de las 5 conexiones del pool de su instancia durante segundos.

## Alcance
1. **Medir antes de tocar.** Desglosar las consultas de `resumen_del_hub` por cargador (el contador de `conContadorDeConsultas`)
   con la base de `npm run seed:recorrido`. Separar las que comparte con la pantalla Hub (`armarVistaDelDashboard`, territorio
   del 526 fase 2) de las propias del MCP (`cargarPautaSemanal`, `vistaDeEscalera`, `leerProyeccion`,
   `leerCumplimientoDeCohorte`, `calcularProyeccionDeRoas`). Lo compartido se arregla una vez en la función común: beneficia a la
   pantalla y al MCP, y se anota en el 526.
2. **Quitar repetidas y N+1.** Ninguna consulta idéntica dentro de una llamada; lo que hoy se pide por SKU, cohorte o semana en un
   bucle pasa a una consulta agrupada.
3. **Paginar en SQL** las cuatro listas: la función compartida de `lib/` recibe `limite`/`offset` y devuelve el total con un
   `COUNT`; la bandeja, por sección. La pantalla conserva su comportamiento.
4. **Guardián.** Un tope de consultas por herramienta en un test (como el tope por ruta del 526), fijado con lo medido después del
   arreglo, para que no vuelva a crecer.

## Fuera
Cambiar la definición de cualquier cifra: la paridad con el Hub (`tests/mcp-hechos-paridad.test.ts`) no se toca. Caché entre
peticiones.

## Done cuando
- [x] Desglose de consultas de `resumen_del_hub` por cargador anotado aquí, antes y después.
- [x] `resumen_del_hub` sin consultas idénticas y con el tope del guardián fijado con lo medido.
- [x] `students`, `cartera_vencida`, `bandeja` y `consultar_hechos` por SKU paginan en SQL; sus tests de paginación siguen verdes.
  **9-dic: `consultar_hechos` por SKU pagina en SQL (#260). Las otras tres no, por decisión del ADR 0119 punto 15:** leen con la
  función de su pantalla para no tener una segunda definición; su costo en consultas es fijo y tiene tope, y el ADR fija
  cuándo revisarlo (bandeja con más de [n] filas de atención o p95 de más de 3 s).
- [x] Paridad con el Hub verde en el CI (#260, 9-dic, medida con la memoria de producción).
- [x] Una semana después del merge, p95 de `resumen_del_hub` en producción medido y anotado aquí (16-dic: 2,1 s, antes 6,8 s).

## Avance
- **9-dic, primera entrega (PR de la rama `528-mcp-lecturas-sin-fuerza-bruta`).** Medido en PGlite con la siembra del guardián
  (`tests/consultas-por-herramienta-mcp.test.ts`: un programa con N closers, N ciclos con SKU, ventas con abono, citas y N
  campañas con gasto), periodo `este_mes`, gerente.

  **Causa principal:** el `cache` de React no recuerda nada en un route handler, y el MCP es `app/api/mcp/route.ts`. Toda
  `unaVezPorSolicitud` volvía a la base: de 158 consultas de `resumen_del_hub`, 79 eran idénticas a otra de la misma llamada.
  La pantalla Hub no tenía ese problema (allí `cache` sí recuerda). Arreglo: `conMemoriaDeLlamada` en `lib/db/por-solicitud.ts`
  (una memoria por llamada con `AsyncLocalStorage`, misma regla de transacción de siempre) y cada herramienta de solo lectura corre
  dentro de ella (ver segunda entrega); `confirmar_cambio`, la única que escribe, queda sin memoria.
  Causas menores: el ROAS leía por lotes con claves de elemento distintas pero el mismo SQL de unión (semanas de pauta contra el
  periodo); ahora cada SQL de unión se recuerda por su clave (`lib/queries/roas-de-pauta.ts`, `lib/queries/escalera.ts`).

  **Antes** (sin memoria, como en producción), `resumen_del_hub`, consultas (idénticas):

  | Periodo | 1 de todo | 4 de todo |
  |---|---|---|
  | `este_mes` | 158 (79) | 162 (73) |
  | `hoy` | 128 (51) | 132 (51) |
  | `ultimos_28` / custom desde marzo | 158 (75) | 162 (69) |

  Por cargador, aislado, 1 de todo (4 de todo entre paréntesis cuando cambia):

  | Cargador | Consultas | Idénticas |
  |---|---|---|
  | `resolverContextoDeVista` | 3 | 0 |
  | `armarVistaDelDashboard` (compartido con la pantalla) | 40 | 8 (6) |
  | `cargarPautaSemanal` | [n] | 17 (13) |
  | `vistaDeEscalera` | 5 | 0 |
  | `leerProyeccion` | 8 (10) | 0 (1) |
  | `leerCumplimientoDeCohorte` | 22 (24) | 1 (2) |
  | `cargarRoasDePauta` | [n] | [n] |
  | `calcularProyeccionDeRoas` | [n] | [n] |
  | show por cita, citas por tipo, ventas por tipo de cierre, desglose por SKU | 1 cada uno | [n] |

  **Después**, 0 idénticas en todos: `este_mes` 77 (1 de todo) y 80 (4, 8 y 10 de todo); `hoy` y `mes_pasado` 75 / 78;
  `ultimos_28` y custom desde marzo (37 semanas) 81 / 84. El costo ya no crece con semanas, cohortes ni closers. Costo marginal
  por cargador compartiendo la memoria de la llamada, 1 de todo (4 de todo): contexto 3, `armarVistaDelDashboard` 30,
  pauta semanal 27, escalera 1, proyección 5 (6), cumplimiento 4 (6), ROAS del periodo 0 (ya leído), proyección de ROAS 1, los
  cuatro de una consulta 1 cada uno. Lo que queda repetido a propósito: el ROAS se lee dos veces con `ahora` distinto (la pauta
  semanal con el fin del día, el ROAS del periodo con el `ahora` real, como la pantalla); no son idénticas.

  **Las otras herramientas**, consultas antes → después (iguales con 4 y con 8 de todo salvo donde se dice):
  `students` 21 (2 o 3 idénticas) → 13; `cartera_vencida` 17 (5) → 9 (`carteraVencida` se recuerda por solicitud: la lista de
  Students y la cartera la pedían igual); `bandeja` 23 → 23, sin idénticas ni N+1; `consultar_hechos` agrupado por SKU 7 + una
  por SKU (15 con 8 SKUs) → 7, una consulta agrupada con `LIMIT`/`OFFSET` y su `COUNT` (`agrupacionPorSku` en
  `lib/queries/filtros-de-sku.ts`, la misma regla de `condicionDeSkuParaDeal`: el hecho entra en el grupo de cada SKU vigente
  de su deal). Test nuevo en `tests/mcp-hechos.test.ts`: el grupo de un SKU da la misma cifra que el filtro por ese SKU y pagina.

  **Guardián:** `tests/consultas-por-herramienta-mcp.test.ts`, tope exacto por herramienta (80 resumen, 84 resumen desde marzo,
  varios students, 9 cartera, 23 bandeja general y por sección, 7 hechos por SKU), 0 idénticas, y el mismo costo con 4 y con 8 de
  todo.

  **No hecho: paginar en SQL `students`, `cartera_vencida` y `bandeja`.** Quién entra en esas listas y en qué orden lo deciden
  reglas que viven en TypeScript: el saldo de cada línea (`saldosDeLineas`, `esLineaVendida`), la fecha efectiva de pago de la
  cartera (`fechaEfectivaDePago`) y la cascada de motivos de atención de la bandeja (`diasHabilesEntre`). Llevarlas a SQL
  sería una segunda definición de la misma pregunta (restricción «definición única»). Lo que sí quedó: su costo es fijo (no
  crece con deals, ciclos ni closers) y tiene tope. Camino de mejora: una sola definición SQL del saldo por línea y del motivo
  de atención, que la pantalla y el MCP lean igual; pide un ADR antes de tocarla.
- **9-dic, segunda entrega (revisión del PR #260).**
  - **Memoria en un solo punto.** `ejecutarHerramienta` (`lib/mcp/herramientas/index.ts`) es la única forma de correr una
    herramienta: el servidor (`registrarUna`) y los tests la usan, así que los tests de paridad miden con la memoria de producción.
    `HERRAMIENTAS` ya no envuelve nada.
  - **Claves de memoria completas.** `claveDeAlcance` (`lib/queries/dashboard.ts`) arma la clave con todos los campos de
    `Alcance`, tipada para que un campo nuevo no compile hasta entrar en la clave. Omisiones reales que había: `embudoPorCloser`
    sin `soloDealsDe`; `contarCortesias`, `leadsDelRango` y `leerMetrica` sin `soloCupo`; `showsSinGrain` sin SKU;
    `dealsDelEmbudoComercial` sin SKU, `soloDealsDe` ni `soloCupo`.
  - **Abono por SKU = caja del Hub por SKU.** En `consultar_hechos`, el abono cuenta en el SKU de SU línea, filtrado y agrupado
    (incluida la línea anulada, 512), con `lineasConFiltro` (`lib/queries/filtros-de-sku.ts`), la misma función que usa
    `lineasDelFiltro` del Hub. Los grupos suman la caja total. SKU y cohorte juntos casan en la misma línea en todos los
    hechos de deal (`dealsConLinea`, la misma de `dealsConSku`).
  - **Paginación determinista.** `ordenDeGrupos` (`lib/queries/hechos/consultar.ts`) agrega al ORDER BY cada expresión del
    GROUP BY que el orden pedido no nombra, en los seis hechos. Ordenar por una dimensión que no se agrupa responde «Para
    ordenar por X, agrupa por X.» en vez de romper la consulta.
  - **Día en curso.** `sincronizarDiaEnCurso` olvidaba prefijos que no existen y no olvidaba `gastoCrudoDeLaUnion:` ni
    `diasConGastoDeLaUnion:`: tras sincronizar, la misma llamada seguía leyendo el gasto de antes.
  - **Guardián ampliado:** `resumen_del_hub` como closer, `ficha_de_deal` (closer) 48, `tablero_de_deals` 20,
    `mis_cifras` (closer) 41; medidas sin cambio de código, sin idénticas y sin N+1.
- **9-dic, producción justo después del deploy de #260** (`mcp_llamadas`, una llamada por caso, en frío): `resumen_del_hub`
  hizo 79 consultas en LiderArte (varios leads), 84 y 96 a 97 en Comunicarte y Tactical Investor (más de mil leads cada uno),
  contra la mediana de 207 y el máximo de 470 de antes. El costo no crece con el tamaño del programa; la diferencia sale de
  las ramas que activan los datos reales (más cohortes y cuentas de pauta que la siembra del guardián). Duración: de 0,4 a
  2,4 s. Abono por SKU de Comunicarte en noviembre: [monto], igual a la caja del Hub.
- **9-dic, tercera entrega: el costo de cada consulta, no solo cuántas son.** Medido con `EXPLAIN ANALYZE` sobre producción, solo
  lectura, Comunicarte. Dos causas:
  - `crm_definicion.citas` numera todas las citas con una ventana, y Postgres la recalculaba por cada fila que la unía (271
    veces en una consulta). Ahora la primera cita se calcula una vez por consulta (`esPrimeraCitaDelDeal`) y el tipo de cierre
    lee solo las citas de su deal (LATERAL en `ventasConTipoDeCierreDelAlcance`). Tiempo de base de `resumen_del_hub`: `este_mes`
    714 → 368 ms, `desde_el_inicio` [n] → 562 ms.
  - `alertasDelDeal` armaba la bandeja del equipo entero (unos deals) para quedarse con un deal. Ahora lee
    `pendientesDelDeal`, las mismas secciones con el alcance de un deal (la cartera también): `ficha_de_deal` pasa de 57 a 46 consultas.
  - Mismas cifras: 12 resúmenes (4 programas por 3 periodos) y las alertas de varios deals, sin diferencias con el código anterior.
  - Por mirar: con 5 resúmenes a la vez cada uno tarda de 1,6 a 2,0 s, contra 0,6 a 0,8 s solo. No está medido si el límite es
    el pool de 5 conexiones o la CPU de la base; se vuelve a medir con este cambio en producción antes de tocar el pool.
- **9-dic, producción después del #287: el límite con llamadas a la vez es la CPU de la base, no el pool.** Cinco
  `resumen_del_hub` de Comunicarte a la vez (este mes, mes pasado, últimos 28, desde el inicio, octubre), en caliente: 2,0 a
  3,0 s cada uno. No se compara con los 1,6 a 2,0 s de antes: no se guardó qué periodos eran. `pg_stat_activity` durante la
  corrida: hasta 16 consultas activas a la vez y 458 de 475 muestras sin espera (CPU). Subir el pool lo empeora.
  `pg_stat_statements`: 17,5 s de base, y cuatro consultas suman el [%] (una vez por llamada cada una): los deals del programa con
  sus ciclos (`string_agg` por deal, 5,2 s), los envíos crudos de pauta (2,9 s), las agendas de pauta por día (2,9 s) y las
  agendas de pauta de la cohorte (2,1 s). Ese es el siguiente arreglo. `ficha_de_deal`: 0,39 s y 47 consultas (una sola llamada).
- **Cuarta entrega (9-dic): las cuatro consultas que cargan la CPU.** (a) Los ciclos de los deals se calculan una vez por consulta
  (`ciclosPorDeal`) y no una vez por deal: de 120 a 17 ms, medido sin la proyección UTM, que la quita (b). 0 distintos en los deals
  vigentes de los cinco programas, con y sin `soloCupo`. (b) Las llaves de atribución de `respuestas` quedan guardadas en
  `submissions.respuestas_utm` (migración 0183): extraerlas al leer costaba 105 de 110 ms. Mismo contenido en los envíos.
  (c) `crm_definicion.id_en_arbol` pasa a plpgsql con el mismo cuerpo: en la base local, [n] filas bajan de 275 a 56 ms, 0
  distintas. La 0183 va **antes** del deploy. El efecto de (b) y (c) en producción se mide después de aplicarla.
- **9-dic, producción con la 0183 aplicada y el #288 vivo.** Los mismos cinco `resumen_del_hub` de Comunicarte a la vez: 0,9 a 2,1 s
  cada uno, contra 2,0 a 3,0 s.
- **9-dic, ¿aguanta al equipo entero a la vez?** varias personas (todas menos media) con lo típico de su rol en el mismo instante:
  varias llamadas por tanda, dos tandas, 0 fallas; la más lenta 6,3 s (`resumen_del_hub`, 2,6 s solo). Corrido desde un solo proceso
  local con 25 conexiones a producción, así que mide el código y la base, no las instancias de Vercel. La base gastó unos 18 s en varias llamadas.
- **9-dic, cada persona contra cada lectura.** Las personas activas, cada herramienta de lectura que ven en cada programa que
  ven (menos `consultar_metrica`, `consultar_datos`, `definiciones_de_metricas` y `horas_disponibles`), en sesión de solo lectura:
  varias llamadas, 0 fallas, la salida cumple su esquema. Salió un hueco: `pauta_roas` pedía un id que ninguna herramienta
  entregaba; desde el #289 lista campañas, conjuntos y anuncios. Media solo veía
  `programas_visibles` y `capacidades`; desde el #290 también consulta su pantalla (`contenido_de_media`, solo lectura).
- **16-dic, medición en producción.** `mcp_llamadas` desde el 9-dic 06:50 UTC hasta el 16-dic 14:27 UTC, solo lectura. Antes: los 30
  días al 9-dic.

  | Herramienta | Llamadas | Mediana antes → después | p95 antes → después | Consultas antes → después |
  |---|---|---|---|---|
  | `resumen_del_hub` | 203 | 0,9 → 0,8 s | 6,8 → 2,1 s | mediana 207, máx. 470 → mediana 84, máx. 100 |
  | `ficha_de_deal` | [n] | 1,5 → 0,2 s | 2,8 → 0,4 s | 73 → mediana 48, máx. 68 |
  | `tablero_de_deals` | [n] | 0,7 → 0,1 s | 2,0 → 0,2 s | 27 → mediana 23, máx. 36 |
  | `bandeja` | 54 | sin medir → 0,25 s | sin medir → 0,6 s | mediana 31, máx. 38 |
  | `students` | 42 | sin medir → 0,1 s | sin medir → 0,2 s | mediana 17, máx. 20 |
  | `cartera_vencida` | 38 | sin medir → 0,1 s | sin medir → 0,2 s | mediana 13, máx. 16 |
  | `consultar_hechos` | 89 | sin medir → 0,1 s | sin medir → 0,2 s | mediana 8, máx. 14 |

  Se cumplen los cuatro criterios de cierre: `resumen_del_hub` con varias llamadas o más (203), p95 menor que 6,8 s (2,1 s) y máximo de
  120 consultas o menos (100); `bandeja` con p95 de 3 s o menos (0,6 s), así que no se dispara la revisión del ADR 0119 punto 15.
  Sesgo revisado: parte de las llamadas son del 14-dic y 31 hacen menos de 10 consultas o no las registran. Sin el 14-dic
  ni esas 31 quedan varias llamadas con p95 de 2,8 s, que también cumple.
