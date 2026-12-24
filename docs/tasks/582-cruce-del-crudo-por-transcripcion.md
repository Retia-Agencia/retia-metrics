---
id: 582
etapa: media
serves: "docs/media/norte.md §2, paso 3 · F7"
depends: [579, 325]
status: idea  # 24-dic: Daniel lo quiere pero dijo que el corte no afana; primero una prueba con un crudo real
pedido_por: "Daniel Tovar, 24-dic: «la cereza del pastel sería que se transcribe el video ahí en línea y se cortan los crudos»"
usuarios: "2 de coordinación de media; el corte le sirve a los editores"
pantalla: "Media › Grabaciones, con la marca ya puesta para confirmar"
medida_de_uso: "marcas automáticas que media deja sin corregir"
---

# 582 · El crudo se cruza solo con sus guiones

## Alcance, en dos pasos

1. **Reconocer:** transcribir el crudo, encontrar cada guion y proponer «se grabó, minuto tal a tal». Media confirma y lo dudoso sale
   marcado. Reemplaza la marca a mano del 579, no la confirmación.
2. **Cortar** (la cereza): una carpeta por reel con sus cámaras y su audio.

## Lo que se sabe

- **Propuesta: transcribir solo el audio aparte.** F7 dice que el crudo trae su archivo de audio: pesa mucho menos que las cámaras y
  evita bajarlas. Falta confirmar que audiovisual lo suba siempre y que las tres pistas arranquen juntas.
- El Drive es de audiovisual: leerlo exige que nos dé acceso a la carpeta. La descarga es por API
  ([Drive](https://developers.google.com/drive/manage-downloads)).
- El creador repite tomas y cambia palabras, y el reel orgánico y el de venta comparten cuerpo (F1). El cruce no supone uno a uno.
- Cortar pide procesar video de horas: no cabe en una función de Vercel. Dónde corre y cuánto cuesta, sin averiguar.

## Antes de construir

- [ ] Prueba con una grabación real ya marcada a mano: cuántos guiones encuentra, cuánto tarda y cuánto cuesta.

## Done cuando

- [ ] En tres grabaciones reales, media corrige menos de una marca de cada diez.
