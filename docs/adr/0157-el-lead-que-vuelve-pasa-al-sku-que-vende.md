# 0157: El lead que vuelve pasa al SKU que vende

- **Estado:** aceptado, 10-dic-2026 (desarrollo).
- **Enmienda:** ADR 0140 (consecuencia «los deals abiertos que ya existen no se tocan»), ADR 0147 (el SKU de un deal solo lo
  cambia una persona) y ADR 0155 (descartaba mover deals de cohorte por la fecha de su cita: aquí manda que el lead volvió). **Confirma:** ADR 0137 (una línea sin abonos es una propuesta) y 0151 (la ventana es del SKU).

## Contexto

Un deal recibe su SKU al nacer. Un lead tiene como máximo un deal abierto por programa, así que cuando vuelve a llenar el
formulario o agenda otra cita, la ingesta reutiliza ese deal y nadie revisaba si su SKU seguía en venta.

Medido el 10-dic en producción, una parte de las citas reservadas desde que abrió la C4 colgaba de un deal en C3, una cohorte
ya cerrada. Por eso el Hub filtrado por la cohorte activa mostraba menos citas que con «Todas», y la venta de esos leads se
contaba en C3. Las cifras no van aquí: el repo es público. Los closers daban por hecho que el SKU era el de la
cohorte activa.

## Decisión

1. **Cuando el lead vuelve y el SKU de su deal abierto ya cerró ventas, el deal pasa al SKU predeterminado** (el que tendría si
   naciera ese día), con nota del sistema. Vale para todos los programas.
2. **Volver es** completar un formulario (un parcial no cuenta) o reservar una cita por Calendly. Se compara el día de Bogotá
   del envío o de la reserva con el cierre de ventas del SKU: una cita vieja que se repite o se repara tarde no cambia nada.
3. **No se toca** un deal con abonos, vendido, perdido o anulado; ni el SKU que una persona eligió cuando ya estaba cerrado; ni
   un adicional sin equivalente en venta (un 1 a 1). Si el predeterminado también cerró, el deal se queda como está.
4. El destino es el predeterminado del mismo producto (`skus.slug`); si ese producto no tiene predeterminado, el que ocupa el cupo. Un
   precio pactado se conserva; si no hay, rige el de lista del SKU nuevo.
5. Se edita la línea (`pasarAlSkuQueVende`, `lib/deals/lineas.ts`) en vez de anularla y crear otra: no hay venta que conservar y
   anular exige una persona. El SKU anterior queda en `change_log` y en la nota.

## Descartado

| Alternativa | Por qué no |
|---|---|
| Mover todos los deals abiertos al cambiar de cohorte | Reescribe la historia de miles de leads que no han vuelto y que la C3 sí trabajó |
| Dejarlo a mano con Cambiar SKU | Es lo que había: los closers no miraban el SKU |
| Anular la línea y crear otra, como Cambiar SKU | Pide relajar el CHECK `deal_lineas_anulacion_completa` para que el sistema anule, sin ganar nada |

## Consecuencias

- Las citas que ese lead tuvo en la cohorte anterior pasan a contar en la nueva, porque la cita toma el ciclo del deal.
- **Depende de que gerencia marque como predeterminado el SKU de la cohorte nueva al abrirla.** Con el predeterminado viejo
  marcado, los deals nuevos nacen mal y los que vuelven no se corrigen.
- `deal_lineas.asignada_por` es quien ELIGIÓ el SKU: el predeterminado que pone el sistema en un deal abierto a mano queda
  vacío, para no protegerlo como decisión de una persona. Quién abrió el deal sigue en `change_log`.
- Una cita que el closer anota a mano, sin Calendly, no cambia el SKU: ahí lo revisa quien la anota.
