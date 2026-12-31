# 0160: Las gráficas del CRM se dibujan con shadcn Chart sobre Recharts, en una sola pieza

- **Estado:** aceptado, 16-dic-2026 (desarrollo: «olvida ese ADR de la librería; creo que shadcn se ve mejor»).
- **Reemplaza:** ADR 0091 (ECharts con una pieza propia).
- **Confirma:** ADR 0106 (la meta no se dibuja, el tooltip es corto) y ADR 0006 (un paquete entra con su código).

## Contexto

El 0091 eligió ECharts por sus tipos de gráfica: mapa de calor, calendario, sankey. Dos meses después el CRM solo dibuja líneas,
barras y zoom, y las gráficas no se parecen al resto del Hub, que es shadcn. El plan del 16-dic (`docs/graficas/plan.md`) agrega
una pestaña entera de gráficas, todas de línea y barra.

## Decisión

1. **Recharts, con el contenedor y el tooltip de shadcn** (`components/ui/chart.tsx`).
2. **Un solo archivo dibuja:** `components/graficas/lienzo-grafica.tsx` es el único que importa `recharts` y `ui/chart`; lo exige
   `eslint.config.mjs`. Las reglas del dibujo (huecos, ejes, qué dice el tooltip, qué abre un clic) son funciones puras en
   `contrato.ts`, sin la librería. Cambiar de librería otra vez es cambiar el lienzo.
3. **Los colores son tokens:** el lienzo escribe `var(--chart-n)` y el navegador los cambia con el tema. La paleta se distingue
   también con daltonismo rojo-verde; el gris queda solo para la comparación.
4. **La carga sigue diferida:** una pestaña sin gráficas no descarga Recharts.

## Consecuencias

- El zoom es el deslizador de abajo, con ratón o teclado. La rueda del ratón ya no acerca: baja la página.
- Las flechas recorren los puntos y muestran su detalle. Para abrir un punto sin ratón está la tabla alternativa.
- Un mapa de calor no sale de Recharts. Si se pide, esta decisión se reabre.

## Descartado

| Alternativa | Por qué no |
|---|---|
| Seguir en ECharts y copiar el estilo | Sus opciones no leen tokens de CSS: hay que resolverlos a mano y volver a dibujar con cada cambio de tema |
| Importar Recharts desde cada pantalla, como en los ejemplos de shadcn | Cada gráfica decidiría por su cuenta los ejes, los huecos y el clic |
