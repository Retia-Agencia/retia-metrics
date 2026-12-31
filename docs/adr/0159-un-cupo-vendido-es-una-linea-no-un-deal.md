# 0159: Un cupo vendido es una línea del deal, no un deal

- **Estado:** aceptado, 16-dic-2026 (desarrollo).
- **Enmienda:** ADR 0151 punto 4 y su precisión (una venta con varios SKUs con cupo ocupaba uno en el total) y ADR 0137 (el
  día de una línea sin abono propio, y cómo la meta cuenta los cupos del punto 9).
- **Confirma:** ADR 0136 (el día de la venta es el de su primer abono), 0155 (la cifra y su lista son la misma población) y 0023
  (la meta no se reparte entre closers).

## Contexto

Un deal puede tener varias veces el mismo SKU, con confirmación: una persona que paga cinco puestos (ADR 0137, enmienda del
16-dic). La meta de cupos seguía contando deals, así que esos cinco puestos sumaban uno. La meta del mes también sumaba como
cupo un deal que solo vendía un 1:1, que no ocupa ninguno.

## Decisión

1. **Un cupo vendido es una línea vigente y vendida de un SKU que cuenta como cupo, en un deal que es venta.** Cinco puestos
   son cinco cupos en la cohorte, el mes, la semana, el día y el SKU. Un SKU sin cupo nunca suma a la meta. Una venta sin
   líneas tampoco.
2. **Cada cupo es de una sola cohorte: la de su SKU.** El total del mes es la suma de sus cohortes, y los SKUs suman el total
   de la cohorte.
3. **Ventas sigue contando deals.** También la tasa de cierre, el ROAS, la escalera y el comparativo por closer: miden
   personas que compraron, no puestos.
4. **El día de una línea es el de su abono vigente más antiguo.** Sin abono propio, el último entre el día de la venta del
   deal y el día en que se agregó la línea. Los cupos y el dinero usan el mismo día.
5. **El USD junto a los cupos es el de esas líneas**, no el de todo su deal.
6. **La lista de una cifra de cupos es SKUs vendidos, solo los que ocupan un cupo:** una fila por puesto.

## Descartado

| Alternativa | Por qué no |
|---|---|
| Que Ventas también cuente puestos | Una persona «convertiría» cinco veces y la tasa de cierre podría pasar de 100 % |
| Un campo cantidad en la línea | Cada puesto tiene su valor, sus abonos y su anulación; con cantidad habría que partirlos |
| Toda línea sin abono propio, en el día de la venta | Un puesto agregado en diciembre cambiaría un octubre ya cerrado |
| Una métrica nueva para la lista de cupos | SKUs vendidos ya es una fila por línea; basta un filtro |

## Consecuencias

- «Leads que hacen falta» no cambia de fórmula: la conversión es por persona y la meta por cupo, así que con compras de varios
  puestos pide más leads de los necesarios. Su explicación lo dice.
- Cambiar el SKU de una línea sin abonos propios crea una línea nueva, que cuenta desde el día del cambio.
