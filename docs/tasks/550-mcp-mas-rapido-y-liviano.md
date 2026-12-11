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

## Estado (10-dic, pausado por Mani)
Construido en la rama local `550-mcp-mas-rapido-y-liviano` (worktree en `.claude/worktrees/`), sin push ni PR. La migración 0185 ya está
en producción y su archivo solo existe en esa rama. El último commit, `wip(550)`, trae a medias las correcciones de la primera revisión:
1. **Grave:** el validador deja pasar `select 1. as as into copia`. `into` no se exime nunca, y se van `TERMINA_EN_NOMBRE` y los blancos.
2. **Grave:** `comoSePide` (`lib/mcp/cobertura.ts`) manda varias métricas a donde dan otra cifra: citas confirmadas, ventas sin anuncio,
   cupos con caja, inversión, las cinco tasas y las que piden etapa. Lo que `resumen_del_hub` ya devuelve se pide ahí, con su campo.
   Revisar los 85 conceptos uno por uno.
3. La ruta tiene en cuenta el rol: un closer no tiene `resumen_del_hub`, y pauta no abre varias listas.
4. `capacidades` responde por `preparar_accion` y `confirmar_cambio` si se piden por nombre.
5. Con `tabla`, decir que el índice muestra las acciones.
6. El test de las rutas también exige que la combinación de filtros sea válida, y fija `citas_confirmadas`.

Falta: terminar y verificar eso, traer main, otra revisión con un revisor nuevo, PR y CI. Después, medir `resumen_del_hub` y ROAS en
producción. Si el resumen sigue lento, la siguiente mejora es una migración que escriba la regla del área dentro de las vistas
`crm_definicion.agendas` y `envios`, probada con el rol `mcp_lectura_login`.
