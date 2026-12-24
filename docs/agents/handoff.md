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
/implement el ticket 547 del MCP. Lee AGENTS.md, docs/agents/handoff.md (fila "MCP") y el ADR 0119. El
barrido del 554 está cerrado (docs/_archivo/tasks/554-…): no lo repitas. Cada PR con CI verde en su último commit antes de
mergear, y los que tocan dinero o permisos con un revisor nuevo antes. Todo cambio se prueba con llamadas reales al MCP local.
Las migraciones las genera y aplica la sesión principal, con el SQL leído y el ok de Mani. Ningún test corre en local.
```

Para media (el ciclo completo y el cockpit adentro; pedido por Daniel Tovar el 24-dic):

```
Media va en dos carriles, Mani y Alejandro a la vez. Lee AGENTS.md y docs/media/plan-de-ataque.md: ahí está tu carril, tu turno y su
prompt. Espacios, tipos, reparto y ritmo son datos, nunca constantes (norte §4). Nada se vuelve a investigar: docs/media/fuentes.md.
```

Para los pushes al lead por WhatsApp oficial (aprobado el 15-dic, sin construir):

```
/implement el ticket 570 de los pushes. Lee AGENTS.md, docs/agents/handoff.md (fila "Pushes al lead") y docs/pushes/plan.md entero.
Orden: 570 → 571 → 572; el 573 (repo de Juanito) va a la vez que el 572 y se enciende de último. Solo Comunicarte. Los pushes son
datos que crea gerencia: ningún texto, hora ni archivo va en el código. Antes de construir, comprueba los supuestos del plan.
Los números no se tocan ni se envía nada a un lead real: las pruebas van a números autorizados.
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
| Media, el ciclo completo | [plan de ataque](../media/plan-de-ataque.md), [norte](../media/norte.md) y [fuentes](../media/fuentes.md) | Piso común en [#387](https://github.com/Retia-Agencia/retia-metrics/pull/387): en main y con 0201 y 0202 aplicadas (24-dic); Alejandro ya puede arrancar las tablas del 334. La pantalla de piezas y sus estados está en main ([#390](https://github.com/Retia-Agencia/retia-metrics/pull/390), 24-dic). El 580 (repartir, entregar y aprobar) está en main y desplegado ([#393](https://github.com/Retia-Agencia/retia-metrics/pull/393), 24-dic): ya se puede crear al primer editor. En el carril A sigue el 579. Las tablas de normas del 334 (0205 y 0206) están aplicadas y en main ([#392](https://github.com/Retia-Agencia/retia-metrics/pull/392)). No hay migración en vuelo; la próxima es la 0207. El #386 espera en borrador a la pantalla del 581. Los PR 375 y 376 de Alejandro chocan con main: del 376 ya se pasó lo vigente, el 375 se rehace dentro del 326 |
| Limpieza del repo | [índice de la auditoría](../auditoria-2026-12-09/00-indice.md) | S-12 y luego el paso 14. Antes del 12, leer "Cómo se cerraron los pasos 8, 9 y 10" (aviso sobre Drive) |
| Scripts de una sola vez (S-12) | [frente 2](../auditoria-2026-12-09/02-alcance-y-redundancia.md) y `docs/operations.md` §13 | Mani aprobó borrarlos el 9-dic. De los 13, `cuadre-del-hub` y `cargar-enlaces-pago` siguen en uso y se quedan. Los otros 11 salen por PR, cada uno que escribió en producción con evidencia de que corrió y su fila |
| Decisiones | [`05-decisiones.md`](../auditoria-2026-12-09/05-decisiones.md) | Todas respondidas el 9-dic |
| Tickets | [`docs/tasks/README.md`](../tasks/README.md) | El estado está en cada archivo |
| Gráficas del Hub | [plan](../graficas/plan.md), tickets [576](../_archivo/tasks/576-graficas-entrada-citas-y-deals.md) y [577](../_archivo/tasks/577-graficas-plata-y-closers.md) | Las cuatro olas en main, aprobadas por Mani el 17-dic (#363, #364) y cuadradas con producción en solo lectura. Queda: el uso a los 30 días (criterio 4 del plan); lo mide Mani en la segunda semana de enero, antes de salir, y decide retirar o justificar. Las preguntas del grupo de cierre quedaron cerradas el 17-dic (#366, ADR 0162) |
| Pushes al lead | [plan](../pushes/plan.md), tickets [570](../tasks/570-pushes-numero-y-plantillas.md) a [573](../tasks/573-juanito-avisa-y-suelta-los-pushes.md) | Empezar por el 570, que no espera a gerencia. Para encender faltan: pushes confirmados por gerencia, correo de cada closer para Kapso, quién paga el Meta de cada creador y quién recibe este frente cuando salga Mani |
| MCP tan libre como la base | [ticket 538](../tasks/538-el-mcp-tan-libre-como-la-base.md), [554 cerrado](../_archivo/tasks/554-barrido-del-mcp-antes-del-onboarding.md) y [ADR 0119](../adr/0119-el-mcp-del-crm.md) | Listo para el onboarding (14-dic): #314, #316, #320, #325 y #327 en main con revisión y CI verde; 0190 y 0191 aplicadas en producción. El barrido final sobre `88b1f109` no dejó errores internos con ningún rol. Sigue el 547; el 546 se cerró el 19-dic y el 544 se descartó el 20-dic (el setter de la cita no se corrige). El 543 se cerró el 19-dic con las dos mediciones en el banco local. El 552 está cerrado (19-dic) |

## Con fecha

| Cuándo | Qué | Fuente |
|---|---|---|
| Sin fecha | Fase 1 medida el 19-dic (24 h sin idénticas); arrancar la fase 2: tope y medidor comparables, cada ruta bajo su tope | ticket 526 |
| Tras el deploy de #306 | `duracion_ms` de `resumen_del_hub` y `pauta_roas` en `mcp_llamadas`; con eso se cierra el 550 | ticket 550 |
| 16-dic | p95 de `resumen_del_hub` en producción (tarea programada `medir-p95-528`) | ticket 528 |
| Primera semana de enero | Llamada con Majo y Dani para cerrar las preguntas de media; el 333 puede arrancar sin ella | ticket 336, `docs/media/norte.md` |
| 23-dic | Medir `leida_en` de las novedades de Calendly y evaluar qué se marca y por qué canal | decisión 5 |
| 24-dic | Medida de los 10 días del onboarding del MCP en `mcp_llamadas`; las filas de datos 16 a 31 siguen sin dueño ni fecha | ticket 555 |
| 24-dic | Medir si `consultar_hechos` y `consultar_metrica` fallan en menos del 5 % de las llamadas (paso 2 en main, #369, 19-dic) | ticket 541 |
| Sin fecha | Alejo confirma una semana de cierres de las 7:30 (salen 7 de 7 días); ver en la base de Juanito el primer aviso de agenda nueva | tickets 509 y 553 |
| Diciembre | Mani apaga a mano las pestañas de gestión de las hojas | ticket 082 |
| Sin fecha | Mani pregunta al equipo qué quiere ver en Recursos | decisión 7 |
| 10-ene | Uso a 30 días del aviso de agenda nueva | ticket 553 |
| 12-ene | Uso a 30 días de lo que agregó el 551 (`mcp_llamadas` no distingue la variante: decidir cómo medirlo) | ticket 551 |
| Enero | Entrega del CRM | |

## Vistos al probar el MCP, sin ticket (14-dic)

- Reasignar un deal a la misma dueña cuenta como aplicable; volver a anular un abono anulado dice «Esto ya se deshizo»; la línea de una cortesía conserva su valor con el deal en 0.
- Deshacer `marcar_show` devuelve la llamada a agendada pero el deal sigue en Atendido (el sistema movió la etapa).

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

## Al probar gráficas en el navegador

- Con el panel oculto las gráficas se quedan en gris: el navegador no pinta cuadros. Basta un hover o abrir el panel; no es un error.
- Dos `dev:local` a la vez se sacan la sesión, porque comparten las cookies de `localhost`. El segundo va en otro puerto y por un
  subdominio: `npm run dev:local -- -p 3576` y `http://otro.localhost:3576`.

## Reglas de trabajo que se olvidan

- Las migraciones las genera y aplica la sesión principal, con el SQL leído y el ok de Mani. Borrar una columna va en dos tiempos:
  primero el código vivo en producción, después el `DROP`.
- La sesión padre mergea solo con el CI verde **del último commit** del PR.
- Si main ya usó el número de una migración de la rama, se renumera a la siguiente libre (journal y snapshot) antes de mergear;
  si ya corrió en producción con el número viejo, tiene que ser idempotente, porque vuelve a correr con el nuevo (pasó con la 0186).
- Codex revisa los cambios no triviales en segundo plano y nunca bloquea.
- Después de un cambio de esquema en el MCP, los clientes abiertos se reconectan una vez (`docs/mcp.md` §5).
- El índice de la auditoría, este archivo y `docs/tasks/README.md` los escribe una sola sesión a la vez.
