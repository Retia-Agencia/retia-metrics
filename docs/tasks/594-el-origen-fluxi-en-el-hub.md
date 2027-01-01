---
id: 594
etapa: pauta
serves: "ADR 0060 · seguimiento del 592"
depends: [592]
status: por grill  # 1-ene: falta que gerencia confirme que quiere ver las ventas de Fluxi aparte y qué fila gana si hay dos orígenes
pedido_por: "Desarrollo, 1-ene-2027: «El origen Fluxi va en un ticket aparte»"
usuarios: "gerencia, al comparar de dónde salen las ventas de un lanzamiento"
pantalla: "Hub y Deal, las que ya existen"
medida_de_uso: "a los 30 días: deals con origen Fluxi y consultas del Hub filtradas por él"
---

# 594 · Las ventas que trae Fluxi se ven aparte en el Hub

## Por qué

Una persona que llega por el agente de WhatsApp y nunca llenó un formulario tiene su llamada en «WhatsApp (Fluxi)», pero su deal
sale como «Sin envío de origen». Gerencia no puede ver en el Hub cuántas ventas trajo Fluxi.

## Qué cambia

- El ADR 0060 dice que el origen de un deal es el envío que lo abrió y que, sin envío, queda nulo. Se enmienda: un deal también
  puede haberlo abierto el agente de Fluxi, y ese hecho se guarda en el deal. Nunca se inventa un UTM.
- La clasificación vive en dos gemelos, TypeScript y las vistas `crm_definicion`. Cambian los dos, con los filtros del Hub, el
  catálogo del MCP y su migración.
- Los deals que Fluxi abrió antes de este ticket se rellenan: su primera llamada tiene `origen = 'fluxi'`.

## Por decidir

- **P1.** Si la persona ya tenía un formulario, ¿la venta es de ese formulario o de Fluxi? Recomendado: del formulario, como hoy.
- **P2.** ¿Fluxi es un canal propio o entra en un grupo que ya existe, como WhatsApp? Lo confirma gerencia.

## Done cuando

- [ ] Una venta de una persona que solo llegó por Fluxi sale en el Hub con ese origen, y la misma cifra da el MCP.
- [ ] Falla si: los dos gemelos clasifican distinto, o una persona con formulario pierde su origen.
- [ ] Los deals anteriores de Fluxi quedaron rellenados en producción.
