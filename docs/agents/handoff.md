# Handoff: estado del CRM de Retia

> Se **reescribe** al cerrar cada sesión; no acumula entradas. Tope: 150 líneas. Lo cerrado vive en su ticket, su ADR o el commit.
> Lo anterior al 9-dic-2026: [`docs/_archivo/handoff-memoria-2026.md`](../_archivo/handoff-memoria-2026.md).

## Prompt para la próxima sesión

```
Seguimos con el CRM de Retia. Lee AGENTS.md, docs/agents/handoff.md y docs/auditoria-2026-12-09/00-indice.md (sección "Orden único").
Los pasos 1 a 11 de la limpieza están en main. Siguen los scripts de una sola vez (S-12, ya aprobados) y después el paso 14, sin
tocar media ni lib/sheets. El 12 espera sus fechas y el 13 va de último.
Código por PR con CI verde; solo docs, directo a main. Ningún test corre en local.
Commits con archivos nombrados. Al cerrar, marca el paso en el índice y reescribe este handoff.
```

Para el frente del MCP (onboarding de los empleados al MCP; meta: edge cases probados, sin huecos de lógica ni de eficiencia):

```
/implement cerrar el MCP para el onboarding. Lee AGENTS.md, docs/agents/handoff.md (fila "MCP"), el ticket 554 y el ADR 0119.
No reabras decisiones ya tomadas. Primero los PR abiertos de la fila MCP, en el orden que dice; cada uno con CI verde en su
último commit antes de mergear, y los que tocan dinero o seguridad con un revisor nuevo antes. Después el grupo F del 554,
el barrido completo otra vez sobre main y los tickets 544, 546 y 547. Todo cambio se prueba con llamadas reales al MCP local.
Las migraciones las genera y aplica la sesión principal, con el SQL leído y el ok de Mani. Ningún test corre en local.
```

## Contexto que no está en el código

- **Mani sale de Retia.** La entrega es a más tardar la segunda semana de enero de 2027.
- **Al salir Mani:** revocar su token personal del MCP y sus conexiones OAuth en Ajustes › Usuarios.
- **Michael ya salió:** media va directo con su equipo y el visto bueno de Daniel Tovar.
  Su usuario se desactivó el 9-dic. Sus 2 deals ganados quedan a su nombre como histórico (Mani): la venta y la comisión son de
  quien vendió. Uno tiene saldo vencido y nadie que lo cobre (`91bc479b`, Comunícate con Confianza).
- **Desactivar a alguien solo le cierra la entrada:** sus deals abiertos siguen a su nombre, nadie recibe el aviso y no aparecen
  como «sin dueño». No hay traspaso. Mani lo dejó para después (9-dic): que Desactivar
  pida destino por programa para los deals abiertos (otra persona o sin dueño) y liste las citas futuras; el cobro de ventas con
  saldo va en una segunda entrega. Hacerlo antes de que salga un closer con deals abiertos.
- Los recorridos con cuentas ajenas no se hacen: se usa `dev:local` con el usuario sembrado del mismo rol.
- La alerta de Health de Comunícate con Confianza se deja sonar (Mani, 8-dic).
- **Cerrado, no volver a preguntar:** TRM del 3 y 8-sep (cargada, `tasas_cambio` empieza el 27-ago), `test:humo` (Mani decidió no correrlo)
  y el aviso a Daniel Tovar sobre los meses cerrados (456) y la comparación del ROAS.

- **«Opera como closer» (ADR 0154, 9-dic):** revisado para todos los roles, con su tabla en el ADR. Juanjo Gaitán es Customer Success
  con la marca: entra por Students y el nombre abre la persona. Los avisos de pendientes por WhatsApp salen también para quien
  tiene la marca; Alejo y Dani la tienen pero sin número en Ajustes › Usuarios, así que no les llegan.

