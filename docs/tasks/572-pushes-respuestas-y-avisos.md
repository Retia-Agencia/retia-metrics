---
id: 572
etapa: avisos
serves: "docs/pushes/plan.md · el ADR que escribe el 571 · restricciones nada-publico, deal-central"
depends: [571]
status: todo
pedido_por: "desarrollo, 15-dic: «que sirva también para avisarle al closer asignado de la llamada que el lead respondió (siempre que diga algo, ya sea confirmar, texto libre, etc...) y que le mande el link de kapso para abrir el chat»"
usuarios: "los closers de Comunicarte y su grupo de ventas"
pantalla: "la confirmación en la ficha del deal y en Llamadas, que ya existen; los avisos, por WhatsApp"
medida_de_uso: "select tipo, count(*), avg(entregado_en - created_at) from push_avisos group by 1"
---

# 572 · La respuesta del lead actualiza el CRM y llega al closer

Plan: [`docs/pushes/plan.md`](../pushes/plan.md), sección «Cuando el lead responde o algo falla».

## Qué queda

- El webhook reconoce botón o texto libre y lo ata a la cita por la conversación. Un número sin cita no genera aviso.
- **Confirmar** usa `marcarConfirmacion` (`lib/deals/llamadas.ts`), con un origen propio en el rastro.
- **Reagendar** contesta con el link de Calendly de esa cita. No cancela nada: la cita cambia cuando el lead elige hora.
- El CRM asigna la conversación al usuario de Kapso con el mismo correo del closer. La tarjeta Número (570) lista los closers sin
  usuario en Kapso, para verlos antes de que falle.
- Tabla `push_avisos` y `POST /api/avisos-de-pushes` para Juanito, con el molde de `lib/agendas-nuevas/contrato.ts`: secreto,
  esquema estricto, llave única por aviso y confirmación de entrega. Tipos: respondió, falló, sin entregar, cita sin link (al closer), y el resumen de la
  mañana por closer (cuántas llamadas, cuántas confirmadas).
- Varios mensajes del lead en un minuto hacen un aviso. El texto del lead es un dato: se recorta, nunca se interpreta.
- Excepción nombrada en `docs/agents/restricciones.md`: estos avisos llevan nombre, teléfono y lo que dijo el lead.

## Tests

- Falla si confirmar marca una llamada que ya tiene resultado o de otro programa.
- Falla si la misma respuesta produce dos avisos.
- Falla si un chat sin closer asignable se queda sin aviso.
- Falla si el endpoint responde sin el secreto.

**Fuera:** contestar desde el CRM y guardar la conversación: vive en Kapso.

## Done cuando

- [ ] Confirmar desde un celular real marca la llamada en la ficha en menos de un minuto.
- [ ] Un texto libre deja el chat asignado a su closer y el aviso listo con el link que lo abre.
- [ ] Un número sin WhatsApp deja el aviso del grupo con razón, segundo número si hay, y link con el texto.
