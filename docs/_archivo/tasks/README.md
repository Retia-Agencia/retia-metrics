# Tracker — Retia CRM

Este es el **único lugar** donde se marca el avance. Cada ticket tiene su archivo con objetivo,
alcance y criterios de "done"; aquí solo va el estado. Al cerrar un ticket: marcar la casilla,
cambiar `status: done` en su archivo y anotar la fecha.

Estados: `todo` · `en curso` · `done` · `bloqueado` · `reemplazado` · `descartado`.
Un ticket está **listo** cuando todos los de su columna "Depende de" están en `done`.

**Reagrupado por componente el 2-oct (desarrollo).** Los doce componentes son los de
[`docs/plan.md`](../plan.md) §4 (qué falta y qué lo frena); el mapa visual es
[`docs/manuales/mapa-crm.html`](../mapa-crm.html); el orden por olas, [`plan-reparto.md`](../plan-reparto.md) §4.
Las filas se movieron **tal cual**, sin tocar su texto; dentro de cada componente van por número. Lo que no es
un ticket (los pasos del norte comercial, las tareas de E0) está en "Pasos y tareas sin ticket", y toda la
narrativa de las épocas, con sus notas, sigue al final en "Historia". La versión anterior, ordenada por épocas:
`git show 951b62a:docs/tasks/README.md`.

> 🌊 Cada sesión escribe su estado en el archivo de su ticket; esta tabla la pone al día desarrollo en cada
> checkpoint verde.


## 30 · Media: la parrilla primero, el cockpit después (grill del 8-dic)

Desarrollo decide no correr el traslado del 322 todavía: el cockpit sigue vivo y las pantallas que lo reemplazan no existen.
Orden nuevo: parrilla (326, pasa a `por grill`) → reunión con media y gerencia con maqueta y brief → pantallas
vivas portadas una a una, cada una con el traslado de su bloque → fachada (323) → apagado (327). Las llaves de
Supadata, Anthropic y Apify vivirán en el CRM (enmienda del ADR 0111). Detalle y preguntas R1 a R7:
[`docs/media/plan-parrilla-y-cockpit.md`](../../media/plan-parrilla-y-cockpit.md).

## 29 · Auditoría de estados del 8-dic (pedido de desarrollo)

Los 79 tickets abiertos se contrastaron contra git, el código y producción (solo lectura, conteos). Cada cambio cita su
evidencia en el archivo del ticket («8-dic (auditoría del tracker)»). Nada se descartó: descartar es de desarrollo.
`tests/tracker-coherente.test.ts` queda sin excepciones (281, 308, 322 y 328 resueltas).

| Grupo | Tickets |
|---|---|
| Cerrados `done` (6) | 328, 408, 429, 463, 520; 525 (cerrado antes, el mismo día) |
| `reemplazado` (1) | 339, por el 520 (ADR 0137) |
| Pasan a `en main` (7) | 281, 295, 322, 414, 420, 448, 509 (y 376 y 473 ganan casillas con evidencia, siguen `en main`) |
| Pasan a `en curso` (3) | 308 (el piloto empezó el 23-oct), 446 (arreglo en main, falta la pieza 4), 154 (estado normalizado) |
| Esperan a una persona (recorrido, Juanito, acceso) | 143, 152, 156, 157, 280, 348, 350, 383, 390, 412, 424, 428, 433, 449, 456, 471, 473, 516, 519, 521 |
| Esperan una decisión de desarrollo o Gerencia | 082, 144, 159, 242, 322 (traslado), 416 (Q-8), 410, 417 (migración), 418 |

Propuestas abiertas de la auditoría (decide desarrollo): descartar o descongelar la línea del cockpit (322 a 327, 332) y la de
media (333, 334, 336); 329 a 331 ya no dependen del cockpit (328 hecho); 448, 449 y 454 esperan el mismo acceso a
Hotmart; 346 casi obsoleto y 343 sin construir; 345 sin ticket de alertas; 149 fusionable con el 154; 283 y 294
fusionables; 443 y 444 frenan el cierre del 445; 295 pide repetir su medición a 30 días (una consulta).

### Decisiones de desarrollo del 8-dic (después de la auditoría)

Cada decisión está escrita en el archivo de su ticket («8-dic (decisión de desarrollo)»). Contexto: operaciones salió de Retia;
media se trabaja directo con las de media, con el visto bueno de gerencia. LiderArte no venderá por Hotmart.

| Decisión | Tickets |
|---|---|
| Cerrados | 416 `done` (Q-8 aceptada); 295 `done` (regla del ADR 0102 se mantiene; remedir en enero) |
| Descartados | 144 (basta la fecha límite de pago), 279 (pixeles a mano), 308 (veredicto del 23-oct), 448, 449, 452, 454 (LiderArte no vende por Hotmart; el código queda en main) |
| Fusionados | 283 en 294 (solo Atendido, si Pauta lo pide), 345 en 343, 149 en 154 |
| Decididos, siguen abiertos | 242 (D-1 a D-8 aprobadas, Gerencia ratifica), 159 (relleno: 23 por texto y dueño, 3 a mano, con vista previa), 346 (solo el playbook, depende del 343), 445 (443 y 444 salen de sus dependencias), 331 (depende del 428) |
| Siguiente paso de otra persona | 417 (preguntar a Paid Media si cargaría el plan), 336 (desarrollo con media, brief y visto bueno de gerencia), 082 (desarrollo en diciembre) |
| Se mantienen sin cambio | Cockpit 322 a 327 y 332 (cuando se retome: 322 + 323 juntos), 284 (primero un prototipo), 286, 366, 329, 330 (pregunta 10 sin dueño), 333, 334, 337, 338, 410 y 387 (idea), 418 (sin fecha), 443, 444 |

## 28 · Limpieza del 7-dic: cerrar, descartar y fusionar

Aprobada por desarrollo el 7-dic. Desarrollo sale de Retia y entrega el handoff a más tardar la segunda semana de enero de 2027;
después nadie desarrolla el CRM, así que el tracker queda diciendo la verdad. Cada cierre cita su evidencia en el
archivo del ticket; lo que pide una verificación en producción, de un tercero o un recorrido visual no se marcó y el
ticket queda `en main`. Los briefs `142-brief-codex-tanda-*.md` y `151-brief-codex.md` no son tickets y no se tocaron.

| Grupo | Tickets |
|---|---|
| Cerrados `done` (14) | 258, 297, 298, 314, 363, 364, 368, 436, 439, 447, 450, 457, 458, 470 |
| Quedan `en main` con verificación pendiente (20; 426, 431, 432, 434, 435, 407 y 512 cerrados el 8-dic) | 143, 152, 156, 157, 280, 339, 348, 350, 376, 383, 390, 408, 412, 424, 428, 433, 449, 456, 473, 516 |
| Sin cambio por evidencia contradictoria (2) | 429 (la fila de Envíos es provisional y espera la decisión de desarrollo), 410 (su decisión del 9-nov es condicional: «no se construye mientras no haya pagos reales en COP») |
| Descartados (12) | 075, 124, 248, 335, 261; 301 a 307 (frente de envíos falsos, desarrollo 7-dic, ADR 0105 retirado) |
| Fusionados (10) | 153 en 154, 243 en 435, 285 en 298, 287 en 350, 340 y 341 en 428, 441 y 442 en 471, 453 en 242, 455 en 448 |

El 457 y el 458 no tienen fila en este tracker; el 473 y el 512 tampoco (su archivo cambió, la tabla no).

### Verificaciones pendientes

| Ticket | Qué falta | Quién |
|---|---|---|
| 143, 156, 157 | Recorrido en `dev:local` (rutas del ticket) | Desarrollo |
| 152 | Recorrido como closer y petición forjada con `membresiaId` ajeno | Desarrollo |
| 280 | Reagenda real en producción con closer C, verificada en su Calendly, y recorrido del diálogo | Closer C y desarrollo |
| 339 | El caso real de closer B (1:1 con nota, saldo sigue en [monto]) en escritorio y 375 px | Closer B y desarrollo |
| 348 | Un developer conecta el MCP con `claude mcp add` y compara una cifra con el Hub | Desarrollo |
| 350 | Recorrido en claro y oscuro (la tarjeta de ROAS por campaña) | Desarrollo |
| 376 | Migración aplicada en producción, la C4 de Tactical creada por gerencia antes del 15-dic, `sin_clasificar` vacío en producción, lista de adicionales entregada, respaldo de lo retirado, recorrido con un closer | Desarrollo y desarrollo B |
| 383 | Conectar en claude.ai y Claude Code con closer y gerente, desconectar y revocar, `test:humo`, y la fase 3 de ChatGPT | Desarrollo |
| 390 | Medir la cobertura de citas pasadas con resultado antes y después del chip; «parcial» del Hub en toda razón que dependa del resultado | Desarrollo |
| 408 | Juanito desplegado y verificado con un deal de prueba | Juanito (desarrollo) |
| 412 | Cuadre de la tabla semanal contra el Excel de Paid Media, las ventas de ComunicArte sin explicar y la nota «Equivalencias con el Excel» | Paid Media y comercial |
| 424 | Media B descarga una semana real y dice que le sirve | Media B |
| 428 | Prueba de punta a punta con Juanito y la regla de no repetir dentro del silencio | Juanito (desarrollo) |
| 433 | `test:humo` (prohibido en local por `feedback-loops.md:25`; el recorrido a mano se hizo el 8-dic) | Desarrollo |
| 449 | Enlaces de LiderArte cargados en producción con su `off=` | Desarrollo |
| 456 | Cifras confirmadas el 8-dic; falta medir el p95 de Comercial y avisar a gerencia que las ventas de meses cerrados pueden moverse | Desarrollo |
| 471 | Panel de Supabase (proyecto `CRM Retia`): egress por día del jueves 26-nov contra el jueves 3-dic, y el acumulado del ciclo hoy contra 15,68 GB del 30-nov; solo para confirmar que el egress bajó: Supabase ya está en Pro (desarrollo, 8-dic), no hay fecha límite | Desarrollo |
| 473 | Recorrido y TRM hechos el 8-dic; faltan los cinco tests del «Done cuando» | Claude |
| 516 | Desarrollo B crea la persona de Tactical Investor en producción | Desarrollo B |

### Vigentes sin cambio de estado

Entregar en diciembre: 509, 418, 082, 421, 446, 471, 472, 386, 474, 149, 154, 414, 416, 420.

Dependen de un tercero o de una decisión: 417 (si Pauta manda su plan), 448, 452, 454, 242 (dependen de que LiderArte siga), 281 y 295 (tokens de Meta), 438, 445.

Corrección del 7-dic en el 509: la migración 0169 está aplicada (la tabla `cierres_de_ventas_whatsapp` existe en producción, verificado con `pg_tables`, solo lectura).

### Abiertos, por revisar con desarrollo

Sin cambio en su archivo ni en su fila; desarrollo decide qué hacer con ellos antes del handoff.

- 308: Piloto de dCal
- 322: El esquema del cockpit en el CRM y el traslado único
- 323: La fachada del CRM para n8n y el repunte de los workflows
- 324: Banco I: referentes, candidatos y calificación
- 325: Banco II: colecciones y guiones limpios
- 326: La parrilla del día
- 327: Apagar el cockpit
- 328: El transcript desde el link de Grain
- 329: Los insights de cada llamada
- 330: El reporte semanal de insights
- 331: El aviso semanal de insights por WhatsApp
- 332: El agente del cruce: propuestas en el banco
- 333: Los estados de la pieza con su significado
- 334: Plantilla de recurrencias, tareas, avisos, calendario y desviaciones
- 336: Scoping: el manejo de media en el CRM, con Metricool de referente
- 337: Subir formatos al banco
- 338: Insumos del creador e inbox de crudos
- 279: El pixel de Meta del form de Dapta, desde la fuente
- 283: Schedule y Atendido vuelven a Meta
- 284: La librería de anuncios
- 286: El top 10 de UTMs orgánicos cada 15 días
- 294: El mapa de eventos del CRM hacia Meta
- 343: La confirmación de la llamada llega desde Juanito
- 345: El banner del Hub cuando Juanito no consulta
- 346: Juanito entrega los avisos y reenvía las confirmaciones
- 366: El CRM cancela en Calendly a quien no confirmó, en los casos seguros
- 144: Próxima fecha de pago y cartera
- 159: `closer_id` se retira: quién cobró y quién vendió son FK a `users`
- 387: El MCP del CRM: administración visual, evaluación de descubrimiento y visualizaciones
- 443: El navegador recibe solo lo que la pantalla usa
- 444: Lo que casi no cambia se lee de caché

## 27 · Hub simple: lo que pidió gerencia comercial y una métrica en un solo lugar · 2-dic

