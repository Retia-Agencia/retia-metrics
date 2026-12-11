---
id: 551
etapa: mcp
serves: "ADR 0119 punto 3: todo lo que una persona hace a mano, la IA también"
depends: [542, 549]
status: todo  # 10-dic: sale de la auditoría que pidió Mani
pedido_por: "Mani, 10-dic: el MCP debe cubrir todo lo que se hace a mano"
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
- [ ] Cada punto hace lo mismo que su pantalla, con el mismo permiso.
