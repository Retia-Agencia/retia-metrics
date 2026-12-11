---
id: 545
etapa: mcp
serves: "ADR 0117 punto 5: una anulación se deshace, en la app y por el MCP"
depends: []
status: done  # 10-dic: PR #302 mergeado, migración 0184 aplicada
---

# 545 · Deshacer una anulación

## Por qué
Hoy nadie recupera un abono, una cita, una línea o un deal anulado por error, ni en la app: se registra de nuevo y se pierde su
historia. Con lotes, un error anula muchos de una vez.

## Decisión
1. «Deshacer» sobre una anulación quita la marca y recalcula lo mismo que recalculó al anular. Es el mismo gesto de la ficha y la
   misma `deshacer_evento` del MCP; cambia `lib/deshacer/registro.ts`, donde hoy dice «Una anulación no se deshace».
2. **Deshace exactamente lo que esa anulación tocó.** Anular un deal anula sus citas, y anular una línea anula sus abonos. Para no
   revivir lo que ya estaba anulado, las filas de una misma operación comparten una marca en `change_log`. Las anulaciones viejas no
   la tienen: se recupera solo el registro pedido y se avisa.
3. **Si otro ocupó su lugar, se rechaza y dice cuál:** la persona ya tiene otro deal abierto en el programa, o el recurso permanente
   ya fue reemplazado. El índice único de la base es la última barrera, pero el mensaje llega antes.
4. Orden: un abono no se recupera si su deal o su línea siguen anulados.
5. Quién: el mismo permiso de deshacer del ADR 0117, punto 6.
6. Deshacer sigue sin deshacerse: para volver a anular, se anula otra vez.
7. Si al anular la cita se canceló su reserva en Calendly, la reserva no vuelve: la cita se recupera como cancelada y el aviso
   ofrece agendar otra.

## Done cuando
- [x] Anular y recuperar deja etapa, saldo, ventas y entró a caja iguales que antes, para abono, línea, cita, actividad y deal
  (`ANULABLES` en `tests/deshacer.test.ts`; abono y deal, también en pantalla con la base local).
- [x] Un deal con una cita anulada desde antes vuelve sin revivir esa cita.
- [x] Recuperar con otro deal abierto responde 409 y enlaza ese deal.
- [x] El historial muestra la anulación y quién la deshizo.
- [x] Recuperar una cita cuya reserva se canceló no la muestra como agendada, tampoco si su fecha ya pasó.
