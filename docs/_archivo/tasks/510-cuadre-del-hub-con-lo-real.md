---
id: 510
etapa: hub
serves: "docs/hub-simple.md §8 · pedido P-10 de gerencia comercial · discrepancias del 25 y el 27-nov (Comunicarte)"
depends: []
status: done
---

# 510 · Cuadre del Hub con lo real

## Por qué

En la reunión, el CRM y el Excel no cuadraron. Comunicarte el viernes 27-nov: el Excel decía varias citas, 3 realizadas y
2 ventas, y el CRM varias citas y 1 venta. Comunicarte el miércoles 25-nov: Excel varias citas, CRM [n]. Antes de dar el Hub por
bueno hay que saber si la diferencia es del cálculo o de la captura (P-10).

## Qué se hace

El procedimiento y las hipótesis H-1 a H-9 están en `docs/hub-simple.md` §8. Lo hace la sesión principal con desarrollo, no
Codex: lee producción en solo lectura (`DATABASE_URL_DIRECTA`) con las mismas funciones de las tarjetas.

1. Gerencia comercial escoge un día y avisa a las closers que ese día se llena todo; cada closer anota su conteo.
2. Desarrollo consigue el Excel de Comunicarte (O-4).
3. Cita por cita: lista del CRM contra calendario y conteo de cada closer. Cada diferencia queda escrita aquí, con su
   hipótesis.
4. Lo de cálculo se arregla en el CRM (puede cambiar el 501 o el 503); lo de captura va a gerencia comercial o a los avisos de Juanito.

Arranca ya, con las cifras que existen (Citas, Realizadas, Ventas). Conviene tenerlo antes de cerrar el 501 y el 503.

## Cambio de alcance (desarrollo, 6-dic)

El Excel se llena a mano y nadie corrobora de dónde sale cada cifra, así que no se cuadra contra él. Lo que se cierra es
que el CRM calcule y muestre bien cualquier combinación de filtros; si lo usan bien, las cifras salen de ahí.

## Diferencias encontradas

Cuadre automático, `scripts/cuadre-del-hub.ts` (solo lectura): cada combinación de cohorte × closer × SKU × periodo
(el rango y cada uno de los últimos 7 días) se calcula con las mismas funciones del Hub y con SQL independiente sobre
las vistas `crm_definicion`, más un chequeo de integridad.

| Hallazgo | Causa | Arreglo |
|---|---|---|
| Entró a caja y Recaudado no cuadraban en Comunicarte C3/C4 (±[monto]) | [n] abonos colgados de líneas anuladas: `anularLinea` dejaba el abono vivo, fuera de Recaudado y dentro de Entró a caja | Anular la línea anula sus abonos (enmienda ADR 0137 §10); los [n] abonos se re-colgaron a su línea vigente y se recalcularon [n] deals |
| Filtrar Citas, Agendas, Ventas o Abonos por cohorte dejaba fuera deals con línea de SKU de ese ciclo | La capa de hechos filtraba por `deals.cohort_id`, no por pertenencia al ciclo | La capa de hechos usa `dealIdEnCiclos` (ADR 0147), igual que las tarjetas |
| Tactical C3/C4: Vendido, Recaudado y Por cobrar distintos al sumar el deal entero | Un deal (Tactical, 7b728cef) tiene dos líneas de cupo vigentes, C3 y C4; el Hub atribuye el dinero por línea a su ciclo | Correcto en el Hub; el script se alineó. La pregunta de negocio (¿se movió de cohorte?) va a «Cambiar SKU» |
| Deal bf940c18 (Comunicarte) en compromiso verbal con abonos «adicional» | Falta saber qué producto compró | Ticket [n] |

Resultado final: LiderArte, Comunícate con Confianza y Tactical, 0 DIFF; Comunicarte, ver PR #156.

## Done cuando

El día de cada programa cuadra, o cada diferencia tiene causa y dueño escritos en este ticket.
