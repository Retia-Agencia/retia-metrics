# Media en el CRM: la parrilla primero, el cockpit después (plan del 8-dic-2026)

Grill de Mani del 8-dic sobre los tickets 322 y 323. Reemplaza el orden del ADR 0111 punto 2 (traslado → fachada →
pantallas) por: **parrilla → reunión con media → pantallas del cockpit portadas, cada una con su traslado**.

## Por qué se centraliza

Media pidió tener su operación en un solo lugar: la grilla de videos editados, lo que entra de edición y lo que se
publica (reunión de Media Ops con Majo y Dani Rodríguez; pendiente 6 de Dani Tovar del 3-nov: «parrilla desde edición,
usuario del audiovisual», `brain/02 Projects/retia/pendientes-retia.md:88`). Centralizar es el fin; mudar el cockpit es
solo un medio, y se hace únicamente donde le ahorra tiempo a media (`propuesta.md` §4.5 punto 1).

## Lo medido (8-dic, solo lectura)

| Qué | Cifra | Fuente |
|---|---|---|
| Contenido del cockpit (Retia, instancia de reels) | 6 voces, 28 temáticas, 96 referentes, 868 calificados, 2.169 transcripciones, 1.090 guiones limpios, 20 colecciones con 1.270 videos, 802 grabados | `npm run cockpit:extraer` |
| Peso de ese contenido | 9 MB (transcripciones 3,4 MB, calificados 2,3 MB) | el JSON extraído |
| Base del CRM | 134 MB; 19 conexiones en uso de 60 | `pg_database_size`, `pg_stat_activity` |
| Uso del cockpit en 30 días | **vivo:** transcribir (238, la última el 7-dic), tandas (32), motor (9 candidatos); **hasta el 21-nov:** guiones limpios (133), grabados (110), videos a colecciones (136); **dormido:** calificar (1), referentes (0), sugeridos y descartes (0) | fechas de cada tabla |
| Piezas de media en el CRM | 4, todas del 29-oct y todas anuladas: **media no ha adoptado las piezas** | `piezas` en producción |
| Usuarios con rol `media` | 2 | `users` |

**Capacidad:** el CRM aguanta el contenido del cockpit sin cambio de plan (+7% de tamaño). Las dos bases están en la
misma organización de Supabase y el egress es de la organización, así que mudar no lo sube ni lo baja. El riesgo real
es el diseño de cada consulta (el cockpit ya tuvo que pasar a leer el histórico de a 1.000 filas, su commit del
10-nov). Por eso cada pantalla portada cumple el tope de consultas de los guardianes y se mide contra la del cockpit.

## Decidido por Mani (8-dic)

1. **No se traslada nada todavía.** Las tablas de la 0108 siguen vacías en producción. Trasladar sin pantallas deja una
   foto que se pone vieja el mismo día (media sigue escribiendo en el cockpit) y el 323 dejaría los candidatos en
   tablas que nadie ve.
2. **Primero la parrilla (326).** No depende del cockpit: se apoya en las piezas, que ya viven en el CRM (317 y 321).
3. **Cada fila de la parrilla lleva,** además de creador, red, fecha, link con UTM y «ya publiqué»: el link al video
   editado, el estado de edición, el copy y el CTA, y el editor con su costo.
   **22-dic:** el costo queda fuera hasta que Daniel lo pida (R4); lo demás sigue.
4. **Las llaves de Supadata, Anthropic y Apify viven en el CRM**, como variables de entorno (`.env.local` y Vercel,
   `restricciones.md#secretos`), cuando se porte la pantalla de transcribir. Enmienda el ADR 0111 (ver su sección
   «Enmienda del 8-dic»).
5. **Validar antes de construir:** maqueta y brief en una reunión con media y Daniel Tovar; se construye con lo que
   digan. Sin suposiciones: lo que no está escrito se pregunta.
6. **Antes de enero:** la parrilla y este plan. Lo demás se construye solo si queda tiempo y con el mismo rigor.

<a id="aprobacion-de-daniel"></a>
## Todo pasa por Daniel antes de quedar fijo (22-dic)

Daniel Tovar pidió ver lo que se haga, sobre todo lo visual, **antes** de que quede estandarizado, para no hacer cambios sobre la
versión final (se lo dijo a Alejandro el 22-dic). Rige para todo el frente de media, tenga pantalla o no.

| Pausa | Qué se le muestra | Qué no se hace hasta que responda |
|---|---|---|
| 1. Antes de construir | El boceto con datos ficticios, en computador y en celular si se usa ahí. Si no hay pantalla (un traslado, un cambio en n8n), qué va a cambiar en palabras simples y con un ejemplo | Escribir código, migrar o trasladar |
| 2. Antes de unir a main | Lo mismo, ya funcionando, con los pasos que haría la persona que lo usa | Unir a main, publicar o correrlo en producción |

- **Se para de verdad.** Tras mostrarle algo, el siguiente movimiento de media no arranca hasta tener su respuesta.
- **Solo cuenta un sí explícito de Daniel**, directo o contado por quien lleve el frente. El silencio no aprueba, y el visto bueno de otra
  persona no lo reemplaza.
