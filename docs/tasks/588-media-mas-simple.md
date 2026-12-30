---
id: 588
etapa: media
serves: "docs/media/norte.md §2 y §6 · maqueta docs/bocetos/media-simple.html"
depends: [325, 326, 333, 334, 579, 580, 581]
status: en curso  # 29-dic: A y B en producción (#423, #424, #425; Daniel Tovar vio la base); C (#427) y D (#426) en PR; E y los guiones en bloque, en construcción
pedido_por: "Mani, 29-dic, después de recorrer Media en producción: «averiguar qué toca hacer uno después de otro es muy jodido porque todo está separado»"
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

Cada una es un PR. Daniel Tovar ve cada pantalla antes de que entre a `main`.

### A · La base
- Seis pestañas, en este orden: **Hoy, Colecciones, Grabaciones, Edición, Parrilla, Resultados**, con un número donde hay algo por hacer
  (Grabaciones: cruces por revisar o crudos que faltan; Edición: por enviar más por aprobar).
- Creadores, editores con su capacidad, tipos y «Tiempos y reglas» pasan a **Ajustes de Media**, un botón a la derecha. Info UTM se retira.
- **Hoy** (antes Inicio): la acción más urgente, lo de publicar hoy y hasta dónde alcanzan edición y parrilla, en barras por día.
- **Tablero**, dentro de Hoy: las seis columnas de estado. Reemplaza la pestaña Piezas; sus links viejos siguen abriendo la ficha.
- **Panel de la pieza:** miniatura, título, seis pasos, la acción que sigue y solo los datos que ya existen.
- Piezas compartidas para las demás entregas: tarjeta de video, lista con «crear», campo de redes, ventana y panel.
- **Los dos errores:** cambiar solo «Rige desde» activa «Aplicar» y mueve la semana (`components/media/normas-del-creador.tsx`); y «Volver»
  desde una colección lleva a Colecciones aunque se haya abierto un video (abrir y cerrar no deja pasos en el historial).
