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
| 159 | [`closer_id` se retira: quién cobró y quién vendió son FK a `users`](./159-closer-id-se-retira.md) |

## Dinero

| # | Ticket |
|---|---|
| 578 | [Un aviso de reembolso de Hotmart deja un pendiente en el CRM](./578-aviso-de-reembolso-de-hotmart.md) |

## Personas

| # | Ticket |
|---|---|
| 569 | [Archivos y notas de la persona: el RUT se guarda en el CRM](./569-archivos-y-notas-de-la-persona.md) |

## Rendimiento y MCP

| # | Ticket |
|---|---|
| 526 | [Cero consultas repetidas, y cada pantalla lo más rápida posible](./526-cero-duplicacion-y-todo-rapido.md) |
| 538 | [El MCP tan libre como la base: el mapa y su prueba](./538-el-mcp-tan-libre-como-la-base.md) |
| 541 | [Las consultas que más fallan responden a la primera](./541-errores-que-frenan-a-la-ia.md) |
| 547 | [La configuración del programa por el MCP](./547-configuracion-por-el-mcp.md) |
| 548 | [Media por el MCP, en lote](./548-media-por-el-mcp.md) |
| 551 | [Lo que la pantalla hace y el MCP no](./551-lo-que-la-pantalla-hace-y-el-mcp-no.md) |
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

## Pauta y atribución

| # | Ticket |
|---|---|
| 284 | [La librería de anuncios](./284-la-libreria-de-anuncios.md) |
| 585 | [Descargar las transcripciones de las llamadas por tipo de cierre](./585-descargar-transcripciones.md) |
| 286 | [El top 10 de UTMs orgánicos cada 15 días](./286-top-10-de-utms-organicos.md) |
| 294 | [El mapa de eventos del CRM hacia Meta](./294-el-mapa-de-eventos-del-crm-hacia-meta.md) |

## Media y cockpit

| # | Ticket |
|---|---|
| 336 | [Cerrar con Majo y Dani lo que falta para construir media](./336-scoping-manejo-de-media-tipo-metricool.md) |
| 326 | [La parrilla: semana, mes y lo de hoy](./326-parrilla-del-dia.md) |
| 322 | [El esquema del cockpit en el CRM y el traslado único](./322-esquema-y-traslado-del-cockpit.md) |
| 323 | [La fachada del CRM para n8n y el repunte de los workflows](./323-fachada-para-n8n.md) |
| 324 | [Banco I: referentes, candidatos y calificación](./324-referentes-y-calificacion.md) |
| 584 | [Transcribir links en el CRM](./584-transcribir-en-el-crm.md) |
| 325 | [Banco II: colecciones y guiones limpios](./325-colecciones-y-guiones.md) |
| 327 | [Apagar el cockpit](./327-apagar-el-cockpit.md) |
| 333 | [La pieza completa y sus estados](./333-estados-y-tipos-de-pieza.md) |
| 334 | [Espacios y normas: la parrilla se llena sola](./334-plantilla-tareas-avisos-calendario.md) |
| 579 | [Grabaciones: qué se grabó y qué crudo le toca a cada video](./579-grabaciones-y-crudos.md) |
| 580 | [Edición: repartir, entregar y aprobar, con accesos limitados](./580-edicion-y-accesos-limitados.md) |
| 581 | [Las dos saludes: cuándo hay que grabar sí o sí](./581-las-dos-saludes.md) |
| 586 | [La app se entera sola de lo que pasa en Frame](./586-conexion-con-frame.md) |
| 582 | [El crudo se cruza solo con sus guiones](./582-cruce-del-crudo-por-transcripcion.md) |
| 583 | [La app de Retia, con dos módulos: Comercial y Media](./583-la-app-de-retia-con-dos-modulos.md) |
| 337 | [Subir formatos al banco](./337-formatos-al-banco.md) |
| 338 | [Insumos del creador](./338-insumos-del-creador.md) |
| 329 | [Los insights de cada llamada](./329-insights-por-llamada.md) |
| 330 | [El reporte semanal de insights](./330-reporte-semanal-de-insights.md) |
| 331 | [El aviso semanal de insights por WhatsApp](./331-aviso-semanal-por-whatsapp.md) |
| 332 | [El agente del cruce: propuestas en el banco](./332-agente-del-cruce.md) |

Orden de media, en dos carriles: [`plan-de-ataque.md`](../media/plan-de-ataque.md).
