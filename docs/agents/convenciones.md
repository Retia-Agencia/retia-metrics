## Conventions

- **Antes de agregar una consulta a una pantalla, mira su fila en el presupuesto** (445, 8-dic):
  `tests/consultas-por-pagina.test.ts` tiene un tope exacto de consultas por página y `docs/agents/contratos.md` las
  reglas (por conjunto con `inArray`, contar en SQL, una lectura por solicitud, nunca una consulta dentro de
  `.map(async`). Si la consulta sube el tope, justifícalo en el mismo commit; si cabe en una lectura que la página ya
  hace, amplía esa lectura. Busca primero qué quitar.
- **El gestor de paquetes es `npm`, no `pnpm`** (ADR 0001). Donde una instruccion diga `pnpm X`,
  corre `npm run X`.
- **`revalidatePath` NO refresca la pantalla que acaba de escribir.** Una server action que muta
  y quiere que la vista actual cambie llama `router.refresh()` en el cliente; `revalidatePath`
  sirve para las OTRAS rutas cuyo cache de ruta quedaria viejo. Y en una ruta dinamica se invalida
  por su **patron** con el tipo (`revalidatePath("/personas/[id]", "page")`), no por un path
  concreto ni con `"layout"` sobre un segmento que no tiene layout propio: eso no coincide con
  nada y **no falla, simplemente no invalida**. Costo un falso "no funciona" en el recorrido del
  18-sep, con la escritura correcta en la base y la pantalla mostrando el total anterior.
- **Next 16 renombro `middleware.ts` a `proxy.ts`.** El archivo vive en la raiz con ese nombre.
- **shadcn/ui corre sobre `@base-ui/react`, no sobre Radix.** Se usa `render={<Componente />}` en
  vez de `asChild`, y `onClick` en vez de `onSelect` en los items de menu. **Y Base UI es ESTRICTO
  con la composicion: una parte fuera de su contenedor lanza en tiempo de ejecucion, no en
  compilacion.** `DropdownMenuLabel` es `Menu.GroupLabel` y exige vivir dentro de un `Menu.Group` o
  un `Menu.RadioGroup`; suelto tira `MenuGroupContext is missing`. Eso paso de verdad (18-sep) y
  como el menu de usuario vive en el sidebar, **el error se llevaba puesta la pagina entera al
  ABRIR el menu**, con 543 tests en verde. Estuvo roto varios dias.
- 🩸 **El recorrido visual del 20-sep encontro DOS bugs con 669 tests en verde**, y los dos son
  del mismo tipo: **codigo que ningun test podia ver**. En este repo NO hay tests de componentes,
  asi que una condicion de `disabled` mal escrita deja un boton muerto sin que nada falle. Y una
  funcion de `lib/` **que nadie llama** puede estar mal desde el dia que se escribio: el conteo de
  referencias de un recurso miraba solo `reemplazaA` ("quien me reemplazo a MI"), asi que la
  version VIGENTE —la unica que el usuario toca— contaba CERO y se borraba, decapitando su
  historial con una FK `set null` que no protesta. **Antes de dar por probada una funcion de `lib/`,
  mira quien la llama: `grep` cuesta un comando.**
- **Cargar una pantalla no es probarla, y un "recorrido visual" que solo carga no sirve.** Lo que
  rompe en Base UI son las INTERACCIONES: abrir un menu, desplegar un select, abrir un dialogo.
  Ningun test de este repo ve un error de contexto de React en tiempo de ejecucion. Cuando revises
  una pantalla, **hace clic en todo lo que se abre**, y mira la consola del navegador.
- **Y para una regla de PERMISO, hacer clic tampoco alcanza: hay que forjar la peticion.** Mirar
  que el boton no aparezca prueba lo unico que un atacante no hace. Las dos reglas duras de arriba
  —"el rol se enforza en el servidor" y "esconder un boton no es seguridad"— estuvieron escritas
  meses sin que ningun recorrido las midiera. **Como se muerde una server action** (hecho el 18-sep
  con el 031): envolves `window.fetch` en la pagina para capturar la cabecera `Next-Action` al
  enviar el formulario UNA vez desde la vista que si puede; con ese id invocas la accion a mano,
  saltandote la interfaz entera, desde la vista que NO deberia poder. Se espera el mensaje de 403 y
  **la base sin moverse**. En el mismo viaje se prueba la otra mitad: meterle al cuerpo un `id`
  ajeno y comprobar que se ignora, porque el objetivo sale de la sesion y no del input.
  **Un contrato que nadie mordio es una creencia.**
