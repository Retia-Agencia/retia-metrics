# Auditoría 2026-12-09, frente 1: arquitectura

Alcance: `lib/`, `app/`, `components/`, `scripts/`, `tests/`, `lib/db/schema.ts`, `drizzle/`, contrastados con
`AGENTS.md` y `docs/agents/{restricciones,contratos,convenciones,feedback-loops,tests}.md`. Solo lectura del código.
Método: grafo de importaciones de 1.414 archivos `.ts/.tsx` (8.674 aristas, resolviendo `@/` y rutas relativas;
36 sin resolver, todas a `.css` o `.json`), `wc`, `grep -c` e historial de git. Las cifras de fan-in cuentan
archivos importadores distintos.

## Resumen ejecutivo

El dominio central está bien protegido (vigencia, motor de etapas, MCP sin SQL propio, 42 reglas de lint de
negocio), pero la **arquitectura** no tiene guardián y las reglas de estructura escritas ya no describen el código.
Los cinco problemas más graves:

1. **A-02** El núcleo de dinero del Deal (líneas, abonos, saldo, comisión, `moverEtapa`) es un ciclo de 6 módulos escondido con `await import()`.
2. **A-04** El resumen del Hub se orquesta dos veces (pantalla y MCP) con cableado distinto; ya difieren en el corte de ROAS.
3. **A-01** `lib/` es una matriz capa × dominio no escrita: un dominio vive en 4 o 5 carpetas y `lib/queries` pasó de 41 a 100 archivos desde que se dijo "se migra al tocarlo".
4. **A-17** Cero reglas de capa en lint o tests: nada impide `lib → components`, ciclos, SQL en `app/` ni archivos nuevos en la raíz de `lib/`.
5. **A-11** Reglas de negocio en rutas: la suma entre programas y la caja por moneda se deciden en `app/(app)/hub/page.tsx`; las acciones de la ficha del deal hacen 11 consultas propias.

## Mapa real del repo

Líneas y archivos medidos con `find ... | wc -l` el 9-dic. "Responsabilidad real" es lo observado en el código,
no lo que dice `docs/structure.md`.

| Carpeta | Responsabilidad real observada | Líneas | Archivos | Dominio CRM |
|---|---|---:|---:|---|
| `lib/queries/` | Lecturas SQL de todos los dominios, más ensamblado de vistas (`vista-*.ts`), parseo de filtros de URL (`filtros-de-*.ts`) y armado de URLs (`urlDeLista`, `vista-metrica.ts:86`). 13 archivos no tocan la base | 23.410 | 100 | todos (capa técnica) |
| `lib/mcp/` | Servidor MCP: herramientas de lectura, 51 acciones de escritura con vista previa, token, sesión, bitácora | 10.090 | 91 | gerencia vía MCP |
| `lib/deals/` | Motor de etapas, líneas, abonos, llamadas del deal, permisos de deal, loaders de pantalla | 8.482 | 55 | Deal, dinero |
| `lib/catalogo/` | Escrituras por molde de entidades configurables, más `usuarios.ts` (1.293 líneas) y 6 `*-para-accion.ts` solo del MCP | 6.490 | 32 | configuración |
| `lib/db/` | Esquema (3.216 líneas, 76 tablas, 30 enums), conexión, medidor, memoria por solicitud | 4.322 | 13 | plataforma |
| `lib/calendly/` | Webhook, emparejar y colgar llamadas, escritura a la API de Calendly | 4.135 | 21 | llamadas |
| `lib/ingesta/` | Adaptadores de formularios, caja negra, procesar sobre, identidad del lead | 3.616 | 18 | entrada de leads |
| `lib/pauta/` | Sincronización Meta, cortes, cifras de pauta, día en curso | 2.816 | 26 | pauta |
| `lib/metricas/` | Registro tipado de métricas (`registro.ts` 1.737), contrato `Cifra` puro | 2.534 | 6 | Hub |
| `lib/migracion/` | Traslado desde Sheets y del cockpit, con deshacer | 2.185 | 13 | traslado (una vez) |
| `lib/auth/` | Roles, capacidades, guardas, alcance, vista ("ver como") | 1.849 | 15 | plataforma |
| `lib/hub/` | Funciones puras: datos ya consultados a `CifraDeMetrica` y sus explicaciones | 1.598 | 18 | Hub |
| `lib/hub-programa/` | Loader de `/p/[programa]/hub` (consulta y compone) | 567 | 3 | Hub |
| `lib/hub-todos/` | Loader y filtros de `/hub` (todos los programas) | 302 | 4 | Hub |
| `lib/semaforo/`, `lib/reporte-whatsapp/`, `lib/pendientes-de-closer/`, `lib/avisos-cs/`, `lib/cierre-de-ventas/` | Textos y cálculos para Juanito (WhatsApp) | 2.640 | 22 | avisos |
| `lib/atribucion/` | Canal, UTM, emparejar origen | 1.005 | 13 | origen |
| `lib/mi-espacio/` | Loader y secciones de Mi espacio | 938 | 10 | perfil del closer |
| `lib/ajustes/`, `lib/programa/`, `lib/calls/`, `lib/inbox/`, `lib/leads/`, `lib/students/`, `lib/recursos/`, `lib/nerd-stats/`, `lib/media/` | Mayormente `cargar-datos.ts` de una pantalla (22 archivos `cargar-datos.ts` en total, 1.163 líneas) | ~1.700 | ~35 | la pantalla homónima |
| 13 carpetas de 1 archivo | `crm`, `mutations`, `closers`, `typeform`, `salud`, `retencion`, `programa`, `llamadas`, `calls`, `inbox`, `notificaciones-calendly`, `abonos` (2), `recursos` (2) | ~1.700 | 15 | variado |
| raíz de `lib/` | 26 archivos sueltos: formato y reloj de Bogotá, errores, periodo, navegación y ~10 piezas del Hub (ver A-13) | 2.607 | 26 | ninguno claro |
| `app/` | Páginas, 37 archivos `acciones*.ts` (server actions, 3.920 líneas), route handlers de webhooks, crons, MCP, OAuth | 13.099 | 132 | coordinación (con fugas, A-11) |
| `components/` | UI por dominio en subcarpetas, 31 archivos sueltos en la raíz; 5 componentes de servidor que consultan la base | 25.268 | 174 | UI |
| `scripts/` | Seeds, traslados, backfills de un solo uso (`376-*.ts`, `rellenar-*.ts`, `respaldo-463.ts`) | 5.157 | 36 | operación |
| `tests/` | 452 archivos `*.test.ts` planos (sin subcarpetas de dominio), 283 levantan PGlite | 84.348 | 469 | todos |
| `drizzle/` | 183 migraciones SQL | n/a | 183 | esquema |

### Raíz de `lib/` (26 archivos)

