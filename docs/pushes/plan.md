# Pushes directos al lead por WhatsApp oficial (plan del 15-dic-2026)

**Estado:** aprobado por desarrollo el 15-dic, sin construir. Sigue el 570. Gerencia todavía confirma los textos y las horas; no bloquea.

**Acción central:** gerencia arma en el CRM los mensajes que recibe quien agenda; salen solos del número oficial, el lead confirma
con un botón y el CRM queda al día.

**Problema.** Juanito le manda cada push al closer y el closer lo reenvía a mano. Nadie sabe si salió, si llegó ni si el lead
contestó. Cambiar un texto o una hora exige tocar código.

**No hace.** No hace envíos masivos ni mensajes sin una cita detrás. No contesta por el closer. No reemplaza el audio de
presentación (Push 8) ni los avisos internos de Juanito. No toca los otros programas hasta cerrar el piloto de Comunicarte.

## Qué es un push

Una fila del programa que gerencia crea, cambia, prende y apaga. Ninguno vive en el código.

| Parte | Opciones |
|---|---|
| Cuándo | Al agendar · al reagendar · X minutos, horas o días antes o después de la cita · N días antes o después a una hora fija |
| A quién | Todos, o solo: citas de ciertos días de la semana · sin confirmar o confirmadas · según el resultado, si va después de la cita |
| Freno | «No enviar si ya salió otro push en las últimas N horas», opcional |
| Mensaje | Texto con datos de una lista cerrada (nombre, closer, fecha, hora, link de la llamada, programa) |
| Archivo | Ninguno, o uno: video, imagen o PDF. WhatsApp admite uno solo por mensaje |
| Botones | Confirmar, Reagendar o abrir un link. Los dos primeros actúan en el CRM |

La pantalla muestra **qué recibiría una cita de ejemplo y a qué hora**, antes de prender el cambio.

**Pushes con los que se propone arrancar** (los confirma gerencia; son datos, no bloquean la construcción): al agendar, con brochure en
PDF, link del video largo y botones · viernes 16:00 para las citas del lunes · víspera 19:00 · mañana de la cita 6:30, con el video
corto de la creadora · 1 hora antes, con el link.

## Reglas del motor

Valen para cualquier push. Vienen de Juanito (auditado el 15-dic, commit 88e712a); **en negrita, lo que cambia.**

1. **Teléfono.** Manda el del formulario; el de Calendly es el segundo. **Si las dos fuentes coinciden en uno, gana ese.** Diez
   dígitos que empiezan en 3 reciben +57. **Si el primero no tiene WhatsApp, se prueba el segundo solo**; avisa si fallan los dos. Una cita sin persona asociada (reservó con un
   correo que el CRM no conoce) usa el teléfono que dejó en Calendly.
2. **La hora se calcula al momento, no se guarda.** Cada minuto el motor cruza pushes prendidos con citas vivas y envía lo que toca.
   Así un cambio de horario, una reagenda o una cancelación aplican de inmediato, sin nada que reprogramar.
3. **Uno por cita y push**, garantizado por la base. Prender o crear un push nunca manda lo atrasado.
4. **Horario.** Lo que depende de agendar espera a la franja del programa (7:00 a 21:00). Lo que depende de la cita sale a su hora.
   **Nada «antes» sale después de que la llamada empezó.**
5. **Antes de enviar** se revisa en Calendly que la cita siga viva y se completa el link si el CRM no lo tiene. Si Calendly tampoco lo
   tiene, el push que lleva el link no sale y avisa al closer.
6. Sin plantilla aprobada no envía y avisa; nunca usa la de otro programa. Sin nombre, saludo neutro. Siempre «hora Colombia».
7. Respeta los números bloqueados. Hay pausa por programa y por push.

## Cuando el lead responde o algo falla

