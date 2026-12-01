---
status: todo
---

# 472 — Optimizar las consultas de la base: la cita de Calendly, índices medidos y funciones seguras

## Objetivo

Que las consultas que más tiempo gastan en la base dejen de recorrer y analizar el JSON de todos los envíos, que los
índices que faltan existan solo donde una consulta o un borrado real los usa, y que los avisos de seguridad de Supabase
queden en cero WARN. Meta medible: en una ventana limpia de `pg_stat_statements` de 24 h después del despliegue, ninguna
consulta de Calendly pasa de 20 ms de promedio (hoy, mínimo 160 ms) y el Security Advisor marca 0 WARN.

## Por qué (medido el 1-dic, solo lectura)

- **El panel engaña.** `pg_stat_statements` no se ha reseteado desde el 23-sep (`pg_stat_statements_info.stats_reset`):
  Query Performance mezcla tres meses de historia. Ejemplo: `max(created_at)` agrupado por fuente aparece con 602 ms de
  promedio y hoy tarda 6,6 ms (`EXPLAIN ANALYZE`, 9.0 k envíos). La lectura de envíos de 24 h con UTM, 5,2 ms. No se
  optimiza a ciegas sobre esas cifras.
- **La consulta con LIKE sobre `sobres_crudos.cuerpo`** (8 % del tiempo histórico) venía del cron de Form30x, que ya
  salió del código (commit `64cec8f6`, B-7). Es historia; su trabajo de pg_cron lo retira el 471 punto 4.
- **Lo que sí cuesta hoy: buscar la cita de Calendly dentro del JSON del formulario.** El UUID del invitado
  (`.../invitees/<uuid>`) vive enterrado en `submissions.respuestas`, y cada búsqueda recorre y aplica una regex a todo
  el JSON de todos los envíos del programa:
  - `alarmasCalendlyDe` (`lib/calendly/reconciliar.ts:69`): `jsonb_path_query(respuestas, 'strict $.**')` + `regexp_match`
    por cada valor. 4.909 llamadas, **mínimo 160 ms, promedio 258 ms**, máximo 1,8 s. La llama `saludDeFuentes`
    (`lib/queries/salud-fuentes.ts:222`), que corre en 8 lugares (Juanito, Mi espacio, alertas, Nerd Stats, ficha de
    programa, cierre de salud, vista previa del reporte de WhatsApp, ajustes), y la bandeja (`lib/queries/inbox.ts`).
  - `dealDelEnvioConLaCita` (`lib/calendly/colgar-llamada.ts:309`) y el conteo de dudas de `reconciliarCalendly`
    (`lib/calendly/reconciliar.ts:166`): `respuestas::text like '%/invitees/<uuid>%'`. 8.760 llamadas, promedio 170 ms,
    máximo 3,1 s. Corre en el webhook de Calendly, en el cron de Calendly y en la ingesta.
  - Datos (1-dic): 1.456 de 8.978 envíos traen UUID de cita, **ninguno trae más de uno**. Crece con cada lead
    (regla "diseña para la escala real").
- **Funciones sin `search_path` fijo** (Security Advisor, lint 0011): `mcp_lectura.id_meta_limpio`, `utm_area`,
  `utm_canal`, `utm_categoria`, `utm_cuenta`, `utm_fuente`, `utm_normalizado` y `crm_definicion.id_en_arbol`. Sin él, la
  función resuelve nombres según quien la llame; fijarlo cierra esa puerta.
- **Llaves foráneas sin índice:** el advisor lista 71, pero casi todas ya tienen un índice por su primera columna
  (`abonos_deal_idx`, `calls_deal_idx`, `deal_lineas_deal_idx`) o apuntan a columnas que nadie filtra (`anulado_por`,
  `creado_por`). Las que sí pagan: los borrados de retención (`lib/retencion/retencion.ts:61`) borran
  `entregas_webhook` por `sobre_id` sin índice (`entregas_webhook`: 10.954 recorridos completos contra 460 por índice), y
  borrar un sobre revisa `compras_pasarela.sobre_id`, también sin índice.