Plan, decisiones D-1 a D-20 e inventario en [`docs/hub-simple.md`](../hub-simple.md); la reunión con desarrollo B, en
`insumo-fuera-del-repo`. Triage aprobado por desarrollo el 2-dic (§6): 342, 344, 427, 419,
123, 125 y 249 reemplazados; 300, 257 y 288 descartados; los demás anotados. Primero lo de desarrollo B, después la poda (D-14).
Arrancan ya, en paralelo: 500, 502, 505 y 510.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 500 | [El filtro de periodo con botón Aplicar y Ayer a un clic](./500-filtro-de-periodo-con-aplicar.md) | · | done · 2-dic |
| [x] | 501 | [Las seis tarjetas del Excel de gerencia comercial, arriba de Comercial](./501-las-seis-tarjetas-del-excel-en-comercial.md) | 500 | done · 3-dic · ADR 0146 aceptado por desarrollo |
| [x] | 502 | [Una cita nunca cambia de fecha: la reagenda de Calendly crea otra fila](./502-una-cita-nunca-cambia-de-fecha.md) | · | done · 3-dic · ADR 0145 aceptado por desarrollo · relleno aplicado (varias citas partidas) · sin cambios de `fecha_agenda` en `change_log` desde el 3-dic |
| [x] | 503 | [El tipo de cada cita, y cómo se reparten citas y ventas](./503-el-tipo-de-cada-cita.md) | 501, 502 | done · 3-dic · seis partes (a-f) más el recorrido (#138), migraciones 0166 y 0167 · sigue el 513 |
| [x] | 504 | [Comercial podada](./504-comercial-podada.md) | 501 | done · 3-dic · recorrido en claro, oscuro y 375 px · lo de `/hub` pasa al 508 |
| [x] | 505 | [La pestaña Objetivos](./505-pestana-objetivos.md) | · | done · 4-dic · PR #145 · recorrido en claro, oscuro y 375 px · DQ-1 aplicada |
| [x] | 506 | [Se retira la pestaña Hoy](./506-retiro-de-hoy.md) | 501, 504, 505 | done · 4-dic · PR #149 · recorrido de ambos Hubs y redirecciones · Objetivos en una sola capa |
| [x] | 507 | [Dinero y Pauta podadas](./507-dinero-y-pauta-podadas.md) | 501, 505 | done · 4-dic · PR #147 y #148 · recorrido en claro, oscuro y 375 px · Dinero desglosa la caja por origen; Pauta usa las fórmulas del Excel |
| [x] | 508 | [El Hub de todos los programas con la misma estructura](./508-hub-de-todos-con-la-misma-estructura.md) | 504 a 507 | done · 4-dic · totales, comparativo por programa y detalle del elegido en las cuatro pestañas · recorrido en claro, oscuro y 375 px · cierra el 422 |
| [ ] | 509 | [Juanito manda a las 7:30 a. m. el cierre de ayer por closer](../../tasks/509-juanito-cierre-de-ayer-a-las-7.md) | 501 | en main · 8-dic (auditoría del tracker): lado del CRM en #162 (409b7c11); falta el cron de Juanito y la semana de desarrollo B · antes: en curso · 7-dic: lado del CRM en PR (0169 aplicada (verificado 7-dic), sección en Programa, `POST /api/cierre-de-ventas`); falta Juanito · O-8 resuelta por desarrollo 7-dic (7:30, lunes con sábado y domingo, grupos de ventas en el ticket) |
| [x] | 510 | [Cuadre del Hub con lo real](./510-cuadre-del-hub-con-lo-real.md) | · | done · 6-dic · sin Excel (desarrollo): cuadre automático por combinación de filtros, anular línea anula abonos (enmienda ADR 0137 §10) |
| [x] | 511 | [La cabecera del Hub: una sola línea de contexto](./511-cabecera-del-hub.md) | 505, 506 | done · 6-dic · visto bueno de desarrollo · boceto reemplazado por recorrido visual |
| [x] | 514 | [La cabecera de `/hub` igual a la del programa, y «Más filtros» se abre al lado](./514-cabecera-de-hub-todos-y-mas-filtros-al-lado.md) | 508, 511 | done · 6-dic |
| [x] | 515 | [Cohorte y SKU en «Más filtros» de `/hub`](./515-cohorte-y-sku-en-hub-de-todos.md) | 514 | done · 6-dic |
| [x] | 513 | [Retirar `deals.setter_user_id`](./513-retirar-deals-setter-user-id.md) | 503 | done · 3-dic · #141, migración 0168 aplicada |
| [x] | 516 | [El gerente que opera como closer trabaja en todo su alcance, sin membresía](./516-gerente-closer-sin-membresia.md) | · | done · 9-dic (decisión de desarrollo): crear la persona de Tactical queda como operación de desarrollo B, fuera del ticket · antes: en main · 7-dic · ADR 0148 (opción A de desarrollo) · falta que desarrollo B cree la persona de Tactical Investor | |
| [x] | 517 | [La cédula del lead: se registra en la persona y se ve en el deal y en Students](./517-cedula-del-lead.md) | · | done · PR #173 · migración 0171 aplicada · 7-dic · recorrido local (CS edita la cédula con rastro) y en producción (columna y buscador) |
| [x] | 518 | [Botón «Descargar» en Students](./518-descargar-students.md) | 517 | done · PR #174 · 7-dic · recorrido local y en producción (CSV con BOM, 75 filas = varios students) |
| [x] | 519 | [Cualquier rol con «Opera como closer» trabaja como closer sin perder lo suyo](./519-cs-que-opera-como-closer.md) | · | done · 9-dic (decisión de desarrollo): cerrado con el recorrido local como CS, sin esperar la confirmación de customer success A · antes: en main · PR #178 · ADR 0149 · 7-dic: desarrollo encendió la bandera; customer success A es dueño posible en Comunicarte · falta que customer success A confirme su vista (Inbox, Deals, Students) · 8-dic: recorrido local como CS con la bandera aprobado | |
| [x] | 520 | [Retirar el abono adicional](./520-retirar-el-abono-adicional.md) | · | done · 8-dic (auditoría del tracker): casillas con evidencia; en producción ya no existen `abonos.concepto` ni `concepto_abono` · antes: en main · tiempos 1 y 2 (PR #172 y #188) · migración 0172 aplicada |


## 26 · SKU y MCP: cuatro grupos de cierre (sesión orquestadora, 21-nov)

Prioridad de desarrollo el 21-nov: SKU y MCP. Los grupos juntan lo que falta de varios tickets en una sola lista de chequeo;
las filas originales se quedan donde estaban, con su texto, y solo se les anota «agrupado en G<n>». No se borra nada.

| ✓ | Grupo | Junta | Qué cierra | Quién | Estado |
|---|---|---|---|---|---|
| [ ] | G1 · Recorrido SKU en producción | 459, 464, 465 | Un closer abre un deal y ve sus líneas propuestas y su SKU predeterminado; gerencia crea un SKU y nace su ciclo; gerencia crea un ciclo y ve los umbrales heredados | Padre, con el navegador | todo |
| [x] | G2 · Arreglo de datos del 460 | 460 | Re-colgar las líneas `sin_clasificar` a los SKUs de operaciones y el abono huérfano del deal `bf940c18…` con `scripts/recolgar-abonos.ts --aplicar` | Padre, con ok de desarrollo y confirmación de operaciones (dados el 21-nov) | done · el ensayo del 24-dic-2026 dio 0 pendientes; el script se retiró sin haberse aplicado |
| [ ] | G3 · Cierre del 376 | 461, 462, 463 | `deals.comision_porcentaje` sin lectores (461), test propio de Students agrupado (462), retiro destructivo (463) | H4 prepara, H5 migra (ola 2) | en curso |
| [ ] | G4 · MCP en vivo | 348, 383, 407 | Conectar el MCP y comparar una cifra con el Hub; `consultar_datos` y `definiciones_de_metricas` como developer; petición forjada (programa ajeno, `set_config`, varias sentencias); gerente limitado y paid trafficker | Padre, con el conector `retia-crm` | todo |

386 absorbe las 8 acciones MCP pendientes de SKU y líneas (crearSku, editarSku, desactivarSku, reactivarSku, asignarSku,
editarValorLinea, quitarLinea, anularLinea; hija H1) y la matriz rol × requerimiento × tool (hija H3,
`docs/mcp-matriz-rol-tool.md`). 407 fase 2 la toma la hija H2. 387 sigue como idea y no se toca.


## 25 · Venta directa por checkout: webhook de Hotmart (ADR 0133) · 16-nov

Un formulario que termina en un link de pago (LiderArte, creador E) ya no espera a un closer: la pasarela confirma
el pago y el deal cae en Students sin dueño. D1 a D6 decididas por desarrollo el 16-nov. Arrancan ya, en paralelo: 448 a 450
(lado Hotmart) y 451 (motor). 455 las une; 454 espera el acceso a Hotmart.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 448 | [El webhook de Hotmart entra, se guarda y se procesa una vez](./448-webhook-de-hotmart.md) | — | descartado · 8-dic (decisión de desarrollo): LiderArte no vende por Hotmart · antes: en main · 8-dic (auditoría del tracker): código en e888ee1b y migración 0150; 0 compras en producción, espera el acceso a Hotmart (454) · antes: todo |
| [x] | 449 | [La oferta de la compra dice programa, monto y moneda](./449-la-oferta-dice-que-se-vendio.md) | 448 | descartado · 8-dic (decisión de desarrollo): LiderArte no vende por Hotmart · antes: en main · 7-dic · limpieza (README §28) · antes: todo |
| [x] | 450 | [El comprador se empareja con su lead, o espera en la bandeja](./450-emparejar-el-comprador.md) | 448 | done · 7-dic · `tests/pagos-emparejar.test.ts` · antes: todo |
| [x] | 451 | [La venta directa: abono del sistema y flecha a Ganado sin dueño](./451-venta-directa-en-el-motor.md) | — | done · 16-nov · migración 0148 |
| [x] | 452 | [La venta directa se lee como tal en el Hub, Students y Deals](./452-la-venta-directa-en-metricas-y-pantallas.md) | 451 | descartado · 8-dic (decisión de desarrollo): LiderArte no vende por Hotmart · antes: todo · **2-dic (hub-simple §6): sigue; la venta directa se ve dentro de Ventas, como «Sin llamada»** |
| [x] | 453 | [Reembolso y contracargo: una persona escoge](./453-reembolsos-de-la-pasarela.md) | 455 | **reemplazado · 7-dic** · fusionado en 242 · antes: todo |
| [x] | 454 | [Conectar el Hotmart de LiderArte y recuperar las compras que ya pasaron](./454-conectar-hotmart-de-liderarte.md) | 455 | descartado · 8-dic (decisión de desarrollo): LiderArte no vende por Hotmart · antes: todo · espera acceso a Hotmart |
| [x] | 455 | [Una compra de Hotmart recorre todo: del webhook a Students](./455-la-compra-recorre-todo.md) | 448 a 451 | **reemplazado · 7-dic** · fusionado en 448 · antes: todo |
| [x] | 456 | [La venta cuenta por el día de su primer pago](./456-la-venta-por-el-primer-pago.md) | — | done · 9-dic · p95 medido sin índice (Hub 2,1 s; el primer pago 0,23 ms) · aviso a gerencia enviado por desarrollo |

## 23 · Onboarding de un programa (ADR 0132) · 14-nov

Análisis en `docs/onboarding-de-programa.md`. Dos carriles: ficha (430 → 432 → 433) y navegación (431 → 434).

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 430 | [Un registro de pasos de configuración del programa](./430-registro-de-pasos-de-configuracion.md) | — | done · 14-nov · checkpoint `cp-20261114-2` |
| [x] | 431 | [El estado del programa decide las tabs](./431-el-estado-del-programa-decide-las-tabs.md) | — | done · 8-dic · recorrido en dev:local con un inactivo |
| [x] | 432 | [La ficha de un programa activo en tres pestañas](./432-ficha-del-programa-en-tres-pestanas.md) | 430 | done · 8-dic · recorrido visual en claro, oscuro y 375 px |
| [x] | 433 | [El recorrido de configuración de un programa inactivo](./433-recorrido-de-configuracion-del-programa.md) | 430, 432 | done · 8-dic · `test:humo` reemplazado por el recorrido a mano en `dev:local` (desarrollo) · antes: en main · 14-nov · CI verde; faltan los recorridos de su Done cuando |
| [x] | 434 | [El alta de un programa sin pedir el slug](./434-alta-de-programa-sin-slug.md) | 431 | done · 8-dic · programa creado en dev:local |

## 24 · Rendimiento: conexión, consultas, render y cliente · 14-nov

Mediciones y causa raíz en `docs/estudio-rendimiento-y-conexion.md` (§13). Orden: 435 → 436 → (437 → 438 → 444) y, en
paralelo tras el 436, 439, 440, 442 y 443 → 441 → 445. El 446 es independiente. Cierra el 243.

**Cómo retomar (pegar en una sesión nueva):** "Lee AGENTS.md, `docs/estudio-rendimiento-y-conexion.md` §13 y el
ticket `docs/tasks/<N>-….md`. Impleméntalo con `/delegate` (Codex), verifica contra su Done cuando y márcalo en el
tracker." Una sesión por ticket.

**Carriles en paralelo** (el reparto es por archivos, AGENTS.md):
- Ya, a la vez: **435** (dueño de `lib/db/`) y **446** (solo `lib/calendly/`).
- Tras el 435: **436 y luego 440** en la misma sesión (los dos tocan `lib/db/index.ts`); **441** lo hace la sesión principal.
- Tras el 436, cuatro carriles a la vez: **A** 437 → 438 → 444 (Hub y `lib/queries/`) · **B** 439 (`salud-fuentes`,
  `nerd-stats`, `leads.ts`) · **C** 442 → 443 (enlaces y componentes cliente; van en fila porque tocan los mismos
  archivos) · y el 440 si no salió antes.
- Al final: **445**.

**Modo rápido (desarrollo, 14-nov: menos tests, enviar antes).** Por ticket se exige solo: typecheck, lint, build si toca un
componente cliente, y **la medición antes y después** de su Done cuando. De tests nuevos quedan únicamente el
presupuesto de consultas (436) y el bucle de conexión (435), que es lo que impide retroceder sin error visible. Los
tests de paridad se cambian por comparar la salida vieja y la nueva una vez, en la sesión, antes de borrar la vieja.
Los demás guardianes (tiempo máximo, enlaces, peso de cliente, caché, N+1) se escriben juntos en el 445.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 435 | [La app se conecta con `pg`: un pool por proceso](./435-conexion-con-pg.md) | — | done · 8-dic · rutas con sesión en producción y 24 h sin 5xx |
| [x] | 436 | [Cada petición dice cuánto costó](./436-costo-por-peticion-medido.md) | 435 | done · 7-dic · medidor en producción y presupuesto por el guardián del 447 · antes: en curso · 17-nov · medidor en producción y tabla p50/p95 en el estudio §13.8; falta el presupuesto de 15 rutas (lo cubre el guardián del 447) |
| [x] | 437 | [Una lectura se hace una vez por solicitud](./437-una-lectura-por-solicitud.md) | 436 | done · 15-nov · 0 idénticas en todas las rutas del estudio (dev:local), abono probado sin recargar, CI verde (282c34e2) |
| [x] | 438 | [El Hub consulta por conjunto, no por elemento](./438-hub-sin-n-mas-uno.md) | 437 | done · 8-dic · cerrado en consultas (decisión de desarrollo): topes con su porqué, claro y oscuro sin diferencias del 438; el p95 de Pauta pasó al 524 (es CPU del render, no consultas) · antes: 17-nov · fases A y B1 en main (PR 31, `e3453b6d`, CI verde) |
| [x] | 439 | [Salud de fuentes y Nerd Stats cuentan en SQL](./439-salud-de-fuentes-y-nerd-stats-en-sql.md) | 436 | done · 7-dic · `tests/presupuesto-de-consultas.test.ts`, medido 15-nov · antes: en curso · en main · 15-nov · medido en producción 1,4 s (≤ 2 s) y alarmas idénticas; sin índice de `entregas_webhook` (descartado, medido); falta el checkpoint verde |
| [x] | 440 | [Una petición lenta falla en segundos y con mensaje](./440-fallar-rapido.md) | 435 | done · `error.tsx` visto en dev:local; topes medidos contra el pooler (query_timeout 15 s + SET LOCAL) |
| [x] | 441 | [La función junto a la base y la cuenta de conexiones](./441-region-y-presupuesto-de-conexiones.md) | 435, 436 | **reemplazado · 7-dic** · fusionado en 471 · antes: todo · operación, sesión principal |
| [x] | 442 | [Qué enlaces precargan se decide](./442-prefetch-decidido.md) | 436 | **reemplazado · 7-dic** · fusionado en 471 · antes: en curso · código listo, falta medir con el 436 en producción |
| [ ] | 443 | [El navegador recibe solo lo que la pantalla usa](../../tasks/443-peso-del-cliente.md) | 436 | todo |
| [ ] | 444 | [Lo que casi no cambia se lee de caché](../../tasks/444-cache-de-lo-que-casi-no-cambia.md) | 437, 438 | todo |
| [x] | 445 | [El contrato de rendimiento, escrito y vigilado](./445-contrato-de-rendimiento.md) | 435 a 442 | done · 8-dic · filas y texto en `docs/agents/contratos.md`, inventario de Vercel en el estudio §14.6 (14 rutas, todas sobre el tope del guardián, no comparable); 443 y 444 siguen abiertos aparte · antes: en curso · 7-dic · guardián `n-mas-uno` como test (`tests/n-mas-uno-guardian.test.ts`), mordido en los dos sentidos · antes: 17-nov · escrito lo real de hoy (filas de 435, 437, 439, 440, 447 y 438 parcial, estudio §14); falta el cierre del 438 y 441 a 444 |
| [x] | 446 | [El cron de Calendly falla todos los días](./446-cron-de-calendly-falla-a-diario.md) | — | done · 9-dic (decisión de desarrollo): corrida del 9-dic 8:00 a. m. Bogotá con 200 (`vercel logs --query cron/calendly`, 08:00:31) · antes: en main · 8-dic · pieza 4 en main (#246, b5bcb6b9, paridad varias citas en producción); falta el 200 del cron del 9-dic 13:00 UTC | |
| [x] | 447 | [Una página no repite una consulta: contrato y guardián por página](./447-guardian-de-consultas-por-pagina.md) | 437 | done · 7-dic · guardián en `tests/consultas-por-pagina.test.ts` · antes: en main · 17-nov · fase 2 en main (`24e9f2a4`, CI verde): 22 páginas más y prueba de que ninguna crece con las filas; falta cubrir `/p/[programa]/hub`, que se cubre en el 438 |
| [x] | 524 | [Hub › Pauta responde en menos de 3 s con 30 peticiones a la vez](./524-p95-de-pauta.md) | 438 | done · 8-dic · p95 con 30 sobre main 3667aa1d: 2,4 a 2,6 s en las dos rutas de Pauta (meta 3 s) · paso 1 #201 (fechas), paso 2 #202 (evidencia al abrir la celda) · antes: 11 a 14 s |
| [ ] | 526 | [Cero consultas repetidas, y cada pantalla lo más rápida posible](../../tasks/526-cero-duplicacion-y-todo-rapido.md) | 445, 436 | en curso · 8-dic · pedido de desarrollo («No puede haber redundancia, ineficiencia y duplicación») · fase 1 en main (#237: el re-render tras una acción leía sin memoria; local 230 → 49 consultas en `/mi-espacio`) y medidor entre copias (#238); falta la medición de 24 h en producción |

## 22 · Pedidos del 11-nov (operaciones y Paid Media) · 12-nov

Lo que no tenía ticket. Las alertas cada hora quedaron como configuración (268), sin ticket. El push de recién agendado
y el texto del push 1 los hace desarrollo en el repo de Juanito. El programa de creador E es configuración
(`operations.md` §2.1). Las confirmadas van por el 421.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 423 | [La plataforma de pago es obligatoria en el abono, y el link de pago sale del formulario](./423-plataforma-obligatoria-en-el-abono.md) | — | done · 12-nov · checkpoint `cp-20261112-2` · D-1 sí (el closer crea o vincula plataforma desde el abono), D-2 no rellenar: varios abonos vigentes sin plataforma (ComunicArte 37, Confianza 11, Tactical 5) · ADR 0034 enmendado |
| [x] | 424 | [La historia del lead se descarga desde la lista que ya abre cada cifra](./424-la-historia-del-lead-exportable.md) | — | done · 9-dic (decisión de desarrollo): desarrollo lo cierra sin esperar la confirmación de media B · antes: en main · 12-nov · D-1 con monto y D-2 con contacto en el archivo (ADR 0052 enmendado), D-3 Registros · falta el sí de media B con una semana real | |
| [x] | 425 | [Alertas técnicas por WhatsApp: registro en el CRM, entrega por Juanito](./425-alertas-tecnicas-por-whatsapp.md) | — | done · 13-nov · en producción y probado de punta a punta (CRM 1fcdbfd7, Juanito a331770) |
| [x] | 426 | [Silencio global de 3 h y cierre del día por Juanito](./426-silencio-global-y-cierre-del-dia.md) | 425 | done · 8-dic · el cierre de las 9:00 p.m. llega a diario al grupo desde el 26-nov |
| [x] | 427 | [El PDF del reporte diario trae todos los programas](./427-pdf-del-reporte-diario-de-todos-los-programas.md) | 373 | **reemplazado · 2-dic** · se retira /hub/reporte en el 506 (D-7) (hub-simple §6) · antes: en curso · 13-nov · carril H · **14-nov: `/hub/reporte` en producción (`f24c3502`); falta validación de operaciones antes del 30-nov, «meta de la semana a la fecha», rótulos «hoy» y la vista de impresión** |
| [x] | 428 | [Juanito avisa por WhatsApp los registros pendientes de cada closer](./428-push-de-juanito-por-registros-pendientes.md) | 390 | done · 9-dic (decisión de desarrollo): los envíos confirmados bastan; preguntar a las closers, D-4 y N8 salen del alcance · antes: en main · 7-dic · limpieza (README §28) · antes: en curso · 13-nov · carril H · **14-nov: lado CRM en main (`dc7ba64b`, migración 0144 aplicada); falta Juanito (8:00 y 18:00), WhatsApp de cada closer, alerta «comprobante por confirmar» y probar de punta a punta** | |
| [x] | 429 | [Tres textos del registro que no tienen fuente](./429-textos-sin-fuente-del-registro.md) | 419 | done · 8-dic (auditoría del tracker): opción B en main (#38, 6b09d77b), sin nota provisional · antes: todo · 13-nov · carril D · Envíos, compensación de `objetivo_semana` y `agendas_meta` · **14-nov: tres filas respaldadas (`f2372cc3`); D-1 respondido por desarrollo (14-nov): Envíos cuenta completos y parciales, las dos cifras a la vista; falta el código** |

## 21 · Una forma de métrica y Pauta en dos vistas (10-nov) · ola O12, dos personas

Norte visual aprobado por desarrollo el 10-nov, tal cual: [`docs/bocetos/una-forma-de-metrica.html`](../../bocetos/una-forma-de-metrica.html);
en palabras: [`docs/diseno-cifra-y-pauta.md`](../../diseno-cifra-y-pauta.md). Reparto en [`plan-reparto.md`](../plan-reparto.md) §4, ola O12.
Los rótulos y fórmulas de D-A a D-E ya están decididos y en `main` (403 F1 a F3, 10-nov).

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 419 | [La Cifra: una forma de métrica y su explicación, en todo el Hub](./419-la-cifra-una-forma-de-metrica.md) | — | **reemplazado · 2-dic** · se cierra con lo hecho; lo que faltaba pasa a 504, 506 y 508, o se va con Hoy (hub-simple §6) · antes: en curso · 10-nov · carril P (compañero) · **14-nov: E-3 Comercial desbloqueado (fichas de los recorridos en `5676be06`); E-3 Dinero empujado (`1f0111f1`)** · evidencia de agendas desbloqueada el 11-nov (ADR 0038) · **enmendado 13-nov (desarrollo: sí, antes de seguir con Pauta):** el alcance pasa a TODO el Hub; fases E-0 a E-8 en el ticket (texto de cada explicación a la ficha y borrar el puente, constructores por pestaña, Comercial → Dinero → Hoy → "¿Vamos a llegar?", `/hub`, Mi espacio, borrar lo viejo y guardián); DC-1 a DC-4 respondidas el 13-nov (el botón Info se retira) |
| [x] | 420 | [Hub › Pauta en dos vistas, con la forma aprobada](./420-pauta-en-dos-vistas.md) | 419 | done · 8-dic · `test:humo` reemplazado por el recorrido a mano en `dev:local` (desarrollo) · antes: en main · 8-dic (auditoría del tracker): #196, #197 y #179 en main; falta repetir `test:humo` · antes: en curso · 11-nov · carril P · dos vistas, ritmo, Origen y calidad, gráfica diaria, resumen y «Ver solo» completo (cuenta, canal, campaña, conjunto, anuncio; 7-dic); faltan los atajos de 7, 14 y 28 días y build/humo · **2-dic (hub-simple §6): sigue; se enmienda su §4.1: el cumplimiento se va a Objetivos (505)** |
| [x] | 414 | [Tabla de Pauta por día](./414-tabla-de-pauta-por-dia.md) | 412, 419 | done · 9-dic (decisión de desarrollo): desarrollo acepta la tabla como está; el chip «Cambio contra el día anterior» queda fijo (la comparación va siempre) · antes: en main · 8-dic (auditoría del tracker): código en main (#175); falta comparar con el boceto · antes: en curso · carril P · cuadre con el Excel espera DM-8 · enmendado 13-nov: toda celda que abre lista cuenta lo mismo que su lista (test exhaustivo por `ClavePautaSemanal`, hecho 7-dic; falta solo comparar lado a lado con el boceto) · **2-dic (hub-simple §6): sigue; su bloque Comercial lo cambió el 507 (4-dic, fórmulas del Excel) y su fila Agendadas el 503** | |
| [x] | 416 | [Pauta por cuenta](./416-pauta-por-cuenta.md) | 412 | done · 8-dic (decisión de desarrollo): desarrollo acepta la presentación Total / Por cuenta (Q-8) · antes: en main · 7-dic · carril P · tabla Por cuenta, Ver por Cuenta y Ver solo › Cuenta hechos y comparados con un test; Q-8 respondida (17-nov), falta que desarrollo vea la presentación |
| [x] | 415 | [Costo por venta (CAC) de Pauta](./415-costo-por-venta-de-pauta.md) | 412 | done · 14-nov · checkpoint `cp-20261114-2` · 13-nov · carril P · todas las casillas: fila, ficha, diccionario, tests y estado contra objetivo (migración 0136 aplicada en producción con el ok de desarrollo) |
| [x] | 417 | [Plan de inversión diario y diferencia contra el plan](./417-plan-de-inversion-diario.md) | 414, 416 | done · 9-dic (decisión de desarrollo): desarrollo lo cierra sin esperar el primer plan real cargado · antes: en main · 8-dic: #242 en main y 0177 aplicada; falta verlo con el primer plan real que cargue Pauta | |
| [ ] | 418 | [Cuadre del Excel y retiro](../../tasks/418-cuadre-del-excel-y-retiro.md) | 414, 415, 416 | todo · carril H (desarrollo con Paid Media) |
| [x] | 421 | [Una sola cita con estados, y la cita confirmada](./421-cita-confirmada-y-una-sola-cita.md) | — | done · 7-dic · ADR 0146 aceptado por desarrollo, cifra del Hub = base en producción, #170 y #182 (dbb9c78c) · fase 2: Confirmadas como línea de Citas en Comercial · 17-nov: fase 1 con migración 0151 aplicada · **2-dic (hub-simple §6): sigue; el 502 hace real su estado Reagendada; Confirmadas entra como línea del panel de Citas, no como tarjeta** |
| [x] | 422 | [Hub de todos los programas: la Pauta con la misma forma, sin cruzar programas](./422-hub-de-todos-los-programas-pauta.md) | 419, 420 | **reemplazado · 4-dic** · lo cerró el 508 (Pauta de `/hub` con totales, comparativo y detalle por programa) · antes: en curso · 18-nov · `/hub` Pauta enlaza a cada programa (tope 167); franja, gráfica y tabla por programa esperan el cargador por conjunto (438) · nace del 403 · DT-1 a DT-3 decididas (10-nov, con la recomendación) · sin migración · enmendado 13-nov: costura con el 419 E-4 (Hoy, Comercial y Dinero de `/hub`); primero este, después E-4 · **2-dic (hub-simple §6): sigue dentro del 508** |

## 20 · Entrega del Hub a Gerencia (weekly con gerencia, 3-nov) · PRIORIDAD ÚNICA DEL HUB

Plan, trazabilidad cita por cita y decisiones en [`docs/hub.md`](../hub.md) §0. Fase 1 en este orden (352 → 374 y 377 → 369, 371 y 372 → 370 y 373); nada más del componente 9 se toca hasta su
checkpoint verde. El 352 conserva su fila en el §9 (fase 1, paso 1, decisiones cerradas el 3-nov); 353, 354 y 356 pasan
a fase 2.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 374 | [El Hub habla un solo idioma](./374-el-hub-habla-un-solo-idioma.md) | — | done · 3-nov · reemplaza al 357 |
| [x] | 377 | [Los filtros del Hub: periodo, cohorte y closer, separados](./377-filtros-del-hub-periodo-cohorte-y-closer.md) | 352 | done · 9-nov · recorrido hecho (humo sin correr) · antes: todo · fase 1, paso 2 · absorbe al 251 |
| [x] | 369 | [Vendido, Recaudado y Por cobrar](./369-vendido-recaudado-y-por-cobrar.md) | 377, 352, 374 | done · fase 1, paso 3 |
| [x] | 371 | ["¿Vamos a llegar?": el bloque fijo de metas](./371-vamos-a-llegar-el-bloque-fijo-de-metas.md) | 352 | done · 4-nov · fase 1, paso 3 · absorbe al 253 |
| [x] | 372 | [Comercial con su periodo, y los parciales aparte](./372-comercial-con-su-periodo-y-parciales-aparte.md) | 377 | done · 4-nov · fase 1, paso 3 |
| [x] | 370 | [Gráficas que siguen los filtros, en cupos o en plata](./370-graficas-que-siguen-los-filtros.md) | 377, 369 | done · 12-nov · checkpoint `cp-20261112-1` · recorrido en claro, oscuro y 375 px (H4) y enmienda N8 de los interruptores · alcance 6 (comparar contra producción) queda sin casilla · absorbe al 256 |
| [x] | 373 | [Hub › Hoy es el reporte diario de operaciones, y se descarga en PDF](./373-hoy-es-el-reporte-diario.md) | 352, 369, 371 | done · 9-nov · cierre de la Ola 1 |
| [x] | 378 | [Hub › Hoy legible y configurable](./378-hoy-legible-y-configurable.md) | 373 | done · 9-nov · cierre de la Ola 1 |
| [x] | 379 | [Hub › Comercial se entiende a la primera](./379-comercial-se-entiende-a-la-primera.md) | 372 | done · 9-nov · cierre de la Ola 1 |
| [x] | 381 | [Hub › Comercial: datos confiables, una sección por pregunta y el Info único](./381-comercial-datos-confiables-y-por-secciones.md) | 379 | done · 9-nov · cierre de la Ola 1 |
| [x] | 380 | [Hub › Dinero legible](./380-dinero-legible.md) | 369, 370, 371 | done · 9-nov · cierre de la Ola 1 |
| [x] | 382 | [Un solo alta de usuarios, abierta a todo gerente](./382-alta-unica-de-usuarios.md) | — | done · 9-nov · cierre de la Ola 1 |
| [x] | 375 | [El ROAS que espera sus citas, y el proyectado](./375-roas-que-espera-sus-citas-y-el-proyectado.md) | 351, 353, 355, 377 | done · 9-nov · cron diario + tabla `proyecciones_roas` (0130, 0131) · ADR 0126 · CI verde `e2f25f52` · recorrido local hecho, humo sin correr |
| [x] | 412 | [Pauta y Origen, una sola pestaña: el Excel de pauta sale del CRM](./412-pauta-y-origen-una-sola-pestana.md) | 355, 370, 371, 375, 377 | done · 9-dic (decisión de desarrollo): el CRM es la fuente de verdad (Q-2): el cuadre con el Excel y las ventas de ComunicArte salen del ticket · antes: en main · 9-nov · migración 0132 aplicada; A a E integradas en main · cuadre del 12-nov (H4): Tactical 12 a 18-oct cuadra en inversión y el ROAS se explica (Excel cuenta todas las ventas en COP); ComunicArte trae varias ventas en el Excel contra 28 en el CRM, pregunta a Paid Media · falta esa respuesta, la tabla semanal en producción fila por fila y la nota del ROAS en «Cómo se calcula» | |
| [x] | 376 | [Productos y SKUs: qué compró cada persona](./376-productos-y-skus.md) | 377, 369 | done · 9-dic (decisión de desarrollo): tests del Done en #258, recorrido de closer en dev:local · antes: en main · 8-dic (auditoría del tracker): 463 hecho (0164); faltan el recorrido de closer (464), 465 contra el 525 y la verificación del 459 · 7-dic · limpieza (README §28) · antes: en curso · 459 a 462, 464 y 465 en main (PR 59 a 65, 20/21-nov) · 0158 y 0159 aplicadas · falta 463 y los recorridos en producción | |
| [x] | 525 | [La cohorte deja de ser un objeto del CRM; todo se busca y filtra por SKU](./525-la-cohorte-deja-de-ser-objeto.md) | 376 | done · 8-dic · pedido de desarrollo; ADR 0151 · **8-dic: fases 1 a 5 en main (#222 a #228) con recorrido visual; 0174, 0175 y 0176 aplicadas en producción** |
| [x] | 527 | [Gerencia audita la comisión de los closers línea por línea](./527-auditoria-de-comision-por-linea.md) | 520, 525 | done · 8-dic · pedido de desarrollo: se conserva la regla (comisión sobre líneas vendidas) y gerencia detecta las líneas que pagan sin abono propio · consulta única, Hub › Dinero › Comisión por closer y `comision_por_linea` en un PR |
| [ ] | 459 | [376 › Popup "Nuevo SKU"; el ciclo nace con él; sale la pantalla de cohortes](./376-productos-y-skus.md#459--popup-nuevo-sku-y-el-ciclo-nace-con-él-urgente-antes-del-10-dic) | 376 corte 1 | en curso · en main (PR 59, 0157) · falta el recorrido en producción · agrupado en G1 |
| [ ] | 460 | [376 › Líneas en la ficha del deal y abono por línea](./376-productos-y-skus.md#460--líneas-en-la-ficha-del-deal-y-abono-por-línea-antes-corte-2-pasos-2-3-5-y-6) | 459 | en main (PR 64) · re-colgado: el 24-dic no queda en producción ningún SKU `sin_clasificar` ni abono sin línea · agrupado en G2 |
| [ ] | 461 | [376 › Dinero sin ticket del programa: precio de referencia y comisión por línea](./376-productos-y-skus.md#461--dinero-sin-ticket-del-programa-precio-de-referencia-y-comisión-por-línea) | 459 | en main (pasos 1, 2 y 4 PR 60; paso 3 PR 65, D9 confirmado, 0159 aplicada) · `deals.comision_porcentaje` sin lectores, sale en el 463 · agrupado en G3 |
| [ ] | 462 | [376 › Hub, ficha del lead, Students y MCP por SKU](./376-productos-y-skus.md#462--hub-ficha-del-lead-students-y-mcp-por-sku-antes-corte-3-pasos-1-2-4-5-y-6) | 460, 461 | en main (PR 61 y 65): filtros, Compras, dinero por línea, SKUs vendidos, Students por SKU · falta test propio de Students agrupado · agrupado en G3 |
| [x] | 463 | [376 › Migración de retiro: productos, ticket y % del programa, precio de la cohorte](./376-productos-y-skus.md#463--migración-de-retiro-destructiva-al-final) | 459 a 462 | done · 8-dic (auditoría del tracker): #73 (8cff9556), migración 0164 aplicada: en producción ya no existen `productos`, `ticket_usd` ni `precio_usd` · antes: todo · migración destructiva · agrupado en G3 |
| [ ] | 464 | [376 › El ciclo del deal lo define su SKU; SKUs predeterminados; filtros de Deals por SKU](./376-productos-y-skus.md#464--el-ciclo-del-deal-lo-define-su-sku-skus-predeterminados-adr-0140) | 459, 460 | en main (PR 58 y 64, 0158 aplicada: 4 predeterminados) · falta recorrido en producción con un closer · agrupado en G1 |
| [ ] | 465 | [376 › Un ciclo nuevo hereda los umbrales del anterior](./376-productos-y-skus.md#465--un-ciclo-nuevo-hereda-los-umbrales-del-anterior-adr-0141) | 461 | en main (PR 63) · falta que gerencia cree un ciclo y vea los umbrales heredados · agrupado en G1 |
| [x] | 470 | [A futuro y motivos libres](./470-a-futuro-y-motivos-libres.md) | — | done · 7-dic · PR #77, ADR 0143 · antes: en curso · PR abierto · ADR 0143 |
| [x] | 471 | [Bajar el egress de Supabase y el costo de Vercel](./471-bajar-egress-de-supabase-y-costo-de-vercel.md) | — | done · 9-dic (decisión de desarrollo): panel de Supabase del 9-dic: 5,59 GB del 1 al 9-dic (~0,66 GB/día); la meta del −60 % no se cumplió, pero con Pro (250 GB por ciclo) basta · antes: en main · medición del 7-dic: Meta −57 % (24 h) y −42 % (semana), top −5 % y −34 %; `cle1` confirmada; falta el panel de Supabase (desarrollo) · antes: en curso | |
| [x] | 472 | [Optimizar las consultas de la base](./472-optimizar-consultas-de-la-base.md) | — | done · 8-dic · Calendly 0,03 a 12,6 ms de promedio en la ventana desde el reset del 1-dic (meta 20, antes 42 a 258); solo quedan los avisos aceptados (6 de 0011 y `btree_gist`) · antes: en main · 7-dic · 0170 aplicada |
| [x] | 474 | [Las lecturas del MCP calculan el alcance desde el rol, no desde cookies](./474-mcp-alcance-de-lectura-desde-el-rol.md) | 386 | done · 7-dic · PR #167 · hallado al cerrar el 386 (1-dic) · ADR 0144 · `buscar`, `tablero_de_deals` y `ficha_de_deal` calculan el alcance desde el rol del contexto |

## 1 · Entrada y lead

31 tickets, 2 abiertos. Un ticket que aparecía en dos épocas conserva sus dos filas.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 006 | [Historial de una persona](./006-historial-persona.md) | 005 | done · 17-sep (`/personas/[id]` de solo lectura; se entra desde el buscador de `/mi-dia`; sin migración) |
| [x] | 016 | [Plantilla de lead + fuentes configurables](./016-fuentes-configurables.md) (ADR 0019) | 014 | done · 19-sep (migración 0018 en `dev` y `production`; `/ajustes/fuentes` deja de ser solo lectura; mapeo combinado campo por campo; una fuente ACTIVA siempre cuadra) |
| [x] | 026 | [Responsable + alta manual](./026-responsable-y-alta-manual.md) (ADR 0021) | 015 | done · 17-sep (sesión paralela C; migración 0010 en `dev` y `production`) |
| [x] | 034 | [Categorías de lead dinámicas](./034-categorias-de-lead-dinamicas.md) (ADR 0032) | 016 | **reemplazado · 21-sep** · absorbido por [plan-crm-v2](../plan.md): su alcance ES el insumo §2.2. El backfill desde `people.raw` ya NO aplica (el primer sync v2 reconstruye los envios desde la hoja) y `estado` enum→texto pasa al corte de la etapa 1. Nota previa: el más grande que queda · cierra F-01 y F-06 · desarrollo lo quiere en sesión propia · necesita migración |
| [x] | 036 | [`people` → `leads`, `estado` a texto, responsable fuera](./036-renombrar-people-a-leads.md) (E1-1) | — | done · 22-sep |
| [x] | 039 | [Una sola fuente de leads por programa](./039-una-sola-fuente-de-leads-por-programa.md) (E1-4) | 036 | done · 22-sep |
| [x] | 048 | [Una sola función de ingesta](./048-una-sola-funcion-de-ingesta.md) (E3-1) | 042 | done · 28-sep · cierra con el traslado (111): `ingerirEntradas` la llaman el webhook y el traslado |
| [x] | 049 | [El Envío con todas las columnas](./049-el-envio-con-todas-las-columnas.md) (E3-2) | 048 | done · 28-sep · cierra con el traslado (111); migración 0022 ya en producción |
| [x] | 050 | [Identidad del Lead: el teléfono une **y marca**](./050-identidad-del-lead.md) (E3-3) | 048 | done · 28-sep · `resolverIdentidad` en `ingerirEntradas`; el traslado midió 69 uniones por teléfono y 2 teléfonos de otro lead (para el gerente, etapa 6) |
| [x] | 051 | [El Estado del lead es el que manda el formulario](./051-el-estado-del-lead-desde-el-envio.md) (E3-4) | 049, 050 | done · 27-sep noche · `lib/ingesta/estado.ts` traduce, no califica; T2 desconectado; migración 0027 en `dev` |
| [x] | 052 | [La regla de creación y movimiento de deals](./052-regla-de-creacion-y-movimiento-de-deals.md) (E3-5) | 051, 045 | done · 28-sep: la cita se lee en Calendly antes de la transacción (`lib/calendly/resolver-cita.ts`); cita vigente → Agendado con su llamada (`calendly:<uuid>`); cancelada, no encontrada o error → Pendiente Setteo con nota del sistema en el deal (migración **0032**). Falta el envío real, que es del 106 |
| [x] | 053 | [Zona horaria por fuente](./053-zona-horaria-por-fuente.md) (E3-6) | 039, 049 | reemplazado · 28-sep · el sync de Sheets se descarta (desarrollo); lo retira el 108 |
| [x] | 054 | [Configurar una fuente sin adivinar](./054-configurar-una-fuente-de-verdad.md) (E3-7) | 039 | reemplazado · 28-sep · el sync de Sheets se descarta (desarrollo); lo retira el 108 |
| [x] | 055 | [Alertas: una fuente se rompe, no se apaga](./055-alertas-y-fuente-rota.md) (E3-8) | 054 | reemplazado · 28-sep · el sync de Sheets se descarta (desarrollo); lo retira el 108 |
| [x] | 056 | [El sync se dispara por capas](./056-disparo-del-sync-por-capas.md) (E3-9) | 048 | reemplazado · 28-sep · el sync de Sheets se descarta (desarrollo); lo retira el 108 |
| [x] | 072 | [Base de Leads con filtros](./072-base-de-leads-con-filtros.md) (E6-4) | 069 | done · 1-oct · desarrollo B · tab Leads, filtros y separar/confirmar; recorrido en escritorio contra la base local sin errores de consola. El de 390 px se descartó (desarrollo B, 1-oct: ya no interesa) |
| [x] | 073 | [Ficha del Lead, con el diff entre envíos](./073-ficha-del-lead.md) (E6-5) | 072 | done · `cp-20261002-2` · 2-oct (desarrollo B; recorrido de la sesión principal, con dos arreglos de pantalla) |
| [x] | 091 | [`otrosProgramasDelCorreo`: visibilidad cruzada](./091-otros-programas-del-correo.md) | 073 | done · `cp-20261002-2` · 2-oct (desarrollo B) · el aviso en la ficha del lead; una consulta, ninguna métrica la usa |
| [x] | 105 | Cerrar: forjar la acción desde una sesión de closer | · | done · 28-sep: desarrollo lo forjó desde la vista closer; ni crear ni rotar |
| [x] | 105 | [La fuente webhook: un formulario es una fila](./105-la-fuente-webhook.md) | 048 | done · 28-sep: la forja desde una sesión de closer la hizo desarrollo |
| [x] | 106 | [La ruta del webhook y el adaptador de Typeform](./106-la-ruta-del-webhook-y-el-adaptador-de-typeform.md) | 105, 051 | done · 28-sep: envíos reales de los dos programas en producción. Cierre en el ADR **0058**: caja negra (migración **0034**), nombre del lead (**0033**), un solo mapeo webhook/hoja, variables genéricas, `xxxxx` = sin UTM, re-agenda crea su llamada, matriz de casos (`tests/webhook-matriz.test.ts`). Fuera: el parcial real (el equipo decide el Partial Submit Point) |
| [x] | 107 | [Una fuente que dejó de recibir se ve en la app](./107-aviso-de-fuente-sin-envios.md) | 106 | done · 28-sep · `lib/queries/salud-fuentes.ts` (calculado, nada guardado); marca por fuente y umbrales editables en `/ajustes/fuentes`; migración **0035** aplicada en producción |
| [x] | 108 | [Retirar el sync de Sheets](./108-retirar-el-sync-de-sheets.md) | 106 | done · 28-sep · cron, ruta manual, botón, `lib/sheets/sync.ts`, `plan-sync.ts`, `origen.ts`, scripts y sus tests fuera; `sync_runs` queda como historial. Falta quitar `CRON_SECRET` y `SHEET_ID_*` de Vercel (`GOOGLE_SERVICE_ACCOUNT_JSON_B64` se queda: probar una fuente de hoja la usa) |
| [x] | 110 | [La salud del CRM: cada entrega de webhook, a la vista](./110-la-salud-del-crm.md) | 106 | done · 28-sep · código, tests y `/ajustes/salud` en `main`; migración 0037 en producción; conciliación en 0 tras el traslado (ComunicArte [n]/2.739, Tactical [n]/3.304). El pulido de la pantalla va al 075 |
| [x] | 111 | [Traslado de leads y envíos desde Sheets](./111-traslado-desde-sheets.md) | 106, 048 | done · 28-sep · `npm run trasladar -- --aplicar` corrió en producción con el ok de desarrollo: varios leads de ComunicArte (con los 65 de Forms viejo, el 079) y [n] de Tactical; segundo ensayo = 0 nuevos. La ingesta escribe el resumen por lotes (ensayo de 12+ min a 2 min) |
| [x] | 117 | [Los estados de llegada por tabla, y los parciales por el webhook](./117-los-estados-de-llegada-por-tabla-y-los-parciales.md) | 115 | done · 6-oct · primer parcial real anotado (Confianza); destapó que Typeform mandaba High a todo parcial (la regla de la #8 solo miraba `score >= 0`): condición corregida en los tres formularios con el ok de desarrollo |
| [x] | 126 | [El embudo del formulario](./126-el-embudo-del-formulario.md) | — | done · 6-oct: A (por canal) y B (por pregunta, token en la fuente, 0071) en producción |
| [x] | 130 | [El adaptador de Dapta Forms](./130-el-adaptador-de-dapta.md) | 117 | done · 1-oct (desarrollo) · seis envíos reales en ComunicArte revisados en la base; 🩸 las UTM de Dapta se perdían (`utm.utm_source`), arregladas y verificadas en producción; contrato de proveedores con cuerpos reales |
| [x] | 131 | [Varios formularios activos por programa](./131-varios-formularios-activos-por-programa.md) | — | done · 30-sep · 0050 aplicada · el link de captación sigue en `programs.form_url` (A11) |
| [x] | 271 | [El adaptador de Form30x](./271-el-adaptador-de-form30x.md) | 130, 117 | done · 16-oct · fase A (0088) y fase B (`96ebaa2`): firma hex y adaptador real; ManuelTEST reprocesado en Agendado y anulado · ADR 0092; checklist en `operations.md` §2.2 |
| [x] | 272 | [Los parciales de Form30x, por la API](./272-los-parciales-de-form30x-por-la-api.md) | 271 | done · 16-oct · migraciones 0089 y 0090 · ADR 0093: lo dispara pg_cron en Supabase (`leer-form30x`, minutos 13 y 43, migración 0092; el workflow de GitHub se borró el 16-oct); primera corrida metió el parcial, la segunda no escribió nada |
| [x] | 273 | [Un gerente o un paid trafficker limitado a sus programas](./273-alcance-de-gerente-y-paid-trafficker.md) | 094, 173 | done · 20-oct · checkpoint `cp-20261020-1` · en CI · 16-oct · Codex + central · 0093 en producción · revisión adversarial: 3 hallazgos cerrados (un PT podía volverse developer; acciones de Programa forjables; directorio de usuarios) · falta el checkpoint verde |
| [x] | 274 | [El grupo del reporte vuelve al programa](./274-el-grupo-del-reporte-vuelve-al-programa.md) | 268, 269 | done · 20-oct · checkpoint `cp-20261020-1` · en CI · 16-oct · Codex + central · 0093 en producción · Juanito en PR (desplegar antes de poner un grupo en un programa) · falta el checkpoint verde |
| [x] | 151 | [Un reenvío sube la etapa de entrada y el CRM avisa los envíos repetidos](./151-el-reenvio-sube-la-etapa-de-entrada.md) | 142, 117 | done · `cp-20261002-3` · 2-oct · carril desarrollo · ADR 0073: S1 a S3 (solo sistema, solo hacia arriba, con nota), badge "N envíos" en tarjeta y ficha del deal, el parcial absorbido por su completo en la ficha del lead. Typecheck, lint, build y tests del cambio en verde; recorrido hecho (2-oct). |
| [x] | 203 | [Reinicio operativo de ComunicArte y Tactical Investor](./203-reinicio-operativo-comunicarte-tactical.md) | 096, 106, 110 | done · 7-oct · producción reiniciada en cero; webhooks y asignación por Calendly verificados; Comunícate con Confianza intacto |
| [x] | 209 | [Leads: "Mostrar respuestas del formulario" como columnas](./209-mostrar-respuestas-del-formulario-en-leads.md) | — | done · `cp-20261009-3` · 9-oct · implementó Kiro; la sesión principal corrigió (Canal visible por defecto, preferencia por `useSyncExternalStore`) y recorrió; cadenero PASS con notas · abiertas A-117 y verlo con setter A |

## 2 · Deal y motor de etapas

24 tickets, 2 abiertos.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 037 | [Las seis tablas del modelo nuevo](./037-las-tablas-del-modelo-nuevo.md) (E1-2) | 036 | done · 22-sep |
| [x] | 043 | [Las once etapas y la tabla de transiciones](./043-enum-de-etapas-y-tabla-de-transiciones.md) (E2-1) | 042 | done · 27-sep · `lib/deals/etapas.ts`, migración 0024 (Seguimiento; aplicada en `dev`) |
| [x] | 044 | [Requisitos de entrada por etapa](./044-requisitos-de-entrada-por-etapa.md) (E2-2) | 043 | done · 27-sep · `lib/deals/requisitos.ts`, por flecha y no por etapa |
| [x] | 045 | [`moverEtapa()` y su historial](./045-mover-etapa-y-su-historial.md) (E2-3) | 043, 044 | done · 27-sep · `lib/deals/mover-etapa.ts`, migración 0025 (aplicada en `dev`) |
| [x] | 046 | [Guardián: nadie escribe `deals.etapa` fuera del motor](./046-guardian-del-motor-de-etapas.md) (E2-4) | 045 | done · 27-sep · `tests/motor-etapas-guardian.test.ts` + reja en `lib/crm/rastro.ts` |
| [x] | 047 | [Saltos permitidos y retroceso con motivo](./047-saltos-permitidos-y-retroceso.md) (E2-5) | 045 | done · 27-sep · `abrirDeal()`: dónde nace un deal |
| [x] | 069 | [Kanban por programa](./069-kanban-por-programa.md) (E6-1) | 057, 097 | done · 29-sep · `/p/<programa>/deals`: tablero con arrastre nativo y menú "Mover a…", todo por `moverEtapa` desde una server action con el actor de la sesión; filtros por URL; `ETAPAS_EN_ORDEN` en `lib/deals/etapas.ts`. Login local para `dev:local`. Recorrido contra la base local con consola abierta (escritorio y 390 px emulados). Falta: probarlo en un celular de verdad y la vista tabla |
| [x] | 074 | [Ficha del Deal](./074-ficha-del-deal.md) (E6-6) | 069, 060 | done · 29-sep · `/p/<programa>/deals/<id>`: cabecera, llamadas, pago y abonos, actividades e historial en una pantalla; `editarDeal`, `anularDeal` (rechaza con abonos vigentes y anula en cascada sus llamadas), `registrarActividad`; `puedeTrabajarDeal` (`lib/deals/permiso.ts`) y `duenosPosibles` (`lib/deals/duenos.ts`) en un solo lugar. Recorrido contra la base local (escritorio y 390 px) y permiso mordido forjando la acción. 1.415 tests. Falta: celular de verdad y ver el prellenado de Compromiso Verbal con un deal Atendido |
| [-] | 075 | [Revisión profunda de TODA la UI](./075-revision-profunda-de-la-ui.md) (E6-8) | 069-074 | **descartado · 7-dic** · la revisión de UI la cubren la regla UI/UX de AGENTS.md y los recorridos de los tickets 500 a 516 · antes: en curso · 9-oct · desarrollo B · decisión de tests tomada (ADR 0083, humo de Playwright en verde con 3 roles × 2 tamaños); A-12 y A-17 arregladas; falta el recorrido a mano, el criterio de UI y A-03 en el paso de la cita de Mover |
| [x] | 103 | [El motor con las decisiones de desarrollo del 27-sep](./103-motor-de-etapas-decisiones-de-mani.md) | 045, 046, 047 | done · 27-sep · cohorte destino aparte, motivos por tipo, solo dueño y administradores mueven (el admin también los sin dueño), la llamada que cuenta es la más reciente, motivo al perder, datos en el mismo movimiento · migración 0026 en `dev` |
| [x] | 104 | [Las cuatro listas de motivos, desde lo que ya usan](./104-las-cuatro-listas-de-motivos.md) | 103 | done · 27-sep · 13 motivos estandarizados desde `_ListasDropdown`, cargados en `dev` con `npm run cargar-motivos`; falta correrlo en producción cuando exista |
| [x] | 128 | [Las alertas del Deal: qué urge y qué le falta para avanzar](./128-alertas-del-deal.md) | 074, 071, 135 | done · `cp-20261002-4` · 2-oct · desarrollo · alertas en la ficha del deal (rojo del Inbox, amarillo de `queLeFalta`, aviso en En gestión); el indicador del Kanban queda opcional en el ticket |
| [x] | 135 | [Atendido sin Grain](./135-atendido-sin-grain.md) | · | done · 1-oct · desarrollo · checkpoint `cp-20261001-1` · T7/T10 a `ambos`: a mano la última llamada vigente con fecha queda en show (fecha_llamada = cita) con rastro; `lib/queries/sin-grain.ts` es la única respuesta (`showsSinGrain` para el 095, `esAtendidaSinGrain` para 128/139); tarjeta "N de M" con su lista y Badge en la ficha. Recorrido en `dev:local` |
| [x] | 139 | [La ficha del deal por bloques](./139-ficha-del-deal-por-bloques.md) | 132, 134 | done · 1-oct · desarrollo · checkpoint `cp-20261002-1` · enmienda el 074: cabecera con nombre derivado, Origen con los UTM crudos, Perfil, Lead y contactos, Log agrupado por objeto y momento, Facturación. El recorrido dejó A-15 a A-17 (al 075) y A-18 (E9) |
| [x] | 140 | [Crear un deal a mano](./140-crear-un-deal-a-mano.md) | · | done · 2-oct · desarrollo B (ok de desarrollo) · "Nuevo deal" en el tablero de Deals: lead del programa o alta manual, `abrirDeal` en En gestión con historial y rastro, dueño = quien lo crea (ADR 0071 punto 6, también si es un gerente: ok de desarrollo). Lead con deal abierto: el rechazo lo enlaza y la base no se mueve; programa fuera del alcance: 404 sin escribir. `lib/deals/crear-a-mano.ts`, `tests/crear-deal-a-mano.test.ts` (14) |
| [x] | 142 | [Las etapas de 30X](./142-las-etapas-de-30x.md) | QM-10, QD-8 | done · `cp-20261002-2` · 2-oct (madrugada): las tres tandas en `main` y la **0058 aplicada en producción**. QM-10 en el ADR 0070; manual aprobado y D-1 a D-9 y QM-12 en el ADR 0071 · carril desarrollo |
| [x] | 143 | [Etiquetas y propiedades por etapa](./143-etiquetas-y-propiedades-por-etapa.md) | 142, QD-8 | done · 8-dic · recorrido en dev:local como gerente (cinco etapas en rojo; cohorte y área ya no aplican) |
| [x] | 153 | [Base local y lista de pruebas de la operación comercial](./153-base-local-y-pruebas-de-la-operacion-comercial.md) | 142, 151, 128, 118 | **reemplazado · 7-dic** · fusionado en 154 · antes: en curso · 2-oct: seed con las 11 etapas, deals por settear y no históricos (A-19 resuelta); lista de 33 pruebas recorrida entera por la sesión (recorridos 3 y 4, hallazgos A-19 a A-33 en `docs/anotaciones.md`). Falta: que desarrollo la recorra como closer · 15-oct: seed verificado contra las 88 migraciones en una base desechable, sigue válido; recorrer sobre una base recién sembrada · carril desarrollo |
| [x] | 155 | [Los hallazgos de UI de los recorridos 3 y 4](./155-hallazgos-de-los-recorridos-3-y-4.md) | 128, 153 | done · 2-oct · CI verde en `2854fef` · carril desarrollo · A-20 a A-33 (A-24, A-29, A-31 y A-33 entraron antes por O2-d `37f558c`, se conservó esa versión; A-23 descartada: se confía en el closer; A-30 sigue en el 078); `aceptaAbono` en `lib/deals/etapas.ts`, llamadas cuya hora ya pasó, alerta de atendida sin Grain, log "creado" solo el primer grupo · typecheck, lint y build en verde, tests del cambio al CI (swap); recorrido en `dev:local` · sin migración · S |
| [x] | 156 | [La operación comercial intuitiva](./156-operacion-comercial-intuitiva.md) | 155 | done · 8-dic · recorrido en dev:local closer y gerente, forjada 404; A-35 y A-36 reemplazadas por 423 y 168/176 |
| [x] | 160 | [Marcar una cortesía en el deal](./160-marcar-una-cortesia.md) | 142, 143 | done · `cp-20261003-1` · 3-oct (S3) · marca solo de quien administra; fuera de ventas, cierres y comisión; cifra aparte en el dashboard |
| [x] | 161 | [La alerta "agotó intentos"](./161-alerta-de-tres-intentos.md) | 128, 142 | done · `cp-20261003-1` · 3-oct (S3) · alerta roja al tercer intento en la etapa, en ficha e Inbox; un anulado no cuenta |
| [x] | 162 | [Una sola tarjeta de Transición, con botones de etapa redondos](./162-transicion-unica-y-botones-de-etapa.md) | 156 | done · `cp-20261003-1` · 3-oct (S1) · Transición con "Mover a" y "Registrar" (Contacto, Intento, Nota en las once etapas); Actividades solo lista; botones redondos de igual ancho; el Kanban abre el mismo pop-up. Recorrido de la sesión central hecho |
| [x] | 165 | [Crear la siguiente cohorte, y que Próxima cohorte respete la fecha](./165-la-siguiente-cohorte.md) | 142 | done · `cp-20261003-1` · 3-oct (S4) · "Crear C{n+1}" del administrador; selector solo futuras; retomar respeta el inicio de ventas (A-49, A-50); recorrido hecho |
| [x] | 211 | [La corte del deal la elige su dueño, y dos cortes venden a la vez](./211-la-corte-del-deal-la-elige-su-dueno.md) | — | done · `cp-20261009-3` · 9-oct · ADR 0080; implementó Codex; recorrido local (solape y cambio con nota); cadenero PASS |
| [x] | 213 | [Buscador en Deals: por nombre, correo o teléfono](./213-buscador-en-deals.md) | 207 | done · `cp-20261009-1` · 9-oct · implementó Codex, revisión y recorrido de la sesión principal; el texto no va en la URL (server action, como Leads) |

## 3 · Inbox

6 tickets, 0 abiertos.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 003 | [Pantalla /mi-dia](./003-pantalla-mi-dia-registro.md) | 002, 019, 015, 026 | done · 17-sep (buscador, registro y abonos sobre las mutaciones de 002/019/026; sin migración) |
| [x] | 066 | [Réplica de `🚨 Urgencias` con desglose UTM](./066-replica-de-urgencias.md) (E5-3) | 064 | done · `cp-20261002-4` · 2-oct · desarrollo B · Urgencias con desglose por canal y las dos cubetas |
| [x] | 070 | [Pendiente Setteo y Unclaimed](./070-pendiente-setteo-y-unclaimed.md) (E6-2) | 069 | done · 29-sep · `/p/<programa>/inbox`: Agendados sin dueño (por antigüedad) y Pendiente Setteo (score de Typeform desc, sin score al final, luego recencia), con el origen por UTM. `reclamarDeal` (fila bloqueada: el segundo reclamo es 409) y reasignar por `editarDeal`. El score entra por la llave `puntaje` del mapeo de la fuente (sin defecto). Implementó Kiro; revisión, recorrido local y reclamo forjado por la sesión principal. Score, calidad y valor configurados el 29-sep en las dos fuentes (`puntaje`, `leadQuality`, `leadValue`); 0041 aplicada en producción; fix del resumen del lead (`decideValores`). Leads previos recalculados. Falta: verificar con un envío nuevo; "quién lo trajo" (llega con el 086) |
| [x] | 071 | [El Inbox (antes Mis deals)](./071-mi-dia-del-closer.md) (E6-3) | 069, 061, 070, 096, 097 | done · 29-sep · código en `main`; recorrido visual funcional a 390 px realizado con consola y estados/interacciones revisados |
| [x] | 118 | ["Se perdió en el Calendly": urgente arriba del Inbox](./118-se-perdio-en-el-calendly.md) | 117 | done · `cp-20261002-4` · 2-oct · desarrollo · "se perdió en el Calendly" arriba del Inbox (D-7 del ADR 0071) |
| [x] | 201 | [Novedades de Deals y Calendly para el closer](./201-novedades-de-deals-y-calendly.md) | 183, 096, 157 | done · `cp-20261006-1` · 6-oct · 0072 aplicada en producción; CI verde (`76c921c`) |
| [x] | 275 | [Export CSV de los links de Grain](./275-export-csv-de-grain.md) | 098 | done · 16-oct · `d401229`, CI verde en `3b0795f` · recorrido local: gerente baja 6 de 6 con Grain (BOM, 404 a programa inexistente), closer solo lo suyo e ignora `?closer=` ajeno, filtros de fecha iguales a la lista; consola y servidor limpios |
| [x] | 277 | [Calls: fecha por llamada o por agenda, y filtro de cohorte](./277-calls-fecha-por-llamada-o-agenda-y-cohorte.md) | 275 | done · 16-oct · `e34693e`, CI verde en `e4afa69` · recorrido local: Fecha por Llamada/Agendada y Cohorte cambian la lista y el CSV, cohorte ajena vacía |
| [x] | 287 | [Grain con el anuncio de origen](./287-grain-con-el-anuncio-de-origen.md) | 277, 247 | **reemplazado · 7-dic** · fusionado en 350 · antes: todo · 19-oct · lista de pauta A; el análisis va por fuera (PT-60) |
| [x] | 270 | [La auditoría de Calendly en Webhook Health](./270-auditoria-de-calendly.md) | 096, 110 | done · 20-oct · checkpoint `cp-20261020-1` · en curso · 15-oct · en `main` (`267d514`), falta checkpoint · con datos reales: hoy 0 faltantes y suscripciones activas; el 4 y 6-oct quedaron varias citas sin llamada por el corte del 203, creadas como Cerrada en su deal con el ok de desarrollo |
| [x] | 205 | [Desde una suelta se crea el deal o se asocia a uno existente](./205-crear-o-asociar-deal-desde-la-suelta.md) | 096, 098, 157 | done · `40aeff2` · `cp-20261009-1` · 8-oct · tests de la transacción, 409 sin escribir nada, 404 ajeno y lead reutilizado; el 409 ofrece "Asignar a un deal" · A-108 resuelta · cerrado en el tracker el 15-oct |
| [x] | 206 | [Una suelta se adopta por correo cuando llega el formulario](./206-adoptar-sueltas-por-correo.md) | 096, 052 | done · `40aeff2` · `cp-20261009-1` · 8-oct · el test va por `ingerirEntradas` (el escritor que llama el webhook), no por la ruta HTTP · A-109 resuelta · cerrado en el tracker el 15-oct |
| [x] | 210 | [El setter del programa recibe solo los deals sin agenda](./210-setter-del-programa-recibe-los-deals-sin-agenda.md) | 157 | done · `cp-20261009-3` · 9-oct · implementó Codex; 0073 aplicada; recorrido local; cadenero PASS con notas, corregidas en `36b6a7f` (rol revalidado, Asignarme todos ordenado y tolerante, la marca se limpia al quitar la membresía) · setter A setter en CA y TI con sus deals · abierta A-116 |

## 4 · Llamadas y Calendly

18 tickets, 3 abiertos. Un ticket que aparecía en dos épocas conserva sus dos filas.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 002 | [cohorteActiva + registrarLlamada](./002-cohorte-activa-y-mutacion-registro.md) | 018 | done · 17-sep (sesión paralela A) |
| [x] | 038 | [`calls` y `abonos` cuelgan del deal; `sales` se elimina](./038-calls-y-abonos-cuelgan-del-deal.md) (E1-3) | 037 | done · 22-sep |
| [x] | 057 | 057, 058 y 059 del carril de desarrollo en E1, adelantados y en `main` | · | done · 28-sep · migración 0036 aplicada con el ok de desarrollo (sin la tabla del 110, que lleva la 0037) |
| [x] | 057 | [Las Calls cuelgan del deal](./057-calls-colgadas-del-deal.md) (E4-1) | 052 | done · 28-sep · `agregarLlamada` y `completarAgendada` en `lib/deals/llamadas.ts`; migración 0036 |
| [x] | 058 | [Pegar el Grain = la llamada sucedió](./058-grain-significa-que-la-llamada-sucedio.md) (E4-2) | 057 | done · 28-sep · `pegarGrain`: show, fecha si faltaba y Atendido (T10/T7), en una transacción |
| [x] | 059 | [`no_show` y `cancelada` van a Re-agenda](./059-no-show-y-cancelada-van-a-reagenda.md) (E4-3) | 057 | done · 28-sep · `marcarFallida`: Re-agenda desde Agendado (T8) y desde Atendido con motivo (T29) |
| [x] | 096 | [Calendly: cada llamada a su deal; si hay duda, suelta](./096-calendly-cuelga-llamadas-de-deals.md) | 057, 045 | done · 29-sep · código completo y live; webhook verificado en los dos programas; 0038 y 0039 aplicadas; closer B creada y cuentas vinculadas en producción desde `/ajustes/usuarios` (ComunicArte: `<correo-de-closer-B>`; Tactical: `<correo-del-equipo-de-Tactical>`) |
| [x] | 098 | [La tab Calls](./098-tab-calls.md) | 057, 096, 097 | done · 29-sep · ruta `/p/<programa>/calls`, filtros, llamadas sueltas, Grain y resultados; recorrido visual funcional a 390 px realizado con consola |
| [x] | 152 | [El closer asigna su propia cuenta de Calendly](./152-el-closer-asigna-su-calendly.md) | 096, 031 | done · 8-dic · recorrido en dev:local (Mi espacio) y forjada con membresiaId ajeno rechazada en el servidor |
| [x] | 157 | [El setter entrega el deal al closer por la cita](./157-handoff-del-setter-al-closer.md) | 156 | done · 8-dic · recorrido en dev:local: caminos A, B y D, código ajeno no casa, firma ausente o mala → 401, suelta forjada rechazada |
| [x] | 163 | [El detalle de una llamada, el mismo en la ficha y en Calls](./163-detalle-de-llamada.md) | 157 | done · `cp-20261003-1` · 3-oct (S2) · `DetalleDeLlamada` + `detalleDeLlamada` en ficha y Calls, con "Ir al deal"; recorrido hecho |
| [x] | 164 | [Mi espacio: el hub del closer](./164-mi-espacio-el-hub-del-closer.md) | 163 | reemplazado · 3-oct · por el 172 (ola O3) |
| [x] | 201 | [Novedades de Deals y Calendly para el closer](./201-novedades-de-deals-y-calendly.md) | 183, 096, 157 | done · `cp-20261006-1` · 6-oct · 0072 aplicada en producción; CI verde (`76c921c`) |

## 5 · Dinero

15 tickets, 4 abiertos. Un ticket que aparecía en dos épocas conserva sus dos filas.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 001 | [plataformaPago como enum](./001-reemplazado-plataforma-pago.md) | — | reemplazado por 011 |
| [x] | 017 | [Productos por programa](./017-productos-por-programa.md) | 011 | done · 16-sep (migración 0007 en `dev` y `production`; productos sin sembrar en `production`) |
| [x] | 018 | [Esquema del registro + abonos](./018-esquema-registro-y-abonos.md) | 012, 017 | done · 17-sep (migración 0008 en `dev` y `production`) |
| [x] | 019 | [Registrar abono](./019-registrar-abono.md) | 018 | done · 17-sep (`registrarAbono` + `saldoDeVenta`, sin migración) |
| [x] | 035 | [Comprobante: link **o** foto](./035-comprobante-link-o-foto.md) (E4-8) | 060 | reemplazado por el 235 (13-oct) · antes: **aterriza aquí**, colgando de `abonos.deal_id`. Siguen debiéndose los dos análisis. 22-sep: la foto va a Supabase Storage (ADR 0047) |
| [x] | 035 | [Comprobante: link **o** foto subida](./035-comprobante-link-o-foto.md) | 019 | reemplazado por el 235 (13-oct) · antes: **se muda a la etapa 4** del plan v2 (21-sep): colgara de `abonos.deal_id`. Siguen debiendose los dos analisis. Nota previa: nuevo 20-sep (desarrollo) · enmienda PARCIAL al ADR 0017: los recursos siguen siendo links · pide analisis de crecimiento y de control de acceso antes de codear |
| [x] | 060 | [Abonos sobre el deal](./060-abonos-sobre-el-deal.md) (E4-4) | 057, 045 | done · 28-sep · `lib/deals/abonos.ts` (`registrarAbono`, `anularAbono`) + `tests/abonos-del-deal.test.ts` y `tests/saldo-centralizado.test.ts` recreado. Sin migración. Falta la pantalla para registrar/anular (074) y el comprobante con foto (035) |
| [x] | 061 | [Acuerdo de pago y cartera vencida](./061-cuotas-pactadas-y-cartera-vencida.md) (E4-5) | 060 | done · 28-sep · `lib/deals/pago.ts` (`editarAcuerdoDePago`, `fechaLimiteMaxima`) y `lib/queries/cartera.ts` (`carteraVencida`); sin migración (las columnas ya venían de la 0025). Falta la pantalla (074) y la cartera en el día del closer (071) |
| [x] | 062 | [La comisión se calcula, nunca se guarda](./062-comision-calculada.md) (E4-6) | 060 | done · 29-sep (desarrollo B) · monto fijo por venta en `programs.comision_por_venta_usd` (0044), `lib/queries/comision.ts`, columna en el comparativo; montos 80 y 100 cargados; corrige el doble conteo de cierres entre periodos |
| [x] | 132 | [El valor vendido del deal](./132-valor-vendido-del-deal.md) | · | done · 1-oct · desarrollo · 0053 en producción; saldo y rejas del pago leen el valor vendido; Compromiso Verbal ya no pide producto. El 134 cambia la entrada a descuento (enmienda del ADR 0065) |
| [x] | 133 | [La comisión por porcentaje congelado](./133-comision-por-porcentaje-congelado.md) | 132 | done · 1-oct · desarrollo · 0054 en producción; % congelado al entrar a venta, comisión por closer sobre sus mismos cierres. La 0055 ya quitó `comision_por_venta_usd` (en producción). 10,04/6,67 cargados en producción (verificado el 1-oct); el criterio del agregado pasa al 095 |
| [x] | 134 | [El ticket base es de la cohorte y `productos` se retira](./134-ticket-base-de-la-cohorte-y-adios-productos.md) | 132 | done · 1-oct · desarrollo · 0056 en producción (sin `productos`); descuento contra la cohorte, deals nacen en la activa, cambios de una venta con motivo; varios deals movidos a la C3 |
| [x] | 144 | [Próxima fecha de pago y cartera](./144-proxima-fecha-de-pago-y-cartera.md) | 132, QM-3, GC-17 | descartado · 8-dic (decisión de desarrollo): con la fecha límite de pago basta · antes: bloqueado |
| [x] | 166 | [Las plataformas de pago de un programa, a la vista](./166-plataformas-de-pago-visibles.md) | 100 | done · `cp-20261003-1` · 3-oct (S4) · bloque "Plataformas de pago" en la ficha del programa y aviso en el abono; recorrido hecho |
| [x] | 167 | [Quién cobró es una FK a `users`, y un usuario nuevo no necesita `closer_id`](./167-quien-cobro-es-una-fk.md) | · | done · `cp-20261004-1` · ola O4 (ver §14) · el 159 queda con lo del corte |
| [x] | 212 | [El closer crea la plataforma de pago al registrar el abono, y la corrige después](./212-plataforma-nueva-al-registrar-un-abono.md) | — | done · `cp-20261009-1` · 9-oct · implementó Codex, revisión, recorrido y acciones forjadas (403, base sin moverse) de la sesión principal; el importador ahora vincula la plataforma que usa · vínculos faltantes cargados en producción con el ok de desarrollo |

## 6 · Students y onboarding

3 tickets, 1 abiertos.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 063 | [`onboarded_at` y cambio de cohorte](./063-onboarded-at-y-cambio-de-cohorte.md) (E4-7) | 060 | done · 28-sep · `lib/deals/estudiante.ts` (`marcarOnboarded`, `cambiarCohorte`), `lib/queries/estudiantes.ts` (Students es una consulta) y la cohorte activa se asigna sola en el primer abono. Sin migración. Falta la pantalla (074) |
| [x] | 099 | [La tab Students por cohorte](./099-tab-students-por-cohorte.md) | 060, 061, 097 | done · 30-sep · desarrollo B · recorrido visual hecho (claro/oscuro, 390 px, consola); un deal en Completo ya no muestra fecha límite |
| [x] | 145 | [Rol Customer Success y onboarding](./145-rol-customer-success-y-onboarding.md) | — | done · `cp-20261009-3` · 9-oct · primera parte; implementó Kiro en dos rondas; recorrido local y acción forjada; cadenero PASS con notas, corregidas en `36b6a7f` (Calendly y captación solo para quien trabaja leads, también en el servidor; botón de onboarding por permiso) · 28-oct: A-114 y A-115 arregladas (Onboarding junto al nombre; morado solo si enlaza), recorrido local con CS en celular y acción forjada contra Tactical rechazada; QM-5 cerrada (filas por programa que edita el CS, segunda parte en el ticket) · 28-oct: desarrollo creó en producción a customer success A (CS, Comunicarte) y a customer success B (CS, Tactical Investor), verificados en la base con su membresía activa |
| [x] | 214 | [Students: total recaudado fijo abajo, y un saldo que se entienda](./214-students-total-recaudado.md) | — | done · `cp-20261009-1` · 9-oct · implementó Codex, revisión y recorrido (claro, oscuro, 390 px) de la sesión principal |

## 7 · Origen y atribución

12 tickets, 2 abiertos.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 083 | [El catálogo de áreas](./083-catalogo-de-areas.md) | 042 | done · 30-sep · 0045 en producción; Paid, Orgánico y Referidos sembradas por el molde; adelantado de E6 con ok de desarrollo |
| [x] | 084 | [`campanas` y `utm_patron`](./084-campanas-y-el-patron-utm.md) | 083 | reemplazado · 30-sep (desarrollo) · DP-25: sin patrones; la campaña de paid sale del árbol de Meta (120) y la de orgánico del texto crudo (085). 085 y 092 pasan a depender de 101; 067, de 120 |
| [x] | 085 | [El emparejador determinista y su guardián](./085-el-emparejador-determinista.md) | 101 | done · 30-sep · desarrollo · `lib/atribucion/emparejar.ts` (canal, campaña, anuncio por `utm_id`, contenido por formato, macros aparte, nivel N3-N0) y `utm-del-envio.ts`; el árbol de Meta entra como dato (lo conecta el 120); guardián en `tests/atribucion-emparejador.test.ts`. Sin migración |
| [x] | 086 | [Origen humano del lead y el enlace de captación](./086-origen-humano-y-enlace-de-captacion.md) | 085, 092 | done · 6-oct · desarrollo B · `leads.traido_por_user_id` (**0070 aplicada en producción**, ok de desarrollo); la ingesta lo escribe desde el código del closer (primero gana, solo miembros activos); "Tus enlaces de captación" en Mi espacio; "Traído por" en el Inbox. El alta manual no lo escribe (ADR 0044 punto 2). 🔴 Confirmar con desarrollo: Meta y luego enlace = del closer |
| [x] | 087 | [🩸 El CPL deja de preguntar por `entrada`](./087-el-cpl-deja-de-preguntar-por-entrada.md) | 085, 086 | done · 30-sep · desarrollo · no había CPL en el código ni gasto: la regla queda en el ADR 0044 punto 5 (enmendado), el área la da `emparejar` y el denominador por token lo construye el 123. `leads.entrada` solo dice por dónde entró |
| [x] | 088 | [Registros vs agendas por canal](./088-registros-vs-agendas-por-canal.md) | 049, 052, 085 | done · 1-oct · desarrollo B · reagrupa la serie de Pauta (093) por canal, con área y tasa; tarjeta en el dashboard |
| [x] | 092 | [La URL del formulario y el generador de links](./092-url-del-formulario-y-generador-de-links.md) | 101 | done · 6-oct · desarrollo B · paso 2 del ADR 0068: activar exige fuente principal, `programs.form_url` retirada (**0069 aplicada en producción**, ok de desarrollo); principales de ComunicArte (Typeform) y Tactical marcadas. Que el 086 importe `generarLink` se verifica en el 086 |
| [x] | 093 | [Filtros por UTM con lo que YA hay](./093-filtros-utm-con-lo-que-ya-hay.md) | — | done · 29-sep · vista interina de Pauta en el dashboard: registros, agendas por el origen del deal, sin UTM (Tactical [%]) y macros aparte; drill-down canal → campaña → content/term |
| [x] | 101 | [El catálogo de Canales (el "Origen" del builder)](./101-catalogo-de-canales.md) | 083 | done · 30-sep · desarrollo · 0047 en producción; catálogo global con comodín de source, formato de content/term por canal, `/ajustes/canales` con envíos por canal y pares sin canal; 26 canales sembrados, varios envíos clasificados y solo 5 de prueba sin canal |
| [x] | 115 | [El origen es del envío; el deal recuerda el envío que lo abrió](./115-el-origen-es-del-envio.md) | · | done · 29-sep · el deal guarda el envío que lo abrió; relleno 69/69; migración 0043 quita `leads.utm_*` (con `lock_timeout`) |
| [x] | 116 | [Las UTM completas en el envío: `utm_id`, `utm_content`, `utm_term`](./116-las-utm-completas-en-el-envio.md) | — | done · 30-sep · desarrollo B · 0048 en producción; las seis UTM en sus columnas (el tracker se marcó al cierre de la sesión de desarrollo) |
| [x] | 121 | [El área declarada por el closer al cerrar](./121-el-area-declarada-por-el-closer.md) | 083 | done · 30-sep · desarrollo · 0049 en producción; requisito `area_declarada` al entrar a 6, 7 u 8 (históricos exentos), selector en Kanban/Ficha/abono, `ventasSinUtmPorAreaDeclarada` sobre `vendidosEn`; recorrido visual hecho |

## 8 · Pauta (Meta)

16 tickets, 14 abiertos. **Desde el 14-oct el plan de este componente y del 9 vive en [`docs/hub.md`](../hub.md)** (frentes, orden y decisiones abiertas HQ).

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 067 | [ROAS por cohorte y captura de pauta](./067-roas-por-cohorte-y-captura-de-pauta.md) (E5-4) | 064, 120 | reemplazado · 14-oct (ok de desarrollo): ROAS en el 123, gasto en el 120 (`docs/hub.md` §6) |
| [x] | 102 | [El rol Paid Trafficker y `manejaPauta`](./102-rol-paid-trafficker.md) | 094 | done · `cp-20261005-2` · desarrollo B · 5-oct · su Dashboard: ve todos los programas (ADR 0052 enmendado), sin comparativo, comisión ni listas (`veEquipoComercial`, `sinListas`); cadenero (5-oct): aprobado, con los tests de petición forjada y de Operación y Dinero |
| [x] | 119 | [La conexión con Meta: un solo token y las cuentas de cada programa](./119-la-conexion-con-meta.md) | — | done · 14-oct · desarrollo · CI verde `e020948` · 0080 aplicada en producción; un solo token (enmienda del 14-oct), cuentas por programa solo de quien administra; recorrido local con el token real (7 cuentas) |
| [x] | 120 | [La pauta de Meta: árbol y gasto por anuncio y día](./120-la-pauta-de-meta-por-anuncio-y-dia.md) | 119 | done · 14-oct · desarrollo · CI verde `803e6fc` · migración 0081 aplicada; primera corrida en producción: agendas 9-13 oct iguales al audit, gasto a menos de [%] |
| [x] | 122 | [Los objetivos de la cohorte y el reparto de cupos por área](./122-los-objetivos-de-la-cohorte.md) | 083 | done · 14-oct · desarrollo · CI verde `ebf5072` · migración 0083 aplicada; recorrido con clic: seis defectos arreglados (`ddb1676`) |
| [x] | 123 | [El embudo de Pauta y los costos por etapa](./123-el-embudo-de-pauta-y-los-costos-por-etapa.md) | 085, 089, 115, 120, 244, 247, 262 | **reemplazado · 2-dic** · por 412, 420 y 458 (¿Qué trae ventas? por campaña y anuncio) (hub-simple §6) · antes: todo · enmendado 14-oct: agendas del CRM, TRM del día (ADR 0088) | · enmendado 19-oct: se adelanta al 250
| [-] | 124 | [El cumplimiento de la cohorte por área](./124-el-cumplimiento-de-la-cohorte-por-area.md) | 122, 123, 253 | **descartado · 7-dic** · dependía del 123 (reemplazado) y del 288 (descartado); el cumplimiento vive en Objetivos (505) (docs/hub-simple.md §6) · antes: todo · PQ3 = HQ-5, con valor por defecto del 253 | · enmendado 19-oct: espera el artefacto de pauta A
| [x] | 125 | [La tab Campañas: el árbol de Meta con su embudo](./125-la-tab-campanas-con-el-arbol-de-meta.md) | 120, 123 | **reemplazado · 2-dic** · por 412, 420 y 458 (¿Qué trae ventas? por campaña y anuncio) (hub-simple §6) · antes: todo · enmendado 14-oct: vive en Hub › Pauta | · enmendado 19-oct: se adelanta al 250
| [x] | 244 | [La TRM oficial de cada día, guardada](./244-la-trm-del-dia.md) | — | done · 20-oct · las tres fechas cuadran con la TRM publicada (8-oct [n] · 10-oct [n], vigente hasta el 13 por el festivo · 14-oct [n]) · integrado · 14-oct · Codex + central · 0082 aplicada · falta cuadrar 3 fechas tras la primera corrida · cierra A12 (ADR 0088) |
| [x] | 245 | [Las fotos del gasto durante el día](./245-las-fotos-del-gasto-durante-el-dia.md) | 120 | done · 14-oct · desarrollo · CI verde `ebf5072` · migración 0084 aplicada; nadie la dispara aún (259) |
| [x] | 247 | [Cualquier id de Meta se resuelve por el árbol](./247-cualquier-id-de-meta-resuelve-por-el-arbol.md) | 120, 246 | done · 21-oct · los tres programas en N3 tras arreglar las cuatro landings (pasaban una lista fija de `utm_*`; ADR 0099, enmienda del 21-oct): TI parte de los pagos con `ad_id`, CA y Confianza con el id de un anuncio del árbol · integrado · 14-oct · Codex + central |
| [x] | 249 | [Agendas según Meta contra el CRM: el control](./249-agendas-segun-meta-contra-el-crm.md) | 120, 123 | **reemplazado · 2-dic** · por la tabla de Pauta, filas Agendadas y Agendas de Meta (414) (hub-simple §6) · antes: todo |
| [x] | 258 | [El semáforo de costo por agenda](./258-el-semaforo-de-costo-por-agenda.md) | 122, 245, 262 (v1); 247 (v2) | done · 7-dic · v1 (15-oct) y campañas en el semáforo (314) · antes: v1 done · 15-oct · Codex + central · CI verde `93f6966`; v2 por campaña espera el 247 · enmendado 14-oct: v1 por programa sin el 123, v2 por campaña |
| [x] | 259 | [El endpoint de máquina del semáforo](./259-el-endpoint-de-maquina-del-semaforo.md) | 258, 265 | done · 15-oct · desarrollo · CI verde `f98d2b7` · probado en producción (401 sin secreto, 200 con él) · segunda excepción a "nada es público" (ADR 0089) · enmendado 15-oct: responde qué mandar ahora |
| [x] | 260 | [Juanito manda el semáforo](./260-juanito-manda-el-semaforo.md) | 259 | done · 20-oct · desarrollo: Juanito ya mandó el semáforo varias veces y sale bien · en curso · 15-oct · desarrollo · **desplegado** en Juanito (#31 y #32, `86b4b5d`, job activo); falta la semana corriendo y el primer envío real · **se implementa en el repo de Juanito** |
| [x] | 266 | [El Paid Trafficker ve Programa](./266-el-paid-trafficker-ve-programa.md) | 122, 265 | done · 15-oct · `6250249`, CI verde · lee General y Ventas, edita las metas de pauta (ADR 0082 enmendado); recorrido local y forja de la server action (cupos y conversión rechazados, base quieta) |
| [x] | 267 | [La vista previa del reporte por WhatsApp](./267-la-vista-previa-del-reporte-por-whatsapp.md) | 259, 260, 266 | done · 15-oct · `5c9da2d`, CI verde · `armarMensaje` en el CRM: el endpoint devuelve `texto` y Programa › General muestra el mismo mensaje; Juanito lo manda tal cual (PR #33, `3682a0b`, desplegado) |
| [x] | 268 | [Las horas del reporte se eligen libres y el grupo es uno solo](./268-las-horas-del-reporte-y-un-solo-grupo.md) | 265, 267 | done · 15-oct · `8e7b463`, CI verde · horas 0 a 23 con chips, trayectoria de las horas configuradas, sin `destino` (0087); Juanito cada hora al grupo del `.env` (PR #34, `8234864`, desplegado). 0087 aplicada y los tres reportes encendidos (8, 11, 14, 17; cierre 20) con el ok de desarrollo |
| [x] | 269 | [Un mensaje por hora con todos los programas](./269-un-mensaje-por-hora-con-todos-los-programas.md) | 268 | done · 15-oct · `e396d8b`, CI verde · un envío por hora (`hora`, `texto`, `bloques` en orden de nombre); `armarMensajeDeLaHora` une los bloques y pone el aviso de Meta una vez. Encendido el 15-oct: el primer mensaje consolidado sale a las 17:00 |
| [-] | 261 | [Un rojo del semáforo se cierra con una acción](./261-un-rojo-se-cierra-con-una-accion.md) | 257, 258 | **descartado · 7-dic** · dependía del 257 (descartado) y de Hoy, retirada en el 506 (docs/hub-simple.md §6) · antes: todo · migración |
| [x] | 264 | [La plantilla curada de objetivos](./264-la-plantilla-curada-de-objetivos.md) | 122 | done · 15-oct · Codex + central · CI verde `93f6966` · falta que desarrollo lo valide llenándolo · sin migración (desarrollo, 15-oct) |
| [x] | 265 | [El reporte por WhatsApp se configura por programa](./265-el-reporte-por-whatsapp-se-configura-por-programa.md) | 258 | done · 15-oct · Codex + central · `237ff93` · 0085 y 0086 (RLS) aplicadas en producción (ok de desarrollo) · CI verde `84ab927` · ADR 0089 enmendado 15-oct |
| [x] | 276 | [La salud de las cuentas de Meta](./276-salud-de-las-cuentas-de-meta.md) | 119 | done · 16-oct · Juanito avisa el estado de pago de cada cuenta (por id) y el tope alcanzado; sin Hub · e4afa69, CI verde |
| [x] | 278 | [Programa › Integraciones](./278-integraciones-por-programa.md) | · | done · 20-oct · checkpoint `cp-20261020-1` · recorrido local: developer abre Dapta, Typeform, Calendly y Meta, Probar responde Conectada en Calendly y Meta, sin errores de consola; el paid trafficker no ve la pestaña · en curso · ADR 0095 · en producción el 19-oct con el paso 2 (0094 y 0096 aplicadas, columnas viejas borradas, sin `meta_capi`); falta checkpoint y recorrido visual |
| [x] | 279 | [El pixel de Meta del form de Dapta, desde la fuente](./279-pixel-de-meta-del-form-de-dapta.md) | 278 | descartado · 8-dic (decisión de desarrollo): los pixeles se ponen a mano · antes: todo · 19-oct · decidido: el CRM escribe en Dapta, la llave en Integraciones, solo el pixel |
| [x] | 280 | [El CRM agenda, reagenda y cancela en Calendly](./280-el-crm-agenda-en-calendly.md) | · | done · 9-dic · varias reagendas reales de closers desde el CRM; Calendly confirma la nueva con Meet y la vieja cancelada |
| [x] | 281 | [La venta vuelve a Meta (API de Conversiones)](./281-la-venta-vuelve-a-meta.md) | 278 | done · 9-dic (decisión de desarrollo): 113 Purchase enviados bastan como evidencia; el dataset vive en el portafolio de ComunicArte y desarrollo no tiene acceso (ADR 0097) · antes: en main · 22-oct · ComunicArte y Confianza encendidas (4 ventas reencoladas a mano); Tactical sin token pegado; tarjeta de conexión rehecha (A-155) · 20-oct · migración 0099 aplicada, CI verde `3ba6988b`; falta el Done cuando (un Purchase real en Events Manager) · ADR 0097 · **prioridad de Pauta**; operación: seat y token en cada portafolio cliente | |
| [x] | 282 | [El fbclid del formulario llega al envío](./282-el-fbclid-del-formulario-llega-al-envio.md) | · | done · 22-oct · Codex + central · sin columna (lo lee `utmsDelEnvio`), alarma `fbclidRoto` en Webhook Health y semáforo · Tactical roto en los url_tags (`fbclid={{click_id}}`), lo arregla Pauta · falta checkpoint verde y los forms de Dapta/Form30x |
| [x] | 283 | [Schedule y Atendido vuelven a Meta](./283-schedule-y-atendido-vuelven-a-meta.md) | 281 | reemplazado · 8-dic (decisión de desarrollo): fusionado en 294 · antes: todo · 22-oct · el pixel de Calendly ya manda Schedule: no duplicar; Atendido queda como potencial, se decide con Pauta |
| [x] | 295 | [Lead Value con intención en los formularios](./295-lead-value-con-intencion-en-los-formularios.md) | · | done · 8-dic: remedición a 30 días hecha (pipeline-comercial.md §5) y regla verificada en Typeform y Dapta · antes: en main · 8-dic (auditoría del tracker): regla en los tres Typeform (100 % de envíos completos) y en Dapta; falta la remedición a 30 días · antes: en curso · 22-oct · ADR 0102; tres Typeform, Form30x y el generador de Dapta, cada escritura con ok de desarrollo |
| [x] | 296 | [Kanban: columna Re-agenda y vistas Llamada, Setteo y Todo](./296-kanban-columna-re-agenda-y-vistas.md) | · | done · 22-oct · ADR 0103; Re-agenda derivada, vistas en la URL y recordadas por cookie |
| [x] | 297 | [La pantalla Próxima cohorte, y la mudanza al activar la cohorte](./297-pantalla-proxima-cohorte.md) | 293, 296 | done · 7-dic · ADR 0104 · `tests/proxima-cohorte.test.ts` · checkpoint = CI de main verde · antes: en main · 22-oct · ADR 0104; Codex + central; recorrido en dev:local (closer anota, gerente asigna, cierra C1 y activa C2: muda en su etapa con nota); falta checkpoint |
| [ ] | 294 | [El mapa de eventos del CRM hacia Meta](../../tasks/294-el-mapa-de-eventos-del-crm-hacia-meta.md) | 281 | idea · 22-oct · Calificado, Atendido, Perdido, Completo; se decide con Pauta |
| [ ] | 284 | [La librería de anuncios](../../tasks/284-la-libreria-de-anuncios.md) | 120, 262, 125 | todo · 19-oct · lista de pauta A |
| [x] | 285 | [Agendas por hora y día de la semana](./285-agendas-por-hora-y-dia-de-la-semana.md) | 262, 269 | **reemplazado · 7-dic** · fusionado en 298 · antes: todo · 19-oct · cierre de 0h y Hub › Pauta · 22-oct: la dimensión `hora` y el mensaje del día los hace el 298 · **2-dic (hub-simple §6): se descarta la parte del Hub; la hora vive en el mensaje del 298** |
| [x] | 298 | [Las horas de agenda, en un mensaje aparte del cierre](./298-horas-de-agenda-en-el-cierre.md) | 259, 267, 274 | done · 7-dic · tests de hechos, mensaje y endpoint · antes: en main · 22-oct · Codex + central; typecheck y lint limpios, tests sin correr en local (sin memoria); falta checkpoint · operaciones; fuente CRM (`calls.createdAt`, 2 s de desfase medido), no Meta; Juanito no cambia |
| [x] | 522 | [La subfila por cuenta dice que su inversión es COP convertido](./522-subfila-por-cuenta-dice-su-moneda.md) | 416 | done · 8-dic · #206 en main, recorrido local hecho y texto aceptado por desarrollo |

## 9 · Métricas: el Hub (antes dashboard y metas)

53 tickets, 18 abiertos (3-nov; la entrega a Gerencia está en el §20). Un ticket que aparecía en dos épocas conserva sus dos filas.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 004 | [Consultas del dashboard](./004-consultas-dashboard.md) | 018, 020, 027 | done · 17-sep (sesión paralela B) |
| [x] | 005 | [Dashboard en /programas/[slug]](./005-dashboard-real-programas.md) | 004, 010 | done · 17-sep (filtro por closer dentro de las consultas del 004; sin migración) |
| [x] | 020 | [Días hábiles + meta dinámica](./020-dias-habiles-y-meta-dinamica.md) | 008 | done · 16-sep |
| [x] | 021 | [Snapshot del dashboard](./021-snapshot-del-dashboard.md) (E5-6) | 064, 065, 066, 067 | reemplazado · 23-oct (desarrollo): por el 300 (vista imprimible y foto por día) |
| [x] | 021 | [Snapshot del dashboard](./021-snapshot-del-dashboard.md) | 005 | reemplazado · 23-oct: por el 300 · antes: **CONGELADO hasta la etapa 5** del plan v2 (21-sep): el dashboard que fotografiaria esta por ganar funnel por etapa, Urgencias y ROAS; hacerlo antes es hacerlo dos veces. Nota previa: desbloqueado 19-sep: formato PDF y lo toman los dos roles. Sigue de último |
| [x] | 027 | [Ventana de venta de la cohorte](./027-ventana-de-venta-de-la-cohorte.md) (ADR 0022) | 014 | done · 17-sep (migración 0009 en `dev` y `production`) |
| [x] | 064 | [Dashboard sobre deals](./064-dashboard-sobre-deals.md) (E5-1) | 060 | done · sesión 47 · cierres desde deal_etapa_historial, dueño por ownerUserId, show centralizado |
| [x] | 065 | [Conversión etapa a etapa y tiempo en etapa](./065-funnel-por-etapa.md) (E5-2) | 064 | done · `cp-20261004-2` · O5 · M2 · solo consultas (`lib/queries/embudo-etapas.ts`); tiempo en etapa = suma de todos los tramos, días calendario como el Kanban; el 148 lo monta |
| [x] | 089 | [Series con dimensiones, no escalares](./089-series-con-dimensiones.md) | 064, 085 | done · 30-sep · desarrollo · `lib/queries/serie.ts` (tipo con `programId` obligatorio, `periodoAnterior`) y `hechosDelEmbudo` en `lib/queries/hechos-embudo.ts` (día × área × canal × dueño × cohorte; primer llamador real de `emparejar`); filtro `?area=` en el dashboard; `dashboard.ts` no se reescribió |
| [x] | 090 | [Rendimiento por área](./090-rendimiento-por-area.md) | 085, 088, 089 | reemplazado · 14-oct (ok de desarrollo): 248, 123 y el frente F de `docs/hub.md` (estados con acción) |
| [x] | 095 | [La tab Dashboard: un programa o "todos" solo con lo sumable](./095-dashboard-con-selector-y-todos-los-programas.md) | 064, 089, 094, 136, 137 | done · 1-oct · desarrollo · checkpoint `cp-20261001-1` · `sumarConteos` y `sumarDinero`: "todos" solo suma conteos y caja por moneda; tasas, metas y comisión por programa. Lo del paid trafficker queda para el 102 |
| [x] | 129 | [Motivos de pérdida y Origen del lead salen vacíos en el Dashboard](./129-dashboard-motivos-y-origen-vacios.md) | — | done · `cp-20261002-4` · 2-oct · desarrollo · motivos por `deals.motivo_id`; Origen del lead por canal desde `hechosDelEmbudo` (envíos, agendas, shows, ventas; sin UTM y sin clasificar aparte) |
| [x] | 136 | [Selector de periodo A contra B, número y %](./136-selector-de-periodo-y-numero-y-porcentaje.md) | · | done · 1-oct · desarrollo B · selector en el dashboard; 137, 138 y 141 quedan listos |
| [x] | 137 | [Toda cifra abre su lista](./137-toda-cifra-abre-su-lista.md) | 136 | done · 1-oct · desarrollo B · caja, shows, agendas, cierres y leads; "todos" en la consulta, la pantalla es del 095 |
| [x] | 138 | [Deals creados contra agendas](./138-deals-creados-contra-agendas.md) | 136 | done · 1-oct · desarrollo B · acumulado por hábil A contra B en el dashboard; `deals_creados` y `agendas_creadas` abren su lista |
| [x] | 141 | [Filtros de fecha relativos en las listas](./141-filtros-de-fecha-relativos-en-listas.md) | 136 | done · 1-oct · desarrollo B · deals por creado, actividad y cierre; leads por creado y último envío; selector del 136 en modo solo A |
| [x] | 146 | [Meta del mes y página de Metas](./146-meta-del-mes-y-pagina-de-metas.md) | 136 | done · `cp-20261004-3` · O5 · M3 · meta del mes pareja por hábil, la venta cuenta a la cohorte del deal, hoy cuenta como transcurrido (desarrollo, 4-oct); página `/p/[programa]/metas`; deuda: ventas por cohorte sin lista |
| [x] | 147 | [Alertas por persistencia](./147-alertas-por-persistencia.md) | 136 | done · `cp-20261005-1` · desarrollo B · 5-oct · meta del mes y de la cohorte; 0067 aplicada en producción con el ok de desarrollo; umbrales en Programa › Ventas, alerta en el Pulso; faltan los umbrales reales de gerencia (dato, no código) |
| [x] | 148 | [Las secciones del dashboard](./148-las-secciones-del-dashboard.md) | 142, 095, 137 | done · `cp-20261004-4` · O5 · M1 · Pulso, Operación comercial, Dinero y Pauta interina; monta 146 y 065; el comparativo cuenta las llamadas de Calendly por `closer_user_id`. Lo que sigue: O6 (187 a 192) |
| [-] | 158 | [El reporte del día del closer sale del CRM](./158-el-reporte-del-dia-del-closer.md) | 156, 157 | descartado · 4-oct (desarrollo): el reporte del día ya está en Mi espacio › Métricas con el periodo en "hoy"; medir objeciones era sobrediseño |
| [x] | 246 | [La regla del área y el canal que se define solo](./246-la-regla-del-area-y-el-canal-que-se-define-solo.md) | — | done · 14-oct · desarrollo · CI verde `e020948` · implementó Codex; medido en producción: los envíos de 14 días que el catálogo clasificaba conservan su área, 8 "sin clasificar" pasan a Orgánico |
| [-] | 248 | [Hub › Origen: cómo cuenta cada UTM](./248-la-vista-origen-como-cuenta-cada-utm.md) | 246, 250, 262 | **descartado · 7-dic** · Hub › Origen ya no existe: Pauta y Origen son una sola pestaña (412) (docs/hub-simple.md §6) · antes: en main · 24-oct · Codex + central (`5cb2c5f8`, `20c89906`) · `/ajustes/canales` redirige a Origen y el paid trafficker queda sin Ajustes · falta recorrido visual y `test:humo` · deuda: 309 |
| [x] | 250 | [El Dashboard y Metas pasan a ser el Hub](./250-el-dashboard-y-metas-pasan-a-ser-el-hub.md) | — | done · su archivo dice `done`; el tracker se puso al día el 23-oct · ADR 0086 |
| [x] | 251 | [Periodo y "Comparar con", sin A ni B](./251-periodo-y-comparar-con.md) | 250 | reemplazado · 3-nov · por el 377 (weekly con gerencia): el código queda; lo que faltaba pasa al 377 |
| [x] | 252 | [Hub › Hoy: el reporte diario sale del CRM](./252-la-pestana-hoy.md) | 250 | done · 14-oct · desarrollo B · `95aa3dde`; el tracker se puso al día el 23-oct · la enmienda del 19-oct (artefacto de pauta A) queda abierta como enmienda, no frena al 253 |
| [x] | 253 | [La proyección y lo que hace falta por día](./253-proyeccion-y-requeridos.md) | 252, 262 | reemplazado · 3-nov · por el 371: las fórmulas quedan; se muestran en "¿Vamos a llegar?" |
| [x] | 254 | [El origen del cierre](./254-el-origen-del-cierre.md) | 252, 262 | reemplazado · 3-nov · por el 373 (sección 1 del reporte diario) |
| [x] | 255 | [Elegir la librería de gráficas](./255-elegir-la-libreria-de-graficas.md) | — | done · 14-oct · desarrollo · ECharts con una pieza propia (ADR 0091); rama del prototipo borrada |
| [x] | 256 | [El contrato de gráficas y la migración](./256-el-contrato-de-graficas-y-la-migracion.md) | 255, 250 | reemplazado · 3-nov · por el 370: el contrato queda; lo que faltaba pasa al 370 |
| [x] | 257 | [Las acciones](./257-las-acciones.md) | 252 | **descartado · 2-dic** · Hoy desaparece y las acciones no tienen pantalla (hub-simple §6) · antes: todo · migración (ADR 0090) |
| [x] | 299 | [Hoy fiel: las cifras del reporte diario, definidas y comprobadas](./299-hoy-fiel.md) | 252 | done · 23-oct · D1 a D4 decididas; comparado el 22-oct contra Typeform y Calendly; falta checkpoint · 24-oct: % de show por cita al lado del por deal (`055f07fe`, desarrollo) |
| [x] | 300 | [El reporte del día: vista imprimible y una foto por día](./300-reporte-del-dia-imprimible-y-fotos.md) | 299 | **descartado · 2-dic** · dependía del reporte diario, que se retira (D-7) (hub-simple §6) · antes: todo · 23-oct · reemplaza al 021 · migración · Juanito lo manda después, en otro ticket · **enmendado 3-nov: la vista imprimible pasa al 373; queda la foto del día, fase 2** |
| [x] | 309 | [Una sola lista de envíos detrás de las cifras del Hub](./309-una-sola-lista-de-envios.md) | 248, 299 | done · 24-oct · `filtroDeEnvios` alimenta Hoy y Origen; Persona viaja solo para quien administra |
| [x] | 310 | [Desde cada meta del Hub, un atajo a donde se configura](./310-configurar-metas-desde-el-hub.md) | — | done · 24-oct · enlaces desde el Hub a Programa › Ventas, solo para administradores |
| [x] | 311 | [Hub › Origen: una sola tarjeta por canal, que se abre en sus UTM](./311-una-tarjeta-de-origen.md) | 248, 309 | done · 24-oct · Codex + central · una tarjeta por canal con sus pares; los pares con macros van en su fila y las listas filtran `con_utm` para cuadrar · recorrido local 24-oct (escritorio, 375 px, closer y Pauta) |
| [x] | 312 | [Embudo del formulario: el % de cada paso sobre el anterior](./312-embudo-del-formulario-paso-a-paso.md) | — | done · 24-oct · tasa nueva en `metricas.md` |
| [x] | 314 | [Campañas de agenda y de lanzamiento en el semáforo](./314-campanas-de-agenda-y-de-lanzamiento.md) | 258, 267 | done · 7-dic · migración 0102, PR #52, `tests/proposito-campanas.test.ts`, `tests/semaforo-endpoint.test.ts` · antes: en producción · 26-oct · Codex + central · migración 0102 aplicada · clasificación por WhatsApp con Juanito (PR #52, `0f6587c`) · CI verde `504fabde` · formato estricto al clasificar (28-oct, `fix/clasificar-formato-estricto` + Juanito §18.DJ) · falta checkpoint |
| [x] | 313 | [La lista de los que llegaron al Calendly y no agendaron](./313-llegaron-al-calendly-y-no-agendaron.md) | 309, 312 | done · 24-oct · Codex + central · cifra viva por persona; closer miembro ve nombres, Pauta solo la cifra · contactos de los deals sin hecho (A-160) · recorrido local 24-oct |
| [x] | 262 | [La capa de hechos](./262-la-capa-de-hechos.md) | 246 | done · 14-oct · desarrollo · CI verde `803e6fc` · cinco hechos en `lib/queries/hechos/`; a 10x el volumen, un mes por día y área en 82,8 ms |
| [x] | 263 | [La sincronización de pauta liviana](./263-la-sincronizacion-de-pauta-liviana.md) | 120, 245 | done · 14-oct · Codex + central · CI verde `85c5213` · corrida real 12,1 s (antes 2 min 18 s), 446 filas |
| [ ] | 286 | [El top 10 de UTMs orgánicos cada 15 días](../../tasks/286-top-10-de-utms-organicos.md) | 246, 262, 260 | todo · 19-oct · Juanito días 1 y 16 + Hub › Origen · **2-dic (hub-simple §6): se descarta la parte del Hub; queda solo lo de Juanito** |
| [x] | 288 | [Hub › Cierres: las ventas por canal y plataforma](./288-hub-cierres-por-canal-y-plataforma.md) | 123, 250, 262 | **descartado · 2-dic** · lo contesta Pauta › ¿Qué trae ventas? (D-12) (hub-simple §6) · antes: todo · 19-oct · modelo de gerencia (artifact de 30X) |
| [x] | 351 | [Toda razón con su cobertura, y el gasto que falta](./351-toda-razon-con-su-cobertura.md) | — | done · 9-nov · 30-oct · auditoría de métricas (C-01 ROAS con gasto desde el 8-oct) · ADR 0115 N3 · backfill con ok de desarrollo |
| [x] | 352 | [La venta tiene una definición, y la cohorte una cuenta](./352-venta-una-definicion-y-la-cohorte.md) | — | done · 3-nov · DA-1, DA-2, DA-5. Alcance 4 (C-17): muestra mínima y días de madurez son columnas de `programs`; sin pantalla de edición todavía |
| [x] | 353 | [La llamada: show, no show y sin resultado, una vez cada uno](./353-la-llamada-show-no-show-y-sin-resultado.md) | — | done · 7-nov · DA-3 y DA-4 resueltas por desarrollo el 7-nov · falta checkpoint verde |
| [x] | 354 | [Cada hecho con su día, y registro, lead y "sin UTM" una vez](./354-anclas-de-fecha-registros-y-sin-utm.md) | — | done · 7-nov · alcance 3 sale al 397 (decisión de desarrollo del 7-nov) · antes: 30-oct · auditoría (C-04 parciales sin fecha) |
| [x] | 355 | [Pauta: un cargador y una tabla](./355-pauta-un-cargador-y-una-tabla.md) | 351, 352, 353, 354, 388 | done · 9-nov · adversarial hecha, 3 hallazgos corregidos (`10ec98ec`), CI verde · 30-oct · **ampliado 7-nov (F7): crea `lib/queries/hechos/gasto.ts`, unifica las anclas del ROAS (H-02, H-18) y se ancla a lo que mida el 388** · auditoría · borra `pauta-interina` |
| [x] | 356 | [La comisión siempre congelada](./356-la-comision-siempre-congelada.md) | — | done · 7-nov · reja en `moverEtapa` y backfill aplicado el 30-oct (`76b2b5db`, `597fa7a2`); verificado el 7-nov: 0 ventas vigentes sin % (385 F0) |
| [x] | 357 | [Un vocabulario de métricas, y un guardián](./357-un-vocabulario-de-metricas.md) | — | reemplazado · 3-nov · por el 374, con la parte del Hub del 358 y del 359 |
| [x] | 358 | [Formato único, insignias únicas y la regla del vacío](./358-formato-unico-y-estados-vacios.md) | 374 | done · 8-dic · recorrido en local; WhatsApp sin cambios por DM-1 (desarrollo: «No hace falta») · antes: en main · 8-dic: #232, #234, #235, #236 (insignia de calidad, `razon` y `pctDePuntos` en lib/format, guardián de formato local); falta el semáforo en WhatsApp (DM-1) · antes: todo · 30-oct · auditoría · espera DA-7 (Gerencia) · **enmendado 3-nov: la parte del Hub la hace el 374; fase 2** · enmendado 13-nov: suma que el mensaje de WhatsApp consuma el registro (test) y el título del ADR contra el diccionario · **14-nov: hechos los dos tests sin decisión (`f8ded346`); formato del mensaje y dorado hechos el 14-nov (`13bb32d8`); costo por agenda del semáforo = Meta; quedan helpers locales, insignias, Mi espacio, DA-7 y guardián (ver el ticket)** · **2-dic (hub-simple §6): su parte del Hub la cierra el plan del Hub simple; Mi espacio e Inbox siguen** |
| [x] | 359 | [La pantalla sin jerga, y podada](./359-la-pantalla-sin-jerga-y-podada.md) | 374 | done · 8-dic · recorrido por rol en local; DM-1 y puntos 5 y 6 cerrados por desarrollo · antes: en main · 8-dic: #231 (Inbox con `resolverCanal`) y #233 (Salud, Conexión de formularios, guardián de jerga en toda la app); faltan WhatsApp (DM-1), test:humo por rol y decidir los puntos 5 y 6 · antes: todo · 30-oct · auditoría · espera DA-6 (desarrollo) · **enmendado 3-nov: Hub → 374, Comercial → 372; fase 2** · enmendado 13-nov: suma el Inbox que infiere «Sin UTM» (deuda del 403, las dos excepciones de `sin-utm-guardian`) · **2-dic (hub-simple §6): su parte del Hub la cierra el plan del Hub simple; Mi espacio e Inbox siguen** |
| [x] | 360 | [Filtros: un nombre por parámetro y un componente de fecha](./360-filtros-un-nombre-y-un-componente.md) | — | done · 9-nov · recorrido hecho; arreglado un crash de Calls (constante en `lib/claves-de-fecha-lista.ts`) · 30-oct · auditoría · **enmendado 3-nov: filtros del Hub → 377; quedan las listas, fase 2** |
| [x] | 361 | [Retiro de lo muerto, y el guardián del diccionario](./361-retiro-de-lo-muerto.md) | — | done · 9-nov · retiro en código hecho en 4 commits, CI verde (`4771f1f7`); la parte de base es del 401 · antes: todo · 30-oct · **reducido 7-nov (F7): solo el retiro en código; la parte de base pasa al 401** · auditoría · ADR 0115 N7 |
| [x] | 362 | [Documentos sin contradicciones, y el tracker que no miente](./362-documentos-sin-contradicciones.md) | — | done · 7-nov · K-01 a K-11 y `tests/tracker-coherente.test.ts` (`1ae0543d`, `c9c5ec85`); cerrado con evidencia en 385 F0 |
| [x] | 363 | [Llamadas sueltas: emparejar por el uuid de la cita, sin importar el orden ni el correo](./363-llamadas-sueltas-sugerencias-y-rematch.md) | — | done · 7-dic · barrido `becb50f7`, tests `1831b50b` · antes: todo · 30-oct · Inbox · ADR 0049 |
| [x] | 364 | [El link de la llamada a un clic, y el aviso cuando la cita es manual](./364-link-de-la-llamada-y-aviso-de-cita-manual.md) | — | done · 7-dic · `c2e7c554`, `tests/estado-de-llamada-manual.test.ts`, `tests/kanban-link-de-llamada.test.ts` · antes: todo · 30-oct · Kanban · A-137 |
| [x] | 365 | [La búsqueda de una lista sobrevive al abrir una ficha y volver](./365-la-busqueda-sobrevive-al-volver.md) | — | done · 31-oct · Volver conserva el estado en todo el CRM · A-172 · ADR 0116 |
| [x] | 289 | [El webhook de Calendly filtra por tipo de evento](./289-el-webhook-de-calendly-filtra-por-evento.md) | 280, 278 | done · 20-oct · checkpoint `cp-20261020-1` · en main · 19-oct · ADR 0098, 0098 aplicada, SBJ configurado, 25 sueltas anuladas · falta checkpoint verde |
| [x] | 290 | [La alarma de la traza de pauta](./290-la-alarma-de-la-traza-de-pauta.md) (ADR 0099) | 247 | done · 20-oct · Codex + central · CI verde `3ba6988b` · medido en producción: marca Tactical (parte de los pagos sin id) y Confianza (82 de 82), no ComunicArte (0 de 50) |
| [x] | 291 | [Corregir el resultado de una llamada](./291-corregir-el-resultado-de-una-llamada.md) (ADR 0101) | 177 | done · 21-oct · en main · Codex + central · CI verde `2c2b2abe` (el primero cayó: E14 rompía pegar Grain sobre Atendido) |
| [x] | 292 | [Resultado es la única puerta de la cita: horario visible y hora fuera de Calendly](./292-resultado-unica-puerta-de-la-cita.md) (ADR 0101) | 177, 280 | done · 21-oct · en main · Codex + central · CI verde `2c2b2abe` (el primero cayó: E14 rompía pegar Grain sobre Atendido) |
| [x] | 293 | [Próxima corte sin que la corte exista: la bandeja "Esperando corte"](./293-proxima-corte-sin-corte-creada.md) | 231 | done · 21-oct · Codex + central · migraciones 0100 y 0101 en producción · recorrido local (closer anota 2027, gerente crea C2 y lo pasa) · el primer CI cayó por una fixture; falta el checkpoint verde |

## 10 · Configuración

17 tickets, 2 abiertos.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 007 | [Alta de los closers reales](./007-onboarding-closer-id.md) | 015 | done · 2-oct · desarrollo · closer B, closer A y setter A con cuenta en producción. El criterio 2 (`registrarLlamada`) quedó obsoleto el 21-sep. Los closers nuevos se dan de alta en `/ajustes/usuarios` con `closer_id`, membresías y correo de Calendly |
| [x] | 008 | [Renombrar Corte a Cohorte](./008-renombrar-corte-a-cohorte.md) | — | done · 16-sep (migración 0002 en `production`) |
| [x] | 009 | [Test guardián de slugs](./009-test-guardian-de-slugs.md) | — | done · 16-sep (`it.fails` hasta 010) |
| [x] | 010 | [Programas dinámicos](./010-programas-dinamicos.md) | 008, 009 | done · 16-sep (prueba manual en base real pendiente) |
| [x] | 011 | [Molde de catálogo + plataformas de pago](./011-molde-de-catalogo-y-plataformas.md) | 008 | done · 16-sep (migración 0003 en `production`; ADR 0020) |
| [x] | 012 | [Catálogos de motivos y orígenes](./012-catalogos-motivos-y-origenes.md) | 011 | done · 16-sep (migración 0004 en `production`) |
| [x] | 013 | [Pantalla de catálogos](./013-pantalla-de-catalogos.md) | 011 | done · 16-sep · **enmienda cerrada el 20-sep** (ADR 0034: plataformas por programa, selectores acotados, `/ajustes` por rol) |
| [x] | 014 | [Administrar programas y cohortes](./014-administrar-programas-y-cohortes.md) | 010, 011 | done · 16-sep (migración 0006 en `production`) |
| [x] | 015 | [Administrar usuarios y closers](./015-administrar-usuarios-y-closers.md) | 011 | done · 16-sep (migración 0005 en `production`; login real pendiente) |
| [x] | 022 | [Recursos + enlaces de pago](./022-recursos-y-enlaces-de-pago.md) | 011, 017 | done · 17-sep (migración 0011 en `dev` y `production`; enlaces reales sin cargar) |
| [x] | 023 | [Pantalla de Recursos](./023-pantalla-de-recursos.md) | 022 | done · 17-sep (`/recursos`; `/documentos` redirige; sin migración; falta revisión visual en celular) |
| [x] | 030 | [Borrar del catálogo lo que nunca se usó](./030-borrar-del-catalogo.md) (ADR 0026) | 011 | done · 20-sep · los SEIS catálogos borran desde la app · falta el recorrido visual |
| [x] | 031 | [Perfil propio: el closerId sin pasar por /ajustes/usuarios](./031-perfil-propio.md) | 028 | done · 18-sep · decisión cerrada (**opción 1**: solo `esAdministrador` edita; un closer lo ve en lectura). `/perfil` nuevo, mutación por el molde, el id sale SIEMPRE de la sesión. 556 tests. ✅ **recorrido en navegador hecho**: el menú abre sin tumbar el layout, escritura real con su fila en `change_log`, y la server action **invocada a mano saltándose la UI** devuelve 403 en vista `closer` |
| [x] | 100 | [La tab Programs](./100-tab-programs-ficha-del-programa.md) | 097, 101 | done · `cp-20261002-2` · 2-oct (desarrollo B) · ficha del programa: destinos, Calendly, comisión, cohortes, fuentes y equipo; recorrido visual hecho |
| [x] | 109 | [El programa lleva su formulario y su token de Calendly](./109-formulario-y-token-de-calendly-del-programa.md) | 105 | done · 28-sep: migración **0030**; Forms Link y Calendly Token obligatorios en `/ajustes/programas` (un programa no se activa sin los dos); la lectura de la cita (hoy `citaDeCalendly`) probada contra Calendly real; migración **0031**: nace inactivo y un CHECK exige los dos; desarrollo cargó los dos tokens y se borraron de `.env.local` |
| [x] | 149 | [El manual de uso del CRM, por rol](./149-manual-de-uso-por-rol.md) | 075 | reemplazado · 8-dic (decisión de desarrollo): fusionado en 154 · antes: todo · 1-oct (QD-7) · E9, sesión principal |
| [x] | 154 | [Manual de operación comercial (artifact para closers)](./154-manual-de-operacion-comercial.md) | 153, 203 | done · 8-dic · manual con 205, 206 y una sección por rol (absorbe el 149) · lista del 153 recorrida en dev:local · enlace en el menú de usuario (#250) |

## 11 · Plataforma

21 tickets, 3 abiertos.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 024 | [Rol developer](./024-rol-developer.md) | 010 | done · 17-sep (ADR 0025; migración 0012 en `dev` y `production`; stash de Kiro rescatado y cerrado) |
| [x] | 025 | [Nerd Stats](./025-nerd-stats.md) | 024 | done · 17-sep (`/nerd-stats`, primera ruta exclusiva de developer; sin migración) |
| [x] | 028 | ["Ver como" del developer](./028-ver-como-del-developer.md) (ADR 0028) | 024 | done · 18-sep · `rolDeVista` + cookie + selector + guardián sobre `app/` y `lib/`. 543 tests. **Sin migración.** La primera entrega dejó 3 sitios pasando el rol crudo que el guardián no veía: ver la nota del ticket |
| [x] | 029 | [Anular un registro](./029-anular-registros.md) (ADR 0026, ADR 0027) | 003, 019 | done · 18-sep (migraciones 0013 y 0014 en `dev` y `production`; desplegado; recorrido visual hecho, 3 hallazgos arreglados) |
| [x] | 032 | [La vista `todo` es MENOS capaz que la vista `closer`](./032-el-developer-no-puede-crear-persona.md) | 028 | done · 18-sep · `trabajaLeads` en vez del literal, guardián ampliado a cualquier `.rol` y a `scripts/`, y un test que fija **vista `todo` ⊇ vista `closer`**. 545 tests |
| [x] | 033 | [`Desarrollo` y `mani` no pueden ser dos closers](./033-identidad-del-closer-sin-mayusculas.md) (ADR 0030) | 028 | done · 18-sep · salio del primer recorrido REAL en `production` (criterios 1, 5 y 6 ejercidos; sus datos de prueba ya borrados). `lib/closers/identidad.ts` + indice unico sobre la forma normalizada (migracion **0015**, aplicada en `dev` y `production`) + guardian. 570 tests |
| [x] | 040 | [`vigente()` cubre `deals`](./040-vigente-cubre-deals.md) (E1-5) | 037 | done · 22-sep |
| [x] | 041 | [`change_log` en las tablas operativas](./041-change-log-en-las-tablas-operativas.md) (E1-7) | 037, 038 | done · 22-sep |
| [x] | 042 | [Migración `0020`: `dev` y `production`](./042-migracion-0020-del-corte.md) (E1-6) | 036-041 | done · 22-sep · **aplicada en las dos ramas** |
| [x] | 068 | [`nerd-stats` reescrito](./068-nerd-stats-reescrito.md) (E5-5) | 064 | done · `cp-20261002-4` · 2-oct · desarrollo B · Nerd Stats sobre el modelo nuevo, sin cron |
| [x] | 076 | [Bitácora en Nerd Stats](./076-bitacora-en-nerd-stats.md) (E6-7) | 068, 041 | done · `cp-20261002-4` · 2-oct · desarrollo B · bitácora en Nerd Stats (change_log y movimientos de etapa) |
| [x] | 094 | [Un closer ve solo sus programas](./094-alcance-del-closer-por-membresia.md) | — | done · 27-sep · `lib/auth/alcance.ts`; dashboard, sidebar, buscador y ficha por id lo usan; ajeno = 404 |
| [x] | 097 | [Navegación por objetos y selector de programa](./097-navegacion-por-objetos-y-selector-de-programa.md) | 094 | done · 29-sep (desarrollo B): tabs por objeto en `/p/<programa>/<tab>` y selector de programa (`39bf931`, `d953769`); celular revisado en producción (cajón, selector y menú encima, sin scroll horizontal a 390 px) |
| [x] | 112 | [CI en cada push a `main` (sin protección)](./112-ci-y-main-protegido.md) | · | done · 28-sep: workflow y plantilla de PR; el CI midió el lock roto en Linux y se resincronizó. **Sin protección de `main` ni PR obligatorio** (desarrollo: velocidad); el CI es alarma, no reja |
| [x] | 113 | [Base local para desarrollar pantallas](./113-base-local-para-pantallas.md) | · | done · 28-sep: `npm run db:local` (Docker, 38 migraciones, seed por `lib/`) y `npm run dev:local`, probado de punta a punta. Falta un modo de login local (Auth.js solo tiene Google) · sembrar contra Postgres real destapó el `Date` en `moverEtapa` (arreglado) |
| [x] | 114 | [Auditoría de cálculos y reglas fijas](./114-auditoria-de-calculos-fijos.md) | · | done · 30-sep · A1-A3 arreglados; B5 (0046, `sources.calificacion` fuera) y C6 (solo USD) hechos; B4 pasa al 117 |
| [x] | 150 | [Tests rápidos: la base migrada una vez por corrida](./150-tests-rapidos-base-migrada-una-vez.md) | · | done · 1-oct · desarrollo · checkpoint `cp-20261002-1` · vitest en el CI 372 s → 274 s; migración rota revienta la corrida una vez; `npm run test:cambios` |
| [ ] | 159 | [`closer_id` se retira: quién cobró y quién vendió son FK a `users`](../../tasks/159-closer-id-se-retira.md) | 203, 167 | todo · 8-dic: paso 1 hecho, varios abonos rellenados en producción (0 sin FK); pasos 2 a 4 sin decidir · remedido 15-oct: varios abonos del 208 sin FK (solo texto), 0 llamadas; `abonos.ts` aún sella y anula por texto; `historico.ts` lo usaron el 208 y el seed · lleva relleno y migración, no es quick win |
| [x] | 204 | [Cambiar de programa conserva la pestaña visible](./204-cambiar-programa-conserva-la-pestana.md) | 097, 193, 194, 197 | done · 7-oct · conserva `seccion`, suelta filtros e ids del programa anterior |
| [x] | 207 | [La barra de lista: buscar, Filtros y Ordenar](./207-barra-filtros-y-ordenar.md) | 202 | done · `5f62161` · `cp-20261009-1` · 8-oct · falta registrar el recorrido en producción de las pantallas (el 213 recorrió Deals encima) · A-107, A-110, A-111 resueltas · cerrado en el tracker el 15-oct |
| [x] | 521 | [El login pide el selector de cuenta de Google](./521-login-con-selector-de-cuenta.md) | · | done · 8-dic · desarrollo confirma que gerencia ya entra en producción |
| [x] | 523 | [La alerta de sincronización con Meta sale solo en el programa que falló](./523-semaforo-meta-por-programa.md) | · | done · 8-dic · migración 0173 en producción y #194 en main |

## 12 · Migración y corte

7 tickets, 2 abiertos.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 077 | [Barrer las pestañas de gestión](./077-barrer-las-pestanas-de-gestion.md) (E7-1) | 111 | done · 29-sep · desarrollo B · las ocho pestañas leídas (encabezados reales) y su mapeo escrito en el ticket; el extractor del 078 lo implementa y ninguna fila se descarta en silencio (deal, llamada, sin deal por alcance o rareza) |
| [x] | 078 | [Pasa por la MISMA ingesta, nunca inserts crudos](./078-la-migracion-pasa-por-la-misma-ingesta.md) (E7-2) | 077 | reemplazado · 7-oct · no se aplica: desarrollo decidió arrancar ComunicArte y Tactical desde cero; lo reemplaza el 203 |
| [x] | 079 | [Recuperar las 55 de `Forms viejo`](./079-recuperar-las-55-de-forms-viejo.md) (E7-3) | 111 | done · 29-sep · cerrado por el traslado (111), que lo tenía en su alcance: `Forms viejo` entró en la misma corrida (ComunicArte varios leads, conciliación [n]/2.739) |
| [x] | 080 | [Los casos raros de la migración](./080-los-casos-raros-de-la-migracion.md) (E7-4) | 078 | done · 30-sep · desarrollo B · decisiones escritas, `/ajustes/migracion` recorrida; en CA la Categoría vive en `Registro 2` (`d01c461`): **regenerar el template de CA antes de aplicar el 078** |
| [x] | 081 | [COP → USD a la tasa del día](./081-cop-a-usd-en-la-migracion.md) (E7-5) | 078 | descartado · 28-sep (desarrollo): *"solo usamos USD aquí"*. No hay conversión ni tasa ni marca de abono convertido; un monto que aparezca en COP al barrer se lista como rareza (080) y no se convierte |
| [ ] | 082 | [Apagar las pestañas de gestión](../../tasks/082-apagar-las-pestanas-de-gestion.md) (E7-6) | 203 | todo · reescrito 15-oct: los closers siguen usando las hojas (incidente del 14-oct); confirmar con el equipo, solo lectura con aviso, sin borrar; el Apps Script ya no le importa al CRM (ADR 0069) · lo hace desarrollo |
| [x] | 127 | [Deshacer la migración de un programa por su huella](./127-deshacer-la-migracion-por-huella.md) | 078 | done · 30-sep · desarrollo B (`87625fe`) · `npm run migracion:deshacer -- --programa <slug> [--aplicar]`: la reversa nivel 3 del corte (`operations.md` §12.3), probada en PGlite y en la base local; se niega sin borrar si alguien trabajó encima |
| [x] | 208 | [Migrar el corte 3: agendados con Calendly y Estudiantes Noviembre](./208-migrar-el-corte-3.md) | 203 | done · 8-oct (noche) · aplicado con el ok de desarrollo: CA 91 agendados + varios estudiantes, TI 89 + 9; TI C3 desde el 28-sep. Recorrido de desarrollo hecho |

## 19 · Avisos por WhatsApp (ADR 0114, 28-oct)

Sale del grill del 28-oct sobre llevar el CRM a resultados y decisiones con Juanito, con la lectura de los cuatro
grupos de ventas de Retia. El CRM decide, Juanito entrega. Orden: 340 y 343 (las dos llevan migración, en la cola),
después 341, 342, 344 y 345, y 346 en el repo de Juanito.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 340 | [El contrato de avisos: "¿qué mando ahora?"](./340-contrato-de-avisos.md) | — | **reemplazado · 7-dic** · fusionado en 428 · antes: todo · migración |
| [x] | 341 | [El aviso al closer cuando su llamada queda sin resultado](./341-aviso-post-llamada.md) | 340 | **reemplazado · 7-dic** · fusionado en 428 · antes: todo |
| [x] | 342 | [El resumen de la mañana del closer](./342-resumen-de-la-manana-del-closer.md) | 340, 341 | **reemplazado · 2-dic** · por el 509 (D-10) (hub-simple §6) · antes: todo |
| [ ] | 343 | [La confirmación de la llamada llega desde Juanito](../../tasks/343-confirmacion-desde-juanito.md) | — | todo · migración |
| [x] | 344 | [El pulso del día en el grupo de ventas](./344-pulso-del-dia.md) | 340, 343 | **reemplazado · 2-dic** · por el 509 (D-10) (hub-simple §6) · antes: todo |
| [x] | 345 | [El banner del Hub cuando Juanito no consulta](./345-banner-de-juanito.md) | 340 | reemplazado · 8-dic (decisión de desarrollo): fusionado en 343 · antes: todo · **2-dic (hub-simple §6): fuera del Hub: va con el ticket de alertas (D-6)** |
| [ ] | 346 | [Juanito entrega los avisos y reenvía las confirmaciones](../../tasks/346-juanito-entrega-los-avisos.md) | 340, 343 | todo · toca el repo de Juanito con ok de desarrollo · desde el 3-nov lleva el playbook de confirmación a Retia (PUSH-1) |
| [ ] | 366 | [El CRM cancela en Calendly a quien no confirmó, en los casos seguros](../../tasks/366-cancelar-a-quien-no-confirmo.md) | 343 | todo · migración · ADR 0114 punto 10 (PUSH-1, 3-nov) |
| [x] | 367 | [Hoy sirve para seguir el día](./367-hoy-para-seguir-el-dia.md) | — | done · `cp-20261113-1` · 3-nov · Codex + central (`329aa29b`, `53c8acd5`, `2c6528dc`) · recorrido en dev:local, escritorio y 375 px, con una cita cancelada: sale de Citas y aparece aparte; destapó un `Date` dentro de `sql` que tumbaba el Hub en producción, arreglado |
| [x] | 368 | [Deshacer desde el log del deal](./368-deshacer-con-motivo-opcional.md) | — | done · 7-dic · `tests/deshacer.test.ts`, migración 0113 aplicada · antes: en main · 3-nov · ADR 0117 · Codex + central (`308bfcfd`) · 0113 aplicada en producción con el ok de desarrollo; recorrido en dev:local (nota anulada con motivo, etapa corregida sin motivo, actividad tachada); falta checkpoint · enmendado 13-nov: hallazgo abierto (deshacer un no show deja el pendiente Re-agenda), decidido el camino 2 (regla puntual); nueve casillas marcadas con evidencia el 13-nov; abierta solo la de Re-agenda · **14-nov: la regla del Re-agenda en main (`f52830d8`), casilla de la enmienda marcada; falta checkpoint** |

## 18 · Media (ADR 0107 a 0112, 28-oct)

Sale del grill del 28-oct sobre [`docs/media/propuesta.md`](../../media/propuesta.md). Ejecutables los pasos 1 a 3 de la
visión (medir, media entra al CRM, la fuente); los pasos 4 y 5 quedan bloqueados por las preguntas a media (§7 de la
propuesta). Orden por olas y cola de migraciones en [`plan-reparto.md`](../plan-reparto.md) §4, Ola O11.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 315 | [El rol `media` y la pregunta `trabajaContenido`](./315-rol-de-media.md) | — | done |
| [x] | 316 | [El catálogo de creadores y la pieza mínima](./316-creadores-y-pieza-minima.md) | 315 | done |
| [x] | 317 | [El link de cada pieza y el link fijo del creador](./317-link-de-pieza.md) | 316 | done |
| [x] | 318 | [El emparejador reconoce la pieza](./318-emparejar-pieza.md) | 317 | done |
| [x] | 319 | [La escalera de conversión](./319-escalera-de-conversion.md) | — | done |
| [x] | 320 | [Las ventas por escalón en el Hub](./320-escalera-en-el-hub.md) | 319 | done |
| [x] | 321 | [La vista de media](./321-vista-de-media.md) | 315 | done |
| [ ] | 322 | [El esquema del cockpit en el CRM y el traslado único](../../tasks/322-esquema-y-traslado-del-cockpit.md) | 316 | en main · 8-dic (grill): traslado en pausa, va después de la parrilla y por pantalla (docs/media/plan-parrilla-y-cockpit.md) · 8-dic (auditoría del tracker): 0108 aplicada, 16 tablas vacías; falta el traslado real con el ok de desarrollo · antes: en curso · código y migración 0108 en main y aplicada; falta el traslado real (ok de desarrollo) |
| [ ] | 323 | [La fachada del CRM para n8n y el repunte de los workflows](../../tasks/323-fachada-para-n8n.md) | 322 | todo · edita n8n con ok de desarrollo |
| [ ] | 324 | [Banco I: referentes, candidatos y calificación](../../tasks/324-referentes-y-calificacion.md) | 321, 323 | todo |
| [ ] | 325 | [Banco II: colecciones y guiones limpios](../../tasks/325-colecciones-y-guiones.md) | 324 | todo |
| [ ] | 326 | [La parrilla del día](../../tasks/326-parrilla-del-dia.md) | 317, 321 | por grill · 8-dic: va primero; maqueta y reunión con media y gerencia (R1 a R5 del plan) |
| [ ] | 327 | [Apagar el cockpit](../../tasks/327-apagar-el-cockpit.md) | 324, 325 | todo · lo hace desarrollo |
| [x] | 328 | [El transcript desde el link de Grain](./328-transcript-desde-grain.md) | — | done · 8-dic (auditoría del tracker): 61 transcripts en producción (60 leídos), cron y alarma en main · antes: en curso · código y migración 0109 (transcripciones_llamada) aplicada; falta la prueba contra un link real de Grain |
| [ ] | 329 | [Los insights de cada llamada](../../tasks/329-insights-por-llamada.md) | 328 | todo · migración · tope de IA lo confirma desarrollo |
| [ ] | 330 | [El reporte semanal de insights](../../tasks/330-reporte-semanal-de-insights.md) | 319, 321, 329 | todo |
| [ ] | 331 | [El aviso semanal de insights por WhatsApp](../../tasks/331-aviso-semanal-por-whatsapp.md) | 330, 340 | todo · toca el repo de Juanito · reconciliar con el contrato de avisos (ADR 0114) |
| [ ] | 332 | [El agente del cruce: propuestas en el banco](../../tasks/332-agente-del-cruce.md) | 325, 330 | todo |
| [ ] | 333 | [Los estados de la pieza con su significado](../../tasks/333-estados-y-tipos-de-pieza.md) | 316 | bloqueado · preguntas 2 y 3 a media |
| [ ] | 334 | [Plantilla de recurrencias, tareas, avisos, calendario y desviaciones](../../tasks/334-plantilla-tareas-avisos-calendario.md) | 333 | bloqueado · preguntas 1 a 3 a media |
| [-] | 335 | [Origen × escalón en el Hub](./335-origen-por-escalon.md) | 318, 320 | **descartado · 7-dic** · Hub › Origen ya no existe (412); el cruce por escalón no tiene pantalla (docs/hub-simple.md §6) · antes: bloqueado · un mes de piezas con link |
| [ ] | 336 | [Scoping: el manejo de media en el CRM, con Metricool de referente](../../tasks/336-scoping-manejo-de-media-tipo-metricool.md) | — | todo · levantamiento, no construcción; **ruta crítica del paso 4** (29-oct); guion en `docs/media/mapa-mece.md`; desbloquea 333 y 334 |
| [ ] | 337 | [Subir formatos al banco](../../tasks/337-formatos-al-banco.md) | 321, 324 | todo · faltante de la verificación de crudos (28-oct) |
| [ ] | 338 | [Insumos del creador e inbox de crudos](../../tasks/338-insumos-del-creador.md) | 316, 321 | todo · faltante de la verificación de crudos (28-oct) · video espera el presupuesto de almacenamiento |
| [x] | 339 | [Abono adicional: lo vendido aparte del programa](./339-abono-adicional.md) | — | reemplazado · 8-dic (auditoría del tracker): reemplazado por el 520 (ADR 0137): el abono adicional ya no existe · antes: en main · 28-oct (`296cf639`) · falta el caso real de closer B · ADR 0113 · reporte de operaciones del 28-oct (1:1 de closer B rechazado por la reja del sobrepago) · lleva migración |
| [x] | 347 | [Calor en las ventas por escalón](./347-calor-en-la-escalera.md) | 320 | done · pedido de desarrollo del 29-oct · solo presentación, ninguna cifra cambia · lo reutiliza el 335 |
| [x] | 348 | [El MCP del CRM, fase 1: solo lectura, solo developers](./348-mcp-del-crm.md) | — | done · 8-dic · el developer usa las once herramientas en producción con `claude mcp add` y la cifra cuadra con el Hub (Tactical octubre 17 = 17 = SQL independiente; Comunicarte 39 = Hub) · test dueño `tests/mcp-hechos-paridad.test.ts` · migración 0117 aplicada · agrupado en G4 |
| [x] | 383 | [El MCP del CRM, fase 2: OAuth propio y todos los roles](./383-mcp-oauth-para-todos.md) | 348 | done · 9-dic (decisión de desarrollo): cerrado con el recorrido a mano; la fase ChatGPT se descarta y las conexiones reales quedan al uso · antes: en main · 8-dic · desconectar, revocar, los cinco puntos y el recorrido a mano del consentimiento (reemplaza `test:humo`, decisión de desarrollo) hechos; falta un closer real en claude.ai, Claude Code con `/mcp` y ChatGPT (fase 3) · ADR 0119 · agrupado en G4 | |
| [-] | 384 | [El MCP del CRM: escrituras con vista previa](./384-mcp-escrituras.md) | 348 | reemplazado por el 411, su F2 (D4, desarrollo, 12-nov) · no se toma suelto · lleva migración (origen `mcp`) |
| [x] | 385 | [Auditoría completa de métricas y datos del CRM: una definición por cifra, modelo justificado, consultas centralizadas y contrato](./385-mcp-integridad-de-tools-de-metricas.md) | 348 | done · 12-nov · checkpoint `cp-20261112-1` · F0 a F7 verificadas con evidencia (H4) · hijos abiertos fuera de sus casillas: 390, 401, 403 |
| [x] | 386 | [Integridad de las tools de operación del MCP, por rol](./386-mcp-integridad-de-tools-de-operacion.md) | 348, 384 | done · 8-dic · matriz rol × tool revisada con desarrollo y verificada contra el registro; tandas O1 a O3 y configuración C1 y C2 en main; #247 (2e083c2d, scope OAuth del paid desde `ACCIONES`) y #249 (e4498946, bandeja paginada); guía de onboarding actualizada por rol · ventana y meta del SKU fuera del MCP salvo pedido de desarrollo |
| [-] | 387 | [El MCP del CRM: administración visual, evaluación de descubrimiento y visualizaciones](./387-mcp-administracion-visual-y-visualizaciones.md) | 348, 385 | **descartado · 9-dic** · decisión de desarrollo; la robustez que pedía va en el 528 al 531 · antes: idea · 7-nov · pedido de desarrollo: ver y administrar el MCP sin código y gráficas en el chat · docs/mcp.md §7 y §8 |
| [x] | 388 | [F2 tanda 2: paridad de lo que F2 no cubrió](./388-f2-tanda-2-paridad-de-lo-no-cubierto.md) | — | done · 9-nov · informe `f2b-paridad.md`, sin divergencias críticas · hijo del 385 (F7) |
| [x] | 389 | [Lead bien escrito al nacer](./389-lead-bien-escrito-al-nacer.md) | 388 | done · 9-nov · M1 y M2 aplicadas; contactos de las 18 altas manuales rellenados y verificados en producción · hijo del 385 (F7) |
| [x] | 390 | [Captura del resultado de la cita](./390-captura-del-resultado-de-la-cita.md) | 353 | done · 8-dic · cobertura medida (Comunicarte 23-[%] → 59-[%]) y parcial en Ventas sobre llamadas (#248, ae3576e6) |
| [x] | 391 | [Closer: los datos huérfanos (fase A)](./391-closer-una-pregunta-y-un-dato.md) | — | done · 7-nov · hijo del 385 (F7) · ola 1 · migración M3 · ADR 0122 · ok de desarrollo para escribir 3 abonos y 3 ventas |
| [x] | 404 | [Closer: una pregunta y una definición (fase B)](./404-closer-una-pregunta-y-una-definicion.md) | 391, 392, 393 | done · 7-nov · hijo del 385 (F7), partido del 391 · ola 2 · sin migración |
| [x] | 405 | [Alerta: Cierre Perdido con abonos vigentes](./405-alerta-abono-en-cierre-perdido.md) | 392 | done · 8-nov · hijo del 385 (F7) · decisión de desarrollo · sin migración |
| [x] | 406 | [Leads: quien solo dejó un parcial cuenta](./406-leads-cuentan-a-quien-solo-dejo-un-parcial.md) | 389 | done · 8-nov · hijo del 385 (F7) · F2B-02 · el 389 ya lo resolvía; test de paridad agregado |
| [x] | 407 | [MCP analítico para gerencia y pauta](./407-mcp-analitico-gerencia-y-pauta.md) | 383, 397, 399, 403 | done · 8-dic · revisión forjada local con gerente limitado y paid trafficker · antes: en main · 7-dic · limpieza (README §28) · antes: en curso · fase 1 en producción (18-nov); faltan la llamada real por un cliente y la fase 2 · agrupado en G4 (verificación); fase 2 con la hija H2 |
| [x] | 408 | [Aviso de estudiante nuevo a CS](./408-aviso-de-estudiante-nuevo-a-cs.md) | 259 | done · 8-dic (auditoría del tracker): 88 de 88 avisos entregados y confirmados por Juanito (9-nov a 7-dic) · antes: en main · 7-dic · limpieza (README §28) · antes: todo · 9-nov · construido y en producción, falta Juanito y el checkpoint · pedido de gerencia · Juanito avisa por WhatsApp al CS del programa (ADR 0128) |
| [x] | 409 | [Conectar la IA desde Mi espacio, con la dirección y los pasos a la vista](./409-conectar-ia-desde-mi-espacio.md) | 383 | done · 9-nov · A-175 (operaciones) · sin migración |
| [x] | 410 | [Abonos en COP: la conversión a USD se congela al registrar](./410-abonos-en-cop-conversion-congelada.md) | 395 | **reemplazado · 16-dic** · por el ADR 0161 (pesos del comprobante, sin conversión automática) · antes: idea · 9-nov · «maybe muy maybe»: todo sigue en USD · D1 a D3 respondidas, D4 y D5 abiertas · migración · hoy el closer no puede abonar en COP (zod solo USD) |
| [x] | 411 | [El MCP del CRM como puerta total: sin límites de acciones ni métricas](./411-mcp-puerta-total-sin-limitaciones.md) | 348, 383 | done · 17-nov · PR #28 (8e2fd58f), CI verde · PRIORIDAD ALTA (desarrollo, 9-nov): antes de seguir con 384, 386, 387 y 407 · ADR 0129 · diagnóstico L1 a L11 medido en `mcp_llamadas` · fases F0 a F5 · F0 cerrada el 12-nov (H3): D1 a D6 respondidas por desarrollo, medición en `scripts/informe-mcp.ts` · F1 cerrada el 12-nov (H3a): búsqueda global, filtros por nombre o id, `consultar_hechos` y tablero paginado en SQL · F2 ola 1 en main el 13-nov: `preparar_accion` y `confirmar_cambio` con `mover_etapa` y `deshacer_evento`, migraciones 0134 y 0135 · F2 ola 2 en main el 13-nov: dinero, llamadas y anular (diez acciones), guarda única con 404, lector del origen en la ficha · absorbe el 384 como F2 · **17-nov: F0 a F4 hechas (informe de 7 días anotado en el ticket; hueco de pauta y los tres «Pendiente en el MCP» cerrados en `resumen_del_hub`); F5 hecha: A-177 decidida (b) por desarrollo, ADR 0134 y `reasignar_deal`; en PR borrador, falta el CI** |
| [x] | 392 | [Venta: un solo recorrido](./392-venta-un-solo-recorrido.md) | 351, 353 | done · 9-nov · un solo recorrido de venta; merge `a8bf350e` · hijo del 385 (F7) |
| [x] | 393 | [Dinero: una sola suma](./393-dinero-una-sola-suma.md) | 392 | done · 8-nov · hijo del 385 (F7) · reja sin CHECK · `cupos_con_caja` pasa al 403 |
| [x] | 394 | [El programa lo garantiza la base](./394-el-programa-lo-garantiza-la-base.md) | — | done · 9-nov · migraciones 0128 (M4) y 0129 (M5) en producción · ADR 0125 · CI verde `8d22d053` (el primer CI cazó 3 tests que cruzaban programas y la RLS olvidada de `proyecciones_roas`) |
| [x] | 395 | [Moneda: un `CHECK` y una regla de suma probada](./395-moneda-un-check-y-una-regla-de-suma.md) | 388 | done · 9-nov · migraciones 0126 y 0127 aplicadas, CI verde `ba15992b` · ADR 0124 · hijo del 385 (F7) · antes: todo · 7-nov · hijo del 385 (F7) · ola 2 · migración M6 · ADR 0124 |
| [x] | 396 | [Cohortes: solape decidido](./396-cohortes-solape-decidido.md) | — | done · 8-nov · hijo del 385 (F7) · sin solape (desarrollo) · fechas corregidas en producción · migraciones 0121 y 0122 preparadas, sin aplicar · ADR 0123 |
| [x] | 397 | [Un nombre por concepto: glosario y rótulos](./397-un-nombre-por-concepto-glosario-y-rotulos.md) | 389, 390, 392, 393 | done · 8-nov · hijo del 385 (F7) · ola 3 · sin migración · Objetivo de leads se mide contra personas |
| [x] | 398 | [Diccionario y documentos al día](./398-diccionario-y-documentos-al-dia.md) | — | done · 9-nov · merge `3fd5d18b` · hijo del 385 (F7) · solo documentación |
| [x] | 399 | [MCP: salida con nombres de negocio y descripciones estándar](./399-mcp-salida-con-nombres-de-negocio.md) | 397 | done · 9-nov · once tools con `outputSchema`, paridad y volumen; la medición de descubrimiento pasa al 387 · hijo del 385 (F7) · sin migración |
| [x] | 400 | [MCP: rechazos de validación auditados y mes concreto](./400-mcp-rechazos-auditados-y-mes-concreto.md) | — | done · 7-nov · hijo del 385 (F7) · ola 0 · migración M8 solo si hace falta |
| [x] | 401 | [Retiro de lo muerto en la base](./401-retiro-de-lo-muerto-en-la-base.md) | 361, 391, 404, 389 | done · 14-nov · checkpoint `cp-20261114-2` · código M9 a M14 hecho el 9-nov · migraciones M9 a M14 (0137 a 0142) aplicadas en producción, ADR 0131; pasa a done con el checkpoint verde que las incluya · 7-nov · hijo del 385 (F7) · ola 4 · migraciones M9 a M14 · ADR 0126 · decisión de desarrollo sobre `leads.pais` |
| [x] | 402 | [Retención de entregas y notificaciones](./402-retencion-de-entregas-y-notificaciones.md) | — | done · 9-nov · ADR 0127 aceptada por desarrollo (180/90 días), cron `/api/cron/retencion`, CI verde (`4771f1f7`) · antes: todo · 7-nov · hijo del 385 (F7) · ola 4 · sin migración · ADR 0127 |
| [x] | 403 | [Registro tipado completo y diccionario generado](./403-registro-tipado-completo-y-diccionario-generado.md) | 397, 389, 390, 391, 404, 392, 393, 351, 355 | done · `cp-20261113-1` · 13-nov · 10-nov · absorbe el 413 (audit del Hub) · **todas las casillas marcadas** (F0 a F5: audit, D-A a D-E, vocabulario único, trinquete en 0, dorados, guardianes, paridad) · migración 0133 aplicada en producción · deuda nombrada: `inbox-perdidos-en-calendly.tsx` e `inbox-sin-dueno.tsx` infieren «Sin UTM» de tres campos nulos
| [x] | 349 | [Hub › Pauta: no shows por origen, cifras que abren sus personas y periodo visible](./349-pauta-no-shows-y-listas-por-origen.md) | 093, 251, 262 | done · 29-oct · build limpio y revisado en pantalla (base local) |
| [x] | 350 | [ROAS por anuncio y campaña, y el registro de llamadas exportable](./350-roas-y-llamadas-por-anuncio-y-campana.md) | 123, 247, 349 | done · 9-dic · recorrido claro y oscuro hecho (gerente y pauta); lo del 287 cubierto por `hub/pauta-citas.csv`, sin filtro en Calls (decisión de desarrollo) |
| [x] | 528 | [Las lecturas del MCP sin fuerza bruta: el Hub y las listas a la escala del equipo](./528-mcp-lecturas-sin-fuerza-bruta.md) | 526 | done · 16-dic · p95 de `resumen_del_hub` 2,1 s (antes 6,8 s) · antes: en main · 9-dic · #260: memoria por llamada en un solo punto, hechos por SKU en SQL, abono por la línea del abono como el Hub; ADR 0152 (students, cartera y bandeja leen con su pantalla); falta solo el p95 en producción (16-dic) · antes: en curso · 9-dic · en PR: el MCP recuerda cada lectura una vez por llamada; `resumen_del_hub` 158 consultas (79 idénticas) → 80 (0), students 21 → 13, cartera 17 → 9, hechos por SKU en una consulta; guardián por herramienta; students, cartera y bandeja siguen paginando en memoria (reglas en TypeScript, pide ADR); falta p95 en producción · antes: todo · pedido de desarrollo tras el brief del MCP |
| [x] | 529 | [Un deploy no rompe a los clientes conectados, y la bitácora nunca tumba una respuesta](./529-mcp-contrato-estable-con-clientes-conectados.md) | — | done · 9-dic · #255 · antes: en curso · 9-dic · PR abierto: esquema publicado tolerante y validación estricta en el servidor, bitácora de mejor esfuerzo, lote con mensaje, `program_id` por `contexto.anotacion` |
| [x] | 530 | [Agendar con Calendly no deja citas huérfanas](./530-agendar-con-calendly-sin-citas-huerfanas.md) | — | done · 9-dic · #256 · antes: en curso · 9-dic: en PR #256; no se cancela, el webhook es la fuente de verdad (desarrollo): la persona ve que la cita sí quedó y el deal recibe una nota |
| [x] | 531 | [OAuth y tokens endurecidos antes de que se conecte todo el equipo](./531-oauth-y-tokens-endurecidos.md) | 383 | done · 9-dic · #254, #257 y #261; 0178, 0179 y 0180 aplicadas en producción · antes: en curso · 9-dic · A, B, C, D y E hechos (0178 y 0179 aplicadas en producción); falta borrar `refresh_anterior_hash` en dos tiempos · rebinding de DNS, reúso del refresh, token sin vencimiento, retención de vistas previas; dos migraciones con ok de desarrollo |
| [x] | 532 | [Cobertura del MCP: cada capacidad pendiente se expone o queda fuera con razón](./532-mcp-cobertura-de-lo-pendiente.md) | 386 | done · 9-dic · #259: 13 acciones expuestas y 46 fuera con razón; los clientes se reconectan una vez · antes: en curso · 9-dic · construido en la rama 532-mcp-cobertura (falta el merge). Desarrollo aprobó: 13 se exponen y 46 quedan fuera con razón |
| [x] | 533 | [Deals carga por columna y monta solo lo visible](./533-deals-carga-por-columna.md) | 526, 528 | done · 19-dic: p95 del servidor 0,38 s (antes 1,4 a 3,1 s) · 9-dic · PR #264: primera página de 40 por columna con cifras de la columna entera, el resto al bajar, columnas virtualizadas; la página del MCP busca también por teléfono y cédula · recorrido local hecho · producción 9-dic: 59 tarjetas montadas de [n], [n] nodos, documento de 420 KB |
| [x] | 534 | [Próxima cohorte se retira: pasar de ciclo es cambiar el SKU](./534-proxima-cohorte-se-retira.md) | 512, 525 | done · 9-dic · PR #266 · 0181 aplicada en producción · ADR 0153: sin pendiente, pantalla ni herramientas; Cambiar SKU o Seguimiento si el ciclo no existe |
| [x] | 535 | [Código muerto y textos del modelo viejo de cohortes](./535-codigo-muerto-tras-skus.md) | 534 | done · 9-dic · PR #267 · archivos, acciones y campos sin lector; textos que piden crear o activar una cohorte |
| [x] | 536 | [El esquema publicado del MCP solo describe; el servidor valida](./536-esquema-publicado-tolerante.md) | 529 | done · 9-dic · PR #269 · sin required, enum ni restricciones; todo tipo admite null |
| [x] | 537 | [Abrir el deal marca vistas sus novedades de Calendly](./537-novedad-calendly-vista-al-abrir.md) | 201, 222, 223 | done · 9-dic · PR #268 · el número sin ver de Mi espacio no bajaba desde el 222 |
| [x] | 554 | [Barrido del MCP antes del onboarding](./554-barrido-del-mcp-antes-del-onboarding.md) | — | done · 14-dic · #317, #318, #319, #325, #316 (0190 y 0191 aplicadas en producción) y #327; barrido final sobre main sin errores internos |
| [x] | 556 | [Lo que hoy rompe un flujo o da una cifra equivocada](./556-lo-que-rompe-un-flujo-del-mcp.md) | — | done · 14-dic · #329 (`74066701`), repetido en producción; Calendly del punto 3 en el 555 #28 |
| [x] | 558 | [Escrituras que pueden dejar datos incoherentes](./558-escrituras-que-dejan-datos-incoherentes.md) | 561, 562 | done · 14-dic · #331 (`c6fda795`), repetido en producción; tres seguimientos con migración o capa nueva anotados en el ticket |
| [x] | 562 | [Cimientos del MCP: lo que toda herramienta y acción hereda](./562-cimientos-del-mcp.md) | 556 | done · 14-dic · #330 (`bc5ab3f4`) y #332 (`a9c2bb7b`), repetido en producción |
| [x] | 557 | [Cifras del Hub y de pauta que no cuadran o se malinterpretan](./557-cifras-del-hub-que-se-malinterpretan.md) | 556, 562 | done · 14-dic · #333 (`25bb21de`) y #337 (`1d989c80`), cuadrado en producción |
| [x] | 561 | [Decisiones de producto que salieron del barrido del MCP](./561-decisiones-de-producto-del-mcp.md) | — | done · 14-dic · respondidas por desarrollo, ejecutadas en el 556, 558, 560 y 562 |
| [x] | 560 | [Lecturas del MCP que no responden la pregunta](./560-lecturas-del-mcp.md) | 561, 562 | done · 14-dic · #335 (`7080d27c`) y #336 (`729ff856`, migración 0192), repetido en producción por rol |
| [x] | 559 | [Textos del MCP: vistas previas, errores e índice](./559-textos-del-mcp.md) | 556, 562 | done · 14-dic · #334 (`7b1e86ab`) y #338 (`41b10721`), repetido en producción |
| [x] | 550 | [El MCP, más rápido y más liviano](./550-mcp-mas-rapido-y-liviano.md) | 545 | done · 14-dic · #306 y #339 (`d963da5c`), medido en producción |
| [x] | 574 | [Las gráficas del CRM se dibujan con shadcn](./574-graficas-con-shadcn.md) | — | done · 16-dic · #356, abierto en producción |
| [x] | 575 | [La pestaña Gráficas y «¿Vamos a llegar?»](./575-pestana-graficas-vamos-a-llegar.md) | 574 | done · 16-dic · #354 y #358 (`7ad97d7d`), cuadrado en producción en dos programas |
| [x] | 576 | [Gráficas de entrada, citas y deals, y el filtro de canal](./576-graficas-entrada-citas-y-deals.md) | 575 | done · 17-dic · #357, #361 y #363, cuadrado en producción en dos programas |
| [x] | 577 | [Gráficas de la plata y por closer](./577-graficas-plata-y-closers.md) | 576 | done · 17-dic · #360, #362, #363 y #364, cuadrado en producción en dos programas |

## 17 · Agendamiento: piloto de dCal (23-oct)

Dapta sacó dCal, un agendador gratis y open source. La evaluación del 23-oct (con los docs y el código, sin crear
nada) está en el ticket: sirve para el round robin y la API, pero no reemplaza hoy el flujo del formulario. Desarrollo
pidió un piloto antes de decidir.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 308 | [Piloto de dCal](./308-piloto-dcal.md) | — | descartado · 8-dic (decisión de desarrollo): cerrado con su veredicto del 23-oct · antes: en curso · fases 1 y 2 hechas el 23-oct (API y team round robin); Meet verificado y caminos desde el formulario evaluados el 24-oct · falta: el reparto con operaciones activo y el webhook |

## 16 · Envíos falsos (ADR 0105, 23-oct)

7 tickets, todos abiertos. Salen del troll del 22-oct en Tactical (una amenaza en el nombre del envío, con cita en el
Calendly de un closer), de la medición del 23-oct (~5 personas falsas en varios envíos de 90 días) y del grill de ese
día. Cola de migraciones: 301 y después 304. El 303 no toca la base y arranca en paralelo con el 301.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [-] | 301 | [Vigencia de envíos](./301-vigencia-de-envios.md) (migración de `submissions` y `leads`) | — | **descartado · 7-dic** · desarrollo descarta el frente de envíos falsos (ADR 0105) · antes: todo |
| [-] | 302 | [Vigencia de leads](./302-vigencia-de-leads.md) | 301 | **descartado · 7-dic** · desarrollo descarta el frente de envíos falsos (ADR 0105) · antes: todo |
| [-] | 303 | [Las reglas deterministas de un envío falso](./303-reglas-de-envio-falso.md) | — | **descartado · 7-dic** · desarrollo descarta el frente de envíos falsos (ADR 0105) · antes: todo |
| [-] | 304 | [El veredicto de cada envío y la marca Sospechoso](./304-veredicto-y-marca-sospechoso.md) (migración) | 303 | **descartado · 7-dic** · desarrollo descarta el frente de envíos falsos (ADR 0105) · antes: todo |
| [-] | 305 | [El juez Haiku](./305-juez-haiku.md) | 304 | **descartado · 7-dic** · desarrollo descarta el frente de envíos falsos (ADR 0105) · antes: todo |
| [-] | 306 | [Aviso, pestaña Sospechosos en Inbox y "Es real"](./306-aviso-y-pestana-sospechosos.md) | 304 | **descartado · 7-dic** · desarrollo descarta el frente de envíos falsos (ADR 0105) · antes: todo |
| [-] | 307 | [Anular por envío falso, en cascada](./307-anular-por-envio-falso.md) | 302, 306 | **descartado · 7-dic** · desarrollo descarta el frente de envíos falsos (ADR 0105) · antes: todo |

## 15 · Ola O8 · Mover o anotar, y el hub del closer (9-oct)

11 tickets, todos abiertos. Salen de la reunión del 9-oct con operaciones, closer A y el equipo de Tactical
(`docs/anotaciones.md` A-118 a A-131) y del grill de esa tarde (ADR 0081 y ADR 0082). Reparto en
[`plan-reparto.md`](../plan-reparto.md) §4, ola O8.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 215 | [Retirar los intentos y la alerta de los tres intentos](./215-retirar-los-intentos.md) | · | done (cp-20261009-4) |
| [x] | 216 | [Retirar el origen declarado](./216-retirar-el-origen-declarado.md) | · | done (cp-20261009-5) · migración 0074; se perdieron 7 de 389 áreas declaradas |
| [x] | 217 | [Anotar: el botón, su diálogo y la Transición con dos gestos](./217-anotar.md) | 215 | done (cp-20261009-5) |
| [x] | 218 | [Más motivos de reagenda, y "Otro" con texto](./218-motivos-de-reagenda.md) | 217 | done (cp-20261009-7) · migración 0075 y 4 motivos cargados |
| [x] | 219 | [Mover pide adentro lo que la etapa destino necesita](./219-mover-pide-lo-de-la-etapa.md) | 215, 216, 217 | done (cp-20261009-8) |
| [x] | 220 | [El aviso de lo que cambió](./220-aviso-de-lo-que-cambio.md) | 217, 219 | done (cp-20261009-9; recorrido 390 px ok) |
| [x] | 221 | [Mi espacio en tres pestañas: Info, Notificaciones y Métricas](./221-mi-espacio-en-tres-pestanas.md) | · | done (cp-20261009-4) |
| [x] | 222 | [Notificaciones: lo que te toca, por tipo, con las tarjetas](./222-notificaciones.md) | 221 | done (cp-20261009-5) |
| [x] | 223 | [El número sin ver](./223-el-numero-sin-ver.md) | 222 | done (cp-20261009-6) |
| [x] | 224 | [El menú del closer: solo lo que puede abrir](./224-menu-del-closer.md) | 221 | done (cp-20261009-6) |
| [x] | 225 | [Deals filtra por fecha de llamada y de próximo contacto](./225-filtro-por-llamada-y-proximo-contacto.md) | · | done (cp-20261009-4) |
| [x] | 226 | [Chip "Sin Grain" en Notificaciones](./226-chip-sin-grain.md) | 222 | done (cp-20261009-10) |
| [x] | 227 | [Cohorte por definir, y Cambiar cohorte arriba en la ficha](./227-cohorte-pendiente-y-cambiar-cohorte-arriba.md) | · | done (cp-20261010-1) · migración 0076 en producción |
| [x] | 228 | [Anotar nunca mueve; En gestión entra por Mover a](./228-anotar-nunca-mueve.md) | · | done (cp-20261010-1) |
| [x] | 229 | [Pulido del recorrido del 227 y el 228](./229-pulido-del-recorrido-227-228.md) | 227, 228 | done (cp-20261010-1; recorrido en base local ok) |
| [x] | 230 | [Una llamada solo es show cuando su hora ya pasó](./230-show-solo-despues-de-la-hora.md) | · | done (cp-20261014-1) · 12-oct · implementó Codex, revisado  |
| [x] | 231 | [Próxima cohorte cambia la cohorte del deal en el acto](./231-proxima-cohorte-cambia-la-cohorte-ya.md) | 227 | done (cp-20261014-1) · 12-oct · implementó Codex, revisado; 0 deals con el pendiente viejo en producción (script retirado)  |
| [x] | 232 | [Marcar Show sobre una cita existente no pide ni valida hora](./232-show-sobre-cita-sin-pedir-hora.md) | 230 | done (cp-20261014-1) · 12-oct · implementó Codex, revisado  |
| [x] | 233 | ["Pagó ahora" con el pago completo deja el deal en Ganado Completo](./233-pago-completo-desde-pago-ahora.md) | · | done (cp-20261014-1) · 12-oct · implementó Codex, revisado  |
| [x] | 234 | [Log de eventos en texto para quien no es developer, y sin SQL guardado como valor](./234-log-de-eventos-legible.md) | · | done (cp-20261014-1) · 12-oct · implementó Codex, revisado  |
| [x] | 235 | [El comprobante de un abono se puede subir como archivo](./235-comprobante-como-archivo.md) | 233 | done (cp-20261014-1) · 13-oct · se construyó en 238 a 241 (ADR 0085); C-6 cerrada (los tres formatos)  |
| [x] | 236 | [Un gerente puede operar como closer sin dejar de ser gerente](./236-gerente-opera-como-closer.md) | · | done (cp-20261014-1) · 12-oct · implementó Codex, revisado; 0077 aplicada en producción  |
| [x] | 237 | [Completar requisitos en Ganado completo, y una cita = una llamada](./237-completar-requisitos-en-ganado-completo.md) | · | done (cp-20261014-1) · 13-oct · implementó Codex, revisado  |
| [x] | 238 | [El almacén de archivos: `lib/archivos/`, la tabla y el bucket](./238-almacen-de-archivos.md) | 235 | done (cp-20261014-1) · 13-oct · 0078 y 0079 (RLS) en producción; bucket `comprobantes` creado (privado, 5 MB, lista blanca)  |
| [x] | 239 | [Subir y ver el comprobante de un abono desde la ficha](./239-comprobante-en-la-ficha.md) | 238 | done (cp-20261014-1) · 13-oct · implementó Codex, revisado; recorrido local y humo (4 roles) ok  |
| [x] | 240 | [El comprobante se sube al registrar el abono](./240-comprobante-al-registrar-el-abono.md) | 239 | done (cp-20261014-1) · 13-oct · implementó Codex, revisado; recorrido local ok (abono + archivo en una transacción)  |
| [x] | 241 | [Respaldo de los comprobantes en Drive, y barrido de pendientes](./241-respaldo-de-comprobantes-en-drive.md) | 238 | done (cp-20261014-1) · 13-oct · implementó Codex, revisado; probado contra la unidad real; cron diario 09:00 UTC  |
| [x] | 242 | [Una devolución se registra como devolución, no como abono anulado](./242-devoluciones.md) | 240 | done · 19-dic · ADR 0163 · PR #370 · migraciones 0197 y 0198 aplicadas |
| [x] | 243 | [`/nerd-stats` revienta en producción](./243-nerd-stats-revienta.md) | · | **reemplazado · 7-dic** · fusionado en 435 · antes: todo · 14-oct · **prioridad**: causa raíz primero (posibles parámetros cruzados en el pooler, que afectaría a otras pantallas) |

## 14 · Ola O4 · la operación sin fricción (3-oct, noche)

7 tickets, 1 abierto (el 185, que arranca con la reorganización de desarrollo). Salen del recorrido 8 de desarrollo (`docs/anotaciones.md` A-82 a A-92). Reparto en
[`plan-reparto.md`](../plan-reparto.md) §4, ola O4. Lo de código que falta para operar (el 167) va dentro.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 181 | [Deals: tablero fijo, dinero por etapa, orden, cohorte y tarjeta clicable](./181-deals-tablero-fijo.md) | · | done · `cp-20261004-1` · 4-oct · tablero fijo (arreglo de la sesión central: `md:max-h-dvh`), dinero por etapa, orden, cohorte, tarjeta clicable; recorrido hecho |
| [x] | 182 | [Transición en dos columnas, y corregir el último movimiento](./182-transicion-en-dos-columnas-y-corregir.md) | · | done · `cp-20261004-1` · 4-oct · corregir el último movimiento y Transición en dos columnas; migración 0066; motivos de corrección sembrados en producción con el ok de desarrollo; el movimiento que dispara una actividad lo firma la persona (sesión central); falta que desarrollo vea el rojo al arrastrar |
| [x] | 183 | [Mi espacio: lo que necesita atención y las métricas de quien lo mira](./183-mi-espacio-alertas-y-metricas.md) | · | done · `cp-20261004-1` · 4-oct · Mi espacio con Necesita atención y Mis métricas; fix-up de Kiro: métricas por `users.id` (`claveCloser`), sin `closer_id` ya no se cae; recorrido hecho |
| [x] | 184 | [Leads: envíos desplegables, y los duplicados se deciden donde se trabaja](./184-leads-envios-y-duplicados.md) | · | done · `cp-20261004-1` · 4-oct · envíos desplegables, separar abre el deal del lead nuevo, duplicado decidido en la ficha; recorrido hecho |
| [x] | 167 | [Quién cobró es una FK, y Facturación clara](./167-quien-cobro-es-una-fk.md) | · | done · `cp-20261004-1` · 4-oct · `abonos.registrado_por_user_id` (0065), `closer_id` opcional, Facturación A-15 a A-17, fuera `buscar-llamada.ts` |
| [x] | 186 | [Los duplicados: cada closer decide solo los de sus deals, y la lista no crece](./186-duplicados-solo-de-mis-deals.md) | 184 | done · `cp-20261004-1` · 4-oct · cada closer ve y decide solo los duplicados de sus deals (forjado: rechazo sin escribir), paginados; recorrido hecho |
| [x] | 185 | [Pantalla fija en Leads, Calls, Inbox y Students](./185-pantalla-fija-en-toda-la-app.md) | 181, 183, 184, 186 | done · `cp-20261004-3` · O5 · S5 · tabla aprobada por desarrollo; Calls de a 50, pestañas en Inbox y Leads, Students compacto; textos de Programa (A-88). Suelto: `avisoDelFormulario` sin uso |


### Ola O6 · el dashboard confiable (abierta el 4-oct)

Sale de "Lo que sigue del dashboard" del 148 y del ADR 0079 (desarrollo, 4-oct: las tasas sobre el mismo grupo de
personas). Reparto en [`plan-reparto.md`](../plan-reparto.md) §4, ola O6.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 187 | [Las tasas del embudo sobre el mismo grupo de personas](./187-tasas-sobre-el-mismo-grupo.md) | 148 | done · `cp-20261005-1` · desarrollo B · 5-oct · `tasas-del-grupo.ts`; recorrido y 375 px hechos |
| [x] | 188 | [Cada cifra del dashboard abre su lista: embudo por etapa y comparativo](./188-cada-cifra-del-dashboard-abre-su-lista.md) | 148, 065 | done · `cp-20261005-1` · desarrollo B · 5-oct · embudo por etapa y comparativo abren su lista; sin B; una etiqueta de closer; tono por antigüedad |
| [x] | 189 | [Agendas creadas, ocurridas y futuras, y el no-show por semana](./189-agendas-creadas-ocurridas-y-futuras.md) | 187 | done · `cp-20261005-1` · desarrollo B · 5-oct · agendas por semana (creadas, ocurridas, show, no-show) y próximas desde hoy |
| [x] | 190 | [Series por mes en Dinero y el acumulado contra el mes anterior](./190-series-mensuales-en-dinero.md) | 148, 146 | done · `cp-20261005-1` · desarrollo B · 5-oct · build, recorrido y 375 px hechos |
| [x] | 191 | [Las banderas rojas que faltan en el Pulso](./191-banderas-rojas-del-pulso.md) | 148 | done · `cp-20261005-2` · desarrollo B · 5-oct · `banderas-del-pulso.ts`: atendidos sin valor y sin Grain, foto de hoy, con su lista; cadenero (5-oct): "sin valor" solo en las etapas que exigen el valor vendido (128) |
| [x] | 192 | [El dashboard de todos los programas con las secciones nuevas](./192-todos-los-programas-con-las-secciones.md) | 148 | done · `cp-20261005-1` · desarrollo B · 5-oct · build, recorrido, costura (caja de todos = suma) y 375 px hechos |

**Frente de pantallas (desarrollo, 4-oct): la pantalla fija como estándar del CRM** (A-97 a A-101). Primero 193 y 196 en
paralelo; 194, 195 y 197 cuando el 193 esté en `main` (usan su pieza de pestañas).

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 193 | [Las pestañas son una pieza, y el Inbox en Llamadas y Deals](./193-pestanas-y-el-inbox-en-dos-barras.md) | 185 | done · `cp-20261004-5` · P1 · pieza `pestanas.tsx`; Inbox en Llamadas y Deals |
| [x] | 194 | [Programa: pantalla fija y su contenido en pestañas](./194-programa-en-pestanas.md) | 193 | done · `cp-20261004-6` · P2 · General, Equipo, Captación, Ventas |
| [x] | 195 | [Recursos: pantalla fija](./195-recursos-pantalla-fija.md) | 193 | done · `cp-20261004-6` · P3 · Recursos y Links de pago |
| [x] | 196 | [Las pantallas de Ajustes: pantalla fija y "← Ajustes"](./196-ajustes-pantalla-fija-y-volver.md) | 185 | done · `cp-20261004-5` · P4 · seis pantallas fijas con "← Ajustes" |
| [x] | 197 | [Dashboard: pantalla fija y cada sección en su pestaña](./197-dashboard-en-pestanas.md) | 193, 148 | done · `cp-20261004-6` · P5 · Pulso, Operación, Dinero, Pauta; Volver regresa a la pestaña |
| [x] | 198 | [La zona con scroll es una pieza de `pantalla-fija.tsx`](./198-la-zona-con-scroll-es-una-pieza.md) | 197 | done · `cp-20261005-1` · desarrollo B · 5-oct · `ZonaConScroll` / `clasesDeZonaConScroll`; 14 copias reemplazadas; las 14 pantallas miden 900 a 1440×900 |
| [x] | 199 | [El manual de uso se abre desde la app, detrás del login](./199-el-manual-de-uso-en-la-app.md) | · | done · 4-oct · CI verde en `16e4b22` (sin tag de checkpoint aún) · `/manual` y el botón en Mi espacio |
| [x] | 200 | [La venta que se revierte al anular su abono no cuenta](./200-la-venta-revertida-no-cuenta.md) | · | done · `cp-20261005-1` · desarrollo B · 5-oct · CI verde en `e0a0e73` · revisión del 4-oct: anular el único abono dejaba la venta contando (dashboard, meta del mes, Mi espacio, listas) y el embudo por etapas contaba cortesías |
| [x] | 202 | [La barra de lista: búsqueda, filtros y orden en una fila](./202-barra-de-lista.md) | 170, 193, 198 | done · `cp-20261006-1` · 6-oct · Kiro + central · `BarraDeLista` en 9 pantallas; Leads de 409 a 247 px |

# Pasos y tareas sin ticket


**De:** 🎯 Norte comercial de Gerencia — PRIORIDAD · abierto el 30-sep

| ✓ | # | Paso | Depende de | Estado |
|---|---|---|---|---|
| [x] | 1 | El inventario de la reunión contra el repo (`comercial.md`) | · | done · 30-sep · desarrollo |
| [x] | 2 | Leer el HubSpot de 30X, solo lectura: etapas, etiquetas y propiedades por etapa (cuáles obligatorias), "fecha corte" y "cortesías", y el dashboard "Gestión Comercial" con pantallazos | 1 | done · 1-oct · desarrollo (pantallazos) y sesión principal · §4 lleno y §9 en `comercial.md`: las 11 etapas, las etiquetas, la ficha del deal, el inventario de 18 gráficas con su mejora y 4 secciones de dashboard. Lo que HubSpot no muestra (reglas de movimiento, obligatorias, fecha corte, cortesías) pasó a QD-8 a QD-12 |
| [ ] | 3 | Preguntas a gerencia (QD-1 a QD-12) y a desarrollo (QM-2 a QM-9); hablar con 2 o 3 closers sobre abonos (GC-17) | 2 | en curso · **QD-1 a QD-12 contestadas por desarrollo el 1-oct** (`comercial.md` §7.0). QM-10 cerrada (ADR 0070), QM-12 y el manual de gestión comercial (QD-8) cerrados (ADR 0071, 2-oct). QD-2 confirmada el 2-oct (cola del setter = En gestión; cerrados = Ganado según saldo). Quedan QM-11 y GC-17 con los closers |
| [ ] | 4 | Las decisiones en ADR (`/grill-with-docs`): pipeline de 30X, valor vendido y comisión, Atendido sin Grain, rol Customer Success, meta del mes, periodos flexibles | 3 (solo el lote 2) | en curso · **lote 1 hecho el 1-oct** (desarrollo): ADR 0065 (valor vendido, ticket base de la cohorte, `productos` se retira, comisión % congelada; QM-2 cerrada), 0066 (Atendido sin Grain), 0067 (número y %, periodo A contra B, cifra → resumen → lista). El lote 2 espera a gerencia |
| [ ] | 5 | Enmendar los tickets vivos y crear los nuevos (lista en `comercial.md` §8) | 4 | en curso · **lote 1 hecho el 1-oct**: enmendados 017, 044, 058, 060, 062, 072, 074, 089, 095, 128; creados 132 a 141 y, bloqueados, 142 a 148. Falta enmendar los del lote 2 (117, 118, 078, 080, 122, 124, 065, 069, 070, 071, 102) cuando se desbloqueen; el 117 y el 118 además con el **ADR 0069** (la etapa de entrada la decide el CRM con agenda y calidad, regla de 30X) |

**De:** 🎯 Norte comercial de Gerencia — PRIORIDAD · abierto el 30-sep

| ✓ | # | Ticket | Bloqueado por | Estado |
|---|---|---|---|---|
| [x] | 6 | Reordenar `plan.md` §5 y `plan-reparto.md`: v1 comercial primero, pauta después | 5 | done · 1-oct · desarrollo · `plan-reparto.md` §4: etapas **NC1** (lote 1), **NC2** (lote 2, el 078 y el corte) y **NC3** (dashboard comercial = v1 comercial), antes de E7 y E8 |

**De:** 🌊 Ola O1 (desde el 1-oct) y el reparto anterior

| ✓ | # | Tarea | Depende de | Estado |
|---|---|---|---|---|
| [x] | 0057 | Aplicar la migración 0057 (quita `cohorts.trm_cohorte`) en producción | · | done · 1-oct · desarrollo · aplicada con producción sirviendo `77665a1` (código sin la columna); 58 migraciones. El ROAS sin TRM queda abierto para E7 (`plan.md` §7) |

**De:** Etapa E0 del reparto · Terreno para dos — **en curso · 28-sep**

| ✓ | # | Tarea | Depende de | Estado |
|---|---|---|---|---|
| [x] | · | §3 aplicado en tickets y tracker; `plan.md` §2 y `AGENTS.md` al día | · | done · 28-sep · desarrollo |
| [x] | · | Plantilla de PR con el checklist de contratos de `AGENTS.md` | · | done · 1-oct · desarrollo B: `.github/pull_request_template.md` (la del 112) al día con la tabla de Contratos del 1-oct: alcance, agregado entre programas, ADR 0067, closers, centinelas, ingesta, atribución, errores, plantillas `sql` y migraciones |
| [x] | · | Ops: quitar `CRON_SECRET` y `SHEET_ID_*` de Vercel; cargar a closer A (007) | · | done · 28-sep · Vercel limpio (prod y preview); closer A dada de alta por desarrollo en `/ajustes/usuarios` |
| [x] | · | Agendar a operaciones; después closers, Gerencia y Pauta (reparto §7) | · | done · 28-sep · operaciones y el dueño del deal respondidos por desarrollo; precio 797; Pauta, gerencia comercial y operaciones el 29-sep 8pm |

**De:** E0 · Enmiendas y ADRs — **done · 21-sep**

| ✓ | Tarea | Estado |
|---|---|---|
| [x] | E0-1 · ADR **0035 a 0042** | done · 21-sep |
| [x] | E0-2 · `docs/spec.md` enmendada (insumo §11) | done · 21-sep · kanban entra, `onboarded_at` entra, comisión entra, cédula no, Calendly con PAT por programa, el histórico de C2 crece a migración one-time |
| [x] | E0-3 · Enmienda anotada en los ADR 0004, 0007, 0015, 0019, 0021, 0027, 0032 | done · 21-sep |
| [x] | E0-4 · Ticket 034 reescrito (absorbido) y 021 congelado | done · 21-sep |
| [x] | E0-5 · `docs/agents/context.md` con el vocabulario nuevo | done · 21-sep |
| [x] | E0-6 · Tickets 036 a 082 creados y registrados aquí | done · 21-sep |

# Historia (el texto original de cada época, sin las filas de tickets)

## 13 · Ola O3 · simplificación y centralización (3-oct)

13 tickets, todos cerrados (`cp-20261003-7`). Salen del recorrido 7 de desarrollo (`docs/anotaciones.md` A-52 a A-76) y del ADR 0077. Reparto
y orden en [`plan-reparto.md`](../plan-reparto.md) §4, ola O3. El 164 queda reemplazado por el 172 y el 102 lo
construye el 173.

| ✓ | # | Ticket | Depende de | Estado |
|---|---|---|---|---|
| [x] | 168 | [La ficha del deal se entiende sola](./168-la-ficha-del-deal-se-entiende-sola.md) | · | done · `cp-20261003-2` · 3-oct · S1 · recorrido de la sesión central hecho |
| [x] | 169 | [La llamada siempre tiene closer, y el handoff se prueba en local](./169-la-llamada-siempre-tiene-closer.md) | · | done · `cp-20261003-2` · 3-oct · S2 · relleno aplicado en producción con el ok de desarrollo: varias llamadas con su closer, el re-ensayo da 0 pendientes y 0 hosts sin cuenta |
| [x] | 170 | [Las listas: filtros solos, Calls de cada closer, Leads en tabla, Personas fuera](./170-listas-filtros-calls-y-leads.md) | · | done · `cp-20261003-2` · 3-oct · S3 · recorrido de la sesión central hecho |
| [x] | 171 | [Todo lo del programa vive en la tab Programa](./171-todo-lo-del-programa-en-programa.md) | · | done · `cp-20261003-2` · 3-oct · S4 · recorrido de la sesión central hecho |
| [x] | 172 | [Mi espacio y "Ver como" a un closer de verdad](./172-mi-espacio-todo-lo-del-usuario.md) | 169, 170, 171 | done · `cp-20261003-4` · 3-oct · S5 · revisión y recorrido de la sesión central (3 bugs arreglados: build, nombre del suplantado, 403 sin capturar) · lo que quedó, al 177 |
| [x] | 173 | [Ajustes solo con lo que no es de nadie](./173-ajustes-solo-lo-que-no-es-de-nadie.md) | 171 | done · `cp-20261003-4` · 3-oct · S6 · 0063 aplicada en producción con el ok de desarrollo · rutas viejas y Motivos, al 178 |
| [x] | 176 | [Transición y Llamadas, segunda pasada](./176-transicion-y-llamadas-segunda-pasada.md) | 168 | done · `cp-20261003-4` · 3-oct · S9 · recorrido de la sesión central · Reagendada que deja la cita vieja colgada, al 177 |
| [x] | 174 | [Volver a donde estaba](./174-volver-a-donde-estaba.md) | 168, 170-173 | done · `cp-20261003-5` · 3-oct · S7 · recorrido de la sesión central (Volver con vista, `//evil.com` ignorado, login devuelve a la ficha) |
| [x] | 175 | [Limpieza: lo que no usa nadie](./175-limpieza-lo-que-no-se-usa.md) | 170-173 | done · `cp-20261003-5` · 3-oct · S8 · 0064 reescrita y aplicada en producción con el ok de desarrollo |
| [x] | 177 | [Pulido de la parte 2: Reagendada, la reja deja leer, Mi espacio claro](./177-pulido-de-la-parte-2.md) | 172, 176 | done · `cp-20261003-5` · 3-oct · S10 · recorrido de la sesión central (Show, Grain, Reagendada, ensayo bajo "ver como") · lo que quedó, al 180 |
| [x] | 178 | [Ajustes sin rutas viejas: Programas y Fuentes se mudan a Programa](./178-ajustes-sin-rutas-viejas.md) | 173 | done · `cp-20261003-5` · 3-oct · S11 · recorrido de la sesión central (cada diálogo de la tab Programa, consola limpia) |
| [x] | 179 | [Mi espacio curado por rol](./179-mi-espacio-por-rol.md) | 172, 173 | done · `cp-20261003-7` · 3-oct · S12 · recorrido de la sesión central (closer, gerente, paid trafficker, developer en `todo`, "Como gerente", "Como closer" y "Ver como", escritorio y 375 px, `?tab=` forjado) · arreglado el mensaje del dueño |
| [x] | 180 | [Pulido de la parte 3: el Grain a la vista después de Show](./180-pulido-de-la-parte-3.md) | 174, 177, 178 | done · `cp-20261003-6` · 3-oct · S13 · recorrido de la sesión central (Grain tras Show en escritorio y 375 px, Volver, fuente webhook, Kanban) |

## Tracker — Retia CRM

Este es el **único lugar** donde se marca el avance. Cada ticket tiene su archivo con objetivo,
alcance y criterios de "done"; aquí solo va el estado. Al cerrar un ticket: marcar la casilla,
cambiar `status: done` en su archivo y anotar la fecha.

Estados: `todo` · `en curso` · `done` · `bloqueado` · `reemplazado`.
Un ticket está **listo** cuando todos los de su columna "Depende de" están en `done`.

**Los componentes, los hitos y las decisiones abiertas viven en [`docs/plan.md`](../plan.md)**
(§4 lo que falta por componente, §5 el orden, §7 la lista única de decisiones; desde el 2-oct el plan va
por componentes y no por tracks). El mapa visual: [`docs/manuales/mapa-crm.html`](../mapa-crm.html). Qué es el producto: [`docs/overview.md`](../../overview.md).
Cómo está hecho: [`docs/structure.md`](../../structure.md).

> 🌊 **1-oct (desarrollo): el trabajo va por olas de tickets listos, no por etapas en serie con dos carriles.** Cada
> uno trabaja con varias sesiones; solo se ordenan las migraciones (una cola), los archivos calientes (un dueño
> por ola) y las decisiones. Push directo a `main` y la suite completa en **checkpoints** (dos al día). Quién
> hace qué en la ola vigente (O1) y la cola de migraciones: [`plan-reparto.md`](../plan-reparto.md) §4; las
> reglas, §1, §5 y §6. Cada sesión escribe su estado en el archivo de su ticket; esta tabla la pone al día
> desarrollo en cada checkpoint verde.

> 🧭 **27-sep:** Comercial dio luz verde y la documentación se centralizó en `plan.md`, `overview.md`,
> `structure.md`, `operations.md` y los ADR vigentes. Muchos tickets citan documentos que ya no están
> (spec, plan v2, la propuesta del 24-sep, la revisión del 22-sep, el "insumo"): **`docs/plan.md` §8
> dice dónde quedó cada referencia vieja**, y un ADR retirado se resuelve en `docs/adr/README.md`.
> 048, 049, 050, 051 y 053 pasan a `en curso`: tenían código y seguían en `todo`. A1 y A2 se cerraron el
> mismo día: ADR 0054 (el Estado lo pone el formulario) y ADR 0055 (webhook estándar, track propio).
>
> **Historia corta de las épocas:** el MVP (F0 a F4, tickets 001 a 035) se ejecutó del 16 al 20-sep. El
> 21-sep se abrió la época v2, el modelo tipo HubSpot (Lead, Envío, Deal y etapas: tickets 036 a 093),
> con la etapa E1b de atribución tras la reunión con desarrollo B. El 22-sep la revisión del modelo; el 24-sep la
> dirección de producto (tickets 094 a 102) y la reunión con los closers, tras la cual desarrollo adoptó la
> tabla de transiciones, el acuerdo de pago como nota (ADR 0053) y el orden P1: E2 → E3 mínimo → E4 →
> E6 mínimo → E1b → E5 → E7. **E2 (043 a 047) se cerró el 27-sep: el motor de etapas existe.** Sigue E3 mínimo (paso 2 del plan): A1 y A2 ya se cerraron (ADR 0054 y 0055), faltan sus tickets. El 094 también se cerró el 27-sep. *(Nota del 27-sep: el orden vigente es el de arriba, por olas.)*

## 🎯 Norte comercial de Gerencia — PRIORIDAD · abierto el 30-sep

Sale de la reunión con gerencia y operaciones del 30-sep: el pipeline pasa a las etapas, etiquetas y propiedades
del HubSpot de 30X, el dinero cambia (valor vendido escrito por el closer, comisión por porcentaje,
próxima fecha de pago), aparece la meta del mes y el dashboard se vuelve flexible, con número y porcentaje
siempre. **Desarrollo, 30-sep: es la prioridad, antes que cualquier otro frente.** El inventario punto por punto
(GC-01 a GC-53), lo que reabre (R-1 a R-12) y las preguntas (QD, QM) viven en
**[`docs/comercial.md`](../comercial.md)**. Va paso por paso: no se abre uno sin cerrar el anterior. **Excepción desde el 1-oct (desarrollo):** los pasos 3 a 5 se
parten en **dos lotes** por dependencia (`comercial.md` §8): el lote 1 no depende de gerencia y arranca ya; el lote 2
(las etapas y lo que espera otra respuesta) va cuando lleguen. Los lotes se reparten en las olas de `plan-reparto.md` §4.


**Lote 1 (no espera a gerencia).** Se toman en este orden; implementa Codex, revisa la sesión principal.

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

**Lote 2 (bloqueado por preguntas).** Orden y carriles: `plan-reparto.md` NC2.

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

⏸️ **Mientras tanto: el `--aplicar` del 078 espera** a que se cierren las etapas (paso 4) y QD-2. Meter
ahora los deals viejos en las once etapas obliga a migrarlos dos veces. El 117 sigue: corrige el bug de
Tactical y su columna de etapa se traduce junto con `deals.etapa`.

## 🌊 Ola O1 (desde el 1-oct) y el reparto anterior

Lo nuevo de la ola O1 que no tenía ticket:

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### Reparto para dos (28-sep a 1-oct, reemplazado por las olas)

El orden por etapas y carriles vive en [`docs/plan-reparto.md`](../plan-reparto.md). Las correcciones
de su §3 se aplicaron el 28-sep con el ok de desarrollo (069, 070, 074, 077, 079, 086 cambian de
dependencias; 048, 049 y 064 llevan su enmienda).

### Etapa E0 del reparto · Terreno para dos — **en curso · 28-sep**

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

## Pauta y analítica (tickets 116 a 126) — abierto el 29-sep

Sale de la reunión con Pauta del 29-sep. El mapeo requisito por requisito, las decisiones (DP-1 a DP-25) y
las fórmulas viven en **[`docs/analytics.md`](../analytics.md)**; las decisiones de arquitectura, en los
ADR **0061** (estados de llegada por tabla), **0062** (el anuncio es la llave de la pauta) y **0063**
(métricas y objetivos). Desarrollo: *"lo antes posible, sin fechas"*. Etapa y carril de cada uno:
[`plan-reparto.md`](../plan-reparto.md) §4.

🩸 El 29-sep el Typeform de Tactical dejó de mandar `estado` y ningún envío abrió deal durante horas. Parche
aplicado en el Typeform ese día (`docs/analytics.md` §2.4); el 117 lo vuelve innecesario.

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

Enmendados el 29-sep por la reunión (bloque al final de cada archivo): 021, 051, 052, 062, 065, 067, 070,
071, 072, 077, 078, 083, 084, 085, 087, 088, 089, 090, 092, 093, 095, 100, 101, 102, 115. El 093 pasa a ser
la **vista interina de Pauta**, lo primero que se puede entregar.

## Época v2 — modelo HubSpot (tickets 036 a 082)

Orden y porqué: **[docs/plan.md](../plan.md)** (el plan v2 se fundió ahí el 27-sep). El diseño del que sale vive fuera del
repo y **manda sobre el plan en todo lo que sea diseño**:
`mani_vault/02 Projects/retia/notebook/crm-retia-modelo-hubspot-scaffold.md`.

**Regla que rige todas las etapas:** una etapa no se cierra sin `npm test`, `npm run typecheck` y
`npm run lint` limpios. **Las migraciones las genera y aplica la sesión principal, nunca un
subagente** (AGENTS.md).

### E0 · Enmiendas y ADRs — **done · 21-sep**

Sin una línea de código. Deja el terreno para que la etapa 1 sea un corte y no una serie de
remiendos.


🎯 **Decisión de desarrollo del 21-sep que cerró E1-4:** `sources` pasa a significar **solo** el intake
de leads crudos. Las **7** filas con `destino != people` se borran (eran insumo de la migración
inicial) y la pauta deja de entrar por Sheets: **el costo de una campaña se captura en el CRM**
(ADR 0039, tickets 039 y 067). El plan v2 §10 decía 5 filas; medido son 7.

### E1 · El esquema, de un solo corte

**Una rama y UNA migración (`0020`) para los siete.** Ninguno se fusiona a `main` por separado.

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### E1b · El esquema del origen y la atribución — **abierto el 21-sep**

Sale de la reunión con **gerencia comercial** y de las decisiones de desarrollo del 21-sep.
Decisiones: **ADR 0043, 0044 y 0045**. Argumento y medición: [plan v2 §12](../plan.md).

🩸 **Por qué existe:** el número que pidió Gerencia —*"cantidad de leads por área"*— hoy mostraría
**Comercial en cero**, porque un lead que trae un closer no deja rastro en ningún UTM. Y el costo de
la pauta y el origen de un lead **no se pueden cortar con la misma llave**, porque `ad_spend` guarda
la campaña en texto libre. Ninguna de las dos cosas lanza un error.

**Una rama y UNA migración para 083, 084, 092, 101 y 102.** *(1-oct: superado. 083 y 101 se hicieron; 084 se reemplazó; el 092 entra a la cola de la ola O1 con el ADR 0068 y el 102 lleva su propia migración.)* Ya no es la `0021`: ese número lo tomó
la de RLS del 23-sep (ADR 0047), así que es **la siguiente libre**. Léela línea por línea antes de aplicarla.

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### E2 · El motor de etapas

El corazón del sistema, y la razón de que vaya **antes** que el sync.

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### E3 · Sync v2

Aquí es donde `estado` por fin se lee: cierra **F-01**, abierta desde agosto.

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### E4 · Calls, dinero y Students

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### E5 · Lectura y reporting

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### E6 · UI

⚠️ **Antes de abrir esta etapa hay que decidir la garantía** (ticket 075): o entran tests de
componente, o la garantía sigue siendo el recorrido visual a mano **haciendo clic en todo lo que
se abre**. Este repo no tiene tests de componentes y el 20-sep dos bugs pasaron con 669 en verde.

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### E7 · Migración one-time

Va de último, con el scaffold completo. Absorbe el "histórico de C2" de la spec §7 con más alcance.

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

---

## Época MVP (tickets 001 a 035) — ejecutada

Se conserva como historia. **Uno sigue abierto:** 021 (congelado hasta el dashboard nuevo). El 035 lo
absorbió el 235 el 13-oct. El 007 se cerró el 2-oct.

### F0 · Contrato de extensión

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### F1 · Llamadas y ventas

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### F2 · Métricas

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### F3 · Recursos

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### F4 · Nerd Stats

_(las filas de tickets de esta tabla viven ahora en su componente, arriba)_

### Lo que antes vivía aquí

Las secciones narrativas de este archivo se movieron el 27-sep a su lugar:

| Antes aquí | Ahora en |
|---|---|
| Decisiones pendientes | `docs/plan.md` §7 (la lista única) |
| Decisiones resueltas | el ADR de cada una; las que no tienen ADR, en `docs/overview.md` |
| Incidente del 16-sep, deuda técnica heredada | `docs/operations.md` §9 y §10 |
| Ideas sin decidir y futuro | resueltas, o en `docs/overview.md` §8 (fuera de v1) |

El texto anterior: `git show da68cdf:docs/tasks/README.md`.
