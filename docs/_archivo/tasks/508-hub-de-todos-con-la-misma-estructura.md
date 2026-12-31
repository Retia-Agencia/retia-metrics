---
id: 508
etapa: hub
serves: "docs/hub-simple.md §7 · D-8 · ADR 0048 · continúa el 422 y lo que quedaba del 419 en /hub"
depends: [504, 505, 506, 507]
status: done
---

# 508 · El Hub de todos los programas con la misma estructura

## Qué se hace

`/hub` (`app/(app)/hub/page.tsx`) queda con las mismas cuatro pestañas y los mismos bloques que el Hub de un programa:

- **conteos** (Citas, Llamadas realizadas, Ventas, SKUs) se suman entre programas;
- **porcentajes** nunca se suman: un valor por programa, lado a lado (ADR 0048);
- **dinero**, por moneda y sin convertir (regla «moneda visible»);
- el trabajo pendiente del 422 (franja, gráfica y tabla de Pauta por programa con el cargador por conjunto del 438) entra
  aquí.

## Done cuando

- `/hub` muestra Comercial, Dinero, Pauta y Objetivos.
- Una cita de un programa nunca aparece en la lista de otro.
- Los conteos de `/hub` son la suma de los de cada programa con el mismo filtro; los % se ven por programa.
- Respeta el guardián de consultas por página (438, 445, 447).

## Heredado del 504 (3-dic)

En `/hub`, Rendimiento del equipo sale con las tasas en texto y sin panel: esa página no arma `cifrasDeCloser`. Al darle
la misma estructura, cada celda tiene que abrir su panel como en `/p/[programa]/hub`.

## Diseño (desarrollo y Claude, 4-dic)

Pedido de desarrollo: no poner los bloques de cada programa lado a lado (queda estrecho y no escala con 4 o más programas),
sino ver todas las métricas de todos los programas de la forma más ordenada.

Cada pestaña de `/hub` tiene dos capas, siempre en el mismo orden:

1. **Retia completa.** Arriba, solo lo que el ADR 0048 deja sumar, en tarjetas grandes (`Cifra`): Comercial (Citas,
   Realizadas, Ventas), Dinero (SKUs vendidos, Vendido, Recaudado, Por cobrar y Entró a caja, una por moneda), Pauta
   (Inversión, Agendas, Ventas y Facturación de pauta, `cifrasDeTotalesDePauta`). Objetivos no tiene franja: las metas
   son de cada cohorte y no se suman.
2. **Comparativo por programa.** Una tabla: **una fila por programa** (crece hacia abajo, nunca hacia los lados), las
   columnas son las cifras de la pestaña. Cada celda es la `Cifra` del propio programa en tamaño celda, con su panel y su
   lista: una cita de un programa nunca aparece en la lista de otro y ningún % se combina. Sin fila total (el total ya
   está en la franja: una métrica, un lugar).
3. **Detalle de un programa.** Un selector de programa (`?programa=<slug>`, por defecto el primero visible) y, a todo el
   ancho, el cuerpo completo de esa pestaña tal como lo pinta `/p/[programa]/hub` con todas las cohortes y sin filtros de SKU ni closer:
   El día, Rendimiento del equipo (cada celda abre su panel, lo heredado del 504), embudo, escalera, motivos y caminos;
   Dinero con gráficas y cohortes; Pauta con Resultados y Origen y calidad; Objetivos con ¿Vamos a llegar? Un enlace
   lleva al Hub del programa para filtrar por cohorte, SKU o closer.

Datos: cada programa se lee con el MISMO cargador del Hub de un programa (`cargarDatosDelHubDelPrograma`), así que los
conteos de `/hub` son por construcción la suma de lo que muestra cada Hub con el mismo periodo, y el detalle reutiliza la
lectura del programa elegido (no lee dos veces). El costo crece lineal con los programas (`escalaConProgramas`), nunca
con las filas.

## Cómo quedó

- `components/hub/cuerpo-del-hub.tsx` comparte el cuerpo completo del Hub de programa.
- `lib/hub-todos/cargar-datos.ts` carga cada programa con el contrato del Hub individual y reutiliza el elegido.
- `app/(app)/hub/page.tsx` arma las cuatro pestañas con totales, comparativo y detalle.
- `components/hub/comparativo-por-programa.tsx` pinta una fila por programa.
- `lib/hub/cifras-de-todos.ts` suma solo conceptos permitidos y conserva los faltantes como cobertura parcial.
- `lib/hub-programa/cifras-del-programa.ts`: las cifras de Comercial, Dinero y Objetivos de un programa, una sola
  definición para los dos Hubs.
- Revisión (Claude, 4-dic): `/hub` lee **todas las cohortes** (sin esto cada programa tomaba su cohorte activa y uno sin
  actividad tumbaba la página); un total hereda «Parcial» del programa que lo está y lo nombra; las cabeceras del
  comparativo son el rótulo de cada cifra (las mismas palabras que sus tarjetas); sin listas para el rol sin equipo
  (paid trafficker); tabla sin cortes de línea en 375 px.
- Recorrido en local (claro, oscuro y 375 px): las cuatro pestañas, cambio de programa, programa inválido en la URL (cae
  al primero), paridad de Citas, Ventas y Dinero contra `/p/comunicarte-local/hub` con todas las cohortes, la lista de
  todos (4 + 5 = 9, separada por programa), panel de un total y de Rendimiento del equipo, rol paid trafficker.
