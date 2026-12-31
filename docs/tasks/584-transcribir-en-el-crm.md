---
id: 584
etapa: media
serves: "ADR 0111 punto 2d · docs/media/cockpit-mapa-y-migracion.md §3.2, §5.4 y R1"
depends: [322]
status: en curso  # 24-dic: la pantalla y su cola están en producción (#408) y el traslado (#407) corrió por primera vez en producción. Probado con los servicios reales. Falta que el equipo pase del cockpit al CRM y repetir el traslado ese día
pedido_por: "desarrollo, 24-dic: el cockpit entra completo a la app. Uso medido el 8-dic: 238 transcripciones y 32 tandas en 30 días"
usuarios: "2 de coordinación de media"
pantalla: "Media › Guiones › Transcribir"
medida_de_uso: "links transcritos por semana en el CRM contra los que siguen entrando al cockpit"
---

# 584 · Transcribir links en el CRM

## Alcance

- Pegar uno o varios links. Antes de gastar, dice cuáles ya se transcribieron o se grabaron.
- Cada pegada es una **tanda**, con quién la hizo y cómo va cada video. Reintentar y abandonar, uno por uno.
- Si el video no está en español, el guion queda traducido.
- **La cola la empuja el servidor**, no la pestaña: hoy, si se cierra, se detiene
  ([mapa](../media/cockpit-mapa-y-migracion.md), §3.2). Se conserva el reclamo de 3 minutos que evita pagar dos veces.
- Rutas propias en `app/(app)/media/guiones/`, con su tiempo máximo declarado: el de la app es de 30 s.
- **Traslado de su bloque** el día que sale: tandas y transcripciones (322). Ese día el cockpit deja de aceptar links.

## Cómo se construye (24-dic)

**Pantalla:** pestaña Guiones de Media, en `/media/guiones/transcribir`. Pegar, «Revisar» (no gasta nada) y «Transcribir N». Debajo, las
tandas de la más nueva a la más vieja, con quién la pegó y cómo va; los guiones se leen al abrir una. Se puede ver solo lo que falló.

**La revisión reparte cada link en un solo grupo,** en este orden: ya grabado, falló antes (se arregla con Reintentar, no pegándolo otra
vez), ya transcrito (abre su guion), en cola, nuevo. Solo los nuevos se transcriben.

**La cola:**
- `after()` la empuja al pegar y al reintentar; un cron cada 5 minutos recoge lo que quede. La página y el cron declaran 300 s.
- Cada trabajador reclama **un** video con `FOR UPDATE SKIP LOCKED`, y solo escribe el resultado si el reclamo sigue siendo suyo. Un
  reclamo vence a los 6 minutos, más de lo que vive una función.
- Cinco intentos como máximo, contados al reclamar: un video que tumba la función no se paga sin fin.

**Qué hace con cada respuesta** ([Supadata](https://docs.supadata.ai/errors/list)):

| Respuesta | Qué pasa |
|---|---|
| Texto en español | Listo |
| Texto en otro idioma | Se guarda y después se traduce. Si la traducción falla, la siguiente pasada solo traduce: no vuelve a pagar la transcripción |
| 202, quedó en espera | Se guarda el número del trabajo y se consulta, que no cuesta. El cockpit lo perdía y pagaba otra vez |
| Sin texto (206) | Un segundo intento escuchando el audio, una sola vez; si tampoco, «sin guion» |
| La IA no pudo traducir | Lo dice en un campo aparte de la respuesta (`lib/media/traductor.ts`), nunca en el texto: queda el guion original, sin traducir, y no se puede pasar a guion |
| 401, 402 o sin cupo del mes | No es culpa del video: vuelve a la cola sin contar intento, la pasada se detiene y la pantalla dice por qué |
| 403 o 404 | Falló: privado o borrado |
| 429 por ritmo | No cuenta intento: pausa corta y sigue |
| 5xx o se cayó la red | Espera y vuelve a intentar, sin cobro |
| Pasaron 130 s sin respuesta | Falló. Ese corte sí se cobra, así que solo lo repite una persona |

**Base:** a `tandas`, quién la creó. A `transcripciones`, cuándo se reclamó, intentos, número del trabajo, la lista cerrada de estados y el
índice de la cola. `procesada_en` vuelve a decir solo cuándo terminó.

**Traslado de su bloque:** tandas, transcripciones y grabados (sin ellos la revisión no puede avisar). Se puede repetir, actualiza lo que
cambió allá y respeta lo ya transcrito aquí. Muchos guiones «listos» del cockpit siguen en su
idioma (lo del motor nunca se tradujo): entran marcados «sin traducir» y se traducen solo si alguien le da Reintentar.
Se corre con `--bloque transcribir` (los pasos están en la cabecera de `scripts/trasladar-cockpit.ts`). La primera corrida fue el 24-dic,
con los conteos y el texto iguales a los del cockpit; falta otra el día del corte. Antes, que el cockpit no tenga videos pendientes: entrarían
a la cola del CRM y se pagarían dos veces.

**Se deja afuera:** marcar grabado (579 y 325), el aviso de «guion cortado» (necesita la duración, que se compra en el 325; la cobertura sí
se guarda) y el corte del cockpit a 6.000 caracteres, que recortaba sin avisar.

## Supuestos

- Lo ve quien trabaja contenido (media y gerencia). No se filtra por programa: son videos públicos de otros y no tienen creador nuestro.
- Se usan las mismas cuentas de Supadata y Anthropic del cockpit. Mientras vivan los dos, comparten cupo.

- Mientras el motor siga en el cockpit puede volver a pagar un video ya transcrito aquí. Se acepta; el costo está sin medir.
- La tanda vieja queda sin autor: sus usuarios no existen en el CRM.

## Fuera

Colecciones y limpieza (325). La búsqueda de referentes (324).

## Done cuando

- [ ] Se pegan 10 links, se cierra la pestaña y los 10 terminan. Los 10 a la vez, probado en local con un servicio falso; en producción, 4 links de TikTok e Instagram y una retraducción salieron bien, uno de ellos dejando la pantalla.
- [x] Dos procesos a la vez no transcriben el mismo video dos veces (test).
- [x] Un link ya transcrito en el cockpit avisa antes de gastar (probado en local; los datos están en producción desde el 24-dic).
- [ ] Una semana sin links nuevos en el cockpit.
