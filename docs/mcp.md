# El MCP del CRM: arquitectura y contrato de mantenimiento

> **Para quién:** quien mantenga o amplíe el MCP (hoy Mani como developer). Es la fuente única de *cómo está armado* y
> *cómo se cambia sin romperlo*. El *por qué* de cada decisión vive en el [ADR 0119](./adr/0119-el-mcp-del-crm.md); el avance en
> los tickets 348, 383, 384, 385 y 386; cómo conectarse y revocar, en `operations.md` §8.1. Si algo de aquí contradice al
> código, manda el código (ADR 0115 N8) y este archivo se corrige en el mismo commit.
> Última revisión: 9-dic-2026.

## 1. Qué es y dónde vive

Un **servidor MCP remoto dentro de la propia app de Next** (no hay otro servicio ni otro repo). Responde en
`/api/mcp`, corre en el mismo despliegue de Vercel (runtime Node) que el CRM y lee la misma base. Se despliega con el
mismo `git push` a `main`. Habla *Streamable HTTP* y es **sin estado**: cada petición HTTP arma su propio servidor y lo
descarta, así que escala como cualquier route handler.

Lo mantiene quien mantenga el repo: no hay nada que operar aparte. La lectura es abierta dentro del rol y del alcance:
`capacidades` descubre qué consultas existen, `buscar` encuentra una persona sin exigir conocer el programa y las consultas
de hechos cubren listas y conteos sin crear una herramienta por pregunta. Cambiar una herramienta es cambiar TypeScript en
`lib/mcp/`, probarlo y empujar.

```
Cliente de IA (Claude Code, claude.ai, ChatGPT...)
   │  POST /api/mcp   Authorization: Bearer retia_mcp_…
   ▼
app/api/mcp/route.ts ── withMcpAuth ──► verificarToken (lib/mcp/token.ts)
   │                                      └─ hash sha256 → mcp_tokens ⋈ users(activo)
   ▼
atender(): sesionDeToken (lib/mcp/sesion.ts)   ← rol y alcance FRESCOS desde users
   │
   ▼
createMcpHandler → registrarHerramientas (lib/mcp/servidor.ts)
   │   solo registra las herramientas cuyo `puede(contexto)` es verdadero para ese rol
   ▼
por cada tools/call:
   1. tope por minuto            (lib/mcp/bitacora.ts → mcp_llamadas)
   2. sesión otra vez + `vista`  (solo developer puede "ver como")
   3. zod .parse(entrada)        (esquema estricto de la herramienta)
   4. herramienta.ejecutar()     (lib/mcp/herramientas/*.ts)  ──► lib/queries/*  (la MISMA consulta que usa la pantalla)
   5. registrarLlamada           (sin argumentos; con a quién se suplantó)
```

## 2. Qué archivos dictan qué

| Archivo | Dicta |
|---|---|
| `app/api/mcp/route.ts` | La puerta: autenticación del bearer, 401 vacío con challenge, armado del servidor por petición. Sin lógica de negocio. |
| `app/.well-known/oauth-protected-resource/**` y `lib/mcp/recurso-protegido.ts` | Metadata pública RFC 9728 para que el cliente descubra cómo autenticarse. El 383 llena aquí los servidores OAuth. |
| `proxy.ts` | `/api/mcp` y `/.well-known/oauth-protected-resource*` son públicos para la cookie de Auth.js (el MCP valida su propio bearer). |
| `lib/mcp/token.ts` | Emitir, verificar y revocar tokens (formato `retia_mcp_…`, solo se guarda el hash, scope lectura/escritura). **Uno de los cuatro límites con SQL.** |
| `lib/mcp/vistas-previas.ts` | Guarda, consume atómicamente una sola vez y conserva el resultado de las vistas previas de escritura. |
| `lib/mcp/sesion.ts` | Convierte un token en una `Session` del CRM con rol y alcance revalidados en cada llamada. Es lo que hace que quitar a alguien lo saque ya. **SQL permitido.** |
| `lib/mcp/bitacora.ts` | Tope de 300 llamadas/minuto por token y registro de cada llamada. **SQL permitido.** |
| `lib/mcp/servidor.ts` | Registra las herramientas, aplica el flujo de arriba, traduce errores a `isError` sin filtrar detalles internos. |
| `lib/mcp/instrucciones.ts` | El campo `instructions` del servidor: qué herramienta usar para qué y cómo responder en lenguaje de negocio. |
| `lib/mcp/herramientas/tipos.ts` | El contrato TypeScript de una herramienta (`Herramienta`). |
| `lib/mcp/herramientas/index.ts` | **El registro exhaustivo** `HERRAMIENTAS`. Una herramienta que no está aquí no existe. |
| `lib/mcp/herramientas/{programas,metricas,operacion,decisiones,hechos,capacidades}.ts` | Las herramientas, agrupadas por familia. Adaptadores delgados. |
| `lib/mcp/vocabulario.ts` | Vocabulario canónico de identificadores y alias retrocompatibles de entrada. |
| `lib/queries/hechos/registro.ts`, `lib/queries/resolver-filtros.ts` | Registro exhaustivo de hechos consultables y resolución de nombres o ids antes de consultar. |
| `lib/mcp/herramientas/datos.ts`, `lib/mcp/salidas/datos.ts` | `consultar_datos` y `definiciones_de_metricas`. Adaptadores delgados: el SQL vive en `lib/queries/mcp-lectura/` (§9). |
| `lib/queries/mcp-lectura/{catalogo,validar,consultar}.ts`, `lib/db/mcp-lectura.ts` | El catálogo tipado de las vistas, la validación previa, la transacción acotada y el pool propio de lectura (ADR 0135). El SQL vive en `lib/queries` y `lib/db`, no en `lib/mcp`: no amplía la lista de límites con SQL del guardián. |
| `lib/mcp/herramientas/{programa,periodo}.ts`, `lib/mcp/enlaces.ts` | Piezas compartidas: resolver un programa visible, el periodo en formato MCP (atajo, `custom` con desde y hasta, o un mes `AAAA-MM`; el esquema del mes y su rango viven en `lib/periodo.ts` y los comparte con la URL), los enlaces al CRM. |
| `lib/auth/roles.ts` | **Quién puede qué.** Cada herramienta pregunta a una función de aquí; nunca compara un rol a mano. |
| `lib/queries/*` | Las consultas y reglas que las pantallas **y** las herramientas comparten (filtros, proyecciones por rol, alcance). El MCP no define ninguna métrica. |
| `lib/db/schema.ts` (`mcpTokens`, `mcpLlamadas`) y `drizzle/0117_*` | Las dos tablas propias del MCP (RLS activo). |
| `app/oauth/autorizar/**`, `app/(app)/mi-espacio/acciones.ts` y `components/mi-espacio/conexiones-de-ia.tsx` | Consentimiento, conexiones propias y revocación. La tarjeta muestra la dirección del MCP (`urlDelRecurso()` de `lib/oauth/origen.ts`, calculada en la página y pasada por props) con los pasos de Claude y ChatGPT (ticket 409). Todos conectan mediante `puedeConectarIa`; solo el developer emite claves manuales con `puedeCrearTokenPersonal`. |
| `tests/mcp-*.test.ts` | Las pruebas, incluido el guardián de dominio y el de contrato (§6). |

