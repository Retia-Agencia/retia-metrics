---
id: 416
etapa: pauta
serves: "docs/paid-media-excels-2026-11-10.md §2 (inversión por cuenta, creador A y creador B) y §6 · docs/diseno-cifra-y-pauta.md §3, §4.3 y §5.1 · Q-8"
depends: [412]
status: done  # 8-dic (decisión de desarrollo): desarrollo acepta la presentación Total / Por cuenta (Q-8)
---

# 416 — Pauta por cuenta

## Alcance

- Dimensión `cuenta` en `lib/queries/hechos/dimensiones.ts` para el gasto (vía `pauta_objetos.cuentaId`).
- Interruptor **Total | Por cuenta** en la tabla: subfilas por cuenta bajo Inversión, Agendas según Meta y Costo por agenda según
  Meta; "Cuenta" en Ver por de "¿Qué trae ventas?"; "Cuenta de Meta" en el filtro Ver solo.
- Nunca suma programas. Si Paid Media responde Q-8 con "columnas fijas", ajustar la presentación, no la consulta.

**Migración:** Ninguna.

## Done cuando

- [x] La suma de las cuentas = el total del programa (test). `tests/pauta-por-cuenta.test.ts`: Inversión y Agendas según
  Meta por semana y por día, «Ver por Cuenta» en inversión, agendadas y ventas, y la dimensión del hecho de gasto.
- [x] Las tres superficies (tabla, Ver por, Ver solo) dicen lo mismo de cada cuenta. La cuenta de un gasto es
  `pauta_objetos.cuenta_id` (`cuentaDelGasto`, `lib/queries/hechos/gasto.ts`): la tabla y el hecho de gasto la usan directo;
  «Ver por Cuenta» y «Ver solo › Cuenta de Meta» leen esa misma columna por el árbol de objetos
  (`objetosParaAtribucionDePauta`, `perteneceAlCorte`/`objetoPerteneceAlCorte`). `tests/pauta-por-cuenta.test.ts` compara la
  inversión de cada cuenta entre las tres.
- [x] Desarrollo acepta la presentación contra Q-8 (8-dic, desarrollo) (botón Total | Por cuenta, N cuentas desde `cuentas_publicitarias`, nunca dos columnas fijas).

## Avance

**7-dic · cierre**

- «Ver solo › Cuenta de Meta» ya existe (420 fase 2a, 17-nov) y la tabla se corta por los deals del corte (2b). Verificado en el
  código: la inversión de una cuenta sale de `pauta_objetos.cuenta_id` en las tres superficies; test nuevo en
  `tests/pauta-por-cuenta.test.ts` que compara tabla, «Ver por Cuenta» y «Ver solo» (cuentas creador B y creador A, esta en USD).
- **Decisión sobre la cuenta en envío, agenda, cita y venta (`aun` en la matriz):** no se construye otra dimensión. «Ver solo ›
  Cuenta» ya corta TODA la pantalla por la vía del corte: un deal pertenece a la cuenta si su envío de origen cae en una campaña de
  esa cuenta (`atribucionPorDeal` → `perteneceAlCorte`), y agendas, citas, ventas y registros salen de esos deals. La celda de la
  matriz (`tests/matriz-hechos-dimensiones-guardian.test.ts`) pasa de `aun` a `no:` con esa razón. Lo único que no cubre es
  agrupar por cuenta de Meta en `consultar_hechos` del MCP para esos cuatro hechos: si Paid Media lo pide, se abre ticket aparte.
- Q-8 ya estaba respondida (17-nov) y la presentación la cumple; queda que desarrollo la vea. Por eso `en main` y no `done`.

**16-nov · «Ver solo» fase 1: atribución compartida**

