# 0144 — Reja central de alcance en las acciones del MCP

- **Estado:** aceptada · 1-dic-2026 (Mani, ticket 386, PR #115).

## Contexto

`preparar_accion` y `confirmar_cambio` ubicaban el deal y le dejaban a cada acción decidir si el actor
podía tocarlo (`puedeTrabajarDeal` dentro de cada función de `lib/deals`). Que una acción respetara
"solo mis deals" dependía de que su función lo revisara; la matriz del 21-nov lo marcaba "sin fuente
verificada" en 12 de las 14 acciones. Una acción nueva que olvidara la revisión dejaba a un closer
operar el deal de otro.

## Decisión

1. **La visibilidad del deal se revisa una vez, en el centro.** Para toda acción cuyo objetivo es un deal
   (sin `ubicar`), `preparar_accion` rechaza la fila si `dealVisiblePara(alcance, dueño)` es falso, con la
   misma razón que un deal inexistente ("No existe ese deal"): el MCP no revela que el deal existe.
2. **`confirmar_cambio` la repite con el dueño actual**, dentro de la transacción y con la fila bloqueada:
   si gerencia reasignó el deal entre la vista previa y el sí, la fila se rechaza.
3. **Lo que se revisa en el centro es la visibilidad, no el trabajo.** Un deal sin dueño es visible (así
   se puede reclamar); "un deal sin dueño no se trabaja" sigue en cada función de `lib/deals`.
4. **En el MCP el alcance sale del rol del contexto, nunca de la sesión de Next.** `alcanceDeDealsDeRol(rol,
   userId)` es pura; `alcanceDeDeals(session)` la usa para la app. Las funciones que leen cookies o headers
   (`rolDeVista`, `alcanceDeDeals`) no se llaman desde `lib/mcp`: allí no hay request de Next y fallan con
   "`cookies` was called outside a request scope". `contexto.rol` ya es el rol efectivo, con la vista aplicada.

## Consecuencias

- Toda acción nueva hereda la reja sin escribir nada. `tests/mcp-acciones-alcance.test.ts` recorre `ACCIONES`
  y prueba cada acción de deal contra el deal de otro closer; el `ejemplo` de cada acción usa
  `00000000-0000-4000-8000-000000000000` como deal.
- Un closer ajeno recibe "No existe ese deal" en vez del mensaje propio de la acción ("Solo el dueño…").
- Las lecturas `buscar`, `tablero_de_deals` y `ficha_de_deal` calculan el alcance con
  `alcanceDeDealsDeRol(contexto.rol, ...)` (474). `tests/mcp-guardian.test.ts` falla si un archivo de `lib/mcp/`
  nombra `rolDeVista`, `alcanceDeDeals` o `next/headers`.
