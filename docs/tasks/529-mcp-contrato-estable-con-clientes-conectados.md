---
id: 529
etapa: mcp
serves: "docs/mcp.md §5 (receta «Cambiar la salida de una herramienta») · ADR 0119 puntos 11 y 12 · pedido de Mani del 9-dic: el MCP de todo el equipo no puede romperse con cada deploy"
depends: []
status: todo
---

# 529 · Un deploy no rompe a los clientes conectados, y la bitácora nunca tumba una respuesta

## Por qué
1. **Cada campo nuevo rompe a todos los chats abiertos.** Las salidas se publican con `.strict()` (`additionalProperties:false`).
   Claude valida contra el esquema que leyó al conectarse; un campo agregado en un deploy hace que rechace la respuesta hasta
   reconectar. Pasó el 8-dic con `resumen_del_hub` (#225). Con todo el equipo conectado, cada deploy de salida rompe a todos.
2. **La bitácora puede convertir un éxito en error.** El INSERT en `mcp_llamadas` va después de ejecutar y sin protección
   (`lib/mcp/servidor.ts:150`): si falla, la persona recibe un error de algo que sí corrió.
3. **Lote de más de 50:** responde el error genérico de validación, no «divídelo en tandas» (ADR 0119 punto 11).
4. **`mcp_llamadas.program_id` siempre nulo** (`servidor.ts:155`): no se puede medir el uso por programa.

## Decisiones
- **Publicar tolerante, validar estricto.** El `outputSchema` que ve el cliente permite propiedades adicionales; el servidor
  sigue validando con el esquema `.strict()` antes de responder (`servidor.ts:127-132`), así la deriva propia sigue fallando en el
  CI y en ejecución. Agregar un campo deja de ser un cambio que rompe; quitarlo o cambiar su tipo lo sigue siendo, y la receta de
  `docs/mcp.md` §5 lo exige anunciar. Alternativa descartada: emitir `notifications/tools/list_changed`; el servidor es sin
  estado (ADR 0119) y los clientes no la reciben en una petición que ya terminó.
- **Bitácora de mejor esfuerzo:** el INSERT va en `try/catch` y un fallo se registra con `console.error`; la respuesta no cambia.
  El rastro de negocio de un cambio vive en `change_log`, no aquí.
- **Lote:** el `.max(50)` lleva el mensaje «Máximo 50 por llamada: divídelo en tandas.».
- **`program_id`:** se llena cuando la herramienta resolvió un programa, si la resolución pasa por una función central; si exige
  tocar cada herramienta, queda anotado aquí y fuera de este ticket.

## Done cuando
- [ ] Ningún esquema publicado en `tools/list` tiene `additionalProperties:false`, y el servidor rechaza un campo no declarado
      (test).
- [ ] Un fallo del INSERT de la bitácora no cambia la respuesta (test).
- [ ] Un lote de 51 responde «divídelo en tandas» (test).
- [ ] `program_id` llenado o la razón anotada aquí.
- [ ] `docs/mcp.md` §5 actualizado: agregar un campo ya no exige reconectar; quitarlo sí.
