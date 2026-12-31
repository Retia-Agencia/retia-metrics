## Feedback loops

**Local: typecheck y lint. Los tests: solo el CI del PR.**

| Qué | Comando | Dónde |
|---|---|---|
| Typecheck | `npm run typecheck` | local y CI |
| Lint | `npm run lint` | local y CI |
| Tests | `npm test` (Vitest, 6 shards) | solo CI |
| Build | `npm run build` (no necesita `.env.local`) | CI; local si tocas un componente cliente |
| App contra la base local | `npm run db:local` y `npm run dev:local` | local |
| App contra producción | `npm run dev` (**escribe en producción**) | solo con motivo |

### Tests

- 🩸 **Ningún test corre en local** (desarrollo, 20-nov): ni la suite, ni un archivo suelto, ni `test:cambios`, ni `test:humo`, en
  ninguna sesión, hija o agente. Compiten por la memoria de la máquina. **Excepción:** cuando el CI marca archivos en rojo, la
  sesión que los arregla puede correr solo esos, uno por uno (`npm test -- tests/x.test.ts`).
- **Todo cambio de código entra por PR.** La sesión hija abre el PR y no mergea. Desarrollo no aprueba PRs: la sesión padre lee el diff
  contra el ticket, espera el CI verde del último commit (con `main` traído si otro PR tocó sus archivos) y mergea. Un cambio solo
  de docs va directo a `main`.
- **CI** (`.github/workflows/ci.yml`): typecheck y lint, build y 6 shards de tests, 8 jobs; es verde solo si los 8 lo son. Corre en
  cada PR y cada push a `main`, e incluye los tests contra Postgres real (`DATABASE_URL_PRUEBA_POSTGRES`). Empujar otro commit
  cancela la corrida anterior. `main` no tiene protección: si queda en rojo, se arregla primero.
- **Base de los tests:** PGlite en memoria con todas las migraciones (ADR 0020), migrada una vez por corrida
  (`tests/helpers/volcado-global.ts`): una migración rota revienta la corrida entera. Cada archivo usa `crearBaseReutilizable()` en
  `beforeAll`, `await vaciar()` en `beforeEach` y `cerrar` en `afterAll`. `crearBaseDePrueba()` queda para las excepciones de
  `tests/base-por-archivo-guardian.test.ts`.
- Un programa de prueba **activo** se crea con `PROGRAMA_DE_PRUEBA` (`tests/helpers/programa-de-prueba.ts`): un programa nace
  inactivo y la base exige el token para activarlo (ADR 0068).
- Si `npm ci` falla por el lock, `npm install --package-lock-only` y commit del lock, nunca `--no-package-lock`. Muchos tests caídos
  por `drizzle-orm/postgres-js` es un `node_modules` viejo, no una regresión.

### Ver la app

- **Base local:** `db:local` levanta Postgres 17 en Docker con migraciones y seed; `npm run seed:recorrido` suma los casos para
  recorrer a mano (citas confirmadas, segunda cuenta de Meta, compras sin emparejar, sueltas, cobro). Es idempotente y solo corre
  contra la URL local.
- **Login local:** `dev:local` entra con solo un correo activo de `users`. Existe únicamente con `AUTH_LOGIN_LOCAL=1` y una
  `DATABASE_URL` local (`lib/db/es-local.ts`); en producción no se registra.
- **Un cambio de pantalla se verifica abriéndola** en `dev:local` y mirando la consola. Los previews de Vercel no tienen base.
- **Humo de la UI (ADR 0083):** `npm run test:humo` (Playwright) recorre cada pantalla con cada rol y aborta las escrituras de red.
  No corre en local y todavía no está en el CI.

### Mirar producción

- **Datos (desarrollo, 27-nov):** `psql "${DATABASE_URL_DIRECTA%%\?*}"` con las variables de `.env.local` (psql no acepta el
  `?pgbouncer=`), y cada consulta dentro de `begin read only; … rollback;`. `consultar_datos` y el resto del MCP son para los usuarios, no para
  diagnosticar: la sesión usa los tokens de `.env.local` (convenciones.md, «Acceso directo primero»). Escribir en producción pide el ok de desarrollo. Logs de Storage y de la API: conector de Supabase, proyecto `CRM Retia`.
- **Costo de una pantalla:** cada petición escribe `{"costo":{"ruta","consultas","identicas","nMasUno","msEnBase","ms"}}`. Se lee con
  `vercel logs --query costo --json --environment production --since 2h --until 1h --limit 1000`; la CLI 59 devuelve máximo 50 líneas,
  así que se parte la ventana hasta bajar de 50. Método y tabla: `docs/_archivo/estudio-rendimiento-y-conexion.md` §14.6. Tope de
  cada página: `tests/consultas-por-pagina.test.ts`.
- **Cuadre del Hub:** `npx tsx scripts/cuadre-del-hub.ts --programa comunicarte` compara el Hub contra las vistas de definición; abre
  una transacción `read only`.
- **El pooler no se prueba con carga contra producción.** Su test es `tests/conexion-pooler.test.ts`, solo en el CI.

### Windows

Si PowerShell bloquea `npm.ps1`, usa `npm.cmd`. Si Vite no puede escribir en `node_modules/.vite-temp`, agrega
`--configLoader runner` al comando de la excepción de arriba.
