---
id: 386
etapa: mcp
serves: "ADR 0119 · ADR 0042 (rastro) · ADR 0038 (anular) · ADR 0037 (deal) · ADR 0117 (deshacer)"
depends: [348, 384]
status: en curso  # 8-dic (auditoría): C1 (#214), ADR 0150 (#216) y C2 (#219, #220) en main; el 525 ya cerró y la ventana y la meta del SKU quedan fuera del MCP salvo que Mani las pida; 8-dic (noche): guía actualizada, #247 y #249 en main; listo para done, falta cambiarlo junto con la fila del tracker (Mani)
---

# 386 — Integridad de las tools de operación del MCP, por rol y por requerimiento

> **Distinción (Mani, 6-nov):** montar el MCP (348, 383, 384) no es definir sus tools. Este ticket verifica que las tools
> de **operación** (leads, deals, bandeja, y después las escrituras del 384) sean consistentes y escalables.

## Qué se verifica

1. **Una lista de tools por rol, derivada de un requerimiento.** Para cada rol (closer, gerente, paid trafficker,
   customer success, developer) se escribe qué necesita hacer y qué tool lo cubre; sin tool huérfana ni requerimiento sin
   tool. La capacidad de cada tool sale de `lib/auth/roles.ts`, nunca de un rol escrito a mano.
2. **Los movimientos y actividades son consistentes.** Toda escritura pasa por la misma función que la pantalla
   (`moverEtapa`, `registrarAbono`, etc.), deja rastro en `change_log` (`crearConRastro`/`editarConRastro`), respeta la
   vigencia (anulados) y el programa como frontera. Se prueba forjando la petición, como pide AGENTS.md.
3. **Escalabilidad.** Paginación en servidor, topes, y que agregar un rol, un programa o una etapa no obligue a tocar las
   tools (todo derivado de tipos con chequeo de exhaustividad).
4. **Sin duplicación con la app.** Auditoría de literales repetidos entre `app/` y `lib/mcp/` (regla de AGENTS.md
   "Una herramienta del MCP no copia a su pantalla").

## Avance

