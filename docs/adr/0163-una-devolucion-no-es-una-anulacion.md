# 0163: Una devolución no es una anulación

- **Estado:** aceptado, 19-dic-2026 (desarrollo; decisiones D-1 a D-8 del ticket 242, ratificadas por Gerencia el 9-dic).
- **Enmendado por:** ADR 0165 (28-dic-2026), punto 4, solo en la comisión: se paga sobre lo recaudado, así que toda devolución, total
  o parcial, resta en su propio mes y no cambia la de meses anteriores.
- **Confirma:** ADR 0026 y 0038 (anular corrige un error de tecleo y no cuenta en ninguna métrica), 0024 (lo abonado y el
  saldo tienen una sola definición), 0013 (caja y ventas son métricas separadas) y 0161 (los pesos del comprobante).

## Contexto

El CRM solo sabía anular un abono, y anular significa «esto nunca pasó». Una devolución es otro hecho: la plata entró y
después salió. Registrarla anulando inflaba hacia atrás la caja del mes del pago y hacía desaparecer el pago como si nunca
hubiera entrado, sin lanzar ningún error.

## Decisión

1. **Una devolución es una fila propia** en `devoluciones`, colgada del deal y de una línea (como el abono), con monto en USD,
   pesos opcionales (ADR 0161), fecha, motivo, comprobante obligatorio y quién la registró. No es un abono negativo: un
   `sum(monto)` de abonos nunca la cuenta sin querer. Se anula con quién, cuándo y por qué, como todo registro (ADR 0026).
2. **Caja (D-2):** la devolución resta de la caja en su propia fecha. La caja del mes del pago no cambia. La resta vive en un
   solo módulo junto a `filtroCaja`, y la lista detrás de la cifra muestra cada devolución como su propia fila.
3. **Saldo (D-3):** lo abonado de una línea es neto (abonos vigentes menos devoluciones vigentes) y el saldo es el precio
   menos eso, en `lib/queries/saldo.ts`. Una devolución parcial no mueve el deal.
4. **Devolución total (D-3, D-4, D-5):** la que deja en cero lo abonado neto del deal lo pasa a Cierre Perdido (flecha DV del
   sistema), con el motivo de pérdida que elige quien la registra. Desde ahí rige la regla vigente de Cierre Perdido: la venta
   y su comisión salen de todos los periodos, también del mes en que se vendió. No hay descuento aparte en el mes de la
   devolución (decisión de desarrollo del 19-dic). Una parcial no toca ni la venta ni la comisión.
5. **Tope (D-8):** no se devuelve más de lo abonado neto de la línea; un centavo más se rechaza. Y no se anula un abono que
   dejaría su línea con más devuelto que abonado: primero se anula la devolución.
6. **Quién (D-6):** quien administra y el closer en los deals que puede trabajar (`puedeRegistrarDevolucion`), con vista previa y
   confirmación, en la ficha y en el MCP.
7. **Anular una devolución total no reabre el deal:** reabrir es una decisión humana con su flecha de recuperación.

## Descartado

| Alternativa | Por qué no |
|---|---|
| Abono con monto negativo | Cualquier suma de abonos lo cuenta sin querer y rompe la definición única del saldo |
| Anular el abono devuelto | Borra un pago que sí entró y cambia hacia atrás la caja de un mes ya reportado |
| Dejar la venta y la comisión en su mes y descontarlas en el mes de la devolución | Obligaba a cambiar la definición única de venta (DA-1) solo para este caso; desarrollo prefirió la regla vigente de Cierre Perdido |
| Motivo «Reembolso» fijo en el código | El código no decide por el nombre de una fila de catálogo; el motivo de pérdida lo elige quien registra |

## Consecuencias

- Una devolución parcial sube el saldo: el deal vuelve a deber lo devuelto y puede aparecer en cartera.
- El aviso de reembolso de la pasarela (lo que el 242 absorbió del 453) queda para otro ticket: ahora tiene una tercera salida,
  registrar la devolución.
