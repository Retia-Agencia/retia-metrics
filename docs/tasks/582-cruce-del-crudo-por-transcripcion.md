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

**Lo que falta saber:** cuántos guiones acierta. Hace falta el documento de guiones de esa misma grabación y las demás tomas.

## Lo que se sabe

- Drive deja bajar solo un rango de un archivo ([Drive, «Partial download»](https://developers.google.com/workspace/drive/api/guides/manage-downloads)).
  Una grabación entera serían unos 11.000 pedidos por cámara: falta medir si choca con su cuota.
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
- [ ] Cuántos guiones encuentra, cuánto tarda y cuánto cuesta.

## Done cuando

- [ ] En tres grabaciones reales, media corrige menos de una marca de cada diez.
