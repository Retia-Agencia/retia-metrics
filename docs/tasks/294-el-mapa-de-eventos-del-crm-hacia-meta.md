---
id: 294
etapa: pauta
serves: "Meta ve cada paso de la operación comercial que el CRM conoce, no solo la venta, para medir y optimizar la pauta por calidad (desarrollo, 22-oct)"
depends: [281]
status: en curso  # 10-dic: Atendido y las correcciones del envío van en su PR; falta que Pauta corrija las URL de Tactical
---

# 294 — El mapa de eventos del CRM hacia Meta

## Por qué

Desarrollo (22-oct): si se puede mandar Atendido, mapear toda la operación comercial a Meta y tener el CRM y Meta en sync.
La API de Conversiones acepta cualquier evento estándar o personalizado, con el mismo `user_data`, `event_id` y `fbc` del
281. La bandeja `eventos_meta` ya sirve: un evento nuevo es un valor del enum y un disparo en `moverEtapa`.

## Mapa propuesto (a decidir con Pauta; sin fuente verificada de qué optimiza cada campaña)

| Paso del CRM | Evento de Meta | Quién lo manda hoy | Propuesta |
|---|---|---|---|
| Envío del formulario | `Lead` / `TypeformSubmit` | Pixel e integración nativa de Typeform | No duplicar |
| Calificado (High) | personalizado `LeadCalificado` | nadie | Candidato fuerte: más volumen que la venta y filtra calidad |
| Agendado | `invitee_meeting_scheduled` | Calendly, por navegador y servidor, deduplicado | No duplicar (ADR 0097, enmienda del 10-dic) |
| Atendido | personalizado `Atendido` | CRM (294) | Hecho |
| No show / Cierre Perdido | personalizado | nadie | Solo para medir, no para optimizar |
| Abonado o Completo | `Purchase` con valor | CRM (281) | Hecho |
| Completo (pago total) | personalizado `PagoCompleto` | nadie | Opcional: separa caja de venta |

## Reglas

- Una sola vez por deal y evento (índice de `eventos_meta`), `action_source: system_generated`, 7 días de ventana.
- Nada se manda si otro canal ya lo manda, salvo deduplicación por `event_id`.
- Meta aprende con ~50 eventos por semana por conjunto: los eventos con volumen (Calificado, Atendido) sirven para
  optimizar; los raros (Purchase, Perdido) para medir.

## Abierto

Qué eventos quiere Pauta y para qué campañas; si conviene "Conversion Leads" (optimización por etapas del CRM) de Meta.

**Recomendación vigente (8-dic, absorbe el 283):** mandar solo Atendido si Pauta lo pide, para optimizar. Schedule ya llega por el pixel de Calendly de la tabla de arriba.

## Avance

- **8-dic (decisión de desarrollo):** Absorbe el 283: la recomendación vigente es mandar solo Atendido si Pauta lo pide para optimizar.
- **10-dic (desarrollo):** pidió verificar la conexión completa con Meta y construir lo que faltara. Qué optimiza la pauta queda
  resuelto con la API de Meta: todas las campañas de agenda activas usan `invitee_meeting_scheduled`. Se construye `Atendido` y
  se corrigen `event_time`, `fbc`, el país, el reintento por lotes y la alarma (ADR 0097, enmienda del 10-dic).
- **Falta, en Meta y no en el CRM (Pauta):** los anuncios de Tactical llevan `&fbclid={{click_id}}` en los parámetros de URL.
  `{{click_id}}` no es una macro de Meta: llega literal y tapa el clic verdadero. Hay que quitar ese parámetro; Meta agrega el
  `fbclid` solo.
