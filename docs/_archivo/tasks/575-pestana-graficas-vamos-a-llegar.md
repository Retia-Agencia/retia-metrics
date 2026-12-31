---
id: 575
etapa: hub
serves: "docs/graficas/plan.md · enmienda los ADR 0106 (punto 6) y 0146 · ADR 0155 y 0159"
depends: [574]
status: done # 16-dic: en main (PR 358), abierta en producción y cuadrada con Dinero y el MCP en dos programas
pedido_por: "desarrollo, 16-dic: una pestaña con gráficas de toda la operación, conectadas a los filtros del Hub. Problema: gerencia ve cuánto va, pero no cómo se mueve ni si alcanza"
usuarios: "gerencia y developer; el paid trafficker sin datos por closer"
pantalla: "Hub del programa, pestaña nueva «Gráficas»"
medida_de_uso: "visitas a `/p/*/hub?seccion=graficas` en los logs de Vercel, y en `mcp_llamadas` las consultas al hecho `linea`; a los 30 días"
---

# 575 · La pestaña Gráficas y «¿Vamos a llegar?»

Plan: [`docs/graficas/plan.md`](../../graficas/plan.md). Deja el marco que usan el 576 y el 577: si algo se copia en esos dos, va aquí.

## La pestaña

- Quinta pestaña, después de Objetivos: `?seccion=graficas`, con los filtros del Hub y la comparación. `periodoPorDefectoDelHub`
  devuelve `este_mes` para ella.
- **Solo en el Hub del programa.** `SeccionDelHub` (`lib/nav.ts`) lo comparten `/hub` y el MCP: se separa el tipo del programa, que
  suma `graficas`, del de todos. `/hub?seccion=graficas` abre Comercial, como cualquier sección desconocida.
- Rama propia en `cargarDatosDelHubDelPrograma` **antes** de `armarVistaDelDashboard`: la pestaña no paga las consultas de las tarjetas.
  Cada gráfica llega con su propio `<Suspense>` y esqueleto. Las tres de dinero comparten una lectura y fallan
  juntas; si solo falla el ritmo, Cupos y Vendido se ven sin él y lo dicen.
- Marco reutilizable: bloque con su pregunta, y tarjeta con título, una línea que dice qué cuenta y con qué fecha, interruptores,
  gráfica y tabla. Dos columnas en escritorio, una en 375 px.

## Las series

- `lib/queries/series-dinero.ts` se extiende; no se crea un módulo paralelo. Lo que hoy arma `graficas-de-dinero.tsx` (tramos, enlaces,
  resumen del punto, comparación alineada, frescura) pasa a una función que reciben todas las gráficas.
- 🩸 **`usdPorDia` de hoy suma solo las líneas con cupo.** Sirve como detalle de Cupos, pero **no** es Vendido. La gráfica Vendido suma
  todas las líneas de `lineasVendidasDelRango`, igual que `dineroDeVentas`.
- El clic en Vendido abre `contratado` **sin** el filtro de cupo: las mismas líneas y fechas que `skus_vendidos`, una fila por línea,
  y además su dinero, que es el del punto. Cupos abre `skus_vendidos` con el filtro. `soloCupo` lo dice cada punto, no la acción. Las métricas permitidas viven en un solo lugar.

## Las tres gráficas

El objetivo junto al título sale solo si mide lo mismo que la serie: sin closer ni SKU, y con cohorte o dentro de un mes.

1. **Cupos vendidos.** El USD de esas líneas va en el hover.
2. **Vendido**, en USD.
3. **Entró a caja.** La serie principal es dinero; el hover dice cuántas ventas tuvieron caja. USD por defecto y selector solo si hay
   abonos en otra moneda. Reemplaza a «Ventas con caja».

Abren en acumulado. Las dos primeras dibujan el **ritmo esperado** como línea tenue y punteada:

- Con **una** cohorte elegida: `esperadoLineal` con la ventana de ventas y la meta de esa cohorte.
- Sin cohorte: lo esperado del mes de `armarMetasDelMes`, pedido día por día; el de hoy es el mismo número de Objetivos.
- En cada día, el ritmo es lo esperado a ese día **menos** lo esperado al día anterior al inicio del periodo. Así empieza en cero igual
  que la serie, y un periodo de varios meses suma la parte de cada uno. No pasa de hoy.
- En dinero: lo esperado por el precio de referencia de la cohorte, como `vamos-a-llegar.ts`. Sin precio, sin línea, y se dice.
- No se dibuja con varias cohortes ni con closer o SKU elegidos, ni si no hay meta o ventana. La tarjeta dice por qué.

Dinero queda con sus cifras y tablas, y un enlace a Gráficas con los mismos filtros. Las dos gráficas salen de ahí.

## MCP

- Hecho nuevo **`linea`** en `consultar_hechos`: medidas `cupos`, `lineas` y `vendido`; dimensiones día, semana, mes, dueño, cohorte y SKU.
  Agrupa lo que devuelve `lineasVendidasDelRango`, sin una segunda consulta de venta. Caja ya sale del hecho `abono`, y lo esperado a
  hoy, de `resumen_del_hub`.
- `docs/mcp.md`, `docs/metricas.md`, `lib/metricas/registro.ts` y las guías de gerencia y de pauta.
- Enmiendas: ADR 0106 (se dibuja el ritmo; la meta plana no) y ADR 0146 (cinco pestañas).

## Tests

- Falla si Vendido deja por fuera una línea sin cupo, o Cupos cuenta un 1:1.
- Falla si, con los mismos filtros, la suma de los tramos no es la cifra de Dinero, o el hecho `linea` da otra.
- Falla si el último punto del ritmo, con el periodo desde el inicio de ventas, no es el esperado de Objetivos.
- Falla si el ritmo aparece con un closer o un SKU elegido.
- Falla si la comparación alinea mal dos meses de distinto largo.
- `tests/consultas-por-pagina.test.ts`: entrada nueva con su tope exacto, y baja el de Dinero.

**Fuera:** el filtro de canal (576), objetivos nuevos, y «Recaudado» como serie: cambia hacia atrás con cada abono; «Entró a caja» no.

## Done cuando

- [x] Las tres gráficas cuadran con Dinero, su lista y el MCP en dos programas con venta abierta. Las cifras se muestran a desarrollo, no aquí.
- [x] Cada filtro y la comparación mueven las tres. «Hoy» da un solo punto y se lee bien.
- [x] El paid trafficker entra y no recibe listas ni closers en la respuesta del servidor. El closer recibe 404.
- [x] Recorrido en claro, oscuro y 375 px. Consultas y peso anotados aquí.

## Costo medido

Gráficas: 13 consultas (14 con ventas), que no crecen con closers, cohortes ni deals. Dinero baja de 52 a 48, y el de todos, de 123 a
117. En desarrollo, desde el inicio de ventas: 307 KB de página, 29 KB comprimida, lo mismo que Dinero comprimida.
