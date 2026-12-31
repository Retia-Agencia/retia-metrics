---
id: 551
etapa: mcp
serves: "ADR 0119 punto 3: todo lo que una persona hace a mano, la IA también"
depends: [542, 549]
status: doing  # 19-dic: los 5 puntos en main (#315). Queda la medida de uso del 12-ene-2027; `mcp_llamadas` no distingue la corrección de etapa ni buscar sin texto (guarda herramienta y resultado), así que se mide el uso de preparar_accion y buscar_leads en conjunto o se decide cómo marcar la variante
pedido_por: "desarrollo, 10-dic: el MCP debe cubrir todo lo que se hace a mano"
usuarios: "closers y gerencia"
pantalla: "ninguna; ya existen en la app"
medida_de_uso: "`mcp_llamadas` de `mover_etapa` con corrección y de `buscar_leads` sin texto"
---

# 551 · Lo que la pantalla hace y el MCP no

La auditoría comparó las acciones de la app con las del MCP. Esto queda por fuera de los tickets 542 a 548:

1. **Corregir etapa a cualquiera abierta.** `mover_etapa` solo sigue las flechas permitidas. `moverDealComo` ya acepta `correccion`.
2. **Escribir un motivo nuevo** al mover un deal, como en la pantalla (`motivoLibre`).
3. **`buscar_leads` sin texto**: «los leads de esta semana sin deal». Depende de lo que el 542 decida que ve un closer.
4. **Filtros del resumen del Hub** por closer, cohorte, SKU y origen: hoy hay que pedir métrica por métrica.
5. **`opciones_de_filtros` dice que también da los ids** de motivos, plataformas y SKU.

## Done cuando
- [x] Cada punto hace lo mismo que su pantalla, con el mismo permiso.
- [ ] A 30 días del deploy, `mcp_llamadas` dice si `mover_etapa` con corrección y `buscar_leads` sin texto se usan (AGENTS.md, uso medido).

## Estado (13-dic)
1. `mover_etapa` acepta `correccion`: va por `deshacerEtapa`, igual que «Corregir», solo a `destinos_de_correccion` y con el mismo
   permiso (quien administra o quien trabaja el deal). Rechaza motivo, pendiente y datos, que la corrección ignoraría, y no devuelve
   `evento_id` porque una corrección no se deshace.
2. `mover_etapa` acepta `motivo_libre` (`texto`, `guardar_como_opcion`). El esquema y la regla «un motivo o el otro» viven en
   `lib/deals/resolver-motivo-libre.ts` y los usan la ficha y el MCP.
3. `buscar_leads` sin texto lista la base con los filtros de Leads; `q` es opcional en el esquema compartido. Si el periodo no aplica a
   una lista, el texto trae el mismo aviso que la pantalla.
4. `resumen_del_hub` filtra por cohorte, closer y nombre del SKU como la barra del Hub, con `filtros_aplicados`. El closer se elige
   entre los del selector del periodo (`closersConCuenta`), por su etiqueta o su nombre, y solo para quien ve al equipo. Un nombre que
   no resuelve falla con las opciones. **Origen no entra:** la barra del Hub no filtra el resumen por origen (ADR 0119 punto 4); por
   origen se pide `consultar_metrica` o `consultar_hechos`.
5. `opciones_de_filtros` dice que con `de: tablero` da los ids de motivos, plataformas y SKU; ya los daba.
6. Mismo hueco en `consultar_metrica` y `consultar_hechos`: un nombre de SKU o un id de SKU que no existe en el programa (también
   uno de otro programa) filtraba a cero. Ahora falla con las opciones (ADR 0119 punto 16). Un código de closer desconocido en
   `consultar_metrica` decía «No existe ese programa»; ahora dice que el código no existe. Los filtros de origen (source, medium,
   canal, campaña) siguen sin validarse: son valores abiertos que salen de los desgloses y validarlos pide un catálogo por dimensión.

Probado con llamadas reales contra una base local sembrada; el detalle está en el PR.
