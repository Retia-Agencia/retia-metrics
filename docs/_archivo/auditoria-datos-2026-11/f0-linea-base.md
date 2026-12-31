# F0 — Línea base de la auditoría de métricas y datos (ticket 385)

- **Fecha de la medición:** 7-nov-2026 (Bogotá), tomada entre las 13:30 y las 14:00.
- **Commit del código medido:** `10467f24` (rama `claude/competent-meninsky-6bf70f`, que parte de `main`).
- **Base:** producción (ref `<ref-del-proyecto>`), **solo lectura** (`SELECT` y las funciones de `lib/queries/`). Nada se escribió.
- **Privacidad:** solo conteos, ids opacos recortados y montos; ningún nombre, correo ni teléfono.

## 1. Números dorados

### Cómo se obtuvieron

Un script desechable (no se commitea) llamó, con rol `developer` y la conexión directa, a **las mismas funciones que usa la app**:

| Superficie | Función |
|---|---|
| Hub › Comercial y Dinero | `resolverContextoDeVista` + `armarVistaDelDashboard` (`lib/queries/vista-dashboard.ts`) |
| Metas y cohorte | `leerMetasDelMes` (`lib/queries/metas.ts`), mes del último día del periodo |
| Students | `studentsDelPrograma` + `totalesDeStudents` (`lib/queries/estudiantes*.ts`), foto de hoy, todas las cohortes |
| MCP `resumen_del_hub` y `consultar_metrica` | `resumenDelHubMcp.ejecutar` y `consultarMetricaMcp.ejecutar` (`lib/mcp/herramientas/metricas.ts`) con un contexto simulado de developer |

**Periodos** (hoy = 2026-11-07, `periodo=custom` con fechas explícitas para que sean reproducibles):
`mes_cerrado` = 2026-10-01 a 2026-10-31 · `mes_en_curso` = 2026-11-01 a 2026-11-07 · `custom14` = 2026-10-24 a 2026-11-06 (14 días).
**Programas activos:** 4. **Moneda:** el valor vendido, la caja y el saldo van en USD (los tickets son USD); cada monto lleva su moneda.

### Lectura rápida (lo que esta línea base ya enseña)

1. **Hub y MCP dan lo mismo en los 4 programas y los 3 periodos** (`resumen_del_hub` entero igual a la vista del Hub; `consultar_metrica` igual en cierres, agendas, shows, grupo_vendidos y leads). **Esto es paridad por construcción, no independiente:** el MCP importa las funciones del Hub. Una discrepancia solo puede aparecer contra una reconstrucción desde las tablas (F2).
2. **El hueco de captura es el mayor del embudo:** Comunicarte octubre tiene varias agendas y varias citas sin resultado; los porcentajes de show salen sobre el resto (ver tablas).
3. **Metas y Hub › Dinero no comparan lo mismo por diseño:** Metas cuenta ventas del mes por cohorte; el Hub, ventas del rango. Con los periodos `custom14` y `mes_en_curso` las "Metas del mes" son las del mes del último día, no las del rango (se anota en la fila).
4. El nombre "cierres" del Hub y del MCP es el conteo de ventas del rango; "grupo vendidos" es otro universo (deals con show que hoy están vendidos). Es el caso 0 del ticket ([n] contra [n]); la explicación se confirma en F2.

### Tablas por programa


#### AI Second Brain Jurídico (programa `second-brain-juridico`, id `9fa173fd…`)

