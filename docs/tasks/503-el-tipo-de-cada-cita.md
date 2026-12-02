---
id: 503
etapa: hub
serves: "docs/hub-simple.md §4.2, §4.3 y §5.4 · D-4, D-5, D-15, D-19, D-20 · pedidos P-11 y P-12 de Alejo"
depends: [501, 502]
status: todo
---

# 503 · El tipo de cada cita, y cómo se reparten citas y ventas

## Por qué

Alejo quiere ver las citas del día separadas en primera vez, salidas de setting, reagendas y seguimientos (P-11), y con
qué etiqueta llegan los cierres (P-12). Mani decidió el 2-dic que el tipo es de cada cita, se compara dentro del mismo deal
y se calcula al leer (D-15). Las razones y las alternativas descartadas están en `docs/hub-simple.md` §4.2.

## Qué se hace

1. **Una sola función decide el tipo**, con las reglas de `docs/hub-simple.md` §4.2, en este orden:
   - las citas vigentes del deal, ordenadas por `coalesce(fecha_agenda, fecha_llamada)`, luego `created_at`, luego `id`;
     nunca otro deal ni otro programa;
   - la primera: **Setting** si `deals.setter_user_id` no es nulo (`lib/db/schema.ts:938-943`); si no, **Primera**;
   - cada siguiente mira la inmediatamente anterior: ocurrió (`ocurrio`, `lib/deals/resultados-de-llamada.ts`) →
     **Seguimiento**; no show, cancelada o reagendada → **Reagenda**; sin resultado → **Sin definir**.
2. **Dónde vive:** en SQL, una vista «citas con tipo» con `lag()` por deal y la dimensión `tipo` en
   `lib/queries/hechos/cita.ts` (la lee `consultar_hechos`). Su gemela en memoria es para la ficha, con test de paridad como
   `escalonDeDeal` (`lib/queries/escalera.ts`). Nadie más lo calcula. `ponytail:` se calcula en cada lectura; si el volumen
   crece diez veces, se materializa. La migración de la vista la aplica la sesión principal con el OK de Mani.
3. **En Comercial,** debajo de las seis tarjetas: tarjetas pequeñas de Citas por tipo, cada una con su lista. Suman
   exactamente Citas.
4. **Ventas por tipo de la cita que la cerró** (D-19): la última cita del deal que ocurrió hasta el día de su primer pago
   (la misma «última cita atendida» de la escalera, ADR 0109); sin cita atendida, **Sin llamada**. Suman exactamente Ventas.
5. **Ventas por SKU** (D-5): SKUs vendidos por nombre (del 462). No suman Ventas (un deal con Virtual y Uno a uno es 1
   venta y 2 SKUs, `docs/tasks/376-productos-y-skus.md`:247) y el panel lo dice. Verificar y escribir en el ticket con qué
   fecha cuenta una línea vendida a un deal que ya era venta (un 1:1 posterior).
6. **Ficha del deal:** cada cita muestra su tipo; la tarjeta del deal en el tablero muestra el de su cita actual.
7. **Agendadas de Pauta = primera cita del deal** (D-20): citas creadas en el periodo, de leads de pauta, de tipo Primera
   o Setting. Cambia `agendasPorDiaDelCorte` (`lib/queries/hechos/agenda.ts`), y con ella el costo por agenda del CRM, la
   fila Agendadas de la tabla de Pauta (`lib/queries/hechos/pauta-semanal.ts`) y `agendasCrm` del semáforo
   (`lib/reporte-whatsapp/contrato.ts`). Todo lee la misma función.
8. **Se retira «Cómo nació la venta»** (`comoNacioLaVenta` en `lib/queries/reporte-diario.ts` y su ficha en
   `lib/metricas/registro.ts`): contestaba la misma pregunta que el punto 4 con otra regla.
9. **Documentos en el mismo commit:** `docs/metricas.md` (tipo de cita, ventas por tipo y Agendadas de Pauta),
   `docs/overview.md` §11, registro y MCP.

## Pendiente de Mani antes del punto 4

O-7 (`docs/hub-simple.md` §9): el grupo de la escalera «Cerró con seguimiento» choca con el tipo Seguimiento. Si Mani
aprueba renombrarlo, lo hace el 504.

## Done cuando

- Los tipos suman Citas y las ventas por tipo suman Ventas (test).
- Test de paridad SQL contra memoria del tipo sobre los mismos datos.
- «Sin definir» abre la lista de las citas cuya anterior no tiene resultado; al marcar ese resultado, el tipo cambia solo.
- La fila Agendadas de Pauta de una semana ya no cuenta reagendas ni seguimientos.
- Boceto comparado en claro, oscuro y 375 px.
