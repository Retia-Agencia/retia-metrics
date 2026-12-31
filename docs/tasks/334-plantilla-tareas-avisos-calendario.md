---
id: 334
etapa: media
serves: "ADR 0164 punto 5 · docs/media/norte.md §4"
depends: [333]
status: en curso  # 24-dic: en producción (#405, migraciones 0214 y 0215), vista por gerencia; falta que media cargue las normas
pedido_por: "gerencia, 24-dic: «generar normas que se puedan cambiar con mucha facilidad [...] de tal fecha en adelante»; desarrollo, 24-dic: espacios, reparto y tipos, todo configurable"
usuarios: "2 de coordinación de media y gerencia"
pantalla: "Media › Parrilla, pestaña Espacios y normas, y «+ Espacio» en el calendario"
medida_de_uso: "normas creadas por mes, y piezas movidas a mano contra agendadas solas"
---

# 334 · Espacios y normas: la parrilla se llena sola

Antes era «plantilla de recurrencias, tareas y avisos». F7 pidió otra cosa: **espacios de publicación**. Las tareas del equipo (F3) no
se construyen mientras nadie las vuelva a pedir. Se ve funcionando en la maqueta, Parrilla › Espacios y normas.

## Alcance

- **Espacio:** nombre y hora. Cada creador tiene los que quiera al día; se agregan, se renombran y se quitan. Ningún número de
  espacios, hora ni día de la semana vive en el código.
- **Tipo de contenido:** catálogo que media edita (nombre, parte del UTM y si se edita, se diseña o la sube el creador). Un tipo ya
  usado no se borra ni cambia de clase. Si las historias de venta entran, son una fila más.
- **Norma:** creador, desde qué fecha, sus espacios y qué tipo va en cada uno por día de la semana. Rige hasta que otra la releve;
  nunca se edita hacia atrás.
- **Hasta cuándo, si se sabe:** una norma puede traer fecha de fin, y al terminar vuelve la anterior. Media ya trabaja así: la de
  diciembre rige del 14 al 4 de enero, con días de un video y días de dos, y un festivo sin publicar.
- **Un solo día:** abrir, cambiar o cerrar un espacio en una fecha sin tocar la norma, o convertirlo en «todos los martes desde ese
  día», que también cambia las normas ya puestas para después.
- **Reparto:** subir o bajar cuántos orgánicos y cuántos de venta por semana; el sistema los reparte entre los días. El porcentaje
  se calcula de los espacios y no se guarda aparte.
- **Atajos:** copiar la semana de otro creador, repetir el lunes, pasar lo del creador al lunes (F7).
- **Reglas:** si falta un video del tipo pedido, se usa uno de otro tipo o se deja vacío y se avisa.
- **Antes de aplicar, dice qué cambia:** cuántos videos pide a la semana contra cuántos se editan, y hasta cuándo alcanza.
- **Agenda sola:** cada pieza toma el siguiente espacio libre de su tipo. Lo movido a mano no se vuelve a mover; lo publicado, nunca.
- Una sola función responde «qué espacios hay este día para este creador». La usan la parrilla (326) y las saludes (581).

## Supuestos

- Un espacio lleva una sola pieza. Un sábado de diciembre juntó dos videos en uno: eso se resuelve al editar, no en la parrilla.
- La fecha de fin sale de cómo trabaja media hoy; nadie la pidió con esas palabras.
- Un cambio de un solo día manda sobre la norma: si después se quita ese espacio de la semana, ese día queda como se puso a mano.
- Un creador lo lleva una sola persona de media. Si lo llevan dos, `encargado_id` pasa a ser una tabla.
- Las reglas son las mismas para todos los creadores y su cambio aplica desde hoy: la agenda nunca recalcula días pasados.
- Si dos normas empiezan el mismo día, gana la que termina primero (la temporada va encima de la abierta).

## Cómo se construye (24-dic)

- **La agenda se deriva, no se guarda** (ADR 0024 y 0164). Qué pieza cae en cada espacio lo responde una función pura con las normas, las
  piezas y lo que falta por editar. En la base solo queda lo que decidió una persona: `fecha_publicacion` y `espacio_id` en la pieza,
  al moverla a mano o al publicarla. Dos piezas vivas no pueden tener el mismo espacio el mismo día (índice único).
- **Migración:** `piezas.espacio_id`, `creadores.encargado_id` (quién de media lo lleva) y una fila de reglas: días para que llegue el
  crudo, días entre editado y publicable, y qué hacer si falta un tipo. Valores iniciales, los de la maqueta: 1, 1 y «usar otro tipo».
- **Guardar una norma** con la fecha de una que ya existe la reemplaza solo si todavía no ha empezado; una que ya rige se releva desde
  hoy o después. Quitar una norma solo aplica a las futuras.
- **Pantalla:** `/media/parrilla?vista=normas`, ruta y cargador propios.

## Avance

- **24-dic, la pantalla** ([#405](https://github.com/Retia-Agencia/retia-metrics/pull/405)): semana por creador, temporadas con fecha de fin, cambio de un solo día o de todas las
  semanas, tipos, reparto y quién lleva a cada creador. Revisión independiente hecha y sus seis hallazgos corregidos. Probada en local
  con sesión real: computador, 375 px, teclado, roles, dos personas a la vez y reintentos.
- **Las tres reglas** (días del crudo, días entre editado y publicable, y qué hacer si falta un tipo) se cambian en «Tiempos y reglas», al
  final de la misma pantalla; entraron con el #405. El 25-dic se cambiaron las tres en local con el rol media: quedan guardadas, con rastro,
  y el formulario cabe en 375 px.
- **No cubierto:** el aviso de cambios sin aplicar no sale con el botón «atrás» del navegador. Si dos personas aplican la misma semana a
  la vez, queda la última; la bitácora guarda las dos.
- **24-dic, turno 0:** `espaciosDelDia` en `lib/media/espacios-del-dia.ts`, pura y con su test. Sin migración ni pantalla. De la norma
  futura queda probado que no mueve los días anteriores; que lo publicado no se mueva se prueba al agendar piezas.

## Done cuando

- [x] Una norma con fecha de fin le devuelve el turno a la anterior al día siguiente (misma función, mismo test).
- [x] Una norma con fecha futura no mueve nada antes de esa fecha, y lo publicado queda igual (test sobre la función de espacios).
- [x] Un espacio de un solo día no aparece la semana siguiente; uno de «todos los martes» sí (la misma función, mismo test).
- [x] Si se quita un espacio que tenía una pieza movida a mano, la pieza vuelve a la fila y no se pierde (test del motor, en #406).
- [ ] Media A o media B crean un espacio y cambian una norma sin ayuda, y la parrilla se reacomoda.