| Cifra | mes_cerrado (2026-10-01 a 2026-10-31) | mes_en_curso (2026-11-01 a 2026-11-07) | custom14 (2026-10-24 a 2026-11-06) |
|---|---|---|---|
| Hub › Comercial: agendas | [n] | [n] | [n] |
|   canceladas | [n] | [n] | [n] |
|   citas sin resultado | [n] | [n] | [n] |
|   shows (llamadas con show) | [n] | [n] | [n] |
|   % show (por periodo) | — | — | — |
|   cierres (ventas en el rango) | [n] | [n] | [n] |
|   % cierre / agenda a venta | — / — | — / — | — / — |
|   grupo: deals · con show · vendidos | [n] | [n] | [n] |
|   grupo: cobertura · parcial | — · entera | — · entera | — · entera |
|   grupo: % show · % cierre | — · — | — · — | — · — |
|   leads (personas) | [n] | [n] | [n] |
| Hub › Dinero: ventas | [n] | [n] | [n] |
|   vendido (USD) | [n] USD | [n] USD | [n] USD |
|   recaudado de esas ventas (USD) | [n] USD | [n] USD | [n] USD |
|   por cobrar (USD) | [n] USD | [n] USD | [n] USD |
|   caja del periodo (por moneda) | [n] (sin caja) | [n] (sin caja) | [n] (sin caja) |
|   comisión total (USD) · ventas sin comisión | [n] USD · [n] | [n] USD · [n] | [n] USD · [n] |
| Metas del mes (mes del fin del periodo): vendidos / meta cupos · meta USD | 2026-10: [n] / [n] · [monto] | 2026-11: [n] / [n] · [monto] | 2026-11: [n] / [n] · [monto] |
|   esperado · deuda · cumplimiento | [n] | [n] | [n] |
|   contratado del mes (USD) | [n] USD | [n] USD | [n] USD |
| MCP resumen_del_hub: ventas cerradas · vendido | [n] · USD 0,00 | [n] · USD 0,00 | [n] · USD 0,00 |
|   caja · agendas/shows | USD 0,00 · [n] · shows: [n] | USD 0,00 · [n] · shows: [n] | USD 0,00 · [n] · shows: [n] |
|   show · cierre (texto) | — · cobertura — | — · cobertura — | — · cobertura — | — · cobertura — | — · cobertura — | — · cobertura — |
| MCP consultar_metrica: cierres · agendas · shows | [n] | [n] | [n] |
|   grupo_vendidos · sin_resultado · leads · registros | [n] | [n] | [n] |
|   caja (cantidad · montos) | [n] · [n] (sin caja) | [n] · [n] (sin caja) | [n] · [n] (sin caja) |
| Paridad Hub = MCP (resumen entero) | igual | igual | igual |
| Paridad Hub = consultar_metrica (cierres, agendas, shows, grupo_vendidos, leads) | igual | igual | igual |

Students (foto de hoy, todas las cohortes, sin filtro): 0 estudiantes; por moneda []; sin valor vendido 0.

#### Comunicarte (programa `comunicarte`, id `fb076a4d…`)