- **`next-auth/jwt` solo re-exporta `@auth/core/jwt`.** La augmentacion de `JWT` tiene que
  declararse sobre `@auth/core/jwt` o no aplica (ver `types/next-auth.d.ts`).
- **`LayoutProps` / `PageProps` los genera `next build`.** No dependas de ellos: tipa las props a
  mano para que `tsc --noEmit` corra limpio sin build previo.
- 🩸 **Un cambio que toca un componente cliente (`"use client"`) corre `npm run build` antes de empujar** (2-oct, 142).
  Typecheck, lint y tests pasan con un import que mete la base al navegador: un cliente que importa un VALOR de un
  modulo de `lib/` que carga `lib/db` (aunque sea un nombre de etapa) revienta solo en el build de Vercel
  (`Module not found: 'fs'`). Paso el 2-oct con `components/admin/estados-llegada-admin.tsx` y la base ya migrada:
  produccion sirvio el codigo viejo contra la 0058 unos 5 minutos. Lo que un cliente necesita de `lib/` llega por
  props desde la pagina del servidor (como `nombreDeEtapa`); `import type` si se puede. En un worktree, `next build`
  corre con la copia APFS de `node_modules` (abajo), no con el enlace.
- 🩸 **Un servidor solo importa COMPONENTES de un archivo `"use client"`** (9-nov, ticket 360). Un valor que no es componente
  (constante, arreglo, función) exportado desde un archivo cliente llega al servidor como una REFERENCIA, no como el valor:
  `[...CLAVES_DE_FECHA_LISTA]` reventó Calls con "is not iterable" y typecheck, lint y 181 tests seguían en verde; solo se vio
  al abrir la pantalla. Lo que ambos lados necesitan vive en `lib/` sin `"use client"`, y el componente lo importa de ahí.
  Lo vigila `tests/frontera-cliente-guardian.test.ts` (nombre que no empieza con mayúscula+minúscula, o tipo, importado de un
  archivo cliente por un archivo de servidor). Y sigue valiendo la regla de arriba: tras tocar un componente cliente, `npm run
  build` y **abrir la pantalla** con la base local, mirando la consola.
- **Worktree para delegar: Turbopack no** (1-oct). Un worktree con `node_modules` enlazado
  (junction a la del checkout principal) corre typecheck y lint (los tests ya no corren en local, 20-nov), pero `next build` y `next dev`
  fallan ("Symlink ... points out of the filesystem root"). La build y el recorrido visual se hacen en el
  checkout principal tras commit en la rama. Para quitar el worktree, primero `rmdir node_modules` (borra el
  enlace, no la carpeta real) y después `git worktree remove`. Y **Next 16 deja UN solo `next dev` por
  carpeta**: si `dev:local` dice "Another next dev server is already running", mira de quién es el PID antes de
  matarlo (un `npm run dev` escribe en producción); una `next build` en la misma carpeta rompe un `dev` vivo.
  **Si el checkout principal está ocupado por otra sesión, el recorrido sale del worktree** (095, 1-oct): se
  cambia el enlace por una copia APFS (`rm node_modules && cp -cR <principal>/node_modules .`, unos 14 s y sin
  gastar disco) y `PORT=3095 npm run dev:local`. 🍪 **Dos `next dev` en `localhost` se pisan la sesión**: las
  cookies no distinguen puertos, así que el login de una pestaña tumba el de la otra (vuelves a `/login` sin
  error). Tampoco sirve `127.0.0.1`: Next dev responde 403 a sus propios recursos, la página no hidrata y los
  diálogos no abren. Entra por un subdominio de `localhost` (`app095.localhost:3095`), que tiene sus propias
  cookies; uno distinto por rol (`closer095.localhost`) para tener dos sesiones a la vez.
