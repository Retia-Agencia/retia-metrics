---
id: 542
etapa: mcp
serves: "ADR 0135: todas las tablas con SQL, todos los roles, cada uno en las filas que le tocan"
depends: [540]
status: en curso  # 10-dic: mapa aprobado por Mani
pedido_por: "Mani, 10-dic: «no te limites a la info que se puede consultar, todo debería dejarse ver (excepto secretos y ya)»"
usuarios: "todos los roles"
pantalla: "ninguna: se pregunta desde la IA de cada persona"
medida_de_uso: "`mcp_llamadas` de `consultar_datos` por rol"
---

# 542 · Leer todo con SQL, cada rol en lo suyo

## Por qué
`consultar_datos` alcanza 9 vistas y tres roles. No se puede preguntar por descuentos frente al precio de lista, por quién cambió un
dueño ni, siendo closer, por las citas propias sin confirmar. 42 tablas con datos no se leen por SQL.

## Decisión
1. **Una vista por tabla**, generada desde el registro del 540, sin las columnas secretas. Las 9 vistas de hechos se quedan: traen la
   definición de la métrica, y la respuesta sigue diciendo que una consulta libre no es una cifra del Hub.
2. **El alcance lo pone la base.** `fijar_alcance` recibe además la persona y su rol. Cada vista filtra por programa y, según la tabla,
   por dueño:

| Rol | Alcanza |
|---|---|
| Developer | todo |
| Gerencia | todas las tablas, en sus programas, y lo global |
| Closer | sus deals, citas y abonos, con los deals sin dueño que ya ve para reclamar, y todas las personas del programa |
| Customer success | estudiantes y cartera de sus programas |
| Pauta | lo de hoy, sin los nombres del equipo comercial |
| Media | piezas, creadores y sus programas |

**Quién lee cada tabla** (mapa aprobado el 10-dic). De quién es cada fila lo dice `lib/crm/columnas.ts`:

| Lee | Tablas |
|---|---|
| Cada rol en su alcance | `abonos`, `archivos`, `calls`, `change_log`, `cohorts`, `cuotas_pactadas`, `deal_actividades`, `deal_etapa_historial`, `deal_lineas`, `deals`, `enlaces_pago`, `lead_contactos`, `leads`, `motivos`, `notificaciones_calendly`, `plataformas_pago`, `plataformas_programa`, `programs`, `recursos`, `reversiones`, `skus`, `submissions`, `transcripciones_llamada` |
| Solo gerencia | `cierres_de_ventas_whatsapp`, `compras_pasarela`, `integraciones`, `miembros_programa`, `miembros_programa_calendly_extra`, `reportes_whatsapp`, `sources`, `tipos_pieza`, `users`, `usuarios_programas_alcance`, `usuarios_whatsapp` |
| Gerencia y pauta | `cuadres_pauta`, `cuentas_publicitarias`, `fotos_pauta`, `gasto_pauta`, `objetivos`, `pauta_objetos`, `plan_inversion`, `proyecciones_roas`, `tasas_cambio`, `umbrales_alerta` |
| Gerencia y media | `creadores`, `piezas`, y las 15 del Cockpit, sin filas todavía |
| Solo developer | `avisos_estudiante_nuevo`, `avisos_estudiante_nuevo_envios`, `avisos_pendientes_closer_envios`, `entregas_webhook`, `eventos_meta`, `mcp_llamadas`, `mcp_vistas_previas`, `pauta_sincronizaciones`, `rarezas_migracion`, `sobres_crudos`, `traslado_cockpit` |
| Nadie, ni por SQL | `mcp_tokens`, `oauth_clientes`, `oauth_codigos`, `oauth_refrescos_rotados` |

3. **Paridad:** para cada rol, las filas por SQL son las mismas que arma la función de su pantalla (`alcanceDeDealsDeRol` y las demás).
4. **Topes:** hoy 1.000 filas y 5 segundos. Se suben midiendo con consultas reales de las más pesadas; el número queda aquí.
5. **Texto de afuera:** la línea de las instrucciones entra con el 549; aquí se comprueba que también vale para lo que se lee por SQL.
6. `definiciones_de_metricas` describe cada tabla y columna nueva, a pedido, por tabla.

## Riesgo
Una vista sin filtro muestra filas ajenas. Por eso la lista de vistas sale del registro y el test las recorre todas.

