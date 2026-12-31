# 0148: El gerente que opera como closer trabaja leads en todo su alcance, sin membresía

- **Estado:** aceptado, 7-dic-2026 (desarrollo, "opción A"). Se construye en el ticket 516.
- **Enmienda:** ADR 0084 punto 4 (con la capacidad **y una membresía activa**, la persona es dueño posible).
- **Enmendado por el 0149** (7-dic-2026): la operación se abre por capacidad a cualquier rol; su punto 5 (quien no
  administra necesita membresía) se conserva y lo aplica `operaEnPrograma` (`lib/auth/operacion.ts`).
- **Confirma:** ADR 0003 (las rutas de administración siguen disjuntas), ADR 0025 (el developer no necesita nada), ADR
  0094 (alcance y membresía son conceptos distintos; el alcance limitado se respeta).

## Contexto

Gerencia comercial es gerente, opera como closer (ADR 0084) y tiene membresía en un solo programa. Vendió un cupo de Tactical
Investor por fuera del formulario y, al crear la persona, el CRM respondió "No puedes crear personas en un programa donde
no vendes." (`lib/mutations/personas.ts`). La regla del 0084 exigía membresía activa, y la membresía significa otra cosa:
"está en la rotación del equipo de ese programa" (Calendly, round-robin, setter por defecto, captación, avisos de CS).
Darle una membresía en cada programa solo para que pueda vender lo metería en esa rotación. Desarrollo: "los gerentes deberían
tener acceso a TODO para hacer TODO".

## Decisión

1. **"¿Este usuario trabaja leads en ESTE programa?" tiene una sola regla**, `trabajaLeadsEnPrograma` en
   `lib/auth/roles.ts`: `trabajaLeads(sujeto)` y además (a) membresía activa en el programa, (b) acceso total
   (developer), o (c) `esAdministrador` (el gerente) con el programa dentro de su alcance (vacío = todos; con filas,
   solo esos, ADR 0094). Para un administrador manda el alcance, también si tiene membresía: una membresía fuera de su
   alcance no lo hace dueño posible ahí (sería un deal en un programa que no ve). Vive junto a `trabajaLeads` porque es una pregunta de capacidad, pura, como las demás de
   `roles.ts` (#capacidades-por-rol); recibe la membresía y el alcance ya leídos.
2. **La lectura de base es una sola: `duenosPosibles` / `esDuenoPosible`** (`lib/deals/duenos.ts`). "Puede ser dueño de
   un deal de aquí" y "puede crear una persona aquí" son la misma pregunta, así que `crearPersonaManual` pasa a
   `esDuenoPosible` y desaparece `esCloserValidoEnPrograma`, la copia que solo miraba la membresía. Por esa misma puerta
   cambian el selector de dueño, `editarDeal`, reclamar (Inbox, CSV y MCP), el historial y el Inbox.
3. **El alcance se lee en la misma consulta de usuarios** (left join a `usuarios_programas_alcance`), no con
   `programasDelAlcance` por usuario: la lista se pide en el Inbox y en la ficha del deal, que tienen tope exacto de
   consultas, y una lectura por gerente sería un N+1. Lo que significa el alcance se decide en `trabajaLeadsEnPrograma`.
4. **Mi espacio:** el gerente con la capacidad y sin membresías no ve el mensaje "pídele a tu gerente que te agregue";
   trabaja en los programas que ve (`programasVisibles`). El Calendly y los enlaces de captación siguen saliendo solo de
   sus membresías.
5. **No cambia:** round-robin y Calendly (`lib/calendly/*`), setter por defecto, avisos de CS y atribución de captación
   siguen leyendo `miembros_programa`. Un paid trafficker o cualquier no administrador con `operaComoCloser` sigue
   necesitando membresía. Un gerente sin la capacidad no trabaja leads. Registrar llamadas y abonos no cambia: ya
   decidía con `trabajaLeads` y `puedeTrabajarDeal`, sin membresía.

## Consecuencias

- El gerente con la capacidad aparece como dueño posible en cada programa de su alcance, también en el filtro de dueño de
  esas pantallas. No entra a ninguna rotación automática.
- Un gerente limitado (ADR 0094) sigue sin poder trabajar fuera de sus programas: el mismo límite de lo que ve.
- El filtro "dueño" del MCP (`lib/queries/resolver-filtros.ts`) sigue ofreciendo miembros y quienes ya tienen deals: un
  gerente sin membresía aparece en cuanto tiene un deal, que es cuando el filtro devuelve algo.
