# Handoff: estado del CRM de Retia

> Se **reescribe** al cerrar cada sesión; no acumula entradas. Tope: 150 líneas. Lo cerrado vive en su ticket, su ADR o el commit.
> Lo anterior al 9-dic-2026: [`docs/_archivo/handoff-memoria-2026.md`](../_archivo/handoff-memoria-2026.md).

## Prompt para la próxima sesión

```
Seguimos con el CRM de Retia. Lee AGENTS.md y docs/agents/handoff.md. El foco es media; pushes y MCP
están en pausa. Sigue lo que diga "Frentes abiertos". Cada PR se une con el sí de desarrollo y el CI verde en su último commit; una
pantalla de media, además, la ve gerencia antes. Una sola migración en vuelo a la vez.
Código por PR; solo docs, directo a main. Ningún test corre en local. Commits con archivos nombrados. Al cerrar, reescribe este handoff.
```

Para media: `Lee AGENTS.md y docs/media/plan-de-ataque.md: ahí está tu carril, tu turno y su prompt. Espacios, tipos, reparto y ritmo
son datos, nunca constantes (norte §4). Nada se vuelve a investigar: docs/media/fuentes.md.`

Para encender los pushes (571 a 573, cuando gerencia haya respondido): `Lee AGENTS.md, la fila "Pushes al lead" y
docs/pushes/plan.md entero. Orden: 571 → 572; el 573 (repo de Juanito) va a la vez que el 572 y se enciende de último. Solo
Comunicarte. No se envía nada a un lead real: las pruebas van a números autorizados.`

## Pushes y MCP: en main y en pausa (24-dic)

