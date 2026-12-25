# Handoff: estado del CRM de Retia

> Se **reescribe** al cerrar cada sesión; no acumula entradas. Tope: 150 líneas. Lo cerrado vive en su ticket, su ADR o el commit.
> Lo anterior al 9-dic-2026: [`docs/_archivo/handoff-memoria-2026.md`](../_archivo/handoff-memoria-2026.md).

## Prompt para la próxima sesión

```
Seguimos con el CRM de Retia. Lee AGENTS.md y docs/agents/handoff.md. El foco es media; pushes y MCP
están en pausa. Sigue lo que diga "Frentes abiertos". Cada PR se une con el sí de Mani y el CI verde en su último commit; una
pantalla de media, además, la ve Daniel Tovar antes. Una sola migración en vuelo a la vez.
Código por PR; solo docs, directo a main. Ningún test corre en local. Commits con archivos nombrados. Al cerrar, reescribe este handoff.
```

Para media: `Lee AGENTS.md y docs/media/plan-de-ataque.md: ahí está tu carril, tu turno y su prompt. Espacios, tipos, reparto y ritmo
son datos, nunca constantes (norte §4). Nada se vuelve a investigar: docs/media/fuentes.md.`

Para encender los pushes (571 a 573, cuando gerencia haya respondido): `Lee AGENTS.md, la fila "Pushes al lead" y
docs/pushes/plan.md entero. Orden: 571 → 572; el 573 (repo de Juanito) va a la vez que el 572 y se enciende de último. Solo
Comunicarte. No se envía nada a un lead real: las pruebas van a números autorizados.`

## Pushes y MCP: en main y en pausa (24-dic)