| Archivo | Qué hace | Importadores (sin tests) | Dominio real |
|---|---|---:|---|
| `format.ts` | Números, dinero, y 9 funciones de reloj de Bogotá (`hoyEnBogota` :227, `instanteDeBogota` :238) | 195 | transversal |
| `errors.ts`, `errors-zod.ts` | Errores de app y traducción de zod | 152, 46 | transversal |
| `periodo.ts`, `rangos.ts`, `dias-habiles.ts`, `claves-de-fecha-lista.ts` | Periodo A/B, rangos, calendario hábil | 38, 9, 45, 5 | transversal (fechas) |
| `nav.ts`, `filtros-alias.ts`, `programa-preferido*.ts` | Navegación y URL | 23, 2, 13 | transversal (navegación) |
| `identificadores.ts`, `monedas.ts`, `dinero.ts` (4 líneas) | Id opaco, monedas, redondeo | 4, 3, 2 | transversal |
| `utils.ts` | `cn` de shadcn/Tailwind | 29 | UI (nombre genérico) |
| `busqueda-sin-tildes.ts` | Búsqueda sin tildes, mitad TS y mitad SQL | 9 | búsqueda |
| `vocabulario-metricas.ts`, `cobertura.ts`, `contexto-de-cifra.ts`, `criterios-de-closer.ts`, `escalones.ts`, `variacion.ts`, `series-pasos.ts`, `series-alineadas.ts`, `leads-calidad.ts` | Nombres, cobertura, escalera, gráficas y textos del Hub | 28, 18, 0, 1, 4, 1, 4, 0, 2 | Hub / métricas |
| `tiempos.ts`, `cohortes-por-defecto.ts` | Timeouts de conexión; valor por defecto de una columna | solo `lib/db` | `lib/db` |

## Matriz de dependencias entre carpetas de `lib/`

Celdas con 10 o más importaciones (archivo a archivo, incluye `import type`). Fila importa de columna.

| De \ A | db | (raíz) | queries | deals | auth | catalogo | crm | atribucion | cohortes | pauta | metricas | calendly |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| queries | 213 | 74 | | **64** | 12 | 10 | | 35 | 25 | **21** | | |
| mcp | 42 | 68 | 76 | 115 | 39 | 28 | | | | | | |
| deals | 85 | 52 | **43** | | 23 | | 31 | | | | | |
| catalogo | 86 | 41 | | | 15 | | 12 | | | | | |
| pauta | 32 | 19 | **16** | | | | | | | | 10 | |
| calendly | 31 | 11 | 10 | **16** | | | | | | | | |
| hub | | 10 | 20 | | | | | | | | 18 | |
| hub-programa | | | 22 | | | | | | | | | |
| hub-todos | | | 12 | | | | | | | | | |
| metas, mi-espacio | 6, 11 | | 15, 12 | | | | | | | | | |
| deshacer | | | | 13 | | | | | | | | |
| ingesta, auth, oauth, migracion, pagos, media, atribucion | 20, 17, 12, 12, 12, 12, 11 | | | | | | | | | | | |

En negrita, las dos direcciones de un mismo par. Fan-out por carpeta (carpetas de `lib` distintas que importa):
`queries` 23, `mcp` 20, `deals` 17, `catalogo` 15. Fan-in: `db` 48, `queries` 39, raíz 39, `auth` 25, `catalogo` 20.

### Ciclos

- **Entre carpetas (pares en las dos direcciones, incluye tipos): 33.** Los de más peso: `queries ↔ deals` (64/43),
  `queries ↔ pauta` (21/16), `deals ↔ calendly` (8/16), `queries ↔ atribucion` (35/1), `queries ↔ cohortes` (25/1),
  `queries ↔ hub` (1/20), `raíz ↔ queries` (4/74), `ingesta ↔ deals` (7/3), `ingesta ↔ sheets` (7/3),
  `oauth ↔ mcp` (5/3), `deshacer ↔ deals` (13/2), `auth ↔ deals` (1/23), `programas ↔ catalogo` (4/2).
- **Entre archivos, contando tipos: 6 componentes fuertemente conexos.** El de `lib/queries` (9 archivos:
  `dashboard`, `metricas-filtros`, `hechos/*`, `tasas-del-grupo`, ...) es solo de tipos: `metricas-filtros.ts:9,19`
  importa `Alcance` y `Rango` de `dashboard.ts` (ver A-03).
- **Entre archivos, solo importaciones de valor: 1 ciclo real, el núcleo de dinero** (A-02):
  `lib/deals/{abonos, lineas, comision-de-linea, mover-etapa, valor-vendido}.ts` y `lib/queries/saldo.ts`.

### Los 22 archivos más conectados

| Archivo | Líneas | Fan-in (sin tests) | Fan-in (con tests) | Fan-out |
|---|---:|---:|---:|---:|
| `lib/db/tipos.ts` | 15 | 315 | 605 | 1 |
| `lib/db/schema.ts` | 3.216 | 284 | 571 | 2 |
| `lib/format.ts` | 339 | 195 | 218 | 0 |
| `lib/auth/roles.ts` | 434 | 161 | 174 | 1 |
| `lib/db/index.ts` | 154 | 157 | 160 | 4 |
| `lib/errors.ts` | 42 | 152 | 187 | 0 |
| `lib/queries/vigente.ts` | 92 | 117 | 134 | 0 |
| `lib/deals/etapas.ts` | 236 | 90 | 129 | 1 |
| `lib/auth/vista.ts` | 255 | 63 | 65 | 6 |
| `lib/db/por-solicitud.ts` | 153 | 57 | 64 | 2 |
| `lib/crm/rastro.ts` | 289 | 56 | 62 | 5 |
| `lib/auth/guards.ts` | 249 | 54 | 59 | 7 |
| `lib/queries/metricas-con-filas.ts` | 1.448 | 24 | 63 | **35** |
| `lib/queries/dashboard.ts` | 1.086 | 38 | 70 | 19 |
| `lib/queries/vista-metrica.ts` | 566 | 32 | 48 | 20 |
| `lib/deals/mover-etapa.ts` | 1.097 | 26 | 52 | 20 |
| `lib/queries/ficha-deal.ts` | 931 | 25 | 31 | 26 |
| `lib/queries/hechos/pauta-semanal.ts` | 974 | 16 | 28 | 31 |
| `lib/mcp/acciones/index.ts` | 125 | 4 | 6 | **44** (registro, esperado) |
| `lib/mcp/acciones/tipos.ts`, `lib/mcp/herramientas/tipos.ts` | | 46, 46 | | 7, 3 |
| `lib/errors-zod.ts` | 36 | 46 | 46 | 1 |

Lectura: los módulos que todos importan son pequeños y estables (tipos, formato, errores, roles, vigencia): bien.
Los únicos con fan-in y fan-out altos a la vez son lecturas grandes del Hub (`metricas-con-filas`, `dashboard`,
`vista-metrica`, `ficha-deal`, `pauta-semanal`) y `mover-etapa`: ahí se concentra el riesgo de cambio.

## Hallazgos

### A-01. `lib/` es una matriz capa × dominio que ninguna regla describe
- **Qué:** la regla dice "por dominio, no por tipo técnico", pero `lib/` está organizado a la vez por capa (`queries`, `catalogo`, `mcp/acciones`, `mutations`) y por dominio, y un mismo dominio vive en 4 o 5 lugares.
- **Dónde:** `docs/agents/restricciones.md:269-276`; `docs/adr/0033-estructura-por-dominio-y-extracciones-incrementales.md:25-27` (el propio ADR nombra `queries`, `mutations` y `catalogo` como destinos); `docs/structure.md:364-366`.
- **Evidencia:** objetivos vive en `lib/objetivos/` (3 archivos), `lib/queries/objetivos.ts`, `lib/catalogo/objetivos.ts`, `lib/mcp/acciones/objetivos.ts` y `app/(app)/p/[programa]/programa/acciones-objetivos.ts`. Igual patrón para recursos, cohortes, programas, leads, inbox, metas, alertas y nerd-stats. `lib/queries` tiene 100 archivos y 23.410 líneas de todos los dominios. `structure.md:364-366` reconoció el olor el 2-oct y decidió "se migran cuando un ticket toque su componente"; desde entonces (git, `git ls-tree` por fecha): `lib/queries` 41 → 72 → 104 archivos (2-oct, 1-nov, 1-dic), carpetas de `lib` 14 → 54, raíz de `lib` 11 → 26.
- **Por qué importa:** quien agrega una cifra o una acción no sabe dónde ponerla, así que la pone donde vio la última; eso es lo que produce las segundas definiciones que la regla "definición única" intenta impedir.
- **Severidad:** alta.
- **Acción:** no mover código. Reescribir la regla para que describa la matriz real con una tabla "dónde va cada cosa" (texto listo abajo, propuesta P-1) y congelar la deriva con A-17. Mover solo cuando una frontera se mida (regla de crecimiento medido).
- **Esfuerzo:** S. **Riesgo de romper:** nulo (solo documentación).

