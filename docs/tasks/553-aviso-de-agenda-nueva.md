---
id: 553
etapa: avisos
serves: "pedido de gerencia comercial en el grupo de closers, 10-dic-2026"
depends: [509]
status: en main  # 19-dic: #304 en producción y Juanito consulta cada minuto con 200. Falta ver en la base de Juanito (`wa_outbound`, tag agenda-nueva, en el VPS) que salió al menos un aviso real, y la medida de uso del 10-ene-2027
---

# 553 · Juanito avisa cada agenda nueva para llamar de inmediato

## Por qué

Cuando alguien agenda una llamada, la mejor ventana para contactarlo es el minuto siguiente, mientras sigue frente al
celular. Un aviso inmediato a los closers permite llamar «en caliente» y subir la asistencia (show rate).

## Qué se hace

1. **CRM, endpoint con secreto** `POST /api/agendas-nuevas` (mismo encabezado y secreto que `/api/cierre-de-ventas`:
   `x-semaforo-secreto`). Pedido `{}` estricto. Respuesta `{ avisos: [{ llamadaId, texto }] }`, la más vieja primero. Sin
   secreto, 401 sin cuerpo. Solo lectura: no hay migración, tabla, pantalla ni ajuste.
2. **Qué llamadas devuelve** (tabla `calls`): `origen = 'calendly'`, vigente, aún `agendada`, con `fecha_agenda` futura y de
   un programa activo; que entraron al CRM en los últimos 30 minutos **y** cuya reserva según Calendly
   (`reservaDeLlamada`) también es de los últimos 30 minutos, para que un backfill o una reconciliación tardía no anuncie
   una reserva vieja. Todos los closers y todas las cohortes. Una llamada suelta (sin deal) también se avisa, con nombre y
   celular de `calls.raw`.
3. **Qué no se avisa:** la agenda que una persona creó en el CRM (hay una fila de `change_log` de `fechaAgenda` con
   usuario): ese closer ya tiene al lead al teléfono.
4. **Reagenda:** se avisa también, con otro título («Reagendó»), cuando el mismo deal ya tenía otra llamada vigente creada
   antes.
5. **Texto** en `lib/agendas-nuevas/texto.ts` (puro, formato de WhatsApp): programa, nombre, celular (con `+` si son 11 a
   15 dígitos, para que sea tocable), cita en hora de Bogotá, closer y enlace al deal si existe.
6. **Juanito** (su repo): consulta cada minuto, manda cada texto a un destino único `RETIA_AGENDAS_DESTINO` de su `.env`
   en el VPS y deduplica por `llamadaId`. Vaciar esa variable lo apaga.
   12-dic: desarrollo pidió que a setter A le lleguen solo sus llamadas. El pedido admite `{ closerId }` opcional (la llamada
   del closer o, sin closer, la de su deal); `{}` sigue devolviendo todas. Juanito manda el `closerId` de setter A.

## Por qué en el CRM y no en el sondeo de Calendly de Juanito

El sondeo propio de Juanito corre cada 5 minutos y solo ve 48 horas hacia adelante. El CRM recibe el webhook de Calendly
al instante y conoce todas las fechas, así que es la fuente más rápida y completa.

## Done cuando

- [x] `tests/agendas-nuevas-endpoint.test.ts` pasa en el CI (401 sin secreto, avisa la agenda fresca y calla los demás casos, título de reagenda, llamada suelta). CI del PR #304 en verde, 11-dic.
- [x] El endpoint está en `docs/agents/restricciones.md#nada-publico`, `docs/agents/contratos.md` y `docs/operations.md` §3.3.
- [x] Juanito consulta el endpoint cada minuto en producción y recibe 200 (11-dic). Su destino es un closer, por el hilo que ya tenía abierto con Juanito.
- [ ] Primer aviso real entregado. El 11-dic a las 10:18 no había entrado ninguna agenda desde que se prendió. Se ve en la base de Juanito: `wa_outbound` con `tag = 'agenda-nueva'`.
- [ ] Uso medido a los 30 días, el 10-ene-2027 (`restricciones.md#uso-medido`): cuántos avisos salieron y cuántos closers llamaron en los primeros minutos; si nadie los usa, se retira o se justifica por escrito.
