---
id: 579
etapa: media
serves: "extraccion.md §4.4 (M19 a M25) · weekly del 4-nov (F6), Daniel Tovar"
depends: [316, 321]
status: por grill  # 22-dic: falta el boceto aprobado por Daniel Tovar y las preguntas de abajo
pedido_por: "Daniel Tovar, weekly del 4-nov: «el pedazo duro de todo esto es mucho antes [de la parrilla]»"
usuarios: "Majo y Dani Rodríguez (media), los editores, el audiovisual y gerencia; cuántos editores, por confirmar"
pantalla: "Media: la edición, antes de la parrilla"
medida_de_uso: "reels creados desde un doc por semana, y qué parte de los reels publicados viene de este flujo"
---

# 579 · El flujo de edición: del doc de guiones al reel listo para publicar

## Por qué

La parrilla es el final del proceso («el endpoint de todo»). Hoy media tendría que pegar a mano cada video en ella, y lo que
Daniel pidió es que el video llegue solo desde edición. Primero lo **orgánico**; los anuncios pueden seguir como están unas
semanas más.

Fuente: `docs/reportes/weekly-2026-11-04-transcripcion.md`, líneas 13 a 113. Si este ticket la contradice, manda la transcripción.

## El flujo, como lo contó Daniel

1. **Guiones.** Salen de tres fuentes: cockpit, el grupo de Instagram con referentes y las ideas del propio creador. Media los
   une en un solo PDF por grabación, el que va al teleprompter.
2. **Grabación.** Algunos guiones no se graban. Media los marca en el doc (resaltado rojo o un texto «no se grabó»).
3. **Crudos.** La cámara graba de corrido: un crudo trae entre 5 y 9 reels. Un crudo es una **carpeta de Drive** con varios
   archivos (cámara uno, cámara dos, sonido), no un archivo.
4. **Filas.** Se sube el doc y la herramienta crea una fila por guion grabado: 50 guiones menos 5 no grabados son 45 filas.
5. **Edición.** El editor parte el crudo en reels y sube el link de cada reel editado para revisión.
6. **Parrilla.** El reel editado y aprobado pasa a la parrilla, donde sale su UTM (326).

## Alcance, por cortes

Cada corte termina en una pausa con Daniel (abajo). No se empieza el siguiente sin su respuesta.

| Corte | Qué queda |
|---|---|
| 0. Boceto | El flujo completo dibujado, con la vista de media, la del editor y la del audiovisual. Sin código |
| 1. Del doc a las filas | Subir el doc, detectar con IA cuántos guiones trae y cuáles no se grabaron, y crear una fila por reel con su guion y su fecha de grabación |
| 2. Crudos y reel editado | Pegar rápido la misma carpeta de crudos a varias filas; el link del reel editado en su fila |
| 3. Accesos | **Editor:** asigna crudos y guiones a sus videos y sube links de reels editados; **no ve la parrilla**. **Audiovisual:** sube los crudos |
| 4. Orden y capacidad | Media cambia el orden de edición (para intercalar camisetas y fondos) y se ve cuántos videos tiene cada editor frente a su capacidad diaria (2, 3 o 4) |
| 5. Salud | Cuántos videos hay por editar y cuántos editados por publicar, hasta qué día alcanzan y con cuánta anticipación toca grabar |
| 6. A la parrilla | El reel aprobado aparece en la parrilla sin volver a escribirlo. Necesita el 326 en main |

**Fuera:** anuncios, el pago a editores (F4: «no hace falta mapearlo», basta con «¿terminó de editar, sí o no?») y guardar los
videos en el CRM: los crudos están en Drive y aquí va el link.

## Lo que ya existe y lo que choca

- `piezas` exige fecha de publicación salvo en el link fijo (`piezas_fecha_o_permanente`), y un reel por editar todavía no la
  tiene. Dónde vive la fila se decide después del boceto.
- `guiones_limpios` y `videos_grabados` se identifican por el video **referente** del cockpit; no sirven tal cual para guiones que
  vienen del grupo de Instagram o del creador.
- El ADR 0107 (puntos 1 y 5) dice que edición no es un rol ni tiene cuenta, y que eso se revisa cuando tenga que marcar entregas.
  Este es ese caso: el corte 3 pide enmendarlo, con guardas en el servidor.

## Preguntas para Daniel y media

1. ¿Majo y Dani revisan la lista que detectó la IA antes de que se creen las filas?
2. ¿Quién une crudo y reel: media, el editor o los dos? Daniel dejó las dos opciones.
3. ¿Por qué estados pasa un reel? De lo dicho sale: por editar, editado, aprobado, publicado. Falta confirmarlo y ubicar las
   correcciones.
4. ¿Quién aprueba el reel editado?
5. **¿Cuáles son las reglas para asignar videos a editores?** Daniel dice que las explicó en los videos, y esa parte no está en
   ninguna transcripción del repo.
6. ¿Con cuántos días de anticipación debe avisar que toca grabar?

## Pausas con Daniel

Rige [la regla de aprobación](../media/plan-parrilla-y-cockpit.md#aprobacion-de-daniel): boceto antes de construir, pantalla
funcionando antes de unir a main, y se espera su respuesta en cada una.

## Avance

- **22-dic:** boceto listo con el flujo completo: https://claude.ai/artifact/6rS3DSiwGxjFH32MxdYHP9 (privado de Alejandro hasta que lo comparta). **Esperando a Daniel**; no se construye antes de su respuesta.

## Done cuando

- [ ] Los siete cortes (0 a 6) tienen la aprobación de Daniel anotada en Avance, con fecha y enlace a lo que vio.
- [ ] Con un doc real de media, las filas creadas son los guiones menos los marcados como no grabados.
- [ ] Una carpeta de crudos se asigna a varios reels en una sola acción.
- [ ] Un editor no puede abrir la parrilla ni los videos de otro programa, aunque fuerce la dirección.
- [ ] Un reel aprobado llega a la parrilla con su UTM sin escribir nada de nuevo.
- [ ] El MCP, `docs/mcp.md` y las guías de rol al día, o el PR dice por qué no hacía falta.
