---
id: 396
etapa: plataforma
serves: "Auditoría 385 F3-11 · ADR 0022 · ADR 0123"
depends: []
status: done
---

# 396 — Cohortes: solape decidido

Hijo del [385](./385-mcp-integridad-de-tools-de-metricas.md) (plan F7 en [`docs/auditoria-datos-2026-11/f7-plan.md`](../auditoria-datos-2026-11/f7-plan.md)). Reglas: ADR 0115.

## Por qué

Hay dos solapes de ventana en el mismo programa (Tactical C2 y C3 el 28 y 29-sep; Confianza C1 y C2 del 16 al 20 de noviembre) y ninguna restricción ni regla escrita de a qué cohorte va una venta de un día compartido.

**Decisión de desarrollo, 8-nov: no debe haber solape de cohortes.** Camino "no se permite": corregir las dos parejas con su ok
(Tactical C2/C3; Confianza C1/C2, 16 al 20-nov, que vende hoy: ojo con las ventas ya hechas en el día compartido) y aplicar M7
(`EXCLUDE`, ADR 0123). Verificar `btree_gist` en Supabase antes.

## Alcance

**Cubre:** F3-11.

**Archivos calientes** (donde chocan dos sesiones): `lib/db/schema.ts`, `docs/adr/0022-*`, `docs/metricas.md` (cohorte).

**Migración:** M7, condicional: solo si desarrollo no permite el solape (`EXCLUDE`; requiere `btree_gist`, a verificar que Supabase lo permita y que el flujo de migraciones de este repo lo aplique). ADR 0123, o enmienda al 0022 si se permite.

## Fuera

Lo que pertenece a otro hijo del 385 (ver `docs/auditoria-datos-2026-11/f7-plan.md` §1: una causa, un ticket). Este ticket no migra conceptos del registro que no toca.

## Done cuando

- [x] Decisión de desarrollo escrita: ¿se permite el solape de cohortes? Si se permite: regla de qué cohorte toma una venta del día compartido, en el diccionario y con test.
- [x] Si no se permite: las dos parejas corregidas con ok de desarrollo y `EXCLUDE` aplicado.
- [x] Regla N8 (ADR 0115): la fila de `docs/metricas.md`, el vocabulario de `overview.md` §11 y el ADR afectado quedan reescritos en el mismo commit, título e índice incluidos.

## Resultado (8-nov)

Decisión de desarrollo: sin solape. Con su ok se cerró C2 de Tactical el 27-sep y C1 de Confianza el 15-nov (`editarCohorte`, con `change_log`); cero solapes en producción. `btree_gist` está disponible en Supabase (versión 1.7, sin instalar). Migración 0122 (`EXCLUDE`, ADR 0123) y 0121 (meta de 50 por defecto) **preparadas, sin aplicar**. Las 6 cohortes no cerradas quedaron con meta 50. 8 archivos de tests sembraban cohortes solapadas y se ajustaron.