- **Responde lo que sea:** el CRM le asigna el chat en Kapso al closer de la cita y Juanito le escribe qué dijo, con el link que abre
  ese chat. Si no se pudo asignar, el aviso le pide que se lo asigne. Varios mensajes seguidos hacen un solo aviso.
- **Confirmar:** la llamada queda confirmada. **Reagendar:** recibe el link de Calendly; la cita nueva entra como siempre.
- **Falla:** Juanito avisa al grupo de ventas qué push, a quién, por qué, el segundo número si existe, y el link con el texto listo.
  El archivo va en un link aparte: wa.me no adjunta.
- **Un push con el link de la llamada sin entregar a los 10 minutos** también avisa: un celular apagado no devuelve error.

## Decisiones

| Decisión | Por qué | Se reabre si |
|---|---|---|
| El CRM decide y envía; Kapso transporta; Juanito solo avisa adentro | Cita, closer y confirmación ya viven en el CRM | Kapso agrega envíos con fecha |
| Un solo Kapso, el de Retia, y cada programa apunta a su número | Cambiar de número o de Meta es cambiar un dato | No previsto |
| Cada número sigue en el Meta de su creador, como hoy, conectado al Kapso de Retia; el Meta de Retia sirve para programas sin Meta propio | El nombre debe [corresponder al negocio](https://www.facebook.com/business/help/757569725593362) o mostrar la relación en la web, y [el límite se comparte](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits) por Meta | Gerencia prefiere centralizar |
| Pushes como datos, con momentos y acciones de una lista cerrada | Gerencia no depende de un developer, y cada opción está probada | Piden un momento que no está en la lista |
| El CRM asigna el chat por [API](https://docs.kapso.ai/api/platform/v1/conversations/create-conversation-assignment) | Pedírselo al closer se olvida | No previsto |
| Bandeja clásica, sin cierre automático a las 24 horas | El closer entra por `inbox.kapso.ai`, donde [la nueva aún no está](https://docs.kapso.ai/docs/inboxes/transition); al cerrarse el chat se pierde la asignación | La nueva llega ahí |
| Cambiar texto, archivo o botones crea una versión y pasa por Meta; cambiar hora o filtros aplica ya | Meta aprueba el mensaje, no el horario. La versión vigente sigue enviando mientras tanto | No previsto |
| Conciliar estados cada 10 minutos | Kapso reintenta un webhook [unos 50 segundos](https://docs.kapso.ai/docs/platform/webhooks/advanced) y lo da por perdido | No previsto |

Enmienda el ADR 0114 (puntos 4 y 10): el CRM sí le escribe al lead, por el canal oficial, y el aviso al closer lleva datos del lead.
El 571 escribe el ADR nuevo, con el siguiente número libre al construirlo.

## Se acepta cuando

1. Gerencia crea un push nuevo con archivo, lo ve aprobado, y le llega a una cita de prueba a su hora, sin un developer.
2. Confirmar marca la llamada; cualquier respuesta le llega al closer en menos de 2 minutos con el chat ya asignado.
3. Un número sin WhatsApp produce un aviso en el grupo con la razón y el link.
4. Tras 3 semanas se compara la asistencia con las 3 anteriores y se decide si sigue Tactical. Exige que los closers registren el
   resultado de cada cita: hoy muchas quedan sin él y la comparación no sería confiable.

## Supuestos por comprobar

- Los formularios dicen que la persona acepta mensajes de WhatsApp y nombran el negocio. Lo afirma desarrollo; falta leer el texto.
- Quién paga los mensajes en cada Meta. Si falla el pago del creador, los pushes de su programa se detienen; la tarjeta Número avisa.
- Calendly entrega el link para reagendar de cada invitado. Falta verlo en un webhook real.

## Orden

570 → 571 → 572. El 573 (Juanito) se construye a la vez que el 572 con el contrato acordado, y se enciende de último.

**Después, no ahora:** Tactical; bandeja de Kapso dentro del CRM. Descartados el 25-dic: 343, 346 y 366 (cancelar a quien no confirmó).
