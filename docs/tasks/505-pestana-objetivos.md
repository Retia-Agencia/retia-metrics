---
id: 505
etapa: hub
serves: "docs/hub-simple.md §5.5 · D-1, D-12 · enmienda docs/diseno-cifra-y-pauta.md §4.1 y el ticket 420 §4.1"
depends: []
status: todo
---

# 505 · La pestaña Objetivos

## Por qué

«¿Vamos a llegar?» está en el pie de las cuatro pestañas y otra vez en Pauta (cumplimiento). Los objetivos del día y de la
semana viven en Hoy, que desaparece (D-1). Mani eligió una pestaña propia para todo lo que se mide contra un objetivo.

## Qué se hace

1. Pestaña **Objetivos** en `SECCIONES_DEL_HUB` (`lib/nav.ts:29`), después de Pauta. No lee filtros: solo programa y hoy,
   como `components/metas/vamos-a-llegar.tsx` (ticket 371).
2. Bloques, de `docs/hub-simple.md` §5.5: ¿Vamos a llegar? (mes y cohorte, cupos y USD); La semana (cupos y leads contra
   el objetivo de la semana, cupos por semana para llegar); Hoy (ventas de hoy contra el objetivo del día, leads de hoy
   contra el objetivo de leads, leads que hacen falta); Configurar (los seis campos de la configuración de Hoy, con su
   explicación, solo para quien administra).
3. **Sale** «¿Vamos a llegar?» del pie de Comercial, Dinero y Pauta, y el bloque de cumplimiento de Pauta
   (`app/(app)/p/[programa]/hub/page.tsx:680-755`).
4. Cada cifra es una `Cifra` con su panel y su lista.

## Decisión DQ-1 (Mani, 3-dic)

«Objetivo del día» (bloque Hoy) y «Por día hábil» del mes (¿Vamos a llegar?) son la misma regla (`metaDeHoy`;
`docs/metricas.md` §3.1). **Queda Objetivo del día en el bloque Hoy**, porque es contra lo que se mide la venta de hoy, y
**la fila «Por día hábil» sale del bloque del mes** (cupos y USD). La cohorte conserva su Por día hábil: es otro horizonte.

## Done cuando

- Objetivos no cambia al mover ningún filtro.
- Ninguna otra pestaña muestra «¿Vamos a llegar?» ni cumplimiento.
- Queda una sola de las dos cifras de DQ-1.
- Boceto comparado en claro, oscuro y 375 px.