## Alcance, en orden

1. **La cita de Calendly en una columna propia.** `submissions.calendly_invitado_uuid text`, **columna generada
   `STORED`** a partir de `respuestas`, con índice parcial `(calendly_invitado_uuid) where calendly_invitado_uuid is not
   null`. Por qué generada y no escrita por la ingesta: una sola implementación que no se desincroniza, cubre el upsert
   de parciales (`lib/ingesta/ingerir.ts:302`, que reescribe `respuestas`) y llena las filas viejas sin script de
   relleno. La expresión debe dar exactamente el mismo UUID que la regex actual (`'/invitees/([^/?#[:space:]"'']+)'`
   sobre cada string del JSON ya desescapado); si sobre `respuestas::text` no es equivalente (escapes `\"` o `\/`),
   usar una función SQL `IMMUTABLE` con `search_path` fijo. Verificar en PGlite (tests) y en Postgres 17.
   Comprobar en producción, solo lectura, antes de migrar: la columna calculada coincide con la regex actual en los
   1.456 envíos.
2. **Los tres lectores usan la columna.** `dealDelEnvioConLaCita`, el conteo de dudas de `reconciliarCalendly` y
   `alarmasCalendlyDe` comparan `submissions.calendly_invitado_uuid = $uuid` (o contra `uuidDeHuellaSql(calls.huellaFila)`)
   en vez de LIKE o `jsonb_path_query`. Una sola definición de "el envío que trae esta cita" (regla de definición
   única): si hoy hay dos formas, quedan en una función compartida. El resultado no cambia: mismos deals, mismas
   dudas, mismos conteos.
3. **`search_path` fijo en las 8 funciones.** `ALTER FUNCTION … SET search_path = ''` (o el esquema que de verdad
   usen, con nombres calificados en el cuerpo). Revisado el 1-dic: las 7 de `mcp_lectura` son SQL puro que llama a
   `mcp_lectura.*` calificado y a funciones de `pg_catalog` (que siempre se resuelve); `crm_definicion.id_en_arbol` lee
   `public.pauta_objetos` calificado. Con `search_path = ''` no cambia nada; confirmarlo con el cuerpo completo antes
   de migrar. Ojo: `SET` en una función SQL impide que el planificador la expanda en línea; medir con `EXPLAIN` una
   vista de `mcp_lectura` que use `utm_area` antes y después, y si empeora, anotarlo y decidir con Mani. `mcp_lectura` es la frontera del MCP (`docs/agents/restricciones.md#nada-publico`): no se cambia lo
   que una vista expone, solo cómo resuelve nombres.
4. **Índices de los borrados de retención.** `entregas_webhook (sobre_id)` y `compras_pasarela (sobre_id)`. Nada más
   de la lista de 71 sin una consulta o un borrado que lo use (anotar aquí cuál se revisó y por qué no entró).
5. **`submissions (created_at)`.** La usan `recibidosDesde`, los envíos recientes de `saludDeFuentes` y el conteo "sin
   calidad". Hoy cuesta 5 ms porque la tabla es chica; el índice la deja constante cuando crezca y es lo que el panel
   recomienda. Entra solo si el `EXPLAIN` después de crearlo lo usa.

## Fuera de alcance

- **Cuántas veces corre `saludDeFuentes`** y el árbol de Meta que lee: es el 471 (puntos 1 y 2, en curso). Este ticket
  no toca `lib/queries/salud-fuentes.ts` ni `lib/pauta/`, para no pisar esa sesión.
- `btree_gist` en `public` (Extension in Public): lo usa el índice GiST `cohorts_sin_solape_de_ventas`
  (`program_id` con `daterange` de ventas; no hay restricciones de exclusión, medido el 1-dic). Moverlo exige borrar y
  recrear ese índice; el riesgo no paga un aviso cosmético. Anotarlo como aceptado.