- **`experimental.staleTimes.dynamic = 15` (next.config.ts):** volver a una pestaña vista dentro de 15 s sale del caché de cliente; las escrituras propias (server action con `revalidatePath` o `router.refresh()`) lo purgan entero, pero un cambio externo (otro closer, webhook) se ve hasta 15 s tarde. No subirlo sin repetir la prueba A→B→A tras mutar.
- **Una herramienta del MCP no copia a su pantalla: la pantalla y la herramienta importan lo mismo (6-nov, ticket 348).**
  Listas de valores, esquemas de filtros, reglas de combinación y capacidades por rol viven en UN módulo de `lib/`
  (ej. `lib/queries/filtros-de-lista.ts`, `capacidadParaMetrica`). Nada de listas o enums escritos a mano si ya existen
  como tipo: se derivan, con un chequeo de exhaustividad en compilación en los dos sentidos para que agregar un miembro
  obligue a actualizar. La herramienta expone los mismos filtros que la app, no un subconjunto. Olor: un literal repetido
  entre `app/` y `lib/mcp/`. Es la regla del ADR 0012 aplicada al MCP: lo que crece no puede estar duplicado.
- **El Hub tiene cuatro pisos y cada cifra baja por ellos en orden.** `lib/queries` consulta, `lib/queries/vista-*` arma
  la vista de un periodo, `lib/hub` y `lib/metricas` la vuelven `CifraDeMetrica` sin tocar la base, y `lib/hub-programa` /
  `lib/hub-todos` componen la pantalla. La herramienta del MCP que responde lo mismo que una pantalla llama a la MISMA
  función de composición; si necesita menos, la función recibe qué secciones pedir. Una suma entre programas o un reparto
  por moneda es una regla del Hub y vive en `lib/hub/cifras-de-todos.ts`, nunca en la página. Lo que la pantalla y
  `resumen_del_hub` leen igual (lecturas comerciales, escalera, ROAS con su proyección) vive en
  `lib/hub-programa/resumen-del-programa.ts` y ambos lo llaman; la pantalla pide por sección y el resumen, todo. Deuda viva
  que no se copia: Cumplimiento y el desglose por SKU todavía los leen componentes (`components/metas`). Los totales de `/hub`
  viven en `lib/hub-todos/totales.ts` (`totalesDeTodos`). Las lecturas de Pauta (semáforo, tabla semanal, gráfica diaria,
  «sin origen» y el embudo por campaña) las hace `lib/hub-programa/cargar-datos-de-pauta.ts`; los componentes de
  `components/pauta` solo pintan, y el `after` que refresca el día en curso de Meta lo programa la página, no un componente.
- **Las capas van en una sola dirección: `app` → `components` → `lib` → `lib/db`.** (1) `lib/**` no importa
  `@/components/**` ni `@/app/**`, tampoco tipos. (2) `components/**` no importa `@/lib/db` ni `drizzle-orm`, salvo tipos: los
  datos llegan por props desde la página; de `app/` solo importa server actions (`acciones*.ts`), que es el patrón de Next.
  (3) `app/**` no importa `drizzle-orm`: la consulta va a `lib/`. (4) `lib/deals/**` y `lib/queries/saldo.ts` no tienen ciclos, y `lib/deals/**` tampoco `import()`. Lo vigila
  `eslint.config.mjs`, donde cada excepción es deuda nombrada con el hallazgo de la auditoría del 9-dic que la cierra: quien lo
  cierra borra su línea, y no se agrega otra.
- **La raíz de `lib/` es una lista cerrada:** `errors.ts`, `errors-zod.ts`, `format.ts`, `periodo.ts`, `rangos.ts`,
  `dias-habiles.ts`, `claves-de-fecha-lista.ts`, `nav.ts`, `filtros-alias.ts`, `programa-preferido.ts`,
  `programa-preferido-servidor.ts`, `identificadores.ts`, `monedas.ts`, `utils.ts` (solo `cn`). Un archivo nuevo va a la
  carpeta de su dominio (tabla en `restricciones.md#organizacion-por-dominio`). Los demás que hoy están en la raíz sobran y se
  mudan al tocarlos; sacar uno de la lista es libre, sumar uno exige decir por qué no tiene dominio. Lo vigila `eslint.config.mjs`
  (`retia/raiz-de-lib-cerrada`).
