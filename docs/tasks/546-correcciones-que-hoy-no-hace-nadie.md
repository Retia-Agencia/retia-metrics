---
id: 546
etapa: mcp
serves: "ADR 0119 punto 3: las correcciones que la app todavía no tiene"
depends: [540, 543, 545]
status: todo  # 10-dic: mapa aprobado por Mani
pedido_por: "Mani, 10-dic: escogió las cuatro y sumó el correo. Nació de una cita duplicada que tomó dos rodeos"
usuarios: "gerencia en todas; el closer, la cita duplicada y los datos de contacto de sus deals"
pantalla: "ninguna todavía; el cambio se ve en la ficha de la persona y del deal"
medida_de_uso: "`change_log` con origen `mcp` en `leads`, `deal_lineas` y `calls`"
---

# 546 · Persona, comisión, setter y cita duplicada

## Las cuatro
1. **`corregir_persona`: teléfono y correo.** Nombre y cédula son directos y van por `editar_registro`. El correo es la
   identidad dentro del programa. Al cambiarlo, el viejo queda como contacto de la misma persona: si vuelve a llenar un formulario con él, se reconoce y no se duplica. Si el correo o el
   teléfono nuevo ya es de otra persona, se rechaza y dice de quién; unir dos personas no entra aquí (ADR 0035).
2. **`corregir_comision`**, solo gerencia. Cambia el porcentaje congelado de una línea vendida. La vista previa muestra la comisión
   antes y después, y de quién es.
3. **Setter de una cita**, solo gerencia, por `editar_registro`. Solo alguien que pueda ser setter en ese programa.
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

## Antes de construir, se comprueba
- Todos los lugares que leen el correo del lead fuera de `leads` (`calls.email_lead`, compras, eventos a Meta), y qué pasa con una
  reagenda de Calendly que llega con el correo viejo.
- Que la comisión por línea, Mi espacio y el Hub lean el mismo porcentaje.

## Done cuando
- [ ] Cambiar el correo y recibir después un formulario y una reagenda con el viejo: una sola persona, un solo deal.
- [ ] La comisión corregida sale igual en la comisión por línea y en Mi espacio.
- [ ] Repetir el webhook de una cita anulada, el de creada o el de cancelada, no crea ni cambia nada.
- [ ] Anular una cita futura con «sí» cancela su reserva; con «no», la deja viva; una pasada no llama a Calendly. Igual al anular su
      deal.
- [ ] Si Calendly falla, la cita queda anulada y el deal muestra el aviso con «reintentar».
- [ ] Cada corrección se deshace y deja rastro con origen `mcp`.
