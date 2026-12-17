# 0162: El grupo de cierre es la única medida del cierre; el tipo de cita solo clasifica Citas

- **Estado:** aceptado, 16-dic-2026 (Mani, ticket 577).
- **Enmienda:** ADR 0109 (la escalera de conversión). Retira de las Ventas el tipo de cierre del ticket 503b.
- **Confirma:** ADR 0024 (una cifra, una definición) y ADR 0037 (venta = deal en Abonado o Completo).

## Contexto

El Hub clasificaba la misma venta de dos maneras, una junto a la otra en Comercial: el grupo de cierre (la escalera: cuánto pasó
entre la llamada y el pago) y el tipo de cierre (el tipo de la última cita antes de la venta). Usan la misma cita, pero responden
cosas distintas y se contradicen en lo que se entiende: una venta pagada días después de su única llamada era «Cerró días
después» en una y «Primera» en la otra.

Daniel Tovar pidió el 3-nov ver qué está cerrando con tres lecturas: en la llamada, con seguimiento y no cerró. Los insights de
llamadas (329 y 330) leen la escalera.

## Decisión

1. **El grupo de cierre es la única forma en que el CRM clasifica una Venta.** Sus valores sobre una venta son Cerró en la
   llamada, Cerró días después y Ventas sin llamada registrada, y suman Ventas. «No cerró» y «No llegaron a la llamada» son de
   deals sin vender: no son valores de la venta.
2. **El hecho venta tiene la dimensión `grupo_de_cierre`.** Sale de `escalonDeDeal` y `grupoDeCierre`; ninguna otra pieza
   escribe la regla, así que si gerencia la ajusta cambia solo ahí. Se calcula cuando la consulta agrupa o filtra por ella.
3. **Las ventas sin llamada registrada siempre se ven aparte**, nunca se reparten entre los otros grupos.
4. **El tipo de cita solo clasifica Citas.** Se retira de las Ventas en el Hub, las listas, el CSV, el MCP y las definiciones;
   la tabla de Comercial queda con la columna de Citas.

## Consecuencias

- Un enlace guardado con `tipo_de_cierre` en la URL de una lista ya no filtra: abre todas las ventas.
- `resumen_del_hub` deja de traer `ventas` por tipo en `por_tipo_de_cita`; las ventas por grupo se piden con `consultar_hechos`.
- La regla del cierre sigue en validación con gerencia (ticket 577): el cambio de regla no toca esta decisión.
- Enmienda (Mani, 17-dic): «No cerró» se parte en Perdido y Sigue abierto por la etapa del deal (`cierre_perdido` o cualquier otra). Siguen siendo de deals sin vender y no son valores de la venta. Un enlace guardado con `grupo=no_cerro` ya no valida, a propósito, sin alias.