- **Un paquete no se instala antes del codigo que lo usa.** Instalar por adelantado es
  abstraccion especulativa (ADR 0006).
- **Dentro de una plantilla `sql` de drizzle, las columnas salen SIN calificar.**
  `sql`select count(*) from ${people} where ${people.programId} = ${programs.id}`` se renderiza como
  `select count(*) from "people" where "program_id" = "id"`: ese `"id"` resuelve a la columna de la
  tabla interna, la comparacion siempre da falso y **el conteo devuelve 0 sin lanzar ningun error**.
  Descubierto en el ticket 025, con un test que ya estaba escrito; sin ese test la pantalla habria
  mostrado ceros crebles. **No escribas subconsultas correlacionadas con la plantilla `sql`**: agrupa
  aparte y une en memoria, que a esta escala es gratis y se lee correcto. Dentro de una consulta de
  UNA sola tabla la plantilla es segura, porque no hay ambiguedad que resolver.
  **Afinado el 19-sep midiendolo, porque la regla de arriba esta escrita mas ancha de lo que es:**
  lo que desactiva la calificacion es meter una TABLA en la plantilla (`${people}`), no la plantilla
  en si. Una plantilla que solo referencia columnas las sigue calificando —`sql`${deals.etapa}``
  dentro de un select con join se renderiza `"deals"."etapa"` (el ejemplo original era `sync_runs`, que ya no existe), comprobado con
  `.toSQL()`—. La conducta practica no cambia (**nada de subconsultas correlacionadas**), pero no
  hay que desconfiar de un cast de tipo sobre una columna ni "arreglarlo" a ciegas. Si dudas,
  imprime `query.toSQL().sql`: cuesta un comando y responde de verdad.
- 🩸 **Un `Date` nunca va interpolado en una plantilla `sql`: usa `gte`/`lt`/`eq` de drizzle.** La
  plantilla le manda el valor crudo al driver y depender de su conversion implicita no es portable:
  el driver anterior, postgres-js, lo rechazaba con `ERR_INVALID_ARG_TYPE`, mientras PGlite y `pg` lo
  aceptan. Los operadores pasan el valor por el mapeo de la columna. Estuvo en `leerHechos` de `moverEtapa` y salio
  el 28-sep sembrando la base local del 113, no en un test.
- **La base es Supabase y se usa por `drizzle-orm/node-postgres` (`pg`), con transacciones de verdad**
  (ADR 0047, 22-sep; antes era Neon con `neon-http`, sin transacciones). La app entra por el
  **pooler en modo transaction (6543)**, con un pool por proceso y tope de 5 conexiones;
  `drizzle-kit` por la conexion de **5432** (`DATABASE_URL_DIRECTA`). `ejecutarJuntas` es una
  transaccion real y corre **en orden**; quien necesite leer y decidir dentro de la misma
  transaccion usa `db.transaction` directo. **La exclusion mutua sigue viviendo en un indice
  unico**, no en `pg_advisory_lock`: con el pooler en modo transaction un lock de sesion no
  sobrevive entre consultas. **Molde estrenado por el sync (hoy retirado; ADR 0005):** el INSERT de la
  corrida era el candado, contra un indice unico parcial `WHERE estado = 'corriendo'`. Si necesitas
  exclusion mutua en otra parte, ese sigue siendo el molde: no hay candado que pedir ni que acordarse de soltar.
  Un script de `scripts/` **sale con `process.exit`**: `pg` deja el pool abierto y el
  proceso se queda colgado.
- **UN solo proyecto de Supabase, "CRM Retia" (ref `<ref-del-proyecto>`), y ES produccion**
  (desarrollo, 28-sep; enmienda el ADR 0047, que pedia `dev` y produccion). No hay base de pruebas: local
  (`npm run dev`, los scripts, `db:migrate`) escribe en la base real. **Los previews de Vercel no tienen
  `DATABASE_URL` a proposito** y se trabaja todo en `main`. La regla de desarrollo: **asegurar la integridad
  antes de publicar.** En la practica: (1) una migracion se prueba primero en PGlite, que aplica TODAS
  las migraciones en cada `npm test` del CI, y su SQL se lee antes de aplicarla; (2) nada entra a `main`
  sin un PR con el CI verde (desde el 20-nov ningún test corre en local, Feedback loops); (3) toda escritura de
  datos a mano o por script pide el ok de desarrollo; (4) antes de escribir, **mirar el ref dentro de la
  connection string** (`postgres.<ref>@...`), no el nombre de la variable. Lo que PGlite no ve y solo
  aparece en la base real: el pooler (`prepare: false`). 🩸 **La Data API de Supabase va APAGADA**:
  publica las tablas por REST con una llave anonima y la app no la usa.
