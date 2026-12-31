---
id: 536
etapa: mcp
serves: "desarrollo, 9-dic: que un cambio de salida del MCP no obligue a todo el equipo a reconectar · docs/mcp.md §5 · sigue al 529"
depends: [529]
status: done  # 9-dic: PR #269 mergeado; los clientes conectados antes del deploy reconectan una vez
---

# 536 · El esquema publicado del MCP solo describe; el servidor es el que valida

## Por qué
El cliente valida cada respuesta contra el `outputSchema` que leyó al conectarse y el servidor no le avisa de cambios
(ADR 0119, sin estado). El 529 quitó `additionalProperties:false` del esquema publicado y agregar un campo dejó de romper.
Siguen rompiendo a los chats abiertos (docs/mcp.md §5): quitar o renombrar un campo, agregar un valor a un enum o literal,
volver un campo nulo u opcional y apretar una restricción. Pasó el 9-dic con el 534 (`cohorte_de_destino`) y el 535 tuvo que
conservar `es_la_activa_sugerida` como literal `false` para no repetirlo.

## Decisión
**Publicar la forma, validar estricto en el servidor.** `esquemaPublicado` (`lib/mcp/esquema-publicado.ts`) publica, a todo
nivel de la salida, solo forma, tipos y descripciones:
- sin `required` (un campo quitado o vuelto opcional ya no rompe);
- sin `enum` ni `const`: sus valores pasan a la descripción como «Valores conocidos: …» (un valor nuevo ya no rompe);
- todo tipo admite `null` (volver nulo un campo ya no rompe);
- sin restricciones de valor (`pattern`, `format`, `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`,
  `minLength`, `maxLength`, `minItems`, `maxItems`, `uniqueItems`, `multipleOf`);
- se mantiene sin `additionalProperties:false` (529).
La validación estricta no cambia: `servidor.ts` corre `herramienta.salida.safeParse` y la deriva propia sigue fallando en el
CI y en ejecución. La entrada (`inputSchema`) no se toca: ahí el cliente necesita los requeridos y los valores válidos.

Lo único que sigue rompiendo a un cliente abierto es cambiarle el tipo a un campo existente (texto a número, objeto a
lista). La regla para eso: campo nuevo con otro nombre, y el viejo se conserva.

Costo aceptado: el cliente ya no sabe de antemano qué campos vienen siempre ni sus valores posibles salvo por la descripción.
Alternativas descartadas: `notifications/tools/list_changed` (servidor sin estado, 529); conservar cada campo quitado para
siempre (acumula basura en cada salida); revocar tokens en cada deploy (obliga a todos a repetir el OAuth).

## Done cuando
- [x] Test de `tools/list`: ningún esquema de salida tiene `additionalProperties:false`, `required`, `enum`, `const` ni
      restricciones de valor, y todo nodo con `type` admite `null`. Un enum conserva sus valores en la descripción.
- [x] docs/mcp.md §5 dice qué sigue rompiendo (solo el cambio de tipo) y la regla del campo nuevo.
- [x] En main con CI verde y revisión de Codex (PR #269, 7ec8d83e). La adversarial halló que las tuplas fijas seguían
      publicando `items:false`; también se quitan `additionalItems`, `unevaluatedItems` y `unevaluatedProperties` en
      `false`. Excepción del SDK: la raíz de una salida objeto se publica `type:"object"` (con null la envolvería en
      `{result}`). Los clientes reconectan una sola vez después del deploy.
