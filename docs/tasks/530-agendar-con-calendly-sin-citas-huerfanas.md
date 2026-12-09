---
id: 530
etapa: mcp
serves: "restricciones.md (fuentes de verdad) · docs/mcp.md §4 (efectos externos) · hallazgo del brief del MCP del 9-dic"
depends: []
status: todo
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
- [ ] Con un Calendly falso: la transacción falla después de reservar y la reserva se cancela una vez (test).
- [ ] Si la cancelación también falla, queda el rastro durable (test).
- [ ] El camino feliz no cambia: `tests/mcp-acciones-cohorte-deal-calendly.test.ts` sigue verde.
- [ ] `tests/calendly-escritura-guardian.test.ts` sigue verde (solo `escritura.ts` y `suscripcion.ts` escriben en Calendly).
