# El MCP del CRM: cómo está armado y cómo se cambia

> **Para quién:** quien mantenga o amplíe el MCP. El *por qué* y las reglas viven en el
> [ADR 0119](./adr/0119-el-mcp-del-crm.md); aquí está *cómo está armado* y *cómo se cambia sin romperlo*. Cómo conectarse y
> revocar: `operations.md` §8.1. Si algo de aquí contradice al código, manda el código (ADR 0115 N8) y este archivo se corrige en
> el mismo commit.

## 1. Qué es y dónde vive

Un **servidor MCP remoto dentro de la propia app de Next**: responde en `/api/mcp`, corre en el mismo despliegue de Vercel
(runtime Node) que el CRM, lee la misma base y sale con el mismo `git push` a `main`. Habla *Streamable HTTP* y es **sin
estado**: cada petición HTTP arma su propio servidor y lo descarta, así que escala como cualquier route handler.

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
| `app/api/mcp/route.ts` | La puerta: autenticación del bearer, 401 vacío con challenge, 403 vacío si la persona ya no puede conectar su IA, armado del servidor por petición. Sin lógica de negocio. |
| `app/.well-known/**`, `lib/mcp/recurso-protegido.ts` | Metadata pública (RFC 9728 y 8414) para que el cliente descubra cómo autenticarse. |
| `proxy.ts` | `/api/mcp` y las rutas de metadata son públicas para la cookie de Auth.js (el MCP valida su propio bearer). |
| `lib/oauth/**`, `app/api/oauth/**`, `app/oauth/autorizar/**` | El servidor de autorización: consentimiento, códigos con PKCE, emisión, refresco y revocación. |
| `app/(app)/mi-espacio/acciones.ts`, `components/mi-espacio/conexiones-de-ia.tsx` | Las conexiones propias, su revocación y la dirección del MCP con los pasos para conectarse. Conecta quien pasa `puedeConectarIa`: todos los roles menos el editor y audiovisual (ADR 0164); claves manuales, solo `puedeCrearTokenPersonal`. |
| `lib/mcp/token.ts` | Emitir, verificar y revocar tokens (formato `retia_mcp_…`, solo se guarda el hash, scope lectura o escritura). **SQL permitido.** |
| `lib/mcp/sesion.ts` | Convierte un token en una `Session` del CRM con rol y alcance revalidados en cada llamada: quitar a alguien lo saca ya, y pasarlo a un rol que no conecta su IA (`puedeConectarIa`, hoy el editor y audiovisual) también, con un 403. Una cuenta de solo lectura (`esDeSoloLectura`, ADR 0167) nunca escribe: un token de escritura emitido antes deja de hacerlo en la llamada siguiente. **SQL permitido.** |
| `lib/mcp/bitacora.ts` | Tope por minuto y registro de cada llamada; `scripts/informe-mcp.ts` la resume por herramienta. **SQL permitido.** |
| `lib/mcp/vistas-previas.ts` | Guarda la vista previa de una escritura, la consume una sola vez y conserva su resultado. **SQL permitido.** |
| `lib/mcp/servidor.ts` | Registra las herramientas, aplica el flujo de §1 y traduce errores a `isError` sin filtrar detalles internos. |
| `lib/mcp/instrucciones.ts`, `lib/mcp/prompts.ts` | Qué herramienta usar para qué y cómo responder en lenguaje de negocio; los análisis habituales como prompts MCP. |
| `lib/mcp/herramientas/tipos.ts`, `index.ts` | El contrato TypeScript de una herramienta y **el registro exhaustivo** `HERRAMIENTAS`: la que no está ahí no existe. |
| `lib/mcp/herramientas/*.ts`, `lib/mcp/salidas/*.ts` | Las herramientas por familia, adaptadores delgados, y el esquema de lo que devuelve cada una. |
| `lib/mcp/herramientas/{programa,periodo,paginacion}.ts`, `lib/mcp/salidas/filtros-aplicados.ts`, `lib/mcp/enlaces.ts` | Piezas compartidas: resolver un programa con la puerta de su pantalla; el periodo (atajo, `custom` con sus dos fechas, o un mes `AAAA-MM`), que `ejecutarHerramienta` revisa con `revisarPeriodoMcp` antes de toda herramienta que tenga `periodo` (las cifras usan `desde`/`hasta`; `buscar_leads` y `tablero_de_deals`, `a_desde`/`a_hasta`): `custom` sin las dos fechas, fechas con otro periodo, una fecha que no existe, un rango invertido o uno de más de 3660 días (10 años) falla con su causa en vez de volverse «hoy»; en los filtros de lista, las dos fechas sin periodo valen como un `custom`; la paginación (`campoDePagina`, `campoDeTamanoDePagina`, `cortarPagina`); `filtros_aplicados` (forma y derivación); y los enlaces al CRM. |
| `lib/mcp/acciones/tipos.ts`, `index.ts` | El contrato de una acción de escritura y **el registro** `ACCIONES`. Un archivo por acción o familia. |
| `lib/mcp/cobertura.ts` | Qué server action de la app está en el MCP, por cuál acción, y cuál queda fuera con su razón (§6). |
| `lib/mcp/vocabulario.ts` | Vocabulario canónico de identificadores y alias de entrada. |
| `lib/mcp/entrada-invalida.ts` | Cómo responde una entrada que no cumple su esquema, de herramienta o de acción (`analizarEntrada`): en español, con el campo, el formato y un ejemplo, sin el esquema entero (§4 regla 12). |
| `lib/mcp/esquema-publicado.ts` | El esquema de salida que ve el cliente, más laxo que el que valida el servidor (§5). |
| `lib/queries/hechos/registro.ts`, `lib/queries/resolver-filtros.ts` | Hechos consultables y resolución de nombres o ids antes de consultar. |
| `lib/queries/mcp-lectura/**`, `lib/db/mcp-lectura.ts` | El SELECT libre: catálogo de vistas, validación, transacción acotada y pool propio (§9). |
| `lib/crm/columnas.ts` | **Qué es cada columna** del schema (directa, acción, fija, secreta o sin uso) y de quién es cada fila. Exhaustivo por tipo: una tabla o columna nueva no compila sin su clase. `capacidades` lo publica por tabla. |
| `lib/auth/roles.ts` | **Quién puede qué.** Cada herramienta pregunta a una función de aquí; nunca compara un rol a mano. |
| `lib/queries/*` | Las consultas y reglas que las pantallas **y** las herramientas comparten. El MCP no define ninguna métrica. |
| `lib/db/schema.ts` (`mcpTokens`, `mcpLlamadas`, `mcpVistasPrevias`, `oauth*`) | Las tablas propias del MCP. |
| `tests/mcp-*.test.ts`, `tests/oauth-*.test.ts` | Las pruebas, con los guardianes de §6. |
| `docs/manuales/claude-*.md` | Las guías de inicio por rol que la persona adjunta a Claude. Nombran herramientas por su título: si una cambia de título o de propósito, o un rol gana o pierde una capacidad, su guía se revisa en el mismo PR. También citan el texto de la pantalla de permiso (`app/oauth/autorizar/page.tsx`): si cambia, se cambia en las cuatro. |

## 3. Las herramientas y quién las ve

Solo `confirmar_cambio` cambia datos del negocio. Quién ve cada una lo decide su `puede`; la columna Roles lo dice en palabras. El
developer pasa toda guarda (ADR 0025), y en las de operación (`abreOperacionMcp`) entra además quien opera como closer (ADR 0149). Las que solo leen Leads, Deals y Calls
preguntan `leeOperacionMcp`, que suma a `consulta` (ADR 0167); una acción nunca la usa.
`tools/list` depende de la credencial, no de una vista por llamada; con «Ver como», `capacidades` devuelve `acciones: []` y el
servidor vuelve a validar cada herramienta contra el rol efectivo.

**Las negaciones dicen por qué y qué sí hay** (`negacionDeHerramienta` en `lib/mcp/herramientas/index.ts`, `negacionDeAccion` en
`herramientas/acciones.ts`). Si el rol no tiene la herramienta o la acción, el error lo dice y lista las que sí tiene, sacadas del
registro filtrado por `puede` (`negacionPorRol`; con «Ver como» habla de la persona vista y lista lo que tiene su rol, aunque esa
vista no escriba). Si el rol sí la tiene pero la llamada no escribe, el error dice la causa (`negacionSinEscritura`):
«Ver como» a una persona (`usuario:<id>`) es solo lectura, la cuenta es de solo lectura (`cuenta_de_solo_lectura`, ADR 0167) o la conexión es de lectura. La vista de rol (`vista: "closer"`) conserva
la escritura con la identidad del developer, a propósito: así se prueban las acciones de otro rol (decisión 10 del 561, ADR 0119
punto 6). En `mcp_llamadas` esa llamada queda como del developer: `user_id_vista` solo se llena con «Ver como» a una persona y
queda vacío en una vista de rol. `capacidades` con `herramienta` o `accion` que el rol no tiene responde ese mismo error, no
listas vacías.

