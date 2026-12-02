---
id: 474
etapa: mcp
serves: "ADR 0144 · ADR 0075 (alcance de deals) · ADR 0129"
depends: [386]
status: todo
---

# 474 — Las lecturas del MCP calculan el alcance desde el rol, no desde cookies

> Hallado al cerrar el 386 (1-dic, PR #115). Mani: atacarlo en la próxima sesión de MCP, junto con lo que
> sigue del 386.

## Problema

`lib/mcp/herramientas/operacion.ts:55` (`buscar`) y `:225` (`tablero_de_deals`) calculan el alcance con
`alcanceDeDeals(contexto.session)`, que llama `rolDeVista(session)` y lee cookies. En el MCP no hay request
de Next: en las acciones eso rompía con "`cookies` was called outside a request scope" (ver ADR 0144). Ningún
test lo rompe hoy en las lecturas; o `rolDeVista` no llega a leer cookies para ese rol, o el caso del developer
con vista no está cubierto. Sin fuente verificada de cuál de las dos.

## Qué se hace

1. Cambiar las dos llamadas a `alcanceDeDealsDeRol(contexto.rol, contexto.session.user.id)`
   (`lib/auth/alcance-deals.ts`), igual que `preparar_accion` y `confirmar_cambio`.
2. Buscar con `rg "rolDeVista|cookies\(|headers\(" lib/mcp lib/queries` cualquier otra lectura de la request
   alcanzable desde una herramienta, y moverla al contexto.
3. Test dueño: un developer con vista de closer llama `buscar` y `tablero_de_deals` por la ruta MCP real y
   solo ve los deals del closer suplantado (hoy nadie lo atrapa).
4. Guardián barato: `tests/mcp-guardian.test.ts` falla si un archivo de `lib/mcp/` importa `rolDeVista`,
   `alcanceDeDeals`, `cookies` o `headers`.

## Done cuando

- [ ] Las dos lecturas usan el rol del contexto.
- [ ] Test del developer con vista en verde y guardián en verde (CI del PR).
- [ ] Deuda de ADR 0144 y de `docs/mcp.md` §7 borrada; tracker y `status:` iguales.