## 3. Las herramientas y quién las ve

Las consultas son de solo lectura. Las escrituras siguen el molde preparar → confirmar → deshacer, requieren scope de escritura y desaparecen durante una suplantación. El developer pasa toda guarda (ADR 0025). "Programa visible" = el alcance del usuario (ADR 0048/0094).
`tools/list` depende de la credencial, no de una vista por llamada; con «Ver como», `capacidades` devuelve `acciones: []` y el servidor vuelve a validar cada herramienta contra el rol efectivo.

| Herramienta | Título | Cuándo usarla | Roles |
|---|---|---|---|
| `programas_visibles` | Programas visibles | Para saber qué programas puede consultar la persona y obtener su slug | todos |
| `capacidades` | Capacidades | Para descubrir las consultas y, con detalle esquema, sus filtros, dimensiones y medidas | todos |
| `resumen_del_hub` | Resumen del Hub | Para responder con las seis cifras de Comercial —Citas, Llamadas realizadas, Ventas, % de show, Ventas sobre llamadas y Ventas sobre citas, con las partes de cada porcentaje—, más dinero, pauta (columna Total), pérdidas por motivo, cita a pago, norte de la cohorte y proyecciones | gerente, paid trafficker |
| `consultar_metrica` | Consultar una métrica | Para explicar una métrica, filtrarla o abrir sus desgloses y filas | gerente, paid trafficker, closer (según la métrica) |
| `consultar_hechos` | Consultar hechos | Para listar o agrupar envíos, agendas, citas, ventas, abonos y gasto nativo | gerente, paid trafficker (sin trabajo por closer) |
| `definiciones_de_metricas` | Definiciones de métricas | Antes de `consultar_datos`: qué vistas y columnas existen, qué cuenta cada una, con qué fecha, y qué métricas oficiales del Hub salen de ellas | gerente, paid trafficker, developer (`puedeConsultarDatos`) |
| `consultar_datos` | Consultar datos | Para explorar con un SELECT sobre las vistas de `mcp_lectura` cuando ninguna otra herramienta responde; nunca para una métrica registrada del Hub | gerente, paid trafficker, developer, y solo si `DATABASE_URL_MCP_LECTURA` está configurada |
| `buscar` | Buscar en el CRM | Para encontrar una persona, sus deals, llamadas y último traspaso, con una sección por programa | gerente, closer |
| `buscar_leads` | Buscar personas | Para encontrar una persona por nombre, correo o teléfono | gerente, closer |
| `ficha_de_lead` | Ficha de una persona | Para consultar el detalle de una persona ya identificada (incluye su cédula normalizada; solo lectura, no hay acción MCP que la escriba) | gerente, closer, customer success (proyección reducida) |
| `ficha_de_deal` | Ficha de un deal | Para consultar la historia operativa de un deal ya identificado (la persona trae su cédula normalizada) | gerente, closer |
| `tablero_de_deals` | Tablero de deals | Para ver o filtrar el pipeline comercial completo, paginado | gerente, closer |
| `opciones_de_filtros` | Opciones de filtros | Para descubrir los valores permitidos por el rol; pauta no recibe dueños ni dimensiones por closer | gerente, closer, paid trafficker |
| `bandeja` | Bandeja de pendientes | Para ver el trabajo operativo pendiente del día; pagina por sección (`seccion` y `pagina`, 50 por página; sin sección, 10 filas de cada una y los totales) | gerente, closer |
| `cartera_vencida` | Cartera vencida | Para saber quién tiene saldos vencidos, paginado | gerente, closer, customer success |
| `students` | Students | Para listar los estudiantes de un programa (una fila por línea vendida, con el id del deal) con los filtros de la pantalla Students: ciclo, SKU, onboarding hecho o pendiente, búsqueda y orden; montos en USD, paginado | gerente, closer, customer success (`veStudents`) |
| `horas_disponibles` | Horas disponibles | Para ver las horas libres de Calendly para agendar la llamada de un deal (la agenda del closer dueño o el round robin), hasta siete días en hora de Bogotá, antes de `agendar_llamada` o `reagendar_llamada`; no reserva nada | quien trabaja leads (`trabajaLeads`: closer, y gerente/developer que operan como closer) |
| `pauta_roas` | ROAS de pauta | Para evaluar pauta en total o listar campañas, conjuntos, anuncios, canales o cuentas con su ROAS (sin `id` lista el nivel, por gasto o por ROAS) | gerente, paid trafficker |
| `origen_del_programa` | Origen del programa | Para entender de dónde llegaron los registros | gerente, paid trafficker |
| `mis_cifras` | Mis cifras | Para que quien trabaja leads vea sus propias cifras del periodo (las de Mi espacio › Métricas) | quien trabaja leads (closer, y gerente/developer) |
| `comision_por_linea` | Comisión por línea | Para auditar la comisión de cada closer línea por línea (SKU, ciclo, valor vendido en USD, %, comisión y abonos propios) y ver qué líneas pagan sin un abono propio (527); la misma lectura que Hub › Dinero › Comisión por closer | gerente, developer (`auditaComision`) |
| `contenido_de_media` | Contenido de media | Para ver las piezas de contenido de un programa con su estado y link, y los creadores con sus links fijos: la pantalla Media, solo lectura (Media sigue sin escribir por MCP) | media, gerente, developer (`trabajaContenido`) |
| `preparar_accion` | Preparar una acción | Para revisar antes y después, permisos y requisitos sin cambiar el negocio | quien tenga scope de escritura; la acción decide el rol |
| `confirmar_cambio` | Confirmar un cambio | Para aplicar una vista previa vigente una sola vez, solo tras el sí explícito | quien tenga scope de escritura y no esté suplantando |

Las acciones disponibles son `mover_etapa`, `deshacer_evento`, `marcar_show`, `pegar_grain`,
`corregir_resultado`, `registrar_abono`, `cambiar_plataforma_de_abono`, `anular_deal`,
`anular_abono`, `anular_llamada`, `marcar_fallida`, `asignar_llamada_suelta`, `reasignar_deal`,
`editar_deal`, `agendar_llamada`, `reagendar_llamada`, `guardar_objetivo`, `quitar_objetivo`, `copiar_objetivos`, `guardar_umbral`, `editar_programa`, `marcar_setter_por_defecto` y las 13 del ticket 532 (notas de cohorte, plan de inversión, valores de catálogo y recursos, tabla más abajo). Todas llaman el mismo caso de uso que la app y vuelven a
validar el alcance: un deal, una llamada o un abono de otro programa responde 404 y no revela que
existe.

