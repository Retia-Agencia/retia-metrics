# 0166: Una pieza sale en varias redes, cada una con su link, y el motivo de no grabar es libre

- **Estado:** aceptado, 29-dic-2026, en lo que pidió desarrollo (varias redes y motivo en texto). Cómo se guarda es **(propuesta)** de tech. **Cerrado** el 30-dic-2026: los tres pasos de Consecuencias están hechos.
- **Enmienda:** ADR 0108 (qué link tiene una pieza), 0110 (una red por pieza) y 0164 punto 3 (los dos motivos).

## Contexto

La pieza guarda una sola red y esa red viaja como `utm_source`. El mismo video sale en Instagram y en TikTok, así que media tendría que
crear dos piezas: se contaría doble en edición y en la parrilla. El motivo de no grabar es una lista de dos, y de ella depende si el guion
se vuelve a ofrecer; escribir libre rompería esa regla si no se separa.

## Decisión

1. **La pieza es una y sus redes son filas:** `pieza_redes` (pieza, red, link de lo publicado en esa red), única por pieza y red. Toda pieza no
   permanente tiene al menos una: la base no puede exigirlo entre dos tablas, lo exige `guardarRedes`, que es quien las escribe.
2. **Un link por red, con el mismo código.** Cambia `utm_source`; `utm_content` sigue siendo el código de la pieza, así que el emparejador no
   cambia. Resultados suma por pieza y puede abrir por red.
3. **La pieza se publica una vez:** `publicada_en` sigue siendo un hecho de la pieza. El link de cada red puede llegar después.
4. **El link fijo del creador no cambia:** sigue siendo de una red, o de ninguna, y sigue en `piezas.red`, sin filas en `pieza_redes`. Que no se
   repita lo garantiza el índice único `piezas_permanente_idx` (creador y red, con «sin red» como un valor más), y un índice no cruza
   dos tablas: mover la red dejaría esa regla solo en el código. Una pieza normal tiene `piezas.red` nula. Qué redes tiene una pieza, de cualquiera
   de las dos clases, lo responde solo `lib/media/redes-de-pieza.ts`.
5. **El motivo es texto, y aparte se dice si se vuelve a ofrecer:** `motivo_no_grabado` pasa a texto y nace `volver_a_proponer`. Lo que hoy decide
   `falto_tiempo` lo decide esa marca; el texto solo se lee.

## Descartado

- **Una pieza por red:** duplica capacidad de edición, espacios y conteos.
- **Un arreglo de redes en `piezas`:** no deja guardar el link publicado de cada una.
- **Deducir del texto si se vuelve a ofrecer:** una frase no es un dato.

## Consecuencias

- Solo se retiró `piezas.publicada_url`; `piezas.red` quedó para el link fijo (punto 4). Fue por pasos, porque mientras se despliega el código
  anterior todavía escribe la red en `piezas`:
  1. Migraciones 0221 y 0222, antes del código: nace `pieza_redes` con lo que había, y se quita `piezas_red_o_permanente`, que exigía lo contrario.
  2. Apenas viva el código nuevo, corregir lo que el anterior escribió en medio: en `guiones`, `falto_tiempo` pasa a «Faltó tiempo», y `no_gusto` a «No gustó» con
     `volver_a_proponer` en falso (si no, se volvería a ofrecer); en `pieza_redes`, las piezas normales sin fila, la red que haya cambiado y el link que quedó solo en `piezas`.
  3. Con las migraciones 0229 y 0230: `mcp_tablas` sin `publicada_url`, `red` nula en toda pieza no permanente (también las anuladas), el CHECK
     `piezas_red_solo_permanente` y `publicada_url` borrada. La 0230 esperó a que no quedara vivo ningún deploy que nombrara la columna.
- Tocan la red o el link publicado: `link-de-pieza`, `cargar-agenda`, `cargar-inicio`, `cargar-resultados`, `lista-de-piezas`, `grabaciones`, `publicacion-de-pieza` y el MCP.
- En producción no hay piezas vigentes (29-dic): no se convierte historia, salvo los links fijos, que no cambian.
