---
id: 578
etapa: dinero
serves: "ADR 0133 · ADR 0163 · D4 del 453 · manual-gestion-comercial D-9"
depends: []
status: por grill  # 20-dic: creado al cerrar el 242; solo CRM, nunca mueve plata en Hotmart (desarrollo)
pedido_por: "Gerencia, D4 del 453 (7-dic, fusionado en el 242); desarrollo, 20-dic: «dejémoslo como solo el CRM por ahora»"
usuarios: "gerencia y los closers de los programas que cobran por Hotmart"
pantalla: "ficha del deal (pendiente de reembolso) y bandeja de pendientes"
medida_de_uso: "por definir en el grill: cuántos avisos de reembolso llegan y cuántos se resuelven por cada salida"
---

# 578 · Un aviso de reembolso de Hotmart deja un pendiente en el CRM

Viene del 453, que el 242 absorbió y dejó fuera de su alcance (`docs/_archivo/tasks/242-devoluciones.md`, Avance del 19-dic).

## Alcance: solo el CRM

El CRM **lee** el aviso que Hotmart manda cuando una compra se reembolsa, tiene contracargo o se cancela, y deja que una persona
decida qué registrar. **Nunca** pide, aprueba ni ejecuta un reembolso en Hotmart, ni llama a ninguna API de Hotmart que mueva
plata (desarrollo, 20-dic: es delicado y queda fuera por ahora). La plata la devuelve quien hoy la devuelve, por fuera del CRM.

## Hoy

`lib/pagos/procesar.ts:13` guarda cualquier evento distinto de `PURCHASE_APPROVED` y `PURCHASE_COMPLETE`
(`lib/pagos/hotmart.ts:14`) en `sobres_crudos` y lo ignora. Nadie se entera de un reembolso salvo que lo cuenten.

## Qué

El aviso no decide solo (D4). Deja en el deal de esa compra un pendiente de reembolso, visible en la ficha y en la bandeja, con
tres salidas explícitas que la pantalla explica en el momento de escoger:

1. **Registrar la devolución** (`registrarDevolucion`, ADR 0163): la plata salió de verdad. Resta de la caja en su fecha y, si es
   total, el deal pasa a Cierre Perdido con el motivo que escoja la persona. Es la salida esperada para un reembolso real.
2. **Anular el abono**: el abono se registró por error y nunca entró plata. No cuenta en ninguna métrica.
3. **Descartar el aviso**, con motivo: el aviso no corresponde (por ejemplo, ya se registró la devolución a mano).

## Por decidir en el grill

- Nombres exactos de los eventos de Hotmart (reembolso, contracargo, cancelación) y su forma, con un sobre real de `sobres_crudos`.
- Dónde vive el pendiente: una columna en `compras_pasarela` o una fila propia.
- Qué pasa si el aviso llega para una compra que el CRM no emparejó con un deal.
- Si el contracargo merece una salida distinta del reembolso.
- La medida de uso (prueba de necesidad).

## Done cuando

- [ ] Un aviso de reembolso o contracargo sobre un deal Completo y uno Parcial deja el pendiente y ningún deal cambia de etapa
      ni de caja hasta que una persona escoge.
- [ ] Las tres salidas probadas en la pantalla, con clic, y forjando la petición con un rol que no puede.
- [ ] Ningún camino del código llama a una API de Hotmart que mueva plata.
- [ ] El MCP, `docs/mcp.md` y las guías de rol al día si el pendiente o sus salidas se ven o se resuelven por el MCP.