| Herramienta | Título | Cuándo usarla | Roles |
|---|---|---|---|
| `programas_visibles` | Programas visibles | Para saber qué programas puede consultar la persona y obtener su slug | todos |
| `capacidades` | Capacidades | Para descubrir las consultas y las acciones: sin argumentos, el índice. Devuelve solo lo pedido: con `herramienta` o `accion` y detalle esquema, sus argumentos, dimensiones y medidas (una que el rol no tiene falla con las que sí tiene); con `concepto`, qué mide una métrica y con qué herramienta, argumentos y campo la pide tu rol (un closer, en `mis_cifras`); con `tabla`, de quién es cada fila de esa tabla, la clase de cada columna y qué acción la cambia `tabla` solo describe las tablas que el rol lee; una de credenciales o de otro rol responde «No existe la tabla». | todos |
| `resumen_del_hub` | Resumen del Hub | Para responder con las seis cifras de Comercial (Citas, Llamadas realizadas, Ventas, % de show, Ventas sobre llamadas y Ventas sobre citas, con las partes de cada porcentaje), más dinero, pauta (columna Total), pérdidas por motivo, cita a pago, norte de la cohorte y proyecciones. Las tasas del grupo de citas (`asistencia`, `cierre_de_ventas`, `cita_a_venta`, `show_sin_confirmar`) traen `base`, `unidad_de_la_base: deals` y `motivo`, como `mis_cifras`: una cita cancelada entra en la base (ADR 0079) aunque no cuente en `citas`, así que un 0 con base 1 no es una base vacía. Las tasas `show_por_cita`, `ventas_sobre_llamadas` y `ventas_sobre_citas` traen `cobertura_detalle {estado, razon}` (la forma de la fila de Pauta): `parcial` con «N sin resultado», o `sin_dato` con el motivo cuando el valor es null. Pauta ve la comisión total del programa en `cifras_derivadas.comision.total_usd` (decisión 6 del 561, 14-dic) sin su `detalle` (variable, fijo en USD y en COP, recaudado sin regla o sin dueño), que es de quien `auditaComision`; la auditoría por línea, `comision_por_linea`, de todos los closers es solo para gerencia y developer; un closer ve la suya. Filtra como la barra del Hub: cohorte, closer (solo quien ve al equipo; entre los closers del selector del periodo) y nombre del SKU, más el canal del envío que abrió el deal (`__null__` es Sin UTM y `sin_envio_origen`, sin envío), y los declara en `filtros_aplicados`, cada uno con los bloques que no alcanza (`no_aplica_a`: Pauta y `roas_proy` no reciben closer, SKU ni canal; norte y la proyección son de la cohorte activa; pérdidas y leads no tienen closer) y el de closer con su `criterio_de_closer`. `proyeccion` trae `rotulo`, la cohorte activa y `conversion` (de dónde sale la conversión de `leads_que_hacen_falta`); Cumplimiento se lee de la misma cohorte activa que Planeación. Las filas de `pauta` llevan el prefijo «Paid ·», su `nota` y sus `partes`; las tasas de ventas sobre llamadas o citas traen `nota` cuando pasan de 100 %; `cifras.sobrepago` cierra Vendido = Recaudado + Por cobrar − Sobrepago. No filtra por campaña, fuente ni medio; para comparar canales se agrupa en `consultar_hechos` | gerente, paid trafficker |
| `consultar_metrica` | Consultar una métrica | Para explicar una métrica, filtrarla o abrir sus desgloses y filas. Una métrica que el rol no abre (`capacidadParaMetrica`) falla con las que sí abre y, a quien trabaja leads, nombra `mis_cifras`. Con `cupo: ocupa`, `skus_vendidos` y `contratado` traen solo las líneas que ocupan un cupo, una por puesto: la lista de toda cifra de cupos (ADR 0159). `canal` es el del envío que abrió el deal y lo aceptan `registros` (el del propio envío), `agendas_creadas` y las listas de `METRICAS_CON_CANAL` (deals creados, deals por dueño, citas, realizadas, no asistió, ventas, líneas, vendido, caja, compromisos verbales, por cobrar hoy y la escalera con sus `grupo`, incluidos `perdido` y `sigue_abierto`); `listaAdmiteCanal` es la única respuesta a si una lista admite canal, y el Hub no enlaza una cifra filtrada por canal a una lista que no lo admite; `deals_creados` acepta además `etapa`, la de hoy. `deals_por_dueno` reparte esos mismos deals por su dueño de hoy y suma lo mismo que `deals_creados`, que no se atribuye a un closer: con `closer` trae los deals de ese dueño, y los sin dueño (el grupo «Sin dueño» del desglose), que se piden con su `codigo_del_responsable`, son los que hay que repartir. `compromisos_verbales` y `por_cobrar_hoy` son fotos de hoy (el periodo no las mueve; `resumen.foto_de_hoy` lo dice) y admiten `tramo`; `por_cobrar_hoy` cuenta aparte en `sin_saldo_calculable` los negocios sin saldo calculable, que no suman cero ni caen en un tramo. Las filas de «No agendaron» de un closer son solo las de sus deals y los sin dueño, igual que la lista del Hub (`alcanceDelRol` en `vistaDeLista`, decisión 1 del 561), y `filtros_aplicados` lo declara `acotado_al_alcance` `por_responsable` va vacío en las métricas sin closer; `desglosar_por_origen` conserva los filtros de closer, canal y UTM cuando el hecho los tiene. Pedir una página pasada del final dice cuál es la última (igual en `consultar_hechos`, `students`, `buscar_leads`, `tablero_de_deals`, `bandeja` y `comision_por_linea`). | gerente, paid trafficker, closer (según la métrica) |
| `consultar_hechos` | Consultar hechos | Para listar o agrupar envíos, deals creados, agendas, citas, ventas, líneas vendidas, abonos y gasto nativo; un `orden`, `campos`, filtro o agrupación que no existe se rechaza listando solo las opciones que el rol puede usar; pedir el trabajo por closer sin verlo se rechaza con las dimensiones que sí sirven. Envíos, agendas y ventas se agrupan por `campana`, `conjunto` y `anuncio` del envío del lead (`UTM_DE_LA_PAUTA` en `lib/atribucion/utm-del-envio.ts`: utm_campaign, utm_content y utm_term); un valor de esas tres se busca directo entre los envíos del programa, sin el tope de 1.000 opciones. El hecho `linea` da `cupos` (las líneas que ocupan un cupo), `lineas` y `vendido` (USD de todas, también las que no ocupan cupo) por día, semana, mes, dueño, cohorte del SKU de la línea y SKU: es el Vendido del Hub repartido, y su suma con los mismos filtros es esa cifra. El hecho `deal` da los deals creados por día del envío que los abrió, área, canal, cuenta, dueño, cohorte, etapa de hoy y SKU; `cita` se agrupa también por `resultado`. `venta` se agrupa y se filtra también por `grupo_de_cierre` (`cerro_en_la_llamada`, `cerro_con_seguimiento`, `ventas_sin_llamada`; suman Ventas, la regla de la escalera, ADR 0109 y 0162): se calcula con la escalera del programa solo cuando se pide y no es columna de la lista, y el tipo de cita ya no clasifica ventas (`resumen_del_hub` conserva `por_tipo_de_cita` solo con Citas). Toda dimensión que es un id (fuente, plataforma, objeto de pauta, cuenta de Meta) sale con su `<dimension>_nombre` | gerente, paid trafficker (sin trabajo por closer) |
| `definiciones_de_metricas` | Definiciones de métricas | Antes de `consultar_datos`: sin argumentos, el índice de vistas, de tablas y de las métricas oficiales del Hub que salen de ellas; con `vista`, sus columnas y, por métrica, la fórmula y con qué herramienta, argumentos y campo se pide; con `tabla`, qué filas lee tu rol, su vigencia y cada columna. Una métrica que ninguna herramienta del rol responde no se ofrece, y una vista solo se ofrece si el rol lee alguna de sus filas (`vistasQueLee`, con el mismo acceso que filtra la vista, como `tablasQueLee`); pedir otra falla con las que sí lee | todos (`puedeConsultarDatos`) |
| `consultar_datos` | Consultar datos | Para explorar con un SELECT sobre las vistas de hechos (`mcp_lectura`) y las de cada tabla (`mcp_tablas`) cuando ninguna otra herramienta responde, en las filas que el rol ve en sus pantallas; nunca para una métrica registrada del Hub Una vista o tabla que no existe responde en español (`sql_42P01`) y manda a `definiciones_de_metricas`. | todos, y solo si `DATABASE_URL_MCP_LECTURA` está configurada |
| `buscar` | Buscar en el CRM | Para encontrar una persona, sus deals, llamadas y último traspaso, con una sección por programa. El deal de otro closer sale en `deals_de_otros` con su etapa y el nombre de su dueño, sin id, enlace ni detalle (decisión 2 del 561) | gerente, closer, consulta (`leeOperacionMcp`) |
| `buscar_leads` | Buscar personas | Para encontrar una persona por nombre, correo o teléfono, o listar sin texto la base del programa con los filtros de Leads, como la pantalla. Declara en `filtros_aplicados` cada filtro que recorta el total, la fecha con su periodo incluida (con un periodo y sin `fecha`, filtra por la primera, `creado`, y la declara `por_defecto`). `desde_el_inicio` arranca donde el Hub sin filtro de cohorte: lo primero de la cohorte activa (`inicioDeDesdeElInicio`); sin cohorte activa cae a Hoy con aviso. Cada fila trae `dueno_del_deal` (el nombre, también si es de otro closer) | gerente, closer, customer success, consulta (`abreFichaDeLead`, como la pestaña Leads) |
| `ficha_de_lead` | Ficha de una persona | Para consultar el detalle de una persona ya identificada (incluye, si su rol las ve, su cédula normalizada y, en `anexos`, sus notas y archivos con quién los agregó y el enlace para abrirlos; agregarlos o quitarlos se hace en la app). Para un closer, el deal de otro closer sale en `deals_de_otros` con la misma forma de `buscar` (etapa y dueño, sin id) y sin sus compras ni abonos, como la ficha de la app (`fichaDeLeadParaActor`, `DealDeOtroCloser`, decisión 2 del 561). Customer Success, con o sin «Opera como closer», ve el dueño y el detalle de cada deal (decisión 3, ADR 0154 punto 4) Con rol básico (Customer Success), `detalle: completa` devuelve la compacta y lo dice en `detalle_solicitado_no_disponible`. | gerente, closer, consulta, customer success (proyección reducida) |
| `ficha_de_deal` | Ficha de un deal | Para consultar la historia operativa de un deal ya identificado (la persona trae su cédula normalizada, si su rol la ve). Su `bitacora` trae los 30 eventos más recientes del Historial que esa persona ve en la app, con el `evento_id` que pide `deshacer_evento`, si se puede deshacer y por qué no. Cada abono dice `tiene_comprobante`, también si el comprobante es un archivo subido, y no si su enlace venció (`abonoTieneComprobante`) | gerente, closer, consulta (`leeOperacionMcp`) |
| `tablero_de_deals` | Tablero de deals | Para ver o filtrar el pipeline comercial completo, paginado; cada tarjeta trae el código de su cohorte, como la ficha. `filtros_aplicados` declara búsqueda, tag, vista, antigüedad, SKU, cohorte, dueño y la fecha con su periodo; el dueño de otra persona pedido por un closer sale `acotado_al_alcance`, porque el closer solo ve los suyos. `desde_el_inicio` arranca en lo primero de la cohorte pedida o, sin pedirla, de la activa, como el Hub (`inicioDeDesdeElInicio`). Filtra por `etapa` (una que la vista no tiene falla con las columnas de la vista) y por `dueno: sin_dueno`; ordena también por `seguimiento`, y un `orden` sin `sentido` toma el de su campo (`parsearFiltros`). La tarjeta compacta trae `fecha_de_seguimiento` y la próxima `llamada`. El potencial y el recaudado de cada columna son de la columna entera y vienen solo en la página 1, con la misma lectura del pie de la pantalla Deals (`paginaDelTablero`, `montosDeDeals`); desde la página 2 son null y la página cuesta solo sus filas Si el alcance del closer reemplaza su filtro `dueno`, `filtros` y `filtros_aplicados` muestran el dueño realmente aplicado. | gerente, closer, consulta (`leeOperacionMcp`) |
| `opciones_de_filtros` | Opciones de filtros | Para descubrir los valores permitidos por el rol; con `de: tablero` también da los ids de motivos, plataformas y SKU que piden las acciones, y `cohorte_activa.inicio_de_clases` (el inicio de clases, no el de ventas). Pauta no recibe dueños ni dimensiones por closer. Los dueños son los mismos que acepta el filtro `dueno` (`duenosPosiblesDelPrograma`) y las calidades y valores salen sin repetir. Cada familia es de su herramienta y se niega con la misma puerta: `de: tablero` (con motivos y plataformas) exige `tablero_de_deals`, `de: leads` exige `buscar_leads`, y `de: hechos` exige `consultar_hechos` (con `valores_por_id`, el id y el nombre de fuentes, plataformas, objetos de pauta y cuentas de Meta, para quien ve el tablero del programa). Sin `de`, la primera familia que el rol puede usar: tablero, luego hechos, luego leads `de: leads` devuelve los valores válidos de cada filtro (o marca el texto libre), no el esquema. | gerente, closer, paid trafficker, customer success (solo la familia `leads`), consulta (`tablero` y `leads`) |
| `bandeja` | Bandeja de pendientes | Para ver el trabajo operativo pendiente del día; pagina por sección (`seccion` y `pagina`, 50 por página o `tamano_de_pagina`; sin sección, 10 filas de cada una y los totales). `motivo` y `antiguedad_maxima` recortan atención antes de contar; dentro de cada motivo va primero lo que lleva más días sin actividad. La sección `formularios_abandonados` (antes `perdidos`) son personas High que llegaron al Calendly sin terminar el formulario, no deals en Cierre Perdido | gerente, closer |
| `cartera_vencida` | Cartera vencida | Para saber quién tiene saldos vencidos, paginado, con `saldo_vencido_total` de todas las páginas por moneda. Muestra toda la cartera del programa, como Students; el `enlace` al deal es null si quien consulta no lo abre (el de otro closer, o Customer Success) | gerente, closer, customer success |
| `students` | Students | Para listar los estudiantes de un programa (una fila por línea vendida, con el id del deal) con los filtros de la pantalla Students: ciclo, SKU, onboarding hecho o pendiente, búsqueda y orden (también por primer o último pago); montos en USD, paginado. Cada fila trae `primer_pago`, `ultimo_pago` y, si está vencida, si la fecha límite es la del deal o la heredada (`fecha_definida_en_el_deal`) | gerente, closer, customer success (`veStudents`) |
| `horas_disponibles` | Horas disponibles | Para ver las horas libres de Calendly para agendar la llamada de un deal (la agenda del closer dueño o el round robin), hasta siete días en hora de Bogotá, antes de `agendar_llamada` o `reagendar_llamada`; no reserva nada Trae `aviso` cuando el rango empieza antes de hoy (las horas pasadas no se ofrecen) o ya pasó entero. | quien trabaja leads (`trabajaLeads`: closer, y gerente/developer que operan como closer) |
| `estado_de_integraciones` | Estado de integraciones | Para saber si las conexiones de un programa (Dapta, Typeform, Calendly, Meta, Meta CAPI, Hotmart) y sus fuentes de leads están bien, con el mismo estado de la pantalla Programa, y qué cuenta y eventos de Calendly tiene una persona (`eventos_de`). Con `probar`, consulta ahora a cada proveedor y lee los encabezados de cada hoja. Quien no administra solo recibe su propia cuenta de Calendly | gerente, developer (todo el programa); quien trabaja leads (su cuenta) |
| `pauta_roas` | ROAS de pauta | Para evaluar pauta en total o listar propósitos de campaña, campañas, conjuntos, anuncios, canales o cuentas con su ROAS (sin `id` lista el nivel, por gasto o por ROAS; cada fila de conjunto o anuncio dice su `campana` y, el anuncio, su `conjunto`). Ventas y vendido son de la cohorte de registro; `conciliacion` las compara con las ventas del periodo por fecha (`de_la_cohorte_vendidas_despues_del_periodo` cierra la cuenta con las ventas de la cohorte). Las agendas pendientes son citas de días posteriores a hoy. Las citas de hoy maduran con el mismo reloj que la tabla semanal de Pauta (`cierreDelDiaDeBogota`); la tarjeta y el árbol de ROAS del Hub, `roas_proy` y el CSV aún usan la hora real Con nivel canal el gasto y el ROAS vienen sin dato: Meta da el gasto por anuncio, no por canal. Con nivel `proposito` las filas Agenda, Lanzamiento, Otro, Sin clasificar y Sin campaña (`GRUPOS_DE_PROPOSITO`) suman el total; un lanzamiento con gasto y cero registros en el CRM trae el ROAS en null con su `motivo`, que también llega en cada fila del desglose. | gerente, paid trafficker |
| `origen_del_programa` | Origen del programa | Para entender de dónde llegaron los registros; todo canal trae `porcentaje_del_total` `porcentaje_de_agendadas` es agendadas ÷ envíos del mismo origen; solo cuenta envíos completos. | gerente, paid trafficker |
| `mis_cifras` | Mis cifras | Para que quien trabaja leads vea sus propias cifras del periodo (las de Mi espacio › Métricas), con `criterio_de_closer`; `pendientes_de_resultado` cuenta personas; con `comparar: anterior`, el mismo tramo del periodo anterior. La comisión trae variable, fijo y total. La base de cada tasa cuenta deals, no citas | quien trabaja leads (closer, y gerente/developer) |
| `comision_por_linea` | Comisión por línea | Para saber de dónde sale una comisión (ADR 0165): por closer, el total, la parte variable y el fijo (USD dentro del total, COP aparte), y por cada línea que movió caja en el periodo su SKU, ciclo, recaudado, % y comisión, o `motivo_sin_comision`; una cuota de una venta anterior aparece en el mes en que entró. La misma lectura que Hub › Dinero › Comisión por closer. Quien trabaja leads recibe solo sus deals, por su id, como en Mi espacio › Métricas › Comisión. Pagina los deals (`pagina`, 50 por página o `tamano_de_pagina`, con `total_de_deals` y `hay_otra_pagina`); la comisión de cada closer siempre suma todos sus deals | gerente, developer (`auditaComision`): todos los closers; quien trabaja leads (`trabajaLeads`): solo la suya |
| `contenido_de_media` | Contenido de media | Para ver las piezas de contenido de un programa (estado, si están atrasadas, links de crudo y editado, y por cada red su link de seguimiento y su video publicado) filtradas por estado, atrasadas o mes, y los creadores con sus links fijos: la pantalla Media, solo lectura | media, gerente, developer (`trabajaContenido`) |
| `preparar_accion` | Preparar una acción | Para revisar antes y después, permisos y requisitos sin cambiar el negocio; un objetivo en `argumentos`, varios en `lote` o `seleccion` | quien tenga scope de escritura y no sea de solo lectura; la acción decide el rol |
| `confirmar_cambio` | Confirmar un cambio | Para aplicar una vista previa vigente una sola vez, solo tras el sí explícito; si se pierde la respuesta, se repite igual | quien tenga scope de escritura, no sea de solo lectura y no esté suplantando |