### A-02. El núcleo de dinero del Deal es un ciclo escondido con `await import()`
- **Qué:** líneas, abonos, saldo, comisión, valor vendido y `moverEtapa` se importan entre sí en círculo; tres aristas del círculo se esconden como importaciones dinámicas.
- **Dónde:** `lib/deals/lineas.ts:10` (importa `./abonos`), `:45` (`await import("./comision-de-linea")`), `:378` y `:396` (`await import("@/lib/queries/saldo")`), `:422` (`await import("./mover-etapa")`); `lib/deals/abonos.ts:13`; `lib/deals/mover-etapa.ts:20` y `:841` (`await import("./llamadas")`); `lib/deals/valor-vendido.ts:8`; `lib/queries/saldo.ts:6` (importa `esLineaVendida` de `lib/deals/lineas.ts:24`).
- **Evidencia:** análisis de componentes fuertemente conexos con solo importaciones de valor: un único ciclo en todo `lib/`, de 6 archivos y 2.405 líneas (`lineas` 443, `abonos` 628, `mover-etapa` 1.097, `saldo` 237, más `comision-de-linea` y `valor-vendido`). Fuera de este núcleo, `lib/` no tiene ciclos de valor.
- **Por qué importa:** es caja, ventas y comisión, las tres cifras con las que se paga a personas. Un ciclo impide probar o razonar un módulo sin los otros cinco, y el `import()` dinámico lo oculta del typecheck y de cualquier herramienta de grafo: el próximo cambio puede crear un orden de inicialización roto que solo falla en producción.
- **Severidad:** alta.
- **Acción:** (1) extraer los predicados puros que `saldo.ts` necesita (`esLineaVendida`, `ETAPAS_VENDIDAS`) a `lib/deals/linea-vendida.ts` sin base: rompe `saldo → lineas`; (2) sacar de `lineas.ts` la orquestación que regresa la etapa (`:422`) a una función coordinadora en `lib/deals/` que importe `lineas` y `mover-etapa` en una sola dirección; (3) activar `import/no-cycle` (el plugin ya está instalado en `node_modules/eslint-config-next/node_modules/eslint-plugin-import`) solo sobre `lib/deals/**` y `lib/queries/saldo.ts`, y prohibir `await import(` en `lib/deals/**` con `no-restricted-syntax`.
- **Esfuerzo:** M. **Riesgo de romper:** medio (dinero); se mitiga con los tests dueños existentes de saldo (`tests/saldo-centralizado.test.ts`) y del motor (`tests/motor-etapas-guardian.test.ts`), sin cambiar firmas públicas.

### A-03. Los tipos base `Rango` y `Alcance` viven en el módulo de una pantalla retirada
- **Qué:** el rango de fechas y el alcance de una consulta, tipos de todo el sistema, se declaran en `lib/queries/dashboard.ts`, un archivo de 1.086 líneas cuyo nombre es el de la ruta que pasó a Hub.
- **Dónde:** `lib/queries/dashboard.ts:81` (`Rango`), `:122` y `:145` (`AlcanceDePrograma`, `Alcance`); importadores: `lib/periodo.ts:6`, `lib/rangos.ts:1`, `lib/series-pasos.ts:4`, `lib/queries/metricas-filtros.ts:9,19`; ruta retirada: `app/(app)/p/[programa]/dashboard/page.tsx` (solo redirige, ADR 0086).
- **Evidencia:** 49 archivos importan `Rango` de `dashboard.ts`; es la causa de 5 de los 6 ciclos de tipos y del par `raíz ↔ queries` (4/74).
- **Por qué importa:** cualquier cambio a un tipo básico toca un módulo de 1.086 líneas con fan-out 19; y el nombre engaña a quien busca "dónde vive el rango".
- **Severidad:** media.
- **Acción:** mover `Rango`, `AlcanceDePrograma` y `Alcance` a `lib/periodo.ts` (o `lib/rangos.ts`), dejando en `dashboard.ts` un `export type { ... } from` temporal; luego actualizar importadores por lotes y borrar el re-export.
- **Esfuerzo:** S. **Riesgo de romper:** bajo (solo tipos; lo verifica `tsc`).

### A-04. El resumen del Hub se orquesta dos veces: pantalla y MCP
- **Qué:** la herramienta `resumen_del_hub` vuelve a cablear las mismas 9 lecturas que la pantalla en vez de llamar al loader de la pantalla.
- **Dónde:** MCP: `lib/mcp/herramientas/metricas.ts:144-196` (`armarVistaDelDashboard` :149, `Promise.all` de 9 lecturas :154, `cargarRoasDePauta` sin corte :178, `cifrasDelDia` :196). Pantalla: `lib/hub-programa/cargar-datos.ts:66` y `:120` (`armarVistaDelDashboard`), `:322` (`corteDeRoas = corteSinElCanalMeta(corte)`), `:333`, `:346`, `:352` (`cargarRoasDePauta(..., corteDeRoas)`); `lib/hub-programa/cifras-del-programa.ts:47` (`cifrasDelDia`).
- **Evidencia:** mismas funciones, distinto cableado: la pantalla pasa un corte de pauta a `cargarRoasDePauta` y el MCP no. Si el corte por defecto de la pantalla no es nulo, el ROAS difiere entre lo que ve la gerencia en la app y lo que le contesta el MCP; sin fuente verificada de que sea intencional. La igualdad se sostiene con tests de paridad (`tests/numeros-dorados.test.ts:184`, `tests/mcp-hechos-paridad.test.ts:114`), que pagan en suite lo que una función compartida daría gratis.
- **Por qué importa:** la regla de `convenciones.md:80-85` dice "una herramienta del MCP no copia a su pantalla". El lint (`eslint.config.mjs:307-316`) solo impide SQL en `lib/mcp`, no que se recomponga la orquestación.
- **Severidad:** alta.
- **Acción:** extraer de `cargarDatosDelHubDelPrograma` una función `resumenComercialDelPrograma(db, entrada)` en `lib/hub-programa/` que devuelva vista, escalera, proyección, cumplimiento, ROAS, show por cita y desglose; que la usen el loader y la herramienta. Decidir con desarrollo qué corte usa el MCP y escribirlo en esa función.
- **Esfuerzo:** M. **Riesgo de romper:** medio; los dos tests de paridad citados son el criterio de hecho.

