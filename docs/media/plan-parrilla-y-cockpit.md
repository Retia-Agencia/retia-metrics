# Media en el CRM: la parrilla primero, el cockpit después (plan del 8-dic-2026)

> **24-dic-2026:** la reunión con media y gerencia ocurrió. El diseño y el orden de construcción viven en [`norte.md`](./norte.md).
> Aquí sigue vigente lo medido del cockpit. Cómo se muda: [`cockpit-mapa-y-migracion.md`](./cockpit-mapa-y-migracion.md); quién y
> cuándo: [`plan-de-ataque.md`](./plan-de-ataque.md).

Grill de desarrollo del 8-dic sobre los tickets 322 y 323. Reemplaza el orden del ADR 0111 punto 2 (traslado → fachada →
pantallas) por: **parrilla → reunión con media → pantallas del cockpit portadas, cada una con su traslado**.

## Por qué se centraliza

Media pidió tener su operación en un solo lugar: la grilla de videos editados, lo que entra de edición y lo que se
publica (reunión de Media Ops con media A y media B; pendiente 6 de gerencia del 3-nov: «parrilla desde edición,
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

## Decidido por desarrollo (8-dic)

1. **No se traslada nada todavía.** Las tablas de la 0108 siguen vacías en producción. Trasladar sin pantallas deja una
   foto que se pone vieja el mismo día (media sigue escribiendo en el cockpit) y el 323 dejaría los candidatos en
   tablas que nadie ve.
2. **Primero la parrilla (326).** No depende del cockpit: se apoya en las piezas, que ya viven en el CRM (317 y 321).
3. *(Reemplazado por `norte.md` §3.)* **Cada fila de la parrilla lleva,** además de creador, red, fecha, link con UTM y «ya publiqué»: el link al video
   editado, el estado de edición, el copy y el CTA, y el editor con su costo.
4. **Las llaves de Supadata, Anthropic y Apify viven en el CRM**, como variables de entorno (`.env.local` y Vercel,
   `restricciones.md#secretos`), cuando se porte la pantalla de transcribir. Enmienda el ADR 0111 (ver su sección
   «Enmienda del 8-dic»).
5. **Validar antes de construir:** maqueta y brief en una reunión con media y gerencia; se construye con lo que
   digan. Sin suposiciones: lo que no está escrito se pregunta.
6. **Antes de enero:** la parrilla y este plan. Lo demás se construye solo si queda tiempo y con el mismo rigor.

## Por cerrar en la reunión con media y gerencia

Brief para la reunión (deck con la maqueta de la parrilla, privado de desarrollo hasta que lo comparta):
https://claude.ai/artifact/LvUPhSzPx3iBubGJiMj2UP

| # | Pregunta | Respuesta del 24-dic |
|---|---|---|
| R1 | ¿Quién crea cada fila: el editor al entregar, media al planear la semana, o los dos? | **Media.** Las crea al confirmar la grabación, o con «Crear pieza» (F6) |
| R2 | ¿Por qué estados pasa una pieza (p. ej. por editar → editada → aprobada → publicada)? | **En participio y sin «descartada»** (F6, F7; ADR 0164) |
| R3 | ¿El editor tiene usuario propio en el CRM? ¿Uno por editor? | **Sí, limitado a su cola** (F6). También audiovisual (F7). Cómo: ticket 580 |
| R4 | El costo por video: ¿fijo por editor o por pieza? ¿Quién lo ve? | Sin responder. Gerencia habló de nómina, no de pago por video (F7). Ticket 336, pregunta 14 |
| R5 | ¿Dónde vive el video editado (Drive, otro)? | **En Frame**; el crudo, en el Drive de audiovisual (F6, F7) |
| R6 | De las pantallas del cockpit, ¿cuáles usan de verdad? ¿Se pueden soltar calificar, referentes, sugeridos y descartes? | Sin responder. Desarrollo: el cockpit entra completo. Ticket 336, pregunta 13 |
| R7 | ¿Quién presenta la parrilla a los creadores y quién es dueño de las reglas del calendario ahora que operaciones salió? | Las reglas las explican media A y media B y las aprueba gerencia (F7). Quién lo presenta a los creadores, sin responder |

## Cómo se muda el cockpit

Reemplazado el 24-dic por el plan de ataque: la parrilla y el cockpit van en un carril propio, a la vez que la pieza. Lo de abajo es el
razonamiento del 8-dic.

1. **Primero la pieza, la edición y la parrilla** (333, 580, 579, 334, 326).
2. **Pantallas vivas del cockpit**, una por una, adaptadas al sistema visual del CRM: transcribir y tandas; después
   guiones limpios, colecciones y grabados. Se reescribe la capa de datos (el cockpit lee con supabase-js y RLS; el
   CRM lee en el servidor con drizzle y el rol se enforza en cada ruta); la interfaz se adapta.
3. **El traslado de cada bloque corre el día que su pantalla sale**, y la del cockpit pasa a solo lectura ese día.
   Pendiente técnico: el importador del 322 hoy traslada todo junto; habría que partirlo por bloque o hacer un solo
   corte cuando estén todas.
4. **Motor (323):** la fachada para n8n cuando exista la pantalla que muestra los candidatos.
5. **Lo dormido** (calificar, referentes, sugeridos, descartes) solo si R6 dice que se usa.
6. **Apagar el cockpit (327)** cuando la última pantalla viva esté en el CRM.

## Si desarrollo sale antes de terminar

El cockpit sigue funcionando tal como está (su base, su app y sus workflows de n8n no se tocaron). La 0108 queda como
esquema listo y vacío. Quien lo reemplace retoma desde el punto 2 con este documento y los tickets 322 a 327.
