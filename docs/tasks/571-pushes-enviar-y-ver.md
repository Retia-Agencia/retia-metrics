---
id: 571
etapa: avisos
serves: "docs/pushes/plan.md · enmienda del ADR 0114 · restricciones nada-publico, fechas-de-bogota, escala-real"
depends: [570]
status: todo
pedido_por: "desarrollo, 15-dic: que los pushes le lleguen directo al lead desde el número oficial y se configuren y vigilen en el CRM. Problema: el closer los reenvía a mano y nadie sabe si salieron"
usuarios: "los leads con cita de Comunicarte; gerencia y sus closers miran los envíos"
pantalla: "Programa, pestaña «Pushes», y la ficha del deal junto a la llamada"
medida_de_uso: "select estado, count(*) from push_envios where created_at > now() - interval '30 days' group by 1"
---

# 571 · Enviar cada push a su hora y ver qué pasó

Plan: [`docs/pushes/plan.md`](../pushes/plan.md). Implementa las «Reglas del motor».

## Qué queda

- Una función pura: dados los pushes del programa y una cita, dice qué sale y a qué hora. La usan el motor, la lista de próximos
  envíos y la **cita de ejemplo** del formulario, así la pantalla nunca promete algo distinto a lo que sale.
- Un cron por minuto cruza pushes prendidos con citas vivas, reclama cada envío de forma atómica, revalida en Calendly y envía por
  Kapso. Nada se programa por adelantado.
- Tabla `push_envios`: cita, push, versión, teléfono usado, estado y razón. Única por cita, push y teléfono.
- `POST /api/webhooks/kapso`, con firma verificada y sin procesar dos veces el mismo evento: enviado, entregado, leído, fallido.
  Conciliación cada 10 minutos de lo que quedó sin estado final.
- Lista **Envíos**: pasados y próximos, con filtros por estado, push, closer y fecha, y la razón del fallo en palabras. El closer ve
  los suyos.
- Marketing a números de Estados Unidos o a quien lo detuvo queda «omitido» con su razón.
- Modo de prueba por programa que solo envía a números autorizados.
- ADR nuevo con el siguiente número libre, MCP, `docs/mcp.md` y guías de gerencia y closer.

## Tests

- Falla si dos corridas simultáneas envían el mismo push dos veces.
- Falla si una cita cancelada o reagendada recibe el push viejo.
- Falla si prender o crear un push manda mensajes atrasados.
- Falla si el push con el link sale sin link, o si una cita sin persona asociada se queda sin el teléfono de Calendly.
- Falla si un push de antes de la cita sale con la llamada empezada, o uno de «al agendar» sale a medianoche.
- Falla si, con las dos fuentes de acuerdo en un número, sale a otro, o si no se intenta el segundo cuando el primero no tiene WhatsApp.
- Falla si un webhook sin firma válida cambia un estado, o si «entregado» llega tarde y pisa «leído».

**Fuera:** reenviar desde el CRM; el fallo se resuelve por el link del aviso (572).

## Done cuando

- [ ] Un push creado por gerencia le llega a una cita de prueba a la hora que mostró la cita de ejemplo.
- [ ] Cambiarle la hora aplica a las citas ya agendadas. Reagendar y cancelar también se respetan.
- [ ] El costo del cron y de la pantalla está medido en consultas y megas.
