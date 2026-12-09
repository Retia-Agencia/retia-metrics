---
status: done  # 8-dic: ventana desde el reset del 1-dic (6,4 días): Calendly 0,03 a 12,6 ms de promedio (meta 20); solo quedan los avisos aceptados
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
- **6 avisos 0011 aceptados** (`id_meta_limpio`, `utm_normalizado`, `utm_fuente`, `utm_cuenta`, `utm_canal`,
  `utm_categoria` de `mcp_lectura`): fijarles `search_path` duplica el tiempo de las vistas del MCP (ver «Estado (7-dic)»).
  Sus cuerpos usan nombres calificados y `pg_catalog`, que se resuelve primero; ningún rol que las llama puede crear en un
  esquema anterior.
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

De las 8 funciones de abajo, **solo las dos últimas se aplicaron** (0170, 7-dic). Las otras 6 quedan sin `search_path` a propósito (ver «Estado (7-dic)»).

```sql
-- NO aplicada (IMMUTABLE): ALTER FUNCTION mcp_lectura.id_meta_limpio(text) SET search_path = '';
-- NO aplicada (IMMUTABLE): ALTER FUNCTION mcp_lectura.utm_normalizado(text) SET search_path = '';
-- NO aplicada (IMMUTABLE): ALTER FUNCTION mcp_lectura.utm_fuente(text) SET search_path = '';
-- NO aplicada (IMMUTABLE): ALTER FUNCTION mcp_lectura.utm_cuenta(text) SET search_path = '';
-- NO aplicada (IMMUTABLE): ALTER FUNCTION mcp_lectura.utm_canal(text) SET search_path = '';
-- NO aplicada (IMMUTABLE): ALTER FUNCTION mcp_lectura.utm_categoria(text, text, text, text, text, text) SET search_path = '';
ALTER FUNCTION mcp_lectura.utm_area(text, text, uuid, text, jsonb) SET search_path = '';  -- aplicada 7-dic
ALTER FUNCTION crm_definicion.id_en_arbol(uuid, text, jsonb) SET search_path = '';  -- aplicada 7-dic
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

### Estado (7-dic)

Los puntos 1, 2, 4 y 5 ya están en main y aplicados desde el 1-dic (PR #112, migración 0165). Queda el punto 3, en
`drizzle/0170_search_path_funciones_472.sql`, **aplicada en producción el 7-dic con el ok de Mani**: dos `ALTER FUNCTION … SET search_path = ''` (el título del PR #169 dice 8 funciones; se midió y solo 2 lo necesitaban). Las otras 6 son `IMMUTABLE` y con `search_path` dejan de expandirse en línea (las vistas se vuelven ~2,3× más lentas), así que quedan como WARN 0011 aceptados (lista exacta en `tests/mcp-lectura-vistas.test.ts`, `SIN_SEARCH_PATH_ACEPTADAS`). Calendly bajó de 160 ms de mínimo a 0,07 / 0,04 / 12,5 ms de promedio (`pg_stat_statements`, misma tarde). Falta la ventana limpia de 24 h (leer el 8-dic) para cerrar la medición.

**Paridad de la columna, producción solo lectura, 7-dic.** Consulta: por cada envío, los UUID que saca la regex vieja
(`jsonb_path_query(respuestas, 'strict $.**')` + `regexp_match` sobre cada string) contra `calendly_invitado_uuid`.
Resultado sobre 9.595 envíos: 1.552 con cita por los dos caminos, 0 con dos citas, 0 que difieren.
`submissions` pesa 14 MB (12 MB la tabla, 1,7 MB de índices): la columna ya está creada; nada pendiente de reescribir.

**Meta medida (ventana desde el reset del 1-dic 17:12 UTC, `pg_stat_statements`, 7-dic).** Los lectores de la cita ahora
leen la columna: `select distinct deals.id ... from submissions` (dealDelEnvioConLaCita) 1.949 llamadas, 0,1 ms de
promedio, máximo 2,8 ms; el de dudas de reconciliación 1.849 llamadas, 0,0 ms; el conteo por programa que usa
`alarmasCalendlyDe` 1.810 llamadas, **12,5 ms de promedio** (mínimo 7,5), máximo 65,6 ms. Antes: mínimo 160 ms, promedio
258 y 170 ms. Cumple la meta de 20 ms. Falta solo la foto final y la tabla por consulta de este ticket (pegarla aquí al
cerrar).

**Punto 3.** Cuerpos leídos completos con `pg_get_functiondef` en producción: las 8 funciones solo llaman a
`mcp_lectura.*` y `public.pauta_objetos` con el esquema por delante, y a `pg_catalog` (btrim, lower, regexp_replace,
split_part, strpos, substring, coalesce, `->>`, `||`), que se resuelve siempre. Por eso `search_path = ''` no cambia
ningún resultado. `crm_definicion.utm_area`, `mcp_lectura.fijar_alcance` y `mcp_lectura.id_en_arbol` ya lo tenían
(`pg_catalog, pg_temp`); la migración fija las 2 que no cuestan (ver abajo). Guardián nuevo en `tests/mcp-lectura-vistas.test.ts`: toda
función de `mcp_lectura` y `crm_definicion` lleva `search_path` (si no, vuelve el aviso 0011).

**Costo medido del punto 3 y decisión (7-dic, producción, `EXPLAIN ANALYZE` en transacción con `ROLLBACK`, 2-3 corridas
tibias, mismos conteos antes y después).** Una función SQL con `SET` no se expande en línea. Con las 8 `ALTER`:
`crm_definicion.envios` 2.090-2.508 ms → 4.977-5.113 ms, `agendas` 550-602 → 1.340-1.439 ms, `ventas` 40-41 → 90-95 ms
(unas 2,3 veces): las 6 `IMMUTABLE` que llaman las vistas por fila dejan de expandirse. Solo con `mcp_lectura.utm_area` y
`crm_definicion.id_en_arbol` (ya `STABLE` y sin expandirse): `envios` 2.102-2.117 → 2.115-2.138 ms, `agendas` 568-569 →
562-570, `ventas` 51-57 → 41-46, `gasto` 5-34 → 5-7. Sin costo. **Decisión:** la 0170 fija `search_path` solo en esas dos;
las 6 `IMMUTABLE` quedan con el aviso aceptado. El guardián de `tests/mcp-lectura-vistas.test.ts` lista las 6 por firma y
falla en los dos sentidos (función nueva sin `search_path`, o una de la lista que ya lo tenga).

**Hallazgo sin acción:** el recorrido completo de `crm_definicion.envios` tarda ~2,1 s (6.290 filas) y casi todo es
`utm_area` → `id_en_arbol` por fila.

**Puntos 4 y 5: llaves foráneas revisadas (7-dic).** De las 71 del advisor, hoy 53 siguen sin índice por su primera
columna (consulta en `pg_constraint` contra `pg_index`). Ninguna entra: el hijo solo paga el índice si borran o
actualizan al padre, o si alguien filtra por esa columna, y los únicos borrados de padres en el código son el de
retención (`sobres_crudos`, ya cubierto con `entregas_webhook_sobre_idx` y `compras_pasarela_sobre_idx`), los de `mcp_llamadas`
y `notificaciones_calendly` (sin hijos) y el deshacer de la migración (`lib/migracion/deshacer.ts:144-165`: borra deals,
calls y abonos; sus hijos sin índice son `rarezas_migracion` y `cuotas_pactadas`, vacías o casi). Las columnas
`anulado_por`, `creado_por`, `user_id` y `*_por` apuntan a `users`, que nunca se borra. Las más grandes sin índice
(`change_log.user_id`, `entregas_webhook.source_id`, `sobres_crudos.program_id`, `lead_contactos.submission_id`,
`deals.submission_origen_id`) no las filtra ninguna consulta ni cuelgan de un borrado. Se revisan de nuevo si
`pg_stat_user_tables` muestra recorridos completos sobre alguna.

**Cómo se aplicó la 0170 (7-dic, orquestadora, con el ok de Mani).** Migrar (`npm run db:migrate`): dos `ALTER FUNCTION`,
milisegundos, candado breve (`lock_timeout` de 5 s). Revertir: `ALTER FUNCTION <f> RESET search_path;` en las mismas dos
firmas. `get_advisors` dejará 6 WARN 0011 aceptados (las `IMMUTABLE`) más el de `btree_gist`.

### Cierre (8-dic)

**La ventana.** El reset de `pg_stat_statements` se hizo el 1-dic a las 17:12 UTC, justo después del despliegue que
cambia Calendly (0165 y el código de los puntos 1 y 2). La foto de cierre es del 8-dic a las 03:52 UTC: una ventana
limpia de 6,4 días, más que las 24 h de la meta. La 0170 (7-dic) no hacía falta esperarla 24 h: solo fija
`search_path` en `mcp_lectura.utm_area` y `crm_definicion.id_en_arbol`, ninguna consulta de Calendly las llama y su
costo se midió con `EXPLAIN ANALYZE` (ver «Costo medido del punto 3»).

**Antes y después, por consulta** (producción, solo lectura; antes = foto
`~/Desktop/mani/work/retia/diagnosticos/pg_stat_statements-2026-12-01-1712.csv`, acumulado del 23-sep al 1-dic;
después = `pg_stat_statements-2026-12-08-0352.csv`):

| Consulta (quién la llama) | Antes: llamadas · promedio · máximo | Después: llamadas · promedio · máximo |
|---|---|---|
| El deal de la cita (`dealDelEnvioConLaCita`, webhook, cron e ingesta) | 8.760 · 170,1 ms · 3.142,6 ms | 2.049 · 0,07 ms · 2,8 ms |
| Conteo por programa (`alarmasCalendlyDe`) | 4.918 · 257,8 ms (mín 159,9) · 1.761,3 ms | 1.932 · 12,6 ms (mín 7,5) · 65,6 ms |
| Dudas de reconciliación | 7.462 · 41,7 ms · 482,6 ms | 1.945 · 0,03 ms · 0,1 ms |

Ninguna consulta de Calendly pasa de 20 ms de promedio. La única fila de más de 20 ms que nombra la columna (315 ms,
1 llamada) es la consulta de paridad que se corrió a mano el 7-dic, no la app.

**Security Advisor.** El conector de Supabase de esta sesión no ve el proyecto de Retia (solo otro de otra organización),
así que se corrió en solo lectura el SQL equivalente de los dos avisos que tenía este ticket:
- lint 0011, funciones de esquemas propios sin `search_path`: quedan exactamente las 6 `IMMUTABLE` aceptadas
  (`id_meta_limpio`, `utm_canal`, `utm_categoria`, `utm_cuenta`, `utm_fuente` y `utm_normalizado`);
- extensión en `public`: solo `btree_gist`, aceptada.

`utm_area` e `id_en_arbol` ya no salen. La meta «0 WARN» se cumple fuera de las excepciones decididas el 7-dic.