- 🩸 **El SQL que genera `drizzle-kit` se LEE antes de aplicarlo, siempre.** Medido en la 0020
  (22-sep): de los cuatro defectos que traia, dos eran destructivos y dos la hacian fallar.
  (1) Expresaba el renombre `people` -> `leads` como `DROP TABLE ... CASCADE` + `CREATE TABLE`,
  que habria borrado 2.059 leads en `dev` y 4.791 en `production`; (2) ponia los `DROP CONSTRAINT`
  DESPUES del `DROP TABLE ... CASCADE` que ya se los habia llevado; (3) creaba el indice unico
  parcial de `sources` ANTES de desactivar la fuente vieja, con dos activas en la base; (4) dejaba
  las 271 filas de `change_log` hablando de una tabla que ya no existe. **Un `generate` es un
  borrador, no una migracion.** Reescribirla a mano no rompe el snapshot: el snapshot describe el
  esquema FINAL, no el camino.
- **Cuando `drizzle-kit generate` pregunta si algo es un renombre, la opcion por defecto (la
  primera) es SIEMPRE `create`.** Contestar eso en todo y arreglar el SQL despues es mas seguro que
  intentar acertar el rename en el prompt: un rename mal contestado escribe un `ALTER` que parece
  correcto. Si la sesion no tiene TTY, `generate` **falla en vez de colgarse** (lo dice
  explicito) — hay que darle un pty.
- **Las migraciones las genera y aplica la sesion principal, nunca un subagente** (desarrollo, 17-sep).
  Un agente delegado (Kiro, Codex) implementa codigo y tests, pero no corre `db:generate` ni
  `db:migrate`. `drizzle-kit generate` es interactivo: si una columna se va y otra llega en el
  mismo cambio pregunta si es un renombre, y un agente sin terminal se queda colgado ahi.
- **`drizzle-kit generate` y `migrate` estan permitidos en `.claude/settings.json`; `push` y `drop`
  estan DENEGADOS.** `push` aplica el esquema directo contra la base sin dejar archivo de
  migracion: se salta el historial, el journal y la revision, que es justo la disciplina que este
  repo enforza. `drop` borra migraciones. Ninguno de los dos se usa aqui.
- 🩸 **Una migracion con DDL sobre una tabla caliente empieza con `SET lock_timeout = '5s';`** (29-sep,
  0043). Un `ALTER TABLE` pide candado exclusivo y, mientras espera, **deja en fila toda lectura de esa
  tabla**: la 0043 espero 2 minutos detras de una transaccion de ensayo abierta 1h20m y congelo `leads`
  dos veces hasta que el `statement_timeout` la cancelo. Con `lock_timeout` falla en 5 s y se reintenta.
  Antes de aplicar, mirar `pg_stat_activity` por transacciones largas (`idle in transaction` incluido), y
  **un ensayo contra produccion no se deja abierto**. Y si la migracion QUITA columnas, primero se
  despliega el codigo sin ellas: drizzle las pide por nombre en cada `select()`.
- **Un `CHECK` nuevo se crea despues de arreglar los datos**, en la misma migracion. El de la
  0009 habria fallado con las cohortes activas que estaban sin inicio de ventas.
- **Trabajo en paralelo: olas de tickets listos, varias sesiones por persona** (1-oct, `docs/_archivo/plan-reparto.md`
  §1): se ordenan solo las migraciones (una cola), los archivos calientes (un dueño por ola) y las decisiones.
- **Trabajo en paralelo: el reparto se hace por ARCHIVOS, no por el grafo de dependencias**
  (17-sep, tres sesiones sin choques). Los puntos de colision son las migraciones (journal +
  snapshot + `schema.ts`), `docs/tasks/README.md`, `docs/agents/handoff.md` y los commits. Cada
  sesion commitea nombrando sus archivos (nunca `git add -A`), nadie toca el tracker ni el
  handoff, y un coordinador revisa contra el "Done cuando", marca y migra. No van juntos dos
  tickets que escriben la misma logica ni dos que necesiten migracion.
