# Manuales de Retia

Un manual por rol, escrito para quien opera el CRM, no para quien lo construye. Cada uno es **un solo archivo
`.html` autocontenido** (estilos dentro, sin dependencias salvo Google Fonts), para que se pueda:

- abrir directo en el navegador, o
- publicar como artifact desde cualquier cuenta de Claude: pedirle a Claude "publica
  `docs/manuales/<archivo>.html` como artifact".

| Manual | Para quién | Archivo |
|---|---|---|
| Operación comercial | todos los roles: el flujo del closer y una sección por rol (gerente, CS, pauta, media, developer; absorbe el 149) | [`operacion-comercial.html`](./operacion-comercial.html) |
| Mapa del CRM | gerencia y quien construye: actores, componentes, traspasos y lo que falta. **Excepción a "sin jerga":** cita tickets y decisiones, porque es para planear. **Archivado el 9-dic:** foto de octubre, ya no se regenera | [`mapa-crm.html`](../_archivo/mapa-crm.html) |
| Pipeline comercial | gerencia y quien construye: de dónde salen score, Lead Value y Lead Quality, dónde nace el deal, las once etapas y los pendientes, con cifras de producción y el feedback de los closers. **Excepción de formato:** es `.md` (desarrollo, 22-oct) y es una vista de `lib/deals/etapas.ts`, `docs/dapta/README.md` y el ADR 0070 | [`pipeline-comercial.md`](./pipeline-comercial.md) |
| Claude + el CRM | closers, gerencia, pauta y customer success: la persona adjunta su archivo a un chat nuevo de Claude y Claude la guía en conectar el MCP, entenderlo y probarlo con sus datos reales. **Excepción de formato y de jerga:** son `.md` porque las lee Claude como instrucciones (desarrollo, 14-dic), y nombran herramientas por su título visible. Media no tiene guía: no hay piezas cargadas que mostrar (verificado el 14-dic) | [`claude-closer.md`](./claude-closer.md), [`claude-gerencia.md`](./claude-gerencia.md), [`claude-pauta.md`](./claude-pauta.md), [`claude-customer-success.md`](./claude-customer-success.md) |

## Reglas para escribirlos

- **Salen del CRM real, no de memoria:** el motor de etapas (`lib/deals/etapas.ts`, `lib/deals/requisitos.ts`),
  las preguntas por etapa (`components/deals/pregunta-de-etapa.ts`), los ADR vigentes y
  [`docs/manual-gestion-comercial.md`](../manual-gestion-comercial.md). Si el manual y la pantalla no coinciden,
  manda la pantalla y se corrige el manual.
- **Son de Retia:** no se menciona de dónde se tomó el método.
- **Sin jerga técnica:** nada de números de ticket, ADR, tablas ni nombres de funciones dentro del manual.
- **Una página a la vez (5-oct):** cada `<section>` es una página que elige el hash; el índice lista las secciones
  principales y abre solo las páginas de la activa, con la ruta arriba y Anterior/Siguiente abajo. Una página nueva se
  agrega a su grupo en el script. Sin JS se ve todo. Frases completas con "tú": corto no es telegráfico.
- **Formato de artifact:** el archivo empieza por `<title>` y `<style>` (sin `<!doctype>`, `<html>`, `<head>` ni
  `<body>`: el artifact los pone al publicar), colores como tokens con modo claro y oscuro, y funciona a ancho
  de teléfono.
- **La sección "Lo que le falta al CRM"** se actualiza cuando se cierra un ticket que la toca (hoy: 078, el corte, 086, 147,
  144 y 145).
- **En la app:** el CRM sirve `operacion-comercial.html` en `/manual`, detrás del login, y Mi espacio lo enlaza con
  el botón "Manual de uso" (ticket 199). Editar el archivo y desplegar basta: no hay copia.
