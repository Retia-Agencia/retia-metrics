# 0162: El grupo de cierre es la única medida del cierre; el tipo de cita solo clasifica Citas

- **Estado:** aceptado, 16-dic-2026 (desarrollo, ticket 577).
- **Enmienda:** ADR 0109 (la escalera de conversión). Retira de las Ventas el tipo de cierre del ticket 503b.
- **Confirma:** ADR 0024 (una cifra, una definición) y ADR 0037 (venta = deal en Abonado o Completo).

## Contexto

El Hub clasificaba la misma venta de dos maneras, una junto a la otra en Comercial: el grupo de cierre (la escalera: cuánto pasó
entre la llamada y el pago) y el tipo de cierre (el tipo de la última cita antes de la venta). Usan la misma cita, pero responden
cosas distintas y se contradicen en lo que se entiende: una venta pagada días después de su única llamada era «Cerró días
después» en una y «Primera» en la otra.

Gerencia pidió el 3-nov ver qué está cerrando con tres lecturas: en la llamada, con seguimiento y no cerró. Los insights de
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
- La regla del cierre queda aceptada sin muestra aparte (desarrollo, 17-dic): el escalón se calcula al leer, así que una corrección posterior cambia solo `escalonDeDeal` y recalcula todo.
- Enmienda (desarrollo, 17-dic): el cierre se mide desde la **primera** cita atendida que no es posterior al pago, ya no desde la última. Pagar el día de una segunda llamada es Cerró días después. Medido en producción, solo lectura: del 1-sep al 17-dic ninguna venta tuvo dos citas atendidas antes de su pago, así que ninguna cifra cambió ese día.
- Enmienda (desarrollo, 17-dic): las ventas sin llamada se quedan así. Algunas cerraron solo por setteo (por ejemplo, por WhatsApp) y no son un error que corregir; se siguen viendo aparte.
- Enmienda (desarrollo, 17-dic): «No cerró» se parte en Perdido y Sigue abierto por la etapa del deal (`cierre_perdido` o cualquier otra). Siguen siendo de deals sin vender y no son valores de la venta. Un enlace guardado con `grupo=no_cerro` ya no valida, a propósito, sin alias.
