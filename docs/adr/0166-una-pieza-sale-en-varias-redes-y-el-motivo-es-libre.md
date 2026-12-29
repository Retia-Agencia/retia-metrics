# 0166: Una pieza sale en varias redes, cada una con su link, y el motivo de no grabar es libre

- **Estado:** aceptado, 29-dic-2026, en lo que pidió Mani (varias redes y motivo en texto). Cómo se guarda es **(propuesta)** de tech.
- **Enmienda:** ADR 0108 (qué link tiene una pieza), 0110 (una red por pieza) y 0164 punto 3 (los dos motivos).

## Contexto

La pieza guarda una sola red y esa red viaja como `utm_source`. El mismo video sale en Instagram y en TikTok, así que media tendría que
crear dos piezas: se contaría doble en edición y en la parrilla. El motivo de no grabar es una lista de dos, y de ella depende si el guion
se vuelve a ofrecer; escribir libre rompería esa regla si no se separa.

## Decisión

1. **La pieza es una y sus redes son filas:** `pieza_redes` (pieza, red, link de lo publicado en esa red), única por pieza y red. Toda pieza no
   permanente tiene al menos una.
2. **Un link por red, con el mismo código.** Cambia `utm_source`; `utm_content` sigue siendo el código de la pieza, así que el emparejador no
   cambia. Resultados suma por pieza y puede abrir por red.
3. **La pieza se publica una vez:** `publicada_en` sigue siendo un hecho de la pieza. El link de cada red puede llegar después.
4. **El link fijo del creador no cambia:** sigue siendo de una red, o de ninguna.
5. **El motivo es texto, y aparte se dice si se vuelve a ofrecer:** `motivo_no_grabado` pasa a texto y nace `volver_a_proponer`. Lo que hoy decide
   `falto_tiempo` lo decide esa marca; el texto solo se lee.

## Descartado

- **Una pieza por red:** duplica capacidad de edición, espacios y conteos.
- **Un arreglo de redes en `piezas`:** no deja guardar el link publicado de cada una.
- **Deducir del texto si se vuelve a ofrecer:** una frase no es un dato.

## Consecuencias

- `piezas.red` y `piezas.publicada_url` se retiran en dos tiempos: primero el código vivo lee `pieza_redes`, después el `DROP`.
- Tocan la red o el link publicado: `link-de-pieza`, `cargar-agenda`, `cargar-inicio`, `cargar-resultados`, `lista-de-piezas`, `grabaciones`, `publicacion-de-pieza` y el MCP.
- En producción no hay piezas vigentes (29-dic): no se convierte historia, salvo los links fijos, que no cambian.
