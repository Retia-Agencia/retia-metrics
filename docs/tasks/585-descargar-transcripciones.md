---
id: 585
etapa: comercial
serves: "weekly del 4-nov (F8), Daniel Tovar · docs/reportes/weekly-2026-11-04-transcripcion.md, líneas 114 a 123"
depends: [328]
status: por grill  # 22-dic: el boceto espera a Daniel, con las preguntas de abajo
pedido_por: "Daniel Tovar, 4-nov: «que yo hunda un botón y pueda descargar las transcripciones»"
usuarios: "Daniel Tovar (gerencia); si alguien más, por confirmar"
pantalla: "Calls del programa, junto a la descarga de links de Grain"
medida_de_uso: "descargas por mes en los logs de la ruta"
---

# 585 · Descargar las transcripciones de las llamadas por tipo de cierre

Lo escribió Alejandro el 22-dic en el PR 376 (allá era el 580). Usarlas para generar guiones, Daniel lo dejó para «mucho después»: por
eso va antes que los insights (329 a 332).

## Alcance

- Un botón que baja en PDF las transcripciones de **un programa** en tres grupos: cerraron en la llamada, cerraron con seguimiento y no
  cerraron. De una cohorte o de todo el histórico.
- Dice cuántas llamadas del grupo quedaron por fuera por no tener transcripción.

## Lo que ya existe

- `transcripciones_llamada` (328), `grupoDeCierre` en `lib/queries/escalera.ts` (ADR 0162: no se escribe otra regla) y
  `app/(app)/p/[programa]/calls/grain.csv/route.ts`, que baja los links y da el molde de guardas y filtros.
- **Datos personales:** el texto trae nombres y conversaciones de leads. Lo descarga gerencia; `media` no lee transcripciones
  (ADR 0107 y 0112).

## Preguntas para Daniel

1. «No cerraron», ¿son solo los perdidos o también los que siguen abiertos? El CRM los separa.
2. ¿Un PDF por grupo o uno por llamada?
3. Si una venta tuvo varias llamadas, ¿van todas o solo la del cierre?
4. ¿El PDF lleva el nombre del lead?

## Avance

- **22-dic:** boceto de Alejandro con la pantalla y un PDF de muestra: https://claude.ai/artifact/6rS3DSiwGxjFH32MxdYHP9 (privado
  hasta que lo comparta). Rigen las [pausas con Daniel](../media/plan-de-ataque.md#pausas-con-daniel).

## Done cuando

- [ ] Los tres grupos cuadran con el grupo de cierre del Hub para el mismo programa y la misma cohorte.
- [ ] Todo el histórico baja dentro del tiempo máximo de la ruta.
- [ ] Un usuario `media`, o un gerente sin ese programa, recibe un rechazo aunque fuerce la dirección.
- [ ] El MCP y `docs/mcp.md` al día, o el PR dice por qué no hacía falta.
