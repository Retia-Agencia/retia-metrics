---
id: 562
etapa: mcp
serves: "AGENTS.md «Definición única» y ADR 0119: lo que toda herramienta y acción necesita vive una vez en el centro del MCP, y un guardián que recorre el registro obliga a la próxima a heredarlo"
depends: [556]
status: done  # 14-dic: #330 (bc5ab3f4) y remates #332 (a9c2bb7b), repetido en producción
pedido_por: "desarrollo, 14-dic: «Me interesa mucho que la expansión del MCP sea flexible y fácil de mantener»"
usuarios: "quien agregue o cambie una herramienta o acción del MCP; de paso, todos los roles"
pantalla: "ninguna; centro del MCP (lib/mcp) y sus guardianes"
medida_de_uso: "los guardianes nuevos fallan al menos una vez en un PR que agrega o cambia una herramienta, y el re-barrido final no encuentra hallazgos de estas clases"
---

# 562 · Cimientos del MCP: lo que toda herramienta y acción hereda

Cerca de un tercio de los hallazgos del barrido son la misma falla repetida: cada herramienta o acción resuelve por su cuenta algo
que debería venir del centro, y la que se olvidó falla. Aquí se resuelve una vez, en el centro, y cada pieza lleva un guardián que
recorre `HERRAMIENTAS` o `ACCIONES`. Así una herramienta nueva no puede nacer con la falla. Los demás tickets se apoyan en esto.
Reproducciones en [`02-hallazgos.md`](../auditoria-2026-12-14-mcp/02-hallazgos.md).

**Errores y negaciones** (`lib/mcp/herramientas/acciones.ts`, `lib/mcp/servidor.ts`)
1. **Un mapa de errores en español** para toda entrada inválida (H-ACD-6, H-ACM-7, H-ACC-11, H-OPE-13). `errorDeArgumentos` y el
   validador de herramientas nombran el campo, el formato y un ejemplo, en vez del texto de zod, y no pegan el esquema entero.
2. **La negación dice por qué y qué sí hay** (H-CLO-10, H-ROL-7, H-MET-23, H-CLO-9, H-HEC-11, H-OPE-12). Un mensaje para «tu rol no
   la tiene» y otro para «Ver como». El de rol lista lo que el rol sí tiene, sacado del registro filtrado por `puede()`, sin textos a
   mano por herramienta. La bitácora guarda la vista de rol (decisión 10 del 561).

**Lecturas** (`lib/mcp/herramientas/periodo.ts` y las salidas)
3. **Un solo parser de periodo** para toda herramienta que lo acepta: atajos, `AAAA-MM` y `custom` con sus dos fechas obligatorias
   (H-OPE-2, H-CLO-4, H-OPE-7).
4. **Una sola paginación:** `tamano_de_pagina` con el mismo rango y `total` contado antes de paginar (H-MET-13, H-ROL-9, H-OPE-6).
5. **`filtros_aplicados` se deriva de la entrada ya resuelta**, no se escribe a mano en cada salida (hoy en cuatro: `salidas/hechos.ts`,
   `metrica.ts`, `operacion.ts`, `resumen.ts`). Todo filtro que recorta el total aparece, y uno acotado por el alcance lo dice
   (H-OPE-5, H-CLO-3). El 557 lo extiende a «qué filtros aplica cada bloque».
6. **La salida se tipa desde su esquema** (`z.infer`): una proyección por rol que devuelve null donde el esquema no lo admite es un
   error de typecheck, no un «Error interno» en producción (la clase de H-ROL-1).

**Acciones** (`lib/mcp/acciones/tipos.ts`, `lotes.ts`, `resumen.ts`)
7. **`llaveDeRepetido` obligatoria** en el tipo de toda acción, con la clave del registro que cambia, más las claves que no se repiten
   entre filas de un lote, como un comprobante (H-ACD-2, H-ACM-4). Hoy es opcional y solo una acción la declara.
8. **El centro describe el dinero:** si `antes` y `despues` traen valor, saldo o comisión, el centro lo nombra con su moneda, como ya hace
   con la etapa (H-ACM-5, H-ACM-9, H-ACM-16). Los requisitos se muestran solo si no se cumplen (H-ACD-7). `efecto_externo` lleva al lado
   la descripción de qué hace afuera (H-ACD-15, H-ACD-20), en un campo nuevo para no romper clientes (`docs/mcp.md` §5).
9. **Visibilidad derivada de una sola puerta:** `capacidades`, `definiciones_de_metricas`, los prompts y las opciones solo ofrecen lo que
   el rol puede usar, con la misma función de permiso que la ejecuta. Una acción no aparece si su función de `lib/` siempre le
   rechaza al rol (H-ACM-12). Un prompt declara también las métricas que pide, no solo las herramientas (H-HEC-6b, H-ROL-5, H-ROL-6).

**Guardianes nuevos** (los que hacen que esto aguante):
10. Por cada herramienta: una entrada inválida responde en español, sin esquema; `periodo: custom` sin fechas falla igual en todas; lo
    que lista acepta `tamano_de_pagina`.
11. Por cada acción: declara su llave; un lote con la llave repetida se rechaza; todo monto en `antes` o `despues` lleva moneda.
12. Por cada rol: nada de lo que `capacidades` o un prompt le ofrece responde «no disponible para tu rol».

## Done cuando
- [x] Los guardianes 10 a 12 existen, recorren el registro completo y fallan si se quita la pieza que protegen: `tests/mcp-guardian.test.ts`
      (errores sin esquema en toda herramienta y acción, también en campos de unión; periodo, página y `filtros_aplicados`; llave de repetido,
      dinero con moneda y `que_hace_afuera`; visibilidad por rol). CI verde en #330 y #332.
- [x] `docs/mcp.md` §5 (recetas) dice que una herramienta o acción nueva recibe todo esto sin escribirlo, y qué debe declarar (#330).
- [x] Las reproducciones de los hallazgos citados responden bien en producción (14-dic, por rol y con «Ver como»): errores en español sin
      esquema, negaciones que listan lo del rol, `custom` sin fechas igual en toda herramienta, `AAAA-MM` y `tamano_de_pagina`, total real
      más allá de la última página, `filtros_aplicados` con `acotado_al_alcance`, lote repetido rechazado, dinero con moneda en la vista
      previa, requisitos medidos aunque bloquee el actor, cero «Error interno». El texto de Calendly 401/403 queda probado en CI; en
      producción no hubo una conexión rota con que repetirlo.