| Cifra | mes_cerrado (2026-10-01 a 2026-10-31) | mes_en_curso (2026-11-01 a 2026-11-07) | custom14 (2026-10-24 a 2026-11-06) |
|---|---|---|---|
| Hub › Comercial: agendas | [n] | [n] | [n] |
|   canceladas | [n] | [n] | [n] |
|   citas sin resultado | [n] | [n] | [n] |
|   shows (llamadas con show) | [n] | [n] | [n] |
|   % show (por periodo) | [%] | [%] | [%] |
|   cierres (ventas en el rango) | [n] | [n] | [n] |
|   % cierre / agenda a venta | [%] / [%] | [%] / [%] | [%] / [%] |
|   grupo: deals · con show · vendidos | [n] | [n] | [n] |
|   grupo: cobertura · parcial | [%] · parcial | [%] · parcial | [%] · parcial |
|   grupo: % show · % cierre | [%] · [%] | [%] · [%] | [%] · [%] |
|   leads (personas) | [n] | [n] | [n] |
| Hub › Dinero: ventas | [n] | [n] | [n] |
|   vendido (USD) | [monto] | [monto] | [monto] |
|   recaudado de esas ventas (USD) | [monto] | [monto] | [monto] |
|   por cobrar (USD) | [monto] | [monto] | [monto] |
|   caja del periodo (por moneda) | [monto] | [monto] | [monto] |
|   comisión total (USD) · ventas sin comisión | [monto] · [monto] | [monto] · [monto] | [monto] · [monto] |
| Metas del mes (mes del fin del periodo): vendidos / meta cupos · meta USD | 2026-10: [n] / [n] · [monto] | 2026-11: [n] / [n] · [monto] | 2026-11: [n] / [n] · [monto] |
|   esperado · deuda · cumplimiento | [n] · [n] · [%] | [n] · [n] · [%] | [n] · [n] · [%] |
|   contratado del mes (USD) | [monto] | [monto] | [monto] |
| MCP resumen_del_hub: ventas cerradas · vendido | [n] · [monto] | [n] · [monto] | [n] · [monto] |
|   caja · agendas/shows | [monto] · [monto] · shows: [n] | [monto] · [monto] · shows: [n] | [monto] · [monto] · shows: [n] |
|   show · cierre (texto) | [%] · cobertura [n],3% (parcial) | [%] · cobertura [n],3% (parcial) | [%] · cobertura [n],0% (parcial) | [%] · cobertura [n],0% (parcial) | [%] · cobertura [n],1% (parcial) | [%] · cobertura [n],1% (parcial) |
| MCP consultar_metrica: cierres · agendas · shows | [n] | [n] | [n] |
|   grupo_vendidos · sin_resultado · leads · registros | [n] | [n] | [n] |
|   caja (cantidad · montos) | [n] · [monto] | [n] · [monto] | [n] · [monto] |
| Paridad Hub = MCP (resumen entero) | igual | igual | igual |
| Paridad Hub = consultar_metrica (cierres, agendas, shows, grupo_vendidos, leads) | igual | igual | igual |

Students (foto de hoy, todas las cohortes, sin filtro): varios estudiantes; por moneda [{"moneda":"USD","recaudado":25505,"porCobrar":6098}]; sin valor vendido 0.

#### Comunícate con Confianza (programa `comunicate-confianza`, id `9153d04d…`)

| Cifra | mes_cerrado (2026-10-01 a 2026-10-31) | mes_en_curso (2026-11-01 a 2026-11-07) | custom14 (2026-10-24 a 2026-11-06) |
|---|---|---|---|
| Hub › Comercial: agendas | [n] | [n] | [n] |
|   canceladas | [n] | [n] | [n] |
|   citas sin resultado | [n] | [n] | [n] |
|   shows (llamadas con show) | [n] | [n] | [n] |
|   % show (por periodo) | [%] | [%] | [%] |
|   cierres (ventas en el rango) | [n] | [n] | [n] |
|   % cierre / agenda a venta | [%] / [%] | [%] / [%] | [%] / [%] |
|   grupo: deals · con show · vendidos | [n] | [n] | [n] |
|   grupo: cobertura · parcial | [%] · parcial | [%] · parcial | [%] · parcial |
|   grupo: % show · % cierre | [%] · [%] | [%] · [%] | [%] · [%] |
|   leads (personas) | [n] | [n] | [n] |
| Hub › Dinero: ventas | [n] | [n] | [n] |
|   vendido (USD) | [monto] | [monto] | [monto] |
|   recaudado de esas ventas (USD) | [monto] | [monto] | [monto] |
|   por cobrar (USD) | [monto] | [monto] | [monto] |
|   caja del periodo (por moneda) | [monto] | [monto] | [monto] |
|   comisión total (USD) · ventas sin comisión | [monto] · [monto] | [monto] · [monto] | [monto] · [monto] |
| Metas del mes (mes del fin del periodo): vendidos / meta cupos · meta USD | 2026-10: [n] / [n] · [monto] | 2026-11: [n] / [n] · [monto] | 2026-11: [n] / [n] · [monto] |
|   esperado · deuda · cumplimiento | [n] · [n] · [%] | [n] · [n] · [%] | [n] · [n] · [%] |
|   contratado del mes (USD) | [monto] | [monto] | [monto] |
| MCP resumen_del_hub: ventas cerradas · vendido | [n] · [monto] | [n] · [monto] | [n] · [monto] |
|   caja · agendas/shows | [monto] · [monto] · shows: [n] | [monto] · [monto] · shows: [n] | [monto] · [monto] · shows: [n] |
|   show · cierre (texto) | [%] · cobertura [n],0% (parcial) | [%] · cobertura [n],0% (parcial) | [%] · cobertura [n],7% (parcial) | [%] · cobertura [n],7% (parcial) | [%] · cobertura [n],7% (parcial) | [%] · cobertura [n],7% (parcial) |
| MCP consultar_metrica: cierres · agendas · shows | [n] | [n] | [n] |
|   grupo_vendidos · sin_resultado · leads · registros | [n] | [n] | [n] |
|   caja (cantidad · montos) | [n] · [monto] | [n] · [monto] | [n] · [monto] |
| Paridad Hub = MCP (resumen entero) | igual | igual | igual |
| Paridad Hub = consultar_metrica (cierres, agendas, shows, grupo_vendidos, leads) | igual | igual | igual |

