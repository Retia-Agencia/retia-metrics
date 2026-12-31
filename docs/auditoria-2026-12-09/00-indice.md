# Auditoría del repo, 9-dic-2026: índice y orden de ataque

Cuatro frentes, un archivo por frente, hechos sobre `main` en `a5a8e5ea`. Solo lectura: ningún archivo del repo cambió
fuera de esta carpeta. Cada informe cita `archivo:línea` o el comando que mide; lo no verificado dice "sin fuente verificada".

| Frente | Archivo | Hallazgos | Lo que mide |
|---|---|---|---|
| 1 Arquitectura | [01-arquitectura.md](01-arquitectura.md) | A-01 a A-18 (4 altos) | grafo de 1.414 archivos y 8.674 importaciones; capas, ciclos, fan-in/out |
| 2 Alcance y redundancia | [02-alcance-y-redundancia.md](02-alcance-y-redundancia.md) | S-01 a S-20, R-01 a R-14 | knip (normal y `--production`), API de TypeScript, grep |
| 3 Propósito CRM | [03-proposito-crm.md](03-proposito-crm.md) | P-01 a P-15 | uso real en producción (lectura `read only`) contra quién pidió cada módulo |
| 4 Docs y comentarios | [04-docs-y-comentarios.md](04-docs-y-comentarios.md) | D-01 a D-20 | inventario de docs, duplicación, carga de arranque, muestra de 40 archivos |

Cada uno termina con: qué no tocar, texto listo para pegar en `AGENTS.md` / `docs/agents`, y un backlog con criterio de
hecho verificable.

## Método y límites

- Los cuatro frentes corrieron en paralelo con subagentes distintos; esta sesión verificó al azar una docena de
  afirmaciones contra el código (ciclo con `await import`, cableado del MCP, `db` en componentes, auth de crons,
  `normalizarEmail` en `lib/sheets`, comentarios de `schema.ts` y `vigente.ts`, índice de ADR, mocks de `paginas.test.ts`).
  Todas coincidieron.
- ESLint no corrió (el hook de admisión bloqueó por memoria); `tsc` corrió y solo dio errores del entorno local.
- Las cifras de uso del frente 3 salen de producción el 9-dic y caducan: repetir la consulta antes de retirar algo.
- Precisión menor: S-05 habla de "22 importaciones" de `lib/sheets/mapeo.ts`; contadas por archivo son 16 (13 fuera de
  `lib/sheets` y `lib/migracion`). El hallazgo no cambia.

## Diagnóstico en una página

El CRM es un CRM: tres cuartos del código sirven a lo que closers y gerencia usan, y el núcleo del Deal, la vigencia,
el motor de etapas y el MCP de lectura están bien protegidos. Los problemas están en lo que lo rodea:

1. **Las reglas escritas ya no describen el código** (A-01, A-08, S-14, D-04, D-05, D-13). Organización "por dominio"
   con `lib/queries` de 100 archivos; "dos implementaciones" de fecha con 13 copias; docs y comentarios que afirman lo
   contrario de lo que hace el código. Una regla incumplida en masa deja de leerse.
2. **Nada vigila la estructura** (A-17). Hay 42 reglas de lint y 25 guardianes de dominio, cero de capa. Cada deriva
   medida (raíz de `lib/` 11 → 26, `lib → components`, SQL en rutas, componentes que escriben en render) pasó sin aviso.
3. **Lo mismo escrito dos veces donde más duele**: el resumen del Hub (pantalla y MCP, ya difieren en el corte de ROAS:
   A-04 = S-06 = R-14), el núcleo de dinero del Deal como ciclo escondido (A-02), 10 copias de "días entre fechas" (S-02),
   tres webhooks y ocho crons con su propio molde (A-09, A-10).
4. **Construido sin uso**: 64 acciones MCP usadas 14 veces (P-01), cockpit de media con 16 tablas vacías (P-02), cron de
   Grain que guarda lo que nadie lee (P-03), pasarela con 0 compras (P-04), cuatro tablas en cero filas (P-07),
   migración desde Sheets ya cumplida (P-12 = S-11), ~1.350 líneas muertas seguras (S-13).
5. **La documentación no cabe en quien la tiene que leer** (D-01, D-02): 18.000 líneas si se sigue `skills.md`, un
   handoff de 6.184, 137 ADR (uno por ticket), 504 tickets en una carpeta, ~5.000 líneas de comentario que narran historia
   (D-12). 65 % de los docs de texto son históricos.

## Hallazgos que aparecen en más de un frente