- **1-dic (PR #115, 24143448):** reja central de alcance en `preparar_accion` y `confirmar_cambio` (ADR 0144) con
  su test dueño `tests/mcp-acciones-alcance.test.ts`, que recorre `ACCIONES`. Tanda alta del closer: `reclamar_deal`,
  `registrar_actividad`, `anotar` (solo comentario y próximo contacto), `completar_agendada` y la lectura
  `mis_cifras` (Mi espacio › Métricas). `esquemaActividad` y `esquemaCompletar` viven en `lib/deals/`.
- **7-dic (tanda O2, rama `386-mcp-o2-bandeja-y-personas`):** decisión de Mani del 7-dic (cada rol hace desde una IA lo que hace en la UI).
  Entran nueve acciones: `reclamar_todos_por_settear`, `descartar_llamada_suelta`, `crear_deal_desde_suelta`, `asignar_compra`,
  `crear_persona`, `crear_deal`, `confirmar_contacto`, `separar_contacto` y `marcar_novedad_vista` (doce entradas de cobertura,
  trinquete 76 → 64). Las funciones de `lib/` ganan `opciones.origen` para que el rastro diga `mcp`.
- **7-dic:** 474 hecho (PR #167).

- **7-dic (tanda O3, PR #177):** `proxima_cohorte`, `asignar_proxima_cohorte` (varios
  deals, una fila por deal), `editar_deal` (descuento y motivo de pérdida, `esquemaEditarDeal` compartido con la ficha) y
  `agendar_llamada` / `reagendar_llamada` (Calendly por API o manual, `lib/deals/agendar-llamada.ts`; efecto externo, la
  cancelación va en el paso diferido). `agregarLlamada`, `reagendarLlamada`, `editarDeal` y `asignarProximaCohorte` aceptan
  `origen` y dejan `mcp` en el rastro. Rebasado sobre el ADR 0149 (#178): `editar_deal` y `proxima_cohorte` preguntan
  `abreOperacionMcp`, como su acción de la ficha; `asignar_proxima_cohorte` sigue por rol (pantalla Próxima cohorte) y
  agendar/reagendar por `trabajaLeads` (el botón de la ficha). Todas usan el programa operativo.
- **Sigue:** la tanda media ya entró (acuerdo de pago, link enviado y comprobante en O1; descartar o crear deal desde una llamada suelta en O2; reagenda y próxima cohorte en O3). En main: O1 #176 (de83cd21), O3 #177 (64464a3a) y O2 #180 (25d09173; el tope `TOPE_DE_PENDIENTES_DEL_MCP` bajó de 76 a 64 y las tres acciones de O1 `marcar_link_enviado`, `editar_acuerdo_de_pago` y `pegar_comprobante` pasaron a `abreOperacionMcp`, ADR 0149). Queda: revisar la matriz rol × tool con Mani (casilla abierta de «Done cuando»), la tanda de configuración (decisión de Mani: operación primero, configuración después) y sumar O2 y O3 a la Guía de onboarding del MCP (artifact, pestaña Closer).
- **7-dic, decisión de Mani (reemplaza el «Decidido fuera del MCP por ahora»):** el MCP queda listo para que cada rol
  haga desde una IA lo que hace en la UI, con las acciones de su alcance por usuario. Customer success entra (con
  onboarding); media queda fuera; tanda media completa (comprobante tardío y link de pago, llamada suelta, acuerdo de
  pago); operación primero y configuración después; Calendly (agendar y reagendar) y crear persona o deal entran.
  Sigue fuera: subir un comprobante como ARCHIVO (el MCP no sube archivos; el enlace va por `pegar_comprobante`) y ceder
  un deal (ADR 0134). Tandas: O1 cobro y onboarding, O2 y O3 en paralelo.
- **7-dic, tanda O1 (cobro y onboarding):** `marcar_link_enviado`, `editar_acuerdo_de_pago`, `pegar_comprobante`,
  `marcar_cortesia`, `marcar_onboarded` y `desmarcar_onboarded` expuestas; las de onboarding las usa también customer
  success. `pedirSubidaParaAbono`, `pedirSubidaComprobante` y `confirmarComprobante` pasan a `fuera`.
- **Guía para los equipos:** [Guía de onboarding del MCP](https://claude.ai/artifact/GAvva9cxXTMrAsPGFqm5Jc),
  una pestaña por rol; al mergear la tanda media, sumarla en la pestaña Closer.

- **8-dic, matriz revisada con Mani:** entran las lecturas `students` (CS) y `horas_disponibles`; `confirmar_cambio`
  devuelve los ids creados; Canal, actor de `marcar_novedad_vista` y lista de Ventas por cohorte como arreglos de regla;
  la configuración empieza por objetivos y umbrales.
- **8-dic, en main:** #209 (arreglos de regla: actor en `ubicar`, lista de Ventas por cohorte; tope 52 a 51), #210
  (`confirmar_cambio` devuelve `creados` en 47 acciones), #211 (lecturas `students` y `horas_disponibles`) y #214
  (ec686dd3, configuración C1): `guardar_objetivo` y `quitar_objetivo` (`editaObjetivosEnMcp`), `copiar_objetivos`
  (`esAdministrador`) y `guardar_umbral` (`configuraPrograma`); tope 76 a 60. La revisión de Codex halló dos fallas,
  corregidas antes del merge: el área canónica (`areaCanonicaDeObjetivo`, compartida con el esquema) y el bloqueo de las
  filas de objetivos que forman la huella. Mani decidió abrirle al paid sus objetivos de pauta: ADR 0150
  (#216, f31069e4), la puerta del programa de una acción MCP es la de su pantalla: operación pide el programa operativo,
  onboarding `"alcance"` y la pestaña Programa `"ficha"` (`programaDeLaFichaPorSlug`/`PorId`, que deja a administración
  entrar a programas inactivos, hallazgo de Codex corregido antes del merge). Sigue: configuración C2 (programa y
  cohortes, ya con la puerta `"ficha"` sin otro ADR) y la guía.

- **8-dic (tarde), configuración C2 en main:** decisión de Mani: de la pestaña Programa entra solo lo que no es sensible.
  `editar_programa` (#219, c7397d7a): nombre, web, enlace de Calendly, días sin actividad, muestra mínima y corte de pago
  rápido, edición parcial y **nunca el slug** (`.strict()` lo rechaza; cambiarlo rompe URLs). `marcar_setter_por_defecto`:
  persona por nombre o id, o null; el antes y el después salen de `setterPorDefectoDelPrograma`, la definición central
  (hallazgo de Codex: la marca cruda mostraba como setter a un usuario desactivado). Capacidad `configuraPrograma`, puerta
  `"ficha"`; tope 60 a 58. #220: la vista previa habla en las etiquetas de la pantalla («Estancado tras: 3 → 5 días hábiles
  sin actividad»), no en nombres de campo. Quedan fuera por sensibles: crear, activar o desactivar programa, membresías,
  Calendly, fuentes, plataformas y enlaces de pago, integraciones, Meta y cierre por WhatsApp. La ventana y las metas del
  ciclo esperan el 525 (Mani pidió sacar las cohortes del CRM y conversarlo antes). `editarCohorteAccion` y
  `reactivarProgramaAccion` no tienen pantalla (código muerto, señalado en el 525, no borrado).
- **Recorrido de punta a punta (8-dic, `dev:local`, `/api/mcp` con token personal local):** nombre y días aplicados con
  rastro `mcp` y slug intacto; slug forzado, días 0 y nombre de 121 rechazados por el validador; closer sin la acción;
  programa inactivo abre por la puerta `"ficha"`; un `programa_id` de otro programa da «No existe ese programa»; setter
  idempotente («sin cambios») y con el usuario desactivado el antes dice ninguno. UI a 1280 y 375 px con un nombre de 119
  caracteres: envuelve en Programa y en el Hub; la fila de «Por programa» y el selector cortan sin puntos suspensivos
  (comportamiento previo, la app ya admitía 120).

- **8-dic (noche), tras el 525 (ADR 0151):** la meta de cupos, la ventana de ventas y el inicio de clases son del SKU y
  la meta de leads del programa (`editar_programa` ya la edita, #226). El MCP **no** edita la ventana ni la meta de un SKU:
  queda como tanda de configuración si Mani la pide (escritor único `sincronizarCiclo`, ver `lib/catalogo/ciclo.ts`).
  `resumen_del_hub` trae `norte.desglose_por_sku` (#225). Un cliente conectado antes de ese deploy lo rechaza por esquema
  `.strict()` hasta reconectar; medido y explicado en `docs/mcp.md` §5 «Cambiar la salida de una herramienta».


- **8-dic (noche), cierre:** la matriz real por rol sale del registro (`HERRAMIENTAS` y `ACCIONES` con su `puede`):
  closer 16 herramientas y 40 acciones; gerente sin «opera como closer» 20 y 49; paid trafficker 9 y 2 (objetivos de
  pauta); customer success con «opera» 15 y 38; media solo `programas_visibles` y `capacidades`. `crear_persona` es solo
  de closer, igual que en la app (`app/(app)/mi-dia/acciones.ts:80`). Dos arreglos: **#247** (el scope OAuth del paid
  era «lectura» y no podía usar sus acciones; ahora el scope sale de `ACCIONES`, `lib/mcp/acciones/escribe.ts`) y
  **#249** (`bandeja` devolvía todo y excedía al cliente: 10 filas por sección en la vista general, y con `seccion` 50
  por página, con `paginacion.totales` y `hay_siguiente`). Los dos cambian la salida o el scope: quien estaba conectado
  desconecta y vuelve a conectar. **Guía de onboarding actualizada** (pestañas Empezar aquí, Closer, Gerencia, Pauta,
  CS y Media) contra esa matriz: nada en la guía que la herramienta no haga, y nada que haga sin estar en la guía.
  La ventana y la meta del SKU siguen fuera. Paid de punta a punta en `dev:local`: ver el 383, Avance 8-dic.

## Done cuando

- [x] Matriz rol × requerimiento × tool, revisada con Mani. (8-dic, `docs/mcp-matriz-rol-tool.md` «Decisiones de Mani del 8-dic-2026»)
- [x] Tests forjados por rol y por escritura en verde; ninguna escritura sin rastro. (1-dic, PR #115)
- [ ] Tracker y `status:` iguales (N9). *(8-dic: falta pasar a `done` el archivo y la fila del tracker juntos; el README lo actualiza Mani.)*