Students (foto de hoy, todas las cohortes, sin filtro): varios estudiantes; por moneda [{"moneda":"USD","recaudado":3946,"porCobrar":1468}]; sin valor vendido 0.

#### Tactical Investor (programa `tactical-investor`, id `5cc65048…`)

| Cifra | mes_cerrado (2026-10-01 a 2026-10-31) | mes_en_curso (2026-11-01 a 2026-11-07) | custom14 (2026-10-24 a 2026-11-06) |
|---|---|---|---|
| Hub › Comercial: agendas | [n] | [n] | [n] |
|   canceladas | [n] | [n] | [n] |
|   citas sin resultado | [n] | [n] | [n] |
|   shows (llamadas con show) | [n] | [n] | [n] |
|   % show (por periodo) | [%] | [n] | [%] |
|   cierres (ventas en el rango) | [n] | [n] | [n] |
|   % cierre / agenda a venta | [%] / [%] | — / [n] | [n] / [%] |
|   grupo: deals · con show · vendidos | [n] | [n] | [n] |
|   grupo: cobertura · parcial | [%] · parcial | [%] · parcial | [%] · parcial |
|   grupo: % show · % cierre | [%] · [%] | [n] · — | [%] · [n] |
|   leads (personas) | [n] | [n] | [n] |
| Hub › Dinero: ventas | [n] | [n] | [n] |
|   vendido (USD) | [monto] | [monto] | [monto] |
|   recaudado de esas ventas (USD) | [monto] | [monto] | [monto] |
|   por cobrar (USD) | [monto] | [monto] | [monto] |
|   caja del periodo (por moneda) | [monto] | [monto] | [monto] |
|   comisión total (USD) · ventas sin comisión | [monto] · [monto] | [monto] · [monto] | [monto] · [monto] |
| Metas del mes (mes del fin del periodo): vendidos / meta cupos · meta USD | 2026-10: [n] / [n] · [monto] | 2026-11: [n] / [n] · [monto] | 2026-11: [n] / [n] · [monto] |
|   esperado · deuda · cumplimiento | [n] · [n] · [%] | [n] · [n] · [%] | [n] · [n] · [%] |
|   contratado del mes (USD) | [monto] | [monto] | [monto] |
| MCP resumen_del_hub: ventas cerradas · vendido | [n] · [monto] | [n] · [monto] | [n] · [monto] |
|   caja · agendas/shows | [monto] · [monto] · shows: [n] | [monto] · [monto] · shows: [n] | [monto] · [monto] · shows: [n] |
|   show · cierre (texto) | [%] · cobertura [n],3% (parcial) | [%] · cobertura [n],3% (parcial) | [n] · cobertura [%] (parcial) | — · cobertura [%] (parcial) | [%] · cobertura [%] (parcial) | [n] · cobertura [%] (parcial) |
| MCP consultar_metrica: cierres · agendas · shows | [n] | [n] | [n] |
|   grupo_vendidos · sin_resultado · leads · registros | [n] | [n] | [n] |
|   caja (cantidad · montos) | [n] · [monto] | [n] · [monto] | [n] · [monto] |
| Paridad Hub = MCP (resumen entero) | igual | igual | igual |
| Paridad Hub = consultar_metrica (cierres, agendas, shows, grupo_vendidos, leads) | igual | igual | igual |

