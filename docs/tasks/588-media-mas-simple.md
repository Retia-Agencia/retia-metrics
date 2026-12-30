---
id: 588
etapa: media
serves: "docs/media/norte.md §2 y §6 · maqueta docs/bocetos/media-simple.html"
depends: [325, 326, 333, 334, 579, 580, 581]
status: en curso  # 29-dic: Mani aprobó la maqueta y pidió construirla; Daniel Tovar no la ha visto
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
- **Avance (29-dic):** los dos errores están en `main`. La base está construida. Hoy vive en `/media/inicio`, el Tablero en `/media` y Ajustes en
  `/media/ajustes`; los enlaces viejos de Piezas siguen filtrando el Tablero, y `?tab=` lleva a donde quedó cada pestaña.
- **Lo que comparten C, D y E**, en `components/media/`: `tarjeta-de-video.tsx`, `lista-con-crear.tsx`, `campo-de-redes.tsx`, `ventana-de-formulario.tsx`,
  `panel-lateral.tsx`, `menu-de-mas.tsx` y `persona.tsx`. El panel de una pieza se abre en cualquier pantalla con `app/(app)/media/pieza-abierta.tsx`.
- **Falta:** que Daniel Tovar vea las pantallas.

### B · Los datos
- Varias redes por pieza y motivo libre, según el [ADR 0166](../adr/0166-una-pieza-sale-en-varias-redes-y-el-motivo-es-libre.md). Migración, `lib/`, MCP y su doc. La pantalla de hoy sigue funcionando.
- **Avance (29-dic):** construida, con la nota de «Corregir» que pide D. Migraciones 0221 y 0222: se aplican **antes** de desplegar.
- **Faltan los pasos 2 y 3**, con el código nuevo ya vivo: los describe el ADR 0166 en Consecuencias. Hasta entonces `piezas.publicada_url` sigue en la base sin uso.
- **Paso 2, ¿hizo falta?** Solo lectura, apenas viva el código nuevo. Si las filas 1 a 3 dan 0, no se corre nada. La fila 4 son piezas que cambiaron con los dos códigos: el
  arreglo no las toca, se miran una por una.

  ```sql
  begin read only;
  with fila as (
    select f.*, p.red as red_vieja, p.publicada_url as url_vieja,
      exists (select 1 from change_log c where c.tabla = 'piezas' and c.registro_id = p.id and c.campo in ('red', 'publicadaUrl') and c.detectado_en > f.created_at) as cambio_en_medio,
      exists (select 1 from pieza_redes o left join change_log c on c.tabla = 'pieza_redes' and c.registro_id = o.id
              where o.pieza_id = p.id and (o.id <> f.id or c.id is not null)) as ya_en_codigo_nuevo
    from pieza_redes f join piezas p on p.id = f.pieza_id and not p.permanente
  )
  select '1. guiones con el motivo viejo' as que, count(*) from guiones where motivo_no_grabado in ('falto_tiempo', 'no_gusto')
  union all select '2. piezas sin su red', count(*) from piezas p where not p.permanente and p.red is not null and not exists (select 1 from pieza_redes f where f.pieza_id = p.id)
  union all select '3. red o link que cambió', count(*) from fila where cambio_en_medio and not ya_en_codigo_nuevo and (red, publicada_url) is distinct from (red_vieja, url_vieja)
  union all select '4. revisar a mano', count(distinct pieza_id) from fila where cambio_en_medio and ya_en_codigo_nuevo
  order by 1;
  rollback;
  ```

- **Paso 2, el arreglo.** Se puede repetir sin efecto. No escribe en `change_log`: el cambio de la persona ya quedó ahí, en `piezas`.

  ```sql
  begin;
  set local lock_timeout = '5s';
  update guiones set
    volver_a_proponer = motivo_no_grabado <> 'no_gusto',
    motivo_no_grabado = case motivo_no_grabado when 'no_gusto' then 'No gustó' else 'Faltó tiempo' end
  where motivo_no_grabado in ('falto_tiempo', 'no_gusto');
  insert into pieza_redes (pieza_id, red, publicada_url)
  select id, red, publicada_url from piezas p
  where not permanente and red is not null and not exists (select 1 from pieza_redes f where f.pieza_id = p.id);
  update pieza_redes f set red = p.red, publicada_url = p.publicada_url
  from piezas p
  where p.id = f.pieza_id and not p.permanente and p.red is not null
    and (f.red, f.publicada_url) is distinct from (p.red, p.publicada_url)
    and exists (select 1 from change_log c where c.tabla = 'piezas' and c.registro_id = p.id and c.campo in ('red', 'publicadaUrl') and c.detectado_en > f.created_at)
    and not exists (select 1 from pieza_redes o left join change_log c on c.tabla = 'pieza_redes' and c.registro_id = o.id
                    where o.pieza_id = p.id and (o.id <> f.id or c.id is not null));
  commit;
  ```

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

## Supuestos

- Una pieza con varias redes ocupa un solo espacio de la parrilla y se publica en todas el mismo día.
- El editor nunca ve la parrilla ni los resultados; audiovisual sigue sin ver los guiones.
- «Volver a proponer» viene encendido: lo que no se grabó se vuelve a ofrecer, salvo que alguien lo apague.

## Done cuando

- [ ] Majo o Dani llevan un video de una colección a Publicado sin preguntar qué sigue.
- [ ] Un editor y audiovisual hacen lo suyo desde el celular sin ayuda.
- [ ] Ninguna pantalla de Media tiene un formulario abierto al entrar.
- [x] Los dos errores del recorrido no se repiten (prueba o recorrido anotado en su PR).
