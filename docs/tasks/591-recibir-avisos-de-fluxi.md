---
id: 591
etapa: integraciones
serves: "pedido de gerencia, 30-dic-2026"
depends: [589]
status: en main  # 30-dic: #461 en producción (0234 y 0235) con su secreto; sin firma o con firma mala responde 401. Falta el primer aviso firmado del proveedor
pedido_por: "Gerencia, 30-dic-2026: conectar con el CRM al proveedor que maneja WhatsApp en los lanzamientos"
usuarios: "gerencia y closers de los programas con lanzamiento por WhatsApp"
pantalla: "Ajustes › Conexión de formularios, «Entregas sin programa»"
medida_de_uso: "avisos recibidos a los 30 días de conectar la cuenta"
---

# 591 · Recibir los avisos de Fluxi (solo la recepción)

## Por qué

Fluxi manda un POST con JSON cada vez que una persona califica, agenda, mueve, cancela, asiste o no asiste. El CRM no tiene
dónde recibirlos. Falta definir con el proveedor qué hace el CRM con cada uno (programa, citas que ya llegan por Calendly,
personas sin correo, quién marca la asistencia). Mientras tanto se construye lo que no depende de esas respuestas.

## Contrato del proveedor (documento del 30-dic-2026)

- Cuerpo: `{ event, event_id, version, test, occurred_at, account_id, contact: {...}, data: {...} }`. Solo `data` cambia.
- Eventos: `lead.qualified`, `lead.disqualified`, `appointment.booked|confirmed|rescheduled|cancelled|attended|no_show`,
  `sale.paid|cancelled` (los de venta vienen apagados).
- Firma: `X-Fluxi-Signature: sha256=<hex>`, HMAC-SHA256 de `<X-Fluxi-Timestamp>.<cuerpo crudo>`.
- **Todo llega a una sola dirección de la cuenta** (respuesta del proveedor). El programa vendrá en el cuerpo, en `data.rule_key`
  (id estable) y `data.rule_name`; todavía no los mandan.
- `contact.email` falta a menudo; el teléfono siempre viene en WhatsApp.
- Espera 200 en menos de 10 segundos y sin redirección. Si no, reintenta hasta unas 48 horas. Puede repetir un aviso con el
  mismo `event_id`.

## Decisión

1. **Ruta fija `POST /api/webhooks/fluxi`**, sin id, sobre el molde de `lib/ingesta/recepcion.ts` y en su mismo orden: firma sobre los
   bytes exactos, sobre, entrega. Formularios, Calendly y pagos siguen respondiendo igual.
2. **Un secreto por cuenta**, en la variable de entorno `FLUXI_WEBHOOK_SECRET`. Sin ella responde 401 con el motivo «sin secreto». No
   hay tipo de integración, tarjeta ni generación del secreto en la app.
3. **Firma obligatoria**, comparada en tiempo constante. No se rechaza por antigüedad: el proveedor reintenta 48 horas y no dice
   si renueva el timestamp; un repetido lo para el punto 4.
4. **El aviso se guarda sin programa, una sola vez.** `sobres_crudos.program_id` es nulo solo para este origen (lo exige el CHECK). El
   programa no se lee ni se adivina del cuerpo: relacionar `rule_key` con un programa es de la fase que aplique los avisos. El
   `event_id` queda en `sobres_crudos` con un índice único por origen (ADR 0005). Un repetido responde 200 y no crea otro sobre. Dos
   envíos simultáneos dejan uno. Un aviso sin programa solo lo ve quien administra sin alcance limitado, también en el MCP.
5. **Guardar y nada más.** No crea ni cambia leads, deals, llamadas, citas ni ventas, y no avisa a nadie. La entrega se registra
   con un motivo propio que en pantalla se lee «Recibido, sin aplicar», para no decir «procesado» de algo que no movió nada. Sale en la
   lista de entregas sin programa.
6. **Si no se pudo guardar, 503:** guardar es todo el trabajo, así que el reintento del proveedor es lo que salva el aviso.
7. **Un aviso de prueba (`"test": true`)** se recibe y se guarda igual; la lista de entregas lo distingue de uno real.
8. Un cuerpo firmado que no es JSON o no trae `event`, `event_id` u `occurred_at` se guarda con su error y responde 200. Un
   `event` desconocido o campos de más **no** son error: se guardan.
9. La retención es la de siempre (ADR 0127): un aviso completo se borra a los 180 días; uno incompleto conserva su error y no se purga.

## Fuera de alcance

Aplicar los avisos a personas, deals o llamadas; saber de qué programa es cada uno; escribirle a Fluxi; relacionar
`seller_id` con un closer; alertas por silencio.

## Done cuando

- [ ] Una firma válida responde 200 y deja un sobre con su `event_id` y una entrega; sin firma o con firma mala, 401 y sin cuerpo.
- [ ] El mismo aviso dos veces, seguido o a la vez, deja un solo sobre y las dos respuestas son 200.
- [ ] Un aviso sin `rule_key`, como los de hoy, se guarda sin error.
- [ ] Si la base no guarda, responde 503.
- [ ] Leads, deals y llamadas quedan intactos después de recibir cada tipo de evento.
- [ ] El secreto no sale en ninguna lectura, bitácora ni respuesta del MCP.
- [ ] Formularios, Calendly y pagos siguen respondiendo igual.
- [ ] `docs/operations.md`, `docs/structure.md`, `docs/mcp.md` y `docs/tecnica/06-api-webhooks-mcp.md` al día donde aplique.
- [ ] CI verde.