**Las acciones no se listan aquí.** `capacidades` las entrega según el rol, con cuándo usarlas, sus argumentos, un ejemplo y si se
deshacen (`se_deshace`); salen del registro `ACCIONES`. Qué hace cada una está en su archivo de `lib/mcp/acciones/`.

Lo que sorprende al mantenerlas:
- **Una reserva de Calendly no se cancela si la transacción falla después.** El webhook de Calendly la registra de todos modos y es
  la fuente de verdad de las citas. La fila dice que la cita sí quedó y el deal recibe una nota (`avisandoReservaSinRegistrar` en
  `lib/deals/agendar-llamada.ts`).
- **Los demás efectos externos corren después del commit de su fila** (`diferido`): cancelar en Calendly y leer la grabación en
  Grain, o reprocesar un envío. Si la fila falla, no salen. Si falla la cancelación, la escritura no se revierte: la fila trae un aviso y el deal, una nota.
- **`deshacer_evento` deshace también lo que se hizo en la app.** El `evento_id` sale de la `bitacora` de `ficha_de_deal` o de lo
  que devolvió `confirmar_cambio`. La vista previa ensaya el cambio completo y lo revierte: dice la etapa y el saldo que quedan, y
  si no se puede, la misma razón que daría al confirmar. Deshacer Agendado → Atendido devuelve también la llamada que el
  movimiento marcó como realizada (`devolverLlamadaDadaPorAtendida` en `lib/deshacer/deshacer.ts`), con su propia reversión,
  si la llamada no cambió después; si cambió, queda como está y la fila lo avisa.
- **`anular_llamada` de la única cita de un Agendado le pone Re-agenda** (el sistema, PR1), y el deal cae en «Re-agenda sin
  fecha» de la bandeja; con otra cita en pie no cambia nada. Deshacer la anulación quita esa Re-agenda (`lib/deshacer/reagenda.ts`). La vista previa lo avisa antes de confirmar.
- **`anular_llamada` acepta una cita de Calendly con deal, y `anular_llamada` y `anular_deal` preguntan por su reserva**
  (ADR 0096 punto 6b, ticket 546): `cancelar_en_calendly` es verdadero por defecto y en un lote va en los argumentos comunes,
  así se responde una vez. La vista previa nombra cada reserva futura con su fecha y avisa del correo de Calendly al lead; con
  «no», avisa que la reserva sigue viva. La cancelación corre después de guardar (`diferido`, `lib/mcp/acciones/reservas-al-anular.ts`);
  si falla, la anulación queda y el deal recibe la nota para reintentar. Una cita pasada no llama a Calendly. La cita anulada
  conserva su huella: el webhook repetido (creada o cancelada) y la reconciliación no la crean, no la tocan ni mueven el deal.
  Riesgo conocido, el mismo de `marcar_fallida`: si el proceso muere entre el commit y el `diferido`, la reserva sigue viva sin nota.
- **`corregir_persona` cambia nombre, correo, teléfono y cédula en un paso** (`lib/leads/corregir-persona.ts`, ticket 546), desde
  el MCP y desde la ficha de la persona. El correo y el teléfono nuevos quedan principales y los anteriores, contactos no
  principales de la misma persona (la ingesta y Calendly los siguen reconociendo). Se rechaza si el valor nuevo ya es de otra
  persona del programa y dice de quién. El deal, sus llamadas, el envío y el origen no cambian. Puede quien administra o quien
  trabaja un deal vigente de la persona. Una fila de `change_log` por campo con una `operacion_id`: ese es su `evento_id`, y se
  deshace con `deshacer_correccion_de_persona` (no con `deshacer_evento`, que es de deals), que rechaza si un campo cambió después.
  Un nombre corregido a mano solo lo reemplaza un envío posterior hecho con el correo principal (`actualizarResumenes`).
- **`fijar_comision_de_closer` fija lo que gana un closer en un programa desde un mes** (`fijarReglaDeComision`, ADR 0165; la misma
  función de Programa › Equipo): un % de lo recaudado, un fijo mensual en USD o COP, o los dos. Solo `configuraPrograma`. La vista previa
  dice la regla y la comisión antes y después, si toca meses ya cerrados y si otra regla empieza más adelante. No se deshace con un
  evento: se fija otra vez la anterior desde el mismo mes. El % ya no es del SKU; `crear_sku` y `editar_sku` llevan `paga_comision`.
- **La vista previa de `mover_etapa` avisa cuando el movimiento no se podrá deshacer** (por ejemplo Agendado → Cierre perdido): la
  misma regla que usa el deshacer (`puedeVolverALaEtapa`, `lib/deals/etapas.ts`).
- **Las vistas previas de líneas y cierre nombran el dinero propio de la acción (ticket 559).** `asignar_sku` sin valor dice el precio de
  lista aplicado; `anular_linea` y `cambiar_sku` dan la cantidad y la suma (con moneda) de los abonos vigentes de la línea, y
  `cambiar_sku` el valor de la línea frente al precio de lista del SKU nuevo; `mover_etapa` a Cierre perdido con abonos dice cuánto
  se cobró y que cuenta en «Cierre perdido con pagos»; `desactivar_sku` y `desactivar_valor_de_catalogo` dicen cuántos registros
  lo usan, y `desactivar_valor_de_catalogo` o `borrar_valor_de_catalogo` de un motivo rechazan en la vista previa si es el único activo de una lista que una flecha exige; `descartar_llamada_suelta` avisa que una cita futura sigue viva en Calendly. `cambiar_plataforma_de_abono` trae también el
  nombre de la plataforma en `antes` y `despues`. `capacidades` publica `como_revertir` en las acciones de configuración que no se
  deshacen con un evento, y una selección con un SELECT mal escrito responde en español (columna que no existe, valor inválido),
  nunca con el error crudo de la base.
- **`preparar_accion` y `confirmar_cambio` solo llegan al rol que tiene alguna acción** (Media no las recibe): `puede` usa el mismo
  filtro de acciones que el error «Acciones disponibles».
- **Una acción no se ofrece a un rol que su función de `lib/` siempre rechaza.** Registrar plata, reclamar y marcar llamadas exigen
  `trabajaLeads` en `lib/deals` (`registrarAbono`, `cambiarPlataformaDeAbono`, `reclamarDeal`, `reclamarDealsPorSettear` y las de
  `lib/deals/llamadas.ts`), así que `registrar_abono`, `cambiar_plataforma_de_abono`, `reclamar_deal`, `reclamar_todos_por_settear`,
  `completar_agendada`, `pegar_grain`, `marcar_confirmacion`, `corregir_resultado`, `marcar_show` y `marcar_fallida` declaran
  `puede: trabajaLeadsEnMcp`: el gerente que no opera como closer no las ve, como en la pantalla.
