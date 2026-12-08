---
id: 526
etapa: rendimiento
serves: "docs/estudio-rendimiento-y-conexion.md §14.6 (inventario de Vercel del 8-dic) · contrato de rendimiento (docs/agents/contratos.md) · brecha que el 445 dejó para decisión de Mani"
depends: [445, 436]
status: en curso  # 8-dic: abierto por Mani; fase 1 (consultas idénticas) en una rama de la sesión orquestadora
---

# 526 · Cero consultas repetidas, y cada pantalla lo más rápida posible

> Pedido de Mani, 8-dic: «No puede haber redundancia, ineficiencia y duplicación. Todo tiene que ser lo más rápido posible».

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
- [ ] Ninguna petición de producción con `identicas > 0` en una ventana de 24 h del medidor (`vercel logs --query costo`).
- [ ] El guardián atrapa la causa de cada idéntica encontrada en la fase 1, mordido en los dos sentidos.
- [ ] Tope del guardián y medidor de producción comparables, con el porqué escrito en `docs/agents/contratos.md`.
- [ ] Cada ruta con tráfico bajo su tope en producción, tabla nueva en el estudio (§14) contra la del 8-dic.
- [ ] p95 de cada ruta con tráfico bajo la meta del contrato, medido en producción.

## Avance
- **8-dic:** abierto. Fase 1 en curso en la rama `consultas-identicas-por-solicitud` (diagnóstico y arreglo, PR sin mergear).
