---
id: 154
etapa: NC2
serves: "Capacitación de closers (operations.md §12.4); la parte de closer del 149"
depends: [153, 203]
status: done  # 8-dic: manual con 205, 206 y una sección por rol (absorbe el 149); enlace en el menú de usuario (#250)
---

# 154 — El manual de operación comercial de Retia (artifact para los closers)

> **Absorbe del 153** (fusionado el 7-dic): recorrer como closer la lista de `docs/pruebas-operacion-comercial.md` (la base local ya existe); es lo único que bloquea el manual.

**Origen:** desarrollo, 2-oct: los closers nuevos (y los actuales) necesitan un manual para operar el CRM. Se hace al
final, cuando la operación está probada (153) y migrada (078).

## Objetivo

Un artifact que explica a un closer cómo opera Retia en el CRM: el flujo de 30X traducido a los términos y la realidad
de Retia (las 11 etapas, qué mueve el sistema solo y qué mueve el closer, los pendientes), el camino de un lead desde
el formulario hasta student, el camino solo por WhatsApp, las alertas de la ficha, el Inbox, abonos y saldo, students
y onboarding, su cuenta de Calendly por programa (152), y los errores típicos. Sale de
`docs/manual-gestion-comercial.md`, del motor y de lo que destapó la lista del 153, no de memoria.

## Avance

- **2-oct (desarrollo):** borrador en [`docs/manuales/operacion-comercial.html`](../../manuales/operacion-comercial.html), con
  las reglas de los manuales en [`docs/manuales/README.md`](../../manuales/README.md). Sigue el flujo lead → deal →
  etapas → cierre → dinero → students, y cierra con "lo que le falta al CRM". Lead Quality y Lead Value se
  explicaron con la lógica de los dos Typeform leída por API el 2-oct. Sigue al motor donde el ADR 0072 todavía no
  se construyó: el área declarada se pide en Compromiso Verbal y en la venta, no en Atendido.
- **4-oct a 14-oct:** el manual se actualizó con Memorable, Mi espacio, el Inbox en dos barras, Corregir, Mover a y
  Anotar por etapa, cohortes por definir y el Hub (250).
- **15-oct: el 078 ya no aplica.** El corte en cero (203, 7-oct) lo reemplazó y la operación arrancó en el CRM sin
  migrar; esa dependencia queda cumplida por el 203.
- **Falta para cerrarlo (15-oct):**
  1. **El 153:** que desarrollo recorra la lista de pruebas como closer. Es lo único que bloquea.
  2. **Dos cambios del 8-oct que el manual no cuenta:** en Inbox › Sin deal, una suelta también tiene **Crear deal**
     (205), y una suelta se cuelga sola cuando llega el formulario del mismo correo (206). Hoy el manual solo dice
     "cuelga citas sueltas" (sección del Inbox y la referencia "Llamada suelta").
  3. **Revisar "Lo que le falta al CRM"** (§8 · Referencia) contra lo que ya se construyó, y los ajustes A-19 a
     A-26 de `docs/anotaciones.md`.
- **8-dic (auditoría del tracker):** el estado `in_progress` no lo acepta el tracker; es `en curso`. El manual sigue sirviéndose en `/manual` (`app/manual/route.ts`, solo con sesión) pero no cuenta aún Crear deal (205) ni la adopción por correo (206): `docs/manuales/operacion-comercial.html` no contiene «Crear deal» y su último cambio fue 3bc8e764 (295).
- **8-dic (decisión de desarrollo):** Absorbe el 149 (un solo manual). Falta agregar Crear deal (205), la adopción por correo (206) y el recorrido de desarrollo como closer.
- **8-dic (noche, orquestadora «Operación del closer»):**
  - **Crear deal (205) y adopción por correo (206)** en el manual, el SKU en lugar de la cohorte y «Lo que le falta al CRM»
    revisado (`bafafffd`).
  - **Lista del 153 recorrida** como `mani.closer` en `dev:local` (reemplazo del recorrido de desarrollo, cuentas ajenas no):
    de 33 pruebas, 13 pasan tal cual, 15 pasan con otro nombre o ruta, 3 fallan y 2 ya no aplican. Fallan: 28 (los seeds
    «Perdido en Calendly» nacen con dueño y la sección ahora es «No agendaron»), 30 (`/urgencias` ya no existe;
    `docs/structure.md:336` aún la nombra) y 32 (programa ajeno: la pantalla dice not-found pero el HTTP es 200). Hallazgos
    nuevos: «Registrar contacto» sin nota no hace nada ni avisa; el diálogo de anular se titula «Deshacer»;
    `docs/pruebas-operacion-comercial.md` necesita reescritura (cohorte → SKU, sin área declarada, sin rutas viejas).
  - **Lo que encontró el recorrido entra al manual:** 12 etapas con A futuro, sin «Recuperar» (Cierre perdido y A futuro
    vuelven a En gestión o Agendado), Atendido con sus cuatro salidas, tope de la fecha límite en el inicio de clases,
    sobrepago aceptado con «Cambiar valor vendido», arrastre a Ganado abre el abono, «Corregir etapa» sin motivo
    obligatorio, Mi espacio › Mi día.
  - **Alcance del 149:** grupo «8 · Por rol» con «Quién ve qué» (closer, gerente, CS, pauta, media, developer) y una
    sección por rol (gerente, CS, pauta, developer) con su día y lo que configura. Sin imágenes, así que ninguna trae datos
    de producción. El enlace para todos los roles está en el menú de usuario (#250, `3952fcd9`, `components/user-menu.tsx:233`).
  - **Sin confirmar en el código:** quién muda un deal en Próxima cohorte cuando su cohorte se activa (la ficha lo promete
    en `ficha-transicion.tsx:179`; `activarCohorte` ya no existe). El manual repite el aviso de la ficha y nada más.
