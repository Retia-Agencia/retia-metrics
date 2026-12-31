---
id: 414
etapa: pauta
serves: "docs/paid-media-excels-2026-11-10.md §5 opción B y §6 · pedido de media B (7-nov): sección diaria · docs/diseno-cifra-y-pauta.md §4.3"
depends: [412, 419]
status: done  # 9-dic (decisión de desarrollo): desarrollo acepta la tabla como está; el chip «Cambio contra el día anterior» queda fijo (la comparación va siempre)
---

# 414 — Tabla de Pauta por día

> **2-dic ([hub-simple](../hub-simple.md) §6, aprobado por desarrollo):** sigue; su bloque Comercial lo cambia el 507 y su fila Agendadas el 503.

## Alcance

- Paso `dia` en `cargarPautaSemanal` (`lib/queries/hechos/pauta-semanal.ts`) y en la tabla; interruptor Por semana | Por día en
  la URL (`lib/series-pasos.ts`); el título cambia ("¿Qué día rindió mejor?") y el chip dice "Cambio contra el día anterior".
- La última columna "en curso"; Comercial "Parcial" en ella. CSV por día.
- Columnas razonables con desplazamiento horizontal y la primera columna pegada.
- **Fila propia "Agendas según Meta"** en Tráfico (hoy va dentro del costo según Meta).
- Si desarrollo ya decidió D-A, D-B y D-E (403 F1), sus arreglos en este mismo archivo van **antes** (I-1, I-2, I-8), cada uno con su
  test en rojo primero.

**Bloqueo para cuadrar con el Excel (no para construir):** DM-8 (Q-2 y Q-3).

**Migración:** Ninguna.

## Done cuando

- [x] Test de paridad: la suma de los días de una semana = la semana (conteos y dinero; tasas sobre sus partes).
  *(12-nov: `tests/pauta-semanal.test.ts` › «414»: inversión, agendadas, agendas de Meta, ventas y vendido suman la semana;
  CPM, CTR y llegada suman sus partes; el costo de la semana es el gasto de los días entre sus agendas, porque un día con 0
  agendas no tiene costo.)*
- [x] **9-dic (decisión de desarrollo): desarrollo acepta la tabla como está; el chip «Cambio contra el día anterior» queda fijo (la comparación va siempre).** Por día con "en curso", "Parcial" y CSV; igual al boceto. *(Hecho: «en curso», «Parcial» en Comercial de la columna
  que contiene hoy, CSV `pauta-diaria-…csv` y textos de la celda en día. **Falta** compararlo lado a lado con el boceto.)*
- [x] **(Enmienda 13-nov, H-3 de `docs/reportes/revision-hub-metricas-mcp-2026-11-13.md`.) Toda celda que abre una lista
  cuenta lo mismo que su lista.** Deuda escrita en el handoff del 11-nov: "ninguna otra celda de la tabla semanal tiene su
  enlace verificado contra su lista"; ese día Asistencia abría un 404 y la barra de agendas decía 4 con una lista de 3.
  Hoy `tests/pauta-semanal.test.ts` lo prueba para Agendadas, Ventas, Vendido y la parte de arriba de las tres tasas.
  **Falta un test exhaustivo:** recorre todas las claves de `ClavePautaSemanal` y, para cada una, o compara el valor de la
  celda con el total de la lista a la que enlaza (en la columna de una semana, en la de un día y en el Total), o la clave
  está en una lista nombrada "sin lista, con su razón" (inversión, CPM, CTR, frecuencia: son de Meta, no hay personas que
  listar). Exhaustivo en compilación (`Record<ClavePautaSemanal, …>`): una fila nueva obliga a decidir. Base sembrada con
  una orgánica, una anulada, otro programa y un deal anulado con llamada vigente (ADR 0038). Cubre también las subfilas
  **Por cuenta** del 416 (`?por_cuenta=1`): cada subfila es de Meta y va en la lista "sin lista", pero el test comprueba
  que no enlazan a nada. *(Hecho 7-dic: `tests/pauta-semanal.test.ts` › «414 H-3: toda celda que abre una lista cuenta
  lo mismo que su lista». `Record<ClavePautaSemanal, …>` exhaustivo; el mapa de enlaces vive ahora en
  `lib/pauta/evidencia-de-celda-semanal.ts`. Reemplaza al test de 419 de Ventas y Vendido y al renglón de la lista de
  shows del 507. Todas las celdas cuadraron con su lista; una razón sin valor («—») no trae partes y no se compara.)*
- [x] Agendas según Meta como fila. *(Rótulo canónico «Agendas de Meta», justo antes de su costo; mismo número que el
  denominador del costo según Meta.)*

## Avance

**12-nov (carril P).** `cargarPautaSemanal` recibe `paso: "semana" | "dia"` y devuelve `columnas` y `celdas.porColumna`
(antes `semanas` y `porSemana`; renombrado en los llamadores y tests). Por día, una columna por día del periodo **hasta hoy**
(un día futuro no tiene nada que medir); las lecturas por columna (gasto, costos, dinero, ROAS) van de a 4 para no llenar el
pooler con ~31 columnas. El grupo de citas por día sale de `gruposPorTramo` (`lib/queries/tasas-del-grupo.ts`; `gruposPorSemana`
lo usa). La columna que contiene hoy marca Parcial las tres tasas de Comercial (también el Total si el periodo llega a hoy).
Interruptor **Por semana | Por día** en `?tabla=dia` (`pasoDeTablaDePauta`), el título cambia («¿Qué semana / día rindió
mejor?»), la leyenda de la línea pequeña va encima de la tabla, la columna Métrica queda pegada al desplazar y el botón dice
«Descargar CSV». `agendas_meta` apunta al concepto `costo_agenda_meta` en `lib/metricas/pendientes.ts` (es su denominador, no
concepto aparte; **archivo del carril D, una línea**).
**Verificado:** typecheck, eslint, 14 archivos de tests del área (245), `npm run build`, recorrido en `dev:local` como gerente
(oscuro escritorio, claro 375 px sin scroll de página, CSV 200, vista semanal intacta, consola limpia).
**Falta:** el chip «Cambio contra el día anterior» como interruptor (hoy la comparación va siempre y la leyenda lo dice);
comparar con el boceto; `test:humo`; el cuadre con el Excel (DM-8).

- **8-dic (auditoría del tracker):** el trabajo ya está en main: `401cdeea` (tabla por día, «Agendas de Meta», «en curso» y «Parcial»), `c24e08be` (#175, test de H-3) y el test de paridad del 12-nov. Lo que sigue abierto no es código pendiente de escribir sino una verificación visual contra el boceto (persona) y la decisión sobre el chip «Cambio contra el día anterior» (hoy la comparación va siempre y la leyenda lo dice, `components/pauta/tabla-semanal.tsx:84`). El cuadre con el Excel ya no es bloqueo (Q-2, 17-nov: el CRM es la fuente de verdad).

## 17-nov: respuestas de Paid Media
- **Q-6: toda semana va de lunes a domingo, en los tres programas.** La columna semanal de la tabla ya es lunes a domingo (D-3); no hay que soportar el corte sábado a viernes de la hoja de ComunicArte. Al cuadrar contra ese Excel, comparar por días, no por su semana.
- Q-2 (operaciones): el CRM es la fuente de verdad en agendas; el Excel deja de ser referencia de cuadre. Q-3: los resultados faltan porque los closers no marcan, no por la tabla. Bloqueo restante: la cobertura diaria de resultados (428).