**Cobro y onboarding (386, tanda O1, 7-dic).** Entran `marcar_link_enviado`, `editar_acuerdo_de_pago` y
`pegar_comprobante` (el ENLACE de un comprobante tardío; closer dueño, gerente y developer, `puedeVerOperacion`),
`marcar_cortesia` (solo quien administra, `esAdministrador`) y `marcar_onboarded` / `desmarcar_onboarded`
(`marcaOnboarding`: closer dueño, gerente, developer y customer success con membresía en el programa). Ninguna se
deshace en un paso; el onboarding se corrige con `desmarcar_onboarded`. Las dos de onboarding declaran `ubicar` en vez
de la reja de dueño, porque el customer success no es dueño de los estudiantes que ve: el alcance es el de la pantalla
Students (programa con membresía; el deal tiene que ser un estudiante vigente, o llevar la marca para poder quitarla),
y quién puede sobre ESE deal lo sigue decidiendo `puedeMarcarOnboarding` en `lib/deals/estudiante.ts`. El MCP no sube
archivos: `pedirSubidaParaAbonoAccion`, `pedirSubidaComprobanteAccion` y `confirmarComprobanteAccion` (que cierra una
subida) quedan `fuera` en `lib/mcp/cobertura.ts`.

**Calendly desde el MCP (ticket 386, tanda O3).** `agendar_llamada` y `reagendar_llamada` hacen lo mismo que la ficha:
con `modo: calendly` RESERVAN la cita por la API de Calendly a nombre del lead (`lib/deals/agendar-llamada.ts`, la misma
función de la pantalla); con `modo: manual` solo guardan día, hora y link de una cita agendada fuera de Calendly. Día y hora
son de Bogotá. La vista previa no reserva nada: lee el evento (closer o round robin), comprueba que la hora siga libre y dice
en `aviso` qué se creará (invitado, fecha y hora, evento) y que no se deshace con `deshacer_evento`; en `reagendar_llamada`
avisa además que cancelará la cita vieja en Calendly. La reserva ocurre al confirmar; la cancelación de la cita vieja y de
las reemplazadas ocurre después de confirmar, como en `marcar_fallida`, y si falla queda una nota en el deal. Si la
transacción falla después de que Calendly aceptó la reserva, la reserva NO se cancela: el webhook de Calendly la registra y
la cuelga del deal, y es la fuente de verdad de las citas (Mani, 9-dic). La fila rechazada dice en `aviso` que la cita sí
quedó y que no se vuelva a agendar, y el deal recibe una nota por si el webhook no llega (ticket 530,
`avisandoReservaSinRegistrar`). Solo las usa
quien trabaja leads (`trabajaLeads`): un gerente sin `operaComoCloser` no.

`editar_deal` cambia el descuento de la venta (con motivo si el deal ya vendió) y el motivo de un Cierre Perdido, con el
esquema de `esquemaEditarDeal`; la etapa y el dueño quedan fuera (`mover_etapa`, `reasignar_deal`).

**Tanda O2 del 386 (7-dic, bandeja, personas y contactos).** Nueve acciones más, cada una con la misma función de `lib/` que su
pantalla (origen `mcp` en el rastro) y ninguna se deshace en un paso:
`reclamar_todos_por_settear` (la vista previa dice cuántos deals sin dueño de Por settear se reclaman y cuáles, hasta 50 nombrados),
`descartar_llamada_suelta` (anula, no borra), `crear_deal_desde_suelta` (avisa si cancelará una cita en Calendly),
`asignar_compra` (solo administración; vincula la compra de la pasarela sin crear abono),
`crear_persona` (si el correo ya existe en el programa la vista previa lo dice y no se aplica) y `crear_deal` (a una persona existente por
`lead_id` o nueva por correo; si ya tiene un deal abierto lo dice y no crea otro),
`confirmar_contacto` y `separar_contacto` (las cuatro server actions de la app, desde Leads y desde el deal, son estas dos),
y `marcar_novedad_vista` (solo las novedades propias: `ubicar` recibe a quien actúa y la de otra persona responde «No existe esa novedad» desde preparar, además de que la escritura filtra por usuario; «abrir» en la app es esta acción más navegar, y en el MCP la vista previa
trae el `deal_id` para `ficha_de_deal`). `crear_deal` y `crear_persona` salen de la decisión de «fuera por ahora» del 386.

**Parecidos (ADR 0158).** `crear_persona`, `crear_deal` y `crear_deal_desde_suelta` dicen en la vista previa a quién se parece la persona, de
quién es y por qué. No hay argumento para saltarlo: el sí a esa vista previa es la confirmación, y si aparece otro parecido
antes del sí hay que volver a preparar.

**Configuración, tanda 1 (386, 8-dic: objetivos y umbrales).** Cuatro acciones, cada una con la misma función de `lib/catalogo/` que su
pantalla (Programa › Objetivos y Programa › Ventas › Alertas por persistencia) y rastro en `change_log` con origen `mcp` (el molde de catálogo
recibe el origen como último parámetro, por defecto `app`; el catálogo y sus reglas no cambian). Ninguna se deshace en un paso.

| Acción | Quién (función central) | Qué hace |
|---|---|---|
| `guardar_objetivo` | `editaObjetivo`: administración siempre; paid trafficker solo en métricas de pauta, en los programas de su alcance (ADR 0150) | Fija el verde y el amarillo de una métrica de una cohorte; crea si no existe y cambia si existe. La vista previa dice el valor actual → el nuevo con su unidad (COP, ×, %, conteo). |
| `quitar_objetivo` | igual que `guardar_objetivo` | Borra el objetivo (queda en el historial); la vista previa lo avisa y dice que no se deshace. |
| `copiar_objetivos` | `esAdministrador` | Copia los objetivos activos de una cohorte a otra del mismo programa que no tenga ninguno; la vista previa lista cuáles. |
| `guardar_umbral` | `configuraPrograma` | Fija el cumplimiento mínimo y los días hábiles seguidos de la alerta de Meta del mes o de la cohorte; crea o cambia. |

Un objetivo se pide por cohorte, métrica y área (el índice único de la tabla), no por id, porque ninguna lectura del MCP lista ids de objetivos.
Quitar y copiar fijan el programa por la cohorte (una cohorte de otro programa responde «No existe esa cohorte en este programa.»). Las cuatro
piden el programa con la puerta de su pantalla, la pestaña Programa: `puerta: "ficha"` (ADR 0150, `programaDeLaFichaPorSlug`: el alcance y, para quien administra, también programas inactivos), sin membresía de operación.

**Configuración, tanda 2 (386, 8-dic: programa y setter por defecto).** Dos acciones, cada una con la misma función de `lib/` que la pestaña Programa
(`editarPrograma` y `marcarSetterPorDefecto`) y rastro en `change_log` con origen `mcp` (ambas reciben `opciones.origen`, por defecto `app`).
Capacidad: `configuraPrograma`, la de la pantalla; puerta del programa `"ficha"` (ADR 0150), que deja a administración entrar a programas inactivos.
Ninguna crea filas ni se deshace en un paso.