- **En producción (29-dic, #423 y #425):** los dos errores y la base, con el visto bueno de Daniel Tovar. Hoy vive en `/media/inicio`, el Tablero en `/media` y Ajustes en
  `/media/ajustes`; los enlaces viejos de Piezas siguen filtrando el Tablero, y `?tab=` lleva a donde quedó cada pestaña.
- **El Tablero carga como Deals** (pedido de Mani, 29-dic): cada columna tiene su scroll y pide más al bajar; la página no crece. La cuenta y el corte
  los hace la base. En «No salió», un video sin grabar dice «Falta grabar» y se abre, sin los botones de publicar.
- **Lo que comparten C, D y E**, en `components/media/`: `tarjeta-de-video.tsx`, `lista-con-crear.tsx`, `campo-de-redes.tsx`, `ventana-de-formulario.tsx`,
  `panel-lateral.tsx`, `menu-de-mas.tsx` y `persona.tsx`. El panel de una pieza se abre en cualquier pantalla con `app/(app)/media/pieza-abierta.tsx`.
  Un tablero por columnas usa `columna-con-scroll.tsx` y `use-columnas-paginadas.ts`, en `components/layout/`; Deals también.
- **Queda menor:** en celulares bajos (375x667) la página del Tablero se desplaza unos 35 px; en el celular, Deals crece con la página y monta todo lo que
  carga (ya pasaba antes); y «Pasar al próximo espacio» sigue saliendo en Parrilla para videos sin grabar.

### B · Los datos
- Varias redes por pieza y motivo libre, según el [ADR 0166](../adr/0166-una-pieza-sale-en-varias-redes-y-el-motivo-es-libre.md). Migración, `lib/`, MCP y su doc. La pantalla de hoy sigue funcionando.
- **En producción (29-dic, PR 424):** migraciones 0221 y 0222 aplicadas antes del código, con la nota de «Corregir» que pide D. La consulta del paso 2 del ADR 0166 dio 0 en
  todo, así que no se corrió ningún arreglo.
- **Falta el paso 3** del ADR 0166 (Consecuencias), en otra migración: `piezas.red` nula en toda pieza no permanente, el CHECK que lo garantiza y el retiro de `publicada_url`,
  que hasta entonces sigue en la base sin uso.
- Para las pantallas nuevas: `lib/media/redes-de-pieza.ts` responde en qué redes sale una pieza, y `linksDePieza` da el link de cada una.

### C · Grabaciones (después de A y B)
- Cuatro columnas: Por grabar, Falta el crudo, Revisar cruce, En edición; arriba, los guiones sin fecha.
- La grabación es una página con cuatro pasos: Guiones, Crudo, Cruce, Edición. Mientras no exista el cruce automático ([582](./582-cruce-del-crudo-por-transcripcion.md)), el
  paso Cruce es marcar qué se grabó, con todo marcado por defecto y sin pedir minutos (quedan opcionales, detrás de un botón).
- Al confirmar se escoge editor, tipo y redes, y las piezas **nacen ya enviadas**. También se puede confirmar sin enviar.
- La vista de audiovisual, con la acción «+ Crudo».

### D · Edición (después de A)
- Columnas: Por enviar, una por editor (Ahora, Hoy, Después y su cupo), Por aprobar. «Ahora» es el primero de la cola, no un estado.
- Corregir pide una nota y la nota le llega al editor. Hoy no se guarda en la pieza: si pide columna, va con la migración de B.
- La vista del editor: un video a la vez, con su crudo, su guion y Entregar.

### E · Colecciones y Parrilla (después de A)
- Cartas con miniatura para escoger. De 1.311 videos en colecciones, 552 tienen dirección de miniatura y esas direcciones vencen: se
  traen las que el cockpit ya copió a su almacén, y las demás muestran la primera frase del guion.
- Parrilla con miniaturas; el horario se cambia en ventana.
- **Colecciones y Por grabar están construidas (30-dic).** Cartas para escoger, de a 24 por página en la base; lo elegido se conserva al cambiar
  de página y la barra de abajo tiene una sola acción principal: «Pasar a guion» o «Llevar a grabar». La Parrilla va en otro PR.
- **Una dirección de Instagram nunca se ve desde el CRM**, ni recién sacada: Instagram no la deja mostrar en otro sitio. `lib/media/miniatura.ts` no la
  pide y la carta muestra el comienzo del guion.
- **Falta, con aprobación de Mani: traer las miniaturas** (`scripts/traer-miniaturas.ts`, ensayo por defecto). Cubre como mucho 552 de 1.311 videos (42 %): el
  cockpit solo copió las que alguien vio antes de que vencieran, y el número real lo da el ensayo.
  - **Dónde:** bucket privado `miniaturas` en nuestro Supabase, a 360 px de ancho, con una dirección firmada por diez años en `videos_referentes.miniatura_url`. Sin
    migración: la columna ya existe. Quien tenga el link ve la imagen, y si se rota la llave que firma hay que volver a firmar.
  - **Costo estimado, que el ensayo mide:** 15 a 25 KB por imagen, 8 a 14 MB en total y unos 0,5 MB la primera vez que alguien abre una página; después las guarda el navegador. El
    plan da 250 GB al mes, compartidos con el cockpit.
  - **Al correrlo:** se borran el script y lo que quede sin uso de `lib/archivos/miniaturas.ts`, con su fila en `docs/operations.md` §13.

## Supuestos

- Una pieza con varias redes ocupa un solo espacio de la parrilla y se publica en todas el mismo día.
- El editor nunca ve la parrilla ni los resultados; audiovisual sigue sin ver los guiones.
- «Volver a proponer» viene encendido: lo que no se grabó se vuelve a ofrecer, salvo que alguien lo apague.

## Done cuando

- [ ] Majo o Dani llevan un video de una colección a Publicado sin preguntar qué sigue.
- [ ] Un editor y audiovisual hacen lo suyo desde el celular sin ayuda.
- [ ] Ninguna pantalla de Media tiene un formulario abierto al entrar.
- [x] Los dos errores del recorrido no se repiten (prueba o recorrido anotado en su PR).
