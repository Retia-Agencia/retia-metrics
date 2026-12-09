---
id: 519
etapa: roles
serves: "pedido de Juanjo Gaitán (Customer Success) del 7-dic por WhatsApp · decisión de Mani del 7-dic · ADR 0084 y 0148 · restricciones capacidades-por-rol, rol-en-servidor, gerente-y-closer-disjuntos"
depends: []
status: en main  # 7-dic: PR #178 (39270e45), ADR 0149; bandera de Juanjo encendida y es dueño posible en Comunicarte; falta que Juanjo confirme su vista · 8-dic: recorrido local como CS con la bandera aprobado (menú de closer más Students y Mi espacio; Inbox, Leads, Deals, Calls, Recursos y Students en 200; Hub cerrado; onboarding marca y desmarca en un student ajeno; registrar abono solo en su deal; ficha limpia a 375 px en oscuro)
---

# 519 · Cualquier rol con «Opera como closer» trabaja como closer sin perder lo suyo

## Por qué

Juanjo Gaitán (Customer Success), 7-dic: quiere "todo lo del closer normal": cerrar ventas por WhatsApp, hacer seteo en
diciembre para llenar cupos, ser dueño de deals y registrar la venta con su soporte. Alejo le preguntó si esas ventas
quedaban en el CRM y no quedan: hoy el CS solo ve Students y marca onboarding.

Mani, 7-dic: no se le cambia el rol; se le marca «Opera como closer» y puede adueñarse de deals. Cambiarle el rol a
closer no sirve: perdería el onboarding de todos los students (`puedeMarcarOnboarding`, `lib/deals/permiso.ts:57-63`) y
los avisos de estudiante nuevo, que son del CS (`recibeAvisosDeEstudianteNuevo`, `lib/auth/roles.ts:335`).

La capacidad ya existe a medias:

- `trabajaLeads` ya acepta `operaComoCloser` en cualquier rol menos media (`lib/auth/roles.ts:169-173`, ADR 0107), y
  Ajustes › Usuarios ya deja encender la bandera a un CS (`puedeConfigurarOperaComoCloser`, `lib/auth/roles.ts:203`).
- Pero **las pantallas y acciones operativas piden rol, no capacidad**: `ROLES_DE_OPERACION = ["gerente", "closer"]`
  (`lib/auth/roles.ts:19`) y `requireRole("gerente", "closer")` en 48 lugares (Inbox, Leads, Deals, ficha del deal,
  Calls, Recursos y sus acciones). Un CS con la bandera rebota en todas.
- Y si entrara, `puedeMarcarOnboarding` le quitaría el onboarding general: con `trabajaLeads` en verdadero devuelve
  `false` salvo en sus propios deals (`lib/deals/permiso.ts:61`).
- El menú del CS se arma por la rama `!trabajaLeads` (`lib/nav.ts:191-199`): con la bandera cae a otra rama y hay que
  confirmar que quede con las pestañas de closer más Students y Mi espacio.

## Qué se hace

1. **ADR 0149** (enmienda al 0084 y al 0148): «Opera como closer» suma la operación de closer a cualquier rol que la
   pueda tener, sin quitarle nada de su rol. Las pantallas operativas se abren por la capacidad `trabajaLeads`, no por
   la lista de roles. Párrafo en `docs/agents/restricciones.md#capacidades-por-rol`.
2. **Una guarda de operación por capacidad** en `lib/auth/` (página y acción): entra quien `puedeVerOperacion(rol)` o
   `trabajaLeads(sujeto)`. Reemplaza `ROLES_DE_OPERACION` / `requireRole("gerente", "closer")` en las pantallas y
   acciones de trabajar leads: Inbox, Leads, Deals (tablero, ficha, acciones y CSV), Calls (y su CSV), Recursos,
   colgar llamadas de Calendly. **No** en la configuración del programa, Próxima cohorte ni objetivos (siguen siendo de
   gerente y closer por rol, sin cambio). Los adaptadores MCP de esas pantallas (ticket 348) usan la misma guarda.
3. **El onboarding no se pierde:** `puedeMarcarOnboarding` deja de negarlo a quien trabaja leads cuando su rol marca
   onboarding de todos los students con membresía (el CS). La pregunta "¿su rol marca el onboarding de todo el
   programa?" vive en `lib/auth/roles.ts` como función propia, nunca como `rol === "customer_success"` fuera de ese
   módulo (ADR 0025).
4. **Menú:** un CS con la bandera ve las pestañas de closer (Inbox, Leads, Deals, Calls, Recursos) más Students y Mi
   espacio. `veSoloLoBasicoDelLead` ya deja de aplicarle (incluye `!trabajaLeads`): ve la ficha completa del lead.
5. **No cambia:** la membresía sigue siendo requisito para trabajar leads en un programa si no administra (ADR 0148
   punto 5); los avisos de estudiante nuevo siguen llegando al CS; el round-robin de Calendly solo lo incluye si se le
   asigna un Calendly en su membresía (decisión aparte, no se hace aquí); la comisión es del dueño del deal por línea
   vendida × % del SKU (ADR 0137 §9).

**Fuera:** que alguien escriba líneas o abonos en un deal de otro dueño (la venta del 1:1 sobre un student ajeno):
sigue siendo del dueño o de gerencia (`puedeTrabajarDeal`). Si Retia lo necesita, es otro ticket con su propia regla de
atribución.

## Antes de encender la bandera a Juanjo

- Daniel Tovar o Alejo Carvajal confirman que Juanjo aparece como closer en el Hub, Mi espacio y comisiones.
- Juanjo tiene membresía activa en los programas donde va a vender.

## Done cuando

- Tests de la guarda y de `puedeMarcarOnboarding`: un CS con la bandera entra a Inbox y Deals, reclama un deal y
  registra una venta con abono en su deal; sigue marcando onboarding en un student de otro dueño; un CS sin la bandera
  sigue rebotando; un media con la bandera sigue sin trabajar leads; un paid trafficker con la bandera sin membresía
  no trabaja leads.
- Ningún `rol === "customer_success"` nuevo fuera de `lib/auth/roles.ts`.
- Recorrido como CS con la bandera (vista de developer) en claro, oscuro y 375 px: menú, Inbox, ficha del deal,
  Students.
- Lint, typecheck y CI en verde. Después del merge, Mani enciende la bandera de Juanjo en Ajustes › Usuarios.

**8-dic (noche), lectura de producción:** Juanjo tiene la bandera encendida y membresía activa solo en Comunicarte; no
es dueño de ningún deal y no ha hecho ninguna acción en el CRM desde el 7-dic. Falta su confirmación; mensaje en el handoff
(entrada «Students, roles y configuración»). 9-dic: Mani ya le mandó el mensaje; espera su respuesta.
