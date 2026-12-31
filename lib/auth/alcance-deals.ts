import type { Session } from "next-auth";
import { leeOperacion, veCedula, veTodosLosDuenos, type Rol, type SujetoDeCapacidad } from "./roles";
import { rolDeVista } from "./vista";

/**
 * El alcance operativo de las listas de deals (ADR 0075), imposible de omitir. `sinCedula` viaja aquí para que la búsqueda
 * de toda lista que ya lo recibe deje de casar por documento (`veCedula`) sin que cada una lo pregunte.
 */
export type AlcanceDeals = ({ tipo: "todos" } | { tipo: "dueno"; userId: string }) & { sinCedula?: true };

export function alcanceDeDealsDeRol(rol: Rol | null, userId: string): AlcanceDeals {
  return {
    ...(veTodosLosDuenos(rol) ? { tipo: "todos" as const } : { tipo: "dueno" as const, userId }),
    ...(veCedula(rol) ? {} : { sinCedula: true as const }),
  };
}

export async function alcanceDeDeals(session: Session): Promise<AlcanceDeals> {
  const rol = await rolDeVista(session);
  return alcanceDeDealsDeRol(rol, session.user.id);
}

/** La ficha sin dueño se puede abrir para reclamarla; la de otra persona, no. */
export function dealVisiblePara(alcance: AlcanceDeals, ownerUserId: string | null): boolean {
  return alcance.tipo === "todos" || ownerUserId == null || ownerUserId === alcance.userId;
}

/**
 * **¿Esta persona abre la ficha de ESTE deal?** LA respuesta, por deal y no por sesión (ADR 0154): lee la
 * operación (`leeOperacion`) y el deal está en su alcance (ADR 0075). La usa la ficha para dejar entrar y todo
 * enlace a un deal para ofrecerse, así ninguna lista lleva a un 404. El programa se decide aparte.
 */
export function abreFichaDeDeal(
  actor: SujetoDeCapacidad & { userId: string },
  deal: { ownerUserId: string | null },
): boolean {
  return leeOperacion(actor) && dealVisiblePara(alcanceDeDealsDeRol(actor.rol ?? null, actor.userId), deal.ownerUserId);
}

export function llamadaVisiblePara(
  alcance: AlcanceDeals,
  llamada: { ownerUserId: string | null; closerUserId: string | null },
): boolean {
  return (
    alcance.tipo === "todos" ||
    llamada.ownerUserId === alcance.userId ||
    llamada.closerUserId === alcance.userId
  );
}
