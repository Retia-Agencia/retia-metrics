---
id: 586
etapa: media
serves: "docs/media/norte.md §2, paso 5 · grill del 580 (desarrollo, 24-dic)"
depends: [580]
status: bloqueado  # 24-dic: falta saber qué plan y versión de Frame tiene Retia y quién la administra (pregunta 17 del 336)
pedido_por: "desarrollo, 24-dic: la conexión va en un ticket aparte del 580"
usuarios: "los editores y 2 de coordinación de media"
pantalla: "Media › Edición y la ficha de la pieza"
medida_de_uso: "entregas que registró Frame contra las que alguien pegó a mano"
---

# 586 · La app se entera sola de lo que pasa en Frame

El [580](./580-edicion-y-accesos-limitados.md) funciona pegando el link. Este ticket quita ese paso: el editor sube a Frame como siempre
y la pieza avanza sola. La base ya lo permite: `piezas.editada_por` queda vacío cuando la entrega la registró el sistema.

## Cómo se conecta (documentación leída el 24-dic)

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

- [ ] Subir un video a la carpeta de una pieza la deja en Editado con su link, sin que nadie pegue nada.
- [ ] Un aviso perdido se recupera en el repaso siguiente, y uno repetido no cambia nada.
- [ ] Un aviso sin firma válida se rechaza.
