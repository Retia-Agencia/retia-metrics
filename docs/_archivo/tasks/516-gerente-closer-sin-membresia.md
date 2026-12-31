---
id: 516
etapa: roles
serves: "decisión de desarrollo del 7-dic (opción A) · ADR 0148 · restricciones gerente-y-closer-disjuntos, capacidades-por-rol y definición única"
depends: []
status: done  # 9-dic (decisión de desarrollo): crear la persona de Tactical queda como operación de gerencia comercial, fuera del ticket
---

# 516 · El gerente que opera como closer trabaja en todo su alcance, sin membresía

## Por qué

Gerencia comercial (gerente, opera como closer, membresía en un solo programa) vendió un cupo de Tactical Investor por fuera del
formulario y el CRM le respondió "No puedes crear personas en un programa donde no vendes." Desarrollo, 7-dic: los gerentes
deben poder hacer todo. La membresía sigue siendo la rotación del equipo (Calendly, setter, captación), no el permiso.

## Qué se hace

1. `trabajaLeadsEnPrograma` en `lib/auth/roles.ts`: la regla única (ADR 0148 punto 1).
2. `duenosPosibles` la aplica, con el alcance leído en la misma consulta de usuarios; `crearPersonaManual` pregunta a
   `esDuenoPosible` y se borra `esCloserValidoEnPrograma`.
3. Mi espacio no le muestra el mensaje A-04 al gerente con la capacidad y sin membresías.
4. ADR 0148, nota en el 0084 y párrafo de `docs/agents/restricciones.md#gerente-y-closer-disjuntos`.

## Done cuando

- [x] Un gerente con `operaComoCloser` crea una persona y un deal en un programa de su alcance donde no tiene membresía,
  y aparece en el selector de dueño de ese programa (test de `duenosPosibles` y de `crearPersonaManual`).
  *7-dic: `tests/personas.test.ts` y `tests/ficha-deal-mutaciones.test.ts`.*
- [x] Un gerente con alcance limitado no puede fuera de él; un gerente sin la capacidad y un paid trafficker con la
  capacidad sin membresía tampoco.
  *7-dic: mismos tests: sin capacidad o fuera del alcance no.*
- [x] Calendly, round-robin, setter por defecto y captación no cambian.
  *7-dic: el PR #163 no toca Calendly ni round-robin.*
- [x] **9-dic (decisión de desarrollo): crear la persona de Tactical queda como operación de gerencia comercial, fuera del ticket.** Gerencia comercial crea la persona de Tactical Investor en producción.
  *8-dic (noche), lectura de producción: gerencia comercial no es dueño de ningún deal de Tactical (sus deals son de Comunicate con
  Confianza, el último del 3-nov); las personas creadas a mano en Tactical el 7-dic son de closer A. Tiene
  «Opera como closer» y membresía activa en Tactical. Mensaje para gerencia comercial en el handoff (entrada «Students, roles y configuración»). 9-dic: desarrollo ya le mandó el mensaje; espera su respuesta.*
