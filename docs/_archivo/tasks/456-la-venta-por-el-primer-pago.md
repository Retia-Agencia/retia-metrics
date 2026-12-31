---
id: 456
etapa: metricas
serves: "ADR 0136 · hallazgo D-1 de la auditoría de coherencia del 18-nov"
depends: []
status: done  # 9-dic: p95 medido sin índice y aviso a gerencia enviado por desarrollo
---

# 456 — La venta cuenta por el día de su primer pago

## Qué
`ventasConDiaEn` fecha cada venta con el día del primer pago (abono vigente más antiguo, concepto `ticket`); sin abono cae al día de la etapa. Una sola definición (`diaDeVenta`, `lib/queries/metricas-filtros.ts`); la fecha por etapa sigue como `diaDeEtapaDeVenta` (respaldo y cortesías).

## Hecho (18-nov)
- [x] `diaDeVenta` + `primerPagoPorDeal` (subconsulta cerrada agrupada por deal, sin N+1); la lista `cierres`/`contratado` une el mismo derivado y muestra la misma fecha.
- [x] Registro (`anclaDeFecha: primer_pago_del_deal`), `docs/metricas.md`, `docs/overview.md` §11 y ADR 0136.
- [x] Guardianes en `tests/venta-primer-pago.test.ts`: pago anterior a la etapa → mes del pago; sin abono → día de la etapa; varios abonos = una venta; anulado y `adicional` no fechan.

## Números que se mueven (medidos por la auditoría, a confirmar con la base viva tras desplegar)
- Comunicarte octubre: 28 → varias ventas. Comunicarte 1-17 nov: 20 → 11. Tactical no se mueve (17=17, 5=5).
- Ningún número dorado cambia. Tres fixtures asumían la fecha por etapa y se ajustaron con su primer pago explícito: `reporte-diario` (saldo de una venta de agosto), `series-dinero` (la venta de `octubre` cae el 04-oct, día de su primer pago vigente) y `dinero-de-ventas` (el deal «fuera del periodo» paga en septiembre).

## Pendiente
- [x] ~~Índice `abonos(deal_id, fecha)`~~ No se hace (8-dic, medido): la subconsulta `primerPagoPorDeal` sobre los abonos de producción tarda 0,23 ms (`explain analyze`, solo lectura; seq scan + hash aggregate, varios deals). Revisar si `abonos` pasa de ~[n] filas.
- [x] Confirmar las cifras de arriba contra la base viva y medir el p95 de Comercial/Pauta. (8-dic, cifras confirmadas: el Hub de producción da Comunicarte octubre 39 y 1-17 nov 12, igual que derivar el primer abono vigente de cada deal directo en la base (solo lectura). La auditoría esperaba 37 y 11: la diferencia son abonos registrados después del 18-nov con fecha anterior (1 en octubre, 2 en noviembre) y la venta del 1:1 de creador B que pasó a octubre con el 520. El p95 de Pauta quedó en 2,4-2,6 s con el 524; falta medir el de Comercial.) **8-dic (noche), p95 medido:** en producción la ruta del Hub (`/p/[programa]/hub`, Comercial es la pestaña por defecto) dio p50 0,78 s y p95 2,1 s (máx. 3,8 s) en 88 renders de los últimos 7 días (`vercel logs --query hub`, línea `costo`; ventanas de 6 h, cuatro topadas en 50 líneas, así que la muestra es parcial). Los logs no traen `?seccion=`, así que Comercial no se separa de Pauta, Dinero y Objetivos: el número es de la ruta entera y queda bajo la meta de 3 s. Lo que el 456 agrega a Comercial es la subconsulta del primer pago: 0,23 ms en producción (ver el índice arriba). No se repitió el método del 524 (`next start` y 30 concurrentes) porque el costo del 456 es despreciable frente al render.
- [x] Ventas de meses cerrados pueden moverse si llega un abono con fecha anterior: avisar a gerencia.
      *9-dic: desarrollo le mandó el aviso a gerencia (ejemplo real: Comunicarte octubre pasó de 37 a varias ventas entre el 18-nov y el 8-dic,
      una por un abono registrado tarde con fecha de octubre). Si gerencia pide congelar los meses cerrados, es un ticket nuevo.*
