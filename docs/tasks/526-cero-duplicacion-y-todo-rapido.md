---
id: 526
etapa: rendimiento
serves: "docs/_archivo/estudio-rendimiento-y-conexion.md §14.6 (inventario de Vercel del 8-dic) · contrato de rendimiento (docs/agents/contratos.md) · brecha que el 445 dejó para decisión de desarrollo"
depends: [445, 436]
status: en curso  # 19-dic: fase 1 medida en producción (ninguna petición con consultas idénticas en ~30 h tras #367; sin tráfico del Hub ni de /media en la ventana). Siguen la fase 2 (tope y medidor comparables, cada ruta bajo su tope) y la fase 3 (p95)
---

# 526 · Cero consultas repetidas, y cada pantalla lo más rápida posible

> Pedido de desarrollo, 8-dic: «No puede haber redundancia, ineficiencia y duplicación. Todo tiene que ser lo más rápido posible».

## Por qué
El inventario de producción del 8-dic (§14.6, medidor del 436, 391 peticiones) encontró dos cosas que el guardián local no ve:

1. **Consultas idénticas en una misma petición**, cuando el guardián exige 0: `/mi-espacio` hasta 180, el Hub de un programa
   hasta 73, `deals/[id]` hasta 17, `/ajustes/usuarios` 4, `calls` 3. Es trabajo repetido: la misma pregunta a la base varias
   veces para pintar una sola pantalla.
2. **Las 14 rutas con tráfico están sobre el tope del guardián.** El tope mide el cargador con siembra mínima y el medidor la
   petición real (layout, sesión, menú, filas reales), así que la brecha no prueba regresión, pero tampoco la descarta. Las
   peores: `/hub` de todos los programas (p50 287 consultas, 2,5 s), `deals/[id]` (p50 81, 0,6 s; p95 1,1 s), el Hub del
   programa (p95 2,1 s).

## Alcance
1. **Fase 1, duplicación:** encontrar la causa de cada consulta idéntica en producción (rol, acción `POST`, camino que el guardián
   no siembra) y quitarla en la fuente: una pregunta, una consulta por petición (`cache` de React o pasar el dato hacia abajo,
   nunca una segunda lectura). El guardián gana el caso que se le escapaba, para que no vuelva.
2. **Fase 2, consultas por ruta:** hacer comparables el tope y el medidor (el guardián siembra el rol y el camino reales o el tope
   suma el marco medido en `/` y `/ajustes`), y bajar cada ruta a su tope. Orden por costo real: `/hub` de todos, `deals/[id]`,
   Hub del programa, `/mi-espacio`, `deals`.
3. **Fase 3, tiempo:** p95 de cada ruta con tráfico bajo la meta del contrato de rendimiento, medido en producción. Lo que sea CPU
   del render se perfila como en el 524, no se adivina.

## Fuera
JavaScript de primera carga y prefetch (443). Rutas sin tráfico en la ventana: se miden cuando lo tengan.

## Done cuando
- [x] Ninguna petición de producción con `identicas > 0` en una ventana de 24 h del medidor (`vercel logs --query costo`).
- [x] El guardián atrapa la causa de cada idéntica encontrada en la fase 1, mordido en los dos sentidos.
- [ ] Tope del guardián y medidor de producción comparables, con el porqué escrito en `docs/agents/contratos.md`.
- [ ] Cada ruta con tráfico bajo su tope en producción, tabla nueva en el estudio (§14) contra la del 8-dic.
- [ ] p95 de cada ruta con tráfico bajo la meta del contrato, medido en producción.

