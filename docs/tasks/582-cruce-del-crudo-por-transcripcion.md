---
id: 582
etapa: media
serves: "docs/media/norte.md §2, paso 3 · F7"
depends: [579, 325]
status: en curso  # 29-dic (desarrollo): vuelve; «el cruce es una de las funcionalidades principales». Primero se mide con una grabación real
pedido_por: "gerencia, 24-dic: «la cereza del pastel sería que se transcribe el video ahí en línea y se cortan los crudos»"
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

Los programas de esa prueba se borraron el 30-dic, al construir el motor; el audio inventado quedó en `tests/fixtures/crudo-inventado.json`.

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
(1.142 guiones limpios y 372 transcripciones sin limpiar), entre ellos los 148 de las cuatro colecciones de la creadora. Los
aciertos contra el documento de ese día están en la sección siguiente.

| Tipo de video | Videos | Con su texto en el CRM | Qué se vio |
|---|---|---|---|
| Guion leído o dictado | 27 | 1 | Lo ubicó entre los segundos 27 y 136; leyendo, va del 20 al 137. Puntaje 0,62 de 2: sale como «dudoso» |
| Pregunta con respuesta libre o a dos voces | 4 | 0 | El cuerpo no está escrito en ningún lado: solo se puede buscar la pregunta |
| Anuncio | 5 | 0 | Su texto no vive en el cockpit |

- **El cuello es el guion, no el cruce.** El texto de 35 de los 36 no aparece en el CRM. Se comprobó con otro método, palabras raras compartidas sin
  orden: el acierto da 0,27 y ningún otro pasa de 0,14. El único que está ni siquiera es de sus colecciones.
- **La primera versión se perdió ese único guion.** Leyeron un recorte con otras palabras, y se medía solo qué parte del escrito se
  dijo. Ahora mide también qué parte de lo dicho sale del guion. Los umbrales se ajustaron con este mismo caso: falta probarlos con otra
  grabación.
- **Falsos positivos:** ninguno en los 15 archivos, con esos umbrales. El audio inventado sigue en 12 de 12, con 1 s de error máximo.
- **Repeticiones:** un mismo guion se intentó en cuatro archivos y con otras palabras. Con el último intento como guion, encontró los
  otros tres.
- **Buscar solo por la pregunta o la primera frase** (30-dic: no entró al motor): coincidió con 11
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

## Aciertos contra el documento de ese día (29-dic)

El documento trae 31 guiones: 29 con texto, 1 sin guion y 1 que solo nombra una escena. Lo que anotó el equipo a mano: 10 con archivo y
minuto, 12 solo con archivo, 4 «no se grabó» y 5 sin nada. Los minutos son de la otra cámara: se alinearon las dos por sonido, y en
las ocho tomas revisadas dos tramos distintos dieron el mismo desfase (entre −11,6 y +1,2 s).

| Medida | Contra la lista del día |
|---|---|
| Guiones con texto que sí se grabaron | 27 |
| Encontrados | 27: 26 «grabado» y 1 «dudoso», porque la toma se corta a mitad del guion |
| Perdidos | 0 |
| Marcados de más | 0. Los 2 con texto que no se grabaron salieron como no grabados |
| Inicio, contra los 10 minutos anotados | 7 a menos de 5 s. Los otros: 7, 10 y 26 s |

- **Contra todo el CRM más la lista del día** (1.543 textos) da lo mismo. **Contra el CRM sin la lista, encuentra 1 de 27.**
- **Tres anotaciones a mano estaban mal,** comprobado leyendo: un «no se grabó» que sí se grabó completo al cuarto intento, y dos
  guiones anotados en el archivo siguiente al suyo.
- **Los inicios malos son de la transcripción:** los de 10 y 26 s caen donde se saltó voz o corrió la hora, y volver a oír ese pedazo da
  el inicio correcto. El de 7 s no es error: el equipo anotó un arranque fallido y el cruce marcó el siguiente.
- **Umbrales:** no se tocaron para esta medida. Se habían ajustado con el audio de esta misma grabación; la versión anterior a ese
  ajuste también da 27 de 27, con los mismos inicios.
