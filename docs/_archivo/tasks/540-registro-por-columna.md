---
id: 540
etapa: mcp
serves: "ADR 0119 punto 11 y ADR 0135: cada columna dice si se lee, si se cambia y con qué"
depends: []
status: done  # 10-dic: PR #301 mergeado
---

# 540 · Cada columna tiene su clase, y un guardián que no deja ninguna suelta

## Por qué
Leer todo menos los secretos y cambiar lo directo en lote piden saber, de cada columna, qué es. Hoy eso vive en la cabeza de quien
escribe la acción. El mapa del 10-dic ya clasificó las 789 columnas de las 76 tablas; aquí pasa al código.

## Decisión
- Un registro tipado y exhaustivo sobre el schema de Drizzle: una columna nueva no compila hasta que alguien le pone clase.
- Clases: `directa`, `accion` (dice cuál), `fija` (dice por qué), `secreta`, `sin_uso`. Conteo de partida: 72, 96, 451, 7 y 163 (los 451
  son 442 fijas y 9 de accesos). Conteo final: 72, 99, 448, 7 y 163: tres columnas pasaron de `fija` a `accion` porque una acción
  las escribe a propósito (`deals.handoff_en` por marcar_link_enviado; `lead_contactos.lead_id` y `submissions.lead_id` por separar_contacto).
- `lib/deshacer/registro.ts` ya es exhaustivo para cinco tablas. No se copia: el registro nuevo lo importa para esas.
- Por tabla: de quién es cada fila (`programa`, `equipo`, `dueno`, `propia`, `global`, `developer`). Lo usa el ticket 542.
- `capacidades` publica el registro por tabla, a pedido, para que la respuesta no crezca.

## Secretas
`sources.secreto_webhook`, `integraciones.secretos`, `mcp_tokens.hash`, `mcp_tokens.refresh_hash`, `oauth_codigos.hash`,
`oauth_codigos.code_challenge`, `oauth_refrescos_rotados.hash`. Tampoco los esquemas `vault`, `auth` y `cron`.

## La regla que lo mantiene al día
A `AGENTS.md`, con su guardián: «Un cambio que agrega o modifica una capacidad, tabla, columna o regla actualiza el MCP y
`docs/mcp.md` en el mismo PR.»

## Done cuando
- [x] Quitar una columna del registro rompe el typecheck; agregarla al schema sin clase, también (probado en las dos direcciones).
- [x] Los totales del registro son los del mapa, salvo las tres columnas corregidas, y toda columna `accion` nombra una acción que existe o un ticket abierto.
- [x] Una columna cuyo nombre contiene `secret`, `hash` o `token` sin clase `secreta` pide una razón escrita.
