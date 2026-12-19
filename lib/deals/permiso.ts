import { esAdministrador, marcaOnboardingDelPrograma, trabajaLeads, type Rol, type SujetoDeCapacidad } from "@/lib/auth/roles";

/**
 * "¿Este actor puede TRABAJAR este deal?": UNA sola respuesta (ADR 0024, AGENTS.md: si dos
 * lugares responden la misma pregunta, la respuesta vive en un modulo).
 *
 * Puede quien administra (`esAdministrador`: gerente y developer, ADR 0025) o el closer
 * que es el DUEÑO del deal. Un deal sin dueño no lo trabaja un closer: primero lo reclama
 * (ticket 070). Nunca `rol === "..."` a mano, o el developer queda afuera.
 *
 * Es solo el PREDICADO. Cada operacion conserva su mensaje ("sin dueño" y "ajeno" dicen
 * cosas distintas a quien las lee) y sus otras rejas (etapa, anulado).
 */
export interface ActorDeDeal extends SujetoDeCapacidad {
  userId: string;
  rol: Rol;
}

export function puedeTrabajarDeal(actor: ActorDeDeal, deal: { ownerUserId: string | null }): boolean {
  if (esAdministrador(actor.rol)) return true;
  return trabajaLeads(actor) && deal.ownerUserId != null && deal.ownerUserId === actor.userId;
}

/**
 * "¿Este actor puede REGISTRAR un abono en este deal?": UNA sola respuesta, la que usa
 * `registrarAbono` en el servidor y la que consulta la pantalla para ofrecer (o esconder) toda
 * entrada que lleve a registrar plata: «Ganado · registrar pago», «Registrar abono» y el
 * arrastre a Ganado del Kanban.
 *
 * Registrar plata es trabajar el lead (`trabajaLeads`, ADR 0003) Y poder trabajar el deal
 * (`puedeTrabajarDeal`). El gerente administra pero no registra, salvo que opere como closer; el
 * developer lo hace todo (`esAccesoTotal` ya vive en `trabajaLeads`). Es solo el PREDICADO: el
 * anulado, la etapa y los mensajes los conserva cada operación.
 */
export function puedeRegistrarAbono(actor: ActorDeDeal, deal: { ownerUserId: string | null }): boolean {
  return trabajaLeads(actor) && puedeTrabajarDeal(actor, deal);
}

/**
 * "¿Este actor puede REGISTRAR (o anular) una devolución en este deal?" (ticket 242, D-6): quien administra (gerente y
 * developer) y el closer en los deals que puede trabajar, es decir `puedeTrabajarDeal`. NO es `puedeRegistrarAbono`:
 * ese deja fuera al gerente que no opera como closer, y D-6 le da la devolución a quien administra. Si un día se
 * separan, cambia aquí y ni `registrarDevolucion` ni la pantalla se enteran.
 */
export function puedeRegistrarDevolucion(actor: ActorDeDeal, deal: { ownerUserId: string | null }): boolean {
  return puedeTrabajarDeal(actor, deal);
}

/** Quién puede deshacer un hecho humano de un deal (ADR 0117). */
export function puedeDeshacer(
  actor: ActorDeDeal,
  evento: { autorId: string; ownerUserId: string | null; campo?: string; puedeMarcarOnboarding?: boolean },
): boolean {
  if (evento.campo === "onboardedAt") {
    return puedeMarcarOnboarding(actor, evento, evento.puedeMarcarOnboarding ?? false);
  }
  if (esAdministrador(actor.rol) || actor.userId === evento.autorId) return true;
  return trabajaLeads(actor) && evento.ownerUserId === actor.userId;
}

/**
 * "¿Este actor puede MARCAR o DESMARCAR el onboarding de este estudiante?" (ticket 145):
 * UNA sola respuesta, separada de `puedeTrabajarDeal` porque el customer success SOLO
 * puede esto, no trabajar el deal.
 *
 * Puede quien ya puede trabajar el deal (dueño o administrador, `puedeTrabajarDeal`), O
 * quien por su ROL marca el onboarding de todo el programa (`marcaOnboardingDelPrograma`: hoy el
 * `customer_success`) y tiene una membresía ACTIVA en el programa del deal. La membresía la
 * resuelve el llamador contra la base (`tieneMembresiaActiva`) y aquí se decide por CAPACIDAD,
 * nunca con `rol === "customer_success"` a mano (ADR 0025): el closer y el gerente ya pasan por
 * `puedeTrabajarDeal` con su propia reja (dueño/administrador), y el developer entra por la
 * primera rama por administrar.
 *
 * La segunda rama mira el ROL, no la capacidad «Opera como closer» (ADR 0149): un customer success
 * que además opera como closer trabaja sus deals por la primera rama y sigue marcando el onboarding
 * de los students de otros dueños por la segunda. Antes la cortaba `trabajaLeads(actor)` y la
 * capacidad le quitaba lo de su rol.
 *
 * Es solo el PREDICADO: la etapa, el anulado y los demás mensajes los conserva cada
 * operación de onboarding. Se usa ÚNICAMENTE en las dos funciones de onboarding; el cambio
 * de cohorte sigue con `puedeTrabajarDeal`.
 */
export function puedeMarcarOnboarding(
  actor: ActorDeDeal,
  deal: { ownerUserId: string | null },
  tieneMembresiaActiva: boolean,
): boolean {
  if (puedeTrabajarDeal(actor, deal)) return true;
  return marcaOnboardingDelPrograma(actor.rol) && tieneMembresiaActiva;
}

/**
 * "¿Este actor puede DECIDIR un posible duplicado (confirmar o separar)?" (ticket 186, ADR 0075):
 * el dueño del deal abierto del lead, o quien administra (`esAdministrador`: gerente y developer,
 * ADR 0025). Si el lead no tiene deal abierto o su deal no tiene dueño, decide solo quien
 * administra: el closer primero reclama el deal en el Inbox.
 *
 * `duenoDelDealAbierto` es el `ownerUserId` del único deal abierto del lead, o `null` si no hay
 * deal abierto o no tiene dueño. Nunca `rol === "..."` a mano, o el developer queda afuera.
 */
export function puedeDecidirDuplicado(
  actor: { id: string; rol: Rol },
  duenoDelDealAbierto: string | null,
): boolean {
  if (esAdministrador(actor.rol)) return true;
  return duenoDelDealAbierto != null && duenoDelDealAbierto === actor.id;
}
