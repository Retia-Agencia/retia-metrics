---
id: 324
etapa: media
serves: "ADR 0111 punto 2d · propuesta.md §4.3 (análisis de competidores) y §4.4 (el banco)"
depends: [321, 323]
status: descartado  # 25-dic (desarrollo): en 30 días se calificó 1 video y nadie tocó los referentes
---

# 324 — Banco I: referentes, candidatos y calificación

> **24-dic:** estas pantallas son la pestaña Referentes de **Media › Guiones** ([`docs/media/norte.md`](../../media/norte.md)). Van después
> de la parrilla. Qué se porta lo cierra la pregunta 13 del 336: en 30 días solo se calificó 1 video y nadie tocó los referentes
> ([lo medido](../../media/plan-parrilla-y-cockpit.md)).

> **También 24-dic (desarrollo):** el buscador por tema (Virlo) no suma pantallas en el cockpit; lo que falte se construye aquí.

## Alcance

- Portar al CRM las pantallas del cockpit que media usa para ver candidatos, calificarlos (fuego / producción
  dispendiosa / no sirve) y curar referentes y sugeridos. Se porta lo que media usa hoy; lo que nadie usa se lista en
  este archivo y no se porta (ADR 0077).
- **Lo que media pidió para el cockpit y entra al portarlo** (faltante 4 de la verificación del 28-oct): vista previa
  del referente con sonido, y el número de referentes nuevos por creador al mes como **dato del creador** (media habló
  de 30), con aviso cuando el mes va por debajo.
- El botón que dispara el descubrimiento de referentes llama a n8n por el módulo del 323.

## Done cuando

- Media califica en el CRM y la calificación llega al aprendizaje que lee el motor.
- Recorrido con el usuario `media` en celular; humo verde.
