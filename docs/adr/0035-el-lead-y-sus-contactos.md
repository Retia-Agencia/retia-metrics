# 0035 — El Lead es una persona dentro de un programa; el correo manda y el teléfono une y marca

**Enmendado por el [0121](./0121-el-lead-nace-con-su-fecha-y-sus-contactos.md) (7-nov): el alta manual escribe su correo y su teléfono en `lead_contactos`.**

**Fecha:** 2026-09-21 · **Reescrito:** 2026-09-27 (el renombre `people` → `leads` ya se aplicó en la
migración 0020) · **Estado:** aceptado

## Decidimos

**1. El Lead es una persona dentro de un programa** (tabla `leads`). La llave es
`(program_id, correo_principal)`, única en la base (ADR 0005). La misma persona en dos programas son
**dos Leads** y no se deduplican entre sí: el programa es frontera (ADR 0043).

**2. Un Lead puede tener varios correos y teléfonos: tabla `lead_contactos`**
`(lead_id, program_id, tipo correo|telefono, valor, submission_id, es_principal, confirmado)`, única
sobre `(program_id, tipo, valor)`. Cada contacto sabe de qué envío llegó, así que *"¿desde cuándo
tenemos este número?"* es una consulta. `program_id` va denormalizado a propósito, para que el índice
único haga cumplir la frontera.

**3. El correo manda. El teléfono UNE Y MARCA; nunca fusiona a ciegas.** Un envío con el mismo correo
es el mismo Lead. Un envío con teléfono igual y correo distinto se suma al Lead existente **marcado
como "unido por teléfono"**. Un gerente resuelve la marca: **separar** (vuelve a ser un Lead propio con
su historial) o **dejar unido** (queda registrado quién lo confirmó). Mientras tanto el deal funciona
normal: la marca es un aviso, no una reja.

**Por qué no fusionar y ya:** fusionar dos personas **no se puede deshacer mirando los datos**. El
error de no fusionar es visible (dos tarjetas parecidas); el de fusionar es invisible y permanente.
Cuando el costo de los dos errores es asimétrico, se elige el reversible. Medido: **37 teléfonos de
Tactical tienen más de un correo** (pareja, socio, el celular de la casa), y el script de la hoja
fusionaba por teléfono.

**El mismo formulario es la misma persona** (23-dic). Quien corrige su correo antes de terminar manda
otra versión del mismo envío (mismo token). Cae en el Lead que ese formulario ya tiene, hereda la marca si la tenía, y lo
último que escribió queda como principal; lo anterior sigue como contacto. Solo reemplaza un principal
que llegó en ese mismo formulario, nunca uno de otro envío o corregido a mano. Un correo que ya es de
otro Lead sigue mandando. Antes se creaba un Lead sin envíos, la base lo rechazaba y el registro se perdía.

**4. El dueño no es del Lead, es del Deal** (ADR 0037).

**Implementado:** `resolverIdentidad` en `lib/ingesta/identidad.ts`, cableada en `ingerirEntradas`.

## Abierto

- Qué hace la app con un Lead marcado que nadie resuelve. Si la lista de posibles duplicados crece
  sin que nadie la mire, falta un recordatorio, no una regla.
- `leads.estado` es texto desde la migración 0020; si se retira en favor de `calificacion` es la
  decisión D4 (`docs/_archivo/plan.md` §7).

## Descartado

**Una entidad "persona" global por encima de los Leads:** resolvería "la misma persona en dos
programas", que nadie pidió resolver. Medido el 21-sep: 5 correos de 4.823 estaban en los dos
programas (ADR 0043). *(Nota del 7-nov: hoy son 49; la decisión no cambia, ADR 0043.)*
