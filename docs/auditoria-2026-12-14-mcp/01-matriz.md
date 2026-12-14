# Matriz del barrido del MCP

Barrido del 14-dic-2026 contra producción con la conexión del developer; cada rol se leyó con `vista: "usuario:<id>"`; las acciones solo llegaron hasta la vista previa (nunca `confirmar_cambio`). Índice y tickets: [00-indice.md](00-indice.md). Detalle de cada hallazgo: [02-hallazgos.md](02-hallazgos.md).

## 1. Herramienta × rol

Roles: dev = developer; ger = gerente; lím = gerente con alcance limitado a algunos programas; g+c = gerente que opera como closer; clo = closer; PT = paid trafficker; CS = customer success; CS+c = CS que opera como closer; med = media.
Celda: `✓` responde y debe; `—` se niega y debe; `✗ H-xxx` responde mal, falla o tiene hallazgo; `n/p` no probado. Algunos ids de la tabla quedaron en «No se hace» de 02-hallazgos.md (pulido que no se implementa). Un hallazgo de causa compartida (por ejemplo H-OPE-1, H-MET-1, H-ACM-11) se anota en el rol donde se reprodujo, pero afecta a todo rol que llama la herramienta. Con «Ver como», `preparar_accion` está bloqueado, así que ahí no hubo prueba por rol.

| Herramienta | dev | ger | lím | g+c | clo | PT | CS | CS+c | med |
|---|---|---|---|---|---|---|---|---|---|
| programas_visibles | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| capacidades | ✓ | ✗ H-OPE-12 | ✓ | ✓ | ✓ | ✗ H-MET-2 | ✓ | ✓ | ✓ |
| resumen_del_hub | ✗ H-MET-1 | ✗ H-MET-26 | ✓ | n/p | — | ✗ H-MET-2 | — | — | — |
| consultar_metrica | ✗ H-MET-14 | ✓ | n/p | ✗ H-MET-17 | ✗ H-CLO-6 | ✗ H-ROL-1 | — | — | — |
| consultar_hechos | ✗ H-HEC-1 | ✓ | n/p | n/p | — | ✗ H-HEC-11 | — | — | — |
| definiciones_de_metricas | ✗ H-HEC-12 | n/p | n/p | n/p | n/p | ✗ H-ROL-5 | ✗ H-ROL-5 | n/p | ✗ H-ROL-5 |
| consultar_datos | ✗ H-HEC-7 | n/p | n/p | n/p | ✓ | ✗ H-ROL-8 | ✗ H-ROL-4 | ✓ | ✓ |
| buscar | ✗ H-OPE-1 | ✓ | ✓ | n/p | ✓ | — | — | ✓ | — |
| buscar_leads | ✗ H-OPE-2 | n/p | ✓ | n/p | ✗ H-CLO-7 | — | — | ✓ | — |
| ficha_de_lead | ✓ | n/p | ✓ | n/p | ✗ H-CLO-7 | — | ✗ H-ROL-10 | ✓ | — |
| ficha_de_deal | ✗ H-ACM-11 | n/p | ✓ | n/p | ✓ | — | — | ✓ | — |
| tablero_de_deals | ✗ H-OPE-8 | n/p | ✓ | ✗ H-OPE-3 | ✗ H-CLO-3 | — | — | ✓ | — |
| opciones_de_filtros | ✗ H-OPE-10 | n/p | ✓ | ✓ | ✗ H-CLO-12 | ✗ H-ROL-6 | — | ✓ | — |
| bandeja | ✗ H-OPE-11 | ✓ | ✓ | ✓ | ✗ H-CLO-5 | — | — | ✓ | — |
| cartera_vencida | ✗ H-OPE-14 | n/p | ✓ | n/p | ✗ H-CLO-8 | — | ✓ | ✓ | — |
| students | ✗ H-OPE-15 | n/p | ✓ | n/p | ✗ H-CLO-8 | — | ✗ H-ROL-2 | n/p | — |
| horas_disponibles | ✗ H-ACD-1 | — | — | ✓ | ✓ | — | — | ✓ | — |
| pauta_roas | ✗ H-HEC-3 | n/p | ✓ | n/p | — | ✗ H-HEC-3 | — | — | — |
| origen_del_programa | ✗ H-HEC-4 | n/p | n/p | n/p | — | ✗ H-HEC-4 | — | — | — |
| mis_cifras | ✗ H-MET-12 | — | — | ✗ H-MET-12 | ✗ H-MET-11 | — | — | ✓ | — |
| comision_por_linea | ✗ H-MET-24 | n/p | n/p | n/p | — | — | — | — | — |
| contenido_de_media | n/p | n/p | n/p | n/p | — | — | — | — | ✓ |
| preparar_accion | ✗ ver §3 | n/p | n/p | n/p | n/p | n/p | n/p | n/p | — |
| confirmar_cambio | n/p | n/p | n/p | n/p | n/p | n/p | n/p | n/p | n/p |

