# 0164: La pieza recorre seis hechos, se agenda por normas con fecha y su salud se mide en días

- **Estado:** aceptado, 24-dic-2026, en lo que pidió Gerencia (gerencia, F7 en `docs/media/crudo/`). Lo marcado **(propuesta)** es
  de tech y lo confirma desarrollo antes de la migración del ticket que lo use.
- **Enmendado por:** ADR 0166 (29-dic): el punto 3 ya no tiene dos motivos fijos; el motivo es texto y aparte se marca si se vuelve a proponer.
- **Enmienda:** ADR 0110 (puntos 3, 5 y 6), ADR 0107 (punto 5) y ADR 0111 (qué hace la pantalla de guiones).
- **Confirma:** ADR 0108 (todo link de pieza sale del generador), 0024 (derivado, nunca guardado), 0026 (se anula, no se borra),
  0012 (instancias en la base, tipos en el código), 0043 (el programa es frontera).

## Contexto

En octubre los estados de la pieza esperaban a que media los definiera, y se previó un catálogo editable. El 24-dic Gerencia los
definió: verbos en participio, que no se pisen, sin «descartada». También cambió el objetivo: no es solo saber qué se publicó, es
saber cuándo se queda sin trabajo un editor y cuándo queda vacío un espacio. Eso necesita objetos que el modelo no tiene.

## Decisión

1. **El estado de la pieza se deriva de hechos con fecha, no se escoge.** Grabado, Enviado, Editado, Aprobado y Publicado
   **(propuesta de nombres)**, cada uno con el dato que lo prueba (crudo, editor, link del editado, quién aprobó, `publicada_en`).
   Guionado es el estado del guion antes de grabarse. Pedir corrección devuelve a Enviado. Una sola función responde el estado.
2. **No existe «descartada».** Una pieza creada por error se anula con motivo (ADR 0026) y sale de toda cuenta; no es un estado que
   media vea ni filtre.
3. **La grabación y el crudo son objetos.** Una grabación lleva guiones; un crudo es la carpeta de sus cámaras y su audio; la pieza
   guarda su crudo y sus minutos. Un mismo tramo puede servir a dos piezas. Un guion que no se grabó guarda el porqué, y ese porqué
   le llega a la búsqueda de referentes.
4. **Los archivos no entran al CRM.** Crudo en el Drive de audiovisual, editado en Frame: la base guarda links.
5. **Las normas de la parrilla son filas con «rige desde».** Una norma nueva no edita la anterior: la releva desde su fecha. Lo
   publicado no se mueve; lo movido a mano se respeta **(propuesta)**. **Los espacios de cada creador (cuántos, nombre y hora), el tipo de
   cada uno y los tipos mismos son filas que media edita** (desarrollo, 24-dic); un cambio de un solo día es una excepción con su fecha y no
   toca la norma. El código solo conoce la clase del tipo: se edita, se diseña o la sube el creador.
6. **Dos saludes, dos funciones.** Edición (días hábiles con trabajo) y publicación (días con espacios llenos), por creador. La
   capacidad es un dato de cada pareja editor y creador, en videos por día, con los días que trabaja y «rige desde»: un cambio futuro no
   reescribe la cuenta de hoy. Los tiempos entre pasos también son datos.
7. **Entran el editor y audiovisual, cada uno solo a lo suyo.** No ven leads, dinero ni el trabajo de otros. Son dos
   roles nuevos, `editor` y `audiovisual`, porque los roles no heredan (ADR 0003); no conectan su IA al CRM (desarrollo, 24-dic, ticket 580).

## Por qué

Un estado escogido a mano se desactualiza y no prueba nada; un hecho con fecha también sirve para medir cuánto tarda cada paso. Editar
la norma vigente cambiaría la parrilla de semanas ya publicadas.

## Descartado

- **Tres espacios fijos (mañana, mediodía y tarde) y cinco tipos en el código**: cada cambio de estrategia pediría un despliegue.
- **Guardar el porcentaje de orgánico y venta**: se deriva de los espacios; guardado aparte se contradice con ellos.
- **Catálogo de estados editable, anclado a cuatro significados** (ADR 0110 punto 5): Gerencia ya fijó cómo se nombran, y cada estado
  dispara un cálculo distinto en las saludes.
- **Una sola cifra de «días cubiertos»**: la primera maqueta la tenía y junta dos problemas con soluciones distintas (F7).
- **Subir los crudos a Storage**: son archivos de cámara de horas, y Gerencia pidió que no consuman espacio de Retia.

## Consecuencias

- `lib/media/estado-de-pieza.ts` deja de responder solo programada, atrasada, publicada y fija; «atrasada» pasa a ser una alerta.
- Las migraciones son de los tickets 333, 334, 579, 580 y 581; este ADR no crea ninguna.
- Un rol nuevo obliga a `ROLES`, el `pgEnum`, `tests/roles.test.ts`, `tests/paginas.test.ts`, el MCP y su guía.
