---
id: 582
etapa: media
serves: "docs/media/norte.md §2, paso 3 · F7"
depends: [579, 325]
status: idea  # 24-dic: probado que se puede con material sintético; falta la prueba con un crudo real para pasarlo a todo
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

**Lo que esa prueba no dice:** la voz era del computador, sin ruido de sala ni gente hablando encima, y el archivo estaba en el mismo
equipo, no en Drive. La exactitud real solo la da un crudo real.

## Lo que se sabe

- Drive deja bajar solo un rango de un archivo ([Drive, «Partial download»](https://developers.google.com/workspace/drive/api/guides/manage-downloads)).
  Pedir miles de pedazos puede chocar con su cuota, sin medir. Por eso el audio aparte es el camino principal.
- Transcribir cuesta alrededor de 0,20 USD por hora de audio ([ElevenLabs](https://elevenlabs.io/pricing/api)), con archivos de hasta
  5 GB ([límites](https://elevenlabs.io/docs/api-reference/speech-to-text/convert)). El proveedor se escoge en la prueba real.
- Cortar no cabe en una función de Vercel, pero sí en su Sandbox: 64 GB de disco y hasta 24 horas en plan Pro; lo que descarga no se
  cobra ([Vercel](https://vercel.com/docs/sandbox/pricing)). El corte sin recodificar cae en el cuadro clave más cercano: se deja
  margen.
- El reel orgánico y el de venta comparten cuerpo (F1): el cruce no supone uno a uno.

## Antes de construir: una grabación real

- [ ] Acceso de lectura a una carpeta de audiovisual, ya marcada a mano, y el formato de sus cámaras.
- [ ] El audio, ¿se sube aparte siempre? ¿Arranca a la vez que las cámaras? Si no, se alinean por sonido antes de dar los minutos.
- [ ] Cuántos guiones encuentra, cuánto tarda y cuánto cuesta.

## Done cuando

- [ ] En tres grabaciones reales, media corrige menos de una marca de cada diez.
