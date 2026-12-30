---
id: 582
etapa: media
serves: "docs/media/norte.md §2, paso 3 · F7"
depends: [579, 325]
status: en curso  # 29-dic (Mani): vuelve; «el cruce es una de las funcionalidades principales». Primero se mide con una grabación real
pedido_por: "Daniel Tovar, 24-dic: «la cereza del pastel sería que se transcribe el video ahí en línea y se cortan los crudos»"
usuarios: "2 de coordinación de media; el corte y las marcas les sirven a los editores"
pantalla: "Media › Grabaciones, con la marca ya puesta para confirmar; en la cola del editor, su parte del crudo"
medida_de_uso: "marcas automáticas que media deja sin corregir"
---

# 582 · El crudo se cruza solo con sus guiones

## Cómo funciona

1. **Leer solo el audio.** Si audiovisual sube el audio aparte, se baja ese archivo. Si no, se saca del video.
2. **Transcribir** con la hora de cada palabra.
3. **Alinear** cada guion (ya está escrito en el cockpit) contra lo que se dijo, tolerando palabras cambiadas. No necesita IA: es
   comparar dos textos. Sale: se grabó o no, de qué segundo a cuál, qué tan parecido quedó y qué toma está completa.
4. **Media confirma.** Lo dudoso sale marcado. Reemplaza la marca a mano del 579, no la confirmación.
5. **Entregarle su parte al editor**, en este orden: a) los minutos; b) un archivo de marcas para abrir el crudo en Premiere o
   DaVinci ya ubicado; c) el pedazo cortado de cada cámara (la cereza).

## Lo que se probó (24-dic, en local, con material sintético)

| Prueba | Resultado |
|---|---|
| Sacar el audio de un video de 3,06 GB leyendo por pedazos | Se leyeron 58 MB (2 %) y el audio salió idéntico al original |
| Lo mismo dejando que `ffmpeg` lo haga solo | Leyó los 3,06 GB: hay que leer el índice del video y pedir solo el audio |
| Cortar un minuto sin recodificar | Leyó 319 MB, casi lo que pesa el corte (306 MB), en medio segundo |
| 12 guiones contra un audio de 3 min 38 s: 3 sin grabar, 1 con un intento fallido, 2 con palabras cambiadas, 2 con igual cuerpo y distinto final | 12 de 12 bien clasificados; inicio y fin con 0,5 s de error máximo |

Programas y datos: [`docs/media/prueba-del-cruce/`](../media/prueba-del-cruce/). Se borran al construir esto.

## Lo que trae una grabación real (Drive de audiovisual, 12-dic)

- Dos cámaras Sony, cada una con 11 tomas largas y varios clips cortos: unos 38 GB por cámara. Son MP4 de 1080p con el audio adentro,
  sin comprimir. **No hay archivo de audio aparte:** leer solo el audio pasa a ser el camino principal.
- **Los relojes están mal** (uno en 2024 y otro en 2027), pero corren parejo: las 11 tomas se emparejan por la diferencia entre
  relojes, que casi no cambia (menos de un minuto). La fecha de grabación no se lee del archivo, la pone la app.
- Los anuncios de una cámara están en una carpeta aparte y los de la otra no.
- Se leyó el audio de una toma en cada cámara: 55 MB de 2 GB, 573 pedidos, 32 s, ningún reintento. Transcribir esa toma en el computador
  tomó 39 s, y se oye la cuenta regresiva antes de grabar y la charla entre tomas.

## Lo que se midió con esa grabación (29-dic)

Una cámara: 15 archivos, 93 minutos, 36 videos distintos contados al leer la transcripción. Se comparó contra los 1.514 textos del CRM
(1.142 guiones limpios y 372 transcripciones sin limpiar), entre ellos los 148 de las cuatro colecciones de la creadora. **No hay
porcentaje de aciertos:** falta el documento de ese día, y sin él no se sabe qué debía encontrar.

| Tipo de video | Videos | Con su texto en el CRM | Qué se vio |
|---|---|---|---|
| Guion leído o dictado | 27 | 1 | Lo ubicó entre los segundos 27 y 136; leyendo, va del 20 al 137. Puntaje 0,62 de 2: sale como «dudoso» |
| Pregunta con respuesta libre o a dos voces | 4 | 0 | El cuerpo no está escrito en ningún lado: solo se puede buscar la pregunta |
| Anuncio | 5 | 0 | Su texto no vive en el cockpit |