| Tema | Frente 1 | Frente 2 | Frente 3 | Frente 4 | Quién lo cierra |
|---|---|---|---|---|---|
| Resumen del Hub duplicado pantalla/MCP | A-04 | S-06, R-14 | | | sesión de arquitectura (necesita decisión de desarrollo sobre el corte de ROAS) |
| Fechas de Bogotá: regla vs copias | A-08 | S-01, S-02, S-16, R-01 a R-07 | | | sesión de redundancia (incluye regla de lint) |
| Raíz de `lib/` y carpetas gemelas | A-13, A-14 | S-20 | P-10 | | sesión de arquitectura |
| Tablas sin lector (cockpit, `cuotas_pactadas`) | A-16 | inventario | P-02, P-07 | | decisión de desarrollo/gerencia, luego retiro en dos tiempos |
| Migración y Sheets: código dormido | | S-05, S-11, S-12 | P-12 | D-05, D-20 | decisión de desarrollo (082, 418); mover `normalizarEmail` antes de borrar nada |
| Rutas de redirección vencidas | nota | inventario | P-05 | | sin decisión: borrar |
| Tests que no corren o solo protegen código muerto | A-18 | S-03, S-04, S-13 | | | sesión de limpieza |
| Reglas de agente contradictorias o muertas | tabla de reglas | S-14, S-15 | §6.3 | D-03, D-05, D-18 | sesión de docs (directo a `main`) |
| Comentarios con historia o falsos | | | | D-12, D-13 | sesión de docs, por carpeta |
| MCP de escritura casi sin uso | nota | nota | P-01 | | decisión de desarrollo: enmendar el 0129, reemplazado por el ADR 0119 |
| `pg_cron` de Meta CAPI sin documentar | | inventario | P-14 | | docs + dueño en Pauta |

## Orden único propuesto para sesiones futuras

Criterio: primero lo que miente (barato y evita errores de agentes), luego lo que baja volumen sin tocar código, luego
lo que necesita decisión, y al final los refactors con riesgo.