| Acción | Quién (función central) | Qué hace |
|---|---|---|
| `editar_programa` | `configuraPrograma` | Cambia el nombre y los parámetros del programa (página web, Calendly, días sin actividad, muestra mínima de conversión, corte de pago rápido, meta de leads por día, ADR 0151 punto 5). Edición parcial: lo que no viene conserva su valor. La vista previa muestra antes → después solo de lo que cambia. **Nunca el slug**: la entrada no lo acepta (llaves `nombre`, `web_url`, `calendly_url`, `dias_sin_actividad`, `muestra_minima_conversion`, `corte_pago_rapido_dias`, `meta_leads_dia`, cada una con el validador de `esquemaPrograma.shape`, y `.strict()`; `null` limpia una URL, el corte o la meta de leads, ausente conserva) y el que se pasa a `editarPrograma` es siempre el guardado. |
| `marcar_setter_por_defecto` | `configuraPrograma` | Elige quién recibe por defecto los deals nuevos del programa (nombre o id, o `null` para quitarlo). Misma validación que la pantalla: debe trabajar leads y tener membresía activa; el anterior deja de serlo. |

Fuera del MCP por ahora: la ventana y las metas de la cohorte (se decide si las cohortes salen del CRM), crear, activar, desactivar o
reactivar programas, membresías, Calendly, fuentes, plataformas, integraciones y Meta (cada una con su razón en `lib/mcp/cobertura.ts`).

**Cobertura de lo pendiente (532, 9-dic: 13 acciones y 46 «fuera»).** Mani aprobó la tabla del ticket: 13 capacidades entran al MCP y las otras 46
quedan declaradas «fuera» con su razón (media, integraciones y Meta, Calendly y perfil, dinero, programa y fuentes, y la cédula del 517), así que
`TOPE_DE_PENDIENTES_DEL_MCP` baja de 59 a 0. Cada acción llama la misma función de `lib/` que su pantalla, con origen `mcp` en `change_log`;
ninguna se deshace en un paso.

| Acción | Quién (función central) y puerta | Qué hace |
|---|---|---|
| `editar_notas_de_cohorte` | `configuraPrograma`, `"ficha"` | Reemplaza las notas de una cohorte (máximo 500 caracteres, `null` las quita). |
| `guardar_tramo_de_plan` | `manejaPauta`, `"ficha"` | Crea un tramo del plan de inversión diario de una cuenta de Meta, o con `tramo_del_dia` cambia el que cubre ese día. La moneda es la de la cuenta; un cruce con otro tramo activo se rechaza. |
| `desactivar_tramo_de_plan` | `manejaPauta`, `"ficha"` | Retira un tramo (no se borra) pedido por la cuenta y un día que cubre. |
| `agregar_valor_de_catalogo`, `renombrar_valor_de_catalogo`, `cambiar_propiedad_de_valor_de_catalogo`, `desactivar_valor_de_catalogo`, `reactivar_valor_de_catalogo`, `borrar_valor_de_catalogo` | `administraGlobal` (en la lista sin alcance; `exigirAdministracionGlobal` lo lee de la base en cada escritura), puerta operativa | Mantienen los valores de los catálogos globales que no se vinculan a programas (hoy motivos). Un valor se pide por su nombre o su id; agregar devuelve el id (`valor_de_catalogo`). Borrar solo procede si nadie lo usó. |
| `crear_recurso`, `reemplazar_recurso`, `desactivar_recurso`, `borrar_recurso` | `abreOperacionMcp` (la de la pantalla de Recursos, ADR 0149), puerta operativa | Mantienen los enlaces del programa (solo https). El recurso activo se pide por su título; reemplazar conserva el historial y borrar solo procede sin historial. |

Decisiones de forma: el tramo del plan se pide por cuenta (nombre o id) y un día que cubre, y el recurso por su título, porque ninguna lectura del MCP lista
sus ids. Los catálogos son globales y no pertenecen a un programa, pero toda acción se prepara dentro de uno: `programa_id` es el programa desde el que se
pide y debe coincidir con el de la petición (la función de `lib/` no valida programa alguno, así que la puerta es la operativa, ADR 0150 punto 2). El catálogo
genérico deja fuera las plataformas de pago (dinero): sus altas y vínculos se hacen en la app. Los recursos globales (sin programa) tampoco se tocan por el MCP.

**Decisión de Mani del 13-nov (deshacer igual que la app):** solo `mover_etapa`, `registrar_abono`, `marcar_confirmacion` y `reasignar_deal`
devuelven un evento para deshacer (`seDeshace: true` en `lib/mcp/acciones/`). `registrar_abono` devuelve el evento de creación del abono: al deshacerlo, el abono deja de contar
y el deal recalcula su etapa. `marcar_show`, `pegar_grain`, `corregir_resultado`,
`marcar_fallida` y `asignar_llamada_suelta` no se deshacen en un paso, igual que la app; la vista
previa indica cómo corregir el resultado. `cambiar_plataforma_de_abono` tampoco: la app no deshace
ese cambio ("un pago mal registrado se deshace anulando el abono"), y si quedó mal se vuelve a
cambiar. `anular_deal`, `anular_abono` y `anular_llamada` tampoco
se deshacen, igual que la app, y su vista previa dice «Una anulación no se puede deshacer». Esto
corrige la afirmación de D3 de que toda escritura se deshace.

**Decisión de Mani del 13-nov:** sin enlace del comprobante el abono se registra en la app,
donde se adjunta el archivo y se revisa antes de mover el deal. Por eso `comprobante_url` es
obligatorio solo en `registrar_abono` del MCP; no cambia la regla de la app.

**Enlaces que vencen y comprobantes repetidos (ADR 0158).** `registrar_abono` y `pegar_comprobante` rechazan un enlace firmado que
vence. Si el comprobante ya está en otro deal del programa, la vista previa dice en cuál y no se aplica hasta volver a prepararla con
`confirmar_comprobante_repetido: true`.

`marcar_fallida` y `asignar_llamada_suelta` entran como en la app. La vista previa avisa solo si
la operación tocará Calendly. La escritura del CRM se confirma primero y la cancelación en
Calendly corre después del commit; si falla, la escritura no se revierte, queda pendiente y el
deal recibe una nota para reintentar. Esta es una decisión de Mani del 13-nov. Con el mismo
mecanismo, `pegar_grain` agenda la lectura de la grabación en Grain solo después del commit de la
fila (revisión adversarial del 13-nov): si la fila falla, no queda ninguna lectura agendada.

