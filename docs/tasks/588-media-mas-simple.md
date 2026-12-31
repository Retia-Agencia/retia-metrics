---
id: 588
etapa: media
serves: "docs/media/norte.md §2 y §6 · maqueta docs/bocetos/media-simple.html"
depends: [325, 326, 333, 334, 579, 580, 581]
status: en curso  # 29-dic: A y B en producción (#423, #424, #425; gerencia vio la base); C (#427) y D (#426) en PR; E y los guiones en bloque, en construcción
pedido_por: "desarrollo, 29-dic, después de recorrer Media en producción: «averiguar qué toca hacer uno después de otro es muy jodido porque todo está separado»"
usuarios: "2 de coordinación de media y gerencia, los editores y 1 de audiovisual"
pantalla: "todo el módulo Media, `/edicion` y `/grabaciones`"
medida_de_uso: "piezas que llegan a Publicado por semana, y días entre Grabado y Enviado"
---

# 588 · Media más simple: un solo recorrido

La maqueta manda en lo visual: [`docs/bocetos/media-simple.html`](../bocetos/media-simple.html) (se abre en el navegador; «Ver como» cambia de
persona). Si la maqueta y una regla de `lib/media/` se contradicen, manda la regla y se pregunta.

## Por qué

El recorrido del 29-dic en producción mostró que el camino de una pieza es uno solo y hoy está repartido en nueve pestañas, con
formularios siempre abiertos, mucho texto y sin decir qué sigue.

## Reglas para todas las entregas

1. **Una acción principal por pantalla o panel:** la que sigue. Botones de una o dos palabras: Grabar, Enviar, Entregar, Aprobar, Corregir, Publicar, Mover.
2. **Un formulario se abre en ventana**, desde un botón. Nada fijo en la página.
3. **Lo que no existe no ocupa espacio.** Sin recuadros vacíos con explicación: un botón «+ Crudo», y después el dato con su lápiz y su caneca.
4. **Texto de apoyo solo si cambia lo que la persona hace.** Si se entiende sin él, se quita.
5. **Toda lista de opciones configurable deja crear** ahí mismo («+ Crear “…”»). Las personas no: un usuario lo crea gerencia.
6. **Los estados y los cálculos no cambian** (ADR 0164): se reusan `estado-de-pieza`, `agenda-de-creador`, las saludes y la capacidad.
7. Sirve a 375 px, en claro y oscuro, con teclado, y respeta el tope de consultas por página.

## Entregas

Cada una es un PR. Gerencia ve cada pantalla antes de que entre a `main`.

### A · La base
- Seis pestañas, en este orden: **Hoy, Colecciones, Grabaciones, Edición, Parrilla, Resultados**, con un número donde hay algo por hacer
  (Grabaciones: cruces por revisar o crudos que faltan; Edición: por enviar más por aprobar).
- Creadores, editores con su capacidad, tipos y «Tiempos y reglas» pasan a **Ajustes de Media**, un botón a la derecha. Info UTM se retira.
- **Hoy** (antes Inicio): la acción más urgente, lo de publicar hoy y hasta dónde alcanzan edición y parrilla, en barras por día.
- **Tablero**, dentro de Hoy: las seis columnas de estado. Reemplaza la pestaña Piezas; sus links viejos siguen abriendo la ficha.
- **Panel de la pieza:** miniatura, título, seis pasos, la acción que sigue y solo los datos que ya existen.
- Piezas compartidas para las demás entregas: tarjeta de video, lista con «crear», campo de redes, ventana y panel.
- **Los dos errores:** cambiar solo «Rige desde» activa «Aplicar» y mueve la semana (`components/media/horario-de-creador.tsx`); y «Volver»
  desde una colección lleva a Colecciones aunque se haya abierto un video (abrir y cerrar no deja pasos en el historial).
