---
id: 525
etapa: sku
serves: "ADR 0139 (el SKU es lo único que se administra) · ADR 0140 punto 7 (la ventana se queda en el ciclo) · 376 · 459"
depends: [376]
status: por decidir  # 8-dic: Mani pidió sacar las cohortes del CRM; antes de tocar código se conversa (/grill-with-docs)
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

## Done cuando
- [ ] Alcance decidido con Mani y escrito en un ADR que enmiende 0139 y 0140.
- [ ] Tickets de implementación por fases, con migraciones en dos tiempos si toca la base.
