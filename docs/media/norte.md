# Media: el norte de la operación (24-dic-2026)

> **Qué manda.** El ciclo de media de punta a punta, como lo pidieron gerencia, media A y media B el 24-dic. Reemplaza el
> componente 2 de [`propuesta.md`](./propuesta.md) (§4) y las preguntas R1 a R5 de
> [`plan-parrilla-y-cockpit.md`](./plan-parrilla-y-cockpit.md). El componente 1 (qué contenido vende) sigue en `propuesta.md` §3.
> Es un norte que se cambia con lo que diga media: el cambio se escribe aquí en el mismo commit.
>
> **Se ve en:** [la maqueta navegable](https://claude.ai/artifact/L3reegXoKHWBNJPJN1z7Sr) (datos inventados). Su fuente está en
> [`docs/bocetos/media-ciclo-completo.html`](../bocetos/media-ciclo-completo.html). **Citas:** F6 y F7 en
> `crudo/2026-12-24-parrilla-media-y-gerencia-extracto.md` (insumo fuera del repo); F1 a F5 en
> [`crudo/`](./crudo/); F8 es la weekly del 4-nov. Todo, con enlaces y documentación oficial, en [`fuentes.md`](./fuentes.md). Lo marcado
> **(propuesta)** es de tech y nadie de media lo ha confirmado. La maqueta es la dirección visual (desarrollo, 24-dic); falta el sí de gerencia.

## 1. Para qué

Costoeficiencia (F7): que ningún editor pagado se quede sin trabajo y que ningún espacio de publicación quede vacío. Todo lo demás
alimenta esa respuesta: **cuándo hay que grabar sí o sí, y con quién.**

Retia Metrics pasa a ser **la app de Retia** (desarrollo, 24-dic), con dos módulos: **Comercial** (el CRM de hoy) y **Media**, que
absorbe el cockpit completo.

> **29-dic, cómo se ve:** desarrollo recorrió Media en producción y pidió un solo recorrido, con menos pestañas y menos texto. La nueva maqueta es
> [`media-simple.html`](../bocetos/media-simple.html) y se construye en el [588](../tasks/588-media-mas-simple.md). El ciclo de abajo no cambia; una pieza puede salir en varias redes ([ADR 0166](../adr/0166-una-pieza-sale-en-varias-redes-y-el-motivo-es-libre.md)).

## 2. El ciclo

| Paso | Estado que deja | Quién | El hecho que lo prueba |
|---|---|---|---|
| 1. Guion listo, uno por video | **Guionado** | Media, en Guiones (lo que hoy es el cockpit) | El guion existe |
| 2. Grabar de corrido y subir la carpeta | (la grabación queda subida) | Audiovisual pega el link de su Drive | Link del crudo |
| 3. Decir qué se grabó y qué crudo le toca | **Grabado** | Media confirma | La pieza nace con su guion y su crudo |
| 4. Repartir a edición | **Enviado** | Media | Editor y fecha de envío |
| 5. Entregar | **Editado** | El editor sube a Frame: pega el link (580), o la app se entera sola (586) | Link del editado |
| 6. Aprobar, o pedir corrección (vuelve a Enviado) | **Aprobado** | Media | Quién aprobó y cuándo |
| 7. Publicar en su espacio | **Publicado** | Media, desde el celular | Link del video publicado |
| 8. Medir y devolver | (vuelve a Guiones) | El CRM | Leads, citas y ventas por el UTM de la pieza |

- Todo estado es un participio y ninguno se pisa con otro (F7). **No existe «descartada»** (F6). Los seis nombres son **(propuesta)**.
- Lo que no se grabó no se pierde. Si faltó tiempo, va de primero en la próxima grabación; si no gustó, le avisa a la búsqueda de
  referentes para que no lo vuelva a traer. Lo segundo lo pidió F7; separar los dos casos es **(propuesta)**.
- Un carrusel no pasa por grabación: nace a mano, lo diseña una diseñadora o media, y se aprueba y publica igual.
- La pieza propia del creador solo ocupa su espacio: no se guiona ni se edita aquí.

## 3. La pieza

Tipo, creador, **su propio guion**, **su crudo** (carpeta y minutos), **su editado** (Frame), **su link con UTM** (todas, no solo las
de venta) y **el link de lo publicado**, que se abre desde Resultados (F6, F7). Arranca con cinco tipos (reel
orgánico, reel de venta, carrusel, y reel y carrusel propios del creador); media agrega los que necesite.

## 4. La parrilla: espacios y normas

**Todo se configura y nada queda fijo en el código** (desarrollo, 24-dic). Los números de la maqueta y de F7 son valores iniciales.

| Se configura | Por | Dónde |
|---|---|---|
| Cuántos espacios hay, su nombre y su hora | Creador, desde una fecha o solo un día | Parrilla, y «+ Espacio» en el calendario |
| Qué tipo va en cada espacio, y cuántos de cada tipo | Creador y día de la semana | Parrilla |
| Los tipos de contenido | Todos los creadores | Parrilla |
| Cuántos videos salen por día y qué días | Editor y creador, desde una fecha | Edición |
| Días para que llegue el crudo y para publicar lo editado; qué hacer si falta un tipo | Todos los creadores | Parrilla |

- Una **norma** es la semana tipo de un creador. Rige **de tal fecha en adelante** hasta que otra la cambie, o hasta su fecha de fin si la
  tiene; lo ya publicado no se mueve.
- Las piezas se agendan solas en el siguiente espacio libre de su tipo. Moverlas a mano siempre se puede.
- Dos vistas: por creador, y por persona de media con todos sus creadores. Se filtra por mes para el cierre.

**De dónde salen los guiones (F8):** del cockpit, del grupo de Instagram donde se pasan referentes y de las ideas del creador. Media los
junta en un documento por grabación, el del teleprompter, y ahí marca lo que no se grabó. La app acepta los tres orígenes.

## 5. Las dos saludes

| Salud | Pregunta | Cálculo |
|---|---|---|
| **Edición** | ¿Hasta qué día tienen trabajo los editores? | Videos grabados o enviados del creador ÷ lo que editan al día sus editores, en días hábiles |
| **Publicación** | ¿Hasta qué día hay qué publicar? | Primer espacio que nadie alcanza a llenar, según lo aprobado y lo que saldrá de edición |

Ejemplo de F7: creador D tiene dos editores (2 y 1 al día) y 6 videos por editar. Lunes 3, martes 3, y el miércoles no hay material:
**hay que grabar entre lunes y martes.** Si solo se puede el miércoles, además se queda sin contenido ese día. Al agendar una
grabación, la pantalla dice hasta qué fecha alcanzan esos videos (F6).

## 6. Quién entra

| Quién | Ve y hace |
|---|---|
| Media | Todo el módulo, abriendo en sus creadores |
| Gerencia | Todo, con la salud de todos los creadores primero |
| Editor | Solo su cola: guion, crudo y dónde pegar el link de Frame |
| Audiovisual | Solo sus grabaciones: fecha, creador y dónde pegar la carpeta |
| Creador | No entra (F5): recibe su link fijo |

Ni el editor ni audiovisual ven leads, ventas ni costos: son roles nuevos y cada persona entra con su usuario (desarrollo, 24-dic, ticket 580).

## 7. Octubre contra diciembre

**Cambió:**

| Antes | Ahora |
|---|---|
| Solo «¿terminó de editar?», nada de capacidad (F4) | Cuántos videos saca cada editor al día es el dato central (F7). El pago sigue afuera |
| Estados que media configura, incluido «descartada» (ADR 0110) | Participios fijos, sin descartar (F6, F7) |
| «El creador no dejó» como resultado de la pieza (F2) | El creador no revisa siempre (F6). Queda abierto si se anota cuando pide quitar algo |
| Calendario de tareas del equipo (F3) | Parrilla de espacios de publicación (F7). Son dos cosas: las tareas no se construyen |
| Las piezas del creador son libres, sin planear (F1, F4) | Ocupan un espacio fijo de la semana (F7) |
| Crudos dentro de la plataforma (F2, F4) | Links: crudo en el Drive de audiovisual, editado en Frame (F6, F7) |
| Primero las historias de venta (F4) | Los cinco tipos de F7 no las incluyen |

**Se pidió antes y nadie lo repitió:** historias de venta diarias (F2, F5) y guion siempre en español (325) se preguntan. El banco de selfies
y videos del creador (338), los guiones desde las llamadas (329 a 332) y la vista de referentes con sonido (324) se descartaron el 25-dic (desarrollo).

**Un cruce que nadie ha notado:** el reel orgánico y el de venta comparten el cuerpo y solo cambia el final (F1). Un pedazo de crudo
puede ser dos piezas: el cruce por transcripción no puede suponer uno a uno.

**¿Se puede cruzar un crudo gigante con sus guiones? Sí**, porque no hace falta bajarlo: se lee solo el audio, se transcribe y se
compara con los guiones, que ya están escritos. Con material sintético acertó 12 de 12, y en un crudo real de Drive la lectura del
audio funcionó con el 2,7 % del archivo. Falta contar aciertos con los guiones de esa grabación
([582](../tasks/582-cruce-del-crudo-por-transcripcion.md)): volvió el 29-dic y se mide primero.

## 8. Lo que falta que digan

Se cierra en la llamada con media A y media B que pidió gerencia ([ticket 336](../tasks/336-scoping-manejo-de-media-tipo-metricool.md)), con
las preguntas en orden de lo que frenan. Las que eran de cantidades ya no frenan: son el primer valor de algo configurable.

## 9. Orden para construir

Dos carriles a la vez, con el reparto, el piso común y las reglas para no chocar en [`plan-de-ataque.md`](./plan-de-ataque.md):

- **La pieza y la edición:** 333, 580, 579 y 581 (las dos saludes, el fin de todo esto).
- **La parrilla y el cockpit:** 334, 326, 322, 584 y 325; al final 323 y 327. El 324 se descartó el 25-dic.

La pieza va antes que la parrilla porque hoy no hay nada que agendar: media no ha creado ninguna pieza real
([`plan-parrilla-y-cockpit.md`](./plan-parrilla-y-cockpit.md), «Lo medido»). El módulo en el menú es el
[583](../_archivo/tasks/583-la-app-de-retia-con-dos-modulos.md), descartado el 25-dic.