- **Si pide cambios,** se hacen y se le vuelve a mostrar. Lo aprobado no se cambia después sin mostrárselo otra vez.
- **Un trabajo grande se parte en cortes** y cada corte tiene sus dos pausas.
- **Queda escrito** en el Avance del ticket: fecha, enlace a lo que vio, respuesta y cambios pedidos.
- Su aprobación no reemplaza los otros permisos: migrar, publicar o tocar n8n siguen pidiendo el suyo.

## Qué responden las transcripciones y qué sigue abierto (corregido el 22-dic)

El 8-dic estas preguntas quedaron todas como abiertas, pero la weekly del 4-nov (F6) y el daily del 26-oct (F4) ya respondían
varias. **Donde este plan choque con una transcripción, manda la transcripción.**

| # | Pregunta | Lo que ya se dijo | Lo que falta |
|---|---|---|---|
| R1 | ¿Quién crea cada fila? | **Reels:** salen del doc de guiones que sube media, una por guion grabado (F6). **Historias:** del cruce del mes, organizadas por día (F2) | Si media revisa la lista antes de crear las filas |
| R2 | ¿Por qué estados pasa una pieza? | Los pasos nombrados: por editar, editado, aprobado, publicado (F6). Para el editor basta «terminó, sí o no» (F4). «El creador no dejó» va aparte, con su porqué (F2) | Confirmarlos y ubicar las correcciones |
| R3 | ¿El editor tiene usuario? | **Sí** (F6): asigna crudos y guiones y sube el link del reel editado; **no ve la parrilla**. El audiovisual también, para subir crudos | Cuántos son |
| R4 | ¿Costo por video? | El pago al editor **no se mapea** (F4). Ninguna transcripción pide mostrar el costo; F1 solo lo usa de ejemplo | Que Daniel diga si lo quiere; mientras tanto no entra |
| R5 | ¿Dónde vive el video? | Los crudos, en carpetas de Drive; el reel editado, como link que sube el editor (F6) | Dónde queda alojado el reel editado |
| R6 | ¿Qué pantallas del cockpit usan? | Describieron transcribir, calificar, colecciones y guion limpio, y pidieron cambiar la calificación (F2, F3, F4) | Si aún usan calificar, referentes, sugeridos y descartes: la medición del 8-dic los da dormidos |
| R7 | ¿Quién es dueño de las reglas del calendario y quién presenta el método? | Las reglas son de **Majo** (F4) | Quién lo presenta a los creadores |

**Falta una fuente:** las reglas para asignar videos a editores. Daniel dice en F6 que las explicó en los videos, y esa parte no
está transcrita en el repo (F2 se corta antes). Hay que pedirle el video o que las repita.

Brief del 8-dic (deck con la maqueta de la parrilla, privado de Mani hasta que lo comparta):
https://claude.ai/artifact/LvUPhSzPx3iBubGJiMj2UP. Es anterior a esta corrección.

**Maqueta vigente (22-dic):** https://claude.ai/artifact/6rS3DSiwGxjFH32MxdYHP9. Corrige con las transcripciones la propuesta que circuló con el equipo
(https://claude.ai/artifact/L3reegXoKHWBNJPJN1z7Sr).

## Orden de trabajo (propuesta del 22-dic, la confirma Daniel)

Cambia el orden del 8-dic: la edición sube, porque Daniel la llamó «el pedazo duro» y de ahí sale lo que llena la parrilla.

1. **Mostrarle a Daniel la parrilla de hoy** (326, PR 375 abierto). Se construyó antes de esta regla: no se une a main sin su sí.
2. **Boceto del flujo de edición** (579) y las preguntas abiertas de arriba, con Daniel, Majo y Dani. Es también buena parte del
   levantamiento (336).
3. **Flujo de edición** (579), corte por corte, y lo que falta de la parrilla (326).
4. **Descarga de transcripciones** (580): pequeña y no depende de lo anterior.
5. **Pantallas vivas del cockpit**, una por una: transcribir y tandas; después guiones limpios, colecciones y grabados. El
   traslado de cada bloque corre el día que su pantalla sale, y la del cockpit pasa a solo lectura ese día. Pendiente técnico: el
   importador del 322 traslada todo junto; habría que partirlo por bloque o hacer un solo corte al final.
6. **Motor (323):** la fachada para n8n cuando exista la pantalla que muestra los candidatos.
7. **Lo dormido** del cockpit, solo si R6 dice que se usa. **Apagar el cockpit (327)** cuando la última pantalla viva esté en el CRM.
8. **Insights con IA para guiones** (329 a 332): Daniel los dejó para «mucho después» (F6).

El cockpit tenía fecha de revisión el 19-dic (ticket 336). No hay registro de que el levantamiento ocurriera, así que seguir o no
con los puntos 5 a 7 está por decidirse.

## Si Mani sale antes de terminar

El cockpit sigue funcionando tal como está (su base, su app y sus workflows de n8n no se tocaron). La 0108 queda como
esquema listo y vacío. Quien lo reemplace retoma desde el orden de trabajo de arriba con los tickets 322 a 327, 579 y 580.
