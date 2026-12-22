---
id: 548
etapa: mcp
serves: "ADR 0119 punto 1: Media escribe por el MCP, en lote"
depends: [326, 543]
status: todo  # 10-dic: mapa aprobado por Mani; va de último, después de la parrilla (326)
pedido_por: "Mani, 10-dic: sí, en lote y de último. Cambia la decisión del 7-dic"
usuarios: "el equipo de Media y gerencia"
pantalla: "ninguna: el cambio se ve en Media"
medida_de_uso: "`mcp_vistas_previas` por acción de Media"
---

# 548 · Media por el MCP, en lote

## Por qué
Crear las piezas de una semana son tantos formularios como piezas. Es el trabajo repetido que la IA hace bien.

## Qué entra
Las 8 funciones de hoy: crear y editar pieza, crear y editar creador, crear tipo de pieza, crear link fijo, marcar publicada y
descartar. Editar pieza y creador llevan su propia acción: `editar_registro` (544) se descartó.

Va después de la parrilla (326) porque ese ticket puede cambiar qué es una pieza.

## Done cuando
- [ ] «Crea las piezas de esta semana con esta lista» toma dos llamadas y las piezas aparecen en Media.
- [ ] Las 8 funciones están `expuesta` en `cobertura.ts`, con los roles de la pantalla Media.

## Pausas con Daniel

Rige [la regla de aprobación](../media/plan-parrilla-y-cockpit.md#aprobacion-de-daniel): se le muestra a Daniel Tovar antes de
construir y otra vez antes de unir a main, y se espera su respuesta. Cada una se anota en este archivo.