| Paso | Sesión | Cierra | Toca código | Decisión previa |
|---|---|---|---|---|
| 1 | **Hecho el 9-dic (#270).** Quitar lo que miente: comentarios y docs que contradicen el código; una sola regla de tests locales; README | D-03, D-04, D-05, D-13, D-17, S-14, S-15 | solo comentarios | ninguna |
| 2 | **Hecho el 9-dic (directo a `main`); ver "Cómo se cerró el paso 2".** Reglas de estructura que describan el código real y pegar los textos propuestos (P-1 a P-6 del frente 1; §6 de 2, 3 y 4; §7 del 4) | A-01, A-05, A-08 (regla), A-13 (regla), D-08 (en `AGENTS.md` y `docs/agents`), D-10 (criterio), D-18 | `AGENTS.md`, `docs/agents` | Desarrollo acepta los textos |
| 3 | **Hecho el 9-dic (#271).** Guardianes de capa y raíz de `lib/` cerrada en lint, con 46 archivos exentos nombrados: al cerrar A-02, A-06, A-07, A-09, A-11 o A-13 se borra su línea de `eslint.config.mjs` | A-17 | `eslint.config.mjs` | ninguna |
| 4 | **Hecho el 9-dic; ver "Cómo se cerró el paso 4".** Archivo histórico de docs, handoff reescrito, tickets cerrados fuera, índice de ADR verificado, y las reglas que el paso 2 dejó esperando | D-01, D-02, D-06, D-07, D-08 (resto de `docs/`), D-09, D-11, D-15, D-16, D-19, D-20 | docs y un test | ninguna (varios docs los leen tests: ver advertencias del frente 4) |
| 5 | **Hecho el 9-dic (#274).** Borrar lo muerto sin decisión. S-04 no era cierto: los dos archivos `142-nuevas-*` sí corren, importados por otros tests | S-03, S-04, S-07, S-13, P-05 | sí, bajo riesgo | ninguna |
| 6 | **Hecho el 9-dic ([05-decisiones.md](05-decisiones.md)).** Lista de decisiones para desarrollo y gerencia | P-01, P-02, P-03, P-04, P-07, P-09, P-11, P-12, P-13, P-14, A-16, S-11 | no | es la sesión que las recoge |
| 7 | **Hecho el 9-dic (#275).** Fechas de Bogotá en sus módulos, con lint | A-08, S-01, S-02, S-16 | sí, bajo riesgo | ninguna |
| 8 | **Hecho el 9-dic (#279); ver "Cómo se cerraron los pasos 8, 9 y 10".** Identidad del lead fuera de `lib/sheets` | S-05, R-11, R-12 | sí, medio (ingesta) | ninguna; prerrequisito de retirar Sheets |
| 9 | **Hecho el 9-dic (#278).** Una composición del Hub para pantalla y MCP | A-04, S-06 | sí, medio | ninguna (aclarado el 9-dic) |
| 10 | **Hecho el 9-dic (#277).** Romper el ciclo del núcleo de dinero | A-02 | sí, medio (dinero) | ninguna |
| 11 | **Hecho el 9-dic (#282, #283, #284); ver "Cómo se cerró el paso 11".** Negocio fuera de rutas y componentes; molde único de webhooks y crons | A-06, A-07, A-09, A-10, A-11 | sí, medio | ninguna |
| 12 | Retiros decididos en el paso 6. Las columnas de la confirmación del ROAS salieron el 9-dic (#276, migración 0182). Quedan la migración de Sheets (tras 082 y 418) y, desde el 19-dic, el cockpit. Lo demás se queda | P-02, P-12, P-13 | sí, con DROP en dos tiempos | las del paso 6 |
| 13 | Barrido de comentarios por carpeta y métrica explicada en un solo lugar | D-12, D-14 | solo comentarios y textos | ninguna |
| 14 | Cortes de archivos grandes, `paginas.test.ts` sin mocks propios, guardianes al lint | S-08, S-09, S-10, S-18, S-19, A-03, A-12 | sí | ninguna |

### Cómo se cerró el paso 2

Choques entre propuestas y cómo quedaron:

| Choque | Quedó |
|---|---|
| Fechas: cuatro módulos (P-3) o dos más SQL y `parsearFecha` (§3 del frente 2) | Son los mismos cuatro; una sola regla. `lib/fechas/` (S-20) exigiría enmendarla |
| Cargador de pantalla en `lib/<pantalla>/` (P-1) o sin carpeta propia si es corto (frente 3, sin sinónimos) | `cargar-datos.ts` en la carpeta del dominio que muestra |
| Tope de 600 líneas (frente 2) o no partir por contar líneas (crecimiento medido, frente 1) | 600 es alarma: se justifica en la cabecera o se parte por frontera |
| Nada de historia en comentarios (frente 4) o incidente en el test y hallazgo en la excepción del lint (`tests.md`, P-4) | Prohibida, con esas dos excepciones nombradas |
| Script de una vez con registro (frente 2) o sin commitear (`convenciones.md`) | Si escribe en producción, entra y deja fila en `operations.md` §13; si solo lee, no se commitea |
| Capas en una dirección (P-4) y componentes que importan server actions | Las `acciones*.ts` son la excepción |

Lo que no se pegó, porque hoy sería falso o le falta una decisión:

- **`tests/<carpeta-de-lib-dueña>/` (P-6, A-18), al paso 14.** `vitest.config.ts` decide qué archivo corre aislado leyendo solo
  el primer nivel de `tests/`, y `tests/base-por-archivo-guardian.test.ts` igual: un test con mocks en una subcarpeta
  contaminaría a otros. Primero se hacen recursivos los dos. Hoy `tests.md` dice que la suite es plana.
- **"El MCP escribe solo lo usado" (§6.2 del frente 3): descartada.** Desarrollo decidió el 9-dic que el MCP sigue cubriendo todo
  (el 0119, que reemplazó al 0129).
- **Reglas del frente 4 que nombran archivos por crear:** entraron en el paso 4, con los cambios de "Cómo se cerró el paso 4".

### Cómo se cerró el paso 4

`docs/` queda con lo vigente y `docs/_archivo/` con la historia ([MANIFEST](../_archivo/MANIFEST.md)). Se movió, no se borró. Lo que se
hizo distinto a la propuesta del frente 4:

| Propuesta | Quedó | Por qué |
|---|---|---|
| `handoff.md` → `estado.md` | Mismo nombre, reescrito, tope 150 líneas | El skill `/handoff` y `/scaffold` escriben en ese nombre |
| `restricciones.md` → `reglas.md` | Mismo nombre | `AGENTS.md` y los mensajes del lint enlazan sus anclas |
| `feedback-loops`, `convenciones`, `tests` y `skills` en un solo `trabajo.md` | Separados; `skills` y `feedback-loops` condensados | `AGENTS.md` ya los carga por demanda: juntarlos obliga a leer todo |
| Secciones retiradas de `operations.md` y `structure.md` | Archivadas sin renumerar el resto | El código cita los números de sección |
| Índice de ADR | El test exige fila por archivo y lo retirado fuera de "Vigentes" | Faltaban 0137, 0141 y 0142, y cuatro reemplazados figuraban vigentes |

### Cómo se cerraron los pasos 8, 9 y 10

Movimientos de código sin cambio de comportamiento. Lo distinto a la propuesta:

| Propuesta | Quedó | Por qué |
|---|---|---|
| `normalizarEmail` a `lib/leads/identidad.ts` | `lib/ingesta/identidad.ts` | Ya existía: otro archivo sería un módulo sinónimo |
| Re-exports durante la migración | Ninguno; todos los importadores cambiaron en el mismo PR | Lo verifica `tsc`, y un re-export conserva el nombre que engaña |
| `MapeoColumnas` a `mapeo-webhook.ts` | `lib/ingesta/mapeo-de-columnas.ts`, con `combinarMapeo`; las fechas, en `fecha-de-celda.ts` | Lo usan también el catálogo, el CSV de reclamo y la migración |
| `lib/sheets/mapeo.ts` vacío | Conserva `MAPEO_FORMULARIO` | El lint prohíbe títulos de pregunta en `lib/ingesta` |
| Una sola función que cargue pantalla y MCP | Piezas compartidas más `resumenDelPrograma` | La pantalla carga por sección y su tope de consultas es exacto |

- **El lint impide importar `lib/sheets`** desde la app, salvo siete excepciones nombradas en `eslint.config.mjs`.
- **Antes de borrar `lib/sheets` (paso 12):** `lib/archivos/espejo-drive.ts` (respaldo de comprobantes en Drive) usa el cliente de
  Google de `lib/sheets/auth.ts`. Sale de ahí primero, o el respaldo se rompe.
- **Para el paso 11:** la tabla semanal, Cumplimiento y el desglose por SKU los leen componentes con sus propios argumentos. Al
  sacarlos (A-06) usan las mismas piezas que `resumenDelPrograma`; lo señaló Codex al revisar el #278.

### Cómo se cerró el paso 11

Movimientos de código sin cambio de comportamiento, salvo lo que se dice abajo. Lo distinto a la propuesta:

| Propuesta | Quedó | Por qué |
|---|---|---|
| Ocho archivos de `app/` con SQL (A-11) | Los 15 que el lint tenía exentos | La regla "Una ruta coordina" queda sin excepciones |
| Molde de webhooks y crons | `lib/ingesta/recepcion.ts` (`recibirWebhook`) y `lib/auth/cron.ts` (`rutaDeCron`), con su fila en `contratos.md` | Un webhook nuevo aporta dueño, firma y proceso; un cron, su tarea |
| Componentes sin base (A-06) | `lib/hub-programa/cargar-datos-de-pauta.ts` carga Pauta; el `after` que refresca Meta lo programa la página | Un componente que escribe en render corre donde nadie lo espera |
| `lib` sin importar de `components` (A-07) | Los tipos y valores viven en `lib`, junto a su cargador | El lint queda sin excepciones |

- **Cambió el comportamiento en cuatro puntos menores:** la comparación de secretos ya no revela el largo; un error inesperado
  en formularios responde 200 con el sobre marcado, no 500; el cron `mcp-retencion` responde sus errores como los demás; y si
  falla la carga de una vista de Pauta, esa visita no refresca Meta.
- **Comprobado en local:** 15 vistas del Hub dan los mismos textos antes y después del #284, y abrir Pauta dispara el refresco.
- **Queda:** Cumplimiento y el desglose por SKU los leen componentes de `components/metas` por funciones de `lib`; el lint no lo
  ve porque no importan la base. `tests/consultas-por-pagina.test.ts` mide los cargadores del Hub, no las lecturas de `pantalla`
  (semáforo, tabla, gráfica): el costo de Pauta está subestimado en ese test desde antes.

### Qué depende de qué

- **Hecho el 24-dic (#394):** los scripts de una sola vez (S-12); los que escribieron en producción tienen su fila en `docs/operations.md` §13.
- **Se puede ya:** el 14, salvo media y `lib/sheets`, que el 12 puede borrar.
  El índice y el handoff los escribe una sola sesión.
- **El 12, por partes:** el retiro de Sheets espera 082 y 418; el cockpit, el 19-dic.
- **Al final:** 13 (comentarios), para no reescribir lo que otro paso va a mover o borrar.

## Decisiones que esperan a alguien (resumen del 9-dic; manda [05-decisiones.md](05-decisiones.md))

- **Desarrollo:** nada por responder. Por hacer: el levantamiento de media (19-dic), la evaluación de Calendly (23-dic),
  preguntarle al equipo qué quiere en Recursos, y cerrar 082 y 418.
- **Media B vía desarrollo:** el Excel del 418.
