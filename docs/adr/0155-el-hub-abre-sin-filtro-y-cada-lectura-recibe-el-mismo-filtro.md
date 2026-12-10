# 0155: El Hub abre sin filtro de cohorte, y cada lectura recibe el mismo filtro

- **Estado:** aceptado, 10-dic-2026 (Mani: «las citas de ayer salen solo 5 pero en realidad son 7», «quiero que el default sea
  sin filtro» y «que salga siempre la barra»).
- **Retira:** DH-1 (377), «el Hub abre en la cohorte activa», y «Más filtros» (511, 514).
- **Enmendado por:** ADR 0157 (el deal de un lead que vuelve sí cambia de cohorte si su SKU ya cerró ventas).
- **Enmienda:** ADR 0106 punto 1 (la comparación con la cohorte anterior) y ADR 0136 en el embudo comercial.
- **Completado por:** ADR 0156 (varias cohortes a la vez).
- **Confirma:** ADR 0140 (la cohorte no sale de la fecha), 0147 (`dealEnCiclo`) y la regla 512 (el dinero es de la línea).

## Contexto

El 9-dic Comunicarte tuvo 8 citas y Hub › Comercial mostraba 5. Las otras tres (dos con show) eran de deals con un SKU de C3:
el Hub abría filtrado por C4, la activa. Con el periodo por defecto en «Desde el inicio» de la activa el filtro tenía sentido;
al pasar el periodo a «Ayer» (500) quedó una pantalla que se lee como «lo que pasó ayer» y que callaba una parte.

Desde que abrió la cohorte activa hasta el 9-dic, el filtro escondía (medido en producción):

| Programa | Citas | Realizadas | Ventas | Caja (USD) |
|---|---|---|---|---|
| Comunicarte (C4) | 40 de 136 | 7 de 35 | 5 de 19 | 6.520 de 13.410 |
| Tactical Investor (C4) | 71 de 210 | 7 de 27 | 5 de 22 | 6.175 de 22.431 |
| Comunicate con confianza (C2) | 28 de 29 | 12 de 12 | 7 de 7 | 6.253 de 6.253 |

Al revisar las demás lecturas apareció una segunda causa: varias recibían solo el programa o la cohorte y perdían el SKU.
Con un SKU elegido, las banderas, la escalera, el embudo por etapas, las gráficas de Dinero y cinco listas seguían sumando
todos. La comisión y el descuento sumaban el deal entero aunque la cohorte fuera solo una de sus líneas.

## Decisión

1. **Sin `?cohorte=`, nada se filtra por cohorte,** en Comercial, Dinero y Pauta. La activa solo pone las fechas de «Desde el
   inicio» (el menú lo dice: «Desde el inicio de C4») y los objetivos contra los que se compara. `?cohorte=<id>` filtra.
   Una cohorte de otro programa no filtra. Los enlaces viejos `cohorte_actual` y `cohorte_anterior` sí: la pedían.
2. **Un solo filtro de deals.** `FiltroDeDeals` (`lib/queries/metricas-filtros.ts`) = programa, cohorte y SKU. Toda lectura
   de deals del Hub lo recibe entero, lo aplica con `delFiltroDeDeals` y lo pone en su clave de memoria con
   `claveDeFiltroDeDeals`; un campo nuevo sin clave no compila.
3. **La pantalla rotula solo la cohorte que filtra** (`filtroDeCohorte.codigo`), nunca la que pone las fechas (`elegida`).
4. **«Cohorte anterior» sin cohorte pedida solo pone las fechas de B.** Filtrar B y no A compararía el programa con una parte.
5. **La comisión y el descuento bajo un filtro salen de las líneas de ese filtro,** como el resto del dinero (512).
6. **El ROAS de Pauta sigue la cohorte pedida,** igual que la tabla que tiene al lado. «¿Qué llega sin origen?» no: un registro
   sin deal no es de ninguna cohorte.
7. **En el embudo comercial, un deal creado en el periodo compró si su venta es de cualquier día hasta el fin del periodo.**
   Antes la venta también debía caer dentro, y un deal capturado después de su primer pago salía como «no compró»
   (5 de 76 ventas en Comunicarte, 12 de 52 en Tactical Investor).
8. **La barra del Hub muestra todos sus filtros siempre,** sin botón que los esconda.

## Alternativas descartadas

- **Filtrar solo Comercial sin cohorte y dejar Dinero y Pauta con la activa.** Tres pestañas con la misma barra y distinta
  población: el mismo error en otra pantalla.
- **Mover los deals de C3 a C4 por la fecha de su cita.** La cohorte es del SKU que compran (ADR 0140), no del día.
- **Avisar «hay 3 citas de otra cohorte».** Deja el dato incompleto y le pide a la persona completarlo.

## Consecuencias

- Las cifras del Hub suben frente a lo que se veía hasta hoy; ahora cuadran con `/hub` y con el MCP, que ya no filtraban.
- El costo por agenda de Pauta baja: el gasto nunca se partió por cohorte y las agendas sí.
- La paridad cifra = lista bajo cohorte y SKU la cuida `tests/filtros-sku-hub.test.ts`; el defecto sin filtro,
  `tests/filtros-del-hub.test.ts`.