**Ids creados (386, 8-dic).** Cada fila de `confirmar_cambio` trae `creados`: `[{ tipo, id }]` con lo que esa fila ABRIÓ, para
encadenar el siguiente paso sin buscarlo (`crear_persona` → `lead_id` → `crear_deal`). `tipo` es una unión cerrada
(`TIPOS_DE_CREADO` en `lib/mcp/acciones/creados.ts`): `persona` (el `lead_id`), `deal`, `llamada`, `abono`, `actividad`, `sku`, `linea`,
`cohorte` y `objetivo`. Lo declara cada acción en `creados(resultado)`, obligatorio en el tipo `AccionMcp` (las que solo editan, mueven o anulan
ponen `sinCreados`), a partir de lo que ya devuelve la función de `lib/`; el centro solo lo copia a la fila y lo guarda con el
resultado, así el reintento de una confirmación lo devuelve igual. Una fila rechazada o que solo editó trae `[]`. No cambia
`evento_id` ni `como_deshacer`. Qué crea cada una: `crear_persona` persona; `crear_deal` deal y, si el correo era nuevo, persona;
`crear_deal_desde_suelta` deal y, si era nueva, persona; `registrar_abono` abono; `registrar_actividad` y `anotar` actividad (la nota;
`anotar` sin comentario que solo fija la cohorte no crea ninguna); `agendar_llamada` y `reagendar_llamada` la llamada (en `reagendar_llamada`,
la nueva; si una cita de Calendly ya existía suelta y se adopta, es esa); `asignar_sku` y `cambiar_sku` la línea (en `cambiar_sku`, la nueva);
`crear_sku` el SKU y, si la cohorte nació con él, la cohorte; `guardar_objetivo` el objetivo, solo si no existía, y `copiar_objetivos` cada objetivo copiado (`objetivo`). `guardar_umbral` no declara creados aunque abra la fila: ninguna otra acción ni lectura recibe el id de un umbral. Las demás devuelven `[]`.

Quedan pendientes `reagendar`/`agendar`, la **reversión compuesta de una operación** y
**deshacer una anulación** (una regla nueva de app bajo ADR 0026/0038). Crear plataforma no será
una acción: es mantenimiento de catálogo.

Mientras no exista la reversión compuesta, `deshacer_evento` aplica la misma regla puntual que la app al deshacer una
llamada marcada como no show o cancelada: si el deal sigue en Re-agenda y no queda otra llamada fallida vigente, recupera
el pendiente anterior registrado por esa operación (o lo deja vacío si no aparece). La regla vive en `lib/deshacer/`, no
en el MCP.

`detalle` decide entre la proyección `compacta` y `completa` en `buscar`, `ficha_de_lead` y
`tablero_de_deals`. En el tablero, `vista` nombra exclusivamente las columnas del Kanban
(`llamada`, `setteo` o `todo`); sus valores válidos salen del mismo esquema que usa la pantalla.

## 4. Contrato de herramientas (qué se exige y de dónde sale)

Estas reglas se aplican a **toda** herramienta nueva o modificada. Las marcadas con 🔒 las hace cumplir un test
(`tests/mcp-contrato.test.ts` y `tests/mcp-guardian.test.ts`); las demás se revisan a mano.

**Identidad y permisos**
1. 🔒 **Cada herramienta declara `puede(contexto)` con una función de `lib/auth/roles.ts`.** Nunca `rol === "..."` ni
   `session.user.rol`. Si ninguna función encaja, la pregunta nueva se agrega en `roles.ts`. *(ADR 0025, 0119.)*
2. **Una herramienta no inventa una proyección por rol: reutiliza la de la pantalla** y la prueba contra ella. *(ADR 0115 N1/N2.)*
3. **El programa es una frontera.** Todo acceso pasa por `programaVisible`; un programa ajeno responde "No existe ese programa", igual que uno inexistente (404, no 403). *(ADR 0043/0048.)*
4. 🔒 **`lib/mcp/` no hace SQL** salvo `token.ts`, `sesion.ts` y `bitacora.ts`. Los datos salen de `lib/queries/`. *(ADR 0119.)*
5. Los identificadores que entran o salen son **ids opacos o códigos opacos**, nunca correos ni teléfonos en un id. *(AGENTS.md.)*

**Entrada**
6. 🔒 **Esquema zod `.strict()`**, parámetros con nombres del vocabulario único de `lib/mcp/vocabulario.ts`, y **toda cadena con tope de longitud** (`max`). Los alias de entrada se normalizan al nombre canónico antes de validar; `id` conserva compatibilidad solo donde la herramienta declara a qué identificador equivale. El servidor **valida todas las entradas** (spec MCP, "Security Considerations").
7. **Listas largas se paginan en SQL** con `total`, `hay_otra_pagina` y un tope por defecto; nada se carga entero para recortarlo en memoria. Excepciones medidas, que sí cortan en memoria: `cartera_vencida`, `students`, `bandeja` y `consultar_hechos` agrupado por SKU; los techos anotados son cientos de estudiantes en `students` y unas 2.000 filas de atención en `bandeja` (`ponytail:` en `lib/mcp/herramientas/students.ts` y `operacion.ts`), con paginar en SQL como salida si crecen diez veces. *(Anthropic, "Writing tools for agents": paginación, filtros y truncado con valores por defecto.)*
8. **Pocas herramientas de alto alcance:** `buscar` resuelve la búsqueda global y `consultar_hechos` las listas y conteos base; no se envuelve cada consulta en una herramienta nueva. *(Anthropic, ídem: consolidar y preferir búsqueda.)*

**Salida**
9. Toda respuesta trae **texto legible para una persona de negocio** y `structuredContent` con el dato. Cada monto lleva su moneda; "—" significa que no se puede calcular; toda tasa trae su cobertura. *(ADR 0115 N3/N5.)*
10. **No se devuelve la vista interna de una pantalla tal cual.** Cada herramienta traduce la consulta canónica a un objeto con nombres de negocio; publica su `outputSchema` con una descripción por campo y el servidor valida `structuredContent` antes de responder. Las claves de cifras salen de `lib/vocabulario-metricas.ts`, y unidad y monedas de `lib/metricas/registro.ts` cuando ya existe ficha. `salida` es obligatoria en `Herramienta` y el servidor la publica y la valida siempre. Las etapas salen como `{clave, nombre}` y el dinero como `{valor, moneda, legible}`. *(ADR 0115 N4/N8; Anthropic: devolver campos de alta señal y no identificadores crípticos.)*
11. **Cada entidad enlaza al CRM** (`lib/mcp/enlaces.ts`), para que el modelo cite y la persona verifique.
12. **Errores accionables.** Un error de negocio se devuelve como `isError: true` con un mensaje que dice qué corregir; un filtro por nombre o id que no resuelve falla con sus opciones, **nunca se convierte en cero filas silenciosas**. Un error interno responde "Error interno." sin detalle (🔒 `mcp-ruta`). Los errores de protocolo (herramienta desconocida) los maneja el SDK. *(Spec MCP, "Error Handling".)*

**Descubrimiento (que el modelo escoja bien y rápido)**
13. 🔒 **Nombre en `snake_case` ASCII, único, de 1 a 64 caracteres**, con la forma `verbo_o_sustantivo` consistente con las demás. *(Spec MCP: nombres únicos, 1 a 128 caracteres y solo letras, números, `_`, `-`, `.`.)*
14. **Descripción como para una persona nueva en el equipo:** primero cuándo usarla, luego qué devuelve y qué no hace; términos propios explicados. Corta y sin repetir lo que dice el esquema. *(Anthropic: escribe las descripciones como para un recién llegado y refínalas con evaluaciones.)*
15. 🔒 **Toda herramienta aparece en `INSTRUCCIONES_MCP`** (`lib/mcp/instrucciones.ts`) con la pregunta que resuelve, y en la tabla de §3. Sin esto el cliente no la encuentra a tiempo (el 7-nov una consulta tardó ~40 s en el cliente, no en el servidor: 96 ms y 890 ms medidos en `mcp_llamadas`).
16. 🔒 **Título y anotaciones:** cada herramienta publica un título legible. Las lecturas declaran `readOnlyHint` e `idempotentHint`; `confirmar_cambio` declara ambos falsos y `destructiveHint` verdadero. `openWorldHint` es siempre falso. Las anotaciones son pistas no confiables para el cliente: **la seguridad la dan las guardas del servidor, nunca la anotación**. *(Spec MCP.)*
17. **La lista de herramientas es determinista y puede variar por credencial**, nunca por conexión: hoy se filtra por rol con `puede`. Mantener el orden de `HERRAMIENTAS` estable ayuda a la caché de prompts del cliente. *(Spec MCP, "Capabilities".)*