Students (foto de hoy, todas las cohortes, sin filtro): varios estudiantes; por moneda [{"moneda":"USD","recaudado":20425,"porCobrar":9425}]; sin valor vendido 0.

## 2. Reclasificación de los tickets 351 a 362 (los arreglos de la auditoría del 30-oct)

Evidencia leída el 7-nov contra los archivos, el tracker (`docs/tasks/README.md`), `git log` y el código del commit `10467f24`. "Casillas" = marcadas / abiertas en el "Done cuando".

| Id | Tracker | `status:` del archivo | Casillas | Commits que lo tocan | Veredicto |
|---|---|---|---|---|---|
| [n] | `[ ]` todo | `todo` | [n] / [n] | `24af04d1` (auditoría), `23abe2bb` (mitad de pauta), `213c2279` (backfill del gasto), `016106ec` (recorrido), `8e9278d0` (ola [n]) | **Parcial.** Hecho: ROAS y costo por agenda con cobertura, un convertidor de gasto (`tests/roas-de-pauta.test.ts`, `gasto-paridad.test.ts`, `convertir-gasto.test.ts`), backfill del 1 al 7-oct. Falta: el % de show como razón parcial (`lib/cobertura.ts` existe y se prueba solo, pero `tasas-del-grupo.ts` no lo devuelve) y que ninguna tarjeta reciba un `number` suelto (`costo` sigue `number \| null`; `RazonConCobertura` la usan [n] archivos y `CifraDeRazon` solo la celda de ROAS). Las dos casillas abiertas dependen de [n]. |
| [n] | `[x]` done | `done` | [n] / [n] | `3f7bbdc0`, `525e782f`, `c15c259b`, `5361e160` | **Hecho.** `tests/venta-una-definicion.test.ts` ([n] casos); `ventasConDiaEn` tiene llamadores en [n] archivos de `lib/app/components/scripts`. Coherente. |
| [n] | `[ ]` todo | `todo` | [n] / [n] | `24af04d1`, `23abe2bb` | **Vigente, apenas rozado.** No existen `showPorDeal` ni `ocurrioSql` (el diccionario los cita: [n] ocurrencias en código). Lo único movido es la asistencia por cita (`lib/queries/tasa-show-por-cita.ts`, `tests/show-por-cita.test.ts`, de los tickets [n] y [n]), sin la regla DA-3/DA-4 ni guardianes. Espera DA-3 (desarrollo) y DA-4 (Pauta). Bloquea las dos casillas abiertas del 351. |
| [n] | `[ ]` todo | `todo` | [n] / [n] | `24af04d1` | **Vigente sin empezar.** No hay módulo de anclas de fecha ni guardián; `lib/queries/embudo-formulario.ts` conserva su propio `diaDeEnvio`, y no hay función única de "registro / lead / sin UTM" fuera del emparejador. |
| [n] | `[ ]` todo | `todo` | [n] / [n] | `24af04d1` | **Vigente sin empezar.** `lib/queries/pauta-interina.ts`, `components/pauta-interina.tsx` y `categoriaDe` siguen vivos ([n] archivos de `lib/app/components` los importan, entre ellos `metricas-con-filas.ts`). Depende de [n] a [n]. |
| [n] | `[ ]` todo | `todo` | [n] / [n] | `76b2b5db` (reja y backfill), `597fa7a2` (backfill aplicado), `8e9278d0` | **HECHO, se cierra aquí.** Verificado hoy con un `SELECT`: ventas vigentes (`ganado_parcial`/`ganado_completo`, `anulado_en` nulo) con `comision_porcentaje` nulo = **[n]**; el Hub muestra [n] ventas sin comisión en los [n] programas y [n] periodos; `tests/mover-etapa.test.ts` ("no vende si el programa no tiene porcentaje de comisión") y `tests/rellenar-comision.test.ts`. Faltaba solo cambiar `status:` y la fila del tracker. |
| [n] | `[x]` reemplazado | `reemplazado` | [n] / [n] | `d833c6e5` | **Obsoleto, reemplazado por el 374** (hecho, 3-nov). Su guardián vive hoy en `tests/hub-vocabulario-guardian.test.ts`. Coherente; las [n] casillas abiertas no cuentan (N9 solo exige casillas a los `done`). |
| [n] | `[ ]` todo | `todo` | [n] / [n] | `24af04d1`, `d833c6e5` | **Vigente, alcance reducido.** La parte del Hub la hizo el 374. En código ya casi no hay formato local (único `toLocaleDateString` fuera de `lib/format.ts`: `components/calendly/selector-de-hora.tsx:82`), pero `lib/format.ts` no tiene el formateador de razón con la regla del vacío (`razon`/`—`/`Sin datos`) ni guardián de formato. Espera DA-7 (Gerencia). Fase [n]. |
| [n] | `[ ]` todo | `todo` | [n] / [n] | `24af04d1`, `d833c6e5` | **Vigente, alcance reducido.** Hub lo cubrió el 374 y Comercial el 372. Quedan Mi espacio y el resto de pantallas; el guardián de jerga existente (`hub-vocabulario-guardian`) solo recorre las carpetas del Hub. Espera DA-6 (desarrollo). Fase [n]. |
| [n] | `[ ]` todo | `todo` | [n] / [n] | `24af04d1`, `d833c6e5`, `2c7c1810` | **Vigente sin empezar** para las cinco listas operativas (los filtros del Hub pasaron al 377, que sigue `todo`). Siguen tres componentes de fecha (`components/selector-periodo.tsx`, `components/filtro-fecha-lista.tsx`, `components/filtros/filtro-fecha.tsx`) y `components/filtro-dashboard.tsx` con nombre viejo. |
| [n] | `[ ]` todo | `todo` | [n] / [n] | `24af04d1`, `c9c5ec85`, `0224efd2` | **Parcial.** Hecho: `/ajustes/canales` ya redirige a Hub › Origen (`app/(app)/ajustes/canales/page.tsx`). Falta: el guardián del diccionario (no existe ningún test que lea `docs/metricas.md`; el sondeo de la Parte [n] encuentra [n] nombres citados que no existen y [n] función sin llamador), el retiro de `estados_llegada` ([n] comentarios en `lib/ingesta/`) y de la tabla `canales` con su catálogo (`lib/catalogo/canales.ts`, `from(canales)`), y `pauta-interina` ([n]). |
| [n] | `[ ]` todo | `todo` | [n] / [n] | `1ae0543d`, `c9c5ec85`, `8e9278d0` | **HECHO, se cierra aquí.** `tests/tracker-coherente.test.ts` existe, está mordido en los dos sentidos (casos que fallan con una fila desfasada) y recorre el tracker entero; el grep de "agendas del CRM" solo deja ADR 0088, `metricas.md` §Semáforo y `hub.md` (todos describen el costo por agenda del **Hub**, que sí usa las agendas del CRM, o historia). Faltaba cambiar `status:` y la fila del tracker. |

