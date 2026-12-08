---
id: 343
etapa: avisos
serves: "ADR 0114 punto 7"
depends: []
status: todo  # 8-dic (decisión de Mani): absorbe el 345; padre del 346
---

# 343 — La confirmación de la llamada llega desde Juanito

## Por qué

"¿Cuántas confirmadas?" es la pregunta número uno de los grupos de ventas, y hoy el dato vive solo en Juanito.
**Desde el 3-nov (PUSH-1) es la primera pieza del playbook de confirmación en Retia:** nada se prende en Retia hasta
que la respuesta al corte entre aquí, y el 366 (cancelar a quien no confirmó) lee lo que este ticket escribe.

## Alcance

- **Migración** (la aplica la sesión principal): en `calls`, `confirmacion` (`pgEnum`: `confirmada`, `no_confirmada`,
  `cancelada_segun_closer`, nula = sin preguntar) y `confirmacion_en`. **Nota 19-nov:** la app y el MCP ya no
  escriben `no_confirmada` (solo `confirmada` o nula); el valor del enum queda por las filas históricas.
- `POST /api/avisos/confirmaciones` con el secreto de avisos: `[{ evento: <uuid de Calendly>, estado }]`. El CRM
  busca la llamada por `huellaDeCita(uuid)` (`lib/calendly/colgar-llamada.ts`) y escribe con `editarConRastro`, origen
  `whatsapp`. Responde `{ aplicadas, sin_cambio, no_encontradas }`.
- "Cancelada según el closer" no cancela la llamada ni mueve el deal.
- La ficha del deal muestra la confirmación junto a la llamada.

## Avance

- **8-dic (decisión de Mani):** Absorbe el 345: el aviso cuando Juanito no consulta va con la confirmación (no hay ticket de alertas). Es el padre del 346.

## Done cuando

- Test: mismo estado dos veces = una sola fila de rastro; un uuid desconocido sale en `no_encontradas` sin error; una
  llamada anulada no se toca; un uuid de otro programa no cruza la frontera.
