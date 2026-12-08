---
id: 525
etapa: sku
serves: "ADR 0151 (meta, ventana e inicio de clases por SKU) · enmienda 0139, 0140 punto 7 y 0123 · 376"
depends: [376]
status: por grill  # 8-dic: Mani pidió sacar las cohortes del CRM; antes de tocar código se conversa (/grill-with-docs)
---

# 525 · La cohorte deja de ser un objeto del CRM; todo se busca y filtra por SKU

## Pedido de Mani (8-dic)
«Hay que sacar cohortes por completo del CRM; eso lo reemplazan los SKUs, pues cada uno trae la cohorte a la que
pertenece, entonces se filtra y se busca desde la info de los SKUs (la cohorte no es un objeto individual).»
Pidió hablarlo antes de decidir el alcance. Hasta entonces la ventana del ciclo no entra al MCP (386 C2 salió sin ella).

## Lo medido (8-dic, `main` f31069e4)
- 256 archivos y 3.078 líneas de `app`, `components`, `lib` y `scripts` mencionan «cohort» (`grep -rli cohort`).
- `skus.cohort_id` y `deals.cohort_id` tienen FK compuesta a `cohorts` (`lib/db/schema.ts:433`, `:922`, `:1046`).
- La ventana de ventas, la meta de cupos y la meta de leads del día viven en `cohorts` y se editan en la pestaña
  Objetivos (`app/(app)/p/[programa]/programa/objetivos-de-la-cohorte.tsx:316`); alimentan «¿Vamos a llegar?»,
  proyección, ritmo, semáforo, alertas y Juanito (ADR 0140 punto 7).
- Objetivos y umbrales cuelgan de la cohorte; AGENTS.md lo fija como restricción no negociable
  («La meta pertenece a la cohorte», `docs/agents/restricciones.md#meta-de-cohorte`).
- Código sin pantalla que ya sobra: `editarCohorteAccion` y `reactivarProgramaAccion`
  (`app/(app)/p/[programa]/programa/acciones-programa.ts:270`, `:168`), solo referenciados por `lib/mcp/cobertura.ts`.

## Preguntas para la conversación
1. ¿«Sacar» es de la vista (ninguna pantalla, filtro ni herramienta muestra la cohorte como objeto; el ciclo se lee
   como dato del SKU y la tabla sigue debajo) o también de la base (la ventana, las metas, los objetivos y los
   umbrales se mudan al SKU)?
2. Si se muda a la base: ¿de quién es la meta cuando un ciclo tiene dos SKUs con cupo (Virtual C4 y Presencial C4)?
   Hoy la meta es una por ciclo; por SKU se partiría.
3. ¿Qué responde «¿qué ciclo vende hoy?» (Hub, Juanito, semáforo) sin una ventana por ciclo?
4. ¿La regla «la meta pertenece a la cohorte» se reescribe como «la meta pertenece al ciclo del SKU»?

## Decisión (8-dic, grill con Mani): ADR 0151
Respuestas a las preguntas de arriba: (1) de la vista y de la base; (2) la meta es de cada SKU con cupo y el programa suma;
(3) el ciclo con algún SKU vendiendo hoy, único porque dos ciclos distintos no comparten días de venta; (4) la regla queda
«la meta de cupos pertenece al SKU». Leads por día al programa; objetivos de pauta en el ciclo; inicio de clases por SKU;
pasarela por el SKU del enlace (Hotmart: 0 compras y 0 enlaces en producción el 8-dic).

## Fases (cada una un PR; la base cambia solo en 2 y 5)
1. **Pertenencia por SKU, sin tocar la base.** Clasificar las 36 lecturas directas de `deals.cohort_id` (20 archivos:
   `kanban`, `metas`, `estudiantes`, `cartera`, `embudo-etapas`, `hechos/venta`, `hechos/abono`, `dashboard`, `escalera`,
   `llamadas`, `proyeccion-roas`, `deals-para-csv`, `busqueda-global`, `proxima-cohorte`, `avisos-cs/pendientes`,
   `ingesta/regla-de-deals`, `calendly/*`, `deals/estado-para-accion`). Las que filtran «¿está en este ciclo?» pasan a
   `dealEnCiclo`/`dealIdEnCiclos`; las que solo muestran el derivado se quedan. Guardián que falle si una consulta nueva
   filtra por `deals.cohort_id`.
2. **Columnas nuevas y copia de datos.** `skus`: `fecha_inicio_ventas`, `fecha_cierre_ventas`, `fecha_inicio_clases`,
   `meta_cupos` (con cupo: ventana y meta obligatorias al escribir). `programs.meta_leads_dia`. `EXCLUDE` entre SKUs del
   programa de ciclo distinto con rangos que se tocan. Backfill del ADR 0151 punto 8. Lecturas del Hub, proyección, ritmo,
   semáforo, alertas, Juanito y fecha límite pasan a las columnas del SKU / programa.
3. **Pasarela por SKU del enlace** (`enlaces_pago.sku_id`). Diferida hasta que se configure el primer enlace de Hotmart.
4. **Pantallas.** Popup Nuevo/Editar SKU con ventana, inicio de clases y meta; pestaña Objetivos solo con objetivos de
   pauta por ciclo; meta de leads por día en Programa; MCP (`editar_programa`, objetivos) al día.
5. **Borrar en dos tiempos** `cohorts.fecha_inicio_ventas`, `fecha_cierre_ventas`, `fecha_inicio_clases`, `meta_cupos`,
   `meta_leads_dia`, la `EXCLUDE` vieja y el objetivo `cupos`, tras el deploy vivo de 2 y 4.

## Done cuando
- [x] Alcance decidido con Mani y escrito en un ADR que enmiende 0139 y 0140 (ADR 0151, 8-dic).
- [ ] Fases 1, 2, 4 y 5 en main con CI verde; la 3 cuando exista el primer enlace de pago.
