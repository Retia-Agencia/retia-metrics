---
id: 156
etapa: O2
serves: "docs/anotaciones.md A-34, A-35, A-36, A-37, A-38, A-39 · ADR 0075"
depends: [155]
status: done  # 8-dic: recorrido en dev:local; A-35 y A-36 reemplazados después por 423 y 168/176
---

# 156 — La operación comercial intuitiva: Transición por etapa destino, alertas en su recuadro, comprobante sin reja y el closer ve lo suyo

## Objetivo

Que un closer nuevo mueva un deal sin memorizar el flujo. Sale de la llamada de onboarding del 2-oct
(`docs/anotaciones.md`, recorrido 5) y lo decide el ADR 0075. **Sin migración.**

## Alcance

1. **A-34 · Link de la reunión.** En los formularios de llamada de la ficha (agregar, completar la agendada,
   re-agendar), la etiqueta pasa de "Link de Calendly (opcional)" a "Link de la reunión (opcional)", con ayuda
   "Calendly, Meet, Zoom o el que acordaron". En la fila de la llamada, el enlace dice "Cita en Calendly" solo si la
   llamada es de origen Calendly; si no, "Abrir reunión". Los mensajes de zod de `lib/deals/llamadas.ts` dicen
   "El link de la reunión no es una URL válida." La columna no se renombra (ADR 0075 punto 6).
2. **A-35 · El comprobante no bloquea.** `lib/deals/requisitos.ts` deja de exigir `comprobante` en las flechas de
   pago y en E13. "¿Hay un abono vigente sin comprobante?" se responde en UN lugar (junto a `saldo` o en
   `lib/deals/`, usando `vigente(abonos)`) y lo leen: la alerta roja de la ficha ("Hay un abono sin comprobante"),
   la tarjeta del Kanban y "Lo mío que necesita atención" del Inbox (`lib/queries/inbox.ts`). En la fila del abono
   (Facturación), un botón "Pegar comprobante" lo escribe con `editarConRastro` (solo dueño del deal o quien
   administra, la misma reja que registrar el abono). La ayuda del campo en el formulario cambia a "Si no lo tienes
   ahora, lo pegas después."
3. **A-36 · Alertas en su recuadro.** `FichaAlertas` deja de ir encima de la cabecera. Va como bloque propio (misma
   tarjeta que los demás), al lado de Transición: en escritorio, dos columnas (Transición ancha, Alertas angosta);
   a 375 px, apiladas con Transición primero. Sin alertas, el recuadro dice "Nada pendiente" en vez de desaparecer.
4. **A-37 · Sección "Transición".** Reemplaza a `FichaPregunta`. Para el deal de hoy (`respuestasDe(etapa,
   pendiente)`):
   - **Etapas:** un botón por cada etapa destino a la que lleva al menos una respuesta, en el orden del pipeline,
     con el nombre de pantalla (`nombreDeEtapa`) y su tono (`etapa-tono.ts`, `<Badge variant>`; nada de color a
     mano, `docs/structure.md` §9). Ganado Parcial y Completo son un solo botón "Ganado · registrar pago".
   - **Sin cambiar de etapa:** las respuestas que dejan el deal en su columna (pendientes y el intento en En
     gestión), como botones secundarios.
   - La función que agrupa respuestas por destino se saca de `pregunta-de-etapa.ts` (hoy `llevaA` es privada) y la
     usan la ficha y el Kanban: una sola respuesta a "¿a qué etapas puede ir este deal y con qué respuesta?".
     `tests/pregunta-de-etapa.test.ts` gana el caso: toda respuesta que cambia de etapa cae en exactamente un botón.
5. **A-38 · Un solo pop-up.** El clic en un botón de etapa y soltar la tarjeta en esa columna del Kanban abren el
   MISMO componente (recibe deal y etapa destino). Una respuesta: se abre directa. Varias: el pop-up las ofrece
   arriba y, al escoger, muestra lo que pide esa flecha. Dentro, lo de hoy: los campos de `dialogo-mover.tsx`, el
   formulario del abono o el de llamada según la respuesta, y el ensayo verde/rojo del motor. El Kanban borra su
   selector propio de respuestas.