**Resumen:** hechos y cerrados con esta sesión: **356 y 362** (más el 352, que ya estaba); parciales: **351, 361**; vigentes sin empezar: **353 (rozado), 354, 355, 358, 359, 360**; obsoleto: **357** (por el 374). Cadena de bloqueo real: 353 (espera DA-3/DA-4) → 351 (2 casillas) → 355; 354 es independiente y se puede abrir ya.

**Hallazgo de N9 que sigue abierto:** el tracker mantiene 11 excepciones nombradas en `tests/tracker-coherente.test.ts` (`EXCEPCIONES`) y una lista congelada de 80 tickets cerrados antes de la N9 sin casillas. No se tocan aquí.

## 3. Verificación del ADR 0115 (N1 a N9): ¿existe el guardián y muerde?

"Muerde" = el test falla si alguien reintroduce lo que prohíbe (se leyó su contenido, no solo su nombre). Un "guardián" que solo comprueba una salida fija no muerde el patrón.

| Regla | Guardián que el ADR promete | Qué existe hoy | ¿Muerde? | Falta |
|---|---|---|---|---|
| **N1** un concepto, un módulo | Un guardián por concepto, molde `vigencia-centralizada` ([n], [n], [n]) | `vigencia-centralizada.test.ts` (recorre `lib/`, `app/`, `components/`, `scripts/` cadena por cadena, mordido: [n] referencias a morder), `venta-una-definicion.test.ts` (venta, [n] casos), `saldo-centralizado.test.ts` (dinero), `show-por-cita.test.ts` (solo una vista de Hoy), `closer-identidad.test.ts` | **Sí** para vigencia, venta y saldo. **No** para show/no show/cita sin resultado (el test de show-por-cita prueba un escenario, no impide una segunda fórmula). | **Sin guardián:** show, no show y cita sin resultado ([n], ni `showPorDeal` ni `ocurrioSql` existen); ancla de fecha, registro, lead y "sin UTM" ([n]); gasto convertido (solo hay paridad, no un guardián que caza una conversión suelta); calendario hábil. |
| **N2** paridad probada | Tests de paridad por concepto ([n], [n], [n]) | `gasto-paridad.test.ts` ([n] caso), `atribucion-canal-sql.test.ts` (gemela SQL/TS del área, ejecutadas), `preguntas-disponibles-paridad.test.ts`, `sin-resultado-compartido.test.ts` ([n] caso), `venta-una-definicion.test.ts` | **Parcial.** Existen y son de caso concreto. | Sin paridad probada para show (DA-4 reagenda), anclas de fecha de envío (parcial sin fecha), "sin UTM" SQL/TS, ni "Deals creados" Hub contra escalera. |
| **N3** toda razón con cobertura | El tipo: la tarjeta no compila con un `number` suelto ([n]) | `lib/cobertura.ts` (`RazonConCobertura`, `razon()`), `tests/cobertura.test.ts` ([n] casos), `CifraDeRazon` | **Parcial.** El tipo solo se exige en la celda de ROAS; `costo` por agenda y el % de show siguen `number \| null`. Ningún test impide una tarjeta nueva con un número suelto. | Aplicarlo a show, cierre, costo por agenda, tarjetas de Hoy y Comercial y al contrato de WhatsApp ([n]/353). |
| **N4** un nombre por concepto | Guardián de rótulos sobre `app/`, `components/` y `lib/reporte-whatsapp/` ([n]→[n]) | `hub-vocabulario-guardian.test.ts` + `lib/vocabulario-metricas.ts` (mordido en [n] sentidos) | **Sí, pero solo en las carpetas del Hub** (`CARPETAS` = selector, variación, pauta, `app/(app)/hub`, `hub` del programa, `components/dashboard`, `metas`, `hub`). | **No cubre** `lib/reporte-whatsapp/`, listas operativas, Mi espacio, Deals, Leads, ni el MCP (el MCP devuelve `embudo.cierres` y `dinero.ventas` tal cual: hallazgo del ticket 385). |
| **N5** pantalla para quien la usa | Guardián de cadenas en JSX y de helpers de formato locales ([n], [n]) | El mismo `hub-vocabulario-guardian` (jerga, solo Hub). Formato: `tests/format.test.ts` prueba `lib/format.ts` pero **ningún test caza un formateador local**. | **Parcial.** Jerga solo en el Hub. Formato: **no muerde** (hoy hay un `toLocaleDateString` suelto, `selector-de-hora.tsx:82`, y nada lo detecta). | Guardián de formato local y de jerga fuera del Hub; `razon` y la regla del vacío en `lib/format.ts` ([n]/359). |
| **N6** se exige al escribir | Tests de la reja en `moverEtapa` ([n]) y del aviso ([n]) | `tests/mover-etapa.test.ts` ("no vende si el programa no tiene porcentaje de comisión", línea 707), `tests/rellenar-comision.test.ts` | **Sí** para la comisión (y el conteo en producción es [n]). El aviso [n] de llamada sin resultado: no hay un test con ese nombre; la cobertura de citas sin resultado sigue baja (Comunicarte octubre: [n] de [n]). | Verificar en F2/F6 que el aviso exista y se pruebe; la alarma de envío pago sin `utm_id` ([n]) vive en otro módulo de salud y no se auditó aquí. |
| **N7** reemplazar es borrar | Guardián del diccionario: cada función citada en `metricas.md` existe y tiene un llamador fuera de `tests/` ([n]) | **No existe.** Ningún test lee `docs/metricas.md`. | **No** (no hay guardián). Sondeo manual del 7-nov sobre [n] identificadores con mayúscula citados en el diccionario: **[n] funciones citadas que no existen con ese nombre** (`ocurrioSql` y `showPorDeal`, por construir en el 353; `showPorCita`, que en el código es `showPorCitaDelRango`; `armarMensaje`, que es `armarMensajeDeLaHora`); `agruparEnvios` es un alias de import de `agrupar` (`lib/queries/hechos/envio.ts`) y `cortePagoRapidoDias` y `pctDelPaso` son campos, no funciones. **[n] función sin llamador fuera de su archivo y de tests:** `tasaDelDia` (`lib/trm/consultar.ts:14`, una sola ocurrencia en código). | El guardián entero ([n]). Es la regla sin dientes: el sondeo de hoy prueba que el diccionario ya se desfasó. |
| **N8** jerarquía y enmiendas arriba | Revisión, con la lista en el "Done cuando" de todo ticket de métricas ([n]) | Es **revisión manual** por diseño; la lista N8 está como casilla en [n] a [n] | **No aplica test.** Se cumple al cerrar cada ticket; hallazgo: `metricas.md` cita `showPorDeal`/`ocurrioSql` que no existen (documenta lo planeado como si fuera hecho). | Marcar en el diccionario qué filas son "por construir" (🟡) para que no se confundan con vigentes. |
| **N9** terminado con evidencia | `tests/tracker-coherente.test.ts` ([n]) | Existe, [n] casos, mordido en los dos sentidos; recorre todas las filas del tracker. | **Sí**, con deuda nombrada: [n] excepciones de estado y [n] tickets viejos sin casillas (lista congelada que solo puede achicarse). | Achicar las excepciones; con esta sesión [n] y [n] quedan coherentes. |

**Guardianes que no existen o no muerden (la lista que pidió desarrollo):**
1. **N7 completo**: no hay guardián del diccionario.
2. **N1** para show / no show / cita sin resultado, anclas de fecha, registro, lead, "sin UTM", gasto convertido y calendario.
3. **N2** para show (reagenda), anclas de envío y "sin UTM" SQL/TS.
4. **N3** como tipo obligatorio: solo ROAS lo cumple.
5. **N4/N5** fuera de las carpetas del Hub (WhatsApp, listas, Mi espacio, MCP) y el guardián de **formato local**.
6. **N6**: el aviso de llamada sin resultado (341) no tiene test identificable.

## 4. Cómo repetir esta medición

El script no se guardó en el repo a propósito (N7: no dejar cargadores sueltos). Para repetirla: llamar con `tsx` y la conexión directa a las seis funciones de la tabla de la sección 1, con los mismos periodos y `hoy`. Comparar con estas tablas **antes** de cambiar cualquier fórmula (ticket 385 F6, punto 2: una enmienda actualiza los números dorados en el mismo commit).
