---
id: 530
etapa: mcp
serves: "restricciones.md (fuentes de verdad) · docs/mcp.md §4 (efectos externos) · hallazgo del brief del MCP del 9-dic"
depends: []
status: done  # 9-dic: PR #256 mergeado
---

# 530 · Agendar con Calendly no deja citas huérfanas

## Por qué
Al agendar o reagendar con Calendly, `reservarCita` (POST `/invitees`, `lib/calendly/escritura.ts`) corre **dentro** de la
transacción del CRM (`lib/deals/agendar-llamada.ts:85-86`, el comentario lo reconoce). Si la reserva sale bien y la transacción
falla después (tope de 15 s, huella cambiada, error de base), la cita queda en Calendly y el lead recibe la invitación a una
llamada que el CRM no tiene. Es la misma función para la ficha del deal y para el MCP, así que afecta a los dos. Con todo el
equipo agendando desde Claude, la probabilidad sube.

## Decisión
**No se cancela; el webhook es la fuente de verdad (desarrollo, 9-dic).** La revisión del PR #256 confirmó que el webhook de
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
   transacción fallida, que dice que la cita existe en Calendly y el CRM no la había registrado. Al reagendar dice además
   que la cita anterior sigue activa en Calendly hasta que el webhook registre la nueva. Si la nota también falla, solo
   queda el log.
3. Si el CRM sí tiene la cita en el deal (la escritura respondió error después de su commit, o el webhook ya la colgó), la
   reserva no es el problema: sale el error original. Se verifica por la huella del invitado (`huellaDeCita`, el uuid se
   anota apenas se lee el cuerpo del POST, antes de pedir el evento) y por la fecha solo si ese cuerpo no se pudo leer: al
   reagendar a la misma hora, la cita vieja sigue agendada tras el rollback y la fecha daría un falso sí.

Una pieza central en `lib/deals/agendar-llamada.ts`: quien reserva anota la reserva aceptada (`anotarReserva`, obligatorio en
`reservarParaDeal` y `citaElegida`; `reservarCita` la avisa con `alAceptar` apenas Calendly responde 2xx), y quien abre la
transacción la envuelve en `avisandoReservaSinRegistrar`, que lanza `ReservaSinRegistrar`. La usan la ficha (agendar,
reagendar, mover con hecho agendado) y `confirmar_cambio` del MCP. Nada se cancela en Calendly dentro de una transacción:
agendar y reagendar en la ficha envuelven solo la escritura (`agregarLlamadaSinCalendly`, `reagendarLlamadaSinCalendly`), y
`moverConHecho` usa `agregarLlamadaSinCalendly` y devuelve las `citasACancelar`; las citas viejas se cancelan después del
commit, como el `diferido` del MCP.

## Done cuando
- [x] Con un Calendly falso, por `confirmar_cambio`: la transacción falla después de reservar, `cancelarCita` NO se llama, la
  nota queda en el deal y el `aviso` dice que la cita sí quedó (test).
- [x] Un webhook `invitee.created` posterior de esa reserva cuelga la llamada del deal, sin duplicados: ya lo prueban
  `tests/calendly-colgar-llamada.test.ts` («el correo del lead cuelga la llamada de su deal…» y «la misma cita dos veces no
  duplica la llamada»); la escritura fallida no deja nada porque hace rollback.
- [x] Si el webhook ya registró la reserva en el deal (misma huella), sale el error original y no queda nota (test).
- [x] Al reagendar a la misma hora, la cita vieja no cuenta como registrada y la nota dice que la anterior sigue activa (test).
- [x] Mover con hecho agendado: si el motor rechaza después de reservar, la cita reemplazada no se cancela en Calendly y el
  error dice que la nueva quedó (test en `tests/acciones-ficha-deal.test.ts`, rojo con el código anterior).
- [x] `reservarCita` avisa la reserva aceptada aunque falle la lectura del evento, y no la avisa si Calendly la rechaza (test).
- [x] El camino feliz no cambia: `tests/mcp-acciones-cohorte-deal-calendly.test.ts` sigue verde.
- [x] `tests/calendly-escritura-guardian.test.ts` sigue verde (solo `escritura.ts` y `suscripcion.ts` escriben en Calendly).

**9-dic (revisión adversarial de Codex sobre todo lo del día):** una reagenda que Calendly acepta (2xx) con el cuerpo ilegible no tiene huella; la verificación caía a la fecha y, a la misma hora, la cita vieja daba un falso «ya está registrada» (error genérico, sin nota ni `ReservaSinRegistrar`). Arreglado en #263 (301c5f3a): una reagenda sin huella nunca cuenta como registrada. El test dueño de «reagendar a la misma hora» cubre los dos casos. Los otros dos hallazgos de esa revisión quedan aceptados: el bloqueo OAuth lo cubre el paso 4 de `docs/operations.md` (revoca las conexiones vivas) y `reconciliarCalendly` lee un solo identificador por envío (0 envíos con dos, límite escrito en el código).
