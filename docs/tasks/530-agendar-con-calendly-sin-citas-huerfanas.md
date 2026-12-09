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
**Compensar, no reordenar.** Si la transacción falla después de reservar, se cancela la reserva con la función de cancelación
que ya existe, con un motivo que lo diga. Si la cancelación también falla, queda un rastro durable fuera de la transacción
fallida (el mismo mecanismo de «quedó pendiente y el deal tiene una nota para reintentar» que ya usa la cancelación diferida,
`lib/mcp/herramientas/acciones.ts:322-336`), para que alguien lo vea. Alternativa descartada: reservar después del commit; el
CRM diría «agendada» sin cita en Calendly, y el closer se presenta a una llamada que el lead no tiene. Es peor.

## Done cuando
- [x] Con un Calendly falso: la transacción falla después de reservar y la reserva se cancela una vez (test).
- [x] Si la cancelación también falla, queda el rastro durable (test).
- [x] El camino feliz no cambia: `tests/mcp-acciones-cohorte-deal-calendly.test.ts` sigue verde.
- [x] `tests/calendly-escritura-guardian.test.ts` sigue verde (solo `escritura.ts` y `suscripcion.ts` escriben en Calendly).

## Cómo quedó (9-dic, en PR)
- `lib/deals/agendar-llamada.ts`: quien reserva (`reservarParaDeal`, `citaElegida`) registra con `alFallar` la cancelación;
  quien abre la transacción la envuelve en `compensandoSiFalla`, que si falla cancela cada reserva una vez con el motivo
  «No se pudo registrar la cita» y relanza el error original. `alFallar` es obligatorio: ningún llamador reserva sin decir
  quién compensa.
- No cancela si el CRM sí guardó la cita en el deal (error después del commit, o el webhook ya la colgó).
- Si la cancelación falla: nota del sistema en el deal, escrita con la base de afuera (sobrevive al rollback). En el MCP la
  fila rechazada lo avisa cuando el error es de negocio.
- La ficha (agendar, reagendar, mover con hecho agendado) y `confirmar_cambio` del MCP envuelven su transacción ahí.