`confirmar_cambio` no se llamó por regla del barrido. Un `—` de closer, PT, CS y media sale de una llamada negada con el mensaje genérico (H-MET-23, H-CLO-10, H-ROL-7); ninguna negación filtró datos.

## 2. Qué se probó por herramienta

| Herramienta | Periodos | Filtros | Paginación | Errores | Paridad (base o hermana) | Latencia y peso |
|---|---|---|---|---|---|---|
| programas_visibles | n/a | n/a | n/a | ok | ok (igual al alcance de cada rol) | ok (p50 20 ms, máx 128 ms, menos de 1 KB) |
| capacidades | n/a | ok | n/a | H-OPE-12 | ok (índice igual a docs/mcp.md §3) | ok (p50 10 ms, máx 99 ms, máx 36 KB sin filtrar) |
| resumen_del_hub | H-MET-20 | H-MET-3, H-MET-4, H-MET-18 | n/a | H-MET-23 | H-MET-1, H-MET-5, H-MET-6, H-MET-7, H-MET-10 (las cifras base cuadran con SQL) | H-MET-26 (p50 529 ms, máx 1877 ms, hasta ~100 consultas) |
| consultar_metrica | ok (H-MET-16 en siguientes pasos) | H-MET-14, H-MET-15, H-MET-17, H-MET-18, H-MET-19 | H-MET-13, H-MET-24 | ok | ok (igual a SQL y al resumen) | ok (p50 37 ms, máx 674 ms, máx 28 KB) |
| consultar_hechos | ok | H-HEC-1, H-HEC-2, H-HEC-10 | ok | H-HEC-11 | H-HEC-6 (los totales cuadran con el Hub) | ok (p50 ~60 ms, máx 127 ms, menos de 2 KB) |
| definiciones_de_metricas | n/a | n/a | n/a | H-HEC-12 | H-ROL-5 (`consultar_con` coherente) | ok (p50 27 ms, máx 308 ms, máx 20 KB) |
| consultar_datos | n/a | n/a | H-HEC-7 | ok (rechaza lo no SELECT y el acceso a archivos del servidor) | H-HEC-8 | ok (p50 66 ms; el máximo fue un `pg_sleep` de prueba, cortado a los 5 s) |
| buscar | n/a | H-OPE-1 | ok | H-OPE-13 | ok (coincide con tablero, students y ficha) | ok (p50 92 ms, máx 703 ms, 2 KB) |
| buscar_leads | H-OPE-2, H-OPE-7 | H-OPE-5 | H-OPE-6 | ok | ok (igual a SQL) | ok (p50 29 ms, máx 150 ms, máx 27 KB sin `campos`, H-ROL-9) |
| ficha_de_lead | n/a | n/a | n/a | ok | ok | ok (p50 20 ms, máx 87 ms) |
| ficha_de_deal | n/a | n/a | n/a | ok | H-ACM-11 (el saldo cuadra con SQL) | ok (p50 148 ms, máx 288 ms; ~27 consultas, hasta 50) |
| tablero_de_deals | H-OPE-2, H-OPE-7 | H-OPE-3, H-OPE-4, H-OPE-5 | H-OPE-6, H-OPE-8 | ok | ok (totales iguales a SQL) | ok (p50 77 ms, máx 183 ms; ~19 consultas) |
| opciones_de_filtros | n/a | H-OPE-9, H-OPE-10, H-MET-25 | n/a | ok | H-HEC-10 | ok (p50 40 ms, máx 82 ms, máx 6 KB) |
| bandeja | n/a | H-CLO-5 | ok | ok | ok (totales iguales a SQL) | H-OPE-11 (p50 385 ms, máx 581 ms, hasta 25 KB, ~30 consultas) |
| cartera_vencida | n/a | ok | ok | ok | ok (igual a SQL), H-OPE-14, H-OPE-16 | ok (p50 41 ms, máx 248 ms) |
| students | n/a | ok | ok | ok | ok (igual a SQL), H-OPE-15 | H-ROL-9 (p50 56 ms, máx 181 ms, máx 56 KB) |
| horas_disponibles | H-OPE-18 | n/a | n/a | H-ACD-1 | ok | ok (p50 117 ms, máx 1795 ms por Calendly) |
| pauta_roas | ok | ok | ok | ok | H-HEC-5, H-HEC-6, H-HEC-3 | ok (p50 220 ms, máx 402 ms) |
| origen_del_programa | ok | n/a | n/a | ok | H-HEC-4 (el total de envíos cuadra con hechos) | ok (p50 13 ms, máx 189 ms) |
| mis_cifras | ok | n/a | n/a | ok | H-MET-11, H-MET-12, H-CLO-11 (cuadra con `consultar_metrica` y SQL) | H-MET-26 (p50 89 ms, máx 566 ms, hasta ~47 consultas) |
| comision_por_linea | ok | n/a | H-MET-24 | ok | ok (suma de líneas igual al total y al resumen) | ok (p50 18 ms, máx 95 ms) |
| contenido_de_media | n/a | ok | ok | ok | n/p (sin piezas vigentes, H-ROL-11) | n/p |
| preparar_accion | n/a | n/a | n/a | H-ACD-6, H-ACM-7, H-ACC-11 | ver §3 | H-ACD-3 (p50 ~100 ms; máx ~11 s con miles de consultas) |
| confirmar_cambio | n/p | n/p | n/p | n/p | n/p | n/p |

