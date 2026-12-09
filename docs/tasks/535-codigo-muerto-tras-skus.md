---
id: 535
etapa: sku
serves: "Mani, 9-dic: que no quede código muerto ni partes del CRM inconsistentes con el estado del repositorio"
depends: [534]
status: en curso  # 9-dic
---

# 535 · Código muerto y textos del modelo viejo de cohortes

## Lo medido (9-dic, `main` f2e63da9)
Barrido con el compilador de TypeScript (exportaciones y archivos sin lector fuera de su archivo o de los tests), más
`rg` por nombre. Lista completa en la sesión del 9-dic; aquí queda lo que se corta y lo que se deja con su razón.

## Se borra (sin lector en producción)
- Archivos sin importador: `components/dashboard/alertas.tsx`, `components/hub/piezas-de-info.tsx`,
  `components/hub/tabla-de-contenido.tsx`.
- Acciones de servidor sin pantalla que las llame (el MCP usa su propia función de `lib/`): `marcarLinkEnviadoAccion`,
  `marcarNovedadCalendlyVistaAccion`, `abrirNovedadCalendlyAccion`, `moverDeal`, `crearPersonaAccion`,
  `guardarCloserIdPropioAccion` y `asignarMiCalendlyAccion` (duplicado de la de Mi espacio), con sus tests y su línea de
  `lib/mcp/cobertura.ts`.
- `siguienteCodigoDeCohorte` y su test: el ciclo nace con su SKU (ADR 0139).
- Campos y joins que nadie lee: `cohortId`, `claveCloser` y `claveCloserHistorica` de `VentaDelRangoConValor`
  (`lib/queries/dashboard.ts`), el `leftJoin(cohorts)` de `lib/queries/embudo-etapas.ts`, `esActivaSugerida` (siempre
  `false`) de la ficha.
- Exportaciones sin ningún lector: se borra la función si nadie la usa, o se quita solo `export` si su archivo la usa.

## Se corrige (texto que describe el modelo viejo)
- «Crea una cohorte antes de definir sus objetivos» y «No hay una cohorte activa. Configúrala en Programa»: un ciclo
  nace al crear un SKU con su ventana (ADR 0139, 0151).
- El paso de configuración «Cohorte activa: la cohorte que se está vendiendo y su meta»: la meta es del SKU.

## Se deja, con razón
- Estado del ciclo (futuro, activo, cerrado): el ADR 0151 lo mantiene como espejo de las ventanas de sus SKUs, y lo
  leen el Hub, la proyección, Hoy y el semáforo.
- Venta directa de la pasarela (`registrarVentaDeLaPasarela`, `cohortesVendiendo`): la fase 3 del 525 la difirió hasta
  el primer enlace de Hotmart; retirarla es decisión de Mani.
- Acciones de Media sin pantalla: el módulo se está rediseñando.
- Scripts de backfill de una sola vez (`scripts/376-*`, `rellenar-*`): son la evidencia de lo que se corrió en
  producción.
- Exportaciones que solo usan los tests y son funciones puras o entradas de guardianes, y los tipos inferidos del
  esquema: no estorban.

## Done cuando
- [ ] En main con CI verde y revisión de Codex.
