---
id: 548
etapa: mcp
serves: "ADR 0119 punto 1: Media escribe por el MCP, en lote"
depends: [326, 543]
status: todo  # 10-dic: mapa aprobado por desarrollo; va de último, después de la parrilla (326)
pedido_por: "desarrollo, 10-dic: sí, en lote y de último. Cambia la decisión del 7-dic"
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

**24-dic:** la lista cambia con el ADR 0164. «Descartar» pasa a anular, y se suman repartir a edición, aprobar, pedir corrección,
confirmar una grabación y crear una norma. Se vuelve a contar cuando cierren 333, 334, 579 y 580.

## Done cuando
- [ ] «Crea las piezas de esta semana con esta lista» toma dos llamadas y las piezas aparecen en Media.
- [ ] Las 8 funciones están `expuesta` en `cobertura.ts`, con los roles de la pantalla Media.