- **Devoluciones (ticket 242): `registrar_devolucion` y `anular_devolucion`.** Una devolución es plata que entró y después salió; no es
  `anular_abono`, que dice «esto nunca pasó». El abono sigue vigente, la caja del mes del pago no cambia y la devolución resta en su
  propia fecha. Las dos llaman `registrarDevolucion` y `anularDevolucion` de `lib/deals/devoluciones.ts` y declaran
  `puede: registraDevolucionesEnMcp` (quien administra o trabaja leads; el deal lo decide `puedeRegistrarDevolucion`, que repite la
  pregunta completa). `monto` es el USD devuelto y no supera lo abonado neto de la línea; `monto_cop` son los pesos del comprobante y
  no se suman; `comprobante_url` es obligatorio (sin enlace, se registra en la app con el archivo). La vista previa dice si la
  devolución es **total** o **parcial** con las mismas funciones puras de la pantalla (`esDevolucionTotal`, `devolucionCierraElDeal`):
  una total de un deal en Ganado lo pasa a Cierre perdido, saca la venta de todos los periodos (la comisión resta en la fecha de la devolución) y exige
  `motivo_de_perdida_id` (un motivo de pérdida del catálogo de motivos, por `consultar_datos`); sin él la fila no se puede aplicar.
  Una parcial no mueve el deal. Anular una devolución total no reabre el deal (reabrir es una decisión con su flecha). Ninguna se
  deshace con `deshacer_evento` (la tabla no está en el registro de deshacer): `capacidades` publica `como_revertir`.
  `ficha_de_deal` lista `devoluciones` (con `devolucion_id`, comprobante y anulación) junto a `abonos`; su `abonado` y el `recaudado`
  de cada línea ya son netos y `devuelto` trae lo devuelto. `fraseDeAbonos` lo dice aparte («2 abonos por USD 300,00; devuelto USD 100,00»).
- **La vista previa de `reclamar_todos_por_settear` no ensaya deal por deal**: pregunta la reja (`exigirQuePuedeReclamarTodos`) y cuenta los candidatos de
  `dealsPorSettearSinDueno` con las mismas consultas sin importar cuántos sean; `saltados` es 0 hasta que una carrera lo cambie al confirmar.
- **Una anulación que no se puede aplicar no ofrece deshacerla**: el aviso de deshacer de `anular_deal`, `anular_abono` y
  `anular_llamada` sale solo si el ensayo pasó.
- **`crear_persona` y `crear_deal` con persona nueva siguen la regla de teléfono de la ingesta**, la misma del alta a mano de la
  app (`crearPersonaManual`): se guarda en dígitos y menos de 7 dígitos se rechaza (`DIGITOS_MINIMOS_TELEFONO`).
- **`agregar_valor_de_catalogo` en un catálogo global (Motivos) no nombra un programa**: el resumen dice que lo comparten todos.
- **Deshacer una anulación le pregunta a Calendly antes de abrir la transacción** (`leerAfuera`), porque adentro no hay red. Si la
  reserva ya no está o Calendly no responde, el registro vuelve igual y la fila trae el aviso (`avisos` de lo que devuelve `aplicar`).
- **Toda acción con lote lo recibe en `preparar_accion`, sin reescribirse** (ADR 0119 puntos 10, 12 y 13). Exactamente uno de:
  `argumentos` (un objetivo), `lote` (una lista de argumentos) o `seleccion` (un SELECT y los argumentos comunes). Ejemplos:
  `{ "accion": "reclamar_deal", "lote": [{ "deal_id": "…" }, { "deal_id": "…" }] }` y
  `{ "accion": "reasignar_deal", "seleccion": { "sql": "SELECT id AS deal_id FROM mcp_tablas.deals WHERE …", "argumentos": { "id_del_usuario": "…" } } }`.
  - La selección corre por `consultar_datos` (`filasDeLaSeleccion` en `lib/mcp/lotes.ts`): su validación, la conexión de solo
    lectura y lo que el rol ve del programa de la acción. Cada columna se pone sobre los argumentos comunes, así que su nombre es
    un argumento (`SELECT id AS deal_id`); una columna que la acción no tiene falla con el esquema esperado. Un argumento objeto
    o lista llega como texto JSON y se lee antes del esquema (`leerColumnasJson`): `mover_etapa` va con
    `SELECT json_build_array(json_build_object('deal_id', id, 'a', 'calificado')) AS movimientos`. Si no es JSON, la fila queda inválida.
  - Cada fila se valida con el esquema de la acción: la inválida queda en `invalidas` con su posición y razón, y las demás
    siguen, salvo que ninguna sirva. Un registro repetido se rechaza al preparar: aplicar la primera fila cambia la huella de la
    segunda. Una acción cuya huella cubre más que su objetivo lo declara con `llaveDeRepetido` al ubicarlo: dos contactos de la
    misma persona no van en un lote de `separar_contacto`, que mueve los envíos de esa persona. Un objetivo de la cohorte es su cohorte, métrica y área (`idDeObjetivo`), con su propia huella: varias métricas
    de la misma cohorte van en un lote. El lote se guarda como `{ lote, invalidas }` en `mcp_vistas_previas.argumentos`, y confirmar deriva de ahí los mismos
    objetivos; un objetivo solo se guarda como siempre.
  - Tope: 100 filas por acción (`TOPE_DE_LOTE_POR_ACCION`); pasarse responde «divídelo en tandas». Toda acción declara `lote`:
    su tope, o por qué va de a una (agendar y reagendar, que escogen la hora de cada cita, y las que tienen al programa como
    objetivo). El recorrido de `ACCIONES` en `tests/mcp-acciones.test.ts` lo vigila.
  - Preparar para a los 45 s (`CORTE_DE_LA_PREPARACION_MS`) sin guardar nada: el error dice la tanda que cabe, el 80 % de las filas
    que alcanzó a revisar.
  - La vista previa de un lote resume: cuántas se aplican, cuántas no y por qué, los cambios agrupados, los avisos y las primeras 20
    filas; lo que anula, descarta o borra, y el deshacer (`listaTodas`), nombra todas. `filas` va completo en la salida estructurada.
  - `confirmar_cambio` sigue con una transacción por fila y para a los 50 s (`CORTE_DE_LA_CONFIRMACION_MS`): las filas que
    quedaron se anotan como no aplicadas, repetir la confirmación las informa y ninguna se aplica después.
  - `deshacer_evento` con solo `vista_previa_id` deshace las filas aplicadas de esa vista previa, de la última a la primera, cada una
    en su transacción y con su propia vista previa. Solo las de la misma persona, por cualquier conexión
    (`leerVistaPreviaConfirmadaDelUsuario`), y del mismo programa; confirmar sigue exigiendo el mismo token. Cada fila se ensaya y,
    en la misma transacción, `exigirSinCambioPosterior` mira todo registro y campo que la reversión escribió (las citas que vuelven
    con el dueño incluidas) y, si el evento es un movimiento, la etapa: si otra operación lo cambió después del evento, la fila se
    informa con qué y cuándo, y no se aplica. Los campos que el sistema escribe de paso no cuentan.
    Las vistas previas se purgan 7 días después de vencer. `capacidades` dice de cada acción si va en lote y hasta cuántas filas.
  - Con el lote, el reclamo por CSV y la confirmación masiva de citas quedan cubiertos por `reclamar_deal` y `marcar_confirmacion`.
- **`anular_linea` y `quitar_linea` sobre una cortesía le quitan la marca y la sacan de Completo; deshacer esa anulación la devuelve si mientras tanto el deal no se perdió, no pasó a A futuro y no recibió pagos ni otra línea, y `cambiar_sku` se rechaza en una cortesía** (`lib/deals/cambios-de-linea.ts`, ADR 0117).
  Quitar o devolver la marca así es de quien administra (`esAdministrador`, como `marcar_cortesia`): a un closer se le rechaza con 403.
- **Reglas de escritura de las líneas (`lib/deals/lineas.ts`, también de la ficha):** `asignar_sku` (y `cambiar_sku`) rechaza un SKU que el deal ya
  tiene vigente, salvo con `confirmar_repetido: true` (varios cupos del mismo SKU, ADR 0137): el pago extra de una sola persona se registra como sobrepago de esa línea. `asignar_sku` y `editar_valor_linea` rechazan el valor 0: una venta sin
  cobro es `marcar_cortesia`. `editar_valor_linea` con un valor por debajo de lo ya abonado pide `confirmar_sobrepago: true` y la razón nombra el
  exceso en USD. `marcar_fallida` y `mover_etapa` validan el motivo contra la lista que pide la flecha y la razón lista los motivos válidos.
  `marcar_fallida` deja Re-agenda solo en Agendado y Atendido; en las demás etapas guarda el resultado sin tocar el deal, y solo si la llamada sigue agendada.
  `marcar_show`, `pegar_grain` y `corregir_resultado` valen en cualquier etapa; un deal que ya pasó de Atendido, o está cerrado, no se mueve.
  **Una cita de Fluxi se mueve y se cancela en Fluxi (592):** `reagendar_llamada`, `completar_agendada`, y `marcar_fallida` o `corregir_resultado` hacia cancelada se
  rechazan y la razón lo dice (cancelada sí se acepta si Fluxi ya la canceló); marcarla como realizada o no show sigue igual. `anular_llamada` la acepta y avisa que sigue viva en Fluxi. `crear_deal_desde_suelta` recibe
  `correo` solo si la cita llegó sin uno. El enlace de una llamada sale como `enlace_de_la_cita`.
  `editar_programa` con `exige_cedula` enciende el aviso de cédula faltante del programa (aviso a Customer Success y
  `cedula_falta` en `students`); no bloquea pagos ni etapas.
  `editar_programa` con `identificador_fluxi` guarda el `rule_key` con que Fluxi marca los avisos del programa (`null` lo quita); rechaza el de otro programa. Guardarlo no aplica avisos.
  `editar_programa` rechaza el nombre de otro programa (sin distinguir mayúsculas) y `guardar_objetivo` no deja una métrica en porcentaje sobre 100.
  Una acción que no cambiaría nada se rechaza con «no cambia nada» y no es aplicable: `marcar_confirmacion` (ya confirmada o con resultado), `marcar_fallida` con el resultado
  que la llamada ya tiene, `editar_sku`, `editar_fuente`, `editar_plantilla_del_lead`, activar o desactivar un programa o una fuente, `marcar_fuente_principal`, `guardar_reporte`, `guardar_cierre_de_ventas`, las siete de plataformas y enlaces de pago, las de cuentas de Meta, las cuatro de Calendly, `editar_notas_de_cohorte`, `marcar_setter_por_defecto`, y activar o desactivar un valor de catálogo en el estado que ya tiene. `copiar_objetivos`
  con origen y destino iguales dice que son la misma cohorte. Los argumentos de ejemplo de `capacidades` llevan el prefijo «(ejemplo)» y se rechazan si llegan tal cual; en un lote,
  un aviso repetido se cuenta con «(N filas)» en vez de colapsarse. `crear_sku` de una cohorte nueva declara `objetivos_heredados` y los nombra en el resumen.
- **Dónde se consultan las citas de Fluxi (592):** cuentan en `resumen_del_hub`, `consultar_metrica` y `consultar_hechos` como cualquier otra, sin un filtro propio. La ficha del deal
  dice el `origen` de cada llamada (`fluxi`) y las que no tienen deal salen en `bandeja`. Para contarlas o listarlas aparte: `consultar_datos` sobre `mcp_tablas.calls` con
  `origen = 'fluxi'`. El filtro de canal es otra cosa: el del formulario que abrió el deal. Quien entró por Fluxi sin llenar uno sale en `sin_envio_origen`.
- **Un valor de filtro que no existe en el programa falla con sus opciones**, nunca filtra a cero ni a «todo»: cohorte y SKU en
  todas las herramientas que los reciben (`students` y `cartera_vencida` incluidas), canal, calidad y valor en `tablero_de_deals`
  (las opciones de sus selectores), canal, fuente, medio y campaña en `consultar_metrica`, canal en `resumen_del_hub` (`resolverCanalDelHub`, los canales de los deals más los dos grupos sin origen), y las dimensiones de valor abierto de
  `consultar_hechos` (`DIMENSIONES_DE_VALOR_ABIERTO`, buscadas en toda la historia del programa). Todo pasa por
  `resolverCatalogo` en `lib/queries/resolver-filtros.ts`: acepta id, nombre exacto sin tildes o una parte única del nombre.
  `plataforma`, `objeto_de_pauta` y `cuenta_meta` se piden por su nombre (el id también) y el error ofrece nombres, no uuids. Los
  nombres del error van sin repetir y hasta 30 (`y N más`); `objeto_de_pauta` ofrece solo los objetos con gasto, los únicos a los que
  el filtro llega. Varios valores de `dueno` o `registrado_por` leen las opciones una vez, no una por valor.
  Las dimensiones de enum cerrado de `consultar_hechos` (`area`, `tipo`, `etapa`, `hora`, `tiene_envio`, `ocurrio`, `resultado`, `grupo_de_cierre`, `moneda`) se
  validan contra `valoresDeDimensiones` de `lib/queries/hechos/registro.ts`, la lista del código y no los datos: una etapa válida
  sin filas responde 0 y una que no existe falla con la lista. `registrado_por` pasa por la misma resolución que `dueno`.
