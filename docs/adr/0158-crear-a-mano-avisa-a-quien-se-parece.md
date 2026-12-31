# 0158: Crear a mano avisa a quién se parece, y un comprobante no se pierde ni se repite en silencio

- **Estado:** aceptado, 10-dic-2026 (desarrollo).
- **Enmienda:** ADR 0154 (cuando el deal abierto es de otro dueño, el aviso ahora dice de quién es y en qué etapa; sigue sin
  enlace ni id) y ADR 0017 punto 3 y 0085 punto 6 (el link de un comprobante no puede ser uno que vence).
- **Confirma:** ADR 0005 y 0035 (el correo une; el teléfono y el nombre solo avisan, nunca fusionan), 0048 (el programa es
  frontera) y 0075 (el comprobante no bloquea la venta, alerta).

## Contexto

Un closer abrió a mano un segundo deal para una persona que otro ya había vendido. Nada lo impedía: un deal ganado completo libera
el cupo del índice de deal abierto, y el CRM no decía que la persona ya había comprado ni a quién. También se podían crear
leads con el mismo teléfono escrito distinto, o con el mismo nombre y otro correo.

En los comprobantes pasó algo parecido. Se guardaron enlaces firmados por la herramienta de WhatsApp que vencen en una hora, así
que el soporte se perdió, y el mismo comprobante quedó en deals de personas distintas. La subida de archivos estaba fallando
esos días y el formulario exigía un comprobante: pegar el enlace era la única salida para no frenar la venta.

## Decisión

1. **Antes de crear a mano un lead o un deal, el CRM dice a quién se parece, de quién es y por qué, y pide confirmar.** Se compara
   solo dentro del programa:

   | Coincidencia | Qué hace |
   |---|---|
   | La persona ya tiene un deal abierto | Bloquea, y dice de quién es y en qué etapa |
   | La persona ya tuvo un deal, ganado o perdido | Avisa y pide confirmar |
   | Otro lead con el mismo teléfono (últimos 10 dígitos, con o sin indicativo) o el mismo correo entre sus contactos | Avisa y pide confirmar |
   | Otro lead con nombre parecido: todas las palabras de uno están en el otro, sin tildes, con dos palabras o más | Avisa y pide confirmar |

2. **El aviso muestra** nombre, dueño, etapa y motivo. Nunca montos, ni da acceso al deal de otra persona.
3. **Quien confirma manda de vuelta qué parecidos vio.** Si entre el aviso y el sí aparece otro, se vuelve a avisar. Queda en
   `change_log` quién creó y qué aviso tenía delante.
4. **Aplica donde hay una persona que confirme:** «Nuevo deal», «Crear deal nuevo» desde una llamada suelta y las tres acciones del
   MCP, donde la vista previa es el aviso. Los formularios y Calendly automático siguen igual.
5. **Un enlace que vence no se acepta como comprobante.** Se reconoce por su firma en la URL, no por el dominio.
6. **Si el comprobante ya está en otro deal del programa** (mismo enlace o mismo archivo por `sha256`), se dice en cuál y se pide
   confirmar; queda en `change_log`. Dentro del mismo deal no avisa: un pago puede cubrir dos SKUs.
7. **Si la subida del archivo falla, el pago se puede registrar sin comprobante** y queda con la alerta que ya existe.

## Descartado

| Alternativa | Por qué no |
|---|---|
| Bloquear todo parecido | Hay tocayos, recompras y familias que comparten teléfono: frenaría ventas reales |
| Un índice único por teléfono o nombre | Lo mismo, y además rompería la ingesta, que no tiene a quién preguntarle |
| Comparar por semejanza de letras (trigramas) | Más avisos falsos; contener las palabras ya cubre el caso real y, medido en producción, avisa pocas veces |
| Copiar el archivo desde el enlace temporal | El servidor tendría que descargar una URL que escribe el usuario, y si ya venció no hay nada que copiar |

## Consecuencias

- Los deals y comprobantes que ya estaban duplicados no se corrigen solos.
- Dos personas distintas con el mismo nombre avisan siempre; el costo es un clic.
- Un proveedor nuevo con otra forma de firmar enlaces no se reconoce hasta agregarlo a la lista.
