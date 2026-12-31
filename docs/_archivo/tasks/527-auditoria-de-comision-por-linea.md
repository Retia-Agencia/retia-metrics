---
id: 527
etapa: control
serves: "restricciones.md (caja y ventas separadas, definición única, rol en servidor) · ADR 0067 (toda cifra abre su lista) · ADR 0137 (comisión por línea) · docs/mcp.md §5"
depends: [520, 525]
status: done  # 8-dic: #244 y #245 en producción; desarrollo revisó la tarjeta (setter A, 10,04%)
---

# 527 · Gerencia audita la comisión de los closers línea por línea

> Pedido de desarrollo, 8-dic: se conserva la regla (la comisión es sobre líneas vendidas, no sobre caja); gerencia tiene que
> poder ver qué SKU paga comisión en cada venta y detectar los que nunca se vendieron o quedaron olvidados en el deal.

## Por qué
La comisión de un closer es la suma, por cada línea vendida de sus ventas, de valor vendido × % congelado
(`lib/queries/comision.ts`), en el mes de la venta (`filtroCierres`, día del primer abono vigente). `esLineaVendida`
(`lib/deals/lineas.ts`) marca vendidas TODAS las líneas de un deal con al menos un abono vigente, aunque una línea no tenga
abono propio. Caso real: un deal cargaba «Programa virtual C3» ([monto], con comisión) sin un solo abono, colgado de un deal
pagado por su línea 1:1. Desarrollo conserva la regla; lo que falta es un control. Hoy en producción hay 0 líneas así: es prevención.

Gerencia no ve la comisión por closer en el Hub desde el 18-nov (e542b4cd); Mi espacio solo se la muestra al closer.

## Alcance
1. **Una fuente.** `lineasDeComisionPorCloser` (`lib/queries/comision.ts`) devuelve por closer sus ventas y sus líneas vendidas
   (SKU, ciclo, valor vendido en USD, %, comisión, abonos propios y `sinAbonoPropio`: sin abono propio mientras otra
   línea del deal sí tiene abono; un deal vendido sin ningún abono no marca su línea de cupo, que vende por etapa). `comisionesPorCloser` se arma sumando eso
   (`comisionDeCloser`, la única copia de la regla): las dos no pueden discrepar y el Hub no gana consultas (misma clave de memoria).
2. **Capacidad.** `auditaComision` en `lib/auth/roles.ts`: gerente y developer.
3. **Pantalla.** Hub › Dinero › «Comisión por closer», cargada y pintada solo si `auditaComision`, decidido en el servidor (el
   paid trafficker ve Dinero y no recibe estos datos). Por closer: comisión en USD, ventas sin comisión calculada y líneas sin abono propio
   («A revisar» si hay alguna). La cifra abre sus líneas (ADR 0067), con las sin abono propio marcadas y enlace al deal.
4. **MCP.** `comision_por_linea`, de solo lectura, con la misma lectura y el mismo periodo que el Hub.

## Fuera
Cambiar `esLineaVendida` o la regla de comisión. Una página o lista paginada propia: las líneas de un closer en un mes caben
en el panel de la cifra. Alertas automáticas de líneas sin abono propio.

## Done cuando
- [x] `comisionesPorCloser` sale de `lineasDeComisionPorCloser` y el test comparativo lo vigila (`tests/lineas-del-deal.test.ts`).
- [x] La línea sin abono propio de un deal pagado sale marcada y sigue pagando comisión (mismo test).
- [x] Un deal en etapa vendida sin ningún abono no marca su línea de cupo (falso positivo que halló Codex en #244; mismo archivo).
- [x] El paid trafficker no recibe la auditoría en Dinero (`tests/paginas.test.ts`) y el closer no usa `comision_por_linea`
      aunque la pida con una entrada válida (`tests/mcp-acciones-closer.test.ts`).
- [x] PR mergeado con el CI en verde. (8-dic: #244 y #245, 11 de 11 chequeos en verde cada uno)
- [x] Recorrido visual de Hub › Dinero como gerente en producción: la tarjeta, el panel de una cifra y el enlace al deal. (8-dic: desarrollo revisó la tarjeta en producción, setter A, [%])

## Avance
- **8-dic:** abierto por desarrollo; consulta, tarjeta y herramienta en la rama `527-auditoria-de-comision`.
- **8-dic:** hecho. #244 (consulta, tarjeta, MCP) y #245 («Ventas sin comisión calculada», % completo) en producción. Desarrollo confirmó que el [%] del SKU es el pactado.
- **8-dic:** revisión de Codex: `sinAbonoPropio` marcaba también la línea de cupo de un deal vendido sin abonos; ahora exige
  que el deal tenga un abono vigente en otra línea.
