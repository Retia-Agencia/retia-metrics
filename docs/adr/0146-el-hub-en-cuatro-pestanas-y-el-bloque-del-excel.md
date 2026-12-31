# 0146 — El Hub en cuatro pestañas y el bloque del Excel

- **Estado:** Aceptado · 3-dic-2026 (desarrollo). Propuesto el 2-dic-2026, ticket 501.

## Contexto

Gerencia lee la operación en cuatro preguntas: cómo vende Comercial, qué pasó con el dinero, cómo rinde Pauta y cuáles
son los objetivos. El Excel diario de gerencia comercial empieza por seis cifras que hoy estaban repartidas en el Hub o respondían
otra pregunta. `docs/_archivo/hub-simple.md` fija el orden y las definiciones en D-1, D-2, D-3, D-11, D-12, D-17 y D-18.

## Decisión

1. El Hub se organiza en cuatro pestañas: **Comercial, Dinero, Pauta y Objetivos**. Esta decisión enmienda la
   organización por pestañas de los ADR 0086 a 0090.
2. Comercial abre con **El día** y seis tarjetas, en este orden: Citas, Llamadas realizadas, Ventas, % de show, Ventas
   sobre llamadas y Ventas sobre citas. Cada tarjeta usa la Cifra compartida, su explicación y una lista de evidencia.
3. Los porcentajes muestran su numerador y denominador como «N de M». Una base cero no se presenta como 0 %: se muestra
   «—» y se explica por qué no se puede calcular.
4. Citas cuenta por el día de la cita y excluye canceladas y reagendadas. Por eso «Agendas del día» en el Excel significa
   **Citas**, no Agendadas; corrige DM-8. Un no show sí cuenta en el día de su cita.
5. Citas y Llamadas realizadas se acreditan a quien tomó la llamada; Ventas, al dueño del deal. Los filtros de closer,
   cohorte y SKU conservan el alcance existente.
6. Las tres tasas por persona permanecen temporalmente en **Cifras clave**. Esto enmienda solo su ubicación del ADR 0079,
   no sus fórmulas ni su universo.
7. La pantalla y `resumen_del_hub` leen las seis cifras del mismo constructor; el MCP no repite sus fórmulas.

## Consecuencias

- «El día» responde la lectura diaria del Excel sin confundirla con las tasas por persona.
- Ventas sobre llamadas y Ventas sobre citas cuentan las ventas del periodo aunque la llamada haya ocurrido otro día;
  cada parte conserva su propia fecha.
- Una cita reagendada deja de inflar Citas, su lista y las tasas que comparten la regla de cita debida.
- Objetivos queda como una de las cuatro pestañas; una pestaña Hoy y la poda posterior de Comercial quedan fuera de esta decisión.

## Enmienda del 7-dic (ticket 421): Confirmadas es una línea de Citas

Estado: **aceptada · 7-dic-2026 (desarrollo).** Decisión de desarrollo del 2-dic (`docs/_archivo/hub-simple.md` D-12 y D-16).

- «Confirmadas» no es una séptima tarjeta: es una línea del panel de Citas, «7 de 12». Enmienda el punto 2 solo en lo que
  aclara; las seis tarjetas y su orden no cambian.
- Cuenta, de las mismas citas que cuenta Citas en el periodo, las que el closer marcó como confirmadas (`calls.confirmacion`).
  Se lee en la misma consulta que Citas (`conteosDeLlamadas`): mismo filtro de closer, cohorte y SKU, sin anuladas, canceladas
  ni reagendadas. No hay segunda definición de «cita».
- Su lista es la de Citas con el filtro `confirmacion=confirmada`; la cifra es el total de esa lista.
- Con Citas en cero no se escribe «de N» ni porcentaje: nunca «0 %».
- `resumen_del_hub` la devuelve como `cifras.citas_confirmadas` y `consultar_metrica` acepta el filtro `confirmacion` sobre `agendas`.

## Enmienda del 16-dic (ticket 575): quinta pestaña, Gráficas

Estado: **aceptada · 16-dic-2026 (desarrollo).**

- El Hub de un programa suma **Gráficas** (`?seccion=graficas`), después de Objetivos: cómo se mueve la operación, en bloques que
  responden una pregunta cada uno. Abre en Este mes, porque un solo día daría un solo punto.
- «Todos los programas» conserva cuatro: una serie que suma programas con ventanas de venta distintas no dice si alguno va a llegar.
- Las gráficas de Dinero se mudan allá. Dinero conserva cifras y tablas, y enlaza a Gráficas con los mismos filtros.
- La pestaña no arma la vista de las tarjetas. Las gráficas de dinero comparten una lectura: si falla, fallan juntas, cada una con su
  «Reintentar». Si solo falla el ritmo esperado, se dibujan sin él y lo dicen.