- **Un fallo por timeout en el CI no es una regresion.** Los tests con PGlite aplican todas
  las migraciones; con varias sesiones compitiendo por la maquina el suite se cae en cascada por
  el reloj. Re-corre el job del CI antes de investigar (`testTimeout` y `hookTimeout` en 20s).
- Ningún test corre en local: el CI del PR corre la suite (ver docs/agents/feedback-loops.md). Y quien delega a un agente lo detiene por su
  tarea (en Claude Code, `TaskStop`), no matando sus procesos: el agente vivo los relanza.
- 🔑 **Todos los devs comparten el MISMO `.env.local` (29-sep, desarrollo): una sesion puede consultar Typeform y
  Calendly por API sin pedirle nada a nadie.** Los tokens son de dev, **ninguna ruta de la app los lee**
  (en produccion el token de Calendly vive en la base, ADR 0057). Que hay y que se puede hacer, verificado
  el 29-sep solo con lecturas:
  - `DATABASE_URL` / `DATABASE_URL_DIRECTA`: la base de produccion (ref `<ref-del-proyecto>`). Leer: libre.
    Escribir: pide el ok de desarrollo y se mira el ref antes.
  - `TYPEFORM_TOKEN`: token personal **por cuenta, no por programa**. Ve los forms de los tres programas (Comunícate con Confianza `E5F4chVT`, Tactical `GmPGBOf9`,
    ComunicArte `nkMLdeh8`), sus campos, variables, webhooks y respuestas (~3.100 y ~2.700), y ademas otros
    forms ajenos a Retia. **No es frontera de programa:** el script pasa siempre el form id explicito. Sus
    scopes no se ven por API: si una escritura da 403, falta `forms:write`.
  - `META_SYSTEM_TOKEN` (14-oct): el usuario del sistema `retia-insights` del portafolio Agencia Retia Growth, **solo
    `ads_read`** (lee gasto, árbol y agendas del pixel; no puede tocar campañas). Ve las 7 cuentas publicitarias. Usa
    `https://graph.facebook.com/v26.0` (sin versión falla). La app no lo lee: en producción vive en la base (119).
  - `CALENDLY_ACCESS_TOKEN_COMUNICARTE`, `CALENDLY_ACCESS_TOKEN_TACTICAL` y `CALENDLY_ACCESS_TOKEN_COMUNICATE_CONFIANZA` (5-oct): uno por programa, de una cuenta
    OWNER de su organizacion. Ven miembros, tipos de evento, citas y webhooks de esa organizacion. Cada
    programa usa SU token: nunca uno para consultar el otro. `CALENDLY_PAT_LOCAL_*` no se usa.
    **14-nov:** el programa AI Second Brain Jurídico (EstadoX) se retiró del CRM por completo (base, `CALENDLY_ACCESS_TOKEN_SB_JURIDICO` y
    `FORM_30X_API_KEY` de `.env.local` y de Vercel); sigue vivo fuera del CRM (HubSpot). Ya no hay fuente `form30x` ni variable de Form30x:
    `lib/form30x/` queda sin uso y se retira en un ticket aparte (ADR 0092 y 0093). Respaldo de lo borrado, fuera del repo:
    `work/retia/backups/second-brain-juridico-2026-11-14.json`.
  - **Acceso directo primero (desarrollo, 19-dic):** desarrollo es developer; trabajando en el repo, una sesión lee la base y las APIs
    (Supabase, Calendly, Typeform, Meta, Dapta) con los tokens de `.env.local`, no por el MCP del CRM: es más rápido y ve todo.
    El MCP queda para probar el MCP y para escrituras de negocio (deals, abonos, llamadas), porque sus acciones dejan rastro con
    actor y vista previa; un `UPDATE` a mano se salta ese rastro. Dapta no tiene token en `.env.local` todavía.
  - **Reglas:** leer es libre; **crear, editar o borrar en Typeform, Form30x, Calendly o la base pide el ok de desarrollo**
    (un webhook o un form editado por API se ve igual que uno bueno y no lanza error). Nunca imprimir un token
    ni pegarlo en un commit, un ticket o el chat: se comprueba por presencia o por lo que devuelve la API. Usa
    `node` con `fetch`, no el Python del sistema (falla el certificado SSL en la maquina de desarrollo). Un script
    desechable se escribe en `scripts/`, se corre y se borra, sin commitearlo. Nunca `vercel env pull`.