## 3. Acción × rol

El rol de cada acción sale de leer el código (`lib/auth/roles.ts`, `lib/deals/permiso.ts`, cada archivo de `lib/mcp/acciones/`), porque con «Ver como» `preparar_accion` está bloqueado y solo se ensayó como developer. En ninguna familia se encontró una acción que dé a un rol más de lo que le da su pantalla. «Lote» dice si la acción lo declara y si el ensayo con lote se comportó.

| Acciones | Quién puede | Vista previa como developer | Lote |
|---|---|---|---|
| **Etapas, llamadas y agenda (21)** | | | |
| mover_etapa | `abreOperacionMcp` y `puedeTrabajarDeal` | H-ACD-7, H-ACD-8, H-ACD-10, H-ACD-14 | H-ACD-5 |
| deshacer_evento | `abreOperacionMcp` y `puedeTrabajarDeal` | H-ACD-16 | ok (un evento por deal) |
| marcar_show, marcar_fallida, marcar_confirmacion, corregir_resultado, completar_agendada | `abreOperacionMcp` y `trabajaLeads` dentro de la lib | marcar_show ok; H-ACD-8 (fallida), H-ACD-13, H-ACD-10; completar_agendada sin datos para el camino feliz (H-ACD-24) | ok |
| pegar_grain | `abreOperacionMcp` y `puedeTrabajarDeal` | H-ACD-15 | n/p |
| anular_deal, anular_llamada | `abreOperacionMcp` y `puedeTrabajarDeal` | anular_deal ok; H-ACD-9 | ok |
| asignar_llamada_suelta, descartar_llamada_suelta, crear_deal_desde_suelta | `abreOperacionMcp` y `puedeTrabajarDeal` | H-ACD-2, H-ACD-21, H-ACD-4 | H-ACD-2; descartar ok; crear n/p |
| reasignar_deal | `esAdministrador` (gerente, developer) | H-ACD-12 | n/p |
| reclamar_deal, reclamar_todos_por_settear | `abreOperacionMcp` y `trabajaLeads` | reclamar_deal ok, H-ACD-18; H-ACD-3 | reclamar_deal ok; la otra no va en lote (ok) |
| registrar_actividad, anotar | `abreOperacionMcp` y `trabajaLeads` | registrar_actividad ok; H-ACD-11 | ok |
| marcar_novedad_vista | `trabajaLeadsEnMcp`, solo novedades propias | sin datos para el camino feliz, H-ACD-22 | n/p |
| agendar_llamada, reagendar_llamada | `trabajaLeads` (el gerente sin «Opera como closer» no) | H-ACD-1, H-ACD-19, H-ACD-20 | no va en lote (ok, razón explicada) |
| **Dinero, líneas, personas y contactos (20)** | | | |
| registrar_abono | puerta `abreOperacionMcp`; ejecuta `puedeRegistrarAbono` (dueño que trabaja leads) | H-ACM-2, H-ACM-7, H-ACM-8, H-ACM-9, H-ACM-12, H-ACM-16 | H-ACM-4 |
| anular_abono, pegar_comprobante, cambiar_plataforma_de_abono | `puedeTrabajarDeal` | H-ACM-9, H-ACM-10, H-ACM-16 | anular_abono ok; las otras n/p (H-ACM-18) |
| asignar_sku, editar_valor_linea, quitar_linea, anular_linea, cambiar_sku | `puedeTrabajarDeal` (la marca de cortesía, solo `esAdministrador`) | H-ACM-1, H-ACM-3, H-ACM-5, H-ACM-6, H-ACM-10, H-ACM-17 | n/p |
| marcar_link_enviado | `puedeTrabajarDeal` | ok | ok |
| editar_acuerdo_de_pago, editar_deal | `puedeTrabajarDeal` | acuerdo ok; H-ACM-9 | n/p |
| marcar_onboarded, desmarcar_onboarded | `marcaOnboarding` (CS, quien trabaja leads, administrador) | ok, H-ACM-10 | ok |
| marcar_cortesia | `esAdministrador` | ok | n/p |
| asignar_compra | `esAdministrador` (`asignaPagosDePasarela`) | sin datos para el camino feliz (no hay compras de pasarela) | n/p |
| crear_persona | `trabajaLeadsEnMcp` | H-ACM-15 | no va en lote (ok) |
| crear_deal | `abreOperacionMcp` | H-ACM-15 | n/p |
| confirmar_contacto, separar_contacto | `abreOperacionMcp`; decide `confirmarCorreo` / `separarCorreo` | ok | ok |
| **Configuración y catálogo (23)** | | | |
| crear_sku, editar_sku, desactivar_sku, reactivar_sku | `esAdministrador` / `configuraPrograma` | H-ACC-1, H-ACC-8, H-ACC-9, H-ACC-10 | editar_sku ok; crear_sku no va en lote |
| guardar_objetivo, quitar_objetivo | `editaObjetivo` (administrador; PT solo en métricas de pauta) | H-ACC-4, H-ACC-5, H-ACC-6 | ok (varias métricas de una cohorte) |
| copiar_objetivos | `esAdministrador` | H-ACC-7 | n/p |
| guardar_umbral, editar_programa, marcar_setter_por_defecto, editar_notas_de_cohorte | `esAdministrador` / `configuraPrograma` | H-ACC-3, H-ACC-2, H-ACC-9, ok | editar_notas_de_cohorte ok; el resto n/p |
| guardar_tramo_de_plan, desactivar_tramo_de_plan | `manejaPauta` (PT, gerente, developer) | H-ACC-3, H-ACC-11 | no va en lote (ok) |
| agregar, renombrar, cambiar_propiedad, desactivar, reactivar y borrar valor de catálogo | `administraGlobal` (developer, gerente sin alcance limitado) | H-ACC-8, H-ACC-9, H-ACC-11, H-ACC-13 | H-ACC-12 |
| crear, reemplazar, desactivar y borrar recurso | `abreOperacionMcp` | crear ok; las otras sin datos para el camino feliz (no hay recursos), H-ACC-14 | H-ACC-12 |

## 4. Los tres prompts

| Prompt | Rol que lo recibe | ¿Cada paso es ejecutable? | Hallazgos |
|---|---|---|---|
| cierre_de_mes | quien tiene `resumen_del_hub` y `consultar_metrica` (developer, gerente, PT) | dev y gerente sí; PT no: el paso de listas con `consultar_metrica` se niega | H-HEC-6b |
| calidad_de_leads_por_campana | developer, PT (gerente n/p) | sí, con un rodeo: agendas por canal porque no hay agendas por campaña | H-HEC-1 |
| roas_por_anuncio | developer, PT (gerente n/p) | sí, pero los anuncios con nombre repetido no se distinguen | H-HEC-3 |
