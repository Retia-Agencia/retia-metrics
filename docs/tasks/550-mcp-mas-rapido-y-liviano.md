---
id: 550
etapa: mcp
serves: "ADR 0119: respuestas que una IA alcanza a leer, sin espera"
depends: [545]
status: doing  # 10-dic: sale de la auditoría que pidió Mani
pedido_por: "Mani, 10-dic: el MCP debe ser rápido y confiable"
usuarios: "todos los que consultan por el MCP, y quien abre el Hub"
pantalla: "el Hub y Media usan las mismas funciones"
medida_de_uso: "`mcp_llamadas.duracion_ms` y `bytes_respuesta` por herramienta, antes y después"
---

# 550 · El MCP, más rápido y más liviano

1. **ROAS sin comparar todo con todo.** `lib/atribucion/emparejar.ts` y `lib/queries/roas-de-pauta.ts` recorren cada registro contra cada
   anuncio, dos veces. Un índice en memoria da las mismas cifras.
2. **Migración: `crm_definicion.utm_area` revisa primero lo barato.** Hoy busca en el árbol de anuncios antes de mirar si el medio ya es
   pago; las dos respuestas son la misma.
3. **Migración: índice en `abonos.linea_id`.** El Hub recorre todos los abonos una vez por línea vendida.
4. **`capacidades` y `definiciones_de_metricas` devuelven solo lo pedido**, y un índice corto cuando no se pide nada. Las definiciones
   dicen qué herramienta responde cada métrica de verdad.
5. **`consultar_datos` acepta nombres de columna normales** (`as show`, `as call`). La consulta sigue siendo de solo lectura.
6. **Dos errores dicen cómo corregir la llamada**: el filtro que no le sirve a una métrica y la dimensión que no existe para un hecho.
7. **El resumen del Hub**: bajó de consultas con el 528, pero hay que medir dónde se le va el tiempo que le queda.

Las migraciones las genera y aplica la sesión principal, con el SQL leído y el ok de Mani.

## Done cuando
- [ ] Las cifras de ROAS son idénticas antes y después, en todos los niveles y periodos probados.
- [ ] El resumen del Hub y el ROAS bajan su tiempo medido en producción.
- [ ] Pedir una sola herramienta o acción en `capacidades` no devuelve las demás.

## Estado (11-dic)
Código terminado en el PR de la rama `550-mcp-mas-rapido-y-liviano`, con una revisión sin nada grave. El ticket sigue abierto por la
medida en producción.
- La migración del área es la **0186**: main ya usó el 0185. Corrió en producción como 0185 y es `CREATE OR REPLACE`, así que volver a
  correrla la deja igual.
- El punto 3 no se hizo: producción tiene unos 200 abonos, y a ese tamaño el índice no cambia el recorrido. Se reabre si la medida
  del resumen del Hub señala esa consulta.
- `registros_sin_utm` por el MCP puede dar menos que la tarjeta «Sin origen» del Hub: un envío sin source ni medium cuyo id es de un
  anuncio cuenta como Paid aquí. La definición lo dice en su nota.

Falta: tras el deploy, medir `duracion_ms` de `resumen_del_hub` y `pauta_roas` en `mcp_llamadas`, antes y después. Si el resumen sigue
lento, la siguiente mejora es una migración que escriba la regla del área dentro de las vistas `crm_definicion.agendas` y `envios`,
probada con el rol `mcp_lectura_login`.
