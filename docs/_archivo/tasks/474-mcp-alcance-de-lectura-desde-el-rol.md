---
id: 474
etapa: mcp
serves: "ADR 0144 · ADR 0075 (alcance de deals) · ADR 0129"
depends: [386]
status: done
---

# 474 — Las lecturas del MCP calculan el alcance desde el rol, no desde cookies

> Hallado al cerrar el 386 (1-dic, PR #115). Desarrollo: atacarlo en la próxima sesión de MCP, junto con lo que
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

## Avance

- **7-dic:** `buscar` y `tablero_de_deals` usan `alcanceDeDealsDeRol(contexto.rol, ...)`. El barrido encontró un
  tercer caso: `ficha_de_deal` pasaba por `fichaDeDealVisible` (`lib/queries/operacion.ts`), que también llamaba
  `alcanceDeDeals(session)`; ahora usa `alcanceDeDealsDeRol(rol, session.user.id)` con el `rol` que ya recibe (la app pasa `rolDeVista(session)`: `app/(app)/p/[programa]/deals/[id]/page.tsx:58` → `lib/deals/ficha/cargar-datos.ts:10`; el MCP, `contexto.rol`). El guardián solo mira `lib/mcp/`; este caso lo cubre el test.
- **El caso real** no era la suplantación (la sesión suplantada ya trae rol closer y no lee cookies) sino un developer
  con sesión real: `rolDeVista` entra a `cookies()` y revienta fuera de una request, con cualquier vista. Test dueño en
  `tests/mcp-operacion.test.ts`: un developer con vista `closer` no ve el deal ajeno en `buscar`, `tablero_de_deals` ni
  `ficha_de_deal`; sin vista los ve. Guardián en `tests/mcp-guardian.test.ts`.
- CI del PR #167 en verde: `done`.

## Done cuando

- [x] Las dos lecturas usan el rol del contexto.
- [x] Test del developer con vista en verde y guardián en verde (CI del PR).
- [x] Deuda de ADR 0144 y de `docs/mcp.md` §7 borrada; tracker y `status:` iguales.
