---
id: 506
etapa: hub
serves: "docs/hub-simple.md §5.1 · D-1, D-6, D-7 · reemplaza al 427 y cierra lo que quedaba del 419 en Hoy"
depends: [501, 504, 505]
status: en main
---

# 506 · Se retira la pestaña Hoy

## Por qué

Cada bloque de Hoy ya tiene destino (`docs/hub-simple.md` §5.1): las cifras del día son Comercial y Dinero con el periodo
Hoy, los objetivos están en Objetivos, las alertas salen del Hub (D-6) y el PDF se retira porque nadie lo usa (D-7).

## Antes de borrar

Hoy lo leen más cosas que la pestaña: `lib/hub-programa/cargar-datos.ts`, `lib/hub-todos/reporte/cargar-datos.ts`,
`lib/queries/hub-todos.ts`, `lib/metricas/registro.ts` y `lib/hub/explicaciones-de-hoy.ts`. Lo que siga vivo y lea
`lib/queries/reporte-diario.ts` o `lib/hub/cifras-de-hoy.ts` pasa a las funciones de las tarjetas antes de borrar nada.
Ninguna cifra del MCP ni de Juanito puede perder su fuente.

## Qué se hace

1. `?seccion=hoy` redirige a Comercial con el periodo Hoy (los enlaces viejos siguen sirviendo).
2. Sale «hoy» de `SECCIONES_DEL_HUB` (`lib/nav.ts:29`).
3. Se borran `components/dashboard/reporte-diario.tsx`, `components/dashboard/hoy/*`, Info de Hoy, el selector de día,
   «Descargar PDF», `app/(app)/hub/reporte/` y lo que quede huérfano (estilos de impresión en `app/globals.css` incluidos).
4. Alertas y pendientes salen del Hub. Recablearlas (Mi espacio o una pestaña Alertas) es otro ticket, sin número aún
   (D-6); el 345 va con él.

## Done cuando

- Ninguna ruta pinta el reporte diario; `/hub/reporte` no existe.
- `?seccion=hoy` abre Comercial en Hoy.
- `resumen_del_hub` da las mismas cifras que antes del retiro para un día dado.
- Lint y build sin huérfanos.
