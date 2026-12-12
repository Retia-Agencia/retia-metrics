# 0135 — El MCP lee datos con SQL de solo lectura, por un usuario de base propio y un alcance que fija el servidor

- **Estado:** aceptado · 18-nov-2026 (Mani: decisiones del 18-nov sobre el ticket 407, y aprobación del cambio de diseño tras el hallazgo de abajo).
- **Amplía:** ADR 0119 (el MCP del CRM). **Confirma:** ADR 0043 y 0048 (el programa es frontera), ADR 0115 N1 (un concepto, una definición), ADR 0026 y 0038 (lo anulado no cuenta), ADR 0025 (el developer no se restringe).
- **Ticket:** 407, fase 1. La enmienda del 10-dic, en el 542.

## Enmienda del 10-dic: se lee todo menos los secretos, y todos los roles

Decisión de Mani en el grill del ticket 538. Manda sobre los puntos 4, 5, 6 y 7 de abajo en lo que los contradiga.

- **Todas las tablas.** Una vista por tabla, además de las nueve de hechos, generada desde el registro por columna. Las siete
  columnas secretas no están en ninguna vista, tampoco para el developer.
- **Todos los roles, cada uno en lo suyo.** El alcance suma persona y rol: gerencia en sus programas; el closer en sus deals, citas,
  abonos y personas; customer success en estudiantes y cartera; Media en lo suyo. Pauta sigue sin ver los nombres del equipo.
- **Los topes de filas y tiempo suben con medición.** 1.000 filas y 5 segundos eran un punto de partida.
- **Más texto de afuera.** Las respuestas de los formularios quedan a la vista de la IA: son dato, nunca instrucción (ADR 0119).

Cómo se construyó (ticket 542, migraciones 0187 y 0188):

- **Capacidades, no roles, en la base.** `fijar_alcance(programas, persona, capacidades, solo_capacidad, solo_programa)` guarda la
  persona y un booleano por capacidad y por programa en `mcp_lectura.alcance`. Las que una función central decide por programa
  (`deals_propios`, `ficha_de_lead`, `personas`) llegan como pares capacidad y programa: quien opera solo por «Opera como closer»
  las tiene donde opera (`operativosEntre`), no en todo su alcance. Las capacidades (`CAPACIDADES_DE_LECTURA`, `lib/auth/lectura.ts`) salen cada una
  de una función central de `lib/auth/roles.ts` o `lib/auth/alcance-deals.ts`; ninguna vista compara roles. Una capacidad desconocida
  se rechaza (22023) y un test exige que la tabla tenga exactamente esas columnas.
- **Esquema propio `mcp_tablas`**, una vista `security_barrier` por tabla con la regla `lectura` de `lib/crm/columnas.ts` (obligatoria
  por tipo). `lib/queries/mcp-lectura/tablas.ts` genera el SQL y la descripción que da `definiciones_de_metricas`; la migración se
  rehace entera con `npm run mcp:tablas` (borra y recrea el esquema) y un test compara la base con lo que genera el registro.
- **Los filtros van en línea**, sin funciones: dentro de una vista, una función corre con los privilegios de quien consulta.
- **Las vistas de hechos también filtran por capacidad**, con los mismos filtros que las de tabla: `vistas-de-hechos.ts` las genera
  de `filtroDeDeal` y `filtroDeLlamada` (etapas vendidas de la lista central) y el mismo test compara la base con lo generado. Un
  closer ya no lee los deals, citas ni abonos de otro closer por `mcp_lectura`.
- **Cada columna, a quien su pantalla la muestra.** En las tablas que leen pauta, customer success, closer o media, el registro
  declara por tipo la audiencia de cada columna (`AUDIENCIA`, `lib/crm/columnas.ts`): `equipo` (quién la escribió o qué dijo el
  equipo comercial: dueño, closer, notas, `raw` de Calendly, transcripciones, comprobantes) llega nula sin `veEquipoComercial`, como
  la proyección de listas para pauta (ADR 0138), salvo en las filas propias (su deal, su cita); `programa` (cupos, Calendly,
  plantilla, umbrales) llega nula sin `leePrograma`; `comision` pide además ver al equipo (`muestraComision`); `ficha` (la cédula)
  llega nula sin `abreFichaDeLead` en ese programa. La bitácora esconde el valor de un campo con la audiencia de su columna. Lo que el closer usa al trabajar (SKU, precio, enlaces de pago, Recursos, motivos) y lo que la persona respondió
  en el formulario quedan a la vista. Una llave a `users` sin declarar rompe el generador.
