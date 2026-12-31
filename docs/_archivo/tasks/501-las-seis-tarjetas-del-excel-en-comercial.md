---
id: 501
etapa: hub
serves: "docs/hub-simple.md §3, §4 y §4.1 · D-2, D-3, D-12, D-13, D-17, D-18 · pedidos P-1, P-2, P-3 y P-6 de gerencia comercial"
depends: [500]
status: done
---

# 501 · Las seis tarjetas del Excel de gerencia comercial, arriba de Comercial

## Por qué

Gerencia comercial le pasa cada mañana a la trafficker tres números del día anterior y tres porcentajes: las filas amarillas de su
Excel (`docs/hub-simple.md` §3, filas 8 a 14). Hoy el Hub los tiene repartidos, con otros nombres y sin el absoluto al
lado del porcentaje (P-3).

## Qué se hace

1. **Las seis tarjetas** de `docs/hub-simple.md` §4, en ese orden, como primer bloque de Comercial («El día»): Citas,
   Llamadas realizadas, Ventas, % de show, Ventas sobre llamadas y Ventas sobre citas. Cada una es una `Cifra`
   (`components/cifra-con-lista.tsx`, contrato `CifraDeMetrica`), con su panel y su lista. Sin lista, la tarjeta no se
   muestra.
2. **Registro** (`lib/metricas/registro.ts`): fichas nuevas `ventas_sobre_llamadas` y `ventas_sobre_citas` (`que`,
   `formula`, `variables`, `aliasExcel`), y `aliasExcel` en Citas, Realizadas, Ventas y % de show por cita. El panel de 5 y
   6 dice: «Cuenta las ventas del periodo aunque su llamada haya sido otro día, igual que el Excel».
3. **Citas sin reagendadas** (D-18): la exclusión vive en la misma función que hoy excluye canceladas (`citaNoCancelada`,
   `lib/queries/metricas-filtros.ts:308`, o su sucesora con un nombre que diga las dos cosas). Una sola función para cifra y
   lista. Ojo: esto mueve también el % de show por cita (`citaDebida`, l. 656), porque una reagendada deja de contar como
   cita que debía ocurrir. Es lo correcto (el calendario no la muestra), y `docs/metricas.md` lo dice.
4. **La lista de Citas, una fila por cita**, no por deal, con closer, programa, hora, resultado y (cuando exista el 503)
   tipo. Arregla lo que se vio en la reunión: la lista abría deals (§8, H-5).
5. **Llamadas realizadas parcial:** si hay citas pasadas sin resultado, la tarjeta dice «Parcial: N sin resultado» y abre
   esa lista (N3).
6. **Porcentajes con su base:** «38 % · 5 de 13». Base cero: el símbolo de vacío, nunca 0 % (`docs/diseno-cifra-y-pauta.md`
   §1.1).
7. **MCP:** `resumen_del_hub` y `consultar_metrica` dan las mismas seis cifras con las mismas funciones (`docs/mcp.md` §5).
8. **Documentos en el mismo commit:** `docs/metricas.md` §1.3 y §3.1, `docs/overview.md` §11, y un **ADR nuevo** (siguiente
   número libre): «El Hub en cuatro pestañas y el bloque del Excel». Enmienda los ADR 0086 a 0090 (pestañas) y el ADR 0079
   (dónde viven las tasas por persona), y corrige el DM-8 de `docs/diseno-cifra-y-pauta.md` §7.1: «Agendas del día» es
   Citas, no Agendadas (`docs/hub-simple.md` §3, último párrafo). Desarrollo lo acepta antes del merge.

## Fuera de este ticket

- El tipo de cada cita y los desgloses (503).
- Quitar lo que ya no va en Comercial (504).

## Restricciones que toca

Dedup no aplica (son citas y deals, no personas); «definición única» (el 4 reusa % de show por cita); «moneda visible» no
aplica; «rol en servidor» (el filtro de closer respeta el alcance del rol); N1 a N9.

## Done cuando

- Ayer de Tactical y de Comunicarte: cada tarjeta da el mismo número que su lista.
- Cada % muestra «de N»; con base cero no aparece 0 %.
- `resumen_del_hub` con el mismo periodo y programa da las mismas seis cifras.
- Con el filtro de closer, las seis tarjetas son las de esa closer; el panel de Ventas dice que la venta se acredita al
  dueño del deal.
- ADR aceptado por desarrollo; boceto comparado en claro, oscuro y 375 px.