6. **A-39 · El closer ve lo suyo.** Una función en `lib/auth/` responde "¿qué deals ve esta sesión?": `todos`
   (gerente, developer) o `dueno: userId` (closer, y developer en "ver como closer"). La consulta del Kanban
   (`lib/queries/kanban.ts`) la recibe como argumento obligatorio y, en `dueno`, ignora el `owner` de la URL. El
   selector "Dueño" no se pinta para un closer. La ficha `/p/[programa]/deals/[id]`: un closer la abre si el deal
   es suyo o no tiene dueño; si es de otra persona, `notFound()`. El Inbox no cambia (sigue mostrando "sin dueño"
   para reclamar). El Dashboard no cambia (ADR 0048).

## Fuera de alcance

- El handoff setter → closer y el link de agenda (157).
- Los parciales fuera de la cola del setter: desarrollo lo deja como está hasta hablarlo con operaciones y Gerencia (A-41).

## Done cuando

- Typecheck, lint, `npm run build` (toca componentes cliente) y los tests del cambio en verde; la suite la valida el
  CI.
- Tests: requisitos (un abono sin comprobante mueve a Ganado Parcial y a Completo, y la consulta de la alerta lo
  devuelve; anulado no cuenta), agrupación por destino, y el alcance de deals (un closer con `owner` ajeno en la
  query recibe solo los suyos; la ficha de un deal ajeno da 404; developer y gerente ven todo).
- Recorrido en `dev:local` como `mani.closer` y como gerente: mover desde la ficha y arrastrando en el Kanban por
  todas las etapas del seed (153), pegar un comprobante después, y **forjar** la ficha y la consulta de un deal
  ajeno. Consola sin errores. Las anotaciones A-34 a A-39 quedan resueltas con fecha.

## Cierre (8-dic, recorrido de reemplazo en `dev:local`)

Recorrido como `mani.closer` y `gerente@retia.local` en `comunicarte-local` (hija de la orquestadora «Operación del closer»).
Consola sin errores. Por anotación:
- **A-34 ✅** Los formularios de llamada dicen «Link de la reunión (opcional)» con la ayuda «Calendly, Meet, Zoom o el que acordaron».
- **A-35, reemplazada después:** el comprobante volvió a ser obligatorio al registrar el pago (pedido de operaciones el 11-nov,
  ticket 423, `18c897d4`, ADR 0034 enmendado: «Obligatorio. Pega un link o sube el archivo», `components/deals/formulario-abono.tsx:186`).
  Lo que sigue vivo del 156 se comprobó: un abono sin comprobante (hay 52 migrados) da la alerta «Hay un abono sin comprobante»
  (hoy en el bloque «Urgente»), y «Agregar comprobante» (antes «Pegar comprobante») lo escribe con rastro
  («Abono editado · Comprobante») y la alerta se va.
- **A-36, reemplazada después:** las alertas van apiladas encima de Transición (`app/(app)/p/[programa]/deals/[id]/page.tsx:129-130`)
  y sin alertas el bloque desaparece; «Nada pendiente» se quitó el 9-oct (`8e8a9379`) y la ficha se rehízo en el 168 y el 176.
- **A-37 ✅** Un botón por etapa destino, con su descripción; «Ganado · registrar pago» es uno solo; Anotar, Corregir etapa y A futuro
  aparte. Movidos desde la ficha: Agendado → Atendido («¿Cómo va la cita? · Terminó») y Contactado → Cierre perdido (exige motivo).
- **A-38 ✅** Soltar una tarjeta en otra columna del Kanban abre el mismo pop-up que el botón de la ficha. Matiz (anotado para desarrollo,
  sin ticket): Registrado → En gestión por arrastre ofrece dos respuestas («Registrar contacto» y «Lo estoy trabajando») y el
  botón de la ficha abre directo la segunda.
- **A-39 ✅ forjada:** como `mani.closer`, la ficha de un deal de Carlos da 404; el Kanban con `?owner=<Carlos>` redirige a
  `?closer=` y muestra solo los 72 de desarrollo; como gerente, la misma ficha abre.
