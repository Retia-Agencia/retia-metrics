---
id: 530
etapa: mcp
serves: "restricciones.md (fuentes de verdad) · docs/mcp.md §4 (efectos externos) · hallazgo del brief del MCP del 9-dic"
depends: []
status: en curso
---

# 530 · Agendar con Calendly no deja citas huérfanas

## Por qué
Al agendar o reagendar con Calendly, `reservarCita` (POST `/invitees`, `lib/calendly/escritura.ts`) corre **dentro** de la
transacción del CRM (`lib/deals/agendar-llamada.ts:85-86`, el comentario lo reconoce). Si la reserva sale bien y la transacción
falla después (tope de 15 s, huella cambiada, error de base), la cita queda en Calendly y el lead recibe la invitación a una
llamada que el CRM no tiene. Es la misma función para la ficha del deal y para el MCP, así que afecta a los dos. Con todo el
equipo agendando desde Claude, la probabilidad sube.

## Decisión
**No se cancela; el webhook es la fuente de verdad (Mani, 9-dic).** La revisión del PR #256 confirmó que el webhook de
Calendly registra TODA reserva que hace el CRM y la cuelga de su deal (`registrarLlamadaDeCalendly` en
`lib/calendly/colgar-llamada.ts`, idempotente por la huella; el deal sale del código en `utm_content` en el round robin, si
no del correo). Así que una reserva cuya escritura falló no queda huérfana mientras el webhook funcione. Cancelarla hace daño:
el lead recibe una confirmación y luego una cancelación, el deal salta de Agendado a Re-agenda, cambia de dueño y suenan dos
avisos por una operación que falló, y si el `created` se procesa después del `canceled` queda una llamada agendada de un
evento ya cancelado.

Lo que sí se hace:
1. Si el error llega después de que Calendly aceptó la reserva (el POST `/invitees` salió bien, también si falla la lectura
   del evento que sigue), la persona ve la verdad y no un error genérico: «La cita sí quedó reservada en Calendly para el
   <fecha> (hora de Bogotá), pero el CRM no alcanzó a registrarla. Se registra sola en unos segundos; no la vuelvas a
   agendar.» Llega a la ficha (el error de la acción) y al MCP (el `aviso` de la fila rechazada), también cuando el error de
   fondo no es de negocio, que va al log y no a la persona.
2. Rastro durable por si el webhook está caído: una nota del sistema en el deal, escrita con la base de afuera de la
   transacción fallida, que dice que la cita existe en Calendly y el CRM no la había registrado. Si la nota también falla,
   solo queda el log.
3. Si el CRM sí tiene la cita en el deal (la escritura respondió error después de su commit, o el webhook ya la colgó), la
   reserva no es el problema: sale el error original.

Una pieza central en `lib/deals/agendar-llamada.ts`: quien reserva anota la reserva aceptada (`anotarReserva`, obligatorio en
`reservarParaDeal` y `citaElegida`; `reservarCita` la avisa con `alAceptar` apenas Calendly responde 2xx), y quien abre la
transacción la envuelve en `avisandoReservaSinRegistrar`, que lanza `ReservaSinRegistrar`. La usan la ficha (agendar,
reagendar, mover con hecho agendado) y `confirmar_cambio` del MCP.

## Done cuando
- [x] Con un Calendly falso, por `confirmar_cambio`: la transacción falla después de reservar, `cancelarCita` NO se llama, la
  nota queda en el deal y el `aviso` dice que la cita sí quedó (test).
- [x] Un webhook `invitee.created` posterior de esa reserva cuelga la llamada del deal, sin duplicados (test).
- [x] `reservarCita` avisa la reserva aceptada aunque falle la lectura del evento, y no la avisa si Calendly la rechaza (test).
- [x] El camino feliz no cambia: `tests/mcp-acciones-cohorte-deal-calendly.test.ts` sigue verde.
- [x] `tests/calendly-escritura-guardian.test.ts` sigue verde (solo `escritura.ts` y `suscripcion.ts` escriben en Calendly).