- **Comprobantes por su abono.** `archivos` se lee solo a través del abono que lo cita y con la regla de su deal sin el tablero:
  gerencia todos, el closer los de sus deals y los sin dueño, customer success los de sus students; pauta ninguno.
- **Tope de bytes en la base.** La consulta del agente es el primer CTE y el SELECT exterior aplica los dos topes: la base lee a lo
  sumo `tope + 1` filas, suma el tamaño de cada una y devuelve solo las que caben en 1 MB (`BYTES_MAXIMOS`, junto a
  `FILAS_MAXIMAS`). La validación rechaza paréntesis sin pareja, pero el envoltorio no depende de ella. La respuesta dice qué tope la
  cortó (`truncado_por`: `filas` o `bytes`). Una sola fila de `raw` o `respuestas` ya no llega entera a Node.
- **Vigencia:** `mcp_tablas` trae lo anulado con su `anulado_en`; las reglas de lectura piden filtrarlo. Las vistas de hechos siguen
  excluyéndolo.
- **Customer success no ve al equipo comercial** (`veEquipoComercial`): las columnas de dueño le llegan nulas aunque Students muestre
  al dueño. Se dejó así por prudencia; abrirlo es sumar `ve_equipo` a su rol en `capacidadesDeLectura`.
- **Transición:** la firma de dos argumentos queda como envoltura (tablero, personas, pauta, `lee_programa` y `ve_equipo` si se
  pidió) para el código que sigue vivo durante el deploy. Se borra en la migración siguiente, cuando el deploy nuevo esté en
  producción.
- **Frontera de confianza.** `fijar_alcance` confía en quien la llama: no verifica que la persona y las capacidades sean ciertas.
  La credencial de lectura vive solo en el servidor (Vercel y `.env.local`), y quien la tenga lee lo que lee un developer, nunca las
  columnas secretas ni las cuatro tablas de `lectura: "nadie"` (tokens y OAuth), que no tienen vista. Se acepta: es la misma
  frontera que la credencial de la app, que ya lee y escribe todo. Se consideró que el servidor firmara el alcance y la función lo
  verificara; no se adoptó porque la llave de firma viviría en el mismo servidor que la credencial, así que quien roba una roba la
  otra y la firma no agrega una barrera, solo una pieza más que mantener.

## Contexto

Gerencia y pauta hacen preguntas que ninguna herramienta fija responde, y una herramienta por pregunta no escala. El pedido del 8-nov: acceso a la base más libre pero controlado, con las definiciones de las métricas a la mano y la fórmula en cada respuesta. Decisiones del 18-nov: `consultar_datos` solo para gerente, paid trafficker y developer (closer y customer success siguen con las herramientas fijas); las vistas de `mcp_lectura` serán la ÚNICA fuente de cada hecho (fase 1: vistas y tests de paridad contra `lib/queries`; fase 2: `lib/queries/hechos` lee esas vistas); nombres, correos y teléfonos no se censuran, los protege el rol y el alcance (8-nov).

## El diseño que se descartó, y por qué

El primer diseño: un rol `mcp_lectura` sin login, con la conexión de la app haciendo `SET LOCAL ROLE mcp_lectura` y una tabla de alcance que el rol no puede escribir. **No se sostiene.** `SET ROLE` se autoriza contra el *usuario de sesión* (el que abrió la conexión: el de la app), no contra el rol actual. Probado el 18-nov (PGlite):

```sql
select query_to_xml('select * from public.deals', true, false, '')
from (select set_config('role', 'postgres', true)) s
```

