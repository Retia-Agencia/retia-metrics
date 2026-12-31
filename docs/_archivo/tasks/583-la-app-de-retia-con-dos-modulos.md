---
id: 583
etapa: media
serves: "docs/media/norte.md §1"
depends: []
status: descartado  # 25-dic (desarrollo): cambio de nombre y de menú sin decidir; no frena a nadie
pedido_por: "desarrollo, 24-dic: «no se va a quedar como retia metrics, sino que va a ser como retia [...] una parte va a ser el CRM y otra media, que va a incluir el cockpit»"
usuarios: "todo el que entra al CRM"
pantalla: "el menú de la app"
medida_de_uso: "personas de media que entran por semana"
---

# 583 · La app de Retia, con dos módulos: Comercial y Media

## Alcance

- El menú separa **Comercial** (lo de hoy) y **Media** (Inicio, Parrilla, Guiones, Grabaciones, Edición, Piezas, Resultados). Quien
  tiene un solo módulo no ve el selector.
- El nombre visible deja de ser «Retia Metrics».
- Las rutas y los permisos no cambian por esto: es menú y nombre.

## Se decide en el grill

- El nombre definitivo («Retia app o algo así») y si cambia la dirección web. Cambiarla toca webhooks, inicio de sesión, conexiones del
  MCP y links ya enviados: hay que listarlos antes.
- Cuándo: tiene sentido cuando Media tenga más de una pantalla en uso.

## Done cuando

- [ ] Cada rol ve solo sus módulos, y ninguna ruta que hoy funciona deja de responder.
