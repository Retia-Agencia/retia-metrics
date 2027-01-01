---
id: 593
etapa: dinero
serves: "ADR 0133 · ADR 0151 · pedido de desarrollo, 1-ene-2027"
depends: []
status: por grill  # 1-ene: faltan el acceso a Hotmart, la lista de productos y un evento real para fijar el monto
pedido_por: "Desarrollo, 1-ene-2027: «debe crear el lead, el deal ya en students, con su abono respectivo y todos los detalles»"
usuarios: "gerencia, customer success y los closers de los programas que cobran por Hotmart"
pantalla: "Students, Deal e Inbox, las que ya existen"
medida_de_uso: "a los 30 días: compras de Hotmart contra las que llegaron solas a Students y las que siguen en revisión"
---

# 593 · Una compra directa en Hotmart crea persona, deal y abono

## Por qué

Quien paga directo en el checkout no llenó formulario ni agendó, y nunca aparece en el CRM: la venta y la caja salen cortas, y el
agente de WhatsApp le ofrece el programa a quien ya lo compró.

## Hoy

- El webhook existe (`POST /api/webhooks/pagos/<id>`, con el `hottok`), pero ningún programa tiene Hotmart conectado y no hay
  enlaces de pago con su oferta. No ha llegado ninguna compra.
- **Aunque llegara, no sería una venta:** `procesarCompra` guarda la compra y la une a un lead; `registrarVentaDeLaPasarela`, que
  crea el abono y mueve el deal, solo la llaman los tests. Asignar una compra a mano tampoco la registra.
- Sin lead, la compra espera en una bandeja (ADR 0133, D6).

## Decisiones

1. **Webhook para lo nuevo.** La API de Hotmart no hace falta: una venta pasada se reenvía desde su panel (Ventas › Detalles) y entra
   por el mismo camino. Solo si son demasiadas se usa su historial de ventas, que pide credenciales.
2. **Una compra sin lead crea la persona y el deal** en el programa, y el deal pasa a Students por `moverEtapa`. Cambia el D6 del ADR
   0133, que se enmienda en el mismo PR. No se inventa un envío de formulario. Sin dueño: «Venta directa» (D5).
3. **Solo crea algo una oferta registrada.** La oferta dice programa y SKU (ADR 0151), y el abono va a la línea de ese SKU, no a una
   escogida por fecha. Una oferta desconocida, como un reto, queda en revisión y no crea a nadie.
4. **Nunca se duplica caja.** Si el deal ya tiene un abono de Hotmart registrado a mano, la compra queda en revisión y una persona
   dice si es el mismo pago. Importa sobre todo al recuperar ventas pasadas: ya hay abonos así.
5. **Si la persona ya tiene deal:** abierto, el abono entra ahí y la venta es de su dueño; en Cierre Perdido, nace uno nuevo; pagado
   completo, queda en revisión.
6. **Registrar la oferta después reprocesa** las compras que la esperaban. Todo o nada por compra; ninguna se pierde.
7. Reembolsos y contracargos: el [578](./578-aviso-de-reembolso-de-hotmart.md).

## Por resolver con el acceso

- **P1. Qué monto es el abono.** `full_price` incluye impuestos e intereses y puede superar el saldo, y hoy eso rechaza el abono;
  `price` es el valor de la oferta. Se decide con un evento real, no con la documentación.
- **P2. Moneda.** El CRM maneja USD y COP. Si el comprador paga en otra, la compra queda en revisión y nunca se convierte.
- **P3. Qué productos y ofertas vende cada programa,** y cuáles no son del programa.
- **P4. Una cuenta o varias.** El `hottok` es uno por cuenta; el webhook se puede limitar a un producto.

## Plan

1. La compra emparejada registra su venta, al llegar y al asignarla a mano, en la línea de su SKU.
2. Persona y deal para quien no existe. *Depende de 1.*
3. Revisión por posible duplicado y reproceso al registrar la oferta. *Depende de 1.*
4. Inbox, MCP, guías de rol, `docs/tecnica/` y la enmienda al ADR 0133. *Depende de 2 y 3.*
5. Operación: `hottok` y ofertas en el CRM, webhook en Hotmart, prueba, ventas pasadas de la más vieja a la más nueva. *Depende de P1 a P4.*

## Done cuando

- [ ] Falla si: la misma transacción crea dos abonos; una compra sin lead no llega a Students; una oferta desconocida crea una persona;
      un abono ya registrado a mano se cuenta dos veces; un fallo a mitad deja persona sin abono.
- [ ] Una compra real llega sola a Students con persona, SKU, monto, moneda, fecha y referencia.
- [ ] Las ventas pasadas de cada programa cuadran contra el panel de Hotmart, una por una.