### A-05. El Hub está repartido en cinco carpetas sin frontera escrita
- **Qué:** una pantalla, cinco lugares: `lib/queries` (consultas y `vista-*`), `lib/metricas` (registro y contrato `Cifra`), `lib/hub` (puras: datos a cifras), `lib/hub-programa` y `lib/hub-todos` (loaders), más `components/hub/cuerpo-del-hub.tsx` que también carga.
- **Dónde:** `app/(app)/p/[programa]/hub/page.tsx:11-26` importa 16 módulos de 8 carpetas; `app/(app)/hub/page.tsx:13-30` importa 18 de 9; `lib/hub/cifras-de-comercial.ts:1-8` (cabecera: "no consulta la base"); `lib/metricas/cifra.ts:1-8` ("módulo puro").
- **Evidencia:** la frontera existe de hecho (puro en `lib/hub` y `lib/metricas`, SQL en `lib/queries`, composición en `lib/hub-*`), pero solo está en cabeceras de archivo, no en una regla. `lib/hub-todos/cargar-datos.ts:4` importa el loader de `lib/hub-programa`.
- **Por qué importa:** el Hub es la pantalla de gerencia; sin frontera escrita la próxima cifra cae en la carpeta equivocada (A-01) o se recompone en el MCP (A-04).
- **Severidad:** media.
- **Acción:** escribir la frontera en `docs/agents/convenciones.md` (propuesta P-2). Sin mover archivos.
- **Esfuerzo:** S. **Riesgo de romper:** nulo.

### A-06. Componentes de servidor en `components/` consultan la base y escriben durante el render
- **Qué:** cinco componentes cargan datos con `db`; uno dispara una sincronización con Meta que escribe en la base desde un render.
- **Dónde:** `components/hub/cuerpo-del-hub.tsx:16` (`import { db }`), `:122` y `:271` (`cargarDatosDelHubDelPrograma(db, ...)`), `:274-277` (`after(...)` → `sincronizarDiaEnCurso(db, { tokens: await tokensMeta(db) ... })`), `:343-344`; `components/pauta/sin-origen.tsx`, `components/pauta/tabla-semanal.tsx`, `components/pauta/movimiento-diario.tsx`, `components/semaforo/semaforo-del-programa.tsx` (todos importan `@/lib/db`).
- **Evidencia:** 5 archivos de `components/` importan `@/lib/db`; `cuerpo-del-hub.tsx` (374 líneas) importa además 2 server actions de `app/` (`:29-30`).
- **Por qué importa:** la regla dice "las rutas en `app/` coordinan" (`restricciones.md:271`). Un efecto de escritura escondido en un componente no aparece al leer la ruta ni en el medidor de consultas por página, y un render repetido puede repetir la escritura.
- **Severidad:** media.
- **Acción:** mover el `after(sincronizarDiaEnCurso)` a la página (`app/(app)/p/[programa]/hub/page.tsx`) y pasar los datos ya cargados por props; regla de lint que prohíba `@/lib/db` en `components/**` (propuesta P-4).
- **Esfuerzo:** M. **Riesgo de romper:** bajo a medio (Hub › Pauta); verificar con `tests/consultas-por-pagina.test.ts` y abriendo la pantalla.

### A-07. `lib/` importa de `components/`
- **Qué:** la capa de negocio depende de la de UI en 7 aristas, 2 de ellas de valor.
- **Dónde:** valor: `lib/pauta/lista-de-celda-semanal.ts:10` (función `listaDeVentas` de `components/pauta/cumplimiento.tsx:14`), `lib/media/cargar-datos.ts:15` (`SIN_PROGRAMA`, `pestanaValida` de `components/media/pestanas-de-media.tsx:44,49`). Tipo: `lib/ajustes/catalogos/cargar-datos.ts:1`, `lib/ajustes/usuarios/cargar-datos.ts:1`, `lib/queries/ficha-programa.ts:13`, `lib/deals/mapa-transiciones.ts:3`, `lib/media/cargar-datos.ts:14`.
- **Evidencia:** grafo: 7 aristas `lib → components`, 0 `lib → app`.
- **Por qué importa:** invierte la dirección de capas y crea el ciclo `lib/pauta → components/pauta/cumplimiento → lib/queries/vista-metrica`; un cambio visual puede romper un cálculo de pauta.
- **Severidad:** media.
- **Acción:** mover esos 2 valores y 5 tipos al módulo de `lib/` dueño (los componentes los importan de ahí) y agregar la regla de lint P-4.
- **Esfuerzo:** S. **Riesgo de romper:** bajo (lo verifican `tsc` y `tests/frontera-cliente-guardian.test.ts`).

### A-08. La regla de fechas de Bogotá dice "dos implementaciones" y hay más de trece
- **Qué:** la restricción nombra dos lugares y prohíbe un tercero; el código tiene 4 módulos centrales legítimos y al menos 13 construcciones a mano.
- **Dónde:** regla: `docs/agents/restricciones.md:119-125` y `AGENTS.md` ("solo las dos implementaciones centrales"). Centrales de hecho: `lib/format.ts:227-299`, `lib/sheets/mapeo.ts`, `lib/queries/hechos/fechas.ts:8-33` (SQL, el lint la nombra en `eslint.config.mjs:35-36`), `lib/dias-habiles.ts:18`. A mano: `lib/queries/kanban.ts:347,790,792`; `lib/queries/ultima-actividad.ts:61,86`; `lib/queries/hechos/recorrido.ts:77`; `lib/queries/metricas-con-filas.ts:1168`; `lib/pendientes-de-closer/armar.ts:45`; `lib/pendientes-de-closer/texto.ts:32-37`; `lib/mi-espacio/notificaciones.ts:239`; `lib/mi-espacio/pendientes.ts:59,83`.
- **Evidencia:** `grep "America/Bogota\|-05:00"` fuera de `format.ts` y `mapeo.ts`: 25 archivos en `lib/` y `components/`. El lint caza el ancla SQL y `getUTCDay`, no `` `${dia}T00:00:00-05:00` `` en TypeScript, que ya existe como `instanteDeBogota` (`lib/format.ts:238`).
- **Por qué importa:** un día mal anclado mueve una venta o una cita de día: cambia "ventas de hoy" y la meta del día. Una regla que el código incumple 13 veces deja de leerse como regla.
- **Severidad:** media.
- **Acción:** reescribir la regla con los 4 módulos reales (propuesta P-3), agregar un selector de lint para `TemplateElement[value.raw=/T\d\d:\d\d:\d\d-05:00/]` y `Literal[value='America/Bogota']` fuera de ellos, y reemplazar los 13 sitios por `instanteDeBogota` / `fechaDeInstanteEnBogota`.
- **Esfuerzo:** S (regla) + M (reemplazos). **Riesgo de romper:** bajo; cada reemplazo conserva la hora (00:00 o 12:00) que usa hoy.

### A-09. Tres webhooks implementan el mismo molde a mano, cada uno distinto
- **Qué:** formularios, Calendly y pagos repiten los 7 pasos (id opaco, dueño, secreto, firma, caja negra, procesar, entrega) con firmas y manejo de error diferentes.
- **Dónde:** `app/api/webhooks/formularios/[fuente]/route.ts` (181 líneas; SQL propio en el handler), `app/api/webhooks/calendly/[programa]/route.ts:32-103` (SQL propio :47-51), `app/api/webhooks/pagos/[fuente]/route.ts:11-44`. Firma: `verificarFirma(...): boolean` (`lib/ingesta/proveedores.ts:24`), `verificar(...): boolean` (`lib/pagos/proveedores.ts:4`), `verificarFirmaCalendly(...)` que devuelve `"valida" | "invalida" | "ausente"` (`lib/calendly/evento-webhook.ts:52`). Error: `procesarSobre` devuelve resultado, `procesarCompra` lanza, Calendly envuelve en `try/catch`.
- **Evidencia:** las tres rutas llaman `registrarEntrega` 4 a 6 veces cada una con el mismo objeto de 6 campos; la comparación en tiempo constante está escrita 6 veces (`lib/ingesta/proveedores.ts:40,49`, `lib/calendly/evento-webhook.ts:52`, `lib/pagos/proveedores.ts:7`, `lib/archivos/disco.ts:34`, `lib/semaforo/secreto.ts:17`).
- **Por qué importa:** los webhooks son la puerta de los leads y del dinero; el cuarto proveedor copiará uno de los tres moldes y heredará su variante de error.
- **Severidad:** media.
- **Acción:** `lib/ingesta/recepcion.ts` con `recibirWebhook({ resolverDueno, verificar, procesar })` que haga los 7 pasos y devuelva la `Response`; cada ruta queda en ~15 líneas. Una sola `igualEnTiempoConstante(a, b)` que usen los 6 sitios. Conservar motivos de `entregas_webhook` y códigos HTTP tal cual.
- **Esfuerzo:** M. **Riesgo de romper:** medio; los tests de handler de los tres webhooks son el criterio.

