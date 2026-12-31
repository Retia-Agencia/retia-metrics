---
id: 531
etapa: mcp
serves: "ADR 0119 punto 12 (sin texto libre guardado) · RFC 9700 §4.14.2 (detección de reúso del refresh) · restricciones.md (secretos) · hallazgos del brief del MCP del 9-dic"
depends: [383]
status: done  # 9-dic: PR #254, #257 y #261 mergeados; 0178, 0179 y 0180 aplicadas en producción
---

# 531 · OAuth y tokens endurecidos antes de que se conecte todo el equipo

## Por qué y qué se hace

| # | Hallazgo (9-dic) | Arreglo | ¿Migración? |
|---|---|---|---|
| A | La verificación de DNS del documento del cliente (CIMD) y el `fetch` son llamadas separadas (`lib/oauth/cimd.ts:83-87`): un DNS que cambia entre las dos (rebinding) podría apuntar el `fetch` a una dirección privada | El `fetch` se conecta a la dirección ya verificada (un `lookup` fijo en el agente HTTP) | No |
| B | Reusar un refresh viejo da `invalid_grant` pero no corta la conexión; solo el código reusado la corta (`lib/oauth/emision.ts:51-70`) | Guardar el hash del refresh anterior al rotar; si llega, se revoca la conexión entera (RFC 9700 §4.14.2) | Sí: una columna en `mcp_tokens` |
| C | El token personal del developer anterior al 383 no vence (`vence_en` nulo; `lib/mcp/token.ts:132`) | Fijarle `creado_en + 365 días` y exigir `vence_en` en todo token personal (`CHECK`) | Sí: dato y `CHECK` |
| D | La vista previa guarda los argumentos completos, notas incluidas, 90 días tras vencer (`lib/retencion/retencion.ts:15`), contra el ADR 0119 punto 12 | Bajar a 7 días tras vencer. El reintento de una confirmación ocurre dentro de los 10 minutos de la vista previa, y el rastro de lo aplicado vive en `change_log`; 7 días alcanzan para revisar una escritura dudosa de la semana | No |
| E | No hay forma de bloquear un cliente OAuth salvo SQL (`oauth_clientes.bloqueado_en` solo se lee) | Sin pantalla: es raro y de emergencia. Se documenta el procedimiento en `docs/operations.md` (bloquear el cliente y revocar sus conexiones) | No |

Las migraciones (B y C) se aplican con el ok de desarrollo, después del deploy del código (regla de migraciones en dos tiempos).

## Límites conocidos

- **El reúso se reconoce mientras el refresh rotado no habría vencido.** La retención borra cada fila de
  `oauth_refrescos_rotados` al pasar su `vence_en` (90 días desde que se emitió ese refresh). Si la persona legítima
  pasa más de eso sin usar su conexión y alguien que copió un refresh la sigue rotando, el refresh viejo que ella
  presente ya no está guardado: responde `invalid_grant` sin revocar. Alternativa no adoptada: podar las filas solo
  cuando la conexión muere (revocada o vencida), que guarda la historia entera de una conexión viva sin tope.

## Done cuando
- [x] A: test con un `lookup` que cambia de respuesta: el `fetch` usa la dirección verificada.
- [x] B: test: el refresh anterior revoca la conexión; el vigente rota como hoy (`tests/oauth-flujo.test.ts`). 9-dic, PR 257: todo refresh rotado queda en `oauth_refrescos_rotados` (0179, aplicada en producción), no solo el último; reusar cualquiera fuera de 30 s desde la última rotación revoca la conexión (test de doble rotación R1→R2→R3 y reúso de R1), dentro de la gracia responde `invalid_grant` sin revocar, y la retención poda los vencidos (`tests/retencion.test.ts`).
- [x] C: ningún token personal sin vencimiento en producción (consulta de solo lectura anotada aquí). 9-dic: consulta de solo lectura en producción, 0 tokens personales sin vence_en tras la 0178.
- [x] D: retención de 7 días con su test en `retencion`.
- [x] E: procedimiento en `docs/operations.md`.
- [x] **9-dic: #261 dejó de nombrarla; con ese deploy vivo se aplicó la 0180 en producción (0 filas con valor).** Borrar `mcp_tokens.refresh_anterior_hash` (0178, sin uso desde la 0179) en dos tiempos: primero el deploy que deja de nombrarla en el esquema, después el `DROP COLUMN` con el ok de desarrollo.
