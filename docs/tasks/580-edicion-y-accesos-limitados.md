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

- **Rol nuevo o marca.** Propuesta: roles `editor` y `audiovisual`, porque los roles no heredan (ADR 0003) y una marca sobre `media`
  empezaría por quitar permisos.
- El costo por video: quién lo ve y si existe (pregunta 14).
- Si la conexión con Frame entra en este ticket o en uno propio. Pegar el link funciona sin ella.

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
