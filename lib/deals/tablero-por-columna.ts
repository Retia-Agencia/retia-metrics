import { destinosDeCorreccion, NOMBRE_DE_ETAPA, type EtapaDeal } from "@/lib/deals/etapas";
import { puedeRegistrarAbono } from "@/lib/deals/permiso";
import type { Rol } from "@/lib/auth/roles";

/**
 * Cuántas tarjetas llegan de una columna de la pantalla Deals por vez: la primera página en el render y cada
 * "más" al bajar. Medido el 9-dic: el tablero entero eran ~2.200 tarjetas y ~2,1 MB de props por programa
 * (solo Registrado tenía 1.144); 40 llenan la primera pantalla de una columna con margen para bajar sin esperar.
 */
export const TARJETAS_POR_PAGINA_DE_COLUMNA = 40;

/** Lo que el servidor decide de cada tarjeta para quien mira; el cliente nunca lo calcula con un rol suyo. */
export interface PermisosDeTarjetas {
  /** Los deals donde quien mira puede registrar un abono (`puedeRegistrarAbono`). */
  dealsQueRegistranAbono: string[];
  /** Las etapas a las que se puede corregir cada deal (`destinosDeCorreccion`). */
  destinosDeCorreccion: Record<string, { etapa: EtapaDeal; nombre: string }[]>;
}

/**
 * Los permisos por tarjeta de una página del tablero, con el actor de la sesión (rol de vista). La usan la
 * página (primeras páginas) y la acción que trae más de una columna: una sola definición.
 */
export function permisosDeTarjetas(
  actor: { userId: string; rol: Rol | null; operaComoCloser: boolean },
  tarjetas: readonly { dealId: string; etapa: EtapaDeal; ownerUserId: string | null }[],
): PermisosDeTarjetas {
  const rol = actor.rol;
  return {
    dealsQueRegistranAbono: rol == null ? [] : tarjetas
      .filter((tarjeta) => puedeRegistrarAbono(
        { userId: actor.userId, rol, operaComoCloser: actor.operaComoCloser },
        { ownerUserId: tarjeta.ownerUserId },
      ))
      .map((tarjeta) => tarjeta.dealId),
    destinosDeCorreccion: Object.fromEntries(tarjetas.map((tarjeta) => [
      tarjeta.dealId,
      destinosDeCorreccion(tarjeta.etapa).map((etapa) => ({ etapa, nombre: NOMBRE_DE_ETAPA[etapa] })),
    ])),
  };
}
