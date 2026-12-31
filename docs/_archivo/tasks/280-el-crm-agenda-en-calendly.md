---
id: 280
etapa: llamadas
serves: "Agendar, reagendar y cancelar desde el CRM crea, mueve y cancela la cita real en Calendly, con su Meet y su correo al lead, en cualquier estado del deal (closer C y gerencia, grupo Nuevos closers Retia, 14 y 19-oct; desarrollo, 19-oct)"
depends: []
status: done  # 9-dic: 20 reagendas reales de closers desde el CRM, confirmadas por los webhooks de Calendly
---

# 280 — El CRM agenda, reagenda y cancela en Calendly

Decisión: **ADR 0096**. Léelo antes de empezar; no se re-litiga.

## Por qué

Reagendar en la ficha crea una llamada que solo existe en la base: el lead no recibe nada y no hay Meet. Los closers
reagendan a mano en Calendly y a veces Calendly no los deja (cita en curso o pasada). Gerencia quiere poder reagendar en
cualquier momento.

## Qué se construye

1. **Cliente de escritura de Calendly** en `lib/calendly/` (un módulo; nadie más hace `POST` a Calendly):
   - `horasDisponibles(programa, eventType, desde, hasta)` → `GET /event_type_available_times` (máx. 7 días por
     consulta en la pantalla; la API acepta hasta 31).
   - `reservarCita(programa, { eventType, startTime, lead, tracking? })` → `POST /invitees`. Invitado: nombre y correo
     principal del lead, `timezone: "America/Bogota"`. Sin `location` en el round robin; en un evento personal, la
     `location` del evento (`google_conference`). Si el evento tiene preguntas obligatorias, se llenan con datos del
     lead (teléfono) o falla ruidosamente diciendo cuál falta.
   - `cancelarCita(programa, uuidEvento, motivo)` → `POST /scheduled_events/{uuid}/cancellation`; `Event in the past`
     y `already canceled` se devuelven como resultados, no como excepciones.
   - El token sale del lector que ya existe (el 278 lo moverá; este ticket no lo espera).
2. **Qué evento toca** (`eventoParaAgendar(deal)`, puro, con test): etapa en `ETAPAS_DE_SETTEO` → round robin del
   programa, resuelto desde `programs.calendly_url` contra el `scheduling_url` de sus event types (si no hay uno
   exacto y único, error visible) y con `tracking.utm_content = codigoDeDeal(deal.id)`; cualquier otra → el evento
   personal del dueño en `miembros_programa`.
3. **Migración:** `miembros_programa.calendly_event_type` (texto, URI, nulo). La genera y aplica la sesión principal.
4. **Selector del evento personal** donde hoy se edita la membresía y su correo de Calendly: lista por API los eventos
   del usuario de Calendly de ese correo en la organización del programa. Escribe con rastro (molde del catálogo).
5. **Acciones en `lib/deals/llamadas.ts`** (reutilizar `dealAbiertoDelActor`, `unaCitaMueveAAgendado`, `moverEtapa`):
   - `agendarEnCalendly(deal, startTime)`: deal sin cita `agendada` (setteo, Re-agenda, Seguimiento). Reserva → crea
     la llamada con `huellaFila = huellaDeCita(uuidInvitado)`, `origen: "calendly"`, fecha, host y `linkCalendly` =
     link del Meet. En setteo **no** cambia el dueño: lo hace el webhook (ADR 0076).
   - `reagendarLlamada` pasa a: reservar → transacción (vieja `reagendada` con motivo + nueva como arriba) → si la
     vieja es futura y tiene huella de Calendly, cancelarla. Si la cancelación falla, nota del sistema en el deal y
     acción "reintentar cancelación".
   - Cancelar una cita futura desde el CRM la cancela en Calendly (motivo como `reason`).
   - Ya no se aceptan fecha libre ni `linkCalendly` tecleado en estas acciones.
6. **Webhook (`lib/calendly/colgar-llamada.ts`, `eventos-de-cita.ts`):** un `invitee.created` cuya huella ya existe se
   adopta (no duplica); llega antes o después de la escritura del CRM, en los dos órdenes. El `invitee.canceled` de una
   llamada ya `reagendada` no la toca (confirmar con test que sigue así).