- **En producción (29-dic, #423 y #425):** los dos errores y la base, con el visto bueno de gerencia. Hoy vive en `/media/inicio`, el Tablero en `/media` y Ajustes en
  `/media/ajustes`; los enlaces viejos de Piezas siguen filtrando el Tablero, y `?tab=` lleva a donde quedó cada pestaña.
- **Arreglos de Hoy (30-dic):** el botón principal de cada video sale de `loQueSigue` (`lib/media/estado-de-pieza.ts`): sin aprobar es «Aprobar», y publicar queda al lado porque a veces
  ya salió. «Por publicar» cuenta los que tienen «Publicar» de principal y baja a la lista. «Hasta dónde alcanza» ya no repite en una frase lo que dicen las barras.
  Lo más urgente es primero revisar lo ya grabado (con crudo y sin confirmar), aunque el cruce esté apagado; es la misma lectura del número de la pestaña.
  Un espacio dice lo mismo en Hoy y en la Parrilla (`textoDeEspacio`), y el Tablero abre en el celular en la primera columna con algo.
- **El Tablero carga como Deals** (pedido de desarrollo, 29-dic): cada columna tiene su scroll y pide más al bajar; la página no crece. La cuenta y el corte
  los hace la base. En «No salió», un video sin grabar dice «Falta grabar» y se abre, sin los botones de publicar.
- **Lo que comparten C, D y E**, en `components/media/`: `tarjeta-de-video.tsx`, `lista-con-crear.tsx`, `campo-de-redes.tsx`, `ventana-de-formulario.tsx`,
  `panel-lateral.tsx`, `menu-de-mas.tsx` y `persona.tsx`. El panel de una pieza se abre en cualquier pantalla con `app/(app)/media/pieza-abierta.tsx`.
  Un tablero por columnas usa `columna-con-scroll.tsx` y `use-columnas-paginadas.ts`, en `components/layout/`; Deals también.
- **Queda menor:** en celulares bajos (375x667) la página del Tablero se desplaza unos 35 px; en el celular, Deals crece con la página y monta todo lo que
  carga (ya pasaba antes).

### B · Los datos
- Varias redes por pieza y motivo libre, según el [ADR 0166](../adr/0166-una-pieza-sale-en-varias-redes-y-el-motivo-es-libre.md). Migración, `lib/`, MCP y su doc. La pantalla de hoy sigue funcionando.
- **En producción (29-dic, PR 424):** migraciones 0221 y 0222 aplicadas antes del código, con la nota de «Corregir» que pide D. La consulta del paso 2 del ADR 0166 dio 0 en
  todo, así que no se corrió ningún arreglo.
- **Paso 3 del ADR 0166, cerrado** (PR 442 y 444, migraciones 0229 y 0230): `piezas.red` es solo del link fijo, con su CHECK, y `publicada_url` se borró 12 horas después de que
  el código dejó de nombrarla, cuando Vercel ya no servía una versión anterior.
- Para las pantallas nuevas: `lib/media/redes-de-pieza.ts` responde en qué redes sale una pieza, y `linksDePieza` da el link de cada una.

### C · Grabaciones (después de A y B)
- Cuatro columnas: Por grabar, Falta el crudo, Revisar qué se grabó, En edición; arriba, los guiones sin fecha.
- La grabación es una página con cuatro pasos: Guiones, Crudo, Qué se grabó, Edición. Mientras no exista el cruce automático ([582](./582-cruce-del-crudo-por-transcripcion.md)), el
  paso «Qué se grabó» es marcar qué se grabó, con todo marcado por defecto y sin pedir minutos (quedan opcionales, detrás de un botón).
- Al confirmar se escoge editor, tipo y redes, y las piezas **nacen ya enviadas**. También se puede confirmar sin enviar.
- La vista de audiovisual, con la acción «+ Crudo».
- **Avance (29-dic):** construida. `/media/grabaciones` usa la columna compartida (`components/layout/columna-con-scroll.tsx`) y «En edición» llega por páginas de 20;
  la página de la grabación está en `components/media/guiones-de-grabacion.tsx` y `cruce-de-grabacion.tsx`. Se agenda con los guiones de una vez.
- El tipo, las redes y el editor son uno para toda la grabación; lo distinto se cambia en el panel de cada video. «En edición» también guarda las que ya
  se publicaron: los estados no cambian.
- **Falta:** que gerencia vea las pantallas.

### D · Edición (después de A)
- Columnas: Por enviar, una por editor (Ahora, Hoy, Después y su cupo), Por aprobar. «Ahora» es el primero de la cola, no un estado.
- Corregir exige una nota y la nota le llega al editor (desarrollo, 30-dic). La columna acepta vacío: una pieza que nunca volvió no tiene nota.
- La vista del editor: un video a la vez, con su crudo, su guion y Entregar.
- **Avance (29-dic):** construida. Cada columna baja con su propio scroll y trae 30 videos por vez.
  «Hoy 2 de 3» es el cupo del día: cuenta lo entregado hoy y lo que está en cola, y con un creador filtrado cuenta solo lo de él.
- **Visto bueno (30-dic):** gerencia ya vio las pantallas.

### E · Colecciones y Parrilla (después de A)
- Cartas con miniatura para escoger. De 1.311 videos en colecciones, 552 tienen dirección de miniatura y esas direcciones vencen: se
  traen las que el cockpit ya copió a su almacén, y las demás muestran la primera frase del guion.
- Parrilla con miniaturas; el horario se cambia en ventana.
- **Avance de Parrilla (30-dic):** construida. Un espacio vacío dice qué falta y lleva a hacerlo. «Mover», desde cualquier pantalla, abre la semana
  y se toca «Aquí»; reemplaza el arrastre y la lista de destinos. «Espacios y normas» es la ventana «Horario» (`?horario=`), y `?vista=normas` la sigue
  abriendo. Salieron el reparto por tipo (se hace tocando la rejilla) y el nombre de cada espacio (se reconoce por su hora).
  «Pasar al próximo espacio» ya no sale si el video quedaría sin día, y el servidor tampoco lo acepta.
- **Colecciones y Por grabar están construidas (30-dic).** Cartas para escoger, de a 24 por página en la base; lo elegido se conserva al cambiar
  de página y la barra de abajo tiene una sola acción principal: «Pasar a guion» o «Llevar a grabar».
- **Una dirección de Instagram nunca se ve desde el CRM**, ni recién sacada: Instagram no la deja mostrar en otro sitio. `lib/media/miniatura.ts` no la
  pide y la carta muestra el comienzo del guion.
- **Sin título ni imagen, la carta no repite el texto (30-dic).** 763 de los 1.311 videos no tienen título: abajo queda solo el referente y las vistas. En las listas
  sale el título y se quita la miniatura, donde ese texto no se alcanza a leer (`repiteElComienzo` en `lib/media/guion-de-video.ts`).
- **Miniaturas traídas el 30-dic:** 470, de 1.311 videos. Otras 71 vencieron antes de que alguien las viera en el cockpit y no se pueden recuperar; esos videos, como los
  que nunca tuvieron, muestran el comienzo del guion.
  - **Dónde:** bucket privado `miniaturas` en nuestro Supabase, a 360 px de ancho (16 KB cada una, 7,5 MB en total), con una dirección firmada por diez años en
    `videos_referentes.miniatura_url`. Quien tenga el link ve la imagen, y si se rota la llave que firma hay que volver a firmar.
- **Los videos de Instagram consiguen solos su ficha (30-dic, construido; falta aplicar la 0231 y después poner `APIFY_TOKEN` en Vercel):** miniatura, título, referente,
  vistas, me gusta y duración. Pedido por desarrollo: un video nuevo salía sin imagen, porque las fichas solo llegaron con el traslado del cockpit. Lo usan las 2 personas de
  coordinación de media y gerencia, en Colecciones. `lib/media/fichas-de-video.ts` los compra y [operations.md](../operations.md) §6 dice cuánto gasta y cuándo se detiene.
  - El mismo camino completa los viejos sin imagen y los que quedaron con una dirección de Meta. TikTok queda por fuera.
  - `compras_de_ficha` cuenta las compras de cada video, para no pagarlo dos veces a la vez ni sin fin. Va aparte de `videos_referentes` para no regenerar las vistas del MCP.
  - **Medida de uso:** `select count(*) from videos_referentes where fuente = 'apify' and miniatura_url like '%/miniaturas/%'`.

### F · Guiones en bloque (con C)
- En la grabación, «+ Guiones» y luego «Pegar documento»: se pega el texto del día, la app lo separa y la persona revisa antes de guardar
  (corregir el título, unir, separar por el cursor, descartar). Se guardan todos o ninguno, con rastro.
- Separa por reglas, sin IA: `lib/media/separar-documento.ts`. Si no reconoce la estructura, o caben dos lecturas, deja un solo bloque. Lo que
  queda por fuera se muestra.
- Sigue la forma en que el equipo escribe el día: manda la cuenta del documento, no las listas de adentro; un número que falta se avisa; y
  las secciones (stories, fotos) se dejan por fuera de una vez. El archivo del crudo, «(No se grabó)» y el link de referencia no entran al texto:
  se ven al revisar (`lib/media/notas-de-guion.ts`). El link queda en `video_red`, `video_external_id` y `video_url`.
- Un guion que ya está en la grabación, en otra o en «por grabar» de ese creador se avisa: `lib/media/guiones-repetidos.ts` compara el texto
  completo, el video de referencia y el título. No reconoce uno con el texto editado.
- Pegar es el camino principal, porque el equipo escribe el día en un documento: sin guiones libres, «+ Guiones» abre directo esa ventana, con
  «Escribir uno» como segunda opción. Con guiones libres abre la de escoger, con las dos. Ir de una a otra no borra lo escrito.
- **Qué es, puesto y notas (PR 430; migraciones 0224 y 0225, van antes que el código):** `clase` (guion, pregunta o anuncio) es del guion: la propone el separador, empieza en «Guion» y se
  corrige al revisar, al escribirlo y al corregirlo. `puesto` y `notas_del_crudo` son de UNA grabación:
  - Un guion solo cambia de grabación por `ponerEnGrabacion` (`lib/media/grabaciones.ts`), que le da puesto al final y cambia las notas. `anularGrabacion` los
    borra en los que quedan libres; el que tiene motivo se queda en la anulada con los suyos. `quitarGuion` borra la fila, y solo de uno que nunca se llevó.
  - La base no acepta puesto ni notas sin grabación, ni dos guiones con el mismo puesto en una. Que las notas sean de la grabación de ahora no lo puede ver un
    CHECK: lo cuida esa función y su test.
  - Los guiones de antes no tienen puesto: van primero, por hora de creación, y nada cambia de número. Lo que se suma va al final.
  - En una pregunta, `texto` es solo la pregunta: la respuesta no está escrita. El cruce del 582 todavía no ubica preguntas (no busca
    textos de menos de 20 palabras): pide una regla propia, en otro PR. Las notas se muestran a media y nunca marcan nada solas: en el documento real había tres mal.
  - Si hay que volver al código anterior después de usarlo, enseguida se dejan vacíos `puesto` y `notas_del_crudo` en toda la tabla: ese código no los limpia,
    así que anular daría error y un guion podría llegar a otra grabación con las notas viejas.
  - Pegar otra vez el documento, ya con los minutos, agrega las notas a los guiones que ya están en la grabación y no les cambia nada más. Si uno ya tiene
    otras, se ven las dos y solo se cambian si la persona lo marca (`anotarGuion`).

## Supuestos

- Una pieza con varias redes ocupa un solo espacio de la parrilla y se publica en todas el mismo día.
- El editor nunca ve la parrilla ni los resultados; audiovisual sigue sin ver los guiones.
- «Volver a proponer» viene encendido: lo que no se grabó se vuelve a ofrecer, salvo que alguien lo apague.

## Estado (30-dic-2026)

Todo lo construible está en producción (PR 425 a 454) y recorrido de punta a punta con datos inventados, por rol y como alguien nuevo. Lo que falta no es código de pantallas:

- Que gerencia cree los editores y ponga editor y horario a los creadores: sin eso, Edición y Parrilla están vacías.
- La llave de Groq en Vercel, para que aparezca «Buscar en el audio» ([582](./582-cruce-del-crudo-por-transcripcion.md)). Sin ella, lo grabado se marca a mano.
- Sin probar: Safari en iPhone y el cruce completo en producción con Drive y Groq reales.

## Done cuando

- [ ] Media A o media B llevan un video de una colección a Publicado sin preguntar qué sigue.
- [ ] Un editor y audiovisual hacen lo suyo desde el celular sin ayuda.
- [x] Ninguna pantalla de Media tiene un formulario abierto al entrar (comprobado en producción el 30-dic, las 13 direcciones).
- [x] Los dos errores del recorrido no se repiten (prueba o recorrido anotado en su PR).
