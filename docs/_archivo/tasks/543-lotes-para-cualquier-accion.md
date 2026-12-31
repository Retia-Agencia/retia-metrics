---
id: 543
etapa: mcp
serves: "ADR 0119 puntos 10, 12 y 13: un SELECT escoge, la acción cambia, y el lote se deshace entero"
depends: []
status: done  # 19-dic: medido en el banco local
pedido_por: "desarrollo, 10-dic: «hacer muchas cosas a la vez y rápido»"
usuarios: "los roles que escriben: gerencia, closer, customer success y pauta"
pantalla: "ninguna: cada cambio se ve en la ficha de su registro y en el historial"
medida_de_uso: "filas por vista previa confirmada en `mcp_vistas_previas`"
---

# 543 · Lotes para cualquier acción, y deshacer el lote entero

## Por qué
63 de las 64 acciones reciben un solo objetivo: varios deals son unas llamadas. Confirmar una toma de 0,1 a 0,4 segundos y el
servidor corta a los 60, así que el tope de una acción con regla es 100.

## Decisión
1. `preparar_accion` recibe `argumentos` (uno), `lote` (una lista de argumentos) o `seleccion` (un SELECT que devuelve los ids, más
   los argumentos comunes). El lote vive ahí: ninguna acción se reescribe. La selección corre por la conexión de solo lectura.
2. La vista previa de un lote es un resumen: cuántas se aplican, cuántas no y por qué, los cambios agrupados y las primeras filas. Si
   anula, lista todas las filas.
3. `confirmar_cambio` conserva una transacción por fila. A los 50 segundos para y dice cuáles quedaron sin aplicar.
4. `deshacer_evento` acepta el id de la vista previa y deshace el lote en orden inverso. La fila que cambió después se informa.
5. Sin lote: enlaces de pago, el grupo de WhatsApp de un reporte, agendar y reagendar. Anular citas sí va en lote y cancela cada
   reserva después de guardar su fila (ADR 0096, punto 6b); la pregunta se responde una vez para todo el lote.
6. `reclamar_deal` y `marcar_confirmacion` en lote reemplazan el reclamo por CSV y la confirmación masiva del lado del MCP.

## Cuidado
Dos filas del mismo deal en un lote: aplicar la primera cambia la huella de la segunda. Se rechaza al preparar, no al confirmar.

## Done cuando
- [x] Reasignar varios deals toma dos llamadas y menos de 60 segundos, medido en la base local con el tamaño de producción.
      19-dic, banco local: una selección por SELECT de varios deals de dos closers; preparar 1,5 s y confirmar 1,8 s (unos
      18 ms por fila). Deshacer el lote entero: 2,6 s y 2,3 s. La base local tiene unos deals: el costo es una
      transacción por fila sobre la llave primaria, así que no crece con el tamaño de la tabla.
- [x] Un lote con una fila inválida aplica las demás y dice cuál falló; deshacerlo deja todo como estaba.
      19-dic, banco local: lote de 5 (3 deals válidos, uno de otro programa y un id mal formado). La vista previa dice
      «3 se pueden aplicar y 2 no» con la razón de cada una; confirmar aplica las 3 y rechaza las 2 por nombre;
      `deshacer_evento` con la vista previa devuelve los 3 deals a su dueño.
- [x] El recorrido de `ACCIONES` prueba que cada acción acepta lote o dice por qué no.