- **`consultar_metrica` acepta el closer por nombre** (entre las opciones del selector de closer del Hub para ese periodo, como
  `resumen_del_hub`: un closer sin filas responde 0, no «no existe») o por el código de su desglose; el código es el que viaja en el
  enlace de la lista del Hub. `filtros_aplicados` dice a qué se resolvió el closer y cada filtro de origen, también una coincidencia
  parcial («car» → el closer completo), con el `criterio_de_closer` de la métrica. `resumen` trae `sobrepago` junto a recaudado y
  por cobrar; el paso «comparar con el periodo anterior» de un mes completo propone el mes anterior entero. Quien no ve el selector de closer en la app (`veTableroDelPrograma`) y pide uno que no existe
  recibe el error sin lista de opciones.
- **Un deal que la persona no abre responde igual que uno que no existe**, también en `horas_disponibles`, antes de leer Calendly
  (`exigirDealQueAbre`). Una página pasada del final en `contenido_de_media` vuelve vacía con la última página, no la 1.
- **`estado_de_integraciones` prueba sin guardar el resultado** (`comprobarIntegracionGuardada`): el botón «Probar» de la app corre la
  misma prueba y además escribe su fecha, así que una prueba por el MCP no cambia «Probada el». Hotmart y Meta CAPI salen
  `sin_prueba` con su prueba real (`pruebaRealDe`), porque pasar la consulta no demuestra que sirvan. Todo error de un proveedor pasa
  por `ocultarSecreto` antes de salir de `lib/`: algunos devuelven el token, entero o recortado.
- **Las entregas de los formularios (`entregas_webhook`) y el error de un envío (`sobres_crudos`) van por `consultar_datos`**, para
  quien abre Salud: la gerencia sin alcance limitado y el developer (`lectura: "salud"`). Salen las de sus programas activos y las que
  no llegaron a ninguno, como en la pantalla. El `cuerpo` del envío solo llega al developer. Los avisos de Fluxi (`origen = 'fluxi'`) no
  tienen programa: quien tiene alcance limitado no los ve, y `reprocesar_envio` no los cubre porque toda acción nombra un programa. El que falló se reprocesa en la app (Ajustes › Conexión de formularios). `resumen_pendiente_de` dice qué conversación tiene un resumen sin deal todavía.
- **Un programa y una fuente nacen inactivos** (`crear_programa`, `crear_fuente`): las mismas reglas de la app dicen qué falta al
  activarlos. El secreto de un formulario no entra ni sale por el MCP: la respuesta de `crear_fuente` trae el enlace a la app y de
  la fuente solo se dice si está configurado. Activar una hoja, o editarla activa, la prueba en Google al preparar y al confirmar.
- **`crear_programa` se pide desde un programa que ya existe**: `preparar_accion` siempre nombra uno; el nombrado no cambia.
- **`editar_plantilla_del_lead` y el `mapeo_columnas` de una fuente reemplazan la lista entera**, como en la app: la vista previa
  nombra cada campo que cambia o se quita. En `editar_fuente`, lo demás que no se manda se conserva. A diferencia de la app, un
  campo que la ingesta no lee se rechaza con la lista de los válidos (`CAMPOS_DEL_MAPEO`, derivada de lo que leen la hoja y el webhook).
- **`reprocesar_envio` corre después del commit** (`diferido`), porque puede cancelar una cita en Calendly: la vista previa no lo
  ensaya, dice qué puede pasar, y el aviso de la fila dice cómo terminó. Cada envío se reprocesa una vez, también
  si la app y el MCP lo piden a la vez: `reprocesarSobre`, la función de los dos caminos, lo reclama antes de procesar.
- **`guardar_reporte` y `guardar_cierre_de_ventas` solo guardan la configuración**: no mandan nada; Juanito la lee cuando consulta al
  CRM. Van de a un programa, cambian solo lo que se manda, y la vista previa trae el grupo completo (o dice que cae al de alertas
  de Retia), qué se manda, a qué horas y si queda encendido. El CRM solo valida la forma del id del grupo.
- **Las cuentas de Meta van de a una** (`lib/mcp/acciones/cuentas-meta.ts`): `vincular_cuenta_meta`, `activar_cuenta_meta`,
  `desactivar_cuenta_meta` y `sincronizar_meta`, con las funciones y los roles de la pantalla. El token no entra ni sale.
  - Vincular le pregunta a Meta qué cuentas ve el token, una vez al preparar y otra al confirmar (`leerAfuera`), sin transacción. Si
    el número no sirve, la vista previa lista las que están sin vincular y marca las de una moneda que el CRM no admite. Una cuenta es de un solo programa: la de otro se
    rechaza diciendo cuál, y no se desvincula ni se mueve.
  - Desactivar conserva el gasto sincronizado; deja de leerse y de vigilarse. Al reactivar, la sincronización solo trae los
    últimos 7 días.
  - `sincronizar_meta` no se ensaya: la vista previa no llama a Meta. Corre después del commit (`diferido`) y el aviso de la
    fila dice cómo terminó. Repetir la confirmación no sincroniza otra vez. La ruta se corta a los 60 s: si no alcanza, la
    repetición responde que arrancó sin saberse cómo terminó, y la corrida cortada libera el candado a los 15 minutos.
  - La prueba de la API de conversiones no se expone: Meta no descarta los eventos con `test_event_code`, los usa para medir y
    segmentar (documentación de Conversions API, «Test Events Tool»).
- **Calendly se configura de a una persona o un programa** (`lib/mcp/acciones/calendly.ts`): `asignar_cuenta_de_calendly`,
  `asignar_evento_de_calendly`, `cambiar_cuenta_adicional_de_calendly` y `configurar_reparto_de_turnos`, con las funciones de la
  pantalla. Nada cambia en Calendly y el token no entra ni sale: conectarlo se queda en la app.
  - Las dos primeras son también de quien trabaja leads, solo para lo suyo: lo de otra persona responde como si no existiera. Las
    otras dos son de quien administra. El permiso de la cuenta es `exigirMembresiaParaCuenta` y el del evento,
    `exigirMembresiaConfigurable`, los mismos de la app.
  - Calendly se consulta sin transacción: al preparar, antes de ensayar; al confirmar, en `leerAfuera`. La escritura recibe lo
    leído y no usa la red. Buscar el evento personal de una cuenta recién vinculada corre después del commit (`diferido`): si
    falla, la cuenta queda y el aviso manda a elegirlo.
  - Vincular una cuenta también mueve citas y deals: las que no tenían closer y, si era de otra persona, las futuras. La vista
    previa dice cuántas, y la huella las cubre, así que una cita nueva de esa cuenta rechaza la confirmación. Devolver la cuenta no
    devuelve las que no tenían closer.
  - La vista previa del reparto dice a quiénes les toca antes y después, y qué anfitrión no tiene persona en el CRM. Quiénes entran
    se decide en Calendly. `editar_programa` ya no cambia ese enlace: lo guardaba sin su evento y el CRM seguía repartiendo con el anterior.
- **Las plataformas y los enlaces de pago van de a uno y siempre dentro de un programa** (`lib/mcp/acciones/pagos.ts`). La vista
  previa trae la URL completa, su dominio aparte, el monto con su moneda, el SKU, la plataforma y si lo ven los closers; al
  reemplazar o desactivar, qué enlace deja de mostrarse y qué queda. La URL no pasa por `ocultarSecreto` aunque lleve un código: es
  lo que se le manda al cliente y los closers ya la ven entera en Recursos. `monto` es texto con punto decimal («1.200» se rechaza)
  y `moneda` es obligatoria: el valor por defecto de la app no aplica aquí. Un nombre de enlace repetido pide el id.
  - La huella (`huellaDePagos`) cubre los enlaces vigentes, las plataformas y los SKUs del programa: un cambio en cualquiera
    rechaza la confirmación, y dos vistas previas iguales no crean dos enlaces.
  - `crear_plataforma` es de quien opera, porque la app la ofrece al registrar un abono; vincula la que ya existe en vez de
    duplicarla. Las otras seis son de quien configura el programa: el closer no abre esa pestaña. Desvincular no desactiva los
    enlaces de la plataforma ni toca sus abonos, y la vista previa lo dice.
  - Dos enlaces vivos de Hotmart con la misma oferta (`off=`) deben vender el mismo SKU: la compra se reconoce solo por la oferta.
    Crear, reemplazar y asignar SKU lo rechazan, en la app y aquí; para cambiar el SKU se retira uno, se cambia el otro y se crea de
    nuevo el retirado. Un enlace ya reemplazado o retirado no se cambia.
  - El CRM no apaga un enlace en PayPal ni en Hotmart: el aviso pide desactivarlo también allá. Renombrar, desactivar o borrar una
    plataforma se hace en la app.
- **`mover_etapa` corrige y escribe motivos como la ficha.** Con `correccion` va a cualquier etapa de `destinos_de_correccion` por
  `deshacerEtapa`, igual que «Corregir»; no devuelve `evento_id` porque una corrección no se deshace. `motivo_libre` crea el motivo con
  `resolverMotivoLibre`, la excepción nombrada que deja a un closer agregar opciones al catálogo.
- **`registrar_abono` cuenta en USD y guarda los pesos del comprobante.** `monto` es el USD con el que cuenta el abono; si el cliente
  pagó en pesos, `monto_cop` (solo dígitos) son los del comprobante, y `ficha_de_deal` los devuelve en `abonos[].monto_cop`. Los pesos entre
  los USD deben dar de 1.000 a 10.000 por dólar (la misma reja de la app, `lib/abonos/cobro-en-cop.ts`); no se convierten solos.
  `cedula` (opcional) se guarda con el abono solo si la persona no tiene, igual que en el formulario; la vista previa dice si se
  guarda o no. Deshacer el abono no la borra: se corrige con `corregir_persona` (ADR 0161).
- **`comprobante_url` es obligatorio solo en el `registrar_abono` del MCP.** Sin enlace, el abono se registra en la app, donde se
  adjunta el archivo y se revisa antes de mover el deal. La regla de la app no cambia.
- **Todo enlace que se guarda y se pinta (`link_reunion`, `link_calendly`, `link_grain`, `comprobante_url`, recursos, enlaces de pago)
  entra solo con `https://`**, con el mismo esquema que la app (`esquemaUrlHttps` de `lib/enlaces/guardados.ts`): hasta 2000
  caracteres, sin caracteres de control y sin usuario ni clave. Uno ya guardado con otro esquema se muestra sin `href` (`hrefSeguro`). `link_grain` no exige el dominio de Grain: el ticket 058 decidió no rechazar otras grabadoras.

## 4. Contrato de herramientas (qué se exige y de dónde sale)

Estas reglas se aplican a **toda** herramienta nueva o modificada. Las marcadas con 🔒 las hace cumplir un guardián (§6); las demás
se revisan a mano.

**Identidad y permisos**
1. 🔒 **Cada herramienta declara `puede(contexto)` con una función de `lib/auth/roles.ts`.** Nunca `rol === "..."` ni
   `session.user.rol`. Si ninguna función encaja, la pregunta nueva se agrega en `roles.ts`. *(ADR 0025.)* 🔒 Lo que se ofrece
   sale de esa misma puerta: `capacidades`, los prompts, `opciones_de_filtros` y `definiciones_de_metricas` solo ofrecen lo que el
   rol puede usar (las vistas, con el acceso que las filtra), y una acción declara el `puede` de la función de `lib/` que aplica (si esa función siempre rechaza al rol, la
   acción no aparece). Un prompt declara sus `herramientas` y las `metricas` de `consultar_metrica` que su encargo abre, y se
   publica solo a quien tiene ambas (`promptsPara` en `lib/mcp/prompts.ts`).
