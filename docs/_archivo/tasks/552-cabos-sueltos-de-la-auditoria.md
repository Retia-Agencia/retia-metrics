---
id: 552
etapa: mcp
serves: "ADR 0119: operar el CRM sin que una falla ajena lo trabe ni deje datos a medias"
depends: [545, 549, 550]
status: done  # 19-dic: los 15 puntos en main (#312, #313, #314); el «Queda abierto» se soltó (desarrollo, 19-dic)
pedido_por: "desarrollo, 10-dic: el MCP debe ser rápido y confiable"
usuarios: "closers y gerencia"
pantalla: "ninguna nueva"
medida_de_uso: "errores de `mcp_llamadas` y de los webhooks de Calendly"
---

# 552 · Cabos sueltos de la auditoría

Casos poco frecuentes o que hoy pesan poco. Cada uno es independiente.

1. **Calendly sin límite de espera** (`lib/calendly/escritura.ts`). La reserva corre dentro de la transacción: si Calendly se cuelga, el
   deal queda bloqueado y una conexión ocupada hasta un minuto.
2. **Calendly reenvía una cita conocida de un deal anulado** y el webhook falla (`lib/calendly/colgar-llamada.ts`, rama `existente?.dealId`).
3. **Separar un correo mientras su deal está anulado** y recuperar el deal después deja dos deals vivos con el mismo envío de origen
   (`lib/ingesta/separar.ts`).
4. **Una venta anulada antes de que corra el envío a Meta** queda omitida, y recuperarla no la vuelve a poner en la fila
   (`lib/meta-capi/enviar.ts`, `disparo.ts`). Igual con una cortesía marcada por error: la venta real de después no se reporta.
5. **La bandeja hace dos consultas por cada llamada suelta** (`lib/queries/inbox.ts`).
6. **`comision_por_linea` no tiene límite de página.**
7. **Dos abonos de la misma fecha cambian de orden** entre una carga y otra en Students y en la ficha del deal.
8. **El ADR 0119 no nombra como excepción los recursos de todos los programas**, que solo se editan en la app.
9. **Anular un abono de un deal en A futuro falla** si le queda otro vigente: responde 422, «no puede pasar de A futuro a Ganado Pago
   Parcial» (`lib/deals/etapa-por-abonos.ts`). Reproducido en la base local.
10. **Anular la línea de una cortesía deja la marca de cortesía puesta**: el deal vuelve a Atendido y rechaza todo abono con
    409, también con otro SKU asignado. Reproducido en la base local.
11. **El rastro dice «app» cuando fue el MCP** en el reclamo al mover a En gestión (`lib/deals/cambiar-dueno.ts`) y al dar por atendida una
    llamada (`lib/deals/mover-etapa.ts`).
12. **`separar_contacto` no devuelve los ids** de la persona y el deal que crea.
13. **El registro por columna no nombra dos caminos:** un abono puede crear la línea del deal, y agendar o reagendar por Calendly puede
    adoptar una llamada suelta (`lib/crm/columnas.ts`).
14. **Un `orden` o `campos` mal escrito en `consultar_hechos` le lista a pauta dimensiones que no puede usar.** Son solo nombres.
15. **`DatosRegistrarAbono.nota` ya no la lee nadie** (`lib/deals/abonos.ts`): se borra.

## Revisado y descartado
- Índice en `abonos.linea_id`: con el volumen de hoy ahorra milisegundos.
- «Tiempo en etapa» cuenta un error y su corrección como tiempo real: son muy pocos movimientos para mover la cifra.
- Reclamar una venta directa caída: hoy nada escribe `venta_directa_en`. Se decide al conectar la pasarela (ADR 0133, D5).

## Done cuando
- [x] Cada punto corregido tiene un test que falla sin él, o dice por qué no lo necesita. Sin test, con su porqué en el PR: 7 (PGlite
  devuelve los empates en orden de inserción: el test pasaría sin el arreglo), 8 (solo docs), 13 (lo guardan el typecheck de
  `lib/crm/columnas.ts` y `tests/columnas-clasificadas.test.ts`) y 15 (borrar el campo lo guarda el typecheck).

## Decisiones al implementar (13-dic)
- **10:** anular o quitar la línea de una cortesía le quita la marca en la misma operación (ADR 0117); recuperarla la devuelve solo si
  el deal vuelve a Completo. Las dos cosas son de quien administra (`esAdministrador`, como marcarla): a un closer se le rechaza con 403. Cambiar el SKU de una cortesía, o reemplazar su línea, responde 409: primero se deshace la cortesía.
- **3:** separar con el deal anulado sigue permitido; recuperar ese deal se rechaza si su envío de origen ya abrió otro deal vigente
  (un envío abre un solo deal).
- **4:** una venta anulada antes del envío a Meta vuelve a la fila si se recupera dentro de la ventana de 7 días de Meta.
- **9:** anular un abono no mueve un deal en A futuro (ADR 0143). Recuperar un abono hacia A futuro sigue rechazado (ticket 545: ahí el
  deal no recibe pagos); solo una cortesía que pasó a A futuro vuelve sin la marca y sin moverse.

## Riesgo conocido, soltado (desarrollo, 19-dic)
- Calendly reenvía la cita de una llamada **anulada** cuyo deal sigue vigente: vuelve a correr los efectos sobre el deal
  (reemplaza citas, reasigna dueño, puede mover a Agendado). Al 19-dic ninguna llamada de Calendly anulada tiene el deal vigente,
  así que no hay caso que lo dispare. No se construye: si pasa, se ve en el rastro del deal (dueño o etapa) y se corrige a mano.
  Si llega a repetirse, el arreglo es ignorar la llamada anulada en `lib/calendly/colgar-llamada.ts`, como ya se hace con el deal anulado.
