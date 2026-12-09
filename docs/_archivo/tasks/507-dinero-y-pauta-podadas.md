---
id: 507
etapa: hub
serves: "docs/hub-simple.md §5.3 y §5.4 · D-3, D-12 · fórmulas del Excel, de pauta (§2) · enmienda el 414"
depends: [501, 505]
status: done
---

# 507 · Dinero y Pauta podadas, y el bloque Comercial de Pauta con las fórmulas del Excel

## Qué se hace

**Dinero** (`components/dashboard/dinero.tsx:47-93`) se queda igual, con dos cambios:

- el panel de Entró a caja gana el desglose de dónde salió la caja (venía de Hoy);
- el dinero por closer se ve con el filtro de closer (la tabla Closers de Comercial lo traía; la quita el 504).

**Pauta** (`app/(app)/p/[programa]/hub/page.tsx:680-755`):

- la tabla por semana o por día (`lib/queries/hechos/pauta-semanal.ts`) cambia su bloque Comercial. Las filas `show`,
  `cierre_ventas` y `agenda_venta` (tasas por persona) pasan a **% de show**, **Ventas sobre llamadas** y **Ventas sobre
  citas** con las mismas funciones del 501, cortadas a leads de pauta;
- el panel de cada fila dice «En el Excel se llama …»;
- el resto de la pestaña se queda (costo por agenda de hoy, ROAS esperado, Origen y calidad). El cumplimiento lo quita
  el 505 y la fila Agendadas la cambia el 503.

## Done cuando

- En la tabla de Pauta de un día, % de show, Ventas sobre llamadas y Ventas sobre citas cuadran con Comercial en ese día
  con el corte de pauta.
- Ninguna cifra de Dinero o Pauta aparece en otra pestaña (`docs/hub-simple.md` §5.6).
- Boceto comparado en claro, oscuro y 375 px.