### A-10. La autenticación de los crons está copiada 8 veces y no compara en tiempo constante
- **Qué:** cada cron repite `request.headers.get("authorization") !== \`Bearer ${secreto}\``; los endpoints de máquina ya tienen una función central con `timingSafeEqual`.
- **Dónde:** `app/api/cron/{calendly:12, comprobantes:10, grain:10-11, mcp-retencion:7, meta-capi:8, pauta:12, proyeccion-roas:15, retencion:12}/route.ts`; central existente: `secretoDeMaquinaValido` (`lib/semaforo/secreto.ts:8-17`), usada por `app/api/cierre-de-ventas/route.ts:13` y `app/api/pendientes/avisos/route.ts:11`. `app/api/cron/mcp-retencion/route.ts:7-12` es el único sin `respuestaDeError`.
- **Evidencia:** 8 de 8 crons con el patrón inline; 0 usan la función central.
- **Por qué importa:** dos patrones de autenticación de máquina para la misma necesidad; el próximo cron copia el débil.
- **Severidad:** media.
- **Acción:** `cronAutorizado(request)` en `lib/auth/` que reutilice la comparación de `lib/semaforo/secreto.ts` con `authorization: Bearer`; reemplazar los 8 bloques.
- **Esfuerzo:** S. **Riesgo de romper:** bajo (mismo contrato HTTP 401).

### A-11. Reglas de negocio en rutas y composición duplicada entre acción y MCP
- **Qué:** varias decisiones de negocio viven en `app/` y no en `lib/`.
- **Dónde:** (a) `app/(app)/hub/page.tsx:228-284`: `sumar` y `totales` deciden qué conceptos se suman entre programas y separan la caja por moneda (restricciones "programa como frontera" y "moneda visible") dentro de la ruta. (b) `app/(app)/p/[programa]/deals/[id]/acciones.ts` (831 líneas, 35 acciones, 11 llamadas a `select/insert/update`, p. ej. `:154`, `:193`, `:529`, `:618`, `:768`). (c) `app/(app)/p/[programa]/programa/acciones-programa.ts:85-113`: 5 `select` solo para resolver el programa de un objeto antes de validar alcance, repetidos en `acciones-fuentes.ts:76,81`. (d) "asignar línea y recalcular la venta" compuesto dos veces: `app/(app)/p/[programa]/deals/[id]/acciones.ts:183-201` y `lib/mcp/acciones/lineas.ts:91-100`.
- **Evidencia:** 14 archivos de `app/` importan `drizzle-orm`; 8 ejecutan SQL.
- **Por qué importa:** la regla `restricciones.md:271-272` ("las consultas y mutaciones de negocio viven en `lib/`"). Lo que vive en una server action no lo puede reutilizar el MCP sin copiarlo, que es justo lo que pasó en (d).
- **Severidad:** media.
- **Acción:** (a) mover `totales` a `lib/hub/cifras-de-todos.ts` junto a `sumarCifrasDeProgramas`; (c) una función `programaDeObjeto(db, tabla, id)` en `lib/auth/alcance.ts`; (d) `asignarLineaYRecalcular` en `lib/deals/lineas.ts` usada por la acción y el MCP. (b) se resuelve como efecto de (c) y (d), sin reescribir el archivo.
- **Esfuerzo:** M. **Riesgo de romper:** bajo a medio; tests de rol por acción (`tests/paginas.test.ts`, `tests/roles.test.ts`).

### A-12. Doce componentes cliente arrastran `drizzle-orm` al navegador
- **Qué:** catálogos puros conviven con predicados SQL en el mismo módulo, y el cliente los importa por el valor puro.
- **Dónde:** `lib/deals/etapas.ts:1-7` (re-exporta enums de `lib/db/schema`), `lib/deals/resultados-de-llamada.ts:1-2`, `lib/busqueda-sin-tildes.ts:1`, `lib/atribucion/utm-del-envio.ts`, `lib/objetivos/metricas.ts`; clientes: `components/deals/filtro-kanban.tsx`, `components/deals/dialogo-anotar.tsx`, `components/deals/ficha/ficha-llamadas.tsx`, `components/usuarios-admin.tsx`, `components/program-switcher.tsx`, `components/hub/filtros-del-hub.tsx`, y 6 más.
- **Evidencia:** recorrido transitivo de importaciones de valor desde los 105 archivos `"use client"`, cortando en `"use server"`: 12 llegan a `drizzle-orm` o `drizzle-orm/pg-core`; ninguno llega a `lib/db/index.ts` (por eso el build no revienta).
- **Por qué importa:** peso de bundle y riesgo: basta que uno de esos módulos importe `lib/db` para repetir el incidente del 2-oct (`convenciones.md:51-57`).
- **Severidad:** baja.
- **Acción:** separar mitad pura y mitad SQL donde el cliente la usa (ya hay molde: `components/deals/transiciones.ts`, "la cara CLIENTE del motor"). Solo en los 5 módulos de `lib` citados.
- **Esfuerzo:** S. **Riesgo de romper:** bajo.

### A-13. La raíz de `lib/` creció de 11 a 26 archivos y 10 son del Hub
- **Qué:** la raíz funciona como carpeta genérica, que la regla prohíbe.
- **Dónde:** `lib/vocabulario-metricas.ts`, `lib/cobertura.ts`, `lib/contexto-de-cifra.ts`, `lib/criterios-de-closer.ts`, `lib/escalones.ts`, `lib/variacion.ts`, `lib/series-pasos.ts`, `lib/series-alineadas.ts`, `lib/leads-calidad.ts`, `lib/rangos.ts` (Hub y métricas); `lib/tiempos.ts` y `lib/cohortes-por-defecto.ts` (solo los usa `lib/db`: `lib/db/index.ts:11`, `lib/db/schema.ts:2`); `lib/utils.ts` (nombre genérico); `lib/dinero.ts` (4 líneas).
- **Evidencia:** git: 11 archivos el 2-oct, 15 el 1-nov, 26 el 1-dic. Par de ciclo `raíz ↔ metricas` (1/8): `lib/criterios-de-closer.ts:1` importa de `lib/metricas/registro.ts`.
- **Por qué importa:** sin dueño, cada archivo suelto es un candidato a segunda definición; y la raíz es lo primero que lee quien llega al repo.
- **Severidad:** media.
- **Acción:** lista cerrada de la raíz (propuesta P-5) con un guardián barato; mover a `lib/metricas/` o `lib/hub/` los 10 del Hub cuando un ticket los toque, y ya los 2 de `lib/db`.
- **Esfuerzo:** S. **Riesgo de romper:** bajo.

