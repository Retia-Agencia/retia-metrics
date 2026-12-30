# Media: todas las fuentes en un solo lugar

> Para no volver a investigar ni a definir lo ya hecho. Antes de preguntar o buscar algo de media, mira aquí. Si aparece una fuente
> nueva, entra en esta tabla en el mismo commit. Leído y verificado el 24-dic-2026, salvo que la fila diga otra cosa.

## 1. Dónde vive cada definición

| Pregunta | Documento |
|---|---|
| Qué se construye y por qué | [`norte.md`](./norte.md) (manda) y [ADR 0164](../adr/0164-la-pieza-recorre-seis-hechos-y-se-agenda-por-normas.md) |
| Quién hace qué, en qué orden y sin chocar | [`plan-de-ataque.md`](./plan-de-ataque.md) |
| Cómo se ve | [Maqueta](https://claude.ai/artifact/L3reegXoKHWBNJPJN1z7Sr), dirección visual aprobada por Mani el 24-dic. Fuente: [`media-ciclo-completo.html`](../bocetos/media-ciclo-completo.html) |
| Cómo está hecho el cockpit y cómo se muda | [`cockpit-mapa-y-migracion.md`](./cockpit-mapa-y-migracion.md) y [ADR 0111](../adr/0111-el-cockpit-se-migra-por-estrangulamiento.md) |
| Cuánto se usa el cockpit | [`plan-parrilla-y-cockpit.md`](./plan-parrilla-y-cockpit.md), «Lo medido (8-dic)» |
| Qué falta por preguntar | [ticket 336](../tasks/336-scoping-manejo-de-media-tipo-metricool.md) |
| Qué se dijo en octubre | [`extraccion.md`](./extraccion.md), [`propuesta.md`](./propuesta.md) y [`mapa-mece.md`](./mapa-mece.md) |

## 2. Reuniones

| Código | Reunión | Transcript completo | Qué aporta |
|---|---|---|---|
| F1, F2, F3 | Media Ops Machine, historias y calendario de reels (20-oct) | [`crudo/`](./crudo/) | El proceso entero contado por media |
| F4 | Daily tech (26-oct) | [Wispr](https://notes.wisprflow.ai/shared/DpOR14bQ_d6AiD7uSBeYxhxlm63PEOEp7zYl6ZRel3U); resumen en `crudo/` | El pago a editores no se mapea |
| F5 | Daily tech con la propuesta (28-oct) | [`crudo/`](./crudo/) | Decisiones sobre la visión de octubre |
| F6 | Majo y Dani Rodríguez (24-dic, 9:06) | Vault de Mani; en Wispr, id `8f234d0f` | Estados, Frame, cierre de mes |
| F7 | Daniel Tovar, daily tech (24-dic, 9:30) | Vault de Mani; en Wispr, id `2f7d8c4b` | **La más clave.** Crudos, espacios, normas y las dos saludes |
| F8 | Weekly con Daniel Tovar (4-nov) | [`weekly-2026-11-04-transcripcion.md`](../reportes/weekly-2026-11-04-transcripcion.md), líneas 13 a 123 | El flujo de edición y la descarga de transcripciones |

Extracto de trabajo de F6 y F7: [`crudo/2026-12-24-parrilla-media-y-gerencia-extracto.md`](./crudo/2026-12-24-parrilla-media-y-gerencia-extracto.md).
El texto completo y su enlace no entran aquí porque el repo es público y traen charla personal: está en `brain/02 Projects/retia/notebook/`, en
`reunion-calendario-contenidos-2026-12-24.md` y `tech-daily-retia-2026-12-24.md`. En el PR 376, «F6» es la que aquí es F8.

**Falta una fuente:** las reglas para asignar videos a editores. Daniel dice en F8 que las explicó en unos videos que nadie ha
transcrito. Se piden en la llamada del 336.

## 3. Documentación oficial

| Tema | Qué se confirmó | Fuente |
|---|---|---|
| Frame, avisos | Hay eventos de archivo subido, versión nueva y comentario. Traen solo ids, van firmados, 3 intentos, y se pierden si uno responde 4xx | [Webhooks](https://developer.frame.io/platform/docs/guides/webhooks) |
| Frame, topes | 1.000 eventos por minuto y 20.000 por hora por cuenta; lo que pasa de ahí se descarta | [Webhooks](https://developer.frame.io/platform/docs/guides/webhooks) |
| Frame, carpetas | Se puede crear una por pieza; 3 llamadas por segundo | [Crear carpeta](https://developer.frame.io/platform/api-reference/folders/create) |
| Frame, permiso | Ingreso de Adobe de una persona; sin persona, solo cuentas administradas en Adobe | [Autenticación](https://developer.adobe.com/frameio/guides/Authentication/), [cuentas](https://developer.adobe.com/frameio/guides/Accounts,%20Projects,%20and%20Workspaces/) |
| Frame, comentarios | El minuto llega como número de cuadro | [Migración a la V4](https://developer.adobe.com/frameio/guides/Migration/) |
| Frame, estado de aprobación | Existe como metadato, 100 llamadas por minuto. **Sin verificar** que avise al cambiar | [Metadatos](https://developer.frame.io/platform/api-reference/metadata/show) |
| Frame, transcripción | No sale por la API | [Foro oficial](https://forum.frame.io/t/expose-generated-transcripts-through-the-v4-api-read-export/3484) |
| Frame, planes | Free, Pro 15 USD y Team 25 USD por persona al mes | [Precios](https://frame.io/pricing) |
| Drive | Deja leer un pedazo de un archivo con `Range` | [Descarga parcial](https://developers.google.com/workspace/drive/api/guides/manage-downloads#partial-download) |
| ElevenLabs | 0,20 USD por hora; menos de 5 GB subido o 2 GB por enlace; hora de cada palabra | [Precios](https://elevenlabs.io/pricing/api), [API](https://elevenlabs.io/docs/api-reference/speech-to-text/convert) |
| Vercel Sandbox | Plan Pro: 24 h, 64 GB de disco; 0,128 USD por hora de CPU; lo que baja no se cobra | [Precios](https://vercel.com/docs/sandbox/pricing) |

## 4. Lo que se midió

| Prueba | Resultado | Cómo repetirla |
|---|---|---|
| Saber qué guiones se grabaron, con audio inventado | 12 de 12; 0,5 s de error máximo | [`prueba-del-cruce/cruce.py`](./prueba-del-cruce/cruce.py) |
| Sacar solo el audio de un crudo **real** de Retia en Drive | De un video de 2 GB se leyeron 55 MB (2,7 %) en 32 s, sin errores, en las dos cámaras | [`prueba-del-cruce/leer_audio.py`](./prueba-del-cruce/leer_audio.py) |
| Cruzar una cámara real entera, 93 min (29-dic) | 36 videos y solo 1 con su guion en el CRM: lo encontró, sin falsos positivos. Sin el documento de ese día no hay porcentaje de aciertos | [`transcribir.py`](./prueba-del-cruce/transcribir.py), [`cruce.py`](./prueba-del-cruce/cruce.py) y el [ticket 582](../tasks/582-cruce-del-crudo-por-transcripcion.md) |
| Qué trae una grabación real (12-dic) | 2 cámaras, 11 tomas largas en cada una más clips cortos, 75 GB en total, sin archivo de audio aparte | Detalle en el [ticket 582](../tasks/582-cruce-del-crudo-por-transcripcion.md) |

## 5. Decidido el 24-dic

| Decisión | Quién | Dónde quedó |
|---|---|---|
| Todo es configurable: espacios, horas, tipos, videos por día | Mani | norte §4, ADR 0164 punto 5 |
| Estados en participio y sin «descartada» | Daniel Tovar; Dani R. | ADR 0164 puntos 1 y 2 |
| El cockpit entra completo a la app, en Media › Guiones | Mani | norte §1, ADR 0111 |
| El crudo vive en el Drive de audiovisual y el editado en Frame; la app guarda links | Daniel Tovar; Dani R. | ADR 0164 punto 4 |
| Aprobar se hace en la app, no en Frame **(propuesta de tech)** | Tech | ticket 580 |
| La maqueta es la dirección visual | Mani | arriba, §1 |
| El piso común de los dos carriles, y no más pantallas nuevas en el cockpit | Mani | plan de ataque, «Decidido» |

Y el 22-dic: en media, Daniel ve el boceto antes de construir y la pantalla antes de unir a main
([la regla](./plan-de-ataque.md#pausas-con-daniel)).
