---
id: 579
etapa: media
serves: "ADR 0164 puntos 3 y 4 · docs/media/norte.md §2, pasos 2 y 3"
depends: [333]
status: en curso  # 24-dic: agendar, crudos, confirmar y el rol audiovisual en main (#395) con el sí de Daniel; falta que «no gustó» frene la sugerencia, que llega con el 323
pedido_por: "Daniel Tovar, 24-dic: «entender finalmente cuáles se grabaron [...] qué crudos corresponden a esos videos»"
usuarios: "2 de coordinación de media y 1 de audiovisual"
pantalla: "Media › Grabaciones; audiovisual ve solo las suyas en /grabaciones"
medida_de_uso: "grabaciones confirmadas contra grabaciones agendadas"
---

# 579 · Grabaciones: qué se grabó y qué crudo le toca a cada video

## Por qué

Se graba de corrido: un crudo (cámara 1, cámara 2 y audio) trae varios reels, y no siempre se graba todo lo que se llevó. Hoy el
editor recibe un archivo de horas y otro con 40 o 50 guiones, y nadie le avisa a la búsqueda qué no sirvió.

## Alcance

- **La grabación:** creador, fecha y los guiones que se llevan. Al agendarla dice hasta qué fecha alcanzan esos videos (F6, 581).
- **El crudo:** uno o varios por grabación, cada uno con el link de su carpeta de Drive.
- **Confirmar:** media marca cada guion, se grabó o no. De los que sí, en qué crudo y, si lo sabe, desde qué minuto; se acepta «crudo
  1: del reel 1 al 8». Confirmar **crea las piezas** en Grabado, cada una con su guion.
- **De los que no, por qué:** faltó tiempo (va de primero en la próxima) o no gustó (se le avisa a la búsqueda de referentes para no
  volver a traerlo). Los dos motivos son propuesta: los cierra la pregunta 7 del 336.
- **Los guiones entran de dos formas:** de una colección del cockpit (325) o subiendo el documento de la grabación. Media junta en un PDF
  lo de tres fuentes: cockpit, el grupo de Instagram y las ideas del creador (F8). La app dice cuántos encontró y cuáles vienen
  marcados «no se grabó»; media confirma antes de crear nada. Ejemplo de F8: 50 guiones menos 5 son 45 piezas.
- **Un crudo para muchas:** la misma carpeta se asigna a varias piezas en una sola acción. Un crudo trae de 5 a 9 reels (F8).
- **Las tomas:** un guion se puede repetir en el mismo crudo; la pieza guarda la toma que sirve.
- La marca se guarda ya. Que el motor de n8n la lea depende del 323.

## Supuestos

- **Los dos motivos** son faltó tiempo y no gustó (pregunta 7 del 336, sin respuesta). Un tercero pide cambiar la base.
- **Un guion está en una sola grabación a la vez.** El que faltó por tiempo se pasa a la siguiente y sale de la anterior; por cuál
  pasó queda en `change_log`.
- **Audiovisual no ve los guiones**, solo la fecha, el creador y sus carpetas. Sin nadie asignado, el link lo pega media.
- **Una pieza anulada no cuenta:** su guion vuelve a quedar por confirmar, y una grabación con todas sus piezas anuladas se puede anular.
- **Al anular,** los guiones sin motivo quedan libres. Los que ya lo tienen lo conservan: «no gustó» no se vuelve a ofrecer.
- **Hasta qué día alcanzan:** el crudo llega el día en que se graba, y lo que ya esperaba edición gasta la misma capacidad. Otras
  grabaciones sin confirmar no se suman, y la pantalla lo dice.
- **Un motivo mal puesto se corrige** en la misma grabación mientras el guion siga en ella.

## Avance

- **24-dic, la grabación completa** ([#395](https://github.com/Retia-Agencia/retia-metrics/pull/395)): `/media/grabaciones`, su detalle y `/grabaciones`. Si está confirmada
  no se guarda: lo dice `estaConfirmada` (`lib/media/estado-de-grabacion.ts`). Recorrido en la base local
  como media, gerencia, audiovisual y editor; falta que lo vea quien lo pidió.
- **24-dic, la base:** 0207 y 0208 aplicadas en producción.
- **24-dic, hasta qué día alcanzan:** lo dice el detalle, que se abre al agendar, con la cuenta de `saludDeEdicion` (581). Sin capacidad
  anotada no inventa fecha: dice qué falta.
- **Por fuera de este PR:** el lector del documento y el aviso a la búsqueda de referentes (espera el 323; el motivo ya queda guardado).
- **24-dic:** la tabla `grabaciones` (creador y fecha) y el motivo de no grabado del guion entran con el piso común del
  [333](./333-estados-y-tipos-de-pieza.md). Aquí se les suma el crudo y la confirmación.
- **Lector del documento de guiones: sin empezar.** Nadie ha visto el formato real; espera la pregunta 18 del
  [336](./336-scoping-manejo-de-media-tipo-metricool.md).

## Done cuando

- [x] Una grabación de 14 guiones con 11 grabados deja 11 piezas, cada una con su guion y su crudo, y 3 guiones con motivo
  (`tests/grabaciones-de-media.test.ts`).
- [x] Confirmar dos veces no duplica piezas (el mismo test, también con dos personas a la vez).
- [ ] Un guion marcado «no gustó» no vuelve a salir como sugerido para ese creador (al llegar el 323). Al armar otra grabación ya no se ofrece.
