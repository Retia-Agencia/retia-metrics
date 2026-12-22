---
id: 580
etapa: media
serves: "extraccion.md §4.4 (M26) · weekly del 4-nov (F6), Daniel Tovar · X-11 de docs/_archivo/paid-media-2026-11-09.md"
depends: [328]
status: por grill  # 22-dic: falta el boceto aprobado por Daniel Tovar y las preguntas de abajo
pedido_por: "Daniel Tovar, weekly del 4-nov: «que yo hunda un botón y pueda descargar las transcripciones»"
usuarios: "Daniel Tovar (gerencia); si alguien más, por confirmar"
pantalla: "Calls del programa, junto a la descarga de links de Grain que ya existe"
medida_de_uso: "descargas por mes en los logs de la ruta"
---

# 580 · Descargar las transcripciones de las llamadas por tipo de cierre

## Por qué

Es lo único que Daniel dijo necesitar **por ahora** de las transcripciones. Usarlas para generar guiones lo dejó para «mucho
después», así que este ticket va antes que los insights con IA (329 a 332).

Fuente: `docs/reportes/weekly-2026-11-04-transcripcion.md`, líneas 114 a 123.

## Alcance

- Un botón que descarga en PDF las transcripciones de **un programa**, en tres grupos separados: las que cerraron **en la
  llamada**, las que cerraron **con seguimiento** y las que **no cerraron**.
- Se escoge una cohorte o todo el histórico.
- La descarga dice cuántas llamadas del grupo quedaron por fuera por no tener transcripción.

## Lo que ya existe (se reutiliza)

- Las transcripciones: `transcripciones_llamada`, leídas desde el link de Grain (328).
- El tipo de cierre: `grupoDeCierre` en `lib/queries/escalera.ts` (ADR 0162). No se escribe otra regla.
- La ruta `app/(app)/p/[programa]/calls/grain.csv/route.ts`: hoy baja los **links**, no los textos. Da el molde de guardas y
  filtros.

**Datos personales:** el texto trae nombres y conversaciones de leads. Lo descarga gerencia; el rol `media` no lee transcripciones
(ADR 0107 y 0112) y este ticket no lo cambia.

## Preguntas para Daniel

1. «No cerraron», ¿son solo los perdidos o también los que siguen abiertos? El CRM los separa.
2. ¿Un PDF por grupo o uno por llamada?
3. Si una venta tuvo varias llamadas, ¿van todas o solo la del cierre?
4. ¿El PDF lleva el nombre del lead o sale sin él?

## Pausas con Daniel

Rige [la regla de aprobación](../media/plan-parrilla-y-cockpit.md#aprobacion-de-daniel): primero ve el botón dibujado y un PDF de
muestra con datos ficticios; después, la descarga funcionando antes de unir a main.

## Avance

- **22-dic:** boceto listo con la pantalla de descarga (vista Gerencia) y [PDF de muestra](../media/muestra-transcripciones.pdf) con conversaciones inventadas: https://claude.ai/artifact/6rS3DSiwGxjFH32MxdYHP9 (privado de Alejandro hasta que lo comparta). **Esperando a Daniel**; no se construye antes de su respuesta.

## Done cuando

- [ ] Las dos pausas tienen la aprobación de Daniel anotada en Avance.
- [ ] Los tres grupos cuadran con el grupo de cierre del Hub para el mismo programa y la misma cohorte.
- [ ] Con una cohorte y con todo el histórico, dentro del tope de tiempo de la ruta.
- [ ] Un usuario `media` o un gerente sin ese programa recibe un rechazo aunque fuerce la dirección.
- [ ] El MCP y `docs/mcp.md` al día, o el PR dice por qué no hacía falta.
