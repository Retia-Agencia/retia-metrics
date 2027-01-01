# Operations del CRM de Retia

Cómo se opera la herramienta: entornos, URLs de cada programa, variables, base de datos, scripts,
despliegue, secretos, incidentes que enseñaron algo y la deuda que queda. Qué es el producto:
[`overview.md`](./overview.md). Cómo está hecho: [`structure.md`](./structure.md). Qué falta
construir: [`tasks/README.md`](./tasks/README.md). Las reglas duras del repo están en [`AGENTS.md`](../AGENTS.md) y
**mandan sobre este documento**.

Consolidado el 27-sep-2026 desde el handoff, los ADR 0018 y 0047, la estructura de las hojas y lo
medido ese día. Las secciones 7 (sync retirado) y 12 (guion del corte) están en
[`operations-sync-y-corte.md`](./_archivo/operations-sync-y-corte.md); el resto conserva su número.

---

## 1. Entornos

| Entorno | App | Base | Estado al 28-sep |
|---|---|---|---|
| Producción (Vercel) | rama `main`, alias `retia-metrics-seven.vercel.app` | Supabase "CRM Retia" (desde el 28-sep; antes seguía en Neon) | ✅ |
| Local (Docker, desarrollo) | `npm run dev:local` (http://localhost:3000) | Postgres 17 local en Docker (puerto 54329, ticket 113) con datos de prueba | ✅ |
| Local (Producción) | `npm run dev` (http://localhost:3000) | Supabase de producción: pide ok de desarrollo para escrituras | ⚠️ |
| Preview (Vercel) | cada rama | ninguna: sin `DATABASE_URL` a propósito, se trabaja en `main` | — |

- **Supabase:** organización de la agencia, plan gratis. **Un solo proyecto, "CRM Retia", que es producción** (desarrollo, 28-sep): ref `<ref-del-proyecto>`,
  región `us-east-2`, vacío y sembrado (programas, cohortes, productos, fuentes, categorías y dos
  usuarios: un gerente y un developer), 24 migraciones aplicadas, RLS sin políticas en todas las tablas
  y Data API apagada. En plan gratis un proyecto **se pausa tras 7 días sin uso**: pasar producción a
  Pro (25 USD/mes) es la primera compra cuando haya operación real (ADR 0047).
- **Vercel:** team `<equipo-de-vercel>`, proyecto `retia-metrics`, **plan Pro** desde el
  12-nov (incidente de ese día, §9).
- **Google Cloud:** proyecto `retia-growth`, dentro de la organización `retiagrowth.com`. Ahí viven la
  cuenta de servicio de lectura de hojas (`<correo-de-la-cuenta-de-servicio>`) y
  el cliente OAuth del login. La pantalla de consentimiento es External y está publicada: cualquiera
  con cuenta de Google podría intentar entrar, y quien lo decide es la tabla `users` (sin
  auto-registro). `google-workspace-mcp` es el proyecto personal de desarrollo y no debe tener nada de la app.
- **Usuarios:** cada persona entra con su propia cuenta de Google, gerentes incluidos (la cuenta
  `<correo-administrativo>` sigue existiendo). El login pide siempre el selector de cuenta (ticket 521).
  Un ingreso rechazado deja una línea con el correo enmascarado (`da***@gmail.com`) y el motivo (no está en
  `users` o está inactivo): `vercel logs --environment production --since 7d -q "ingreso rechazado"`. 🔴 Los closers reales no
  están dados de alta en ninguna base de Supabase (ticket 007).

## 2. Los programas y sus URLs

🆕 **Desarrollo, 27-sep: las URLs de cada programa se guardan completas en el repo.** Revierte la decisión
S-13 de la remediación de septiembre, que dejaba fuera los IDs de las hojas porque *"el permiso de una hoja es una casilla
que alguien puede cambiar a 'cualquiera con el enlace' sin enterarse de que el enlace ya está
publicado"*. Ese riesgo sigue: **las hojas se comparten solo con cuentas concretas y la cuenta de
servicio, nunca con "cualquiera con el enlace"**. Los scripts siguen leyendo los IDs de `.env.local`
(`SHEET_ID_COMUNICARTE`, `SHEET_ID_TACTICAL`).

| | ComunicArte | Tactical Investor |
|---|---|---|
| Hoja de Sheets | `<enlace-a-la-hoja>` | `<enlace-a-la-hoja>` |
| Formulario (Typeform) | https://metodocomunicarte.typeform.com/to/nkMLdeh8 (identificado el 18-ago como el destino de los botones "Unirme" de la landing; confirmado por desarrollo el 27-sep) | https://postulacioness.typeform.com/to/GmPGBOf9 (confirmado por desarrollo el 27-sep; el ID distingue mayúsculas) |
| Formulario (Dapta, 30-sep) | `forms.dapta.ai/4bgty3/f/postulacion-evento-comunicarte`, publicado con Calendly real; fuente Dapta activa junto a la de Typeform (131). Redirects finales aún en `example.com` | 🔴 no hay. Memorable (programa nuevo, inactivo): `forms.dapta.ai/rx4i7a/f/postulacion-memorable`, publicado **sin Calendly**; fuente Dapta activa |
| Landing | `programavirtual.eventoscomunicarte.com/landing.html` (el contenido vive en ese iframe) | 🔴 falta |
| Calendly | una organización por programa, un solo tipo de evento ("Postulación Método Comunicarte"); token verificado el 28-sep | una organización, evento "Postulación: De Cero a Tactical Investor"; token verificado el 28-sep |
| `calendly_token` en la base (producción) | cargado por desarrollo el 28-sep (entonces desde `/ajustes/programas`; hoy la tab Programa) | cargado por desarrollo el 28-sep |
| **PAT de Calendly** (uno por programa, ADR 0057). **No trae llamadas** (eso lo hace el webhook): el CRM lo usa para preguntarle a Calendly en cuatro momentos, listados en `docs/_archivo/plan.md` §4.3c | en `programs.calendly_token`, verificado presente el 28-sep (sin leer el valor). Lo cambia un administrador en la tab Programa (`/p/<slug>/programa`); ninguna lectura lo devuelve. En local: `CALENDLY_PAT_LOCAL_COMUNICARTE` (§3) | en `programs.calendly_token`, verificado presente el 28-sep. En local: `CALENDLY_PAT_LOCAL_TACTICAL` |
| Cuenta de Calendly de cada closer (096) | por membresía, en `miembros_programa.calendly_email`: se elige en `/ajustes/usuarios` → "Cuentas de Calendly por programa", de la lista que da el PAT. 🔴 Vincular a las closers al desplegar la 0038 | igual |
| `web_url` / `calendly_url` en la base | vacías, y desde el 28-sep fuera del formulario (nada las lee) | vacías |

`programs.form_url` se retira con la 0069 (092, paso 2 del ADR 0068): la URL del formulario vive en la fuente principal (`sources.url_publica`).

### 2.1 Configurar un programa de punta a punta (aprendido el 30-sep con ComunicArte y Memorable en Dapta)

Cada pieza vive en UN lugar, y ninguna se duplica:

| Pieza | Dónde vive | Quién la pone | Para qué |
|---|---|---|---|
| El programa (nombre, slug, ticket USD) | "Nuevo programa" en el menú lateral, y se edita en la tab Programa (o un script por el molde, ADR 0029) | administrador | nace **inactivo** |
| Token de Calendly (PAT) | tab Programa, `programs.calendly_token` | administrador | que el CRM le pregunte a Calendly por las citas. Sin token ni fuente principal no se activa el programa (ADR 0057 y 0068) |
| Webhook de Calendly | Calendly → CRM, uno por programa (096) | ya montado en ComunicArte y Tactical | cuelga la cita del lead **por correo**. **El link de Calendly NO se guarda en el CRM** |
| Link de Calendly | el paso de agenda del formulario (Dapta) | quien edita el formulario | lo que la persona ve para agendar. En Dapta, conectar Calendly en *Integrations* con la cuenta dueña del evento y escogerlo |
| El formulario | Dapta, generado por `docs/dapta/generar-base.mjs` | Claude carga el JSON; desarrollo publica | ver `docs/dapta/README.md` |
| Fuente webhook | tab Programa → Formularios → "Nueva fuente", proveedor del formulario, **mapeo vacío** para Dapta | administrador | la URL `/api/webhooks/formularios/<id>` que se pega en el proveedor. Un programa puede tener varias activas (131) |
| Secreto de la fuente | se genera en la tab Programa (Formularios), se ve una vez | administrador, **a mano** | firma del webhook. Nunca pasa por un chat ni un script |
| Activar la fuente | tab Programa (Formularios) | administrador | inactiva = 404 a todo |
| URL del formulario y fuente principal | tab Programa, Formularios (campo URL; "Marcar como principal") | administrador | el destino de los links de captación (092, ADR 0068). Una por programa, activa y con URL; sin ella el programa no genera links ni se puede activar |

**Desde el 14-nov (ADR 0132) la app guía este orden:** un programa inactivo abre un recorrido paso a paso que sale del registro `lib/programas/configuracion.ts` (qué pasos hay, cuáles bloquean la activación). Esta tabla explica cada pieza; la lista de pasos vive en el registro.

**Orden que funcionó:** programa → token de Calendly → formulario en borrador → fuente + secreto + activar → pegar URL y
secreto en el proveedor → **"enviar prueba"** (el CRM la recibe y no crea lead: se ve en `sobres_crudos`) →
conectar Calendly en el formulario y escoger el evento → cambiar los placeholders → publicar → **un envío real por
camino** (descalificado, sin agenda, con agenda, con las seis UTM) revisado en la base antes de compartir el link.
Antes de compartir un link de agenda, `npm run simular:cita -- --programa <slug> --host <correo> --lead <correo>` prueba el webhook firmado contra `dev:local`.
**El puntaje de todo formulario nuevo sigue el estándar de `docs/dapta/README.md`**, incluido el bloque de Lead Value del ADR 0102 (22-oct). Las variables propias (`lead_value`, `hvm_points`, `nivel_valor`) **no crean columnas en la hoja conectada**: la integración de Typeform con Sheets solo escribe `Score` (medido el 22-oct: la hoja de ComunicArte no tiene columna para ninguna, con semanas de envíos). Una pregunta, un campo oculto o activar `score` sí las corren.
**Un Typeform nuevo copiado de otro se compara contra el de referencia vivo** (lógica, variables y ocultos por la API, 5-oct): la copia de Comunícate con Confianza salió de una versión vieja sin `lead_value` ni `utm_id`. Y su "Send test request" se guarda sin ingerir desde `67114fd`; antes creaba un lead falso.
**Los campos ocultos van completos desde el primer día** (ADR 0087, 14-oct): `utm_source`, `utm_medium`,
`utm_campaign`, `utm_term`, `utm_content`, `utm_id`, `ad_id`, `adset_id` y `campaign_id`. El formulario bota todo
parámetro que no declara, y los anuncios de Retia mandan el id del anuncio en `ad_id` o en `utm_id` según su
plantilla: sin el campo, ese anuncio no se puede recuperar después. **Hecho el 14-oct en los tres Typeform** (TI,
CA y Confianza, por API, con respaldo; el resto del form y los webhooks quedaron idénticos). ⚠️ Agregar un campo oculto
a un formulario con hoja conectada corre las columnas de la hoja (27-sep y 30-sep,
`work/retia/apps-script-sheets/README.md`). Desde el 14-oct las hojas de TI y CA **ya no se usan** (desarrollo): si alguien
reporta algo, desarrollo las arregla. Juanito solo lee las columnas A a C (nombre, correo, WhatsApp), que no se mueven. En un
programa nuevo los campos van al crear el formulario. En Dapta, verificar con un envío real que esos parámetros llegan.
El puntaje del formulario sigue el estándar único (`docs/dapta/README.md`, "Estándar de puntaje"). Desde el ADR 0069
el formulario no decide la etapa: manda agenda, calidad y valor, y el CRM enruta (se construye con las etapas de 30X).


## 3. Variables de entorno

Solo nombres; los valores viven en `.env.local` (permisos `600`, nunca en el repo ni abiertos en un
editor) y en Vercel.

| Variable | Para qué | Dónde |
|---|---|---|
| `DATABASE_URL` | la app: pooler de Supabase en modo transaction (6543), con `prepare: false` | local, Vercel |
| `DATABASE_URL_DIRECTA` | `drizzle-kit`: pooler en modo session (5432); la conexión directa es solo IPv6 | local |
| `SUPABASE_DB_PASSWORD` | `.env.local` arma las dos URLs con ella | local |
| `DB_PROD` | sin uso desde el 28-sep: hay una sola base y `DATABASE_URL` ya es producción | local |
| `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_URL` | login con Google (Auth.js) | local, Vercel |
| `GOOGLE_SERVICE_ACCOUNT_JSON_B64` | la cuenta de servicio que lee las hojas: "probar" y activar una fuente de hoja en la tab Programa (Formularios), los scripts y el traslado | local, Vercel |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | el almacén de comprobantes (Supabase Storage, bucket privado `comprobantes`; ADR 0085). La llave secreta solo vive en el servidor; con una `DATABASE_URL` local se usa el adaptador de disco y no hacen falta | local, Vercel |
| `CRON_SECRET` | protege `/api/cron/comprobantes` (respaldo diario en Drive y barrido de subidas a medias); Vercel lo manda en cada llamada del cron. Al rotarlo se cambia en Vercel y `.env.local`. Lo generó la sesión del 13-oct sin mostrarlo | local, Vercel |
| `SUPADATA_API_KEY` | saca el guion de los videos en Media › Guiones; la misma cuenta y el mismo cupo del cockpit. Sin ella los videos esperan en cola y la pantalla dice que falta configurarla | local, Vercel |
| `ANTHROPIC_API_KEY` | traduce esos guiones al español; la misma cuenta del cockpit. Sin ella los que no están en español esperan en cola | local, Vercel |
| `APIFY_TOKEN` | trae la miniatura, el título, el referente, las vistas, los me gusta y la duración de los videos de Instagram de Colecciones (ticket 588); la misma cuenta y el mismo cupo del cockpit. Sin ella no se compra nada y la carta muestra el comienzo del guion | Vercel |
| `GROQ_API_KEY` | pasa a texto el audio de los crudos para cruzarlos con sus guiones (ticket 582). Sin ella no se encola nada ni sale audio | Vercel |
| `DRIVE_COMPROBANTES_ID` | la unidad compartida "Comprobantes CRM Retia" (`0ADSvd0QdWDh-Uk9PVA`, Workspace de Retia); la cuenta de servicio es Administrador de contenido. Sin ella el cron solo barre | local, Vercel |
| `SHEET_ID_COMUNICARTE`, `SHEET_ID_TACTICAL` | los IDs de las hojas, para los scripts | local |
| `SCRIPT_ACTOR_EMAIL` | quién firma el rastro de un script que escribe en una base viva (ADR 0029) | local |
| `SEED_GERENTE_EMAIL`, `SEED_GERENTE_NOMBRE` | el gerente que siembra `seed:users` | local |
| `ENLACES_PAGO_JSON` | los enlaces de pago que carga `cargar-enlaces-pago` (el JSON lo tiene desarrollo) | local |
| `TYPEFORM_TOKEN` | token personal de Typeform, **por cuenta**: ve los forms de los tres programas (Comunícate con Confianza: `E5F4chVT`, en la cuenta de creador C) (lectura de forms, variables, webhooks y respuestas). Solo para scripts y revisiones de devs; la app no lo lee | local |
| `META_SYSTEM_TOKEN` | token del usuario del sistema `retia-insights` del portafolio Agencia Retia Growth (14-oct): **solo `ads_read`**, caducidad Nunca, ve las 7 cuentas publicitarias (`docs/_archivo/hub.md` §2.4). Solo para scripts y devs; **la app no lo lee**: en producción el token vive en la base (`meta_conexiones`, 119, ADR 0062). Copia de respaldo fuera del repo en `~/.config/retia/meta.env` de desarrollo. La API exige `v26.0` | local |
| `CALENDLY_ACCESS_TOKEN_COMUNICARTE`, `CALENDLY_ACCESS_TOKEN_TACTICAL`, `CALENDLY_ACCESS_TOKEN_COMUNICATE_CONFIANZA` | un access token por programa, de una cuenta OWNER (ve miembros, tipos de evento, citas y webhooks de su organizacion). Solo para scripts y revisiones de devs; en produccion el token vive en la base (ADR 0057) | local |
| `SEMAFORO_SECRETO` | el secreto con que Juanito llama a `POST /api/semaforo/envios` (ADR 0089, 259); el mismo valor va en `RETIA_SEMAFORO_SECRETO` del `.env` de Juanito, local y VPS. Generado el 15-oct sin mostrarlo | Vercel |
| `FLUXI_WEBHOOK_SECRET` | el secreto con que Fluxi firma sus avisos a `POST /api/webhooks/fluxi` (591), uno para toda la cuenta: el mismo valor va en Fluxi, junto con esa dirección. Sin ella responde 401. Lo que llega se ve en Ajustes › Conexión de formularios, «Entregas sin programa» | Vercel |
| `CALENDLY_PAT_LOCAL_COMUNICARTE`, `CALENDLY_PAT_LOCAL_TACTICAL` | **no se usan** (desarrollo, 29-sep). Solo los lee `seed-local`; vacios va un token de mentira |

`npm run build` no necesita `.env.local`: el cliente de la base se crea de forma perezosa.

**Nadie avisa solo si el CRM se cae o si un formulario deja de enviar:** hay que abrir Ajustes › Conexión de formularios
([qué revisar](./tecnica/08-automatizaciones.md#nadie-vigila-el-crm-solo)).

### 3.1 El reporte de pauta por WhatsApp (semáforo; ADR 0089, tickets 259 a 269)

- **Qué se manda y cuándo** se configura en el CRM, Programa › General › Reporte por WhatsApp: encendido, horas del
  día (0 a 23), resumen de cierre y métricas. Al 15-oct los tres programas están encendidos a las 8, 11, 14 y 17 h,
  con el cierre a las 20 h (pedido de gerencia).
- **A dónde** se configura por programa en el CRM, Programa › General › Reporte por WhatsApp, con el id del grupo
  terminado en `@g.us`. Vacío usa el grupo por defecto de `RETIA_SEMAFORO_GRUPO` en el `.env` de Juanito (y en
  `environment:` de su `docker-compose.yml`). El mismo número de Juanito tiene que estar dentro de cada grupo.
- **Cómo sale:** Juanito pregunta cada hora en punto de lunes a viernes (`0 * * * 1-5`); el CRM responde un envío por
  grupo con los bloques de los programas que tocan a esa hora y el texto ya armado. Si el CRM no responde, Juanito
  avisa a cada destino con la última configuración que guardó.
- **Apagarlo:** el interruptor "Enviar reporte" de cada programa. Para apagarlo todo desde Juanito, vaciar
  `RETIA_SEMAFORO_URL` en su `.env` del VPS y `docker compose up -d` (el job se autodesactiva).

### 3.2 Avisos de estudiantes nuevos a Customer Success (ticket 408)

1. En Ajustes › Usuarios, abre la persona de Customer Success y agrega uno o varios números en WhatsApp. Se pueden
   pegar con `+`, espacios o guiones; el CRM guarda solo los 8 a 15 dígitos con indicativo. Un número solo puede
   pertenecer a una persona.
2. Confirma que la persona esté activa y tenga membresía activa en cada programa cuyos estudiantes debe recibir.
3. Desde cada número, escríbele primero a Juanito (por ejemplo, "hola"). Juanito nunca inicia una conversación:
   sin ese opt-in no envía ni confirma, y el aviso queda pendiente durante 48 horas.
4. Para dejar de recibirlos, quita el número en Ajustes › Usuarios o desactiva la membresía correspondiente.

### 3.3 Aviso de agenda nueva (ticket 553)

Cuando alguien agenda por Calendly o por Fluxi en cualquier programa, Juanito manda un aviso a un solo destino para que un closer
llame mientras la persona está caliente.

1. **Qué manda:** Juanito consulta `POST /api/agendas-nuevas` cada minuto (secreto `SEMAFORO_SECRETO`) y envía cada
   `texto` (nombre, celular, cita, closer y enlace al deal) al destino, deduplicando por `llamadaId`. Solo avisa
   reservas de los últimos 30 minutos; una reagenda sale con el título «Reagendó». No avisa lo que una persona agenda
   desde el CRM. Si Juanito manda `{ closerId }`, solo recibe las llamadas de ese closer.
2. **Destino:** `RETIA_AGENDAS_DESTINO` en el `.env` de Juanito en el VPS. El CRM no lo guarda ni tiene pantalla.
3. **Apagarlo:** vaciar `RETIA_AGENDAS_DESTINO` y `docker compose up -d`; sin destino, Juanito no consulta.

### 3.4 Avisos de citas sin resultado (ticket 587)

1. **Al closer:** Juanito consulta `POST /api/citas-sin-resultado` cada 5 minutos y escribe a cada closer al terminar su
   cita (se asume que dura 60 minutos) para que marque el resultado. Sale solo si el closer tiene número en Ajustes ›
   Usuarios y ya le escribió a Juanito. Se prende con `RETIA_CITAS_CLOSER=on` en el `.env` de Juanito.
2. **A gerencia:** una vez por día, `POST /api/citas-sin-resultado/resumen`; en sábado, domingo o sin pendientes no sale
   nada. Cuenta las citas desde el 1-dic-2026 (`RESUMEN_DESDE`). Destino: `RETIA_CITAS_GERENCIA_DESTINO` (teléfono con indicativo o JID de grupo). Vacío = apagado.
3. **Apagarlos:** vaciar la variable y `docker compose up -d`. Son independientes del recordatorio de las 6 p. m.

### 3.5 Citas de WhatsApp con Fluxi (tickets 591 y 592)

El agente de Fluxi agenda en WhatsApp y avisa al CRM. Una sola dirección y un solo secreto sirven para todos los programas.

1. **Conectar un programa:** pide al proveedor el identificador del programa (`rule_key`) y pégalo en la pantalla Programa,
   pestaña Programa, «Identificador de Fluxi». Cada uno es de un solo programa. Revisa que cada closer tenga membresía activa y que su correo
   en Fluxi sea el de su usuario del CRM o el de su Calendly en ese programa; si no coincide, la cita entra sin closer.
2. **Dónde mirar:** los avisos, en Ajustes › Conexión de formularios, «Entregas sin programa». Las citas, en Calls y en su deal
   con el origen «WhatsApp (Fluxi)»; las que llegaron sin correo, en el Inbox, sin deal.
3. **Un aviso con error:** lee el error ahí mismo, corrige la causa y usa «Reprocesar». Se puede repetir hasta que funcione y
   nunca aplica dos veces el mismo aviso. Si ningún programa tiene el identificador, guárdalo primero en Programa. Si la
   llamada anulada tenía deal, recupérala primero. Por el MCP no se reprocesa: el aviso no tiene programa.
4. **Apagar un programa:** borra su identificador. Sus avisos siguen llegando y quedan con error, para reprocesarlos si se
   vuelve a conectar. Las citas que ya entraron se quedan, y dejan de recibir los cambios que se hagan en Fluxi.
5. **Apagar todo:** quita `FLUXI_WEBHOOK_SECRET` en Vercel y vuelve a desplegar. El CRM responde 401 y no guarda nada. Fluxi
   reintenta hasta 48 horas; lo que pase de ahí se pierde. Es mejor apagar por programa.

## 4. La base de datos

**Reglas** (las completas en `AGENTS.md`, convenciones):

- **Las migraciones las genera y aplica la sesión principal, nunca un subagente.** `drizzle-kit
  generate` es interactivo (pregunta si algo es un renombre; la opción por defecto es siempre `create`)
  y sin terminal se cuelga o falla.
- **El SQL que genera `drizzle-kit` se lee antes de aplicarlo, siempre.** La 0020 traía cuatro defectos,
  dos destructivos (habría borrado todos los leads con un `DROP TABLE ... CASCADE`).
- **Orden (desde el 28-sep, una sola base):** generar → leer y corregir el SQL → `npm test` (PGlite aplica todas) → aplicar en la base **con
  el ok de desarrollo**. Un `CHECK` o un índice único se crea después de arreglar los datos, en la misma
  migración.
- **Antes de escribir, mirar el ref del proyecto dentro de la connection string** (`postgres.<ref>@...`),
  no el nombre de la variable.
- **Lectura libre, escritura con permiso:** consultas de solo lectura contra producción, libres; toda
  escritura de datos pide el ok de desarrollo en esa conversación. Desde el 28-sep hay una sola base: todo lo
  que corre en local escribe en producción.
- **`drizzle-kit push` y `drop` están denegados** en `.claude/settings.json`: se saltan el historial.
- **Toda tabla nueva lleva RLS sin políticas** (lo exige `tests/rls-en-todas-las-tablas.test.ts`), y la
  Data API se apaga en cada proyecto de Supabase.
- **No se corre una semilla sobre una base con datos reales:** `seed:datos` reconcilia por nombre y
  duplica filas si los nombres cambiaron (ADR 0029).

**Producción quedó armada el 28-sep** sobre el proyecto que hacía de `dev` (ADR 0047, enmienda): ya tenía
todas las migraciones, la Data API apagada, la configuración sembrada y los motivos cargados. Falta:
cargar los enlaces de pago (`cargar-enlaces-pago`, el JSON lo tiene desarrollo) y dar de alta a los closers
reales desde `/ajustes/usuarios` (ticket 007).

### 4.1 Base local para desarrollo de pantallas (Ticket 113)

Para construir y probar pantallas (como el Kanban de Deals o el Inbox) sin escribir en la base de producción ni arriesgar datos reales:

1. **Levantar base local y sembrar (un solo comando):**
   ```bash
   npm run db:local
   ```
   Levanta Postgres 17 en Docker (`retia-metrics-db-local` en puerto `54329`), espera a que acepte conexiones, aplica todas las migraciones de `drizzle/` con `drizzle-kit migrate` y ejecuta la siembra (`scripts/seed-local.ts`).

2. **Iniciar la app contra la base local:**
   ```bash
   npm run dev:local
   ```
   Sobreescribe `DATABASE_URL` y `DATABASE_URL_DIRECTA` en el proceso hacia `postgresql://postgres:postgres@127.0.0.1:54329/retia_local` sin tocar `.env.local`.

3. **Guardia contra producción:**
   Tanto `db:local` como `dev:local` y `seed:local` verifican estrictamente que la URL apunte a `localhost` o `127.0.0.1`, y rechazan cualquier host de Supabase o producción.

4. **Calendly en local (opcional):** con `CALENDLY_PAT_LOCAL_COMUNICARTE` y `CALENDLY_PAT_LOCAL_TACTICAL`
   en `.env.local` (placeholders vacíos desde el 28-sep), el seed guarda esos PAT en sus programas y lo que
   lee Calendly (la cuenta por membresía en `/ajustes/usuarios`, "buscar llamada") funciona en local. El
   seed lee de `.env.local` **solo esas dos llaves**, nunca el archivo entero, porque ahí está el
   `DATABASE_URL` de producción. Sin ellas, esas pantallas muestran el rechazo de Calendly.

5. **Reinicio limpio:**
   ```bash
   docker compose down -v && npm run db:local
   ```

6. **Login local (solo desarrollo):**
   `npm run dev:local` habilita un proveedor de credenciales que pide un correo y entra como
   ese usuario de `users` (activo), sin Google OAuth. Existe SOLO si `AUTH_LOGIN_LOCAL=1` (lo pone
   `dev:local` para su hijo) **y** `DATABASE_URL` es local (mismo check que la guardia del script,
   `lib/db/es-local.ts`); en producción no se registra. El rol y el `closerId` los sigue poniendo la
   base por los callbacks de siempre (`puedeIniciarSesion`, `revalidarToken`), igual que con Google.
   `/login` muestra el formulario "Entrar como (local)" solo cuando el proveedor está activo.
   Para Google (dev normal o producción) hacen falta `AUTH_SECRET`, `AUTH_GOOGLE_ID` y
   `AUTH_GOOGLE_SECRET` con redirect URI `http://localhost:3000/api/auth/callback/google`.

## 5. Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` · `build` · `start` | la app |
| `npm run dev:local` | la app apuntando exclusivamente a la base local de Docker (sin tocar `.env.local`) |
| `npm run db:local` | levanta Docker Postgres 17, espera conexión, migra y siembra la base local (ticket 113) |
| `npm run seed:local` | re-siembra la base local con datos de ejemplo (idempotente) |
| `npm test` · `typecheck` · `lint` | los tres chequeos; una etapa no se cierra sin los tres limpios |
| `npm run db:generate` · `db:migrate` · `db:studio` | migraciones (ver §4) |
| `npm run setup` | arma el `.env.local` |
| `npm run seed:users` · `seed:datos` | sembrar una base **vacía** |
| `npm run usuarios` | **acceso de emergencia**: `usuarios` lista, `usuarios -- agregar <correo> <rol> [closer_id] [programas...]`, `usuarios -- quitar <correo>` (desactiva, no borra). La vía normal es `/ajustes/usuarios` |
| `npm run rotar` | rota `AUTH_GOOGLE_SECRET` y `AUTH_SECRET` |
| `npm run cuenta-servicio` | carga la cuenta de servicio de Google |
| `npm run cargar-motivos` | carga las cuatro listas de motivos (ticket 104) por el molde y retira las 8 semillas de la migración 0004. **Se corre en toda base nueva después de migrar.** Idempotente; pide `SCRIPT_ACTOR_EMAIL` |
| `npm run descubrir` · `inspeccionar <sheetId> "<pestaña>"` · `comparar` | leer la estructura de las hojas |
| `npm run limpiar-respaldos` | borra respaldos locales de `.env.local` |
| `tsx scripts/cargar-enlaces-pago.ts` | carga los enlaces de pago por el molde, con `SCRIPT_ACTOR_EMAIL` |

Un script sale con `process.exit`: `postgres-js` deja el pool abierto y el proceso se queda colgado.

## 6. Despliegue

- **`main` es producción:** un `git push origin main` dispara el deploy. El código entra por PR con el CI verde
  (`docs/agents/feedback-loops.md`).
- **Cómo saber qué commit está vivo:** la CLI de Vercel de esta máquina está logueada y alcanza el
  proyecto (el conector MCP pide OAuth y no arranca en una sesión no interactiva).
  `vercel ls --yes` da el deploy de producción más reciente y `vercel inspect <url>` su fecha; se cruza
  con `git log --format='%h %ci'`.
- **`/api/health` no prueba nada de la base:** devuelve un JSON constante. Que las consultas corran solo
  lo prueba una sesión real abriendo una pantalla que consulte.
- **El envío de ventas y asistencias a Meta no está en `vercel.json`:** lo dispara la base con `pg_cron` cada 5 minutos (job
  `enviar-meta-capi`, llama a `/api/cron/meta-capi` con el secreto en Vault; ADR 0097). Se revisa con
  `select jobname, schedule, active from cron.job`. Qué hace Pauta con esos eventos es de Pauta; aquí se responde por que salgan.
- **La cola de transcribir links** (`/api/cron/transcripciones`, cada 5 minutos en `vercel.json`) recoge los videos que no alcanzaron a
  salir al pegarlos o que esperan otro intento. Con la cola vacía hace una consulta. Si se detiene, Media › Guiones dice por qué (llave,
  pago o cupo del mes); nada se pierde y sigue sola al arreglarlo.
- **Las fichas de los videos de Instagram** (el mismo cron de transcribir; ticket 588). Al agregar videos a una colección se compran después de
  responder, y el cron recoge los demás: hasta 50 por pasada, los más nuevos primero, solo los que no tienen una miniatura que se vea.
  - **No se pone `APIFY_TOKEN` en Vercel antes de aplicar la 0231.** Al ponerla empieza a completar los videos viejos.
  - **Cuánto gasta:** 0,0023 USD por video y máximo 3 compras de cada uno, con 24 horas entre una y otra. Cada compra lleva su tope de cobro
    (0,004 USD por video). No compra si quedan menos de 2,5 USD del cupo de Apify, si Apify no dice cuánto
    queda, si el almacén no responde o si el servidor no convierte imágenes. La razón sale en los logs con `[ficha]` y sigue sola cuando se arregla.
  - **Los que no se pudieron:** `select external_id from compras_de_ficha c where intentos >= 3 and not exists (select 1 from videos_referentes v where v.red = c.red
    and v.external_id = c.external_id and v.miniatura_url is not null)`. Son privados, borrados o su imagen falló; para volver a pagarlos se borra su fila de `compras_de_ficha`.
- **Los cruces de crudos con sus guiones** (`/api/cron/cruces`, cada 5 minutos en `vercel.json`; ticket 582). **Apagados sin
  `GROQ_API_KEY`:** el cron no consulta nada y pedir un cruce responde que no está. No se pone la llave antes de aplicar la 0223 ni de apagar
  en Groq (Data Controls) los registros de 30 días: es la voz de los creadores.
  Encendido, oye los videos del Drive de audiovisual por tramos de cinco minutos y guarda cada tramo apenas lo paga: si la función muere,
  la siguiente sigue ahí. Para volver a pagar un video a propósito se borran sus filas de `tramos_oidos`. En qué va cada uno:
  `select estado, motivo, intentos, reclamado_en from cruces_de_crudo order by pedido_en desc`. Con la cuenta de servicio lee la carpeta
  compartida como lector; un permiso que falte sale en el motivo.
- Si una migración no es aditiva, hay una ventana en que código y esquema no se entienden: migrar y
  desplegar seguidos.

## 8. Secretos y accesos

- **Nada de la app es público** salvo `/api/health`. `proxy.ts` exige sesión en todo lo demás; un
  webhook nuevo tiene que ir en su lista pública o cada envío recibe un redirect a `/login` y falla sin
  que nadie lo vea.
- **Quitar a alguien lo saca ya:** el rol se revalida contra `users` en cada emisión del token, y la
  sesión dura 8 horas (ADR 0002).
- Secretos solo en `.env.local` y en Vercel. Un `.env.local` nunca se abre en un editor ni se pega en un
  chat.

**Pendiente:**

- 🔴 Probar el login con una cuenta real de closer, local y en producción.

### 8.1 Conectar una IA al CRM

- **Qué es:** `POST/GET /api/mcp`, un servidor MCP con lecturas y con cambios que piden vista previa y confirmación
  (`preparar_accion` → `confirmar_cambio`). La lista de herramientas por rol está en `docs/mcp.md` §3. Cada herramienta
  responde lo que la pantalla correspondiente le mostraría a esa persona: mismo rol, mismo alcance de programas, mismas
  cifras. Cada persona entra con Google y la IA recibe únicamente lo que ese rol ya ve y cambia. El scope de escritura
  se concede a quien tiene al menos una acción (`escribeEnMcp`, 386). Onboarding: cada persona adjunta su guía de
  `docs/manuales/claude-<rol>.md` a un chat nuevo de Claude, que la conecta y la entrena con sus datos. Guía de
  consulta anterior, una pestaña por rol: https://claude.ai/artifact/GAvva9cxXTMrAsPGFqm5Jc
- **Tras cambiar la salida de una herramienta:** solo cambiarle el tipo a un campo obliga a desconectar y volver a conectar; lo
  demás no rompe a los clientes ya conectados (`docs/mcp.md` §5).
- **Claude Team/Enterprise:** el Owner entra a **Organization settings › Connectors › Add custom connector**, usa
  `https://<host>/api/mcp` y deja seleccionada **Use Claude's published identity**. Luego cada miembro abre
  **Connectors › Connect** e ingresa con su cuenta de Google del CRM.
- **Claude Code:** ejecutar `claude mcp add --transport http retia-crm https://<host>/api/mcp` y después `/mcp` para
  completar el ingreso con Google. Claude Code 2.1.80 o posterior muestra el aviso `invalid_redirect_uri` cuando no puede
  usar su puerto de retorno; en ese caso se define `MCP_OAUTH_CALLBACK_PORT` con un puerto local disponible y se repite.
- **ChatGPT:** crear un conector con la misma URL `https://<host>/api/mcp` y completar el ingreso con Google cuando lo pida.
- **Revocar:** en Mi espacio › Conexiones de IA, "Desconectar" sobre la conexión. Surte efecto en la siguiente llamada.
  Gerencia también puede revocarla desde Ajustes › Usuarios, dentro de su alcance. También deja de
  valer si la persona se desactiva en Ajustes › Usuarios. Si un token se filtra: revócalo y emite otro; no hay forma de
  recuperar el valor porque solo se guarda su hash.
- **Bloquear un cliente OAuth (emergencia, 531):** no hay pantalla, por decisión: es raro y de emergencia. Se hace por
  SQL con la URL directa de la base (`DATABASE_URL_DIRECTA`) y es el único camino. `bloqueado_en` lo leen el documento
  del cliente (autorizar de nuevo) y el endpoint de tokens, que rechaza con `invalid_client` el canje del código y la
  rotación del refresh. Un access token ya emitido sigue valiendo hasta que vence (1 hora) o se revoca. Por eso se
  cortan también los códigos y las conexiones vivas:

  ```sql
  -- 1. Copia el client_id exacto
  SELECT client_id, nombre FROM oauth_clientes WHERE client_id LIKE '%<host>%';
  -- 2. Bloquea el cliente
  UPDATE oauth_clientes SET bloqueado_en = now() WHERE client_id = '<client_id exacto>';
  -- 3. Invalida los códigos emitidos hace menos de 10 min que aún no se canjearon
  UPDATE oauth_codigos SET usado_en = now() WHERE client_id = '<client_id exacto>' AND usado_en IS NULL;
  -- 4. Revoca sus conexiones activas
  UPDATE mcp_tokens SET revocado_en = now()
   WHERE tipo = 'oauth' AND client_id = '<client_id exacto>' AND revocado_en IS NULL;
  ```

  Para deshacer el bloqueo: `UPDATE oauth_clientes SET bloqueado_en = NULL WHERE client_id = '...'`; las conexiones
  revocadas no se reviven, cada persona vuelve a conectar. Estos UPDATE no dejan rastro en `change_log`: anota quién
  y por qué en el canal del equipo.
- **Rastro:** emitir y revocar quedan en `change_log` (tabla `mcp_tokens`, sin valor ni hash); cada llamada queda en
  `mcp_llamadas` (herramienta, resultado, duración, cliente, y a quién se suplantó con `vista`), **sin argumentos**.
  Tope: 300 llamadas por minuto por token; la 301 recibe "Muchas consultas seguidas" y también queda registrada.
- **Qué mirar si algo falla:** 401 vacío = token ausente, mal formado, revocado o de usuario inactivo. `isError` "No
  existe ese programa" = fuera del alcance de esa persona (por diseño no distingue de un slug inexistente). Las IP de
  Anthropic `160.79.104.0/21` no deben estar bloqueadas por el firewall o la plataforma de despliegue.

## 9. Incidentes que enseñaron algo

| Fecha | Qué pasó | Lo que queda |
|---|---|---|
| 16-sep | `.env.local` apuntaba a producción mientras todos creían que era `dev`; cuatro migraciones se aplicaron directo a producción | antes de escribir, se mira el ref de la base, no el nombre de la variable |
| 18-sep | cinco enlaces de pago entraron a producción con un script que insertaba en crudo: cero filas de rastro | una fila de catálogo se crea por el molde, también desde un script (ADR 0029) |
| 18-sep | `seed:datos` corrido sobre producción insertó 3 productos duplicados | no se siembra una base viva |
| 18-sep | el menú de usuario tiraba la página entera al abrirse (un componente de Base UI fuera de su contenedor), con 543 tests en verde | una pantalla se prueba haciendo clic en todo lo que se abre, y un permiso forjando la petición |
| 20-sep | dos bugs con 669 tests en verde: un botón muerto y una función de `lib/` que nadie llamaba | antes de dar por probada una función, mirar quién la llama |
| 22-sep | al cambiar de driver se cayó el build: un componente de cliente importaba un módulo que arrastra la base | un componente `"use client"` no importa nada de `lib/db` |
| 23-sep | `next dev` murió con "Jest worker encountered 2 child process exceptions" tras levantar un segundo servidor sobre la misma `.next` | antes de arrancar un servidor, mirar si ya hay uno en el 3000 |
| 27-sep | agregar un cálculo en los Typeform activó `score` e insertó la columna "Score" en la O de las dos hojas; los Apps Script leen por posición y dejaron de clasificar leads nuevos, sin error, durante ~40 min (un lead real afectado, rescatado) | un cambio en Typeform se verifica mirando la fila 1 de la hoja después del primer envío; nunca reconectar la integración con Sheets. Detalle en `work/retia/apps-script-sheets/README.md` |
| 28-sep | al mudar la base a Supabase, el cron del sync corrió contra la base nueva y metió miles de leads sin envíos en producción | cambiar el `DATABASE_URL` de producción también redirige a los crons: revisar `vercel.json` en el mismo cambio |
| 14-oct | la sesión del Hub agregó `ad_id`, `adset_id` y `campaign_id` a los tres Typeform afirmando que "no rompía nada" sin leer la fila de arriba; el 30-sep el mismo tipo de cambio (`utm_id`) había corrido las columnas de las hojas. Se revirtió al minuto, sin envíos en medio, y se volvió a aplicar cuando desarrollo confirmó que las hojas ya no se usan. Medido el 15-oct: los closers sí seguían usándolas; se corrieron 3 columnas (Submitted = T, Token = U, Estado = V), en CA el enrutador dejó de clasificar y en TI escribió el Estado encima de `campaign_id` y copió sin fecha. El CRM no se afectó | antes de afirmar que un cambio en un borde no rompe nada, leer esta tabla y el README de los Apps Script |
| 15-oct | la cita de Calendly de un lead de TI (2-oct) no tenía llamada. El webhook sí la creó el 2-oct: la borró el corte en cero del 7-oct (203), y la recuperación del 8-oct solo trajo citas **futuras**. Medido contra Calendly (inicio desde el 1-oct): varias citas previas al corte siguen sin llamada: la mayoría de estudiantes ya vendidos y alguna cancelada de deals en Calificado (se dejan como historia, desarrollo), una prueba de desarrollo, y otras de personas que no estaban en el CRM porque el 208 filtró por la fecha del **formulario** (25 a 27-sep, antes de C3) y no por la de la cita (1 y 2-oct, ya en C3), o porque agendaron sin pasar por el formulario. Esas últimas se metieron el 15-oct con el ok de desarrollo, por las puertas del 208 (formulario rearmado desde Typeform, cita desde Calendly, `crearDealDesdeSuelta` para las que no tenían formulario): Agendado en C3, con la host de dueña y la llamada creada el día en que agendaron. Después del corte, 0 perdidas | un borrado masivo sobre `calls` se recupera sobre **toda** la ventana borrada, no solo lo futuro, y se mide contra Calendly antes de cerrar. Y una llamada recreada hoy cuenta como agenda de hoy (`metricas.md`, agendas por `created_at`) |
| 21-oct | Tactical y Confianza no tenían id del anuncio en ningún envío pago (salvo uno o dos en 14 días), sin un solo error. Los anuncios sí lo mandaban: el botón de postular de sus landings de Lovable copiaba una lista fija de cinco `utm_*` y botaba `utm_id`, `ad_id` y `fbclid`. La de ComunicArte además rellenaba `direct / organic` a quien llegaba sin UTM, así que esos leads contaban como orgánicos. Se arreglaron las cuatro el 21-oct (ADR 0099, enmienda) | una landing se prueba abriéndola con parámetros de prueba e interceptando el clic del botón, sin enviar el formulario; y en Lovable, Publish sube todo lo pendiente del proyecto, no solo el cambio: se identifica el proyecto por el dominio publicado antes de pegar un prompt |
| 31-oct | Daily Tech: las landings de Confianza, ComunicArte y Tactical siguen perdiendo campos UTM, y los anuncios mezclan la plantilla vieja y la nueva. Sin UTM completo no hay métrica por anuncio ni cruce con media. Quien mueve las landings es pauta A; el pedido a Paid va por el grupo de Paid, no por privado | cada cambio a una landing se cierra comprobando que el botón de postular pasa todos los UTM (mismo cuidado que el 21-oct); la alarma del 290 avisa de envíos pagos sin id |
| 12-nov | El proyecto de Vercel estaba en el plan Hobby y dejó de servir de ~00:17 a 19:40 UTC: ningún webhook entró y se perdieron las aplicaciones completas de los tres programas, sin un solo error en la base (que nunca se cayó). Volvió en el minuto en que gerencia pasó el equipo a Pro. Nadie se enteró hasta el 13-nov. Todas se recuperaron el 13-nov reenviándolas desde la API de Typeform por la ruta real del webhook (marcadas `recuperado-12nov-*` en `sobres_crudos`), con su deal, su closer y sus citas | el equipo de Vercel queda en Pro; desde el 13-nov Juanito avisa al grupo CRM Retia - Health cuando el CRM deja de responder (ADR 0130, ticket 425). Los parciales y los avisos de Calendly de esas horas no se recuperaron. Ese aviso se retiró el 1-ene-2027 (ADR 0130): hoy nadie avisa |
| 16-nov | Los leads de LiderArte (envíos de Dapta, del 10 al 16-nov) entraron sin nombre, sin un solo error: el paso `name` de Dapta manda `firstname` y `lastname` sueltos en `data` y el adaptador solo los unía si venían anidados. Se arregló el adaptador y se rellenó `submissions.nombre` desde `respuestas` y `leads.nombre` con la regla de `resumirEnvios`, solo donde estaba vacío. El mismo día se quitaron del formulario de LiderArte cuatro outcomes sin camino (cuotas y factura, con links de Stripe de relleno), sin tocar el webhook | al conectar un formulario de Dapta con un tipo de paso nuevo, mirar su primer sobre real en `sobres_crudos` y comprobar nombre, correo y teléfono en el lead antes de dar la fuente por buena |
| 27-sep | `npm ci` falla porque el lock no está sincronizado (faltan `@emnapi/runtime` y `@emnapi/core`); un `node_modules` viejo tira 46 tests por falta del driver `postgres` | reparar el lock con `npm install` y un commit; mientras tanto, `npm install --no-package-lock` |

## 10. Deuda que queda

- **Escalabilidad** (medida el 19-sep en la base de Neon): 15 MB en total; `people.raw` pesaba 551 bytes
  por persona. El almacenamiento no es el problema (un millón de leads son ~550 MB). Los techos reales:
  `change_log` crece con cada cambio y nadie lo poda; el traslado lee la hoja completa en memoria; y los
  comprobantes en foto (1 a 5 MB cada uno) van a Storage, no a la base. Desarrollo lo quiere en sesión propia.
- **Extraer los componentes grandes** (`mi-dia-registro`, dashboard y administradores) solo cuando haya
  una frontera de dominio estable (ADR 0033). Buena parte se reescribe igual en la etapa de UI.
- **Código muerto:** `lib/abonos/plataforma.ts` no lo importa nadie (verificado el 27-sep). Se señala,
  no se borra de paso.
- **`users.calendly_email` sin lector (28-sep, ticket 096):** la cuenta de Calendly pasó a la membresía
  (`miembros_programa.calendly_email`, migración 0038) y el campo salió del formulario. La columna sigue
  en el esquema; desde el 9-nov (401 M12) el molde de usuarios, la pantalla y el CLI ya no la leen ni la escriben,
  y quitarla es una migración.
- **Columnas sin uso tras retirar T2 (28-sep):** `sources.calificacion`, `submissions.calificacion` y
  `submissions.puntaje` siguen en el esquema, y `scripts/seed-datos.ts` todavía siembra
  `sources.calificacion`. Quitarlas es una migración; nadie la ha pedido.
- **Hashes de migraciones en la base:** las filas de `drizzle.__drizzle_migrations` de 0000 a 0020 no
  casan con los archivos porque se aplicaron desde un checkout de Windows (CRLF). Verificado el 28-sep:
  con CRLF casan todas, el contenido es idéntico y no hay que tocar nada. drizzle solo mira la última.
  Desde el 28-sep `.gitattributes` fuerza LF en `drizzle/*.sql` para que no vuelva a pasar.
- **Detectar que un lead desapareció de la fuente:** nunca se borra un lead (desarrollo, 19-sep); con el
  webhook deja de aplicar, salvo para el traslado.

## 11. Datos de validación

Las cifras de cierre de las cohortes C1 y C2, sacadas de las hojas reales, sirven para verificar cualquier motor de
métricas. No se guardan en el repo: están en los consolidados del equipo, y la app siempre las recalcula. Si el código da
otra cosa con los mismos insumos, el bug es del código.

La regla de esos consolidados: si el reporte del equipo y la hoja no coinciden, manda el reporte. En Tactical, los
matriculados de la C1 fueron más que los que pasaron por el registro de llamadas, y su ROAS de llamadas y el de
lanzamiento salen de motores distintos: no se mezclan.

Los reportes diarios del equipo contaban los leads por fecha UTC; los consolidados, por fecha de
Bogotá. Por eso las dos cuentas no coinciden día a día.

## 13. Scripts de una sola vez ya corridos

Una fila por script que escribió en producción y se borró del repo (`docs/agents/restricciones.md#scripts-de-una-vez`). El
código está en git, en el commit anterior al que lo borró.

| Fecha | Ticket | Commit que lo borró | Qué cambió |
|---|---|---|---|
| 30-dic-2026 | 588 | `10117bdd` | Copió a nuestro almacén las 470 miniaturas de Colecciones que el cockpit había guardado y cambió su dirección en `videos_referentes`. No cambió ningún otro dato |
| 10-dic-2026 | ADR 0157 | `65e1f295` | Pasó al SKU que vende los deals abiertos y sin abonos de Comunicarte y Tactical Investor cuyo lead volvió después de que cerrara la C3. Cada uno quedó con su nota y su rastro en `change_log`; no cambió etapa ni precio |
| 29-sep-2026 | 115 | `a4abdb93` | Guardó el envío de origen en los deals vivos que no lo tenían, con su rastro en `change_log` |
| 30-oct-2026 | 351 | `a4abdb93` | Cargó el gasto de Meta de los primeros días de octubre que el cron nunca leyó, y la TRM de esas fechas |
| 8-nov-2026 | 389 | `a4abdb93` | Creó los contactos (correo y teléfono) de las altas manuales que habían nacido sin ninguno |
| 3-dic-2026 | 502 | `a4abdb93` | Reconstruyó como filas propias las citas que una reagenda de Calendly había movido de fecha |