La canonización, los alias y la jerarquía hasta cuenta de Meta pasan a `lib/queries/atribucion-de-pauta.ts`, consumido por
el ROAS sin consultas nuevas ni cambio de pantalla. `CortePauta` y `perteneceAlCorte` aún no filtran; el selector queda
pendiente. Las **decisiones de desarrollo B (16-nov)** para fases 2 y 3 están en el [420](./420-pauta-en-dos-vistas.md#avance-11-nov),
incluida la exclusión de «Sin cuenta de Meta» del selector. Sin cambios en hechos, métricas, esquema ni expectativas
existentes. Typecheck pasó; lint: 0 errores y 7 advertencias en archivos no tocados. Tests de dominio y MCP no verificados:
`npm test -- …` se detuvo antes de Vitest por `spawnSync ps EPERM` del sandbox; sin eludir el lanzador, suite completa ni
recorrido visual. Sin `.env*`, bases reales, servicios externos, migraciones, commit ni push.


### 13-nov · tabla y «Ver por Cuenta» (carril P)

- **Una sola respuesta a "¿de qué cuenta es este gasto?"**: `cuentaDelGasto` (`pauta_objetos.cuenta_id` del objeto del gasto)
  en `lib/queries/hechos/gasto.ts`. El gasto cargado a mano no tiene cuenta y sale aparte como **«Sin cuenta de Meta»**, para
  que las cuentas sumen el total. La dimensión se llama `cuenta_meta`, no `cuenta`: en envío, agenda, cita y venta `cuenta` ya
  es la cuenta del UTM («Instagram · creador B», ADR 0087). **Aviso al carril D**: falta el término «Cuenta de Meta» en
  `overview.md` §11; se agregó `cuenta_meta` a la línea de dimensiones del Gasto en `docs/metricas.md`.
- **Tabla**: interruptor **Total | Por cuenta** (`?por_cuenta=1`). Subfilas sangradas bajo Inversión, Agendas según Meta y Costo
  por agenda según Meta, de más a menos inversión. La inversión sale de las mismas filas de gasto que la celda; las agendas y el
  costo, del desglose por cuenta de `costoPorAgendaDeVentana` (`porCuenta`). Si la celda de la fila no se calcula, la de la cuenta
  tampoco. La explicación de una subfila dice "en la cuenta X" y lleva el filtro «Cuenta de Meta». El CSV trae las subfilas.
- **«¿Qué trae ventas?»**: «Ver por» = Cuenta | Canal | Campaña | Anuncio. Nivel `cuenta_meta` en el ROAS de pauta (también en el
  MCP, que expone `NIVELES_PAUTA`), con su lista: los envíos de las campañas de esa cuenta.
- **Bug arreglado de paso**: un renglón con inversión en pesos y sin TRM del día (USD en 0) se escondía en «¿Qué trae ventas?»;
  pasaba también con campañas. Ahora cuenta como visible con gasto en cualquiera de las dos monedas (test).
- **Medido en producción (solo lectura)**: Comunicarte tiene cuatro cuentas de Meta (cuenta publicitaria de creador B, Cuenta Publicitaria
  creador A, cuenta en USD de creador A y cuenta en USD de creador B, estas dos en USD); Tactical y Comunícate con Confianza, una cada una. Q-8 decide si
  se agrupan por persona (creador A, creador B) como en el Excel.
- **Verificado**: typecheck, eslint, 22 archivos de tests (216), `npm run build`, recorrido en `dev:local` como gerente con dos
  cuentas sembradas en Docker (oscuro escritorio, claro 375 px sin desborde de página, explicación de una subfila, consola limpia;
  la tabla y Ver por dan la misma inversión por cuenta). **No verificado**: suite completa (CI), `test:humo`, lado a lado con el
  boceto.
- **Base local**: la 0133 no migraba en Docker por dos objetivos de inversión sin moneda cargados a mano antes de la migración;
  se borraron (solo Docker).
- **8-dic (decisión de desarrollo):** desarrollo acepta la presentación Total / Por cuenta contra Q-8 de Paid Media; con eso se cierra la última casilla.

## 17-nov: Q-8 respondida (Paid Media)
El desglose es un **botón Total / Por cuenta**, escalable: debe servir para N cuentas por programa (hoy ComunicArte tiene dos, creador A y creador B, en COP y USD), **nunca dos columnas fijas**. Las cuentas salen de `cuentas_publicitarias` del programa, no de nombres escritos en el código.