- **Lo que no cubre:** el guion que solo nombra una escena, el video fuera de guion, las preguntas y los anuncios. Los textos de
  stories del documento (se leyeron 10, el último cortado) no coincidieron con ninguna toma.
- **Links de referencia:** de los 31, por su id, 1 está en una colección (de otro creador) y 3 están transcritos. Dos de esos tres
  siguen en inglés, y por eso el cruce por texto no los vio.
- **Alcance:** una creadora, un día y una cámara. Falta repetirlo con otra grabación.

**Qué hace falta para que sirva:** que los guiones de la grabación estén en la app antes de grabar, con su número, y las preguntas y los
anuncios como tipos propios. Con esa lista corta el cruce solo escoge entre 30 o 40 textos.

## El motor (30-dic)

Apagado mientras no esté `GROQ_API_KEY`: sin ella la pantalla no muestra botones ni avance. Desarrollo, 30-dic: «Motor ya. Construyo la transcripción y el
cruce; la pantalla espera a Grabaciones».

| Pieza | Qué hace |
|---|---|
| `lib/media/audio-del-crudo.ts` | Lee el índice del video y saca un tramo de audio sin bajar el video. Solo audio sin comprimir de 16 bits |
| `lib/media/carpeta-del-crudo.ts` | La carpeta de Drive, con la cuenta de servicio y a un ritmo que su cuota aguanta |
| `lib/media/oyente.ts` | La única puerta al servicio que transcribe |
| `lib/media/cruzar-guiones.ts` | El cruce, puro |
| `lib/media/cola-de-cruces.ts` | El trabajo en segundo plano: oye, guarda lo pagado y cruza |
| `lib/media/cruce-de-crudo.ts` | `pedirCruce`, `leerCruces` y `loQueSeOyo`, lo que usa la pantalla |
| `lib/media/hallazgos-del-cruce.ts` | De las propuestas a la lista: un hallazgo por guion y cómo abre su fila. Puro |

**Prueba de necesidad.** Dos tablas y un cron, para lo que pide el encabezado de este ticket:

- `cruces_de_crudo`: el trabajo y su propuesta, uno por crudo. Sin ella no hay segundo plano. No cabe en `crudos`, que es un hecho que
  anota audiovisual.
- `tramos_oidos`: lo que se pagó. Va aparte porque pertenece al video y no al crudo: el mismo video en otra carpeta, o el cruce repetido, no
  se paga otra vez.
- La cola del 584 no se extendió: allá cada fila es un video con un paso pago; aquí un trabajo son decenas de tramos y termina en un cruce.
- Medida de uso: `select estado, count(*) from cruces_de_crudo group by 1`, y cuántos minutos de la propuesta coinciden con los de las piezas.

**Lo que se comprobó.** El cruce da las mismas tomas, segundos y parecidos que el programa de la prueba: 27 de 27 con la grabación real, en
1,3 s en vez de 25. El audio de un tramo real es igual al de `ffmpeg` (correlación 0,9998). Cinco minutos de audio son 606 pedidos y 37 s a
Drive, 4,6 s de procesador y 200 MB de memoria, desde un computador. Pedir tres tramos a la vez tardó 185 s: Drive da
su máximo con 12 lecturas, y con más se pone lento. Por eso se oye un tramo a la vez.

**Decisiones de este PR**

- El audio no se guarda en ningún lado; lo que se dijo, sí. Como incluye la charla entre tomas, ninguna de las dos tablas se lee por SQL en el
  MCP.
- Cada paso paga una sola cosa y la guarda: un tramo, o un hueco que se vuelve a oír. Si dos crudos distintos con el mismo video se oyen en el
  mismo momento, ese tramo sí se paga dos veces; con un solo cron cada cinco minutos no debería pasar.
- Un crudo es una sola cámara. Si el link trae carpetas adentro y ningún video, lo dice y no oye nada: dos cámaras serían pagar dos veces.
- Un guion de menos de 20 palabras no se busca y sale como `muy_corto`: tan corto coincide por azar.
- Lo que se dijo sin guion sale con su texto y su minuto, si pasa de 20 palabras.

**Quién transcribe: Groq, `whisper-large-v3`** (desarrollo, 30-dic: «Sí a las tres, pero confirma primero lo del entrenamiento»).

