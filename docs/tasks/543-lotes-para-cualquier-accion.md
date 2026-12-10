---
id: 543
etapa: mcp
serves: "ADR 0119 puntos 10, 12 y 13: un SELECT escoge, la acción cambia, y el lote se deshace entero"
depends: []
status: todo  # 10-dic: mapa aprobado por Mani
pedido_por: "Mani, 10-dic: «hacer muchas cosas a la vez y rápido»"
usuarios: "los roles que escriben: gerencia, closer, customer success y pauta"
pantalla: "ninguna: cada cambio se ve en la ficha de su registro y en el historial"
medida_de_uso: "filas por vista previa confirmada en `mcp_vistas_previas`"
---

# 543 · Lotes para cualquier acción, y deshacer el lote entero

## Por qué
63 de las 64 acciones reciben un solo objetivo: 50 deals son unas 100 llamadas. Confirmar una toma de 0,1 a 0,4 segundos y el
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
- [ ] Reasignar 100 deals toma dos llamadas y menos de 60 segundos, medido en la base local con el tamaño de producción.
- [ ] Un lote con una fila inválida aplica las demás y dice cuál falló; deshacerlo deja todo como estaba.
- [ ] El recorrido de `ACCIONES` prueba que cada acción acepta lote o dice por qué no.