- **Idioma:** UI en espanol. Nombres de variables, tablas y archivos sin acentos, consistentes.
  Mensajes de commit en espanol.

## Documentación y comentarios

**Comentarios en código**
- Comenta solo el porqué que el código no puede decir: una restricción externa, un bug que la forma evita, una decisión
  contraintuitiva. Nunca el qué: si el nombre o el tipo lo dicen, no se comenta.
- Nada de historia en el código: ni números de ticket, ni fechas, ni nombres de personas, ni "antes…", "se retiró". Eso vive
  en el commit y en el ticket. Un ADR se cita solo si la línea no se entiende sin él, y como máximo una vez por archivo. Dos
  excepciones: un test de regresión o un guardián dice en una línea qué incidente atrapa (`tests.md`), y una excepción del
  lint nombra el hallazgo o ticket que la cerrará.
- Nada de JSDoc en funciones o campos internos con tipos claros. JSDoc solo en lo que exporta un contrato que otros consumen
  (MCP, rutas públicas) y solo si añade algo al tipo.
- Encabezado de archivo solo si el nombre no basta o una regla lo pide (archivo de más de 600 líneas, test de base que
  explica por qué no es puro), y como máximo 2 líneas.
- Una regla global (`AGENTS.md`, `restricciones.md`) no se repite en un comentario: la vigila su guardián.
- Explicar una métrica ("qué mide, cómo se calcula") va en su ficha de `lib/metricas/registro.ts`, nunca en un comentario ni
  en un texto a mano de un componente.
- Si tocas una función, el comentario que la acompaña queda cierto en el mismo commit o se borra. Los comentarios viejos que
  incumplen esto se limpian por carpeta en su propia tanda, no de paso en otro PR.

**ADR**
- Se escribe solo si se cumplen las tres: es difícil de revertir (esquema, contrato público, modelo de dominio, permisos),
  sorprendería a quien llegue, y hubo alternativas reales, que se escriben en su sección "Descartado".
- No merece ADR: cómo se pagina, cómo se nombra un rótulo, el orden de una pantalla, el detalle de una fase. Va en el ticket.
- Un ADR que cambia otro lo reemplaza entero o lo enmienda en el mismo commit, con el estado y el índice del viejo al día
  (N8, `restricciones.md#norte-de-las-metricas`). El índice lo exige `tests/adr-de-las-filas.test.ts`: cada archivo con su fila, y
  lo reemplazado o retirado fuera de "Vigentes".

**Tickets**
- Un ticket por trabajo que no cabe en una sesión o que otra persona debe poder retomar. Tope 80 líneas; si crece, se parte.
  Si crea algo nuevo, su encabezado lleva la prueba de necesidad (`restricciones.md#prueba-de-necesidad`).
- El estado vive solo en el `status:` del archivo, con su razón al lado. `docs/tasks/` tiene solo tickets abiertos y su README los
  lista sin estado.
- El cierre sigue N9, en un solo commit: casillas marcadas con evidencia, `status: done`, `git mv` a `docs/_archivo/tasks/` y fila
  fuera del README (lo vigila `tests/tracker-coherente.test.ts`).

**Docs**
- Una cosa se define en un solo lugar; los demás enlazan. Si te descubres copiando un párrafo, enlaza.
- Un acta, una auditoría o un plan se archiva en `docs/_archivo/` cuando sus decisiones ya son ADR o tickets, con su línea en
  `docs/_archivo/MANIFEST.md`. Lo archivado no se actualiza ni se cita como regla.
- Topes: `AGENTS.md` 120 líneas, `contratos.md` 100, `handoff.md` 150, `feedback-loops.md` 100, `skills.md` 60, `docs/tasks/README.md` 100. Superar un tope obliga a quitar antes de agregar.
