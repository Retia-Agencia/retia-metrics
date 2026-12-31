---
id: 152
etapa: NC2
serves: "ADR 0074; operación comercial: closers nuevos sin pasar por el gerente"
depends: [096, 031]
status: done  # 8-dic: recorrido en dev:local y forjada rechazada en el servidor
---

# 152 — El closer asigna y cambia su propia cuenta de Calendly por programa

**Origen:** desarrollo, 2-oct, antes de meter dos closers nuevos. Decisión en el
[ADR 0074](../../adr/0074-lo-propio-del-closer-lo-edita-el-closer.md).

## Objetivo

En `/perfil`, un closer ve sus membresías activas y, en cada una, escoge su cuenta de Calendly de la lista de la
organización de ese programa (preseleccionada si su correo de login está en la lista), la cambia o la quita.

## Alcance

- **Dentro:** reutilizar `asignarCalendlyDeMembresia` (`lib/catalogo/usuarios.ts`) y el componente
  `components/calendly-membresias.tsx`; una acción nueva en `app/(app)/perfil/acciones.ts` que resuelve las
  membresías **desde la sesión** (`trabajaLeads`) y nunca desde el input. La mutación acepta como actor al dueño
  de la membresía o a quien administra; a un tercero, 403.
- **Fuera:** `closer_id`, rol y membresías (siguen siendo de quien administra, ADR 0074 punto 1).

## Done cuando

- [x] Tests: el dueño asigna y cambia la suya; otro closer recibe 403 con un `membresiaId` ajeno y la base no se
  mueve; una cuenta ya tomada por otro se rechaza (índice); el gerente sigue pudiendo; cada cambio deja
  `change_log`. Evidencia: `aa1b34b`, `tests/acciones-perfil.test.ts`.
- [x] Typecheck, lint, `npm run build` (toca un componente cliente) y los tests del cambio en verde.
  *7-dic: CI de main verde (run 47871844149, 7-dic).*
- [x] Recorrido en local como closer, y la acción mordida forjando la petición con el `membresiaId` de otro.
  *8-dic (reemplazo en `dev:local`, hija de la orquestadora «Operación del closer»): `/perfil` redirige a Mi espacio desde el 172;
  la tarjeta «Cuentas de Calendly por programa» está en `/mi-espacio?programa=comunicarte-local&tab=info` y su acción es
  `asignarMiCalendlyAccion` (`app/(app)/mi-espacio/acciones.ts:125`). **Forjada:** la petición capturada y repetida como
  `mani.closer` con el `membresiaId` de Carlos responde `{"ok":false,"error":"Solo puedes cambiar tu propia cuenta de Calendly."}`
  (con `calendlyEmail` nulo y con uno inventado) y la fila de Carlos no cambia ni deja `change_log`. Quitar la propia cuenta
  escribe `change_log` con desarrollo como actor; pedir la cuenta que ya tiene Carlos responde «Esa cuenta de Calendly ya la tiene otra
  persona del programa.»; el gerente cambia la de Carlos desde Programa con rastro. Asignar y cambiar a una cuenta de la lista no se
  pudo en local (el token de Calendly sembrado es falso: 401 al leer la organización); lo cubren `tests/acciones-perfil.test.ts` y,
  en producción (solo lectura), los 22 cambios de `calendly_email` en `change_log` del 29-sep al 23-nov con la misma mutación,
  todos hechos por developer: ningún closer ha usado todavía su propia tarjeta.*