**Operación**
18. 🔒 **Toda llamada deja rastro sin argumentos** y hay **tope por minuto**. **También un rechazo del esquema** (el SDK valida antes del handler: `auditarRechazosDeEntrada` en `lib/mcp/servidor.ts` envuelve ese paso): queda `error` con `ENTRADA_INVALIDA:<campos que fallaron>`, sin valores (`tests/mcp-rechazos.test.ts`). Los accesos OAuth duran una hora, el refresh 90 días, los tokens personales nuevos un año y `mcp_llamadas` conserva 90 días. *(Spec MCP: limitar la tasa y registrar el uso.)*
19. **No hay passthrough de tokens.** El servidor solo acepta tokens emitidos para él (`retia_mcp_…`) y nunca reenvía el del cliente a otro servicio. *(MCP, "Security Best Practices": token passthrough es un anti-patrón.)*
20. **Las escrituras se descubren por `capacidades` y entran por `preparar_accion` + `confirmar_cambio`** (decisión D1, 12-nov): vista previa de diez minutos, confirmación humana explícita, consumo atómico una sola vez, scope `escritura`, rastro con origen `mcp` y deshacer (ADR 0042/0117). Cada fila del lote se confirma en su propia transacción y se rechaza si el deal cambió. El resultado de cada fila se guarda en la MISMA transacción que la fila: una fila con resultado se aplicó y una sin resultado no. Confirmar de nuevo con el mismo token devuelve lo guardado y no vuelve a aplicar nada. **Riesgo aceptado (13-nov):** si ese reintento llega mientras la primera confirmación todavía aplica filas, dice «no se aplicó» de las que aún no terminan; preparar de nuevo no duplica nada, porque su huella ya cambió y la fila se rechaza. `mcp_vistas_previas.argumentos` guarda los argumentos completos (las notas de texto libre incluidas) y se purga 7 días después de vencer la vista previa, se haya confirmado o no (`lib/retencion/retencion.ts`, `DIAS_VISTA_PREVIA_MCP`).

## 5. Recetas

**Agregar una server action a la app:** clasifícala en `lib/mcp/cobertura.ts` como expuesta, pendiente, fuera o lectura. El guardián falla si falta la fila o si el registro conserva una función que ya no existe.

**Agregar una herramienta de lectura**
1. Si la pregunta ya la responde una pantalla, extrae su consulta a `lib/queries/` (si no está) y úsala en las dos.
2. Define la herramienta en el archivo de su familia (`herramientas/*.ts`) con la forma de `tipos.ts`.
3. Regístrala en `HERRAMIENTAS` (`herramientas/index.ts`).
4. Agrégala a `INSTRUCCIONES_MCP` y a la tabla de §3.
5. Tests en el archivo de su familia: permiso por rol, programa ajeno, paridad con la pantalla, entrada inválida.
6. `npm run typecheck`, `npm run lint` y `npm test -- tests/mcp-*.test.ts`. Los guardianes fallan si olvidaste algo.

