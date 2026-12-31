---
id: 580
etapa: media
serves: "ADR 0164 puntos 4 y 7 · docs/media/norte.md §2 (pasos 4 a 6) y §6"
depends: [333]
status: en curso  # 24-dic: base en producción (0203 y 0204); accesos y pantallas en main con el sí de gerencia; falta la semana de un editor real
pedido_por: "gerencia, 24-dic: «que él tenga un acceso con ciertos permisos»; media B: «que ellos pudieran poner el link»"
usuarios: "los editores (sin contar, pregunta 4 del 336), 1 de audiovisual y 2 de media"
pantalla: "Media › Edición; el editor y audiovisual ven solo su propia pantalla"
medida_de_uso: "piezas entregadas por el propio editor contra las que media registra por él"
---

# 580 · Edición: repartir, entregar y aprobar, con accesos limitados

## Alcance

- **Quién edita a quién y cuántos al día:** un dato por pareja editor y creador (F7: creador D tiene dos, uno saca 2 y otro 1), con los
  días que edita y **desde qué fecha rige**. Media lo cambia en la pantalla; nada queda fijo en el código (desarrollo, 24-dic).
- **Repartir:** media envía las piezas grabadas a un editor. Quedan en Enviado, con fecha.
- **El orden lo pone media:** sube o baja un video en la cola para no editar ocho seguidos con la misma camisa y el mismo fondo (F8).
- **La cola del editor:** lo que le toca hoy y lo que sigue. De cada video, solo su guion, su crudo con el minuto y dónde pegar el
  link de Frame. Entregar deja Editado.
- **Aprobar o pedir corrección:** la corrección devuelve a Enviado. Los comentarios por minuto se siguen haciendo en Frame (F6).
- **Audiovisual:** sus grabaciones y dónde pegar la carpeta de Drive. Nada más.
- **Primero lo orgánico;** los anuncios pueden esperar (F8). En la grabación real vienen en su propia carpeta.
- **Permisos en el servidor, en cada ruta:** ninguno de los dos ve leads, ventas, costos ni piezas ajenas.

## Decidido en el grill (desarrollo, 24-dic)

| # | Decisión | Qué implica |
|---|---|---|
| 1 | Roles nuevos, `editor` y `audiovisual` | Los roles no heredan (ADR 0003): empiezan sin ver nada y se les abre solo su pantalla |
| 2 | Todo editor tiene su usuario, aunque sea externo | Sin usuario no se le puede enviar una pieza. No hay tabla de editores aparte |
| 3 | Pedir corrección devuelve a Enviado y solo queda en `change_log` | Se vacían fecha y autor de editada y de aprobada. No hay contador ni motivo escrito: los comentarios son de Frame |
| 4 | Media puede entregar por el editor | `editada_por` guarda quién pegó el link: mide si los editores usan la app |
| 5 | La conexión con Frame es otro ticket | [586](./586-conexion-con-frame.md). Este sale pegando el link |
| 6 | El editor y audiovisual no conectan su IA al CRM | Hoy `puedeConectarIa` (`lib/auth/roles.ts`) deja pasar a cualquier rol: este ticket los deja por fuera |

## Supuestos

Desarrollo decidió arrancar sin esperar a media (24-dic). Si responden otra cosa, se suma encima de lo guardado.

- **Una sola aprobación, la da media.** Lo que diga el creador se conversa por fuera (pregunta 9 del 336).
- **Media reparte a mano y pone el orden.** La app no sugiere editor (pregunta 19).
- **El costo por video no entra** (pregunta 14).
- Los usuarios nuevos los crea quien ya administra usuarios; media no gana ese permiso.

Lo que este ticket agrega a la base, sobre el piso común del [333](./333-estados-y-tipos-de-pieza.md): los dos roles, la capacidad por
pareja editor y creador (videos al día, días que edita, desde qué fecha rige) y el orden de la cola. La función del
[581](./581-las-dos-saludes.md) ya espera la capacidad con esa forma. Dos filas de la misma pareja con la misma fecha las impide la base.

- **La cola es una por editor**, aunque edite para varios creadores, y la capacidad va en videos enteros por día.

## Avance

- **24-dic, la base:** 0203 y 0204 aplicadas en producción con el sí de desarrollo: `capacidades_de_edicion`, `piezas.orden_en_cola` y los
  dos valores del rol. La app no los asigna hasta que entren a `ROLES`, cada uno con su pantalla. La de audiovisual va en el
  [579](./579-grabaciones-y-crudos.md): hoy la base no tiene dónde guardar la carpeta de una grabación.
- **24-dic, accesos y pantallas:** `/media/edicion` (media) y `/edicion` (el editor, lo único que abre). Las puertas que se abrían por
  descarte («cualquier rol menos media») preguntan ahora `soloAbreSuPantalla`; la conexión de IA se revisa también al autorizarla y en
  cada llamada, así que una clave anterior al cambio de rol deja de servir.
- **24-dic, en main** ([#393](https://github.com/Retia-Agencia/retia-metrics/pull/393)): gerencia vio las pantallas en capturas y las aprobó. El despliegue
  está vivo, así que ya se puede crear al primer editor. `audiovisual` entra con el
  [579](./579-grabaciones-y-crudos.md): no se crea a nadie con ese rol hasta que su PR esté en producción.
- **Cómo cuenta «hoy»:** por creador, lo que rige ese día menos lo que el editor ya entregó en el día. El editor puede adelantar.

## Done cuando

- [x] Con un usuario de cada tipo, cualquier otra ruta lo devuelve a su pantalla o responde 403 o 404 (`tests/paginas.test.ts`,
  `tests/roles.test.ts`). Audiovisual llegó con el 579 (#395).
- [ ] Un editor real entrega una semana completa sin que media registre nada por él.
- [x] Subir la capacidad de un editor desde una fecha futura no cambia la cuenta de los días anteriores (`tests/capacidad-de-edicion.test.ts`).
- [x] El editor y audiovisual no pueden conectar su IA al CRM, y `docs/mcp.md` lo dice. Audiovisual llegó con el 579 (#395).
