---
id: 546
etapa: mcp
serves: "ADR 0119 punto 3: las correcciones que la app todavía no tiene"
depends: [540, 543, 545]
status: done  # 19-dic: el setter de la cita pasó al 544 (va por editar_registro)
pedido_por: "desarrollo, 10-dic: escogió las cuatro y sumó el correo. Nació de una cita duplicada que tomó dos rodeos"
usuarios: "gerencia en todas; el closer, la cita duplicada y los datos de contacto de sus deals"
pantalla: "la ficha de la persona, para corregir la persona (pedido de una closer, 19-dic); lo demás, ninguna todavía"
medida_de_uso: "`change_log` con origen `mcp` en `leads`, `deal_lineas` y `calls`"
---

# 546 · Persona, comisión, setter y cita duplicada

## Las cuatro
1. **`corregir_persona`: teléfono y correo.** Nombre y cédula son directos y van por `editar_registro`. El correo es la
   identidad dentro del programa. Al cambiarlo, el viejo queda como contacto de la misma persona: si vuelve a llenar un formulario con él, se reconoce y no se duplica. Si el correo o el
   teléfono nuevo ya es de otra persona, se rechaza y dice de quién; unir dos personas no entra aquí (ADR 0035).
2. **`corregir_comision`**, solo gerencia. Cambia el porcentaje congelado de una línea vendida. La vista previa muestra la comisión
   antes y después, y de quién es.
3. **Setter de una cita**, solo gerencia, por `editar_registro`. Solo alguien que pueda ser setter en ese programa. *(19-dic: pasa
   al 544, que construye `editar_registro`; `calls.setter_user_id` queda `porHacer(544)`.)*
4. **`anular_llamada` acepta una cita de Calendly con deal.** El registro queda anulado con su huella, así que el webhook no la vuelve
   a crear. Si era la única cita, avisa que el deal se queda sin ninguna.

## Anular cancela también en Calendly (ADR 0096, punto 6b)
Hoy ningún camino lo hace: ni anular una cita creada en el CRM, ni anular un deal con citas futuras. La reserva queda viva y el lead
llega a una reunión que el CRM no tiene.
- La app y el MCP preguntan, con «sí» por defecto. La vista previa dice qué reservas se cancelan, con su fecha, y que al lead le llega
  el correo de Calendly. En un lote se responde una vez.
- Usa `cancelarCitaEnCalendly` (`lib/calendly/una-cita-activa.ts`), la misma de marcar fallida: después de guardar, solo si la cita
  es futura, y con su aviso de reintentar si falla.
- El `invitee.canceled` que llega de vuelta no toca una cita anulada ni mueve el deal a Re-agenda.

## El caso que lo volvió urgente (19-dic)
Una closer pidió cambiar la persona de un deal: se registró una persona y la que compró fue su pareja. Ni la app ni el MCP podían
hacerlo; se hizo con SQL a mano y el ok de desarrollo. La corrección de la persona tiene que hacer en un paso lo que hizo ese SQL, desde la
ficha de la persona en la app y desde el MCP:
1. Nombre, correo, teléfono y cédula a la vez. Llegan juntos, así que nombre y cédula no esperan a `editar_registro` (544).
2. El correo y el teléfono nuevos quedan principales y los viejos se quedan como contactos no principales de la misma persona.
3. Se rechaza si el correo o el teléfono nuevo ya es de otra persona del programa, y dice de quién.
4. El deal, sus llamadas, el envío y el origen no cambian: la venta sigue atribuida al anuncio que trajo el registro. Crear otra
   persona y mandar el deal a Cierre perdido no sirve: pierde la atribución y cuenta una pérdida que no pasó.
5. Una fila de `change_log` por campo con el actor y una misma `operacion_id`, y se deshace.

El SQL de ese día no tocó `calls.email_lead`, las compras ni los eventos a Meta; queda para la comprobación de abajo.

## Antes de construir, se comprueba
- Todos los lugares que leen el correo del lead fuera de `leads` (`calls.email_lead`, compras, eventos a Meta), y qué pasa con una
  reagenda de Calendly que llega con el correo viejo.
- Que la comisión por línea, Mi espacio y el Hub lean el mismo porcentaje.

**Comprobado (19-dic).** `calls.email_lead` es la foto del correo con que se agendó: Calendly la usa para cancelar y la bandeja
para emparejar, y se queda con el correo viejo a propósito. Las compras guardan su correo y su `lead_id` al llegar. Meta lee
`leads.email_normalizado` al enviar, así que toma el correo nuevo. Una reagenda de Calendly encuentra la llamada por la huella de
la cita anterior, no por el correo (`reagendar` en `lib/calendly/eventos-de-cita.ts`); la reconciliación ahora busca también
con los correos de los contactos. La ingesta reconoce cualquier contacto, principal o no (`contactosConocidos` en
`lib/ingesta/ingerir.ts`), y la cita de un formulario se busca por el correo del envío. La comisión por línea, Mi espacio y el
Hub leen el porcentaje por `saldosDeLineas` (`lib/queries/saldo.ts`); la tabla de líneas vendidas del Hub
(`lib/queries/dashboard.ts`) lee la misma columna con su propia consulta.

## Done cuando
- [x] Cambiar el correo y recibir después un formulario y una reagenda con el viejo: una sola persona, un solo deal.
      `tests/corregir-persona.test.ts` (formulario con el correo viejo, y deshacer después de un formulario con el nuevo); la
      reagenda va por la huella de la cita (comprobado arriba). En el banco local, dar de alta otra persona con el correo viejo
      se rechaza.
- [x] Una closer cambia nombre, correo, teléfono y cédula de la persona de su deal desde la ficha, en un paso, y el origen del deal no cambia.
      19-dic, banco local: «Corregir datos» en la ficha como la closer dueña; el aviso trae «Deshacer». Por el MCP, la misma
      corrección deja los contactos viejos como no principales, el `submission_origen_id` del deal igual y una fila de
      `change_log` por campo con una `operacion_id`. Customer success y una closer sin deal de la persona se rechazan.
- [x] La comisión corregida sale igual en la comisión por línea y en Mi espacio.
      19-dic, banco local: una línea de [%] a [%]; `comision_por_linea` da [%] en la línea y el mismo total del closer que
      `mis_cifras`. El closer no ve la acción.
- [x] Repetir el webhook de una cita anulada, el de creada o el de cancelada, no crea ni cambia nada.
      `tests/anular-cancela-en-calendly.test.ts`; la reconciliación salta la cita anulada.
- [x] Anular una cita futura con «sí» cancela su reserva; con «no», la deja viva; una pasada no llama a Calendly. Igual al anular su
      deal.
      `tests/anular-cancela-en-calendly.test.ts` (llamada y deal); en el banco local la vista previa nombra la reserva y su fecha
      con «sí» y avisa que sigue viva con «no».
- [x] Si Calendly falla, la cita queda anulada y el deal muestra el aviso con «reintentar».
      19-dic, banco local (sin Calendly): la cita quedó anulada con su huella, el deal en Re-agenda y con la nota para reintentar.
- [x] Cada corrección se deshace y deja rastro con origen `mcp`.
      Banco local: corregir y deshacer la persona, y un segundo deshacer rechazado; la comisión por `deshacer_evento` (solo
      gerencia, `tests/mcp-acciones-corregir-comision.test.ts`); la anulación de una cita, por el deshacer de siempre.