Lo que los guardianes exigen y se olvida (PR #115 cayó en todos, 1-dic):
- **Cada campo de la salida lleva `.describe()`** en palabras de negocio, también los anidados (`mcp-contrato`).
- **Fila en la tabla de §3** de este documento (`mcp-contrato`), no solo en `INSTRUCCIONES_MCP`.
- **Las listas esperadas de herramientas** en `tests/mcp-contrato.test.ts` y `tests/mcp-ruta.test.ts` incluyen la nueva,
  en el orden de `HERRAMIENTAS`.
- **Nombres canónicos** de `lib/vocabulario-metricas.ts` en todo texto y `describe`: "Entró a caja", nunca "Caja";
  "Envíos", nunca "Registros" (`tests/rotulos-sinonimos-guardian.test.ts`).
- **Nada de la request de Next en `lib/mcp`:** ni `rolDeVista`, ni `alcanceDeDeals(session)`, ni `cookies()` o
  `headers()`. Fuera de una request revientan. El rol efectivo es `contexto.rol`; el alcance de deals,
  `alcanceDeDealsDeRol(contexto.rol, contexto.session.user.id)` (ADR 0144; `tests/mcp-guardian.test.ts` vigila `lib/mcp/`; las funciones de `lib/queries` que llaman las herramientas reciben el rol del llamador, como `fichaDeDealVisible`).

**Agregar una acción (escritura)**
1. Un archivo en `lib/mcp/acciones/` con el molde de `marcar-show.ts`: `revisar` ensaya con `ensayar`, `huella`,
   `aplicar` llama la MISMA función de `lib/deals` que la pantalla, con `{ origen: "mcp" }` (si la función no lo
   acepta, se le agrega el parámetro opcional; no se duplica la escritura).
   `creados` es obligatorio: `sinCreados` si la acción solo edita, mueve o anula; si abre filas, la función de `lib/` devuelve el id
   (si no lo devolvía, se le agrega) y `creados` lo toma de lo que `aplicar` devolvió (`AccionMcp<E, R>`, sin casts). Un tipo
   nuevo de registro se agrega a `TIPOS_DE_CREADO`.
   `detalle.resumen` es obligatorio en todo retorno de `revisar` (el compilador lo exige) y debe nombrar cada valor que se
   guarda, con nombres y no ids: es lo que la persona lee en `texto_para_la_persona` antes de confirmar.
2. El esquema de entrada de la pantalla vive en `lib/deals/` y lo importan la app y el MCP; si está dentro de un
   archivo de `app/`, se mueve primero.
3. `ejemplo` usa `00000000-0000-4000-8000-000000000000` como `deal_id`: lo exige `tests/mcp-acciones-alcance.test.ts`,
   que prueba toda acción de deal contra el deal de otro closer. La visibilidad del deal ya la revisa el centro
   (ADR 0144); la acción no la repite.
4. Regístrala en `ACCIONES`, pásala a `expuesta` en `lib/mcp/cobertura.ts` (todas las entradas de la server action,
   también las duplicadas entre pantallas) y agrégala a la lista esperada de `tests/mcp-acciones.test.ts`.
5. Test dueño: el dueño prepara y confirma, el efecto queda y `change_log` tiene origen `mcp`. El caso de prueba
   parte de una etapa donde la regla de negocio permite la acción (p. ej. `anotar` con próximo contacto no se
   permite desde `contactado`).

**Cambiar la salida de una herramienta** (agregar, quitar o renombrar un campo de su `outputSchema`): las salidas se
declaran `.strict()` y el servidor las valida estrictas antes de responder (`herramienta.salida.safeParse`), así la deriva
propia sigue fallando en el CI y en ejecución. Pero el esquema que se **publica** en `tools/list` pasa por
`esquemaPublicado` (`lib/mcp/esquema-publicado.ts`) y solo describe forma, tipos y descripciones: sin `required`, sin
`enum` ni `const` (sus valores quedan en la descripción como «Valores conocidos: …»), con todo tipo admitiendo `null`, sin
restricciones de valor (`pattern`, `minimum`, `maxLength`…) y sin `additionalProperties:false` (tickets 529 y 536). La
raíz objeto conserva `type: "object"` porque el SDK la envolvería en `{result}` si no. El cliente valida
`structuredContent` contra el esquema que leyó **al conectarse**; el servidor no avisa del cambio (sin
`notifications/tools/list_changed`, es sin estado, ADR 0119).
- **Ya no rompen a los clientes abiertos (536):** agregar, quitar, renombrar, volver opcional o volver nulo un campo, y
  agregar un valor a un enum o literal. Casos que lo motivaron: `resumen_del_hub` ganó `norte.desglose_por_sku` (8-dic) y
  el 534 cambió `cohorte_de_destino` (9-dic); las sesiones abiertas rechazaron la respuesta hasta reconectar.
- **Lo único que rompe es cambiarle el tipo a un campo existente** (texto a número, objeto a lista). La regla: crear un
  campo nuevo con otro nombre y conservar el viejo; no reutilizar el nombre con otro tipo. Si no hay más remedio, decir
  en el handoff que los clientes abiertos deben reconectar (sesión nueva o reconexión del conector).
- **Los clientes conectados antes del deploy del ticket 536 conservan el esquema estricto** que leyeron: tras ese deploy
  todos reconectan una sola vez; desde entonces ninguno de los cambios de arriba lo exige.
- Si un cliente rechaza una respuesta, distinguir caché de desfase real: abrir una conexión nueva contra `/api/mcp`
  (`tools/list` y `tools/call`) y comparar las llaves del esquema con las de `structuredContent`; si coinciden, es el
  caché del cliente.

**Cambiar quién puede usar una herramienta:** edita la función de `lib/auth/roles.ts` que la herramienta usa (o agrega una) y su test en `tests/roles-operacion.test.ts`. No toques la herramienta.

**Abrir el MCP a otro rol** (ticket 383, hecho): `puedeConectarIa` admite todos los roles; cada persona autoriza con Google, `tools/list` se filtra por las capacidades del rol y la revisión de petición forjada cubre herramientas y programas ajenos. Solo el developer conserva la creación manual de tokens personales mediante `puedeCrearTokenPersonal`.

**Cambiar una cifra:** no se cambia aquí. La métrica vive en `docs/metricas.md` y en su función; el MCP solo la expone.

## 6. Cómo se hace cumplir

- `tests/mcp-guardian.test.ts`: cada herramienta declara permiso, entrada estricta y anotaciones de lectura/escritura. «Sin SQL fuera de los cuatro límites» (`token`, `sesion`, `bitacora`, `vistas-previas`) y «sin roles a mano» los hace cumplir ESLint (`eslint.config.mjs`, reglas sobre `lib/mcp/**`).
- `tests/mcp-contrato.test.ts`: nombres válidos y únicos, descripción presente, toda herramienta en las instrucciones y en este documento, y toda cadena de entrada con tope.
- `tests/mcp-ruta.test.ts`: la ruta real de punta a punta, con peticiones forjadas (token falso, revocado, inactivo, rol sin permiso, programa ajeno, vista ajena, entradas desmedidas, tope).

## 7. Deuda conocida

La caducidad de credenciales, la retención de `mcp_llamadas` de 90 días, la paginación SQL, la búsqueda global, los filtros resueltos y la consulta genérica de hechos quedaron resueltos. El tope de 300 llamadas por minuto admite un sobrepaso pequeño bajo ráfaga, margen aceptado para el volumen actual. Quedan los `EXPLAIN` a 10× de las herramientas de operación y las evaluaciones de descubrimiento (386). `consultar_metrica` acepta `cohorte` (nombre, id o «todas»); sin pedirla son todas y lo declara en `filtros_aplicados` como valor por defecto, con «Desde el inicio» desde el inicio del programa (512). `consultar_metrica` todavía usa `closer` como código opaco, un concepto distinto del dueño del deal; es candidato a renombrarse en F5.

**Alcance y límites del MCP (13-nov, ticket 411, ADR 0129):** la app y el MCP se comparan mediante el registro exhaustivo de `lib/mcp/cobertura.ts`; su guardián detecta funciones nuevas sin clasificar, filas obsoletas y acciones del MCP sin server action cubierta. Desde el 9-dic (ticket 532) ninguna capacidad está «pendiente»: las 59 de entonces se resolvieron (13 expuestas, 46 «fuera» con su razón) y el trinquete queda en 0 (`TOPE_DE_PENDIENTES_DEL_MCP`); una capacidad nueva de la app entra otra vez como pendiente y sube el tope con su decisión. Una acción del MCP sin server action propia va en `ACCIONES_SIN_PAR_EN_LA_APP` con su razón: hoy `anular_llamada`, porque la app solo anula una llamada al deshacer su registro. El destino sigue siendo una puerta total con reglas de orientación (todo lo que la app muestra o permite por rol, también por el MCP). Medido el 9-nov en `mcp_llamadas`: el servidor responde en 98 a 3.053 ms por
llamada (p95: `pauta_roas` 2,8 s, `tablero_de_deals` 2,0 s, `consultar_metrica` 1,0 s) y no se alcanzó el tope de 300/min; las
fases siguientes están en `docs/_archivo/tasks/411-mcp-puerta-total-sin-limitaciones.md`.

La cobertura de consultas también parte del registro de métricas: cada concepto abre sus listas por `consultar_metrica` o declara por qué se consulta mediante `consultar_hechos` o `resumen_del_hub`, y `capacidades({ concepto })` publica su misma explicación canónica. Toda excepción que dice «Cifra de resumen_del_hub» está respaldada por `CIFRAS_EN_EL_RESUMEN` (`lib/mcp/cobertura.ts`): cada concepto declarado tiene la ruta de su valor en la salida de `resumen_del_hub` y un test camina el esquema para comprobar que existe, así que una declaración sin vía real falla (17-nov, ticket 411). `resumen_del_hub` trae esos bloques de los mismos módulos que las pantallas (`cargarPautaSemanal`, `vistaDeEscalera`, `leerProyeccion`, `leerCumplimientoDeCohorte`, `calcularProyeccionDeRoas`, `vista.embudoEtapas`), sin copiar ninguna proyección. La forma «Pendiente en el MCP» sigue disponible para una cifra que solo calcule la app, con su trinquete propio (`TOPE_DE_CONCEPTOS_PENDIENTES_DEL_MCP`), hoy en 0; las excepciones sin lista bajaron de «pendientes» a «cifra del resumen» y su tope es 53 (`TOPE_DE_CONCEPTOS_SIN_LISTA_DEL_MCP`; el 51 de antes, que partía de los 49 anteriores más los tres: `dias_cita_a_pago`, `perdidos_por_motivo` y `ticket_perdido`, menos `ventas_cohorte`, que el 8-dic abrió su lista: `consultar_metrica` con `metrica=pauta_meta`, `nivel=total` y `paso=venta` devuelve las ventas de las personas registradas en el periodo, las mismas que la celda «Ventas de esta cohorte de registro» de la tabla de Pauta; con cohorte pedida la lista la respeta igual que la celda). `vendido_cohorte` sigue sin lista: sus filas no traen el valor vendido.

**Cesión de deal (A-177), ADR 0134:** que un closer ceda su deal no es una acción del MCP mientras la app no la tenga. La ruta de hoy es que un administrador reasigne con `reasignar_deal` (mismo caso de uso que la app, `editarDeal`; vista previa con dueño actual → nuevo y la cita pendiente, que pasa con el deal; se deshace como cambio de dueño).

**Familia analítica para gerencia y pauta (ticket 407, ADR 0135):** la fase 1 está construida (§9). Fase 2: `siguientes_pasos` en `consultar_metrica` y los *prompts* MCP (PR 68), y la **definición única por hecho** (21-nov, migración `0160`, PR de H6): cada hecho se define UNA vez en SQL, sin alcance, en el esquema `crm_definicion` (el rol del MCP no lo ve); las vistas de `mcp_lectura` solo la envuelven con el alcance y el enmascarado de dueño (mismas columnas que antes) y la app lee la misma definición con su filtro de programa. Hoy leen la definición `lib/queries/hechos/agenda.ts` y `cita.ts`; envíos, ventas, abonos y gasto conservan su TypeScript (lo comparten otras consultas) y `tests/mcp-definicion-unica.test.ts` comprueba, por hecho, definición = vista del MCP = lectura de la app. Pendiente: que la padre aplique la 0160 con el ok de Mani, y llevar esos cuatro módulos a la definición cuando sus consumidores dejen de montar el filtro sobre las tablas.

## 8. Visualizaciones dentro del chat

Hoy el servidor devuelve **datos estructurados y texto**; la gráfica la hace el cliente. En Claude, el modelo puede
dibujar un gráfico o un artefacto a partir de `structuredContent` si se lo pides ("grafícalo"). Eso no requiere cambios aquí
y depende de que la salida sea limpia (ticket 385).

Para que **el servidor entregue la gráfica o el tablero ya hechos**, el estándar es **MCP Apps** (extensión oficial, SEP-1865): la
herramienta referencia un recurso `ui://` con HTML (`text/html;profile=mcp-app`) que el cliente muestra en un iframe
con sandbox y que habla con el servidor por JSON-RPC. Es opcional y se negocia por cliente. **Decisión (7-nov):** no se
construye todavía; primero la salida limpia del 385 (una gráfica sobre cifras ambiguas las hace más creíbles, no más
correctas). Cuando se haga, será el ticket 387 (junto con la administración visual y la evaluación de descubrimiento), que reutilice el tema de Tinta y las series de `lib/series-pasos.ts`.

## 9. Datos con SQL de solo lectura (ticket 407, ADR 0135)

`consultar_datos` deja a gerencia, pauta y developer explorar la base con un SELECT, sin una herramienta por pregunta. La
barrera es la base, no la herramienta:

```
consultar_datos(sql) ── validarSoloSelect (solo da mejores errores) ──► pool propio (DATABASE_URL_MCP_LECTURA, usuario mcp_lectura_login)
   BEGIN
   select mcp_lectura.fijar_alcance(programas_visibles, ve_equipo)   ← SECURITY DEFINER, una sola vez por transacción
   set local transaction_read_only = on ; set local statement_timeout = 5000
   select * from (<sql del agente>) limit tope+1
   ROLLBACK                                                           ← el alcance tampoco queda
```

- **Por qué un login propio y no `SET LOCAL ROLE`:** `SET ROLE` se autoriza contra el usuario de sesión (el de la app), así que un solo SELECT con `set_config('role', …)` lo recuperaba. Con `mcp_lectura_login` como usuario de sesión no hay a dónde subir. Los tests de ese escape corren contra Postgres real (`tests/mcp-lectura-postgres.test.ts`, `DATABASE_URL_PRUEBA_POSTGRES`); PGlite es superusuario y no los prueba.
- **Alcance:** `mcp_lectura.alcance` (txid, programa, `ve_equipo`) solo la escribe `fijar_alcance`; cada vista cruza con `txid_current()`. Sin alcance fijado las vistas devuelven cero filas. `ve_equipo` (`veEquipoComercial`) pone en nulo dueño, registrador y quien trajo al lead para quien no ve al equipo comercial (pauta).
- **Vistas** (`CATALOGO_DE_VISTAS`; enmienda del 18-nov en el ADR: venta fechada por el primer pago con `dia_de_venta`/`dia_de_etapa`, `envios.tipo`, `universo_paid` en citas): `programas`, `envios`, `agendas`, `citas`, `ventas`, `abonos`, `gasto`, `leads`, `deals`. Día de Bogotá, moneda explícita, vigencia aplicada, `security_barrier`. Nombres, correos y teléfonos no se censuran (8-nov). El catálogo tipado es la única copia del texto que ve el agente; `tests/mcp-lectura-vistas.test.ts` lo compara con las columnas reales y cada vista con su módulo de `lib/queries/hechos` (paridad, con anulado, correo repetido, borde del día de Bogotá, venta reversada y árbol de pauta).
- **Sin la variable no hay herramienta:** `consultar_datos` no se registra y `definiciones_de_metricas` dice que falta; nunca cae a la conexión de la app. Un usuario de cadena distinto de `mcp_lectura_login` también la apaga.
- **Cada respuesta** trae `como_se_calculo` (de `CATALOGO_DE_VISTAS`), `es_cifra_del_hub: false` y las métricas del Hub relacionadas (las del registro cuya ancla de fecha cae en esa vista, `VISTA_POR_ANCLA`). Una métrica registrada se responde con `consultar_metrica`.
- **Operación:** el rol se crea `NOLOGIN` sin contraseña en la migración 0152; LOGIN, contraseña y la variable en Vercel los fija una persona, fuera del repo. Conexiones: 2 más por proceso (ticket 441).

## 10. Fuentes

- Anthropic Engineering, *Writing effective tools for agents* (consolidar, nombrar, devolver alta señal, paginar, describir, evaluar): https://www.anthropic.com/engineering/writing-tools-for-agents
- MCP, especificación de Tools (nombres, `title`, `outputSchema`, `structuredContent`, errores, seguridad): https://modelcontextprotocol.io/specification/latest/server/tools
- MCP, *Security Best Practices* (token passthrough, confused deputy): https://modelcontextprotocol.io/specification/latest/basic/security_best_practices
- MCP, SEP-1865 *MCP Apps* (interfaces interactivas): https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp
- Autorización y OAuth 2.1 para servidores MCP: ver las fuentes del ADR 0119.
