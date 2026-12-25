---
id: 326
etapa: media
serves: "docs/media/norte.md §4 · F6 y F7"
depends: [333, 334]
status: en curso  # 24-dic: lista y probada en local (#406, CI verde); entra después del #405, cuando la vea Daniel. El PR 375 se cerró
pedido_por: "Daniel Tovar, 24-dic: «una vista por creador y una vista por persona de media que maneja varios creadores»"
usuarios: "2 de coordinación de media, a diario, y gerencia"
pantalla: "Media › Parrilla, y lo de hoy en Media › Inicio"
medida_de_uso: "porcentaje de piezas del mes marcadas Publicado el día que tocaba"
---

# 326 · La parrilla: semana, mes y lo de hoy

## Alcance

- **Semana:** cada creador con sus espacios por día; cada espacio dice su pieza y su estado, o que está vacío. Se mueve una pieza
  arrastrando o con «Mover a», para que sirva en el celular.
- **Mes:** el mes completo de un vistazo y el cierre: cuántos se publicaron y cuántos quedan (F6).
- **Dos vistas:** un creador, o todos los de una persona de media. Qué creadores lleva cada quien es un dato.
- **Hoy, para el celular:** lo que toca publicar, con «Copiar link» y «Ya publiqué», que pide el link del video. Lo que no salió ayer
  va arriba, con «Pasar al próximo espacio».
- La pieza propia del creador se ve como espacio ocupado.

- **Lo de hoy también dice** si el llamado es link o ManyChat, y deja bajar al celular lo que toca publicar (PR 376).

## Cómo se construye (24-dic)

- **Quién llena un espacio, en orden:** la publicada en él; la movida a mano; la siguiente de la fila de su tipo; si no hay y la regla lo
  permite, otra de la misma clase. La fila va por lo que está listo antes: aprobadas, editadas (más los días de revisión) y lo que sale
  de edición al ritmo de sus editores. Lo que nadie ha grabado no cuenta.
- Una pieza con fecha y sin espacio toma uno de ese día; si no hay, se ve ese día como «sin espacio».
- Si el espacio al que se movió una pieza ya no existe, la pieza vuelve a la fila.
- Mover una pieza a un espacio donde otra se puso a mano devuelve esa otra a la fila. Solo entra una pieza de la clase del espacio.
- **Lo que no salió ayer:** la agendada sola corre al siguiente espacio sin que nadie haga nada; la movida a mano queda arriba, con
  «Pasar al próximo espacio», que le quita la fecha.
- **«Ya publiqué»** guarda el día y el espacio. El link que se copia lleva la fecha de ese día, así coincide con el que queda.
- **Rutas:** `/media/parrilla` (semana y mes) y «Para publicar hoy» dentro de Inicio. La pestaña vacía «Hoy» se quita.

## Avance

- **24-dic, la parrilla** ([#406](https://github.com/Retia-Agencia/retia-metrics/pull/406), en borrador sobre el [#405](https://github.com/Retia-Agencia/retia-metrics/pull/405)): semana, mes con su cierre y «Para publicar hoy» en Inicio, con la salud
  de publicación del 581. «Ya publiqué» se corrige con «Todavía no la publiqué» o «Salió ayer». Revisión independiente hecha y corregida.
- **Probado en local con sesión real:** claro, oscuro, 375 px, teclado, roles, mover, publicar y deshacer, y tres personas sobre el mismo
  espacio. En Firefox el arrastre arranca y la casilla lo acepta; soltar no se pudo automatizar («Mover a» hace lo mismo).
- **Se deja así:** si se cierra el espacio de una pieza y pasa su fecha, Piezas la marca «Atrasada» mientras la parrilla ya le busca otro.
- **24-dic:** el PR 375 se cerró sin unir. De ahí sale la idea de armar el link con la fila ya leída, sin volver a la base por cada pieza.

- **21-dic:** Alejandro construyó «Hoy» en el PR 375, antes de los estados y las normas del 24-dic. Sirven `lib/media/parrilla.ts` (dos
  consultas) y el cambio en `link-de-pieza.ts`; va a una ruta propia y lee los estados del 333.

- **8-dic (grill de Mani):** va antes que las pantallas del cockpit. Media no ha creado ninguna pieza real.
- **24-dic:** «El creador no dejó» sale de este ticket: el creador no revisa siempre (F6). Si hay que anotar cuándo pide quitar algo lo
  responde la pregunta 9 del 336. El costo del editor sale de la fila (pregunta 14).

## Done cuando

- [ ] En 375 px, con el usuario `media`: copiar el link y marcar publicada en menos de tres toques.
- [x] El mes da los mismos publicados que la lista de Piezas con el mismo filtro.
- [ ] Majo y Dani dejan de usar sus notas del celular para publicar.