`filas` del registro dice a quién pertenece cada fila, no qué ve cada rol. La regla sale de la función de la pantalla, y estas no son
las que el nombre sugiere:

- **`change_log` sin deal:** solo el developer, como la pantalla Bitácora. Guarda, por ejemplo, el WhatsApp de alguien del equipo, y no
  tiene programa con qué filtrarla para un gerente de un solo programa.
- **`users`, `usuarios_whatsapp`, `usuarios_programas_alcance`:** la regla de `listarUsuarios`. Un gerente limitado ve a una persona
  solo si alcanza todos sus programas, y nunca a un developer.
- **`calls`:** del dueño del deal o del closer de la cita (`llamadaVisiblePara`). Las que no tienen deal salen en el Inbox del closer.
- **Sin programa:** en `recursos` la ven todos; en `creadores` y lo que cuelga de ellos, solo quien no tiene alcance limitado.
- **`plataformas_pago`:** un closer ve las de su programa (`plataformas_programa`).

- **`leads` y lo que la ficha de la persona muestra de ella (`submissions`, `lead_contactos`):** el closer lee todas las del programa, como
  en la pantalla Leads y en `buscar_leads` (Mani, 10-dic). Los posibles duplicados siguen siendo solo los de sus deals, y el deal,
  la cita o el abono de otro closer no se abren por esta vía.

## Hecho
- Capacidades de lectura derivadas de las funciones de rol (`lib/auth/lectura.ts`); `fijar_alcance` de tres argumentos (0187). Las
  vistas de hechos filtran con ellas.
- Regla `lectura` por tabla en `lib/crm/columnas.ts`; 72 vistas en `mcp_tablas` generadas por `lib/queries/mcp-lectura/tablas.ts` (0188,
  `npm run mcp:tablas`). `consultar_datos` y `definiciones_de_metricas` abiertas a todo rol, con la descripción de cada tabla.
- Pauta lee lo de hoy (tablero, personas y pauta), ahora también por tabla, sin el equipo. Paridad del closer con Deals y Calls.
- Tests: `tests/mcp-lectura-tablas.test.ts` (PGlite: base igual al generador, sin secretos, capacidades, matriz por rol, hechos por rol,
  pauta sin equipo, firma vieja, paridad con Calls, Deals, Students, Usuarios, Media y Recursos) y una prueba nueva en
  `tests/mcp-lectura-postgres.test.ts` (cada vista con el login real, sin filas de otro programa).

## Falta
- **Aplicar 0187 y 0188** antes del deploy (las aplica la sesión padre con el OK de Mani) y ver el CI en verde: las pruebas solo corren ahí.
- **0189:** borrar la firma de dos argumentos de `fijar_alcance` cuando el deploy nuevo esté en producción.
- **Medir los topes**, con 0187 y 0188 aplicadas, en una transacción que termina en ROLLBACK: `fijar_alcance` con un programa completo y
  todas las capacidades; `EXPLAIN (ANALYZE, BUFFERS)` de las lecturas más pesadas (`mcp_tablas.submissions` con `respuestas`,
  `mcp_tablas.calls` con `raw`, `mcp_tablas.change_log`) con `limit 1001`; y los bytes de 1.000 filas de cada una
  (`sum(pg_column_size(t.*))`). Si alguna pasa de 5 s o de unos megas, se decide el tope aquí.
- **Abierto: tope de bytes.** Hoy solo hay tope de filas y de tiempo; 1.000 filas con `raw` o `respuestas` pueden pesar varios megas.
  Propuesta: cortar la respuesta por bytes (por ejemplo 1 MB) además de las filas, y decirlo en `truncado`.
- **Customer success y el dueño:** hoy le llega nulo porque `veEquipoComercial` no lo incluye, aunque Students lo muestre. Decidir.
- **`archivos` en pauta:** pauta lee los metadatos de `archivos` con la capacidad `personas` (`veLeadsDePauta`), aunque la ruta del
  archivo usa `abreFichaDeLead`. Decidir si se cierra.

## Done cuando
- [ ] Contra Postgres real, con cada rol y cada vista: cero filas ajenas, cero columnas secretas y los escapes del ADR 0135 cerrados.
- [ ] Un closer lista sus citas de la semana sin confirmar y coincide con su pantalla Calls.
- [ ] Programa, Recursos, Salud, Usuarios, Bitácora y Catálogos se consultan por SQL con el rol que abre cada pantalla.
- [ ] Topes nuevos medidos y escritos aquí.
