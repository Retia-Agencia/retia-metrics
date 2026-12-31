---
id: 511
etapa: hub
serves: "docs/hub-simple.md §7 · D-12 (una cifra en un solo lugar) · pedido de desarrollo del 2-dic tras el recorrido del 501"
depends: [505, 506]
status: done
---

# 511 · La cabecera del Hub: una sola línea de contexto

## Por qué

Desarrollo, 2-dic, tras ver Comercial en producción: la parte de arriba del Hub (pestañas y filtros) «se ve saturada y fea, no
sé a dónde mirar y no hay armonía». Es el mismo problema que el resto del plan, pero en la cabecera: el mismo dato se
repite varias veces y cada fila pesa lo mismo. Fuente: `app/(app)/p/[programa]/hub/page.tsx:218-280` y
`components/hub/filtros-del-hub.tsx`.

Lo que se ve hoy en Comercial, de arriba abajo:

| # | Fila | Qué repite |
|---|---|---|
| 1 | Programa y «Cohorte C4 · 1 dic 2026» | cohorte y periodo |
| 2 | Pestañas (en Pauta, otra fila de pestañas: Resultados y la otra vista) | · |
| 3 | Cohorte, Nombre del SKU, SKU, Periodo, Closer, Comparar con (en Pauta además el corte y una línea de resumen de filtros) | · |
| 4 | «C4 · se vende del 11-nov al 30-ene-2027 · primera venta · última · varios vendidos de 60 · …» | cohorte; los cupos son de Objetivos |
| 5 | Título de la sección («Comercial») y «C4 · 1 dic 2026 · todos los closers» | la pestaña, la cohorte, el periodo y el closer |

La cohorte aparece cuatro veces, el periodo tres y el nombre de la sección dos.

## Qué se hace

Primero un boceto en `docs/bocetos/` con la forma de tarjetas ya aprobada (`docs/bocetos/una-forma-de-metrica.html`), en
claro, oscuro y 375 px. Desarrollo lo aprueba antes de tocar código. La propuesta que el boceto pone a prueba:

1. **Cada dato una vez.** Los filtros son la única fuente de «qué estoy viendo». Se van el subtítulo de la fila 1, el
   título y la línea de la fila 5 y la línea de resumen de Pauta.
2. **La línea de cohorte (fila 4) sale de la cabecera.** Cupos vendidos y fechas de venta son de Objetivos (505); si algo
   de esa línea no tiene dueño allá, se decide en el boceto.
3. **Dos niveles, no cinco.** Arriba, pestañas. Debajo, una sola barra de filtros con el valor visible en cada chip
   (Periodo y Closer primero, que son los que se usan a diario). Cohorte, SKU y Comparar con van detrás de un «Más
   filtros» que muestra cuántos hay activos. Las vistas de Pauta se quedan como selector dentro de la barra, no como otra
   fila de pestañas.
4. **Cada opción se lee entera.** Hoy el menú de SKU corta el nombre a «comunicarte_program…» y las opciones no se
   distinguen (captura de desarrollo, 2-dic). El menú se ensancha hasta el nombre más largo o parte la línea; nunca corta. Si
   el código interno del SKU es lo único que distingue dos opciones, se muestra completo debajo del nombre.
5. **Sin nada nuevo.** Mismos componentes (`Pestanas`, `SelectorPeriodo`, los selects de hoy); cambia el orden, el
   agrupamiento y el espaciado. Ningún filtro cambia su comportamiento ni su URL.

**Fuera:** el cuerpo de cada pestaña (504, 507), el Hub de todos los programas (508 lo copia de aquí), las listas.

## Abiertas para el boceto

- Desarrollo confirmó (2-dic) que «ordenar y búsqueda» es del Hub. El código del Hub no tiene buscador ni orden propios
  (`rg "Buscar|Ordenar"` en la página y `components/hub` no da nada), así que se lee como los selectores de la barra.
  En el boceto desarrollo señala si se refería a otro control; si es uno que falta, entra como cambio aparte.
- Si «Comparar con» se usa poco, puede salir de la barra y vivir solo en el panel de cada cifra.

## Done cuando

- Boceto aprobado por desarrollo.
- Comercial, Dinero, Pauta y Objetivos con la cabecera nueva; ningún dato de contexto aparece dos veces.
- Comparado con el boceto en claro, oscuro y 375 px; nada huérfano (lint y build).

## Hecho

- La cabecera quedó en dos niveles adaptables: pestañas y una barra única de filtros.
- Periodo, Closer y las vistas de Pauta quedaron visibles; Cohorte, SKU, corte y comparación viven en «Más filtros».
- Se retiraron los títulos y textos de contexto repetidos sin cambiar parámetros ni comportamiento de los filtros.
- La línea de cohorte (fechas de venta, primera y última venta, vendidos de la meta) sale sin reemplazo en la cabecera:
  los cupos vendidos viven en Objetivos y las fechas de venta en Configurar.
- Efecto en el Hub de todos: bajo cada programa ya no se repite el título «Comercial» (salía de `Operacion`).
- Recorrido 4-dic en local (gerente y paid trafficker; Comercial, Dinero, Pauta en sus dos vistas, Objetivos; claro,
  oscuro, 1440, 1280 y 375 px): en escritorio pestañas y barra caben en una línea; a 375 px Comercial queda en tres.
- Boceto: se reemplazó por el recorrido visual (pedido de desarrollo, 4-dic).