- **Filtros del Hub y de las listas (ADR 0155 y 0156, 10-dic):** el Hub abre sin cohorte, los filtros aceptan varias y la fecha de
  Calls es el día de la cita. Citas, realizadas, ventas y caja cuadraron con la base del 1-nov al 9-dic en los tres programas.
- **Datos por corregir, no cálculos (10-dic):** hay muchas citas pasadas sin resultado; hasta que las closers las marquen, las
  realizadas salen cortas. Queda un posible abono doble en Comunicarte, que confirma quien lo registró.

## Frentes abiertos

| Frente | Dónde está | Qué sigue |
|---|---|---|
| Limpieza del repo | [índice de la auditoría](../auditoria-2026-12-09/00-indice.md) | S-12 y luego el paso 14. Antes del 12, leer "Cómo se cerraron los pasos 8, 9 y 10" (aviso sobre Drive) |
| Scripts de una sola vez (S-12) | [frente 2](../auditoria-2026-12-09/02-alcance-y-redundancia.md) y `docs/operations.md` §13 | Mani aprobó borrarlos el 9-dic. De los 13, `cuadre-del-hub` y `cargar-enlaces-pago` siguen en uso y se quedan. Los otros 11 salen por PR, cada uno que escribió en producción con evidencia de que corrió y su fila |
| Decisiones | [`05-decisiones.md`](../auditoria-2026-12-09/05-decisiones.md) | Todas respondidas el 9-dic |
| Tickets | [`docs/tasks/README.md`](../tasks/README.md) | El estado está en cada archivo |
| MCP tan libre como la base | [ticket 538](../tasks/538-el-mcp-tan-libre-como-la-base.md), [554](../tasks/554-barrido-del-mcp-antes-del-onboarding.md) y [ADR 0119](../adr/0119-el-mcp-del-crm.md) | En main (13-dic): #315, #312, #313, #317, **#319** (filtros 554-D) y **#318** (enlaces y XSS 554-C). #319 y #318 entraron con CI verde y probados en vivo, **pero su revisión se cortó a mitad: revisarlos en main** (ver «Revisar lo que entró sin revisión»). Abiertos, los tres en conflicto con main y con CI verde en su último commit: **#314** (552 deals y abonos, Must fix de cortesía ya arreglado, revisión cortada), **#316** (554-E comisión, diseño corregido: el % se suelta solo al anular o deshacer el abono que abrió la venta, revisión cortada; choca con #314 en `lib/deals/abonos.ts` y `lib/deshacer/anulacion.ts`) y **#320** (543 lotes, con Must fix abiertos de la ronda 2, abajo). Pendientes del 554: grupo F (14-16) y `lib/meta-capi/enviar.ts` (purchase de venta deshecha). Después 544, 546 y 547 |

## Con fecha

| Cuándo | Qué | Fuente |
|---|---|---|
| Pendiente | Medir 24 h de consultas idénticas en producción desde `fb0d9c60` y arrancar la fase 2 | ticket 526 |
| Tras el deploy de #306 | `duracion_ms` de `resumen_del_hub` y `pauta_roas` en `mcp_llamadas`; con eso se cierra el 550 | ticket 550 |
| 16-dic | p95 de `resumen_del_hub` en producción (tarea programada `medir-p95-528`) | ticket 528 |
| 17-dic | Leer las causas de una semana en `mcp_llamadas.codigo_error` y corregir las tres primeras de cada herramienta | ticket 541, paso 2 |
| 19-dic | Fecha límite del levantamiento de media; si no ocurrió, se vuelve a decidir el cockpit | ticket 336, decisión 2 |
| 23-dic | Medir `leida_en` de las novedades de Calendly y evaluar qué se marca y por qué canal | decisión 5 |
| 24-dic | Medir si `consultar_hechos` y `consultar_metrica` fallan en menos del 5 % de las llamadas | ticket 541 |
| Diciembre | Mani apaga a mano las pestañas de gestión de las hojas | ticket 082 |
| Sin fecha | Mani pregunta al equipo qué quiere ver en Recursos | decisión 7 |
| Enero | Entrega del CRM | |

