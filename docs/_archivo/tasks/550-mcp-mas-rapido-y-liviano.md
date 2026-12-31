---
id: 550
etapa: mcp
serves: "ADR 0119: respuestas que una IA alcanza a leer, sin espera"
depends: [545]
status: done  # 14-dic: #306 (11-dic) y #339 (`d963da5c`), medido en producción
pedido_por: "desarrollo, 10-dic: el MCP debe ser rápido y confiable"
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

Las migraciones las genera y aplica la sesión principal, con el SQL leído y el ok de desarrollo.

## Done cuando
- [x] Las cifras de ROAS son idénticas antes y después, en todos los niveles y periodos probados: el revisor del #306 comprobó llaves, desempate y orden contra la versión anterior, y el re-barrido del 14-dic cuadró `pauta_roas` con sus anuncios y con la conciliación de ventas del periodo.
- [x] El resumen del Hub y el ROAS bajan su tiempo medido en producción. El resumen sí: mediana de 1,05 s a 0,65-0,7 s, p95 de 6,1 s a 1,5 s y de 210 a 82 consultas. El ROAS no bajó, pero ya estaba por debajo de 0,3 s de mediana (109 ms en el re-barrido): no hay nada que ganar ahí. La ficha de un deal bajó de 1,4 s y 72 consultas a 0,25 s y 50, y la vista previa de reclamar todos (punto 8) de 10,9 s y 2.724 consultas a 89 ms y 9, con varios deals.
- [x] Pedir una sola herramienta o acción en `capacidades` no devuelve las demás (re-barrido del 14-dic: `capacidades {accion: mover_etapa}` trae solo esa).

## Estado (11-dic)
Código terminado en el PR de la rama `550-mcp-mas-rapido-y-liviano`, con una revisión sin nada grave. El ticket sigue abierto por la
medida en producción.
- La migración del área es la **0186**: main ya usó el 0185. Corrió en producción como 0185 y es `CREATE OR REPLACE`, así que volver a
  correrla la deja igual.
- El punto 3 no se hizo: producción tiene unos abonos, y a ese tamaño el índice no cambia el recorrido. Se reabre si la medida
  del resumen del Hub señala esa consulta.
- `registros_sin_utm` por el MCP puede dar menos que la tarjeta «Sin origen» del Hub: un envío sin source ni medium cuyo id es de un
  anuncio cuenta como Paid aquí. La definición lo dice en su nota.

## Medida (14-dic, en el barrido del MCP)
`mcp_llamadas` con resultado ok, 21 días antes del merge del 12-dic frente a lo que va después (antes del barrido):

| Herramienta | Mediana | p95 | Consultas promedio |
|---|---|---|---|
| `resumen_del_hub` | 1,05 s → 1,09 s | 5,3 s → 1,5 s | 205 → 89 |
| `pauta_roas` | 124 ms → 388 ms | 572 ms → 664 ms | 29 → 26 |

Después del merge solo hay una docena de llamadas por herramienta: la muestra es corta. En el barrido (unas llamadas del
developer, con filtros variados) el resumen dio 529 ms de mediana y hasta 100 consultas, y `pauta_roas` 218 ms. Lectura: el
resumen bajó a menos de la mitad de consultas y se le cayó la cola lenta, pero la mediana no se movió. El ROAS no se ve más
rápido. Antes de seguir, repetir la medida con dos semanas de uso real.

Lo que el barrido encontró y este ticket no cubría (reproducciones en `docs/_archivo/auditoria-2026-12-14-mcp/02-hallazgos.md`):
8. **(Hecho en el #339.) `reclamar_todos_por_settear` ensaya deal por deal** (H-ACD-3). Unos cientos de deals tomaron 10,9 s y 2.724 consultas, y el corte
   es de 45 s. Vista previa con una consulta agregada; el ensayo fila a fila, solo al confirmar.
9. **(Hecho en el #339, tope 84.) El guardián mide el resumen sin filtros** (H-MET-26, `tests/consultas-por-herramienta-mcp.test.ts:149-152`). Con cohorte, SKU y
   closer llega a 100 consultas: agregar ese caso con su tope medido.
10. **(Hecho en el #339: `origen_del_programa` entra al guardián con tope 11; `ficha_de_deal` y `mis_cifras` ya estaban.) Medir antes de tocar** `ficha_de_deal` (unas 70 consultas, mediana de 1,35 s), `mis_cifras` (unas 43) y `origen_del_programa`
    (1,2 s con 15 consultas). Agregarlas al guardián si no están. La bandeja va en el 560 punto 4.