7. **Diálogo** (Agendar / Reagendar en la ficha del deal): días → huecos disponibles del evento que toca → confirmar;
   dice con quién queda la cita ("Round robin del programa: Calendly asigna el closer" o "Tu agenda"). Cliente sin
   valores de `lib/` que carguen la base: corre `npm run build`.

## Spike antes de construir (con el token de Confianza, pide el ok de desarrollo porque escribe)

- Reservar con el token del **owner** en el evento personal de otro miembro: ¿lo permite? Si no, este diseño cambia.
- Una reserva de prueba en un hueco real y su cancelación: payload del webhook, `rescheduled`, link del Meet en
  `location.join_url`, correo al invitado (usar un correo propio).

### Resultado del spike (19-oct, Confianza, ok de desarrollo)

- ✅ **El token del owner (creador C) reserva en el evento personal de otro miembro (closer C):** `POST /invitees`
  → 201, host closer C, `google_conference` con `join_url`, `rescheduled: false`. El diseño se sostiene.
- `tracking` exige **las seis llaves** (`utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`,
  `salesforce_uuid`); las que no se usan van en `null`. Sin ellas, 400.
- La pregunta de texto del evento no es obligatoria; se puede omitir o llenar.
- El webhook vivo creó la llamada `suelta` con huella `calendly:<uuid>`, host y fecha, **pero sin el link del Meet**
  (`link_calendly` vacío): el 280 guarda el `join_url`, en la reserva del CRM y en el webhook.
- Cancelar → 201 y el webhook marcó la llamada `cancelada`. La cancelación sale **a nombre del dueño del token**
  (`canceled_by: "creador C"`, `canceler_type: host`), y eso lo ve el lead en el correo. El `reason` se manda
  neutro (sin nombres internos). Cancelar otra vez → **403** `Event is already canceled` (no 409): se trata como éxito.
- Sin probar: cancelar un evento pasado (documentado como `Event in the past`).
- Residuo en producción: la llamada suelta cancelada `0953a21e-f3e8-4151-a045-187e7c084615` (Confianza, sin deal),
  anulada el 19-oct con rastro (motivo: cita de prueba del spike).

## Uso real en producción (9-dic, solo lectura, orquestadora «Operación del closer»)

Las reagendas reales desde el CRM ya ocurrieron y reemplazan la reagenda de prueba con closer C:
- **varias reagendas hechas por closers desde la ficha** desde el 19-oct (`change_log` de `calls.resultado` → `reagendada`
  con `user_id` de persona, sin developer): closer C, closer E, closer A, closer B. Las de desarrollo del 2-dic son el relleno
  `relleno_reagenda`, no cuentan.
- **La cita nueva existe en Calendly una sola vez:** en 15 de las 20, la llamada nueva nace en el mismo minuto con huella
  `calendly:<uuid>` y ninguna otra fila con esa huella (sin duplicado entre la escritura del CRM y el webhook). Las 5
  restantes, de octubre y noviembre, no tienen huella: se pusieron fuera de Calendly.
- **Calendly lo confirma con sus propios webhooks** (`sobres_crudos`, origen `calendly`): la cita nueva llega con su
  Google Meet (las dos de closer A del 8-dic y la del 1-dic), y la vieja futura llega cancelada con `canceler_type: host`
  (revisadas cinco: 3c0b2731, 3af6a9cf, 82b24edc, 73e7224e, 6efd5d31), que es la cancelación del CRM con el token del owner.
- **Recorrido del diálogo en `dev:local`:** el selector abre, pero en local no puede reservar porque el token de Calendly es
  falso (401, recorrido del 153 el 8-dic). El uso real de cuatro closers en producción reemplaza la reserva local.

## Done cuando

- Tests: `eventoParaAgendar` en los dos sentidos; reagenda con la API simulada en sus tres fallos (reserva falla →
  nada escrito; CRM falla → webhook la cuelga sin duplicar; cancelación falla → aviso y la vieja no cuenta); vieja
  pasada no se cancela; webhook en los dos órdenes con la misma huella; guardián: ningún `fetch` a
  `api.calendly.com` con método de escritura fuera del módulo del cliente.
- Recorrido en `dev:local` del diálogo (clic en todo, consola limpia) y una reagenda real en producción con closer C,
  verificada en su Calendly.
- Typecheck, lint, build y tests del cambio limpios; checkpoint verde.

## Fuera de alcance

- Marcar no-show en Calendly. Reasignar el dueño desde el CRM al agendar en setteo. Una cola de reintentos.
