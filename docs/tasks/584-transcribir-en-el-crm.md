---
id: 584
etapa: media
serves: "ADR 0111 punto 2d · docs/media/cockpit-mapa-y-migracion.md §3.2, §5.4 y R1"
depends: [322]
status: todo  # 24-dic: creado al mapear el cockpit; es lo que más usa media y no tenía ticket
pedido_por: "Mani, 24-dic: el cockpit entra completo a la app. Uso medido el 8-dic: 238 transcripciones y 32 tandas en 30 días"
usuarios: "2 de coordinación de media"
pantalla: "Media › Guiones › Transcribir"
medida_de_uso: "links transcritos por semana en el CRM contra los que siguen entrando al cockpit"
---

# 584 · Transcribir links en el CRM

## Alcance

- Pegar uno o varios links. Antes de gastar, dice cuáles ya se transcribieron o se grabaron.
- Cada pegada es una **tanda**, con quién la hizo y cómo va cada video. Reintentar y abandonar, uno por uno.
- Si el video no está en español, el guion queda traducido.
- **La cola la empuja el servidor**, no la pestaña: hoy, si se cierra, se detiene
  ([mapa](../media/cockpit-mapa-y-migracion.md), §3.2). Se conserva el reclamo de 3 minutos que evita pagar dos veces.
- Rutas propias en `app/(app)/media/guiones/`, con su tiempo máximo declarado: el de la app es de 30 s.
- **Traslado de su bloque** el día que sale: tandas y transcripciones (322). Ese día el cockpit deja de aceptar links.

## Supuestos

- Mientras el motor siga en el cockpit puede volver a pagar un video ya transcrito aquí. Se acepta; el costo está sin medir.
- La tanda vieja queda sin autor: sus usuarios no existen en el CRM.

## Fuera

Colecciones y limpieza (325). La búsqueda de referentes (324).

## Done cuando

- [ ] Se pegan 10 links, se cierra la pestaña y los 10 terminan.
- [ ] Dos procesos a la vez no transcriben el mismo video dos veces (test).
- [ ] Un link ya transcrito en el cockpit avisa antes de gastar.
- [ ] Una semana sin links nuevos en el cockpit.
