---
id: 580
etapa: media
serves: "ADR 0164 puntos 4 y 7 · docs/media/norte.md §2 (pasos 4 a 6) y §6"
depends: [333]
status: por grill  # 24-dic: falta decidir rol nuevo o marca, y las respuestas 9 y 14 del 336
pedido_por: "Daniel Tovar, 24-dic: «que él tenga un acceso con ciertos permisos»; Dani Rodríguez: «que ellos pudieran poner el link»"
usuarios: "los editores (sin contar, pregunta 4 del 336), 1 de audiovisual y 2 de media"
pantalla: "Media › Edición; el editor y audiovisual ven solo su propia pantalla"
medida_de_uso: "piezas entregadas por el propio editor contra las que media registra por él"
---

# 580 · Edición: repartir, entregar y aprobar, con accesos limitados

## Alcance

- **Quién edita a quién y cuántos al día:** un dato por pareja editor y creador (F7: Vieira tiene dos, uno saca 2 y otro 1), con los
  días que edita y **desde qué fecha rige**. Media lo cambia en la pantalla; nada queda fijo en el código (Mani, 24-dic).
- **Repartir:** media envía las piezas grabadas a un editor. Quedan en Enviado, con fecha.
- **El orden lo pone media:** sube o baja un video en la cola para no editar ocho seguidos con la misma camisa y el mismo fondo (F8).
- **La cola del editor:** lo que le toca hoy y lo que sigue. De cada video, solo su guion, su crudo con el minuto y dónde pegar el
  link de Frame. Entregar deja Editado.
- **Aprobar o pedir corrección:** la corrección devuelve a Enviado. Los comentarios por minuto se siguen haciendo en Frame (F6).
- **Audiovisual:** sus grabaciones y dónde pegar la carpeta de Drive. Nada más.
- **Primero lo orgánico;** los anuncios pueden esperar (F8). En la grabación real vienen en su propia carpeta.
- **Permisos en el servidor, en cada ruta:** ninguno de los dos ve leads, ventas, costos ni piezas ajenas.

## Se decide en el grill

Preparado el 24-dic. Cada fila trae una propuesta para que Mani la acepte o la cambie; las que dependen de media dicen con qué se arranca.

| # | Decisión | De quién | Propuesta | Si se decide lo contrario |
|---|---|---|---|---|
| 1 | Rol nuevo o marca (D4 del [plan](../media/plan-de-ataque.md)) | Mani | Roles `editor` y `audiovisual`: los roles no heredan (ADR 0003) y una marca sobre `media` empezaría por quitar permisos | `piezas.editor_id` apunta a un usuario y sirve igual; cambia quién abre qué ruta |
| 2 | ¿Todo editor entra a la app? | Mani | Sí, cada uno con su usuario. Sin usuario no se le puede enviar una pieza | Haría falta una tabla de editores aparte de `users` |
| 3 | ¿Quién da la última aprobación? (pregunta 9 del 336) | Majo y Dani | Una sola aprobación, de media, con fecha y nombre. Lo que diga el creador se conversa por fuera | Un segundo hecho con fecha en `piezas` |
| 4 | Corrección: ¿se cuenta cuántas veces volvió? (pregunta 5) | Mani | Pedir corrección vacía la fecha de editado (y la de aprobado, si la tenía) y deja rastro en `change_log`; no hay contador | El contador se saca del rastro, sin columna nueva |
| 5 | ¿Media puede entregar por el editor? | Mani | Sí, y queda el nombre de quien registró. Es lo que mide si los editores lo usan | Se quita el permiso; no cambia la base |
| 6 | Reglas para asignar videos (pregunta 19) | Daniel | Media reparte a mano y pone el orden. La app no sugiere editor | Una sugerencia encima, sin cambiar lo guardado |
| 7 | Costo por video (pregunta 14) | Daniel | No entra: nadie dijo si es por pieza o nómina | Ticket propio |
| 8 | Conexión con Frame (pregunta 17) | Mani | Ticket propio, cuando se sepa el plan y la versión. Este sale pegando el link | Crece este ticket y espera a Adobe |

Lo que este ticket agrega a la base, sobre el piso común del [333](./333-estados-y-tipos-de-pieza.md): la capacidad por pareja editor y
creador (videos al día, días que edita, desde qué fecha rige) y el orden de la cola. La función del [581](./581-las-dos-saludes.md) ya
espera la capacidad con esa forma. Dos filas de la misma pareja con la misma fecha las impide la base.

## Frame: sí hay conexión (documentación leída el 24-dic)

| Pasa en Frame | Qué hace la app | Aviso |
|---|---|---|
| (media reparte) | Crea la carpeta de la pieza ([API](https://developer.frame.io/platform/api-reference/folders/create)) | |
| El editor sube el video | La pieza pasa a Editado, con su link | `file.upload.completed` |
| Sube una versión nueva | La corrección queda entregada | `file.versioned` |
| Alguien comenta | El comentario aparece en la pieza, con su cuadro | `comment.created` |

- Los avisos salen de [webhooks](https://developer.frame.io/platform/docs/guides/webhooks): traen solo el id, y el detalle se pide por
  API. Van firmados y se pierden si uno responde error: hace falta un repaso que concilie.
- **Aprobar vive en la app, no en Frame.** Así no se depende de su campo de estado, que la documentación solo describe como metadato
  (`metadata.value.updated`) y no se probó.
- **Condiciones:** cuenta en la versión 4 y alguien que autorice con su ingreso de Adobe. El acceso sin persona de por medio es solo
  para cuentas administradas desde Adobe
  ([autenticación](https://developer.adobe.com/frameio/guides/Authentication/)). **Falta saber qué plan y versión tiene Retia.**

## Done cuando

- [ ] Con un usuario de cada tipo, cualquier otra ruta responde 403 o 404 (`tests/paginas.test.ts`, `tests/roles.test.ts`).
- [ ] Un editor real entrega una semana completa sin que media registre nada por él.
- [ ] Subir la capacidad de un editor desde una fecha futura no cambia la cuenta de los días anteriores.
- [ ] El MCP y las guías dicen qué puede cada acceso nuevo.
