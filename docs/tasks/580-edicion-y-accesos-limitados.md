---
id: 580
etapa: media
serves: "ADR 0164 puntos 4 y 7 · docs/media/norte.md §2 (pasos 4 a 6) y §6"
depends: [333]
status: por grill  # 24-dic: falta decidir rol nuevo o marca, y las respuestas 4, 9 y 14 del 336
pedido_por: "Daniel Tovar, 24-dic: «que él tenga un acceso con ciertos permisos»; Dani Rodríguez: «que ellos pudieran poner el link»"
usuarios: "los editores (sin contar, pregunta 4 del 336), 1 de audiovisual y 2 de media"
pantalla: "Media › Edición; el editor y audiovisual ven solo su propia pantalla"
medida_de_uso: "piezas entregadas por el propio editor contra las que media registra por él"
---

# 580 · Edición: repartir, entregar y aprobar, con accesos limitados

## Alcance

- **Quién edita a quién y cuántos al día:** un dato por pareja editor y creador (F7: Vieira tiene dos, uno saca 2 y otro 1).
- **Repartir:** media envía las piezas grabadas a un editor. Quedan en Enviado, con fecha.
- **La cola del editor:** lo que le toca hoy y lo que sigue. De cada video, solo su guion, su crudo con el minuto y dónde pegar el
  link de Frame. Entregar deja Editado.
- **Aprobar o pedir corrección:** la corrección devuelve a Enviado. Los comentarios por minuto se siguen haciendo en Frame (F6).
- **Audiovisual:** sus grabaciones y dónde pegar la carpeta de Drive. Nada más.
- **Permisos en el servidor, en cada ruta:** ninguno de los dos ve leads, ventas, costos ni piezas ajenas.

## Se decide en el grill

- **Rol nuevo o marca.** Propuesta: roles `editor` y `audiovisual`, porque los roles no heredan (ADR 0003) y una marca sobre `media`
  empezaría por quitar permisos.
- El costo por video: quién lo ve y si existe (pregunta 14).
- **Frame, después:** enterarse solo de lo aprobado. Su API V4 tiene webhooks, con OAuth por Adobe
  ([guía](https://next.developer.frame.io/platform/docs/guides/webhooks)). No se verificó si avisan de estados y comentarios, ni qué
  plan tiene Retia. Pegar el link funciona sin eso.

## Done cuando

- [ ] Con un usuario de cada tipo, cualquier otra ruta responde 403 o 404 (`tests/paginas.test.ts`, `tests/roles.test.ts`).
- [ ] Un editor real entrega una semana completa sin que media registre nada por él.
- [ ] El MCP y las guías dicen qué puede cada acceso nuevo.
