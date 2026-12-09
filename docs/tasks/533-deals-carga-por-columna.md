---
id: 533
etapa: rendimiento
serves: "Pantalla Deals sin montar el programa entero: primera página por columna, el resto al bajar, columnas virtualizadas"
depends: [526, 528]
status: en curso  # 9-dic: PR abierto desde la rama deals-carga-por-columna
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
  tablero entero; antes la página del MCP solo buscaba nombre y correo (ADR 0152).
- Las tarjetas las arma siempre `tableroKanban(..., { soloDeals })` y se ponen en el orden de la consulta SQL.
- Las cifras del pie salen de `montosDeDeal` (la misma función que llena la tarjeta) sobre todos los ids de la columna.
- Los permisos por tarjeta (`permisosDeTarjetas`) se deciden en el servidor para cada página, también las del bajar.

## Done cuando
- [ ] `tests/kanban-paginado.test.ts`: cifras de la columna entera, páginas que reproducen la columna, búsqueda por
      teléfono y cédula por la consulta paginada; tope de `/p/[programa]/deals` en 23. CI verde.
- [ ] Recorrido en `dev:local`: bajar una columna larga, arrastrar a una columna vacía, mover y ver el refresco.
- [ ] Medición en producción del peso de la página y del p95 tras el deploy.
