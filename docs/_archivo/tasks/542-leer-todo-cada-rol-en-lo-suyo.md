---
id: 542
etapa: mcp
serves: "ADR 0135: todas las tablas con SQL, todos los roles, cada uno en las filas que le tocan"
depends: [540]
status: done  # 12-dic: CI en verde, 0187 y 0188 en producción, topes medidos
pedido_por: "desarrollo, 10-dic: «no te limites a la info que se puede consultar, todo debería dejarse ver (excepto secretos y ya)»"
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
4. **Topes:** hoy [n] filas y 5 segundos. Se suben midiendo con consultas reales de las más pesadas; el número queda aquí.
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
  en la pantalla Leads y en `buscar_leads` (desarrollo, 10-dic). Los posibles duplicados siguen siendo solo los de sus deals, y el deal,
  la cita o el abono de otro closer no se abren por esta vía.

## Hecho
- Capacidades de lectura derivadas de las funciones de rol (`lib/auth/lectura.ts`); `fijar_alcance` de cinco argumentos (0187). Las
  vistas de hechos filtran con ellas.
- Regla `lectura` por tabla en `lib/crm/columnas.ts`; 72 vistas en `mcp_tablas` generadas por `lib/queries/mcp-lectura/tablas.ts` (0188,
  `npm run mcp:tablas`). `consultar_datos` y `definiciones_de_metricas` abiertas a todo rol, con la descripción de cada tabla.
- Pauta lee lo de hoy (tablero, personas y pauta), ahora también por tabla, sin el equipo. Paridad del closer con Deals y Calls.
- Tests: `tests/mcp-lectura-tablas.test.ts` (PGlite: base igual al generador, sin secretos, capacidades, matriz por rol, hechos por rol,
  pauta sin equipo, firma vieja, paridad con Calls, Deals, Students, Usuarios, Media y Recursos) y una prueba nueva en
  `tests/mcp-lectura-postgres.test.ts` (cada vista con el login real, sin filas de otro programa).

- Ronda de revisión 1: audiencia por columna en el registro (equipo y programa, con la capacidad `lee_programa`), comprobantes
  solo por su abono, tope de bytes en la base (1 MB, `truncado_por`), vistas de hechos generadas de los mismos filtros (y
  comparadas en el test), sin `coalesce` donde el programa es obligatorio, bitácora por ramas `UNION ALL`, transcripciones sin la
  rama de sueltas, `tipos_pieza` para media, vigencia declarada, nombres entre comillas reconocidos, 0187 idempotente, y la prueba
  de Postgres real que siembra B en 36 tablas y nombra las que no (`SIN_SIEMBRA`).
- Ronda de revisión 2: la vista `programas` aplica (alias doble), los topes van en el SELECT exterior y la validación cuenta
  paréntesis, «Opera como closer» abre la operación solo donde opera (capacidades por programa en `fijar_alcance`), audiencias
  `comision` y `ficha` (cédula), filas propias con su equipo a la vista, bitácora con la audiencia de cada campo, camino nulo al
  programa solo en catálogos y contenido, corte por filas cuando solo sobra la fila de más, e índice de tablas por rol.

- Ronda de revisión 3: la fila se mide con `row(c.*)` (una columna `c` de la persona ya no reemplaza la fila), la bitácora oculta
  también los campos con su nombre viejo en snake_case, y las etiquetas `$q1$` se leen como cadena.

## Topes medidos (12-dic, producción, 0187 y 0188 aplicadas)
Medido en transacciones que terminan en ROLLBACK, con el alcance real de un usuario de cada rol, por `consultarDatos`, y con
`EXPLAIN ANALYZE` del SQL envuelto. Tiempos dentro de la base:

| Lectura | Tiempo |
|---|---|
| Bitácora completa con el alcance de gerencia (la vista más pesada, nueve ramas) | 0,26 s |
| Seis conteos de tablas grandes en una consulta, gerencia | 0,28 s |
| `submissions` y `transcripciones_llamada` con el envoltorio de los dos topes | 25 ms |
| `submissions`, `calls` y `deals` filtradas, con el alcance de un closer | 3 a 6 ms |

Los tres topes se quedan: **[n] filas, 5 s y 1 MB**. Ninguna lectura se acerca a los 5 s. El de bytes es el que corta las tablas de
texto largo (`submissions`, transcripciones) antes de las [n] filas, que es su trabajo: 1 MB ya es más de lo que una IA lee de una
vez. Desde fuera de Vercel la misma consulta tarda segundos por la red, no por la base.

Prueba por rol en producción, con esas mismas transacciones: el closer no ve deals con otro dueño, ni notas de llamadas ajenas ni el
% de comisión; pauta no ve dueños, notas, cédulas, bitácora ni transcripciones; customer success solo ve deals vendidos; media solo
su contenido y los catálogos. «Opera como closer» abre la operación solo en el programa donde opera.

## Cierre
- Customer success recibe el dueño nulo salvo en sus filas propias (sin `veEquipoComercial`). Se deja así: es lo conservador y
  abrirlo es una línea en `lib/auth/lectura.ts`.
- **0189**, fuera de este ticket: borrar la firma de dos argumentos de `fijar_alcance` cuando el deploy de este PR esté en
  producción (en dos tiempos, como una columna). Queda en `docs/agents/handoff.md`.

## Done cuando
- [x] Contra Postgres real, con cada rol y cada vista: cero filas ajenas, cero columnas secretas y los escapes del ADR 0135 cerrados.
- [x] Un closer lista sus citas de la semana sin confirmar y coincide con su pantalla Calls.
- [x] Programa, Recursos, Salud, Usuarios, Bitácora y Catálogos se consultan por SQL con el rol que abre cada pantalla.
- [x] Topes nuevos medidos y escritos aquí.