### A-14. Carpetas gemelas y capas huérfanas
- **Qué:** el mismo concepto con dos carpetas, o una carpeta de capa con un solo archivo.
- **Dónde:** `lib/calls/` (1 archivo, 21 líneas) y `lib/llamadas/` (1, 55); `lib/programa/` (1) y `lib/programas/` (4); `lib/abonos/` (2) y `lib/deals/abonos.ts`; `lib/mutations/` (1 archivo, `personas.ts`, capa que nombra el ADR 0033 y nadie más usa); `components/resources/` frente a `lib/recursos/`.
- **Evidencia:** 13 carpetas de `lib/` con un solo archivo.
- **Por qué importa:** cada gemela es una pregunta "¿dónde va esto?" sin respuesta; alimenta A-01.
- **Severidad:** baja.
- **Acción:** fusionar `calls` en `llamadas`, `programa` en `programas`, `mutations/personas.ts` en `lib/leads/`; dejar `components/resources` hasta que se toque.
- **Esfuerzo:** S. **Riesgo de romper:** bajo (`tsc`).

### A-15. 31 componentes sueltos en la raíz de `components/`
- **Qué:** el mismo olor de A-13 en la UI.
- **Dónde:** `components/pauta-roas.tsx`, `pauta-roas-campana.tsx`, `pauta-proyeccion.tsx` junto a `components/pauta/`; `dashboard-programa.tsx` junto a `components/dashboard/`; `programas-admin.tsx`, `usuarios-admin.tsx`, `catalogos-admin.tsx` junto a `components/admin/`.
- **Evidencia:** 28 el 2-oct, 32 el 1-nov y 1-dic (git); `docs/structure.md:364-366` ya lo marcó.
- **Severidad:** baja.
- **Acción:** mover al tocar, como dice el ADR 0033; cubrirlo con la misma lista cerrada de P-5.
- **Esfuerzo:** S. **Riesgo de romper:** bajo.

### A-16. Tablas sin lector en el código vivo
- **Qué:** 13 tablas solo las tocan código de traslado o de deshacer.
- **Dónde:** `cuotas_pactadas` (`lib/db/schema.ts:1263`): solo la lee `lib/migracion/deshacer.ts:233`, nadie la escribe. Cockpit (`lib/db/schema.ts:1866-2187`): `tematicas`, `referentes`, `referentes_tematicas`, `referentes_sugeridos`, `referentes_sugeridos_tematicas`, `calificaciones`, `descartes`, `guiones_limpios`, `colecciones`, `colecciones_videos`, `videos_referentes`, `videos_grabados`, `traslado_cockpit`: solo `lib/migracion/cockpit/{importar,deshacer,extraer,tipos}.ts`.
- **Evidencia:** 76 tablas; búsqueda de la variable de cada tabla en `lib/`, `app/`, `components/`, `scripts/`; 0 tablas con cero referencias, 13 sin lector fuera de migración. `schema.ts:1870` menciona "el motor de n8n": posible lector externo, sin fuente verificada.
- **Por qué importa:** el esquema es el mapa del negocio; 13 de 76 tablas que la app no lee confunden a quien modela una cifra.
- **Severidad:** baja.
- **Acción:** preguntar a desarrollo si n8n lee el cockpit. Si no, retirar con la regla "borrar columna en dos tiempos"; si sí, anotarlo en la cabecera de la sección del esquema.
- **Esfuerzo:** S. **Riesgo de romper:** bajo si se confirma el lector externo antes.

### A-17. Ninguna regla de capa tiene guardián
- **Qué:** el repo fiscaliza muy bien reglas de dominio y casi nada de estructura.
- **Dónde:** `eslint.config.mjs:20-458` (42 bloques, 74 selectores: rol, closer, vigencia, Calendly, UTM, motor de etapas, MCP sin SQL, cohortes); `tests/*-guardian.test.ts` (25 archivos, 2.404 líneas: 11 de métricas y vocabulario, 4 de rendimiento, 4 de esquema, 2 de MCP, 2 de integraciones, 1 del motor, 1 de frontera cliente/servidor).
- **Evidencia:** de las reglas de estructura de `restricciones.md:269-282` y `contratos.md`, solo "servidor no importa valores de un archivo cliente" tiene guardián (`tests/frontera-cliente-guardian.test.ts`). Sin guardián: `lib → components` (A-07), `components → lib/db` (A-06), SQL en `app/` (A-11), ciclos (A-02), archivos nuevos en la raíz de `lib` (A-13). Cada uno de esos ya ocurrió.
- **Por qué importa:** `tests.md` ("Guardianes por regex que un lint o un tipo pueden hacer va al lint") ya decidió el mecanismo; falta aplicarlo a la estructura. Sin él, la deriva medida en A-01 continúa.
- **Severidad:** alta.
- **Acción:** 4 bloques nuevos en `REGLAS_DE_ARQUITECTURA` (propuesta P-4), cada uno con la lista de excepciones actuales nombradas para no romper el CI, y que el ticket que cierre cada hallazgo borre su excepción.
- **Esfuerzo:** S. **Riesgo de romper:** nulo si nace con las excepciones actuales.

### A-18. La suite no refleja la estructura de `lib/`
- **Qué:** 452 archivos de test planos en `tests/`; `tests.md` pide organizarlos "por dominio y comportamiento".
- **Dónde:** `tests/` (sin subcarpetas salvo `helpers` y `fixtures`); `docs/agents/tests.md` ("Cuándo NO entra"); `tests/142-nuevas-deal-etapas.ts` y `tests/142-nuevas-deal-requisitos.ts` (nombre por ticket, prohibido en `tests.md`).
- **Evidencia:** archivos de test que importan cada carpeta: `lib/queries` 183, `lib/deals` 100, raíz 86, `lib/mcp` 43, `lib/catalogo` 41; 68 importan `app/`, 17 `components/`; 32 no importan `lib/`.
- **Por qué importa:** encontrar el "test dueño" de un comportamiento (filtro 2 de `tests.md`) exige `rg` sobre 84 mil líneas.
- **Severidad:** baja.
- **Acción:** no mover la suite (riesgo de reparto de shards). Regla: un test nuevo vive en `tests/<carpeta-de-lib-dueña>/`; renombrar los dos `142-*` por comportamiento.
- **Esfuerzo:** S. **Riesgo de romper:** bajo.

## Qué está bien y no hay que tocar

