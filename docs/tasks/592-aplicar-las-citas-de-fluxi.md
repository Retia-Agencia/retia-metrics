---
id: 592
etapa: integraciones
serves: "pedido de gerencia, 30-dic-2026"
depends: [591]
status: en curso  # migraciones 0238 y 0239 aplicadas el 1-ene; faltan el merge, conectar los programas y la primera cita real. Spec aprobada el 1-ene; desarrollo delegó la aprobación y los supuestos S1 a S7 quedaron como decididos
pedido_por: "Desarrollo, 31-dic-2026: «que se creen los deals adecuadamente, con el dueño correcto de la llamada, y para el programa que es»"
usuarios: "los closers de los programas con lanzamiento por WhatsApp y gerencia"
pantalla: "Deal, Calls e Inbox, las que ya existen; el identificador de Fluxi en Programa"
medida_de_uso: "a los 30 días: llamadas con origen Fluxi y cuántas siguen sin deal"
---

# 592 · Las citas de Fluxi crean persona, deal y llamada

## Por qué

El agente de Fluxi agenda en el Google Calendar del closer, sin pasar por Calendly. El [591](./591-recibir-avisos-de-fluxi.md)
guarda sus avisos y no aplica ninguno: el closer tendría llamadas que no salen en Calls ni cuentan en el Hub. Debe estar en
producción antes del 12-ene-2027, cuando empiezan las llamadas de venta.

## Qué hace cada aviso

| Aviso | Efecto |
|---|---|
| `appointment.booked`, `confirmed` | Una sola llamada `agendada`, aunque lleguen los dos, a la vez o al revés |
| `appointment.updated` | Con correo nuevo, busca o crea la persona y el deal y le cuelga la cita. Si la cita ya tiene deal y el correo es de otra persona, no se mueve: queda una nota. Con otro closer, cambia el dueño. Con otra hora, es una reagenda |
| `appointment.rescheduled` | Como una reagenda de Calendly: la vieja queda `reagendada` y nace otra con la hora nueva. Si una persona ya marcó la vieja, conserva su resultado |
| `appointment.cancelled` | Como una cancelación de Calendly. Si la persona la retoma (`confirmed` otra vez; un `updated` sin estado no basta), nace otra llamada en el mismo deal. Si alguien ya marcó la llamada, no se toca y queda una nota |
| `lead.qualified`, `disqualified` | No crean nada. Al colgar la cita, su resumen queda como nota del sistema en el deal (se une por `conversation_id`) |
| Cualquiera con `test: true`, asistencia y ventas | Se guardan y no se aplican |

## Decisiones

1. **Mismas reglas que Calendly**, sin copiarlas: emparejar por correo confirmado, dueño = closer de la cita (`closerHost`), una
   cita activa por deal, etapas por `moverEtapa`, nota si cambia el dueño (ADR 0035, 0037, 0049).
2. **Con correo y sin deal abierto, el deal se crea solo**, a diferencia de una cita suelta de Calendly. Nace en Agendado. No se
   inventa un envío de formulario ni se cuenta una aplicación.
3. **El programa sale de `rule_key`**, guardado en cada programa y único. Un `rule_key` sin programa no se adivina: el aviso queda
   con error, visible en Conexión de formularios, y se puede reprocesar al configurarlo.
4. **Mover y cancelar se hace en Fluxi.** Una cita de Fluxi muestra «Abrir en Fluxi» con el enlace que dio el proveedor
   (`https://app.fluxi.co/chatbot?appointment=fluxi:<appointment_id>`) y el CRM no ofrece moverla ni cancelarla. El cambio vuelve por el aviso.

## Supuestos con los que se construye

- **S1. Sin correo**, la cita queda suelta en Calls y en el Inbox del closer, con nombre y teléfono; el deal se crea al llegar el
  correo o a mano. El teléfono solo sugiere: si ya es de otra persona, el deal nuevo lo dice en una nota. Si es falso: hay que unir por teléfono y enmendar el ADR 0035.
- **S2. Quien califica sin agendar** no crea persona ni deal. Si es falso: sube el número de leads del programa.
- **S3. Cuentan en el Hub** como cualquier cita o venta; la llamada dice «WhatsApp (Fluxi)» y el origen que la persona ya tenía se
  conserva. Sin formulario, el deal sale «Sin envío de origen» (ADR 0060); verlo como Fluxi es el [594](./594-el-origen-fluxi-en-el-hub.md).
- **S4. Quien ya compró** y vuelve a agendar sigue la regla de un formulario nuevo: deal nuevo. Si es falso: queda suelta.
- **S5. Cada closer tiene usuario en Fluxi.** Confirmado por el proveedor el 1-ene.
- **S6. El correo del closer en Fluxi es el de su usuario del CRM.** Confirmado por el proveedor el 1-ene. También sirve el de su
  Calendly en ese programa; si no coincide ninguno, la cita entra sin dueño, como hoy con Calendly.
- **S7. Los recordatorios de una cita de Fluxi los manda su agente.** El CRM no le escribe a la persona por ella. Confirmado (1-ene).

## Límites

- El proveedor espera 200 en menos de 10 segundos y puede repetir o desordenar: se ordena por `occurred_at` y un aviso viejo no
  pisa uno nuevo. Si aplicar falla, el aviso queda guardado con su error y se reprocesa; nunca se pierde.
- Una cita de Fluxi nunca se busca ni se cancela en Calendly. Si otra la reemplaza, la nota dice que se cancela en Fluxi. Revisar
  lo que hoy pregunta por `origen = "calendly"`: aviso de agenda nueva, deshacer, anular, auditoría.
- **`event_id` identifica un aviso** (proveedor, 1-ene): si una cita cancelada se retoma, su `confirmed` llega con sufijo `:r1`, `:r2`, y
  `cancelled` igual. El `appointment_id` es el mismo y no hay otro `booked`. Aplicar dos veces el mismo aviso no cambia nada. Si
  cambia una cita cuya llamada se anuló en el CRM, el aviso queda con error hasta recuperarla; si era una suelta descartada, nace otra.

## Plan

1. El identificador de Fluxi en Programa, con su migración, rastro y acción del MCP.
2. `booked`, `confirmed` y `updated`: llamada, persona, deal y dueño, con y sin correo. *Depende de 1.*
3. `rescheduled` y `cancelled`, fuera de orden y repetidos. *Depende de 2.*
4. Deal, Calls e Inbox: origen, «Abrir en Fluxi», sin mover ni cancelar, y la nota del resumen. *Depende de 2.*
5. Hub, MCP y docs: origen propio, `docs/mcp.md`, guías de rol, `docs/tecnica/` y `operations.md`. *Depende de 2.*

## Done cuando

- [x] Con la secuencia de prueba del proveedor sin datos reales, en un test: una persona, un deal en el programa correcto, su dueño y su llamada.
- [x] Falla si: el aviso repetido duplica la llamada; una cita sin correo desaparece; `updated` crea un segundo deal; una cancelación
      vieja pisa una reagenda nueva; un `rule_key` desconocido cae en un programa; un aviso de prueba escribe algo.
- [x] Una cita de Calendly se comporta igual que antes. CI verde.
- [ ] En producción: la primera cita real sale en Calls y en su deal, con el closer correcto, y «Abrir en Fluxi» la abre.