2. **Una herramienta no inventa una proyección por rol: reutiliza la de la pantalla** y la prueba contra ella. *(ADR 0115 N1/N2.)*
3. **El programa es una frontera.** Todo acceso pasa por los resolvedores de `lib/mcp/herramientas/programa.ts`; un programa ajeno
   responde «No existe ese programa», igual que uno inexistente. *(ADR 0119 punto 7.)* Todo parámetro `programa` acepta el slug o
   el nombre (sin importar mayúsculas ni tildes) y su descripción sale de una sola constante (`DESCRIPCION_DEL_PROGRAMA`). El slug
   se prueba primero; si no resuelve, el nombre exacto se busca solo entre los programas de ESA puerta (visible, ficha u
   operativo) para esa persona: no hay coincidencia parcial. Sin una coincidencia única, el 404 lista únicamente lo que la
   persona ve por esa puerta, así que uno ajeno y uno inexistente responden idéntico. Un rol sin la capacidad sigue recibiendo el
   404 sin lista.
4. 🔒 **`lib/mcp/` no hace SQL** salvo `token.ts`, `sesion.ts`, `bitacora.ts` y `vistas-previas.ts`, que tienen tabla propia. Los
   datos salen de `lib/queries/`. *(ADR 0119 punto 5.)*
5. Los identificadores que entran o salen son **ids opacos o códigos opacos**, nunca correos ni teléfonos en un id. *(AGENTS.md.)*

**Entrada**
6. 🔒 **Esquema zod `.strict()`**, parámetros con nombres del vocabulario único de `lib/mcp/vocabulario.ts`, y **toda cadena con tope
   de longitud** (`max`). Los alias de entrada se normalizan al nombre canónico antes de validar; `id` solo se acepta donde la
   herramienta declara a qué identificador equivale. *(Spec MCP, "Security Considerations".)*
7. 🔒 **Listas largas se paginan**, con `total`, si hay otra página y un tope por defecto, sobre la función de su pantalla (ADR 0119
   punto 15). Toda herramienta con `pagina` acepta `tamano_de_pagina` de 1 a 200 (`campoDeTamanoDePagina` de `paginacion.ts`) y
   conserva su tamaño por defecto; `total` se cuenta antes de paginar, así que una página más allá de la última sigue diciendo
   cuántos hay. `cartera_vencida`, `students` y `bandeja` arman la lista en memoria porque así lo hace su pantalla; el techo de las
   dos últimas está en sus comentarios `ponytail:` (`students.ts` y `operacion.ts`).
8. **Pocas herramientas de alto alcance:** `buscar` resuelve la búsqueda global y `consultar_hechos` las listas y conteos base; no se
   envuelve cada consulta en una herramienta nueva. *(Anthropic, "Writing tools for agents".)*

**Salida**
9. Toda respuesta trae **texto legible para una persona de negocio** y `structuredContent` con el dato. Cada monto lleva su moneda;
   "—" significa que no se puede calcular; toda tasa trae su cobertura. *(ADR 0115 N3/N5.)* `estructurado` se tipa desde el esquema
   de salida (`Herramienta<E, S>` devuelve `z.input<S>`): un null donde el esquema no lo admite no compila. Una salida que rompe su propio esquema responde «Error interno.» y guarda `INTERNO:salida_invalida:<ruta del campo>` en `mcp_llamadas.codigo_error`, sin valores. `codigo_del_responsable` de `consultar_metrica` es null para quien no ve al closer (pauta).
10. **No se devuelve la vista interna de una pantalla tal cual.** Cada herramienta traduce la consulta canónica a un objeto con
    nombres de negocio, con una descripción por campo. Las claves de cifras salen de `lib/vocabulario-metricas.ts`, y unidad y monedas
    de `lib/metricas/registro.ts`. Las etapas salen como `{clave, nombre}` y el dinero como `{valor, moneda, legible}`.
    *(ADR 0115 N4/N8.)*
11. **Cada entidad enlaza al CRM** (`lib/mcp/enlaces.ts`), para que el modelo cite y la persona verifique.
12. **Errores accionables.** Un error de negocio se devuelve como `isError: true` con un mensaje que dice qué corregir; un filtro que
    no resuelve falla con sus opciones, y **todo filtro por defecto se declara en la respuesta** (`filtros_aplicados`). 🔒 Esa
    lista se deriva de la entrada ya resuelta con `filtrosAplicadosDe` y la forma compartida `filtroAplicado`, nunca a mano: entra
    todo argumento que recorta el total (los que solo eligen qué consultar o cómo mostrarlo están en `ARGUMENTOS_QUE_NO_FILTRAN`).
    `origen` es `pedido`, `por_defecto` (con `como_quitarlo`) o `acotado_al_alcance`, cuando el alcance del rol manda sobre lo
    pedido. Un error
    interno no muestra su detalle, pero dice si algo pudo cambiar y qué hacer: en una consulta o vista previa, que no se cambió
    nada; en una confirmación, que se repita la misma (🔒 `mcp-ruta`). Dos cambios a la vez sobre las mismas filas (deadlock)
    no son falla interna: dicen que ese no se aplicó y que se prepare de nuevo (`esChoqueDeCambios`, 🔒 `mcp-acciones`). *(ADR 0119 punto 16; spec MCP, "Error Handling".)*
    🔒 **Una entrada que no cumple el esquema responde en español** (`analizarEntrada`): el campo, qué espera y un ejemplo (el
    de la acción si trae ese campo), nunca el texto de zod ni el esquema entero. Un campo con mensaje propio lo conserva y suma, si
    es corto, el fragmento del esquema de ese campo. Pasa por ahí la validación del SDK (`auditarRechazosDeEntrada`), la del
    servidor y los argumentos de cada acción, también los de cada fila de un lote. Un ZodError que lanza una acción por dentro
    (un `.parse` en `revisar` o `aplicar`) sale en el mismo español (`mensajeDeErrorDeZod`) y no como «Error interno.». Una negación por rol lista lo que el rol sí
    tiene (§3).

**Descubrimiento (que el modelo escoja bien y rápido)**
13. 🔒 **Nombre en `snake_case` ASCII, único, de 1 a 64 caracteres**, con la forma `verbo_o_sustantivo` consistente con las demás.
14. **Descripción como para una persona nueva en el equipo:** primero cuándo usarla, luego qué devuelve y qué no hace; términos
    propios explicados. Corta y sin repetir lo que dice el esquema. *(Anthropic, ídem.)*
15. 🔒 **Toda herramienta aparece en `INSTRUCCIONES_MCP`** con la pregunta que resuelve, y en la tabla de §3. Sin esto el cliente
    tarda en encontrarla, aunque el servidor responda rápido.
16. 🔒 **Título y anotaciones:** las lecturas declaran `readOnlyHint` e `idempotentHint`; `confirmar_cambio` declara ambos falsos y
    `destructiveHint` verdadero. `openWorldHint` es siempre falso. Son pistas para el cliente: **la seguridad la dan las guardas del
    servidor, nunca la anotación**. *(Spec MCP.)*
17. **La lista de herramientas es determinista y puede variar por credencial**, nunca por conexión. Mantener estable el orden de
    `HERRAMIENTAS` ayuda a la caché de prompts del cliente. *(Spec MCP, "Capabilities".)*

**Operación**
18. 🔒 **Toda llamada deja rastro sin argumentos** y hay **tope por minuto**. **También un rechazo del esquema**
    (`auditarRechazosDeEntrada` en `lib/mcp/servidor.ts`, porque el SDK valida antes del handler): queda `error` con
    `ENTRADA_INVALIDA:<campos que fallaron>`, sin valores. **Toda falla de la app guarda su causa** en `codigo_error` como
    `APP_<estado>:<causa>`, con la causa escrita como literal en el código y nunca armada con lo que escribió la persona. `sin_causa`
    es una falla que aún no la declara. Las negaciones tienen la suya: `herramienta_por_rol`, `accion_por_rol`, `en_ver_como`,
    `conexion_de_lectura`, `opciones_por_rol` y `vista_por_rol`. Los accesos OAuth duran una hora, el refresh 90 días, los tokens personales
    un año y `mcp_llamadas` conserva 90 días.
19. **No hay passthrough de tokens.** El servidor solo acepta tokens emitidos para él (`retia_mcp_…`) y nunca reenvía el del cliente a
    otro servicio. *(MCP, "Security Best Practices".)*
20. **Las escrituras entran por `preparar_accion` + `confirmar_cambio`** (ADR 0119, puntos 9 y 10). El resultado de cada fila se
    guarda en la MISMA transacción que la fila. **Ante una respuesta perdida se repite la misma confirmación**, que devuelve lo
    guardado sin aplicar nada otra vez; preparar otra sí puede duplicar, porque su huella se toma después del primer cambio. Una fila
    sin resultado dice `en_curso` mientras la primera confirmación puede seguir viva (90 s; la ruta se corta a los 60) y «no se
    aplicó» después; si la acción reserva en Calendly (`reservaEnCalendly`), pide revisar antes si la cita existe. Una falla de la
    base anota «no se aplicó» con `anotarFilaSinResultado`, cuya condición va en el mismo UPDATE: espera el COMMIT en vuelo y nunca
    tapa una fila aplicada.
    `registrar_abono` avisa además si el deal ya tiene un abono igual o con el mismo comprobante; si ese comprobante está en el deal
    de otro closer, la razón dice que existe, su etapa y su dueño, sin el nombre de la persona (decisión 2 del 561).
    `mcp_vistas_previas.argumentos` guarda los argumentos completos, notas de texto libre incluidas, y se purga 7 días después de
    vencer la vista previa (`DIAS_VISTA_PREVIA_MCP` en `lib/retencion/retencion.ts`).

## 5. Recetas

Esta es la guía única para agregar una herramienta o una acción. Lo que toda pieza necesita vive una vez en el centro del MCP
(ticket 562): una pieza nueva lo **hereda** sin escribirlo y solo **declara** lo que es suyo. Si algo de la lista de abajo se
escribe a mano dentro de una herramienta o acción, va al centro.

**Lo que hereda sin escribirlo**
- **Errores en español.** Toda entrada pasa por `analizarEntrada` (`lib/mcp/entrada-invalida.ts`): nombra el campo, qué espera y un
  ejemplo (el `ejemplo` de la acción si trae ese campo), nunca el texto de zod. Vale para herramientas, argumentos de acción y cada
  fila de un lote.
- **Negaciones con lo que sí hay.** `negacionDeHerramienta` (`herramientas/index.ts`) y `negacionDeAccion` (`herramientas/acciones.ts`)
  dicen si falta el rol o si es «Ver como», y listan lo que el rol sí tiene, sacado del registro filtrado por `puede`.
- **Visibilidad de una sola puerta.** `capacidades`, los prompts, `opciones_de_filtros` y `definiciones_de_metricas` ofrecen solo lo
  que pasa el `puede` de la pieza: la misma función que la ejecuta.
- **Periodo.** Una herramienta de cifras extiende su esquema con `camposDePeriodoMcp` (`periodo`, `desde`, `hasta`); una lista, con
  `camposDeFiltroDeFechaMcp` (`a_desde`, `a_hasta`), ambos de `herramientas/periodo.ts`. `ejecutarHerramienta` corre
  `revisarPeriodoMcp` antes de toda herramienta que tenga `periodo`: atajos, `AAAA-MM` y `custom` con sus dos fechas obligatorias.
  La herramienta nunca valida el periodo por su cuenta.
- **Paginación.** Una lista usa `campoDePagina`, `campoDeTamanoDePagina(<su tamaño por defecto>)` y `cortarPagina`
  (`herramientas/paginacion.ts`), y cuenta `total` antes de paginar.