- **MCP sin SQL propio** (`eslint.config.mjs:307-316`): de 123 módulos de `lib` que el MCP importa, 88 los importa también la app; las 10 lecturas `*-para-accion.ts` (777 líneas, `lib/catalogo/recursos-para-accion.ts:6-9` explica por qué) son vista previa y huella de la escritura del MCP, no copias de lecturas de pantalla. El patrón es coherente: no fusionarlo con las lecturas de pantalla.
- **Escrituras del MCP sobre las mismas funciones de dominio** que la app (`lib/mcp/acciones/lineas.ts:3` importa de `lib/deals/lineas`), con transacción en la confirmación (`lib/mcp/herramientas/acciones.ts:306`).
- **Vigencia centralizada**: `lib/queries/vigente.ts` (92 líneas) con fan-in 117 y su guardián `tests/vigencia-centralizada.test.ts`. Es el patrón a copiar.
- **Módulos núcleo pequeños y estables**: `lib/db/tipos.ts` (15 líneas, fan-in 315), `lib/errors.ts` (42, fan-in 152), `lib/auth/roles.ts` (fan-out 1). No partir ni "enriquecer".
- **Contrato `Cifra` puro** (`lib/metricas/cifra.ts`, `lib/metricas/registro.ts` solo `import type`) y `lib/hub/*` sin base: separan cálculo de presentación. Su tamaño (1.737 líneas en `registro.ts`) es un catálogo, no lógica.
- **Webhooks con caja negra y entrega registrada** (`guardarSobre`, `registrarEntrega`): el molde es correcto; A-09 solo pide escribirlo una vez.
- **Server actions en `app/` importadas por componentes** (55 aristas `components → app`, todas a archivos `acciones*.ts`): es el patrón de Next, no un ciclo a romper.
- **Loaders `cargar-datos.ts` por pantalla** (22 archivos, mediana 23 líneas): las páginas delegan en ellos; `deals/[id]/page.tsx` (211 líneas) no tiene SQL ni transformaciones.
- **Esquema en un solo archivo con secciones** (`lib/db/schema.ts:31-3030`): partirlo no cerraría ningún hallazgo.

## Propuestas de cambio a AGENTS.md y docs/agents

### Reglas incumplidas o muertas hoy

| Regla | Dónde | Estado | Evidencia |
|---|---|---|---|
| Organización por dominio, no por tipo técnico | `restricciones.md:269-276` | incumplida masivamente | A-01: `lib/queries` 100 archivos; el ADR 0033 la contradice |
| Fechas de Bogotá: dos implementaciones | `restricciones.md:122-124`, `AGENTS.md` | incumplida | A-08: 4 centrales reales y 13 a mano |
| Rutas coordinan, negocio en `lib/` | `restricciones.md:271-272` | incumplida | A-06, A-11 |
| Crecimiento medido: extracciones de `mi-dia-registro`, `dashboard`, `schema` | `restricciones.md:278-282` | muerta | `mi-dia-registro` no existe en el código; `dashboard` es una ruta que redirige |
| Sync en lotes y "~3.000 filas por hoja" | `restricciones.md:373-389` | premisa muerta | el sync de Sheets se retiró (`restricciones.md:326`) |
| Techo de shard del CI | `restricciones.md:396` (4 min) vs `tests.md` (2 min, 6 shards) | contradictoria | dos cifras para la misma regla |
| Tests sin archivos `NNN-*` | `tests.md` | incumplida (2 archivos) | A-18 |

### P-1. Reemplaza la viñeta `organizacion-por-dominio` de `restricciones.md`

```markdown
<a id="organizacion-por-dominio"></a>
- **`lib/` es una matriz: la capa decide la carpeta de primer nivel y el dominio decide el archivo (auditoría 9-dic).**
  Así está construido y así se mantiene; no se mueve en masa. Dónde va cada cosa nueva:
  | Qué es | Dónde va |
  |---|---|
  | Regla pura de un dominio (sin base) | `lib/<dominio>/` |
  | Escritura con efecto de negocio (motor, dinero, llamadas) | `lib/<dominio>/` (`deals`, `calendly`, `ingesta`, `pauta`) |
  | Escritura de una entidad configurable | `lib/catalogo/<entidad>.ts` por el molde |
  | Lectura SQL que usan dos o más llamadores | `lib/queries/<concepto>.ts` |
  | Composición de una pantalla (consulta y arma) | `lib/<pantalla>/cargar-datos.ts`, y el MCP llama a la misma composición |
  | Datos ya consultados a cifra con texto | `lib/hub/` (puro) |
  | Lectura o huella que solo usa una acción del MCP | `lib/<dominio>/<x>-para-accion.ts` |
  | Transversal sin dominio | raíz de `lib/`, solo si está en la lista cerrada de `convenciones.md` |
  Prohibido: carpetas `shared`, `common`, `utils`, `helpers`; una segunda carpeta para el mismo dominio
  (`calls` y `llamadas`); que `lib/` importe de `app/` o `components/`. Lo vigila `eslint.config.mjs`.
```

### P-2. Agrega a `convenciones.md` la frontera del Hub

```markdown
- **El Hub tiene cuatro pisos y cada cifra baja por ellos en orden** (auditoría 9-dic, A-04/A-05).
  `lib/queries` consulta, `lib/queries/vista-*` arma la vista de un periodo, `lib/hub` y `lib/metricas` la vuelven
  `CifraDeMetrica` sin tocar la base, y `lib/hub-programa` / `lib/hub-todos` componen la pantalla. La herramienta
  del MCP que responde lo mismo que una pantalla llama a la MISMA función de composición; si necesita menos,
  la función recibe qué secciones pedir. Una suma entre programas o un reparto por moneda es una regla del Hub y
  vive en `lib/hub/cifras-de-todos.ts`, nunca en la página.
```

### P-3. Reemplaza la viñeta `fechas-de-bogota` de `restricciones.md` (y su línea en `AGENTS.md`)

```markdown
- **TODA fecha de este sistema es de Bogotá, `-05:00` explícito, y se construye solo en cuatro módulos:**
  `lib/format.ts` (instantes y días en TypeScript: `hoyEnBogota`, `instanteDeBogota`, `fechaDeInstanteEnBogota`),
  `lib/queries/hechos/fechas.ts` (el día en SQL), `lib/dias-habiles.ts` (aritmética de calendario) y
  `lib/sheets/mapeo.ts` (lo que entra de las hojas). Fuera de ellos no se escribe `"America/Bogota"` ni
  `T00:00:00-05:00`: se llama a la función. `new Date(a, m, d)` y `toISOString().slice(0,10)` siguen prohibidos.
  Lo vigila `eslint.config.mjs`.
```
Línea para `AGENTS.md`: `- Toda fecha de negocio es de Bogotá y se construye solo en sus cuatro módulos centrales. (detalle: docs/agents/restricciones.md#fechas-de-bogota)`

### P-4. Cuatro reglas de capa para `REGLAS_DE_ARQUITECTURA` (`eslint.config.mjs`)

Texto para `convenciones.md`, y la regla de lint correspondiente con las excepciones actuales nombradas:

