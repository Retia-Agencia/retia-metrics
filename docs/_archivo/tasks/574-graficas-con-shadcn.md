---
id: 574
etapa: hub
serves: "docs/graficas/plan.md · reemplaza el ADR 0091 · docs/structure.md §9"
depends: []
status: done # 16-dic: en main (PR 356) y abierto en producción
pedido_por: "desarrollo, 16-dic: «olvida ese ADR de la librería; creo que shadcn se ve mejor». Problema: las gráficas no se parecen al resto del Hub y la pestaña nueva las multiplicaría"
usuarios: "gerencia, developer y paid trafficker: quienes abren Dinero y Pauta"
pantalla: "Hub, pestañas Dinero y Pauta (las tres gráficas de hoy)"
medida_de_uso: "no agrega una capacidad; se mide con la pestaña del 575"
---

# 574 · Las gráficas del CRM se dibujan con shadcn

Plan: [`docs/graficas/plan.md`](../../graficas/plan.md). **Cambia cómo se dibuja, no qué se cuenta:** las tres gráficas muestran las
mismas cifras antes y después.

## Antes de construir

- Confirmar que Recharts funciona con el React del repo: `npm view recharts peerDependencies` (el 16-dic, la 3.11.3 acepta React 19 y
  pide `react-is`) y una gráfica real abierta en el navegador, sin errores en la consola. Si falla, parar y decirlo.
- Leer [shadcn › Chart](https://ui.shadcn.com/docs/components/chart) y su [galería de áreas](https://ui.shadcn.com/charts/area), que es
  la referencia visual de desarrollo.
- Guardar capturas y el peso del JavaScript de Dinero y Pauta **antes**, para comparar.

## Qué queda

- `components/ui/chart.tsx`, agregado con la CLI de shadcn (`components.json` ya existe) y ajustado a los tokens de Tinta. `recharts`
  fija en `package.json`; `echarts` fuera.
- `components/graficas/lienzo-grafica.tsx` dibuja con Recharts. Es el único archivo que importa `recharts` y `ui/chart`; la regla de
  `eslint.config.mjs` que hoy protege a `echarts` pasa a proteger a los dos.
- El contrato se conserva: `crearModeloGrafica`, `filasDeTabla`, `ModeloDeGrafica`, `ExplicacionDeSerie` y `ResumenDePunto` no cambian
  de significado. Se borra `crearOpcionGrafica`, que es propio de ECharts, con `ColoresDeGrafica` y lo que quede sin uso.
- Lo que hoy funciona y no se puede perder:
  - línea, barra y mixta en la misma gráfica; línea punteada para la comparación; segundo eje (`eje: 1`);
  - hover corto: fecha, un valor por serie con su unidad, los `extras`, y el cambio solo si hay comparación;
  - clic en un punto: abre el resumen en Dinero y la explicación en Pauta;
  - clic en la leyenda: prende o apaga la serie; zoom por día con más de 14 puntos (`Brush`);
  - `null` es un hueco, nunca una línea que baja a cero;
  - tabla alternativa, `aria-label`, recorrido con teclado y cambio de tema sin recargar.
- Estilo de tarjeta del Hub: cuadrícula horizontal tenue, sin marco ni línea de eje, área con relleno suave para una serie, barras con
  esquinas redondeadas y altura fija. Animación apagada con `prefers-reduced-motion`.
- La carga sigue diferida (`grafica-dinamica.tsx`): Comercial y Objetivos no descargan Recharts.
- **Colores:** comprobar `--chart-1` a `--chart-5` en claro y oscuro, juntos y en barras apiladas. Los dos últimos son grises: si no se
  distinguen, se ajustan en `app/globals.css`, nunca en la gráfica.
- **Documentos:** ADR nuevo con el siguiente número libre, que reemplaza al 0091 (marcado como reemplazado). Se actualizan el contrato
  de gráficas de `docs/structure.md` §9, la fila de gráficas de `docs/agents/contratos.md` y el comentario sobre Recharts de
  `next.config.ts`.

## Tests

- `tests/graficas-contrato.test.ts` y `tests/series-pasos.test.ts`: se quitan las afirmaciones sobre opciones de ECharts. Las reglas
  que siguen vivas pasan al modelo o a una función pura.
- Falla si un punto sin dato se dibuja como cero.
- Falla si una serie en COP y otra en USD quedan en el mismo eje.
- Falla si el clic manda el tramo de al lado o la serie equivocada (función pura que traduce el clic a serie e índice).

**Fuera:** la pestaña nueva, gráficas nuevas, cambiar cifras o textos, y `components/graficas/barras.tsx`, que no usa librería.

## Done cuando

- [x] `rg -nw "echarts" --glob '!docs/**'` no encuentra nada y el lockfile tampoco la trae (con `-w`: «recharts» contiene la palabra).
- [x] Las tres gráficas muestran los mismos valores que las capturas de antes, con y sin comparación. Las tablas alternativas de seis
  vistas (día y semana, por paso y acumulado, las tres unidades de Pauta) salen idénticas antes y después.
- [x] Recorrido en el navegador: claro, oscuro, 375 px, hover, clic, teclado, leyenda y zoom, con la consola limpia.
- [x] El peso del JavaScript de Dinero y Pauta, antes y después, está escrito aquí. Si sube, se explica.
- [x] Un revisor nuevo leyó el diff y el CI está verde (PR 356).

## Peso del JavaScript

| Pantalla | Antes (ECharts) | Después (Recharts) |
|---|---|---|
| Dinero | 538,8 KB | 475,8 KB |
| Pauta | 538,8 KB | 475,8 KB |
| Comercial, sin gráficas | 338,0 KB | 337,8 KB |

Método: `next build` y `next start` contra la base local; un navegador sin caché abre la pestaña y se suma el gzip (nivel 9) de cada
`.js` de `/_next/static` que descarga, incluido el diferido. El trozo de la librería baja de 193,6 a 130,6 KB.