- Las 73 tablas con RLS activo y sin políticas: es el diseño (la app entra por el servidor; la API de datos de
  Supabase no ve nada). No se agregan políticas.
- Los 16 índices sin uso: casi todos son del pipeline de contenido, que no es de este CRM. No se borran.
- Conexiones de Auth (porcentaje en vez de 10 fijas): no se usa Supabase Auth.

## Verificación

- Antes de migrar: foto de `pg_stat_statements` a `~/Desktop/mani/work/retia/diagnosticos/` (mismo método del 471).
- Después del despliegue, **reset de `pg_stat_statements`** (`select pg_stat_statements_reset()`, con ok de Mani: es
  producción, aunque solo borra estadísticas) para tener una ventana limpia; a las 24 h, foto y tabla antes/después
  aquí, por consulta.
- `EXPLAIN (ANALYZE, BUFFERS)` de las tres consultas de Calendly antes y después, en producción y solo lectura.
- Mismos resultados: alarmas de Calendly por programa, dudas de reconciliación y el deal de una cita conocida, iguales
  antes y después.
- Security Advisor y Performance Advisor (conector de Supabase, `get_advisors`): 0 WARN de seguridad.
- Tests: el dueño del comportamiento "el envío que trae esta cita" es uno solo y nombra el bug que atrapa (envío con
  la cita en un campo anidado; dos deals con la misma cita = duda). Corren en el CI del PR (regla del 20-nov).
- La migración la aplica la sesión principal (`db:generate` / `db:migrate`), no Codex.

## Resultados

```sql
ALTER FUNCTION mcp_lectura.id_meta_limpio(text) SET search_path = '';
ALTER FUNCTION mcp_lectura.utm_normalizado(text) SET search_path = '';
ALTER FUNCTION mcp_lectura.utm_fuente(text) SET search_path = '';
ALTER FUNCTION mcp_lectura.utm_cuenta(text) SET search_path = '';
ALTER FUNCTION mcp_lectura.utm_canal(text) SET search_path = '';
ALTER FUNCTION mcp_lectura.utm_categoria(text, text, text, text, text, text) SET search_path = '';
ALTER FUNCTION mcp_lectura.utm_area(text, text, uuid, text, jsonb) SET search_path = '';
ALTER FUNCTION crm_definicion.id_en_arbol(uuid, text, jsonb) SET search_path = '';
```

### Estado (1-dic)

- Migración `drizzle/0165_optimizar_consultas_472.sql`: columna generada `calendly_invitado_uuid` + 4 índices
  (puntos 1, 4 y 5). Puntos 1 y 2 en código; test dueño en `tests/calendly-reconciliar.test.ts`.
- La expresión de la migración se verificó en producción (solo lectura): mismo UUID que la regex anterior en los 8.978
  envíos, 1.456 con cita. La primera versión generada tenía `\]` en vez de `\\]` y Postgres la rechazaba
  ("brackets [] not balanced"); corregido en `schema.ts` antes del PR.
- **Punto 3 (`search_path`) va aparte**, con el SQL de arriba: antes se mide con `EXPLAIN` si fijar `search_path` en
  las funciones de `mcp_lectura` (que impide expandirlas en línea) empeora las vistas del MCP.
- **Migración 0165 aplicada en producción el 1-dic** (antes del merge del PR #112): 1.456 de 8.978 envíos con UUID, los
  4 índices creados.
- **Ventana de medición:** foto previa en `~/Desktop/mani/work/retia/diagnosticos/pg_stat_statements-2026-12-01-1712.csv`
  (acumulado desde el 23-sep) y `pg_stat_statements_reset()` el 1-dic a las 17:12:49 UTC. Leer a partir del 2-dic
  17:13 UTC y comparar por consulta contra esa foto (promedios; los totales no son comparables).
