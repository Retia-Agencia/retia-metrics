# 0145 — Una cita nunca cambia de fecha

- **Estado:** Aceptado · 3-dic-2026 (desarrollo). Propuesto el 2-dic-2026, ticket 502.
- **Enmienda:** [ticket 096](../_archivo/tasks/096-calendly-cuelga-llamadas-de-deals.md) y
  [ADR 0049](0049-calendly-cuelga-llamadas-de-deals.md) en la decisión del 28-sep: «la reagenda mueve la misma llamada».
- **Concreta:** D-16 de `docs/_archivo/hub-simple.md`.

## Contexto

Calendly representa una reagenda como dos invitados: cancela el anterior y crea uno nuevo. El CRM, en cambio,
reemplazaba la fecha y la huella en una misma fila de `calls`. La cita anterior desaparecía de su día y un
resultado ya registrado, como `no_show`, volvía a `agendada`. Esto impedía reconstruir el recorrido de una cita
y hacía que las agendas por `created_at` no cuadraran con la operación.

La reagenda iniciada desde el CRM ya conservaba la cita anterior y creaba otra. Mantener dos modelos según el
origen hacía que la misma pregunta tuviera dos respuestas.

## Decisión

1. **Una fila de `calls` nunca cambia de fecha por una reagenda.** La cita anterior conserva su fecha y huella.
   Si seguía `agendada`, queda `reagendada`; si ya tenía otro resultado, lo conserva.
2. **Toda reagenda crea otra fila `agendada`**, tanto si nace en el CRM como en Calendly. La nueva hereda el deal,
   programa, identidad del lead y responsable aplicables, y recibe la fecha, huella y datos de la cita nueva.
3. **Los dos orígenes usan un único escritor.** La etapa del deal sigue cambiando únicamente por `moverEtapa`; esta
   decisión no agrega transiciones.
4. **El webhook conserva su idempotencia por la huella nueva.** Si existe una sucesora CRM, esa fila también conserva
   su fecha: queda como la anterior del evento y nace una tercera fila con la cita efectiva de Calendly.
5. **La historia previa se rellena desde `change_log`.** Un script con ensayo en seco reconstruye las filas consumidas,
   conserva cualquier resultado distinto de `agendada` —incluidos `no_show` y `cancelada`— y ajusta `created_at`
   para que cada agenda cuente el día en que nació.
   Cada escritura deja rastro con el actor del script y no toca deals ni Calendly.

## Consecuencias

- La historia «lunes no-show, miércoles reagenda» queda en dos filas consultables, no solo en auditoría.
- La agenda cuenta la nueva cita el día de la reagenda; la cita anterior permanece en su día para los análisis que
  necesiten distinguirla.
- Cancelaciones, no-show, Grain, recordatorios y automatizaciones siguen apuntando a una cita concreta por id o por
  su huella; dos filas no vuelven ambigua una huella porque cada invitado de Calendly conserva una distinta.
- El relleno es idempotente mediante `raw.relleno_reagenda` y se aplica únicamente después de revisar su reporte.
