---
id: 514
etapa: hub
serves: "docs/hub-simple.md §7 · D-12 (una cifra en un solo lugar) · pedido de desarrollo del 5-dic tras ver el 511 y el 508"
depends: [508, 511]
status: done
---

# 514 · La cabecera de `/hub` igual a la del Hub del programa, y «Más filtros» se abre al lado

## Por qué

Desarrollo, 5-dic, tras ver el 511 y el 508: el Hub de todos los programas tiene que tener la misma cabecera que el Hub de un
programa, y «Más filtros» debe abrirse hacia el lado, no como una fila debajo.

Hoy las dos cabeceras no se parecen (fuente: `app/(app)/hub/page.tsx:79-82` y `:132-139` frente a
`app/(app)/p/[programa]/hub/page.tsx`, PR #150):

| | Hub del programa (511) | `/hub` (508) |
|---|---|---|
| Bajo el título | nada | «Sumas en la misma unidad; tasas y metas por programa» |
| Periodo | en la barra, al lado de las pestañas | dentro del cuerpo (`BarraDeLista`, bajo el `Suspense`), una fila más abajo |
| Más filtros | botón con contador; abre una fila debajo | no existe |

## Qué se hace

1. **Una sola cabecera para los dos Hubs.** `/hub` usa la misma estructura del 511: `PageShell` sin `descripcion`,
   pestañas y barra en el mismo contenedor (`flex-wrap items-start`, barra `flex-auto`), con `FiltrosDelHub`. La frase
   «Sumas en la misma unidad…» sale de la cabecera: la regla ya la dicen la franja «Retia completa» y la tabla por
   programa, y vive en el «Cómo se calcula» de cada total.
2. **La barra de `/hub` tiene lo que `/hub` filtra hoy, nada más:** Periodo visible y, detrás de «Más filtros», Comparar
   con. Sin Closer, Cohorte ni SKU (`/hub` lee todas las cohortes y no filtra por closer, 508). Si un rol no compara,
   «Más filtros» no se pinta. Objetivos, como en el programa, solo pestañas.
3. **El Periodo sube a la cabecera.** Sale de `BarraDeLista` dentro de `Contenido`, de modo que la barra se pinta antes
   de que lleguen los datos (igual que en el Hub del programa, que la arma con el contexto barato). Su `aviso` queda bajo
   la barra.
4. **«Más filtros» se abre al lado, en los dos Hubs.** Al abrirlo, sus controles aparecen en la MISMA fila, a la derecha
   del botón, como hermanos de Periodo y Closer dentro del grupo `Filtros del Hub`; si no caben, siguen la línea como
   el resto de la barra (a 375 px bajan solos). Se borra la fila `w-full` de debajo. El botón conserva `aria-expanded`,
   `aria-controls` (apunta a un contenedor `display: contents` con los controles), el contador y la cohorte visible.
5. **Las vistas de Pauta en `/hub` se quedan en el detalle del programa**, no en la barra: en `/hub` solo cambian el
   cuerpo del programa elegido, no la franja ni la tabla, así que su lugar es junto al selector de programa.
6. **Sin nada nuevo.** Ningún parámetro de URL ni comportamiento de filtro cambia; mismos componentes.

**Fuera:** el cuerpo de cada pestaña, la tabla por programa, el selector de programa del detalle.

## Done cuando

- `/hub` y `/p/[programa]/hub` con la misma cabecera en las cuatro pestañas; ningún dato de contexto dos veces.
- «Más filtros» abre sus controles al lado del botón en ambos Hubs; en escritorio, cerrado o abierto, la cabecera ocupa
  como máximo dos líneas en Pauta y una en Comercial y Dinero.
- Recorrido en claro, oscuro y 375 px como gerente y paid trafficker, en ambos Hubs; lint y build limpios.

## Decisiones de desarrollo durante el recorrido (6-dic)

- **«Más filtros» en la misma fila** (no panel lateral), con entrada deslizada corta hacia la derecha
  (`slide-in-from-left-2`, 200 ms, sin animación con `prefers-reduced-motion`). A ~1340 px, Pauta del programa con el
  panel abierto ocupa tres líneas: aceptado.
- **Un solo filtro «SKU», por nombre, en ambos Hubs.** Un SKU es nombre + cohorte (`skus_programa_slug_cohorte_idx`),
  así que el SKU puntual se arma con SKU + Cohorte. `?sku=<id>` deja de filtrar en el Hub y su lista; el MCP conserva su
  filtro por id.
- **`/hub` no compara.** Sus totales y su tabla dejan la comparación en null (`lib/hub/cifras-de-todos.ts`): solo el
  detalle la habría mostrado. Las claves de comparación de un enlace viejo se descartan al leer el periodo.
- Cohorte y SKU en `/hub` pasan al 515.