- **El cuello es el guion, no el cruce.** 35 de los 36 no están en el CRM. Se comprobó con otro método, palabras raras compartidas sin
  orden: el acierto da 0,27 y ningún otro pasa de 0,14. El único que está ni siquiera es de sus colecciones.
- **La primera versión se perdió ese único guion.** Leyeron un recorte con otras palabras, y se medía solo qué parte del escrito se
  dijo. Ahora mide también qué parte de lo dicho sale del guion. Los umbrales se ajustaron con este mismo caso: falta probarlos con otra
  grabación.
- **Falsos positivos:** ninguno en los 15 archivos, con esos umbrales. El audio inventado sigue en 12 de 12, con 1 s de error máximo.
- **Repeticiones:** un mismo guion se intentó en cuatro archivos y con otras palabras. Con el último intento como guion, encontró los
  otros tres.
- **Buscar solo por la pregunta o la primera frase** ([`preguntas.py`](../media/prueba-del-cruce/preguntas.py)): coincidió con 11
  textos y 1 era correcto; uno falso empató en puntaje (0,83). Sirve si coinciden dos frases del mismo guion o si la lista es corta: con
  las tres preguntas de una toma, sacadas de ese mismo audio, encontró sus 8 lecturas.
- **La transcripción se salta pedazos:** 66 s con sonido y sin texto en cinco archivos, y un bloque de 26 s con voz al empezar un
  video. Volver a oír solo ese hueco, corrido 4 s, recuperó el texto. También omite frases repetidas.
- **En el crudo hay más que guiones:** charla, dictado, cambios de texto en vivo y cierres sueltos que valen para varios videos.

| Costo por cámara | Medido |
|---|---|
| Leer el audio | 1.078 MB de 38,9 GB (2,8 %), 11.202 pedidos, ningún error de Drive en las 14 tomas donde se contaron. Las últimas 11 tomas, 986 MB, en 12 min |
| Transcribir en un computador con chip M5 | 43 min |
| Cruzar contra 1.514 textos | Hasta 3 min por archivo; contra una lista corta, menos de 1 s |
| Transcribir con un servicio pago | Unos 0,31 USD, **estimado** con la tarifa de abajo |

**Qué hace falta para que sirva:** que los guiones de la grabación estén en la app antes de grabar, con su número, y las preguntas y los
anuncios como tipos propios. Con esa lista corta el cruce solo escoge entre 30 o 40 textos.

## Lo que se sabe

- Drive deja bajar solo un rango de un archivo ([Drive, «Partial download»](https://developers.google.com/workspace/drive/api/guides/manage-downloads)).
  Una cámara entera fueron 11.202 pedidos, sin chocar con su cuota (29-dic).
- Transcribir cuesta alrededor de 0,20 USD por hora de audio ([ElevenLabs](https://elevenlabs.io/pricing/api)), con archivos de hasta
  5 GB ([límites](https://elevenlabs.io/docs/api-reference/speech-to-text/convert)). El proveedor se escoge en la prueba real.
- Cortar no cabe en una función de Vercel, pero sí en su Sandbox: 64 GB de disco y hasta 24 horas en plan Pro; lo que descarga no se
  cobra ([Vercel](https://vercel.com/docs/sandbox/pricing)). El corte sin recodificar cae en el cuadro clave más cercano: se deja
  margen.
- El reel orgánico y el de venta comparten cuerpo (F1): el cruce no supone uno a uno.

## Antes de construir: una grabación real

- [x] Acceso de lectura a una carpeta de audiovisual y el formato de sus cámaras (24-dic).
- [ ] Los guiones de esa grabación, con los que no se grabaron marcados.
- [ ] Las cámaras no arrancan a la vez: alinearlas por sonido antes de dar los minutos.
- [x] Cuánto tarda y cuánto cuesta (29-dic).
- [ ] Cuántos guiones encuentra de los que se llevaron ese día.

## Done cuando

- [ ] En tres grabaciones reales, media corrige menos de una marca de cada diez.
