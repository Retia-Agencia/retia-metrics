# 0165: La comisión es de cada closer y paga sobre lo recaudado

- **Estado:** aceptado, 28-dic-2026 (Mani, a partir de lo que pidió Daniel Tovar).
- **Reemplaza:** el punto 7 del ADR 0065 (% del valor vendido, congelado en la venta), la comisión del punto 9 del ADR 0137 y su
  enmienda del 20-nov (el % es de cada SKU), y el % de comisión del SKU del ADR 0139.
- **Enmienda:** ADR 0163 punto 4, solo en la comisión: una devolución total resta en su mes, no borra la de meses anteriores.
- **Confirma:** ADR 0013 (caja y ventas separadas), 0024 (derivado, nunca guardado), 0048 (no se suma entre programas) y 0155 (con
  cohorte o SKU, solo las líneas de ese filtro).

## Contexto

El CRM calculaba la comisión sobre el valor vendido, pero se liquida sobre lo que entró: una venta a cuotas mostraba la comisión
completa el día del primer pago. Además el % era del SKU, y cada closer puede tener su propio acuerdo: solo un porcentaje, solo un
fijo, o los dos.

## Decisión

1. **Base: lo recaudado.** Por cada línea, abonos vigentes menos devoluciones vigentes del periodo, por el % de la regla, a centavos.
   Cada abono y cada devolución cuentan en su propia fecha, igual que la caja. Una cuota paga en el mes en que entra, aunque la venta
   sea de otro mes.
2. **Paga al dueño del deal,** no a quien registró el abono. Sin dueño no le paga a nadie y se muestra aparte. Sigue a la caja aunque
   el deal esté en Cierre Perdido. Lo anulado no cuenta.
3. **La regla es del closer, por programa y desde un mes** (`reglas_comision`): un %, un fijo mensual o los dos; la modalidad se deriva
   de eso. A cada movimiento le aplica la regla del mes en que ocurrió, así que cambiarla desde un mes no mueve los anteriores.
   Corregir un mes ya cerrado se puede, con advertencia y confirmación.
4. **Sin regla no hay cifra:** lo recaudado se cuenta aparte como «sin regla de comisión», nunca como 0.
5. **El fijo se causa entero el día 1 de cada mes del periodo,** sin prorratear y aunque no haya ventas. En USD suma al total; en COP
   se muestra al lado y nunca se convierte. No se cuenta con una cohorte, un SKU o un canal elegidos, porque no es de una venta.
6. **El SKU solo dice si paga comisión** (`skus.paga_comision`). Uno que no paga suma 0.
7. **Una sola cuenta y un solo lector:** `lib/comision/regla.ts` calcula, `lib/queries/comision.ts` lee y
   `lib/comision/fijar-regla.ts` escribe. Los usan el Hub, Mi espacio, la ficha del programa y el MCP. La cifra es la suma de su lista.
   Guardián: `tests/comision-centralizada.test.ts`.
8. **Quién:** la fija quien administra, en Programa › Equipo o por el MCP. Gerencia ve todas; cada closer, la suya; pauta, ninguna.

## Descartado

| Alternativa | Por qué no |
|---|---|
| Seguir sobre el valor vendido | Paga plata que no ha entrado y no coincide con lo que se liquida |
| Pagar lo recaudado en el mes de la venta | Cada cuota nueva cambia un mes ya liquidado |
| Congelar el % en el deal o en el abono | Dos copias del mismo dato: corregir una regla obligaría a reescribir ventas. El mes de vigencia ya protege el pasado |
| % por closer y por SKU | Nadie lo pidió, y el sí/no del SKU cubre el único caso que existe |
| Convertir el fijo en pesos a USD | Mezcla una tasa de cambio con lo que se le debe a la persona |

## Consecuencias

- Reasignar un deal pasa al dueño nuevo también la comisión de lo que ya había entrado: se lee el dueño de hoy.
- `skus.comision_porcentaje`, `deal_lineas.comision_porcentaje` y `abonos.comision_soltada` quedan sin uso y se borran en una
  migración posterior, cuando la versión que las leía ya no esté en producción.
- La migración siembra una regla por closer con el % que tenía su programa. Desde ahí cada una se cambia por separado. Si los SKUs de
  un programa tienen más de un % mayor que 0, la migración se detiene en vez de elegir uno; si no tienen ninguno, sus closers quedan
  sin regla.