## Revisar lo que entró sin revisión y lo abierto (13-dic)

Mani pidió mergear lo que estuviera verde y cerrar; las revisiones se detuvieron antes de reportar.

- **#319 (en main):** revisar que ningún filtro siga dando 0 en silencio, que la lista de opciones de un error no muestre a una closer lo que no ve en la app, y que no haya consultas de más. Visto en vivo: `consultar_metrica` con `closer` en `caja` y el nombre «maria» es ambiguo entre el usuario y la clave histórica.
- **#318 (en main):** revisión de seguridad pendiente: rutas de pintado que no pasen por `hrefSeguro` (`window.open`, exportes CSV/Excel con `=`, mensajes de WhatsApp o correo con el enlace) y escrituras que no pasen por `esquemaUrlHttps` (el webhook de Calendly no pasa; se cubre al pintar). Fuera de alcance, sin tocar: `programs.web_url`, `calendly_url` y `memberships.calendly_event_type` aceptan cualquier esquema.
- **#320, Must fix de la ronda 2 (sin arreglar):** (1) `seleccion` no puede alimentar acciones con argumentos anidados (`mover_etapa`): `serializar` de `lib/queries/mcp-lectura/consultar.ts` devuelve arrays como texto; parsear con `JSON.parse` las llaves que el esquema declara objeto o array. (2) `quitar_linea` y `descartar_llamada_suelta` anulan y van con `EN_LOTE` en vez de `EN_LOTE_NOMBRANDO_CADA_FILA`. Should fix: `guardar_objetivo`/`quitar_objetivo` rechazan como repetido un lote de varias métricas de la misma cohorte; `cuandoUsarla` de deshacer dice «por esta conexión» y no es así; `CAMPO_DE_LA_ACCION` repite `ETIQUETA_AL_DESHACER`. El worktree `543-lotes` tiene cambios a medias de ese arreglo, sin commitear: revisarlos o descartarlos. Después, ronda 3 de revisión (la última).
- **#314 y #316:** traer main, CI verde y revisión con un revisor nuevo (dinero y permisos). En #316, el test viejo «salir de venta y volver» (`tests/comision.test.ts`) pasa porque escribe `anulado_en` directo; decidir si se reescribe por la ruta real.
- **Fuera de alcance, vistos al probar:** reasignar un deal a la misma dueña cuenta como aplicable; deshacer agendado → atendido deja la llamada Realizada; volver a anular un abono anulado dice «Esto ya se deshizo»; la línea de una cortesía conserva su valor con el deal en 0.

## Banco de pruebas local del MCP

Postgres local en Docker (`retia-metrics-db-local`, puerto 54329), base `retia_local` migrada a main. Por rama: clonar la base
(`CREATE DATABASE x TEMPLATE retia_local`), un worktree con `node_modules` copiado con `cp -cR` y un `.env.local` solo local (nunca
el del repo, que tiene secretos reales). Tokens del MCP por usuario sembrado: crear una fila en `mcp_tokens` con el hash del token.
`mcp_lectura_login` necesita `ALTER ROLE ... LOGIN PASSWORD` local para `consultar_datos`.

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
- Si main ya usó el número de una migración de la rama, se renumera a la siguiente libre (journal y snapshot) antes de mergear;
  si ya corrió en producción con el número viejo, tiene que ser idempotente, porque vuelve a correr con el nuevo (pasó con la 0186).
- Codex revisa los cambios no triviales en segundo plano y nunca bloquea.
- Después de un cambio de esquema en el MCP, los clientes abiertos se reconectan una vez (`docs/mcp.md` §5).
- El índice de la auditoría, este archivo y `docs/tasks/README.md` los escribe una sola sesión a la vez.
