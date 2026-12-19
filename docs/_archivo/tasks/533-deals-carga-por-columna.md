---
id: 533
etapa: rendimiento
serves: "Pantalla Deals sin montar el programa entero: primera página por columna, el resto al bajar, columnas virtualizadas"
depends: [526, 528]
status: done  # 19-dic: p95 del servidor medido en producción tras el deploy; el checkpoint ya no existe como mecanismo (cierra el CI por PR)
---

# 533 · Deals carga por columna y monta solo lo visible

## Por qué
Medido el 9-dic: la pantalla Deals de comunicarte y tactical-investor construía ~2.200 tarjetas (solo Registrado tenía
1.144), mandaba ~2,1 MB de props (~1 KB por tarjeta) y montaba cada `TarjetaDealCard` con su menú y su arrastre. El
navegador se saturaba. El servidor iba bien (p50 0,16 s, p95 1,4 a 3,1 s, 22 consultas).

## Decisión
1. El servidor manda solo la primera página de cada columna (`TARJETAS_POR_PAGINA_DE_COLUMNA` = 40, en
   `lib/deals/tablero-por-columna.ts`), con la cantidad real de la columna y su Potencial y Recaudado de la columna entera.
2. `masTarjetasDeColumnaAccion` trae las 40 siguientes de UNA columna cuando la pantalla baja cerca del final.
3. Cada columna se virtualiza (`@tanstack/react-virtual`, margen de 3): lo cargado queda en memoria, el DOM no.

## Cómo
- Una sola consulta ordenada (`filasOrdenadasDelTablero` en `lib/queries/kanban.ts`) para la página del MCP, la primera
  página por columna y "más de esta columna". La búsqueda es `leadsQueCasan` (nombre, correo, teléfono, cédula): la del
  tablero entero; antes la página del MCP solo buscaba nombre y correo (ADR 0119 punto 15).
- Las tarjetas las arma siempre `tableroKanban(..., { soloDeals })` y se ponen en el orden de la consulta SQL.
- Las cifras del pie salen de `montosDeDeal` (la misma función que llena la tarjeta) sobre todos los ids de la columna.
- Los permisos por tarjeta (`permisosDeTarjetas`) se deciden en el servidor para cada página, también las del bajar.

- La vista viaja con la petición (la que la página resolvió); la acción ya no relee la cookie, así que otra pestaña
  que cambie la vista recordada no rompe el bajar de esta.
- El orden por nombre en SQL es `lower` + sin tildes (`sinTildesSql`, la de la búsqueda) con `collate "C"`: el contrato
  de `localeCompare(..., "es", { sensitivity: "base" })`, igual en Postgres y PGlite (la ñ se ordena como n).
- Las cifras del pie leen los montos por lotes de 1.000 deals (`DEALS_POR_LOTE_DE_MONTOS`), uno tras otro.

## Límite conocido
La paginación es por offset sobre el orden del momento: si otra persona mueve un deal o cambia su llave de orden
entre una página y la siguiente, una tarjeta puede saltarse o repetirse (la repetida se muestra una vez). Recargar lo
arregla. Un cursor por llave no sirve porque la llave de orden es calculada (última actividad, agenda, nombre
normalizado), no una columna.

## Done cuando
- [x] `tests/kanban-paginado.test.ts`: cifras de la columna entera, páginas que reproducen la columna, búsqueda por
      teléfono y cédula por la consulta paginada; tope de `/p/[programa]/deals` en 23. CI verde.
- [x] Recorrido en `dev:local`: bajar una columna larga, arrastrar a una columna vacía, mover y ver el refresco.
      9-dic, gerente, 354 deals en Registrado: 349/349 por páginas, 9 a 12 tarjetas montadas por columna (92 en el
      tablero de 524), ~22 nodos por tarjeta (página ~2.400 nodos), orden por nombre igual a `localeCompare` es,
      arrastre a A futuro vacía y movimiento con refresco. Destapó el crash del motivo libre (PR #265, aparte).
- [x] Medición en producción del peso de la página y del p95 tras el deploy.
      9-dic, gerente, comunicarte, vista Todo, deploy `dpl_4D1K…` (29ea7fce):
      | | Antes (main 8-dic) | Después |
      |---|---|---|
      | Deals en el tablero | 2.201 | 2.204 |
      | Tarjetas en el HTML | todas (~2,1 MB de props, medido con `tableroKanban`) | 40 por columna: 420 KB el documento entero (44 KB comprimido) |
      | Tarjetas montadas | 2.201 (~48.000 nodos solo en tarjetas, a ~22 por tarjeta) | 59; la página entera tiene 1.791 nodos |
      | Memoria JS | sin medir | 22 MB al cargar; 18 MB tras bajar 281 tarjetas de Registrado |
      | DOMContentLoaded | sin medir | ~1,0 s |
      | Página siguiente al bajar | no existía | 200 a 420 ms, ~5 KB comprimido |
      Servidor de la página: antes p50 0,16 s y p95 1,4 a 3,1 s (48 h de líneas `costo`). Después, el CLI 59 de
      Vercel (tope de 50 líneas por consulta) no devolvió líneas `costo` del deploy nuevo: el p95 queda por medir
      en el panel de Vercel o en la tarea programada del 528.
      19-dic, líneas `costo` de producción del 18 y 19-dic pedidas por ventanas de 1 h o menos (ninguna llegó al tope
      de 50): 30 visitas a `/p/[programa]/deals`, p50 0,18 s y **p95 0,38 s** (antes 1,4 a 3,1 s). La muestra es chica
      (tráfico de fin de año) pero ninguna visita pasó de 0,5 s.
