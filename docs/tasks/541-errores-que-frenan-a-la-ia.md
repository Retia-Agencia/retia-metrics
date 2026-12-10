---
id: 541
etapa: mcp
serves: "ADR 0119 punto 16: un error dice qué corregir y la bitácora guarda su causa"
depends: []
status: todo  # 10-dic: mapa aprobado por Mani
---

# 541 · Las consultas que más fallan responden a la primera

## Por qué
En los 30 días hasta el 10-dic falló cerca de una de cada cinco llamadas a `consultar_hechos` y a `consultar_datos`, y una de cada
siete a `consultar_metrica`. Cada falla es otra vuelta de la IA. La bitácora guarda el código y no la causa, así que no se sabe cuál
corregir primero.

## Qué se hace, en este orden
1. `mcp_llamadas` guarda la causa: campo o regla que falló y, si es un filtro, su nombre. Nunca el valor que escribió la persona.
2. Con una semana de causas, corregir las tres primeras de cada herramienta.
3. Desde ya, porque es evidente: todo parámetro `programa` acepta nombre o slug. Si no resuelve, responde con los programas visibles.

## Done cuando
- [ ] Cada falla nueva trae causa, y un test comprueba que no lleva texto de la persona.
- [ ] Dos semanas después del despliegue, `consultar_hechos` y `consultar_metrica` fallan en menos del 5 % de las llamadas.
