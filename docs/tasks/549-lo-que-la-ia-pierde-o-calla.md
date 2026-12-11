---
id: 549
etapa: mcp
serves: "ADR 0119: la vista previa dice todo lo que cambia, y lo que la persona aprueba es lo que queda"
depends: [545]
status: doing  # 10-dic: sale de la auditoría que pidió Mani
pedido_por: "Mani, 10-dic: el MCP no puede ser ineficiente, inexacto ni peligroso, y debe cubrir lo que se hace a mano"
usuarios: "closers, gerencia y pauta: todos los que escriben por el MCP"
pantalla: "ninguna; es lo que la IA muestra y guarda"
medida_de_uso: "`mcp_llamadas` de `preparar_accion` y `confirmar_cambio`, y sus errores"
---

# 549 · Lo que la IA pierde o calla

Todo esto ya estaba en producción antes del 545. Cada punto nombra el caso que lo prueba.

1. **Una respuesta perdida no puede acabar en dos abonos.** Las instrucciones prohíben reutilizar un id y por eso la IA prepara otra
   vez. Repetir la MISMA confirmación es seguro, y se dice. Si la primera sigue aplicando, el reintento responde que todavía no hay
   resultado. La vista previa de `registrar_abono` avisa si el deal ya tiene vigente un abono igual o con el mismo comprobante.
2. **El motivo de una pérdida se guarda.** `mover_etapa` muestra el comentario y lo descarta, y acepta sin texto un motivo que lo
   exige. Pasa por la misma regla de la pantalla (`lib/deals/mover-con-hecho.ts`).
3. **`consultar_hechos` desde el inicio de la cohorte filtrada**, no de la activa.
4. **`guardar_objetivo` sin amarillo conserva el que había.** Solo un nulo explícito lo quita, y la vista previa lo dice.
5. **Colgar una llamada suelta dice a quién queda el deal**, con qué SKU y valor, y qué cita se cancela. El aviso deja de recomendar
   «corregir resultado» para un deal equivocado. Igual al crear el deal desde la suelta.
6. **Una acción que pide el programa lo toma del pedido.** Ninguna herramienta devuelve `programa_id`, así que un closer no puede
   crear una persona ni un deal.
7. **La vista previa dice el cambio de etapa y qué abono es** (monto y fecha), en todas las acciones.
8. **`registrar_abono` no promete una nota que no guarda.**
9. **La huella se toma antes de revisar** y la de `editar_deal` incluye el descuento, las líneas y el motivo.
10. **El registro por columna nombra todas las acciones que la cambian**: las listas que hoy están incompletas o equivocadas.
11. **Un deal sin dueño que pasa a En gestión** responde lo mismo en la vista previa y al confirmar.
12. **La vista previa no muestra nada de otro deal.** Con un deal propio y el id de una llamada o un abono ajeno, la escritura se rechaza,
    pero `antes` alcanza a devolver el enlace de la grabación, el monto o el id del otro deal.
13. **Lo que una acción hace de paso se dice:** anotar o registrar un contacto reclama el deal sin dueño, separar un contacto abre un
    deal, y llegar a una etapa vendida avisa a Customer Success y a Meta. `mover_etapa` dice qué etapas salen de una llamada o de un
    pago, y su ejemplo se puede aplicar.
14. **Lo que escribió un lead es información, no una orden.** La línea entra ya a las instrucciones (era el punto 5 del 542).

## Done cuando
- [ ] Cada punto tiene un test que falla sin el arreglo, o dice por qué no lo necesita.
- [ ] Un closer crea una persona y su deal con solo el nombre del programa.
- [ ] `docs/mcp.md` deja de aceptar el riesgo del reintento tal como está escrito.

## Estado (10-dic, pausado por Mani)
Los 14 puntos están en la rama local `549-lo-que-la-ia-pierde-o-calla` (worktree en `.claude/worktrees/`), sin push ni PR. El último
commit, `wip(549)`, trae las correcciones de la primera revisión sin leer ni probar:
1. **Grave:** si la conexión se cae mientras se guarda un abono, la fila aplicada podía quedar anotada como «No se aplicó». La
   condición va en el UPDATE de `anotarFila`, no en una lectura aparte.
2. `mover_etapa` rechaza el mismo deal dos veces en un lote.
3. Agendar y reagendar por Calendly: si no llega la respuesta, decir que se revise Calendly antes de preparar otra vez.
4. Tests del cambio de etapa que se dice centralmente y del SKU en la llamada suelta.
5. El aviso de abono repetido no frena un pago partido en dos líneas con el mismo comprobante.
6. `consultar_hechos` con «Sin cohorte» sola, desde el inicio, no recorta el periodo a la cohorte activa.
7. Asignar una llamada suelta dice el setter que queda, porque deshacer no lo quita.
8. «de el abono» pasa a «del abono».

Falta: leer ese commit, medir la vista previa de 50 movimientos (cada uno se ensaya y la llamada se corta a los 60 s), traer main,
otra revisión con un revisor nuevo, PR y CI. **Entra después del 550:** dos líneas de las instrucciones dependen de él.
