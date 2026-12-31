---
id: 242
etapa: dinero
serves: "desarrollo, 14-oct: debe haber manera de hacer devoluciones (A-149)"
depends: [240]
status: done  # 19-dic: PR #370, ADR 0163, migraciones 0197 y 0198 aplicadas en producción
---

# 242 — Una devolución se registra como devolución, no como abono anulado

> **Absorbe del 453** (fusionado el 7-dic): reembolso y contracargo de la pasarela: el aviso de Hotmart no decide solo, deja un pendiente con dos salidas (anular solo el abono, o Cierre Perdido con motivo reembolso).

## Por qué existe

Hoy el CRM no tiene el concepto de devolución (buscado en código y docs el 14-oct: no aparece). Lo único que hay es
**anular** un abono, y anular significa *"esto nunca pasó, fue un error de tecleo"* (ADR 0026, 0038): el abono sale de
todas las métricas como si la plata nunca hubiera entrado. Una devolución es otro hecho: **la plata sí entró y después
salió.** Si se registra anulando, la caja del mes del pago queda inflada hacia atrás, la venta desaparece en vez de
caerse, y la comisión y la conversión mienten. Nada de eso lanza un error.

## Lo que hay que decidir antes de construir (con Gerencia; operaciones salió de Retia)

> **Decisiones aprobadas (8-dic, desarrollo):** D-1 a D-8 quedan aprobadas tal como están escritas abajo. Como toca dinero, Gerencia las ratifica antes de construir.

| # | Pregunta | Decisión aprobada (8-dic, desarrollo; recomendación de Claude del 14-oct) |
|---|---|---|
| D-1 | ¿Cómo se registra? | Un movimiento **devolución** sobre el deal (monto, moneda, fecha, motivo, quién), no un abono negativo: un abono negativo se suma sin querer en cualquier `sum(monto)` y rompe la regla de que todo dinero derivado vive en `lib/queries/saldo.ts` |
| D-2 | ¿En qué fecha resta de la caja? | En la **fecha de la devolución**: los cierres contables son a fin de mes (GC-44) y el mes del pago ya se reportó |
| D-3 | ¿Qué pasa con el deal? | Devolución total → **Cierre perdido** con motivo; parcial → el deal queda donde está y el saldo se recalcula |
| D-4 | ¿Y la comisión del closer? | Solo una devolución **total** quita comisión: se descuenta en el mes de la devolución la comisión de esa venta, nunca más. Una devolución parcial no toca la comisión (la venta y su valor vendido siguen, D-3 y D-5) (la comisión es % del valor vendido, ADR 0065) |
| D-5 | ¿Cuenta como venta? | Una venta devuelta en total deja de contar como venta desde la fecha de la devolución; el embudo muestra que se cayó. Una devolución parcial, aunque sea grande, no cambia el conteo: sigue siendo venta |
| D-6 | ¿Quién puede registrarla? | Quien administra (gerente, developer) y el closer en los deals que puede trabajar, igual que un abono (`puedeRegistrarAbono`, `lib/deals/permiso.ts`): con comprobante obligatorio (D-7) y la vista previa con confirmación de toda acción de la ficha. La capacidad vive en una función central, nunca en comparaciones de rol |
| D-7 | ¿Lleva soporte? | Sí: comprobante del reembolso como archivo o link, con la tabla `archivos` y el flujo de subida del 239 (ADR 0085) |
| D-8 | ¿Tope? | No se devuelve más de lo abonado vigente del deal; un centavo más se rechaza, igual que el sobrepago |

## Alcance (cuando D-1 a D-8 estén cerradas)

- Tabla de devoluciones colgando del deal, con el molde de rastro (`crearConRastro`) y anulación propia (una devolución
  mal tecleada también se anula, ADR 0026).
- La caja, el saldo, la comisión y las ventas la leen desde **un solo módulo** (`lib/queries/saldo.ts` y los
  universos de `metricas-filtros.ts`), con test comparativo como el de `tests/saldo-centralizado.test.ts`.
- La lista detrás de cada cifra (ADR 0067) muestra la devolución.
- Botón en la ficha (sección de pago) para quien administra.
- Un ADR nuevo: devolución ≠ anulación.

## Avance

- **8-dic (decisión de desarrollo):** desarrollo aprueba D-1 a D-8 tal como están escritas; la recomendación del 14-oct deja de ser propuesta. Como toca dinero, Gerencia las ratifica antes de construir.
- **8-dic (noche, decisión de desarrollo, revisión punto por punto):** D-1, D-2, D-3, D-5, D-7 y D-8 confirmadas. D-4 precisada: el closer pierde la comisión de esa venta solo si la devolución es total; una parcial no la toca. D-5: una devolución parcial grande sigue contando como venta. **D-6 cambia:** el closer también registra devoluciones, con las mismas restricciones que cualquier acción de su deal (comprobante, vista previa, confirmación).

- **19-dic (decisión de desarrollo, al construir):** D-4 y D-5 se leen con la regla vigente de Cierre Perdido (DA-1): una devolución total mueve el deal a Cierre Perdido y la venta y su comisión salen de todos los periodos, también del mes en que se vendió; no hay descuento aparte en el mes de la devolución. Solo la caja se ancla a la fecha de la devolución (D-2). Se descartó dejar la venta en su mes original y descontarla después porque obligaba a cambiar la definición única de venta.

- **19-dic (construido, PR #370):** tabla `devoluciones` (0197) y vistas del MCP (0198) aplicadas en producción con el ok de desarrollo; ficha, MCP (`registrar_devolucion`, `anular_devolucion`), caja neta por fecha, saldo neto y ADR 0163. Revisión adversarial de Codex: un hallazgo (fecha futura), corregido. Queda fuera, para otro ticket: el aviso de reembolso de la pasarela absorbido del 453, que ahora tendría una tercera salida (registrar la devolución).

## Done cuando

- [x] Registrar una devolución resta de la caja en su fecha, no en la del pago, y la caja del mes del pago no cambia. `movimientosDeCaja` (`lib/queries/metricas-filtros.ts`); test «242: una devolución resta de la caja en SU fecha» en `tests/metricas-con-filas.test.ts` (cifra y lista cuadran).
- [x] Una devolución total mueve el deal a Cierre perdido y deja de contar como venta desde esa fecha. Flecha DV del sistema con el motivo de pérdida elegido; venta y comisión con la regla vigente de Cierre Perdido (decisión del 19-dic). Test (b) de `tests/deals-devoluciones.test.ts`.
- [x] Anular un abono sigue funcionando igual y sigue siendo otra cosa. Sin cambios en `anularAbono` salvo la reja que impide dejar más devuelto que abonado (test «anularAbono con devoluciones»); la suite de abonos sigue verde en el CI de #370.
- [x] No se puede devolver más de lo abonado vigente. Tope en lo abonado neto de la línea, ni fechas futuras: test (a) de `tests/deals-devoluciones.test.ts`.
- [x] Un closer registra una devolución en su deal y no en uno ajeno; un rol que no trabaja leads no puede (probado forjando la petición). `puedeRegistrarDevolucion` en el servidor (ficha y MCP); test (c) de `tests/deals-devoluciones.test.ts` y `tests/mcp-acciones-devoluciones.test.ts`.
- [x] El comprobante del reembolso se sube y se respalda en Drive como cualquier otro. Subida con `pedirSubidaParaAbonoAccion` y respaldo en `lib/archivos/respaldo.ts`; test en `tests/respaldo-comprobantes.test.ts`.

## Anotaciones

A-149.