- **`filtros_aplicados`.** El esquema usa `salidaDeFiltrosAplicados(...)` y `ejecutar` lo arma con
  `filtrosAplicadosDe(entrada, resueltos, { periodoAparte })` (`salidas/filtros-aplicados.ts`), nunca a mano. `periodoAparte: true`
  cuando la salida trae su propio `periodo`; un argumento que no filtra va en `ARGUMENTOS_QUE_NO_FILTRAN`; un filtro que el alcance
  reemplaza sale `acotado_al_alcance`. Una salida con bloques que un filtro no alcanza lo declara en `no_aplica_a` del filtro (en
  `resumen_del_hub`, `filtrosPorBloqueDelResumen` con `BLOQUES_QUE_NO_FILTRA` de `salidas/resumen.ts`), y el filtro de closer dice su
  `criterio_de_closer`, leído del `criterioDeCloser` de la ficha (`criterioDeCloserDeCifras`, `criterioDeCloserDeLista`); nunca a mano.
- **Salida tipada.** La herramienta se declara `Herramienta<typeof entrada, typeof salida>`: una salida que rompe su esquema (un null
  donde no lo admite) es error de typecheck, no «Error interno.» en producción.
- **Acciones: lote, llave y vista previa.** `preparar_accion` revisa cada fila, rechaza un lote donde dos filas repiten una llave
  de `llaveDeRepetido` (con las filas y lo que repiten), nombra el cambio de etapa, el aviso de venta y el **dinero** que cambia
  (`dinero` de la revisión: valor vendido, descuento, saldo y comisión, cada uno con su moneda, en el texto y en `dinero` de la
  fila), y pone al lado de `efecto_externo` el campo `que_hace_afuera`. Toda fila que deja el deal vendido por primera vez
  (`esPrimeraVenta`, la misma pregunta de `moverEtapa`) declara `efecto_externo` con el aviso a Customer Success y el reporte a Meta,
  la haga la acción que la haga. Una entrada con varios campos mal los nombra todos en un solo error, un monto más grande que su
  columna se rechaza al validar (`lib/db/limites-de-dinero.ts`) y un desborde numérico de la base responde en español, no «Error interno.». Un monto sin unidad en `antes` o `despues` (`saldo`,
  `comision`, `monto`...) sin `dinero` ni `moneda` al lado hace fallar la vista previa: el test dueño de la acción lo atrapa.

**Lo que declara cada pieza**
- **Su permiso:** el mismo de la función de `lib/` que llama. Si esa función exige `trabajaLeads`, la acción usa `trabajaLeadsEnMcp`;
  si exige operación, `abreOperacionMcp`. Una acción con un `puede` más ancho que su función aparece en `capacidades` y luego falla.
- **Su consulta, compartida con la pantalla:** sale de `lib/queries/` (o `lib/deals/` para escribir) y la pantalla usa la misma.
- **Su `ejemplo`, realista y sin datos reales:** aparece en los mensajes de error. Ids de la forma `00000000-0000-4000-8000-…`,
  enlaces `https://example.com/…`, nada de nombres, correos o cifras de producción.
- **Una acción, además:** `llaveDeRepetido` (el registro que cambia, con `LLAVE_DEL_DEAL`, `llaveDelObjetivo`, `llaveDelCampo` o `llaveDeComprobante` de
  `acciones/tipos.ts`, más lo que no se repite entre filas, como el comprobante de `registrar_abono` o la llamada de
  `asignar_llamada_suelta`; el objetivo repetido ya lo rechaza el lote, así que el deal solo va si es la única llave); `lote`; `creados`; `efectoExterno` y, si es verdadero, `queHaceAfuera` (y `queHaceAfuera` en la
  revisión si la fila dice algo más concreto); `dinero` en la revisión si toca valor, saldo o comisión (`dineroDelDeal` y
  `cambioDeDineroDelDeal` de `acciones/dinero-del-deal.ts` leen saldo y comisión con las funciones del Hub).
- **Un prompt** declara sus `herramientas` y las `metricas` de `consultar_metrica` que su encargo abre.

`tests/mcp-guardian.test.ts` recorre `HERRAMIENTAS` y `ACCIONES` y falla si una pieza nueva no hereda o no declara lo de arriba.

**Agregar una server action a la app:** clasifícala en `lib/mcp/cobertura.ts` como expuesta, pendiente, fuera o lectura. El guardián
falla si falta la fila o si el registro conserva una función que ya no existe. Como el tope de pendientes es 0, una capacidad nueva
entra en el mismo PR, expuesta o «fuera» con su razón (ADR 0119 punto 1).

**Agregar una herramienta de lectura**
1. Si la pregunta ya la responde una pantalla, extrae su consulta a `lib/queries/` (si no está) y úsala en las dos.
2. Define la herramienta en el archivo de su familia (`herramientas/*.ts`) con la forma de `tipos.ts`.
3. Regístrala en `HERRAMIENTAS` (`herramientas/index.ts`).
4. Agrégala a `INSTRUCCIONES_MCP` y a la tabla de §3.
5. Tests en el archivo de su familia: permiso por rol, programa ajeno, paridad con la pantalla. La entrada inválida ya la cubre el
   guardián.

Lo que los guardianes exigen y se olvida:
- **Cada campo de la salida lleva `.describe()`** en palabras de negocio, también los anidados (`mcp-contrato`).
- **Las listas esperadas de herramientas** en `tests/mcp-contrato.test.ts` y `tests/mcp-ruta.test.ts` incluyen la nueva,
  en el orden de `HERRAMIENTAS`.
- **Nombres canónicos** de `lib/vocabulario-metricas.ts` en todo texto y `describe`: "Entró a caja", nunca "Caja";
  "Envíos", nunca "Registros" (`tests/rotulos-sinonimos-guardian.test.ts`).
- **Nada de la request de Next en `lib/mcp`:** ni `rolDeVista`, ni `alcanceDeDeals(session)`, ni `cookies()` o `headers()`. Fuera de
  una request revientan. El rol efectivo es `contexto.rol`; el alcance de deals,
  `alcanceDeDealsDeRol(contexto.rol, contexto.session.user.id)`. Una función de `lib/queries` recibe el rol de quien la llama.

**Agregar una acción (escritura)**
1. Un archivo en `lib/mcp/acciones/` con el molde de `marcar-show.ts`: `revisar` ensaya con `ensayar`, `huella`,
   `aplicar` llama la MISMA función de `lib/` que la pantalla, con `{ origen: "mcp" }` (si la función no lo
   acepta, se le agrega el parámetro opcional; no se duplica la escritura).
   Una acción cuyo evento no es de un deal (la corrección de persona) declara `eventoDelResultado` (el `evento_id` sale de lo
   que devolvió `aplicar`) y `comoDeshacer` (qué acción lo deshace).
   `creados` es obligatorio: los ids que la fila abrió, para encadenar el paso siguiente (`crear_persona` → `crear_deal`), o
   `sinCreados` si solo edita, mueve o anula. La función de `lib/` devuelve el id (si no lo devolvía, se le agrega) y un tipo
   nuevo de registro se agrega a `TIPOS_DE_CREADO`.
   `detalle.resumen` nombra cada valor que se guarda, con nombres y no ids: es lo que la persona lee en
   `texto_para_la_persona` antes de confirmar. El cambio de etapa, el aviso de venta y el dinero los agrega el centro (si `antes` y
   `despues` traen `etapa`, y lo que venga en `dinero`); lo demás que la acción hace de paso (reclama el deal, abre otro, cancela
   una cita) lo dice ella. Un requisito que se cumple no repite su mensaje de falla.
   Una llamada o un abono se lee con `estadoParaAccionLlamada` o `estadoParaAccionAbono`, que no devuelven los de otro deal.
2. El esquema de entrada de la pantalla vive en `lib/deals/` y lo importan la app y el MCP; si está dentro de un
   archivo de `app/`, se mueve primero. Si ninguna lectura del MCP lista el id del objetivo, se pide por lo que la persona ve: un
   objetivo por cohorte, métrica y área; un recurso por su título; una fuente por su nombre, o por su id si dos se llaman igual.
3. El programa: `puerta` solo se declara (`"alcance"` o `"ficha"`) si la función de `lib/` ya exige ese alcance; si no, se queda la
   operativa, que es la de por defecto (ADR 0119 punto 7). Si la función pide el id del programa, el argumento es
   `programa_id: programaDelPedido`: el centro lo llena y el ejemplo no lo trae, porque ninguna herramienta devuelve ese id.
4. El deal: la visibilidad la revisa el centro (ADR 0119 punto 8) y la acción no la repite. Es visibilidad, no permiso de trabajo: un
   deal sin dueño se ve para poder reclamarlo, y quién puede trabajarlo lo decide la función de `lib/deals`. `ejemplo` usa
   `00000000-0000-4000-8000-000000000000` como `deal_id`: lo exige `tests/mcp-acciones-alcance.test.ts`, que prueba toda acción de
   deal contra el deal de otro closer.
5. Regístrala en `ACCIONES`, pásala a `expuesta` en `lib/mcp/cobertura.ts` (todas las entradas de la server action,
   también las duplicadas entre pantallas) y agrégala a la lista esperada de `tests/mcp-acciones.test.ts`.
6. Test dueño: el dueño prepara y confirma, el efecto queda y `change_log` tiene origen `mcp`. El caso de prueba
   parte de una etapa donde la regla de negocio permite la acción (p. ej. `anotar` con próximo contacto no se
   permite desde `contactado`).

**Cambiar la salida de una herramienta** (agregar, quitar o renombrar un campo de su `outputSchema`). El cliente valida
`structuredContent` contra el esquema que leyó **al conectarse**, y el servidor, que es sin estado, no avisa de un cambio. Por eso
hay dos esquemas: el servidor valida el original, `.strict()`, antes de responder (`herramienta.salida.safeParse`), y el que se
**publica** pasa por `esquemaPublicado` (`lib/mcp/esquema-publicado.ts`), que solo describe forma, tipos y descripciones.
- **No rompen a los clientes abiertos:** agregar, quitar, renombrar, volver opcional o volver nulo un campo, y agregar un valor a un
  enum o literal.
- **Lo único que rompe es cambiarle el tipo a un campo existente** (texto a número, objeto a lista). Crea un campo nuevo con otro
  nombre y conserva el viejo. Si no hay más remedio, di en el handoff que los clientes abiertos deben reconectar.
- Un cliente conectado antes del despliegue del 9-dic-2026 guarda el esquema estricto de entonces: reconecta una sola vez.
- Si un cliente rechaza una respuesta, distingue caché de desfase real: abre una conexión nueva contra `/api/mcp` (`tools/list` y
  `tools/call`) y compara las llaves del esquema con las de `structuredContent`; si coinciden, es el caché del cliente.

**Cambiar quién puede usar una herramienta:** edita la función de `lib/auth/roles.ts` que la herramienta usa (o agrega una) y su test en
`tests/roles-operacion.test.ts`. No toques la herramienta.

**Cambiar una cifra:** no se cambia aquí. La métrica vive en `docs/metricas.md` y en su función; el MCP solo la expone.

## 6. Cómo se hace cumplir

Los tests corren en el CI.
- `tests/mcp-guardian.test.ts`: cada herramienta declara permiso, entrada estricta y anotaciones, y nada de `lib/mcp` lee la request de
  Next. Toda acción declara su llave de repetido y un lote que la repite se rechaza (también la llamada suelta y el comprobante
  entre filas), toda acción con efecto externo dice qué hace afuera, y todo monto de `antes` o `despues` lleva su moneda. Recorre el registro: toda herramienta y toda acción responde una entrada inválida en español y sin el esquema, y para cada
  rol (con y sin «Opera como closer») lo que `capacidades` ofrece pasa la puerta que lo ejecuta, `consultar_metrica` abre al menos
  una lista, todo prompt publicado nombra solo herramientas y listas que el rol abre, y `opciones_de_filtros` niega la familia de
  una herramienta que el rol no tiene. También que lo heredado del centro se cumple en todas: un periodo `custom` sin fechas falla
  igual y todas aceptan `AAAA-MM`, toda herramienta que pagina acepta `tamano_de_pagina` de 1 a 200, y toda `filtros_aplicados`
  usa la forma compartida, sale de `filtrosAplicadosDe` y no deja fuera un argumento que filtra. `tests/kanban-paginado.test.ts`
  comprueba que el tablero cuenta su total también en una página vacía. `tests/mcp-lectura-vistas.test.ts` cubre el mismo guardián para las vistas de
  `definiciones_de_metricas`: cada vista del índice se puede pedir, y la que el rol no lee no aparece. «Sin SQL fuera de los cuatro archivos con tabla propia» y «sin roles a mano» los hace cumplir ESLint (`eslint.config.mjs`,
  reglas sobre `lib/mcp/**`).
