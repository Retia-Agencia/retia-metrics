---
id: 552
etapa: mcp
serves: "ADR 0119: operar el CRM sin que una falla ajena lo trabe ni deje datos a medias"
depends: [545, 549, 550]
status: todo  # 10-dic: sale de la auditoría que pidió Mani
pedido_por: "Mani, 10-dic: el MCP debe ser rápido y confiable"
usuarios: "closers y gerencia"
pantalla: "ninguna nueva"
medida_de_uso: "errores de `mcp_llamadas` y de los webhooks de Calendly"
---

# 552 · Cabos sueltos de la auditoría

Casos poco frecuentes o que hoy pesan poco. Cada uno es independiente.

1. **Calendly sin límite de espera** (`lib/calendly/escritura.ts`). La reserva corre dentro de la transacción: si Calendly se cuelga, el
   deal queda bloqueado y una conexión ocupada hasta un minuto.
2. **Calendly reenvía una cita conocida de un deal anulado** y el webhook falla (`lib/calendly/colgar-llamada.ts`, rama `existente?.dealId`).
3. **Separar un correo mientras su deal está anulado** y recuperar el deal después deja dos deals vivos con el mismo envío de origen
   (`lib/ingesta/separar.ts`).
4. **Una venta anulada antes de que corra el envío a Meta** queda omitida, y recuperarla no la vuelve a poner en la fila
   (`lib/meta-capi/enviar.ts`, `disparo.ts`).
5. **La bandeja hace dos consultas por cada llamada suelta** (`lib/queries/inbox.ts`).
6. **`comision_por_linea` no tiene límite de página.**
7. **Dos abonos de la misma fecha cambian de orden** entre una carga y otra en Students y en la ficha del deal.
8. **El ADR 0119 no nombra como excepción los recursos de todos los programas**, que solo se editan en la app.

## Revisado y descartado
- Índice en `abonos.linea_id`: con el volumen de hoy ahorra milisegundos.
- «Tiempo en etapa» cuenta un error y su corrección como tiempo real: son muy pocos movimientos para mover la cifra.
- Reclamar una venta directa caída: hoy nada escribe `venta_directa_en`. Se decide al conectar la pasarela (ADR 0133, D5).

## Done cuando
- [ ] Cada punto corregido tiene un test que falla sin él, o dice por qué no lo necesita.
