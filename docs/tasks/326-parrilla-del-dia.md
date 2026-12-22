---
id: 326
etapa: media
serves: "propuesta.md §6 paso 2 (la parrilla reemplaza las notas del celular) y §4.2"
depends: [317, 321]
status: por grill
---

# 326 — La parrilla del día

## Alcance

- Media › Hoy: las piezas con fecha de hoy, por creador, cada una con su link para copiar y "ya publiqué". Las
  vencidas sin publicar arriba, en tono de alerta. Pensada para el celular.
- "El creador no dejó" en una pieza del día, con el motivo (texto corto) y quién lo marcó; cuenta aparte en el
  cumplimiento, porque no es lo mismo que no publicar (faltante 3 de la verificación del 28-oct).
- Cumplimiento del periodo por creador ("de 30, 25"), contando por `publicada_en`.

## Avance

- **8-dic (grill de Mani):** va **primero** en la línea de media, antes del cockpit. Cada fila suma el link al video editado, el estado de edición, el copy y el CTA, y el editor con su costo. Antes de construir: maqueta y brief en una reunión con media y Daniel Tovar, que cierra R1 a R5 de [`docs/media/plan-parrilla-y-cockpit.md`](../media/plan-parrilla-y-cockpit.md) (quién crea cada fila, estados de la pieza, usuario del editor, quién ve el costo, dónde vive el video). Dato que lo motiva: media no ha creado ninguna pieza real (las 4 de producción son de prueba y están anuladas).

## Done cuando

- Recorrido en 375 px con el usuario `media`: copiar link y marcar publicada en menos de tres toques.

## Pausas con Daniel

Rige [la regla de aprobación](../media/plan-parrilla-y-cockpit.md#aprobacion-de-daniel): se le muestra a Daniel Tovar antes de
construir y otra vez antes de unir a main, y se espera su respuesta. Cada una se anota en este archivo.

**La base del PR 375 se hizo antes de esta regla:** no se une a main hasta que Daniel la vea y la apruebe.

## Lo que piden las transcripciones y la base no tiene

- Ver día, semana y mes, y no solo hoy (F5, F6).
- Una carpeta por día con las fotos y los videos, para bajarlos directo al celular (F2).
- Que se vea de lejos si el CTA de hoy es **link** o **ManyChat**: con ManyChat hay que cambiar el botón ese día (F2).
- «El creador no dejó», con el porqué, también cuando baja una historia (F2).
- El link al video editado, que llega solo desde edición (F6, ticket 579).
- El costo del editor sale del alcance: ninguna transcripción lo pide y el pago no se mapea (F4). Vuelve solo si Daniel lo pide.
