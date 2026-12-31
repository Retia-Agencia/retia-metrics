---
id: 502
etapa: citas
serves: "docs/hub-simple.md §4.2 (requisito) · D-16 · DA-4 (docs/metricas.md §3.5) · DM-8 y ticket 421 (estado Reagendada) · hipótesis H-9 del cuadre"
depends: []
status: done
---

# 502 · Una cita nunca cambia de fecha: la reagenda de Calendly crea otra fila

## Por qué

Cuando el lead reagenda él mismo en Calendly, el CRM mueve la misma fila de `calls` a la fecha nueva y le devuelve el
resultado a «agendada», aunque estuviera en no show (`lib/calendly/eventos-de-cita.ts:33`, «la MISMA llamada cambia de
fecha y de huella», y la rama de reagenda con `editarConRastro`, alrededor de las l. 199 a 251). La reagenda desde el CRM sí
crea una fila nueva. Consecuencias:

- la cita del lunes desaparece del lunes, y el Excel y el CRM no cuadran (posible causa del 25-nov: Excel 13 contra
  CRM 6);
- el tipo de cada cita (503) no se puede calcular, porque la historia «lunes no show, miércoles reagenda» solo queda en
  `change_log`;
- `docs/metricas.md` §1.2 («una cita reagendada crea otra llamada»), DA-4 y DM-8 dicen lo contrario de lo que hace el
  código.

En Calendly no cambia nada: cuando el lead reagenda, Calendly ya cancela el evento viejo y crea otro con un invitado nuevo
(el webhook trae el nuevo con `old_invitee`).

## Antes de tocar

Leer los incidentes de Calendly en `docs/operations.md` (memoria del repo: «leer incidentes antes de tocar un borde»).
Listar todo lo que hoy encuentra una llamada por su huella o por `fecha_agenda` (cancelación de Calendly, Grain,
recordatorios, Juanito) y confirmar que sigue encontrando la fila correcta.

## Qué se hace

1. **Webhook.** `invitee.created` con `old_invitee` ya no adopta la fila vieja:
   - la fila vieja queda en **reagendada** si seguía `agendada`; si ya tenía resultado (no show, cancelada), lo conserva;
   - nace una **fila nueva** con la fecha nueva, la huella del invitado nuevo, el mismo deal, el mismo programa y la misma
     closer, en `agendada`;
   - es el mismo camino que la reagenda desde el CRM: una sola función para los dos orígenes, no dos copias.
2. **Etapa del deal:** la que deja hoy una reagenda, sin cambios; se mueve solo con `moverEtapa`.
3. **Relleno histórico** con un script en `scripts/` (patrón de `scripts/recolgar-abonos.ts`: sin `--aplicar` es ensayo en
   seco). Lee en `change_log` los cambios de `huella_fila` y `fecha_agenda` de `calls` hechos por el sistema en la rama de
   reagenda; por cada uno, reconstruye la cita vieja (fecha y huella viejas, resultado previo o «reagendada») y deja la fila
   actual como la cita nueva. Toda escritura deja rastro con actor. El ensayo imprime cuántas filas crearía por programa y
   por mes.
4. **Documentos en el mismo commit:** `docs/metricas.md` §1.2, el comentario de `eventos-de-cita.ts` y un **ADR nuevo**
   (siguiente número libre) que enmienda el comportamiento del ticket 096.

## Quién aplica qué

Codex implementa y no corre nada contra producción. Si hace falta migración, la genera y la aplica la sesión principal con
el OK de desarrollo. El relleno: la sesión principal corre el ensayo en seco, se lo muestra a desarrollo y lo aplica solo con su sí.

## Done cuando

- Una reagenda de prueba por Calendly deja dos filas: la vieja en reagendada (o con su no show) y la nueva en agendada.
- Una cita en no show que el lead reagenda conserva su no show.
- El ensayo del relleno dice cuántas filas crea por programa; aplicado con el OK de desarrollo, las citas del 25 y el 27-nov
  vuelven a su día.
- ADR aceptado por desarrollo.