```markdown
- **Las capas van en una sola dirección: `app` → `components` → `lib` → `lib/db`** (auditoría 9-dic, A-17).
  (1) `lib/**` no importa `@/components/**` ni `@/app/**`. (2) `components/**` no importa `@/lib/db` (los datos
  llegan por props desde la página). (3) `app/**` no importa `drizzle-orm` salvo las excepciones nombradas en el lint;
  la consulta va a `lib/`. (4) `lib/deals/**` no tiene ciclos (`import/no-cycle`) ni `await import(`. Cada excepción
  vive en el lint con el hallazgo que la cerrará; el ticket que la cierra la borra.
```

### P-5. Lista cerrada de la raíz de `lib/` en `convenciones.md`

```markdown
- **La raíz de `lib/` es una lista cerrada** (auditoría 9-dic, A-13): `errors.ts`, `errors-zod.ts`, `format.ts`,
  `periodo.ts`, `rangos.ts`, `dias-habiles.ts`, `claves-de-fecha-lista.ts`, `nav.ts`, `filtros-alias.ts`,
  `programa-preferido.ts`, `programa-preferido-servidor.ts`, `identificadores.ts`, `monedas.ts`, `utils.ts` (solo `cn`).
  Un archivo nuevo va a la carpeta de su dominio. Lo que hoy sobra en la raíz se muda al tocarlo.
```

### P-6. Arreglos puntuales

- `restricciones.md:278-282`: quitar la frase de `mi-dia-registro`, `dashboard` y `schema`; dejar el método.
- `restricciones.md:373-389`: reescribir `sync-en-lotes` y `escala-real` sin la hoja: "toda operación sobre el set completo es por lotes; escala real: dos programas y ~5 usuarios concurrentes (volumen por tabla a medir en producción, sin fuente verificada hoy); si crece diez veces, se revisan las lecturas completas".
- `restricciones.md:396` y `tests.md`: dejar una sola cifra de techo por shard (la de `tests.md`, 2 min con 6 shards, es la más reciente).
- `tests.md`: agregar "un test nuevo vive en `tests/<carpeta-de-lib-dueña>/`".

## Backlog ordenado

| # | Título | Cierra | Archivos | Criterio de hecho verificable |
|---|---|---|---|---|
| 1 | Reglas de estructura que describen el código | A-01, A-05, A-08 (regla), A-13 (regla) | `docs/agents/restricciones.md`, `docs/agents/convenciones.md`, `AGENTS.md` | P-1, P-2, P-3, P-5, P-6 pegadas; `rg "mi-dia-registro" docs/agents` vacío; una sola cifra de techo de shard |
| 2 | Guardianes de capa en lint con excepciones nombradas | A-17 | `eslint.config.mjs` | `npm run lint` verde; quitar una excepción (p. ej. `lib/media/cargar-datos.ts`) lo pone rojo |
| 3 | Romper el ciclo del núcleo de dinero | A-02 | `lib/deals/{lineas,abonos,mover-etapa,valor-vendido,comision-de-linea}.ts`, `lib/queries/saldo.ts`, nuevo `lib/deals/linea-vendida.ts` | `rg "await import" lib/deals` vacío; `import/no-cycle` sobre `lib/deals/**` en verde; CI verde con `tests/saldo-centralizado.test.ts` |
| 4 | Una composición del resumen del Hub para pantalla y MCP | A-04 | `lib/hub-programa/cargar-datos.ts`, `lib/mcp/herramientas/metricas.ts` | `rg "armarVistaDelDashboard\|cargarRoasDePauta" lib/mcp` vacío; `tests/numeros-dorados.test.ts` y `tests/mcp-hechos-paridad.test.ts` verdes; corte del MCP decidido por desarrollo y escrito |
| 5 | Sacar reglas de negocio de las rutas | A-11 | `app/(app)/hub/page.tsx`, `lib/hub/cifras-de-todos.ts`, `lib/auth/alcance.ts`, `lib/deals/lineas.ts`, `app/(app)/p/[programa]/{deals/[id],programa}/acciones*.ts`, `lib/mcp/acciones/lineas.ts` | `totales` ya no está en la página; `rg "drizzle-orm" app` baja de 14 a ≤ 6 archivos; `actualizarVentaTrasCambiarLineas` tiene un solo llamador fuera de `lib/deals` |
| 6 | Componentes sin base ni efectos | A-06 | `components/hub/cuerpo-del-hub.tsx`, `components/pauta/{sin-origen,tabla-semanal,movimiento-diario}.tsx`, `components/semaforo/semaforo-del-programa.tsx`, `app/(app)/p/[programa]/hub/page.tsx` | `rg '@/lib/db"' components` vacío; `tests/consultas-por-pagina.test.ts` verde; Hub › Pauta abierto en local sin errores de consola |
| 7 | `lib` deja de importar `components` | A-07 | 6 archivos de `lib` citados en A-07 | `rg '@/components' lib` vacío |
| 8 | Fechas de Bogotá por sus módulos | A-08 | 13 sitios de A-08, `eslint.config.mjs` | `rg "T\d\d:\d\d:\d\d-05:00|America/Bogota" lib components` solo en los 4 módulos centrales y en el contrato del MCP (`lib/mcp/salidas/agenda.ts:6`) |
| 9 | Un solo molde de recepción de webhooks | A-09 | `lib/ingesta/recepcion.ts` (nuevo), 3 rutas de `app/api/webhooks/**`, 6 comparaciones en tiempo constante | cada ruta ≤ 25 líneas sin `drizzle-orm`; tests de handler de los tres webhooks verdes con los mismos motivos de `entregas_webhook` |
| 10 | Autenticación de crons central | A-10 | `lib/auth/` (nuevo `cronAutorizado`), 8 `app/api/cron/*/route.ts` | `rg "Bearer \\$\\{secreto\\}" app` vacío |
| 11 | Mover tipos base fuera de `dashboard.ts` | A-03 | `lib/queries/dashboard.ts`, `lib/periodo.ts`, 49 importadores | `rg "Rango.*queries/dashboard" lib app components tests` vacío; `tsc` verde |
| 12 | Separar mitad pura de mitad SQL para el cliente | A-12 | `lib/deals/etapas.ts`, `lib/deals/resultados-de-llamada.ts`, `lib/busqueda-sin-tildes.ts`, `lib/atribucion/utm-del-envio.ts`, `lib/objetivos/metricas.ts` | ningún archivo `"use client"` alcanza `drizzle-orm` por importación de valor (script del grafo de esta auditoría) |
| 13 | Fusionar carpetas gemelas | A-14 | `lib/calls`, `lib/llamadas`, `lib/programa`, `lib/programas`, `lib/mutations` | `ls lib` sin `calls`, `programa`, `mutations`; `tsc` verde |
| 14 | Decidir el destino de las tablas sin lector | A-16 | `lib/db/schema.ts:1263`, `:1866-2187` | respuesta de desarrollo sobre n8n anotada; o migración de retiro en dos tiempos |
| 15 | Tests nuevos por carpeta dueña | A-18 | `docs/agents/tests.md`, `tests/142-*.ts` | regla escrita; `ls tests | rg '^\d{3}'` vacío |

## Para otros frentes

- **Frente 2 (código muerto y redundancia):** `lib/contexto-de-cifra.ts` y `lib/series-alineadas.ts` solo los importan tests (choca con N7, `restricciones.md:76`); rutas que solo redirigen con su `loading.tsx`: `app/(app)/dashboard/`, `app/(app)/p/[programa]/dashboard/`, `app/(app)/mi-dia/page.tsx`; scripts de una vez ya aplicados: `scripts/376-*.ts`, `scripts/rellenar-*.ts`, `scripts/respaldo-463.ts`, `scripts/partir-reagendas-historicas.ts`; `cuotas_pactadas` (`lib/db/schema.ts:1263`); 6 implementaciones de comparación en tiempo constante (A-09).
- **Frente 3 (sobre-ingeniería frente al CRM):** 51 acciones de escritura del MCP con vista previa, huella y deshacer (`lib/mcp/acciones/`, 10.090 líneas en `lib/mcp`) para 5 usuarios; `lib/metricas/registro.ts` (1.737 líneas) más un diccionario en prosa atado por test; `lib/db/medidor.ts` (317 líneas).
- **Frente 4 (documentación):** `docs/agents/handoff.md` tiene 6.184 líneas; `docs/structure.md:340-362` cita archivos que no existen (`lib/queries/urgencias.ts`, `origen-declarado.ts`, `deals-contra-agendas.ts`, `pauta-interina.ts`, `registros-agendas-canal.ts`, `components/cohortes-admin.tsx`, `components/pauta-interina.tsx`) y marca Pauta como no construida; tests que fiscalizan documentos (`tests/tracker-coherente.test.ts`, `tests/adr-de-las-filas.test.ts`) atan el CI a la prosa; `.claude/worktrees/agent-a5d15e75f543295d8/` sigue dentro del repo.