Entraron a `main` el 570 (partes 1 a 3, #397, #399 y #401) y el 547 (tandas B a F, #398, #400, #402, #403 y #404). Producción va hasta la 0213.
Desarrollo pidió no abrir nada más de estos dos frentes («enfoquémonos en media», «únelos, pero no hagas más»). Para retomar:

- **Falta probar** con Kapso, Meta y Calendly reales: hasta hoy todo fue con respuestas falsas.
- **Para encenderlos, de desarrollo:** un número de prueba en Kapso, autorizar el texto de consentimiento de WhatsApp en Typeform y subir el bucket
  `comprobantes` a 16 MB con `video/mp4`. **De gerencia:** el nombre visible del número y quién le paga a Meta.
- **Límites conocidos:** `scripts/cargar-enlaces-pago.ts` crea sin SKU y falla si esa oferta ya tiene uno vivo; configurar el reparto de Calendly
  recorre los eventos de toda la organización y no se midió contra el tope de 60 s.

## Comisión por closer y avisos de citas (28-dic): en producción

- **Comisión (ADR 0165; #414, #416 y #417; migraciones 0218 a 0220 aplicadas):** una regla por closer y programa, sobre lo recaudado.
  Gerencia la cambia en Programa › Programa › Equipo (guardado probado en producción; los pasos están en el grupo de Tech). Todos arrancaron
  con el % de su programa: **antes de liquidar diciembre, confirmar que gerencia puso el fijo y el % de cada uno.**
- Una regla no se borra desde la pantalla: se corrige o se deja en 0 %. Reasignar un deal mueve también su comisión de meses anteriores.
  Pauta ve el total, sin detalle (561). No se puede volver a un despliegue anterior al #414: sus columnas ya no existen.
- **Citas sin resultado (587; #413 y #415):** los dos avisos de Juanito están encendidos. El de gerencia sale de lunes a viernes a las 9:00 y
  cuenta desde el 1-dic. **Primer envío: 29-dic; confirmar que llegó.** Si no, `docs/operations.md` §3.4 y los logs `[CitasSinResultado]`.
- **Esperan a otros:** si el recordatorio de cobranza va también al cliente, y dos correcciones de datos (gerencia); las fechas límite de
  pago que faltan (los closers); Hotmart (acceso a la cuenta).

## PR abiertos

El #426 (Edición) y el #427 (Grabaciones), en ese orden y con el visto bueno de gerencia; el #412 (Dependabot). El estado de cada entrega: [588](../tasks/588-media-mas-simple.md).
El cruce encontró 27 de 27 guiones con la lista del día ([582](../tasks/582-cruce-del-crudo-por-transcripcion.md)): falta construirlo. Falta creador en 11 de las 21 colecciones; la rama del #376 guarda el PDF del 585.

**La parrilla está en producción desde el 24-dic** (#405 y #406, con las migraciones 0214 y 0215; a gerencia le gustó). Para que muestre algo,
media carga la semana de cada creador en Media › Parrilla › Horario y pone quién lo lleva. Si dos migraciones no deben ir en la
misma transacción, `drizzle-kit migrate` con otra config sobre una copia de `drizzle/` con el journal recortado.

## Contexto que no está en el código

- **Desarrollo sale de Retia.** La entrega es a más tardar la segunda semana de enero de 2027.
- **Al salir desarrollo:** revocar su token personal del MCP y sus conexiones OAuth en Ajustes › Usuarios.
- **Operaciones ya salió:** media va directo con su equipo y el visto bueno de gerencia.
  Su usuario se desactivó el 9-dic. Sus 2 deals ganados quedan a su nombre como histórico (desarrollo): la venta y la comisión son de
  quien vendió. Uno tiene saldo vencido y nadie que lo cobre (`91bc479b`, Comunícate con Confianza).
- **Desactivar a alguien solo le cierra la entrada:** sus deals abiertos siguen a su nombre, nadie recibe el aviso y no aparecen
  como «sin dueño». No hay traspaso. Desarrollo lo dejó para después (9-dic): que Desactivar
  pida destino por programa para los deals abiertos (otra persona o sin dueño) y liste las citas futuras; el cobro de ventas con
  saldo va en una segunda entrega. Hacerlo antes de que salga un closer con deals abiertos.
- Los recorridos con cuentas ajenas no se hacen: se usa `dev:local` con el usuario sembrado del mismo rol.
- **Cerrado, no volver a preguntar:** la alerta de Health de Comunícate con Confianza se deja sonar, TRM del 3 y 8-sep (cargada, `tasas_cambio` empieza el 27-ago), `test:humo` (desarrollo decidió no correrlo)
  y el aviso a gerencia sobre los meses cerrados (456) y la comparación del ROAS.
- **«Opera como closer» (ADR 0154, 9-dic):** revisado para todos los roles, con su tabla en el ADR. Customer success A es Customer Success
  con la marca: entra por Students y el nombre abre la persona. Los avisos de pendientes por WhatsApp salen también para quien
  tiene la marca; gerencia comercial y gerencia la tienen pero sin número en Ajustes › Usuarios, así que no les llegan.
- **Datos por corregir, no cálculos (10-dic):** hay muchas citas pasadas sin resultado; hasta que las closers las marquen, las
  realizadas salen cortas. Queda un posible abono doble en Comunicarte, que confirma quien lo registró.

## Frentes abiertos

| Frente | Dónde está | Qué sigue |
|---|---|---|
| Media, el ciclo completo | [plan de ataque](../media/plan-de-ataque.md), [norte](../media/norte.md) y [fuentes](../media/fuentes.md) | En main: el piso común, la pieza y sus estados (333), repartir y aprobar (580), grabaciones, crudos y el rol audiovisual (579), la salud de edición en Media › Inicio (581), y del 334 las tablas de normas y la cuenta de espacios por día (#383). Y la parrilla: la pantalla de espacios y normas (334), la semana y el mes (326) y la salud de publicación (581). Sigue: terminar el 584 (la pantalla está en producción; los datos del cockpit entraron el 24-dic y ya transcribe; falta que el equipo deje el cockpit y repetir el traslado ese día, #407) y el resto del cockpit (325, 323, 327). El 325 lo hace desarrollo B; la D3 ya está decidida |
| Limpieza del repo | [índice de la auditoría](../auditoria-2026-12-09/00-indice.md) | Los scripts de una sola vez (S-12) salieron el 24-dic (#394). Sigue el paso 14, sin tocar media ni `lib/sheets`. Antes del 12, leer "Cómo se cerraron los pasos 8, 9 y 10" (aviso sobre Drive); el 13 va de último |
| Gráficas del Hub | [plan](../graficas/plan.md), tickets [576](../_archivo/tasks/576-graficas-entrada-citas-y-deals.md) y [577](../_archivo/tasks/577-graficas-plata-y-closers.md) | Las cuatro olas en main, aprobadas por desarrollo el 17-dic (#363, #364) y cuadradas con producción en solo lectura. Queda: el uso a los 30 días (criterio 4 del plan); lo mide desarrollo en la segunda semana de enero, antes de salir, y decide retirar o justificar. Las preguntas del grupo de cierre quedaron cerradas el 17-dic (#366, ADR 0162) |
| Pushes al lead | [plan](../pushes/plan.md), tickets [570](../tasks/570-pushes-numero-y-plantillas.md) a [573](../tasks/573-juanito-avisa-y-suelta-los-pushes.md) | El 570 está en main; nada se envía todavía. La conexión con Kapso se hizo con su documentación y un Kapso falso: falta probarla con un número real. Antes de usarla: el bucket `comprobantes` de Supabase admite 16 MB y `video/mp4` (a mano), y el formulario de entrada pide permiso para escribir por WhatsApp. Para encender faltan: nombre visible del número, pushes confirmados por gerencia, correo de cada closer para Kapso, quién paga los mensajes y quién recibe este frente cuando salga desarrollo |
| MCP tan libre como la base | [547](../tasks/547-configuracion-por-el-mcp.md), [538](../tasks/538-el-mcp-tan-libre-como-la-base.md) y [ADR 0119](../adr/0119-el-mcp-del-crm.md) | Del 547, las tandas A a F están en main; falta la G (pushes). Lo que se queda en la app: escribir secretos y la prueba de Meta CAPI. El barrido final del [554](../_archivo/tasks/554-barrido-del-mcp-antes-del-onboarding.md) no se repite |

## Inventario para la entrega (25-dic)

Desarrollo revisó los 49 tickets abiertos: se cerró el 569, se descartaron 14 (324, 329 a 332, 337, 338, 343, 346, 366, 443, 444, 582 y 583; la
razón está en el `status:` de cada uno) y quedaron 34. El 29-dic volvió el 582 y nació el 588. Las novedades de Calendly (decisión 5) se quedan: las closers sí las marcan.

| Grupo | Tickets | Qué falta |
|---|---|---|
| Terminar: media en uso | 322, 326, 333, 334, 336, 579, 580, 581, 584 | Está construido y vacío. Que media cargue sus normas, crear al primer editor, pasar del cockpit al CRM y repetir el traslado. Código: abrir el video desde Resultados (333) |
| Terminar: confirmar | 082, 294, 418, 509, 541, 551, 553, 555 | Un paso de una persona o una medida en cada uno; no llevan código |
| Terminar: decisiones de desarrollo | sin ticket | Repo público o privado; botón de prueba de Meta CAPI; traspaso al desactivar a un closer |
| Se entrega sin construir: pushes | 570 a 573 y la tanda G del 547 | Dueño del frente, número de Kapso y quién paga a Meta |
| Se entrega sin construir: cockpit | 325, 323, 327 | El 325 lo tomó desarrollo B el 25-dic; si no alcanza, se entrega así. El 323 no arranca sin decidir dónde se ven los candidatos |
| Se entrega sin construir: MCP y velocidad | 526 (fases 2 y 3), 538, 548 | Nada roto: son mejoras |
| Se entrega sin construir: sueltos | 159 (pasos 2 a 4), 284, 286, 578, 585, 586 | El 585 espera a gerencia y el 586, el plan de Frame. Del 578 no ha habido ningún caso |

## Con fecha

| Cuándo | Qué | Fuente |
|---|---|---|
| Primera semana de enero | Llamada con media A y media B para cerrar las preguntas de media; el 333 puede arrancar sin ella | ticket 336, `docs/media/norte.md` |
| Antes de la entrega | Poner dueño a las filas de datos 16 a 31, empezando por las citas pasadas sin resultado | ticket 555 |
| 2-ene | Volver a medir `consultar_metrica` y `consultar_hechos` y cerrar: el 25-dic iban 4 rechazos de 49 (8 %) y 0 de 1; la meta es 5 % | ticket 541 |
| Sin fecha | Gerencia comercial confirma una semana de cierres de las 7:30 (salen 7 de 7 días); ver en la base de Juanito el primer aviso de agenda nueva | tickets 509 y 553 |
| Diciembre | Desarrollo apaga a mano las pestañas de gestión de las hojas | ticket 082 |
| Sin fecha | Desarrollo pregunta al equipo qué quiere ver en Recursos | decisión 7 |
| 10-ene | Uso a 30 días del aviso de agenda nueva | ticket 553 |
| 12-ene | Uso a 30 días de lo que agregó el 551 (`mcp_llamadas` no distingue la variante: decidir cómo medirlo) | ticket 551 |

## Vistos al probar el MCP, sin ticket (14-dic)

- Reasignar un deal a la misma dueña cuenta como aplicable; volver a anular un abono anulado dice «Esto ya se deshizo»; la línea de
  una cortesía conserva su valor con el deal en 0.
- Deshacer `marcar_show` devuelve la llamada a agendada pero el deal sigue en Atendido (el sistema movió la etapa).

## Bancos de pruebas locales: MCP y media

Postgres local en Docker (`retia-metrics-db-local`, puerto 54329), base `retia_local` migrada a main. Por rama: clonar la base
(`CREATE DATABASE x TEMPLATE retia_local`), un worktree con `node_modules` copiado con `cp -cR` y un `.env.local` solo local (nunca
el del repo, que tiene secretos reales). Tokens del MCP por usuario sembrado: crear una fila en `mcp_tokens` con el hash del token.
`mcp_lectura_login` necesita `ALTER ROLE ... LOGIN PASSWORD` local para `consultar_datos`. Media usa la base `retia_media_recorrido`
(datos inventados, hasta la 0215) con `media@retia.local` y `LOCAL_DATABASE_URL` hacia ella.

## Sueltos sin ticket (reproducir antes de arreglar)

- `A-195`, `A-196` y `A-197` en [`docs/anotaciones.md`](../anotaciones.md).
- «Tuvieron show» de Pauta no marca "parcial" (`lib/pauta/cifras-del-embudo-comercial.ts`).
- «Registrar contacto» sin nota no hace nada ni avisa.
- Si la sesión vence con un formulario abierto, guardar lleva a la pantalla de error y se pierde lo escrito (24-dic, visto en Media): el
  proxy manda la petición a `/login`.
- Un programa ajeno muestra la pantalla de 404 pero responde HTTP 200.
- `docs/pruebas-operacion-comercial.md` está desactualizado.

## Al probar gráficas en el navegador

- Con el panel oculto las gráficas se quedan en gris: el navegador no pinta cuadros. Basta un hover o abrir el panel; no es un error.
- Dos `dev:local` a la vez se sacan la sesión, porque comparten las cookies de `localhost`. El segundo va en otro puerto y por un
  subdominio: `PORT=3576 npm run dev:local` (el script ignora `-p`) y `http://otro.localhost:3576`.

## Reglas de trabajo que se olvidan

- Las migraciones las genera y aplica la sesión principal, con el SQL leído y el ok de desarrollo. Borrar una columna va en dos tiempos:
  primero el código vivo en producción, después el `DROP`. El proyecto tiene Skew Protection de 12 horas: una pestaña abierta sigue usando el
  deploy con que cargó hasta 12 horas después de creado ese deploy. El `DROP` espera ese tiempo.
- La sesión padre mergea solo con el CI verde **del último commit** del PR.
- Si main ya usó el número de una migración de la rama, se renumera a la siguiente libre (journal y snapshot) antes de mergear;
  si ya corrió en producción con el número viejo, tiene que ser idempotente, porque vuelve a correr con el nuevo (pasó con la 0186).
- Después de un cambio de esquema en el MCP, los clientes abiertos se reconectan una vez (`docs/mcp.md` §5).
- El índice de la auditoría, este archivo y `docs/tasks/README.md` los escribe una sola sesión a la vez.
