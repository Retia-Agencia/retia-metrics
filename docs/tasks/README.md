# Tickets abiertos

Un archivo por ticket abierto; los cerrados están en [`docs/_archivo/tasks/`](../_archivo/tasks/README.md). **El estado vive solo en
el `status:` de cada archivo**, con su razón al lado:

```bash
grep -m1 '^status:' docs/tasks/[0-9]*.md
```

- **Estados:** `todo`, `en curso`, `en main` (falta verificar), `bloqueado`, `por grill`, `idea`. Cerrados: `done`, `reemplazado`,
  `descartado`.
- **Tomar uno:** sus `depends:` están en el archivo histórico con `status: done`. Si una sigue en esta carpeta, aún no está listo.
- **Crear uno:** siguiente número libre entre las dos carpetas (`ls docs/tasks docs/_archivo/tasks | sort | tail -3`) y su fila aquí.
- **Cerrarlo:** casillas del "Done cuando" marcadas con evidencia, `status: done`, `git mv` a `docs/_archivo/tasks/` y quitar su fila,
  en el mismo commit. Lo vigila `tests/tracker-coherente.test.ts` (ADR 0115, N9).

## Entrega de diciembre y cuadres

| # | Ticket |
|---|---|
| 082 | [Apagar las pestañas de gestión de la hoja](./082-apagar-las-pestanas-de-gestion.md) |
| 418 | [Cuadre del Excel y retiro](./418-cuadre-del-excel-y-retiro.md) |
| 242 | [Una devolución se registra como devolución, no como abono anulado](./242-devoluciones.md) |
| 159 | [`closer_id` se retira: quién cobró y quién vendió son FK a `users`](./159-closer-id-se-retira.md) |
| 410 | [Abonos en COP: la conversión a USD se congela al registrar](./410-abonos-en-cop-conversion-congelada.md) |

## Personas

| # | Ticket |
|---|---|
| 569 | [Archivos y notas de la persona: el RUT se guarda en el CRM](./569-archivos-y-notas-de-la-persona.md) |

## Rendimiento y MCP

| # | Ticket |
|---|---|
| 526 | [Cero consultas repetidas, y cada pantalla lo más rápida posible](./526-cero-duplicacion-y-todo-rapido.md) |
| 533 | [Deals carga por columna y monta solo lo visible](./533-deals-carga-por-columna.md) |
| 538 | [El MCP tan libre como la base: el mapa y su prueba](./538-el-mcp-tan-libre-como-la-base.md) |
| 541 | [Las consultas que más fallan responden a la primera](./541-errores-que-frenan-a-la-ia.md) |
| 543 | [Lotes para cualquier acción, y deshacer el lote entero](./543-lotes-para-cualquier-accion.md) |
| 544 | [`editar_registro`: una acción para las 72 columnas directas](./544-editar-registro.md) |
| 546 | [Persona, comisión, setter y cita duplicada](./546-correcciones-que-hoy-no-hace-nadie.md) |
| 547 | [La configuración del programa por el MCP](./547-configuracion-por-el-mcp.md) |
| 548 | [Media por el MCP, en lote](./548-media-por-el-mcp.md) |
| 551 | [Lo que la pantalla hace y el MCP no](./551-lo-que-la-pantalla-hace-y-el-mcp-no.md) |
| 552 | [Cabos sueltos de la auditoría](./552-cabos-sueltos-de-la-auditoria.md) |
| 555 | [Los huecos que dejó la prueba de las guías de onboarding](./555-huecos-del-mcp-del-onboarding.md) |
| 443 | [El navegador recibe solo lo que la pantalla usa](./443-peso-del-cliente.md) |
| 444 | [Lo que casi no cambia se lee de caché, con dueño e invalidación](./444-cache-de-lo-que-casi-no-cambia.md) |

## Juanito: avisos y confirmación

