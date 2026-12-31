---
id: 517
etapa: roles
serves: "pedido de customer success A (Customer Success) del 7-dic por WhatsApp · decisión de desarrollo del 7-dic · restricciones programa-como-frontera, ids-opacos, dato-en-su-objeto"
depends: []
status: done  # 7-dic: PR #173 (dbb0befc), migración 0171 aplicada; recorrido local (CS edita con rastro) y en producción (columna y buscador)
---

# 517 · La cédula del lead: se registra en la persona y se ve en el deal y en Students

## Por qué

Customer success A (Customer Success), 7-dic: "Te encargo porfa habilitar una sección de cédula de la persona". Hoy lleva
nombre, correo y cédula de cada student en un Excel aparte porque el CRM no tiene dónde guardar la cédula: `leads` solo
tiene `nombre`, `telefono` y `email_normalizado` (`lib/db/schema.ts:581-589`), y no hay ninguna columna de documento en
el esquema. Desarrollo, 7-dic: se asocia al lead y tiene que ser fácil de ver en la información del deal y en Students.

## Qué se hace

1. **Columna nueva `leads.cedula`** (texto, nula). Vive en el lead, que ya es la persona dentro de un programa: la
   misma persona en dos programas son dos leads y cada uno lleva la suya (#programa-como-frontera). Se guarda
   normalizada: sin espacios, puntos ni guiones; letras en mayúscula (un pasaporte puede llevarlas). No es única ni es
   llave de nada: el dedup sigue siendo el correo (#dedup-obligatorio-por-correo).
2. **Una sola función de escritura** en `lib/leads/` (`fijarCedula` o el nombre que encaje), con rastro en `change_log` (hoy `TABLAS_CON_RASTRO` no incluye `leads`, `lib/crm/rastro.ts:53`: se agrega)
   (actor, valor anterior y nuevo), validación en la frontera (1 a 20 caracteres tras normalizar; vacío = borrar) y
   permiso por capacidad en `lib/auth/roles.ts`, nunca con el literal del rol: puede quien trabaja ese deal
   (`puedeTrabajarDeal`), quien administra, y quien marca onboarding con membresía activa en el programa (el Customer
   Success). La reja vive en el servidor (#rol-en-servidor).
3. **Dónde se ve y se edita:**
   - Ficha del deal, bloque de la persona (`components/deals/ficha/ficha-lead.tsx`): campo "Cédula" junto a correo y
     teléfono, editable en el sitio para quien puede escribirla.
   - Vista del lead (`components/leads/ficha-lead.tsx`), que es la que abre el Customer Success desde Students: el mismo
     campo, editable.
   - Students: columna "Cédula" en la tabla (`app/(app)/p/[programa]/students/page.tsx`, datos de
     `lib/students/cargar-datos.ts`). Vacía se pinta "—".
4. **El buscador la encuentra.** Buscar por cédula (normalizada igual) devuelve la persona, como ya hace con correo y
   teléfono. Es el único lugar donde la cédula puede ir en una query string (#ids-opacos); ninguna otra ruta ni enlace
   la lleva.
5. **MCP:** la ficha de lead y la de deal la devuelven; no se agrega acción MCP para escribirla en este ticket.

**Fuera:** pedirla en el formulario de Typeform o tomarla de la pasarela; exportarla (es el 518); cualquier
validación por país o tipo de documento.

## Decisiones que confirma desarrollo antes de construir

- Un solo campo de texto llamado "Cédula" (sirve para cédula, CE o pasaporte), sin selector de tipo. Si Retia necesita
  distinguir el tipo, se agrega después sin migrar datos.
- Opcional en todas partes: registrar una venta no la exige.

## Done cuando

- Migración aplicada con `db:generate` / `db:migrate` por la sesión principal.
- Customer success A (CS con membresía) escribe y corrige la cédula de un student desde la vista del lead y la ve en la columna de
  Students; un closer la escribe desde la ficha de su deal; un closer ajeno no puede (test de la función de permiso).
- La búsqueda por cédula con puntos ("[n]") encuentra a la persona guardada sin puntos.
- El cambio queda en la bitácora del lead con actor.
- Recorrido en claro, oscuro y 375 px como CS y como closer; lint, typecheck y CI en verde.