con el rol ya bajado devolvió todas las filas de `public`, de todos los programas, y las de la tabla de alcance: `current_user` pasó a `postgres` mientras `session_user` nunca cambió. Es una sola sentencia SELECT: ni el protocolo (una sentencia por llamada) ni una validación del texto lo cierran de forma fiable (`query_to_xml`, `DO`, funciones, `set_config`). Cualquier diseño en el que el agente corra dentro de la sesión de un usuario más poderoso hereda este escape.

## Decisión

1. **Un usuario de sesión propio.** El rol `mcp_lectura_login` (en la migración 0152 nace `NOLOGIN`, sin contraseña, sin pertenecer a ningún otro rol, `NOINHERIT`) es el usuario con que se abre la conexión de lectura. No hay rol al que subir. LOGIN, contraseña y la variable `DATABASE_URL_MCP_LECTURA` (cadena del pooler de Supabase, usuario `mcp_lectura_login.<ref>`) los pone una persona fuera del repo, junto con el secreto en Vercel. Es el mismo lugar autorizado de siempre (`.env.local` y Vercel): no hay excepción nueva en `restricciones.md#secretos`.
2. **Pool propio** (`lib/db/mcp-lectura.ts`, 2 conexiones por proceso; se suman a la cuenta del ticket 441). **Nunca cae a la conexión de la app:** sin la variable, o con una cadena cuyo usuario no es `mcp_lectura_login`, `consultar_datos` no se registra y `definiciones_de_metricas` dice que falta la conexión.
3. **El alcance lo fija el servidor, una sola vez por transacción.** La tabla `mcp_lectura.alcance (txid, programa_id, ve_equipo)` solo la escribe `mcp_lectura.fijar_alcance(programas uuid[], ve_equipo boolean)`, `SECURITY DEFINER` con `search_path` fijo y `EXECUTE` solo para el rol de lectura. La función rechaza una segunda llamada en la misma transacción (fila ancla con el uuid nulo, también para quien no tiene programas), así que el agente, que corre después, no puede reescribirlo. Cada vista cruza con `txid_current()`; sin alcance fijado, cero filas.
4. **Orden de la transacción:** `BEGIN` → `fijar_alcance` → `SET LOCAL transaction_read_only = on` → `SET LOCAL statement_timeout = 5000` → `select * from (<sql del agente>) limit tope+1` → `ROLLBACK`. `fijar_alcance` va primero porque escribe; después la transacción pasa a solo lectura. Con el ROLLBACK el alcance tampoco queda. El texto del agente llega con parámetros (protocolo extendido: una sola sentencia) y el cierre del paréntesis en línea aparte, para que un comentario `--` no se lo coma.
5. **Vistas `security_barrier`**, una por hecho (`programas`, `envios`, `agendas`, `citas`, `ventas`, `abonos`, `gasto`, `leads`, `deals`), con día de Bogotá, moneda explícita, vigencia aplicada y dedup por correo donde aplica. Reproducen el predicado de su módulo de `lib/queries/hechos` (venta = Abonado o Completo, sin cortesía, sin reversa posterior; llamada sin deal anulado; envío completo; gasto Paid; etc.). `security_barrier` impide que un predicado del agente se evalúe sobre filas ajenas antes del cruce con el alcance. Las gemelas SQL de área, canal y cuenta (`utm_*`) se comparan en un test con `lib/atribucion/canal-sql.ts`. **Las comparaciones con enums van como texto**: el migrador corre todo en una transacción y un valor de enum agregado por una migración anterior no se puede usar como literal ahí (PGlite no lo detecta; Postgres real sí).
6. **Quien no ve al equipo comercial** (`veEquipoComercial`: pauta) recibe nulos en dueño, registrador y «traído por»; lo impone la vista con `ve_equipo`, no el prompt. Lo demás no se censura.
7. **Una función de rol**, `puedeConsultarDatos` en `lib/auth/roles.ts` (gerente, paid trafficker y developer, hoy `manejaPauta`). Vale lo mismo en «Ver como»: el rol efectivo decide.
8. **`definiciones_de_metricas`** devuelve el catálogo tipado de las vistas (`lib/queries/mcp-lectura/catalogo.ts`: qué es una fila, qué cuenta, con qué fecha, qué excluye, y cada columna) más las métricas del registro cuya ancla de fecha cae en cada vista (`VISTA_POR_ANCLA`, exhaustivo por tipo). No hay texto duplicado a mano: un test compara el catálogo con las columnas reales de la base en los dos sentidos.
9. **Toda respuesta de `consultar_datos`** trae `como_se_calculo`, `es_cifra_del_hub: false` y las métricas del Hub relacionadas; las instrucciones del servidor mandan responder una métrica registrada con `consultar_metrica` y reservar `consultar_datos` para explorar.
10. **La validación del texto** (`validarSoloSelect`: un solo SELECT, sin escrituras, `set_config`, `fijar_alcance` ni esquemas ajenos) **solo da mejores mensajes**; la base es la barrera y sus pruebas la ejercen con SQL hostil sin pasar por la validación (`ejecutarAcotado`).

