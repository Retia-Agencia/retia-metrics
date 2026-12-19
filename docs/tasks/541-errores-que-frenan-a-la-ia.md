---
id: 541
etapa: mcp
serves: "ADR 0119 punto 16: un error dice qué corregir y la bitácora guarda su causa"
depends: []
status: doing  # 19-dic: pasos 1, 2 y 3 en main; queda la medida del 24-dic (menos del 5 % de fallas)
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

## Paso 2: lo que dijo la bitácora (19-dic)
Del 10 al 19-dic, sin el barrido del 14 y 15-dic ni las llamadas del developer viendo como otro (son pruebas a propósito), las
fallas reales son pocas y casi todas de la IA escribiendo SQL o claves de más. `consultar_hechos` no tuvo ninguna;
`consultar_metrica`, apenas una por causa. Por herramienta:
- **`consultar_datos`** (la que más falla): esquema ajeno (`information_schema`, `public`), vista que no existe (`42P01`), columna
  que no existe (`42703`) y función con tipos que no casan (`42883`). Corregido: la vista que no existe y el esquema ajeno responden
  con la lista de lo que sí se puede leer; la columna sugiere la parecida (de la pista de Postgres, en español) y la función dice qué
  conversión falta. Así el segundo intento acierta sin pasar por `definiciones_de_metricas`.
- **`buscar`, `capacidades`, `consultar_metrica`**: una clave de más (`clave_desconocida`) o un campo inválido, una vez cada una.
  El mensaje ya nombra los campos válidos; con una sola ocurrencia no hay patrón que corregir. La bitácora no guarda el nombre de
  la clave que sobró (a propósito), así que no se puede saber si fue siempre la misma.
- **`preparar_accion`**: `argumentos.deal_id` falta, tres veces del mismo closer. Es del registro de acciones (tickets 543, 544 y
  546), no de este ticket.

## Done cuando
- [x] Cada falla nueva trae causa, y un test comprueba que no lleva texto de la persona. *(`tests/mcp-rechazos.test.ts`. Las que aún no
      la declaran quedan como `sin_causa`.)*
- [x] Con una semana de causas, corregidas las primeras de cada herramienta que tuvo fallas reales. *(PR del 19-dic.)*
- [ ] Dos semanas después del despliegue, `consultar_hechos` y `consultar_metrica` fallan en menos del 5 % de las llamadas.
