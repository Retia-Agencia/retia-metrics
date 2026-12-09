# Handoff: estado del CRM de Retia

> Se **reescribe** al cerrar cada sesión; no acumula entradas. Tope: 150 líneas. Lo cerrado vive en su ticket, su ADR o el commit.
> Lo anterior al 9-dic-2026: [`docs/_archivo/handoff-memoria-2026.md`](../_archivo/handoff-memoria-2026.md).

## Prompt para la próxima sesión

```
Seguimos con el CRM de Retia. Lee AGENTS.md, docs/agents/handoff.md y docs/auditoria-2026-12-09/00-indice.md (sección "Orden único").
Los pasos 1 a 7 de la limpieza están en main. Sigue el paso 8 (identidad del lead fuera de lib/sheets); el 9 y el 10 pueden ir a la vez.
Código por PR con CI verde; solo docs, directo a main. Ningún test corre en local.
Commits con archivos nombrados. Al cerrar, marca el paso en el índice y reescribe este handoff.
```

## Contexto que no está en el código

- **Mani sale de Retia.** La entrega es a más tardar la segunda semana de enero de 2027.
- **Al salir Mani:** revocar su token personal del MCP y sus conexiones OAuth en Ajustes › Usuarios.
- **Michael ya salió:** media va directo con su equipo y el visto bueno de Daniel Tovar.
- Los recorridos con cuentas ajenas no se hacen: se usa `dev:local` con el usuario sembrado del mismo rol.
- La alerta de Health de Comunícate con Confianza se deja sonar (Mani, 8-dic).
- **Cerrado, no volver a preguntar:** TRM del 3 y 8-sep (cargada, `tasas_cambio` empieza el 27-ago), `test:humo` (Mani decidió no correrlo)
  y el aviso a Daniel Tovar sobre los meses cerrados (456) y la comparación del ROAS.

- **«Opera como closer» (ADR 0154, 9-dic):** revisado para todos los roles, con su tabla en el ADR. Juanjo Gaitán es Customer Success
  con la marca: entra por Students y el nombre abre la persona. No recibe los avisos de pendientes por WhatsApp (solo salen
  para el rol closer); decidirlo es de Mani.

## Frentes abiertos

| Frente | Dónde está | Qué sigue |
|---|---|---|
| Limpieza del repo | [índice de la auditoría](../auditoria-2026-12-09/00-indice.md) | Paso 8 primero: el retiro de Sheets (paso 12) depende de él. El 9 y el 10 pueden ir a la vez; después el 11 |
| Scripts de una sola vez (S-12) | [frente 2](../auditoria-2026-12-09/02-alcance-y-redundancia.md) y `docs/operations.md` §13 | Mani aprobó borrarlos el 9-dic. De los 13, `cuadre-del-hub` y `cargar-enlaces-pago` siguen en uso y se quedan. Los otros 11 salen por PR, cada uno que escribió en producción con evidencia de que corrió y su fila |
| Decisiones | [`05-decisiones.md`](../auditoria-2026-12-09/05-decisiones.md) | Todas respondidas el 9-dic |
| Tickets | [`docs/tasks/README.md`](../tasks/README.md) | 32 abiertos; el estado está en cada archivo |

## Con fecha

| Cuándo | Qué | Fuente |
|---|---|---|
| Pendiente | Medir 24 h de consultas idénticas en producción desde `fb0d9c60` y arrancar la fase 2 | ticket 526 |
| 16-dic | p95 de `resumen_del_hub` en producción (tarea programada `medir-p95-528`) | ticket 528 |
| 19-dic | Fecha límite del levantamiento de media; si no ocurrió, se vuelve a decidir el cockpit | ticket 336, decisión 2 |
| 23-dic | Medir `leida_en` de las novedades de Calendly y evaluar qué se marca y por qué canal | decisión 5 |
| Diciembre | Mani apaga a mano las pestañas de gestión de las hojas | ticket 082 |
| Sin fecha | Mani pregunta al equipo qué quiere ver en Recursos | decisión 7 |
| Con el deploy del #276 vivo | Aplicar la migración 0182 (`DROP` de `confirmada_en` y `roas_real`); ok de Mani el 9-dic | ADR 0126, enmienda |
| Enero | Entrega del CRM | |

## Sueltos sin ticket

- `A-195`, `A-196` y `A-197` en [`docs/anotaciones.md`](../anotaciones.md).
- «Tuvieron show» de Pauta no marca "parcial" (`lib/pauta/cifras-del-embudo-comercial.ts`).
- «Registrar contacto» sin nota no hace nada ni avisa.
- Un programa ajeno muestra la pantalla de 404 pero responde HTTP 200.
- `docs/pruebas-operacion-comercial.md` está desactualizado.

Salen de las entradas del 8 y 9-dic; antes de arreglar uno, reproducirlo.

## Reglas de trabajo que se olvidan

- Las migraciones las genera y aplica la sesión principal, con el SQL leído y el ok de Mani. Borrar una columna va en dos tiempos:
  primero el código vivo en producción, después el `DROP`.
- La sesión padre mergea solo con el CI verde **del último commit** del PR.
- Codex revisa los cambios no triviales en segundo plano y nunca bloquea.
- Después de un cambio de esquema en el MCP, los clientes abiertos se reconectan una vez (`docs/mcp.md` §5).
- El índice de la auditoría, este archivo y `docs/tasks/README.md` los escribe una sola sesión a la vez.
