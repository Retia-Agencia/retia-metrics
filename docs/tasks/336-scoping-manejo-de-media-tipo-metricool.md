---
id: 336
etapa: media
serves: "Mani, 28-oct: que el pipeline de contenido deje de ser solo búsqueda y sea manejo de media, como Metricool · propuesta.md §4.3 y §4.4 · F4 (Manu: el cockpit ya tenía scoped pasar de búsqueda a management)"
depends: []
status: todo  # fecha límite 19-dic (Mani, 9-dic): Mani con media, visto bueno de Dani Tovar
---
# 336 — Scoping: el manejo de media dentro del CRM, con Metricool de referente

**Ruta crítica del paso 4 (29-oct, tras el daily del 28-oct):** es un levantamiento, no construcción, pero es lo que
desbloquea a los tickets 333 y 334 (estados, plantilla, tareas, avisos, calendario), bloqueados por las preguntas a
media. Michael confirmó que el "mes real" de Majo y Dani es el insumo más valioso (F5). **Guion del levantamiento:**
la tabla de hojas de [`docs/media/mapa-mece.md`](../media/mapa-mece.md) §2 y los insumos M-a a M-j de su §4: cada celda
⬜ o 🟡 es una pregunta. Se hace sobre lo que ya dijeron F1 a F3, para no repetirles lo que ya contaron.

## Por qué

El cockpit (`../pipeline-creacion-contenido`) nació como máquina de búsqueda de referentes, y su ciclo hoy se corta en
"grabado" (`outputs.estado` admite `publicado` y tiene 0 filas; `docs/media/extraccion.md` §5.2). El refactor grande
que ya estaba pensado para él (F4: *"convertirlo no solo en máquina de búsqueda de contenidos, sino de manejo"*; en el
cockpit solo quedó escrito como "mapear estados de Notion al ciclo de vida de `outputs`", `PLAN.md`) se hace ahora en
el CRM, porque el cockpit se migra (ADR 0111). Michael sugirió Metricool como referente (F4). La propuesta ya tiene una
primera tabla de qué tomar y qué no (§4.3); falta bajarla a lo que media hace de verdad.

Lo que hay que encontrar, antes que funciones: **los dolores, las desconexiones y los datos atípicos que cada persona
de media resuelve por su cuenta y no le cuenta a nadie.** Las sesiones mostraron varios: los links en las notas del
celular, la parrilla de Francisco que existe porque él la pidió, el dinamismo en las grabaciones de Mile y Rochi
*"cuando hay ganas"*, el guion limpio que sale en inglés, la cuenta de cuántas historias dejó publicar cada creador.
*"Ustedes lo sufren todos los días y no alzan la mano"* (F2).

## Alcance

- **Recorrido con coordinación de media** (sin construir nada): un día y un mes reales, herramienta por herramienta
  (cockpit, Drive, WhatsApp, notas del celular, Instagram, ManyChat, Excel de Alejo). Por cada cosa que hacen: qué
  hacen, cuánto se demora, cuántas veces, dónde queda el dato y quién más se entera. Las hojas del árbol se responden
  con un dato (método de F1: cuánto demora y cuánto hay que producir).
- **Inventario de lo que se hace por fuera**: atajos personales, hojas propias, recordatorios, cifras que alguien lleva
  a mano y nadie más ve. Cada uno con su dolor y con la desconexión que tapa.
- **Metricool, función por función**, contra ese inventario: qué resuelve un dolor medido, qué es nice-to-have y qué no
  aplica. Parte de la tabla de `docs/media/propuesta.md` §4.3 y la corrige con lo levantado.
- **Salida**: un documento en `docs/media/` (inventario + mapa contra Metricool + qué se propone llevar al CRM), y las
  respuestas que necesitan 333 y 334. Las preguntas 1 a 3 de la propuesta §7 se pueden levantar en el mismo recorrido.
- **Fuera:** construir pantallas o reglas. Nada de lo levantado se vuelve regla sin que media lo confirme (propuesta
  §4.1: no asumir).

## Avance

- **8-dic (decisión de Mani):** Mani habla directamente con las de media (Michael salió): llega con un brief de lo que se va a hacer para que lo entiendan, lo corrijan y agreguen según lo que hacen y necesitan, con el visto bueno de Dani Tovar. Las preguntas que iban a Michael (1 a 3, 11 y 13 de `docs/media/propuesta.md` §7) van ahora a media por esa vía.
- **9-dic (decisión de Mani):** fecha límite del levantamiento, 19-dic. Si ese día no ha ocurrido, se vuelve a decidir si el cockpit
  sigue; nada se borra solo.

## Done cuando

- El inventario de lo que media hace por su cuenta está escrito, con tiempos y cantidades, y revisado por coordinación
  de media.
- El mapa contra Metricool dice, para cada función que se propone, qué dolor del inventario resuelve.
- 333 y 334 pueden partirse en tickets con lo levantado, o el documento dice qué falta.

## Pausas con Daniel

Rige [la regla de aprobación](../media/plan-parrilla-y-cockpit.md#aprobacion-de-daniel): se le muestra a Daniel Tovar antes de
construir y otra vez antes de unir a main, y se espera su respuesta. Cada una se anota en este archivo.

**22-dic:** la fecha límite pasó y no hay registro en el repo de que el levantamiento ocurriera. Queda por decidir si el cockpit sigue
(decisión 2 de la auditoría). Para no repetirle preguntas a media, lo ya respondido está en
[el plan](../media/plan-parrilla-y-cockpit.md).