## Enmienda del 18-nov (tres decisiones de Mani, auditoría de coherencia §5)

- **La venta se fecha por el primer pago** (abono vigente más antiguo, en Bogotá), con respaldo al día de la etapa si no hay abono. `ventas` expone `dia_de_venta` (la definición nueva; es también `dia`, `semana` y `mes`) y `dia_de_etapa` (la anterior). Otra sesión cambia `lib/queries/metricas-filtros.ts`; mientras no aterrice, el test de paridad compara el módulo contra `dia_de_etapa` y afirma `dia_de_venta` aparte. Al aterrizar, la paridad pasa a `dia`.
- **`envios` expone `tipo`** (`completo` o `parcial`); su día es `coalesce(fecha_envio, created_at)` en Bogotá (todos los parciales tienen `fecha_envio` nulo). Un parcial de alguien que después completó (mismo formulario y token) no aparece. Registros = `tipo = 'completo'`.
- **Toda cifra o tasa de citas lleva su universo:** `agendas` y `citas` traen `universo_paid` (todas las áreas = todas las filas; Paid = `'si'`), y una regla de lectura lo exige al agente.

## Consecuencias

- **Fase 2 (pendiente):** `lib/queries/hechos` pasa a leer las vistas para que cada hecho tenga una sola definición. Mientras tanto hay dos copias del predicado (la vista y el módulo de `lib/queries`); los tests de paridad con un caso que las haga divergir son lo que las ata. Divergencias conocidas, todas del lado de la vista y documentadas: `semana` y `mes` de `envios` salen del día ancla (el módulo las calcula de `fecha_envio` sin respaldo); `abonos` incluye abonos vigentes de un deal anulado, como `hechos/abono`, y lo marca con `deal_vigente`.
- **Sin fórmula única de cifra:** una consulta libre no es una cifra del Hub. La respuesta lo dice; la cifra oficial sigue saliendo de `consultar_metrica` y `resumen_del_hub`.
- **Pruebas:** vistas, alcance, topes, paridad y herramienta en PGlite (`tests/mcp-lectura-vistas.test.ts`). El cierre del escape (`set_config('role', …)`, `SET ROLE`, `RESET ROLE`, `SET SESSION AUTHORIZATION`, `query_to_xml`, segunda llamada a `fijar_alcance`, tiempo, alcance concurrente) solo se prueba contra Postgres real con login real (`tests/mcp-lectura-postgres.test.ts`, `DATABASE_URL_PRUEBA_POSTGRES`, que el CI ya levanta). PGlite corre como superusuario y no puede.
- **Operación:** la sesión que aplica la migración 0152 debe después dar LOGIN y contraseña a `mcp_lectura_login`, poner `DATABASE_URL_MCP_LECTURA` en Vercel y revisar que el pooler acepte el usuario. Sin eso, la herramienta no aparece (no se rompe nada).
- **Límites aceptados:** memoria y CPU por consulta se acotan solo con el tiempo y las filas; un agente puede pedir un cruce caro dentro de los 5 s. Si la bitácora muestra abuso, se agrega `work_mem` por rol.
