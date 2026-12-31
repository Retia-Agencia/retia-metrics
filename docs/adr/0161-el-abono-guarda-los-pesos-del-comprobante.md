# 0161: El abono guarda los pesos del comprobante

- **Estado:** aceptado, 16-dic-2026 (desarrollo). Punto 6 enmendado el 23-dic-2026 (desarrollo): la cédula entra por `registrar_abono`.
- **Enmienda:** ADR 0124 (la moneda del abono sigue siendo USD; la columna de pesos no es otra moneda) y descarta la conversión
  automática que proponía el ticket 410.
- **Confirma:** ADR 0024 (el saldo y lo abonado tienen una sola definición) y 0013 (caja y ventas son métricas separadas).

## Contexto

Un closer cobra a veces en pesos y pacta su propia tasa con el cliente. El formulario solo recibía USD, así que el CRM mostraba
unos «pesos» calculados como USD por la TRM que no coincidían con el comprobante (por ejemplo, USD 500 a una TRM de 4.000 dan
COP 2.000.000 y el comprobante dice COP 1.700.000). Convertir solo con la TRM, como proponía el 410, dejaba además una deuda
falsa: el cliente pagó lo acordado y el saldo en USD seguía abierto.

## Decisión

1. **`abonos.monto` y `moneda = 'USD'` siguen siendo la referencia.** Ventas, saldos, caja y metas no cambian. Una columna
   nueva, `abonos.monto_cop`, guarda los pesos que dice el comprobante; nulo es «se cobró en USD» o «no se sabe» (la historia).
   Nunca se suma `monto_cop` a una cifra en USD, y la base exige `moneda = 'USD'` cuando hay pesos.
2. **Si se cobra en pesos, el closer teclea los pesos Y los USD con los que cuenta el pago.** Los USD se sugieren como pesos
   entre la TRM de la fecha del pago, se pueden editar, y no se pisan después de editarlos. Un botón fija los USD en lo que
   falta por cobrar de la línea. Sin TRM para la fecha no se sugiere nada.
3. **Reja contra ceros que faltan:** los pesos entre los USD deben dar entre 1.000 y 10.000 pesos por dólar
   (`lib/abonos/cobro-en-cop.ts`). Fuera del rango, el formulario avisa y no deja confirmar, y `registrarAbono` responde 422.
4. **Los pesos reales mandan sobre cualquier vista de TRM** (Students, ficha del deal, aviso a Customer Success). Los pesos que
   salen de multiplicar por una TRM se rotulan «aprox.».
5. **La cédula se pide en el mismo formulario** solo si el lead no la tiene y es opcional. Si alguien guardó una entretanto, se respeta. Se escribe dentro
   de la transacción de `registrarAbono` con `fijarCedula`, el único escritor de `leads.cedula`.
6. **El MCP** acepta `monto_cop` en `registrar_abono` y lo devuelve por abono en la ficha del deal. También acepta `cedula`,
   opcional y con la regla del punto 5: Customer Success la necesita y quien cobra hablando con Claude no tenía dónde dejarla.
   Un programa puede exigirla (`programs.exige_cedula`): el aviso y Students marcan la que falta, sin bloquear el pago.

## Descartado

| Alternativa | Por qué no |
|---|---|
| Convertir solo con la TRM del día (ticket 410) | El closer pacta su tasa: la conversión automática deja un saldo abierto que no existe |
| Guardar `monto_usd`, `trm_aplicada` y su fuente | Congela una tasa que nadie pactó y obliga a cambiar toda suma de abonos |
| Abonos con `moneda = 'COP'` | Un abono en COP deja el saldo de su venta sin calcular (ADR 0124); la referencia seguiría siendo el USD |

## Consecuencias

- El USD que cuenta lo decide el closer, con la reja de la tasa como único freno: un abono en pesos con una tasa razonable pero
  distinta de la TRM entra tal cual.
- El aviso a Customer Success lleva la cédula y, si hay pesos, `Monto abonado: USD 500,00 (COP 1.700.000)`, o
  `(aprox. COP 2.000.000 a TRM)` si algún abono vigente no trae los suyos.