- **Por qué:** 0,111 USD por hora con la hora de cada palabra, unos 0,17 por cámara de 93 min. ElevenLabs cuesta 0,20 y guarda el audio salvo en
  Enterprise; Deepgram, 0,258.
- **Entrenamiento:** su contrato (4.2) no le deja entrenar con lo que se le manda, salvo permiso del cliente
  ([contrato](https://console.groq.com/docs/legal/services-agreement)). Los registros de hasta 30 días se apagan en Data Controls
  ([datos](https://console.groq.com/docs/your-data)); falta ver que la cuenta lo permita.
- **Probado con una sola toma real de 296 s** (30-dic, con la retención cero activada), contra la transcripción hecha en el computador:

  | Medida | Resultado |
  |---|---|
  | Palabras iguales | 687 de 701; el resto, casi todo conteos, muletillas y variantes. Ninguna frase inventada ni repetida |
  | Diferencia en la hora de cada palabra | Mediana 0,13 s; 95 % a menos de 0,45 s; la peor, 3,3 s, en un conteo |
  | Cruce | Las mismas 5 tomas con el mismo estado. Inicios a 0,1 s, salvo uno a 0,8 s |
  | Tiempo y costo | 7,2 s y 0,009 USD, calculado con la tarifa |
  | Formato | `verbose_json` con `timestamp_granularities[]=word` trae la hora por palabra. No se probó `json` |

- **El cupo de la cuenta,** según la respuesta: 1.800 s de audio por hora, que se recuperan de a poco, y 100 pedidos al día. Una cámara de 93 min
  tarda unas 2 h. El tope publicado es de 2 h de audio al día ([límites](https://console.groq.com/docs/rate-limits)): dos cámaras no caben. El plan
  Developer da más cupo, sin cifra publicada para este modelo, y abre los lotes ([Batch](https://console.groq.com/docs/batch)): mitad de precio,
  no gastan ese cupo y tardan hasta 24 h o más. El motor no usa lotes todavía.
- **Supadata, que ya se paga, no sirve aquí:** según su documentación da segmentos y no palabras, y solo recibe un link público.

**Encendido y probado en producción (30-dic).** Una toma de 11 minutos con 6 guiones: los 4 completos salieron con su minuto, el que la toma corta a la mitad
quedó en «Revisar» y el que es de otra toma, en «No apareció». Tardó 2 min 14 s y costó 0,02 USD. La grabación de prueba se anuló y sus guiones se quitaron.

**Falta:** medir una cámara completa en producción, leer audio comprimido (AAC: celular y videos exportados) y alinear la segunda cámara por sonido.

## La pantalla

En el paso «Qué se grabó» de la grabación, media o gerencia piden «Buscar en el audio», uno por crudo. El motor propone y la persona confirma.

- Lo encontrado llega marcado con su video y sus minutos. Dudoso, corto, no apareció y sin buscar quedan sin decidir y no se envían. Sin
  propuesta, la lista es la de siempre: todo marcado.
- La fila que la persona ya tocó no cambia cuando llega un resultado.
- Repetir la búsqueda conserva la propuesta anterior hasta tener la nueva. Por eso la propuesta guarda también los videos que nombra.
- Lo que se oyó se lee solo dentro de una toma propuesta: lo que se habló fuera de los guiones no se le muestra a nadie.
- La pieza guarda en qué video quedó (`crudo_video_id` y `crudo_video_nombre`), y el editor lo abre directo. Si cambia la carpeta, se borra.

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
- [x] Los guiones de esa grabación, con los que no se grabaron marcados (29-dic).
- [x] Las cámaras no arrancan a la vez: alinearlas por sonido antes de dar los minutos (29-dic, 8 tomas).
- [x] Cuánto tarda y cuánto cuesta (29-dic).
- [x] Cuántos guiones encuentra de los que se llevaron ese día: 27 de 27 (29-dic).
- [x] Volver a oír los huecos de la transcripción, dentro del programa (30-dic, con un servicio de mentira).
- [ ] Repetirlo con otra grabación, sin tocar los umbrales.

## Done cuando

- [ ] En tres grabaciones reales, media corrige menos de una marca de cada diez.