## Avance
- **8-dic:** abierto por desarrollo.
- **8-dic, fase 1 en main (#237, `b9f90bc9`).** Causa principal: `unaVezPorSolicitud` y `memoizadaPorSolicitud` apagaban la
  memoria con la cabecera `next-action`, que sigue presente en el re-render posterior a la acción: ese render entero leía
  sin memoria. Ahora decide solo `cache` de React. Causas menores quitadas: programas visibles y alcance (layout y página por
  dos caminos), cortesía de deals (saldo y dinero de ventas), nombres de usuarios de la ficha del deal, unión de rangos en
  Pauta (TRM, gasto, cobertura, ROAS). El guardián mide `/mi-espacio (closer)` con layout y página juntos. Local, Docker:
  POST `/mi-espacio` 230 (181 idénticas) → 49 (0); POST Hub objetivos 110 (38) → 67 (0); GET Hub pauta 84 (7) → 75 (0);
  todas las rutas medidas en 0 idénticas.
- **8-dic, medidor entre copias (#238, `fb0d9c60`).** El logger de Drizzle era el de la copia de `lib/db/medidor.ts` que creó
  la base; si la creó un route handler, las páginas de esa instancia no escribían `costo`. Cada copia se registra en
  `globalThis` (máximo 8). Condición para que la casilla de producción sea creíble.
- **8-dic, dos residuales de la fase 1.** Medidos con `dev:local` (closer en `deals/[id]`, gerente en `/media`). `deals/[id]`: la
  ficha clasifica cada grupo de cambios del registro y cada clasificación leía el deal (o la llamada) otra vez; un deal con 6
  grupos daba 5 idénticas. Ahora `eventosDeshacibles` lee cada registro una vez por proyección (`lib/deshacer/deshacer.ts`; la
  consulta de Drizzle es «thenable», se ejecuta una sola vez con `Promise.resolve`). `/media`: `destinosDelPrograma` (la fuente
  principal) se leía por cada link de pieza del mismo programa, y un link fijo se resolvía dos veces (lista y pestaña de links).
  Ahora la fuente se recuerda por solicitud y el cargador resuelve cada pieza una vez. Antes 1 a 5 idénticas en 6 de 10 deals y
  6 en `/media`; después 0 en los 10 deals y 0 en `/media`. El guardián siembra ambos casos en un describe aparte (no mueve los topes).
- **9-dic, desde el 528 (MCP).** `armarVistaDelDashboard` daba 6 a 8 consultas idénticas solo en el MCP: el `cache` de React no
  recuerda en un route handler. Se arregló en el MCP (memoria por llamada, `conMemoriaDeLlamada`), sin tocar
  `armarVistaDelDashboard`: la pantalla queda igual. También del 528 y compartido con la pantalla: la unión de rangos del ROAS
  (`roas-de-pauta.ts`) y las citas de la escalera (`escalera.ts`) se recuerdan por su SQL de unión, y `carteraVencida` por
  solicitud. Los topes de `consultas-por-pagina` no se movieron.
- **17-dic, la primera visita del dueño (#367).** La ventana de 24 h de producción dio 1 idéntica en algunas visitas a
  `deals/[id]` y 0 en las demás páginas. Eran siempre la primera visita del dueño a un deal con novedad sin ver: al marcarlo
  visto, `editarConRastro` releía la fila del deal con la misma consulta que `leerEventosDelDeal` ya había hecho. Esa lectura
  estaba además fuera de su transacción, así que el valor anterior de la bitácora podía quedar viejo. Ahora se lee dentro,
  con `FOR NO KEY UPDATE`. El guardián suma el caso (en el describe aparte).
- **19-dic, la ventana de 24 h.** Del 18-dic 12:07Z al 19-dic 17:48Z, con el código de `23c91b27` vivo y pedida por ventanas
  de 1 h o menos (ninguna llegó al tope de 50 líneas del CLI): ninguna petición con idénticas, GET ni POST. La fase 1 queda
  cerrada con una salvedad: en esa ventana no hubo tráfico del Hub (de un programa ni de todos) ni de `/media`; ahí la prueba es
  el guardián. En la misma ventana `deals/[id]` y `deals` pasaron de su tope: es la fase 2.
- **Sigue:** fase 2 (que tope y medidor midan lo mismo y bajar cada ruta a su tope: `/hub` de todos, `deals/[id]`, Hub del
  programa, `/mi-espacio`, `deals`) y fase 3 (p95).