Entraron a `main` el 570 (partes 1 a 3, #397, #399 y #401) y el 547 (tandas B a F, #398, #400, #402, #403 y #404). Producción va hasta la 0213.
Mani pidió no abrir nada más de estos dos frentes («enfoquémonos en media», «únelos, pero no hagas más»). Para retomar:

- **Falta probar** con Kapso, Meta y Calendly reales: hasta hoy todo fue con respuestas falsas.
- **Los pushes no envían nada todavía:** el envío a su hora (571), la respuesta del lead (572) y el retiro de Juanito (573) están sin empezar.
- **Para encenderlos, de Mani:** un número de prueba en Kapso, autorizar el texto de consentimiento de WhatsApp en Typeform y subir el bucket
  `comprobantes` a 16 MB con `video/mp4`. **De gerencia:** el nombre visible del número y quién le paga a Meta.
- **Del 547 falta la tanda G:** armar los pushes desde Claude.
- **Decisiones abiertas:** si un closer puede crear enlaces de pago (hoy la acción del servidor lo deja; se recomienda solo gerencia) y si el botón
  de prueba de Meta CAPI se queda, porque Meta cuenta esa prueba como un evento real.
- **Límites conocidos:** `scripts/cargar-enlaces-pago.ts` crea sin SKU y falla si esa oferta ya tiene uno vivo; configurar el reparto de Calendly
  recorre los eventos de toda la organización y no se midió contra el tope de 60 s.

## PR abiertos

| PR | Qué es | Qué espera |
|---|---|---|
| [#405](https://github.com/Retia-Agencia/retia-metrics/pull/405) | Media › Parrilla › Espacios y normas (334) | Que la vea Daniel Tovar y el sí de Mani. **Antes de unirlo, la 0214 y la 0215 en producción** |
| [#406](https://github.com/Retia-Agencia/retia-metrics/pull/406) | La parrilla por semana y mes, y «Para publicar hoy» en Inicio (326, 581) | Va después del #405: cambiar su base a `main` y esperar el CI |
| [#323](https://github.com/Retia-Agencia/retia-metrics/pull/323) y [#373](https://github.com/Retia-Agencia/retia-metrics/pull/373) | Dependencias: Vercel Functions 4 y herramientas de desarrollo | El sí de Mani |

**Para unir la parrilla, en este orden:** la 0214 sola, luego la 0215, #405, #406 y borrar `t326-parrilla`. Sin la 0214, el código nuevo tumba todo
Media. `drizzle-kit migrate` corre juntas las pendientes: para separarlas, una copia de `drizzle/` con el journal hasta la 0214 y otra
config. En local la 0215 tarda 0,1 s; en producción no se ha medido. Después, media carga las normas y quién lleva a cada creador.

Alejandro queda por fuera desde el 24-dic y Mani toma lo suyo. Se le preguntó si tenía algo sin subir y no mencionó nada. Los PR 375 y 376 están cerrados. La rama del 376 se conserva:
guarda el PDF de muestra del 585.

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
| Media, el ciclo completo | [plan de ataque](../media/plan-de-ataque.md), [norte](../media/norte.md) y [fuentes](../media/fuentes.md) | En main: el piso común, la pieza y sus estados (333), repartir y aprobar (580), grabaciones, crudos y el rol audiovisual (579), la salud de edición en Media › Inicio (581), y del 334 las tablas de normas y la cuenta de espacios por día (#383). Construido y sin unir: la pantalla del 334, el 326 y la salud de publicación (#405 y #406). Sigue: dónde cambiar las tres reglas de la parrilla, y el cockpit (584, 325, 324 con 323, 327). Antes del 325, la decisión D3 del plan |
| Limpieza del repo | [índice de la auditoría](../auditoria-2026-12-09/00-indice.md) | Los scripts de una sola vez (S-12) salieron el 24-dic (#394). Sigue el paso 14, sin tocar media ni `lib/sheets`. Antes del 12, leer "Cómo se cerraron los pasos 8, 9 y 10" (aviso sobre Drive); el 13 va de último |
| Decisiones | [`05-decisiones.md`](../auditoria-2026-12-09/05-decisiones.md) | Todas respondidas el 9-dic |
| Tickets | [`docs/tasks/README.md`](../tasks/README.md) | El estado está en cada archivo |
| Gráficas del Hub | [plan](../graficas/plan.md), tickets [576](../_archivo/tasks/576-graficas-entrada-citas-y-deals.md) y [577](../_archivo/tasks/577-graficas-plata-y-closers.md) | Las cuatro olas en main, aprobadas por Mani el 17-dic (#363, #364) y cuadradas con producción en solo lectura. Queda: el uso a los 30 días (criterio 4 del plan); lo mide Mani en la segunda semana de enero, antes de salir, y decide retirar o justificar. Las preguntas del grupo de cierre quedaron cerradas el 17-dic (#366, ADR 0162) |
| Pushes al lead | [plan](../pushes/plan.md), tickets [570](../tasks/570-pushes-numero-y-plantillas.md) a [573](../tasks/573-juanito-avisa-y-suelta-los-pushes.md) | El 570 está en main; nada se envía todavía. La conexión con Kapso se hizo con su documentación y un Kapso falso: falta probarla con un número real. Antes de usarla: el bucket `comprobantes` de Supabase admite 16 MB y `video/mp4` (a mano), y el formulario de entrada pide permiso para escribir por WhatsApp. Para encender faltan: nombre visible del número, pushes confirmados por gerencia, correo de cada closer para Kapso, quién paga los mensajes y quién recibe este frente cuando salga Mani |
| MCP tan libre como la base | [547](../tasks/547-configuracion-por-el-mcp.md), [538](../tasks/538-el-mcp-tan-libre-como-la-base.md) y [ADR 0119](../adr/0119-el-mcp-del-crm.md) | Del 547, las tandas A a F están en main; falta la G (pushes). Lo que se queda en la app: escribir secretos y la prueba de Meta CAPI. El barrido final del [554](../_archivo/tasks/554-barrido-del-mcp-antes-del-onboarding.md) no se repite |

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

## Banco de pruebas local de media

Base `retia_media_recorrido` en el mismo Docker, con la 0214 y la 0215 y datos inventados: `npm run dev:local` desde el worktree de la
rama, con `LOCAL_DATABASE_URL` hacia ella y el usuario `media@retia.local`. Se borra cuando el #406 esté en main.

## Banco de pruebas local del MCP

Postgres local en Docker (`retia-metrics-db-local`, puerto 54329), base `retia_local` migrada a main. Por rama: clonar la base
(`CREATE DATABASE x TEMPLATE retia_local`), un worktree con `node_modules` copiado con `cp -cR` y un `.env.local` solo local (nunca
el del repo, que tiene secretos reales). Tokens del MCP por usuario sembrado: crear una fila en `mcp_tokens` con el hash del token.
`mcp_lectura_login` necesita `ALTER ROLE ... LOGIN PASSWORD` local para `consultar_datos`.

## Sueltos sin ticket

- `A-195`, `A-196` y `A-197` en [`docs/anotaciones.md`](../anotaciones.md).
- «Tuvieron show» de Pauta no marca "parcial" (`lib/pauta/cifras-del-embudo-comercial.ts`).
- «Registrar contacto» sin nota no hace nada ni avisa.
- Si la sesión vence con un formulario abierto, guardar lleva a la pantalla de error y se pierde lo escrito (24-dic, visto en Media): el
  proxy manda la petición a `/login`.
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
