---
id: 503
etapa: hub
serves: "docs/hub-simple.md §4.2, §4.3 y §5.4 · D-4, D-5, D-15, D-19, D-20 · pedidos P-11 y P-12 de gerencia comercial"
depends: [501, 502]
status: done
---

# 503 · El tipo de cada cita, y cómo se reparten citas y ventas

## Por qué

Gerencia comercial quiere ver las citas del día separadas en primera vez, salidas de setting, reagendas y seguimientos (P-11), y con
qué etiqueta llegan los cierres (P-12). Desarrollo decidió el 2-dic que el tipo es de cada cita, se compara dentro del mismo deal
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
   crece diez veces, se materializa. La migración de la vista la aplica la sesión principal con el OK de desarrollo.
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

## Decisiones de desarrollo (2-dic, tarde) · enmiendan lo de arriba

Boceto aprobado: `docs/bocetos/503-tipo-de-cita.html`.

- **D-21 · Una tabla, no tarjetas pequeñas.** Debajo de las seis tarjetas, una tabla «¿Qué tipo de cita fue y cuál cerró
  la venta?»: filas Primera, Setting, Reagenda, Seguimiento, Sin definir (solo si hay) y Sin llamada; columnas Citas y
  Ventas; fila Total igual a Citas y a Ventas. Cada celda es la `Cifra` tamaño celda con su panel y su lista.
- **D-22 · Ventas por SKU no va a Comercial** (enmienda el punto 5): SKUs vendidos ya vive en Dinero
  (`lib/queries/dashboard.ts:345`). Su panel gana el desglose por nombre de SKU. Una métrica, un lugar (D-12).
- **D-23 · Una línea vendida cuenta el día en que se vendió:** el de su primer abono vigente (`abonos.linea_id`), en
  Bogotá; sin abono propio, el día de la venta de su deal. Un Uno a uno vendido en diciembre a una venta de octubre sale
  en diciembre; Ventas (deals) no cambia. Hoy hereda el día de la venta (`lib/queries/dashboard.ts:332-343`). Desarrollo, 2-dic: Vendido, Recaudado y Por cobrar
  también van por línea con esa fecha, para que las cuatro sigan describiendo el mismo conjunto (regla del 369).
- **O-7 resuelto:** el grupo de la escalera «Cerró con seguimiento» pasa a «Pagó después de la llamada».
- **D-24 · Setting según desarrollo:** el deal llegó sin cita, alguien lo trabajó y después agendó. Si nunca tuvo quien lo
  trabajara y agenda solo, es Primera. Se guarda el hecho en la cita: **`calls.setter_user_id`**, escrito una vez y solo
  por el traspaso (`darDealAlHost`, `lib/calendly/colgar-llamada.ts:505`), cuando acredita al setter. La primera cita
  del deal con setter es Setting; sin setter, Primera. El setter del deal se lee de su cita; `deals.setter_user_id` se
  retira en un paso aparte cuando nadie lo lea (con OK de desarrollo). Descartado: el setter del deal (falla si el deal vuelve
  a setteo después de su primera cita) y leer `change_log` (frágil y lento).
- **Bug de datos encontrado:** parte de los deals con setter lo recibieron al nacer (setter por defecto del 210,
  9-oct a 1-nov), no por trabajarlo; el arreglo del 1-nov (234891c7) no limpió los datos. Además bloquean el crédito
  real: `darDealAlHost` solo acredita si el setter está vacío (`colgar-llamada.ts:517-521`). Medido en producción el
  2-dic: [n] al nacer, 4 por traspaso, 260 de los primeros con cita. **Ensayo en seco del relleno (2-dic):** de los
  [n] créditos en `change_log`, [n] son sellos al nacer y los 4 restantes no tienen huella del setter (regla
  vigente de `tieneEvidenciaDeSetter`: 0 actividades suyas). Ninguno califica: `calls.setter_user_id` arranca vacío,
  no hay relleno que escribir y el script se descartó. El dato malo de `deals.setter_user_id` deja de leerse en 503a y
  la columna se retira aparte.
- **D-25 · Rótulos sin ambigüedad:** el tipo es sustantivo (Primera, Setting, Reagenda, Seguimiento) y solo aparece
  donde se listan citas (ficha del deal y Comercial). El pendiente del deal es verbo, un rótulo cada uno: «Reagendar»
  (hoy «Por reagendar» y «Re-agenda»), «Hacer seguimiento», «Próxima cohorte». La tarjeta del tablero no muestra el tipo
  (enmienda el punto 6). Los valores internos no cambian.
- **D-26 · Ancla de la venta sin abono** (decisión técnica, Claude): la cita que cerró es la última que ocurrió hasta el
  **día de la venta** (`ventasConDiaEn`: primer pago o, sin abono, entrada a Abonado o Completo). Así las ventas por tipo
  suman Ventas con la misma fecha. La escalera sigue anclada al primer abono: contesta cuánto tardan en pagar.
- **D-27 · Citas tiene una sola definición** (decisión técnica, Claude): la vista `crm_definicion.citas` (que lee
  `consultar_hechos`) hoy cuenta canceladas y reagendadas y el Hub no (`drizzle/0162_mcp_citas_confirmacion.sql:4-25`
  contra `lib/queries/metricas-filtros.ts:308`). El tipo se calcula sobre todas las citas vigentes del deal (la anterior
  puede ser una reagendada), pero la medida `citas` excluye canceladas y reagendadas, igual que el Hub.

## Reparto (cada parte, un PR)

| Parte | Qué | Depende de |
|---|---|---|
| 503a ✅ | `calls.setter_user_id` (migración aditiva), el traspaso lo escribe, la ficha y el detalle lo leen de la cita; script de limpieza y relleno en seco | · |
| 503b ✅ | Tipo de cita: vista, gemela en memoria, paridad, dimensión `tipo`, medida `citas` igual al Hub, tabla en Comercial, tipo en la ficha, ventas por tipo, retiro de «Cómo nació la venta» | 503a |
| 503c ✅ | Agendadas de Pauta = primera cita (D-20) en las dos ramas, `listarAgendasDePauta` y el costo promedio de la cohorte | 503b |
| 503d ✅ | SKUs vendidos: desglose por nombre en su panel y fecha de la línea (D-22, D-23) | · |
| 503e ✅ | Rótulos: pendientes en verbo (D-25) y O-7 | · |
| 503f ✅ | Fallas del MCP y de Citas: «siguiente paso» de Citas y Shows apunta a otro hecho (`lib/mcp/herramientas/metricas.ts:56-57`), la lista de Shows no usa el filtro de su numerador (`lib/queries/tasa-show-por-cita.ts:34` contra `metricas-con-filas.ts:533`), rama muerta `otro` (`lib/queries/dashboard.ts:86-90`), texto de cobertura `nacio_*` (`lib/mcp/cobertura.ts:228-230`) | · |

Hallazgo de rendimiento (va en 503c): `costoPorAgendaDeVentana` cuenta agendas que luego descarta
(`lib/queries/hechos/costo-agenda-crm.ts:25`) y `pauta-semanal.ts:541-555` la llama dos veces por rango.

## Done cuando

- Los tipos suman Citas y las ventas por tipo suman Ventas (test).
- Test de paridad SQL contra memoria del tipo sobre los mismos datos.
- «Sin definir» abre la lista de las citas cuya anterior no tiene resultado; al marcar ese resultado, el tipo cambia solo.
- La fila Agendadas de Pauta de una semana ya no cuenta reagendas ni seguimientos.
- Boceto comparado en claro, oscuro y 375 px.