| # | Ticket |
|---|---|
| 553 | [Juanito avisa cada agenda nueva para llamar de inmediato](./553-aviso-de-agenda-nueva.md) |
| 509 | [Juanito manda a las 7:30 a. m. el cierre de ayer por closer](./509-juanito-cierre-de-ayer-a-las-7.md) |
| 343 | [La confirmación de la llamada llega desde Juanito](./343-confirmacion-desde-juanito.md) |
| 346 | [Juanito entrega los avisos y reenvía las confirmaciones](./346-juanito-entrega-los-avisos.md) |
| 366 | [El CRM cancela en Calendly a quien no confirmó, en los casos seguros](./366-cancelar-a-quien-no-confirmo.md) |
| 570 | [Pushes al lead: conectar el número y que gerencia los arme](./570-pushes-numero-y-plantillas.md) ([plan](../pushes/plan.md)) |
| 571 | [Pushes al lead: enviar cada uno a su hora y ver qué pasó](./571-pushes-enviar-y-ver.md) |
| 572 | [Pushes al lead: la respuesta actualiza el CRM y llega al closer](./572-pushes-respuestas-y-avisos.md) |
| 573 | [Juanito entrega los avisos y deja de mandar los pushes de Comunicarte](./573-juanito-avisa-y-suelta-los-pushes.md) |

## Gráficas del Hub

El orden y lo que va en paralelo están en el [plan](../graficas/plan.md).

| # | Ticket |
|---|---|
| 574 | [Las gráficas del CRM se dibujan con shadcn](./574-graficas-con-shadcn.md) ([plan](../graficas/plan.md)) |
| 575 | [La pestaña Gráficas y «¿Vamos a llegar?»](./575-pestana-graficas-vamos-a-llegar.md) |
| 576 | [Gráficas de entrada, citas y deals, y el filtro de canal](./576-graficas-entrada-citas-y-deals.md) |
| 577 | [Gráficas de la plata y por closer](./577-graficas-plata-y-closers.md) |

## Pauta y atribución

| # | Ticket |
|---|---|
| 284 | [La librería de anuncios](./284-la-libreria-de-anuncios.md) |
| 286 | [El top 10 de UTMs orgánicos cada 15 días](./286-top-10-de-utms-organicos.md) |
| 294 | [El mapa de eventos del CRM hacia Meta](./294-el-mapa-de-eventos-del-crm-hacia-meta.md) |

## Media y cockpit

| # | Ticket |
|---|---|
| 336 | [Scoping: el manejo de media dentro del CRM, con Metricool de referente](./336-scoping-manejo-de-media-tipo-metricool.md) |
| 326 | [La parrilla del día](./326-parrilla-del-dia.md) |
| 322 | [El esquema del cockpit en el CRM y el traslado único](./322-esquema-y-traslado-del-cockpit.md) |
| 323 | [La fachada del CRM para n8n y el repunte de los workflows](./323-fachada-para-n8n.md) |
| 324 | [Banco I: referentes, candidatos y calificación](./324-referentes-y-calificacion.md) |
| 325 | [Banco II: colecciones y guiones limpios](./325-colecciones-y-guiones.md) |
| 327 | [Apagar el cockpit](./327-apagar-el-cockpit.md) |
| 333 | [Los estados de la pieza con su significado](./333-estados-y-tipos-de-pieza.md) |
| 334 | [Plantilla de recurrencias, tareas, avisos, calendario y desviaciones](./334-plantilla-tareas-avisos-calendario.md) |
| 337 | [Subir formatos al banco](./337-formatos-al-banco.md) |
| 338 | [Insumos del creador e inbox de crudos](./338-insumos-del-creador.md) |
| 329 | [Los insights de cada llamada](./329-insights-por-llamada.md) |
| 330 | [El reporte semanal de insights](./330-reporte-semanal-de-insights.md) |
| 331 | [El aviso semanal de insights por WhatsApp](./331-aviso-semanal-por-whatsapp.md) |
| 332 | [El agente del cruce: propuestas en el banco](./332-agente-del-cruce.md) |

El frente de media va en este orden: 336 (levantamiento, fecha límite 19-dic), 326 (parrilla) y después 322 y 323 juntos. Plan:
[`docs/media/plan-parrilla-y-cockpit.md`](../media/plan-parrilla-y-cockpit.md).