- `tests/mcp-contrato.test.ts`: nombres válidos y únicos, descripción de cada herramienta y de cada campo de salida, toda herramienta en
  las instrucciones y en este documento, y toda cadena de entrada con tope.
- `tests/columnas-clasificadas.test.ts`: cada columna con acción nombra una acción de `ACCIONES` o un ticket abierto, y las secretas son las siete del ticket. Las columnas no secretas con `secret`, `hash` o `token` en el nombre son una lista escrita con su razón. Que ninguna columna quede sin clase lo hace cumplir el typecheck.
- `tests/mcp-rechazos.test.ts`: un rechazo del esquema queda en la bitácora y la persona lo recibe en español, no con el texto del SDK.
  `tests/mcp-acciones.test.ts` distingue la negación por rol (lista lo que sí hay) de la de «Ver como», y
  `tests/mcp-acciones-bandeja-y-personas.test.ts` que el gerente sin «Opera como closer» no ve las acciones que exigen `trabajaLeads`.
- `tests/mcp-ruta.test.ts`: la ruta real de punta a punta, con peticiones forjadas (token falso, revocado, inactivo, rol sin permiso,
  programa ajeno, vista ajena, entradas desmedidas, tope).
- `tests/mcp-cobertura-guardian.test.ts`: cada server action está clasificada en `lib/mcp/cobertura.ts`, ninguna fila quedó obsoleta y
  las pendientes no pasan de `TOPE_DE_PENDIENTES_DEL_MCP`, hoy 0. Una acción del MCP sin server action propia va en
  `ACCIONES_SIN_PAR_EN_LA_APP` con su razón.
- `tests/mcp-cobertura-conceptos.test.ts`: cada concepto del registro de métricas abre su lista por `consultar_metrica` o declara por
  dónde se consulta. Si dice «Cifra de resumen_del_hub», `CIFRAS_EN_EL_RESUMEN` apunta a su ruta y el test comprueba que exista.
- `tests/mcp-lectura-vistas.test.ts` (definiciones): `comoSePide` manda cada concepto a una herramienta que acepta sus argumentos y,
  en `consultar_metrica`, a filtros que abren lista. Una tasa, un monto o un corte se piden al resumen: el total de una lista cuenta filas.
- `tests/consultas-por-herramienta-mcp.test.ts`: cuántas consultas a la base hace cada lectura. El tope es exacto: si una herramienta
  gana o pierde una, el número se cambia en el mismo commit, con su razón.

## 7. Deuda conocida

- Falta medir con `EXPLAIN` las herramientas de operación a diez veces el volumen actual.
- Dos cifras del Hub no salen por el MCP: el embudo del formulario (personas por paso) y los días en la etapa. `comoSePide` lo dice.
- `consultar_metrica` usa `closer` como identidad de closer (nombre o código), un concepto distinto del dueño del deal que filtran las
  demás. Es candidato a renombrarse.
- Cada hecho se define una vez en SQL, en el esquema `crm_definicion`, y las vistas de `mcp_lectura` solo lo envuelven con el alcance.
  La app ya lee esa definición en `agenda.ts` y `cita.ts` de `lib/queries/hechos/`; envíos, ventas, abonos y gasto conservan su predicado
  en TypeScript, porque lo comparten otras consultas. Mientras tanto, `tests/mcp-definicion-unica.test.ts` comprueba que definición,
  vista y lectura de la app digan lo mismo.

## 8. Gráficas

El servidor devuelve datos y texto; la gráfica la dibuja el cliente a partir de `structuredContent`. Que el servidor entregue la
gráfica hecha (MCP Apps, SEP-1865) se descartó con el ticket 387.

## 9. Datos con SQL de solo lectura

`consultar_datos` deja a cada rol que conecta su IA explorar la base con un SELECT, sin una herramienta por pregunta, en las filas de sus pantallas. La barrera es
la base, no la herramienta, y el diseño está en el [ADR 0135](./adr/0135-el-mcp-lee-datos-con-sql-por-un-usuario-de-base-propio.md):

```
consultar_datos(sql) ── validarSoloSelect (solo da mejores errores) ──► pool propio (DATABASE_URL_MCP_LECTURA, usuario mcp_lectura_login)
   BEGIN
   select mcp_lectura.fijar_alcance(programas_visibles, persona, capacidades, pares por programa)   ← SECURITY DEFINER, una vez
   set local transaction_read_only = on ; set local statement_timeout = 5000
   with _mcp_consulta as (<sql del agente>) … select … limit tope+1    ← los topes van en el SELECT exterior; solo lo que cabe en 200 KB
   ROLLBACK                                                           ← el alcance tampoco queda
```

- **Vistas** (`CATALOGO_DE_VISTAS`): `programas`, `envios`, `agendas`, `citas`, `ventas`, `abonos`, `gasto`, `leads`, `deals`. Día de
  Bogotá, moneda explícita y vigencia aplicada. `agendas` y `ventas` llevan la campaña, el `utm_content` (conjunto) y el `utm_term`
  (anuncio) del envío de origen, y `envios` su `utm_id` y su `enviado_en`: una columna nueva de vista va al final (CREATE OR REPLACE). El catálogo es la única copia del texto que ve el agente:
  `tests/mcp-lectura-vistas.test.ts` lo compara con las columnas reales, y cada vista con su módulo de `lib/queries/hechos`.
- **Una vista por tabla** en el esquema `mcp_tablas`, con el nombre de la tabla. La regla de cada una es el campo `lectura` de
  `lib/crm/columnas.ts` y el SQL lo genera `lib/queries/mcp-lectura/tablas.ts`: sin columnas secretas, con el equipo comercial nulo
  para quien no lo ve, y sin las tablas de `lectura: "nadie"` (tokens, OAuth, `compras_de_ficha`, que solo le sirve a su cola, `cruces_de_crudo` y `tramos_oidos`:
  estas dos traen lo que se habló con la cámara prendida, también lo que no era para grabar). Trae lo anulado con su `anulado_en`.
- **Capacidades** (`capacidadesDeLectura`, `lib/auth/lectura.ts`): el servidor las deriva del rol, «Opera como closer» y el alcance
  limitado, y la base las guarda en `mcp_lectura.alcance`, una fila por programa. Quien opera solo por «Opera como closer» abre la
  operación, la ficha del lead y Leads en los programas que opera (`operativosEntre`), no en todo su alcance. Las tablas de
  developer y de equipo no dependen del programa: el argumento `programa` no las acota. Las vistas de hechos también filtran con ellas: las genera
  `lib/queries/mcp-lectura/vistas-de-hechos.ts` con los mismos filtros que las de tabla.
- **Columnas por audiencia** (`AUDIENCIA` en `lib/crm/columnas.ts`, exhaustiva por tipo en las tablas compartidas): lo del equipo
  comercial llega nulo a quien no `veEquipoComercial`, salvo en sus propios deals y citas; la audiencia `cartera` (el dueño del deal,
  el comprobante y la nota del abono) llega además a customer success en sus students, como en Students; lo que solo muestra la ficha del programa,
  a quien no `leePrograma`; si un SKU paga comisión, a quien no tiene las dos (`muestraComision`); la cédula y los anexos de la persona, a quien no abre la ficha del lead
  en ese programa o solo consulta lo comercial; el comprobante, también a quien solo consulta (`abreArchivosDelLead`). `change_log` esconde el valor de un campo con la audiencia de su columna en su tabla.
- **`devoluciones` se lee como `abonos`** (ticket 242): mismas filas (las del deal) y audiencias parecidas (el comprobante, `comprobante`; el motivo y quién la registró, `equipo`). Cada fila trae su `anulado_en`: la devolución anulada no cuenta. Para lo abonado neto de un deal usa `ficha_de_deal`, no una resta a mano.
- **`reglas_comision`** (ADR 0165): gerencia lee todas las de sus programas; cada persona, solo las suyas; pauta, media, customer success
  y consulta, ninguna.
- **Contacto para pauta (decisión 5 del 561):** paid trafficker lee por SQL el nombre, el correo y el teléfono de los leads de sus
  programas; solo la cédula le llega nula. Es a propósito (cruza audiencias y campañas por contacto) y no se enmascara.
- **Consulta comercial (ADR 0167):** lee lo de Leads, Deals y Calls de todos los dueños, con el nombre de cada closer. No lee `recursos`,
  usuarios, comisiones ni pauta, y le llega nulo lo que ninguna pantalla muestra (audiencia `operacion`: la transcripción de la
  llamada y el envío crudo de la cita). Tampoco recibe la cédula (`veCedula`) ni los anexos y comprobantes (`abreArchivosDelLead`): en las
  fichas esos campos no vienen, en SQL llegan nulos y `archivos` no trae filas; buscar por cédula, entera o por partes, no devuelve a nadie. Sí lee los catálogos con que se nombra un deal (SKU, cohortes, motivos, plataformas y enlaces de pago).
- **Índice por rol:** `definiciones_de_metricas` sin argumentos lista solo las tablas de las que el rol lee alguna fila
  (`tablasQueLee`, de las mismas ramas que filtran las vistas).
- **Topes:** 1.000 filas, 5 segundos y 200 KB (lo que la IA lee de una vez). La base corta por bytes antes de que las filas lleguen a Node, y
  la herramienta vuelve a medir la respuesta final (nombres de columna en cada fila y el sobre, con 1 KB reservado para el JSON-RPC) y quita filas hasta que cabe; la respuesta trae
  `truncado` y `truncado_por` (`filas` o `bytes`). La validación rechaza un paréntesis sin pareja (`sql_parentesis`).
- **Tabla o columna nueva:** clasificarla en `lib/crm/columnas.ts` (el typecheck lo exige), correr `npm run mcp:tablas`, crear una
  migración con `npx drizzle-kit generate --custom` y pegar la salida. `tests/mcp-lectura-tablas.test.ts` falla si la base no coincide.
  Un `DROP COLUMN` de una tabla leída va en una migración que primero borra `mcp_tablas` y al final pega la salida nueva; si no,
  Postgres lo rechaza por las vistas que dependen de la columna.
- **Sin la variable no hay herramienta:** `consultar_datos` no se registra y `definiciones_de_metricas` dice que falta; nunca cae a la
  conexión de la app. Un usuario de cadena distinto de `mcp_lectura_login` también la apaga.
- **Operación:** el rol se crea `NOLOGIN` sin contraseña en la migración 0152; LOGIN, contraseña y la variable en Vercel los fija una
  persona, fuera del repo. Suma 2 conexiones por proceso.

## 10. Fuentes

- Anthropic Engineering, *Writing effective tools for agents* (consolidar, nombrar, devolver alta señal, paginar, describir, evaluar): https://www.anthropic.com/engineering/writing-tools-for-agents
- MCP, especificación de Tools (nombres, `title`, `outputSchema`, `structuredContent`, errores, seguridad): https://modelcontextprotocol.io/specification/latest/server/tools
- MCP, *Security Best Practices* (token passthrough, confused deputy): https://modelcontextprotocol.io/specification/latest/basic/security_best_practices
- MCP, autorización y OAuth 2.1: https://modelcontextprotocol.io/specification/latest/basic/authorization
- Cómo se conecta cada cliente: https://code.claude.com/docs/en/mcp, https://claude.com/docs/connectors/custom y https://developers.openai.com/apps-sdk/build/auth
