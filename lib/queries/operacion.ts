import type { Session } from "next-auth";
import type { Db } from "@/lib/db/tipos";
import type { Rol } from "@/lib/auth/roles";
import { abreOperacion, marcaOnboardingDelPrograma, abreArchivosDelLead, veCedula, veDetalleTecnico, veSoloLoBasicoDelLead } from "@/lib/auth/roles";
import { actorOperativo, alcanceDeInbox } from "@/lib/auth/contexto-operativo";
import { abreFichaDeDeal, alcanceDeDeals } from "@/lib/auth/alcance-deals";
import { fichaDeLead, fichaSinDetalleDeCitas, type DealDeOtroCloser } from "@/lib/queries/ficha-lead";
import { fichaDeDeal, type FichaDeDeal } from "@/lib/queries/ficha-deal";
import { ETIQUETA_CAMPO } from "@/lib/deshacer/legible";
import { opcionesDeTablero, parsearFiltros, primerasPaginasDelTablero, vistaDelTablero } from "@/lib/queries/kanban";
import { inboxDelPrograma, perdidosEnCalendly } from "@/lib/queries/inbox";
import { seccionesSinDueno } from "@/lib/queries/inbox-sin-dueno";

/** La persona sin su documento para quien no lo ve: el dato no sale del servidor, y su ausencia no se confunde con «falta». */
function sinCedulaSiNoLaVe<T extends { cedula?: string | null }>(persona: T, rol: Rol | null): T {
  return veCedula(rol) ? persona : { ...persona, cedula: undefined };
}

/** Los pagos sin su comprobante para quien no abre archivos, con la misma regla de ausencia que la cédula. */
export function sinComprobanteSiNoLoAbre<T extends { comprobanteUrl?: string | null; comprobanteArchivoId?: string | null }>(pagos: T[], rol: Rol | null): T[] {
  return abreArchivosDelLead(rol) ? pagos : pagos.map((pago) => ({ ...pago, comprobanteUrl: undefined, comprobanteArchivoId: undefined }));
}

/** El comprobante también quedó escrito en la bitácora del deal: su valor anterior y el nuevo son el mismo enlace. */
function logSinComprobantes(log: FichaDeDeal["log"]): FichaDeDeal["log"] {
  const esComprobante = (etiqueta: string | undefined) => etiqueta === ETIQUETA_CAMPO.comprobanteUrl;
  return log.flatMap((evento): FichaDeDeal["log"] => {
    const deshacer = evento.deshacer && { ...evento.deshacer, cambios: evento.deshacer.cambios.filter((cambio) => !esComprobante(cambio.etiqueta)) };
    if (evento.tipo === "etapa") return [{ ...evento, deshacer }];
    const campos = evento.campos.filter((campo) => !esComprobante(campo.etiqueta));
    return campos.length === 0 && !evento.titulo ? [] : [{ ...evento, deshacer, campos }];
  });
}

function fichaDeDealParaRol(ficha: FichaDeDeal, rol: Rol | null): FichaDeDeal {
  const conPersona = { ...ficha, lead: sinCedulaSiNoLaVe(ficha.lead, rol) };
  if (abreArchivosDelLead(rol)) return conPersona;
  return {
    ...conPersona,
    // `eventoCreacion` solo sirve para anular el abono, y repite su comprobante.
    abonos: sinComprobanteSiNoLoAbre(ficha.abonos, rol).map((abono) => ({ ...abono, eventoCreacion: null })),
    log: logSinComprobantes(ficha.log),
  };
}

/**
 * La ficha de una persona con lo que su rol ve. Para quien opera con alcance de dueño, el deal de otro closer sale de
 * `ficha.deals` y queda en `dealsDeOtros` con su etapa y su dueño, sin sus compras ni sus abonos (`dealsAjenos`): el
 * detalle sigue en el alcance del dueño (decisión 2 del 561). Quien ve el programa entero por su rol (Customer Success)
 * no pierde nada por sumar «Opera como closer» (ADR 0154). `dealsQueAbre` es lo que pide todo enlace a un deal.
 * `duenosVigentes` son los dueños de todos los deals vigentes, para la reja de la cédula, que no depende de esta proyección.
 */
export async function fichaDeLeadParaActor(
  db: Db,
  programId: string,
  leadId: string,
  sujeto: { userId: string; rol: Rol | null; operaComoCloser: boolean },
) {
  const completa = await fichaDeLead(db, programId, leadId);
  if (!completa) return null;
  const basico = veSoloLoBasicoDelLead(sujeto);
  const ficha = basico ? fichaSinDetalleDeCitas(completa) : completa;
  const dealsQueAbre = new Set(ficha.deals.filter((deal) => abreFichaDeDeal(sujeto, { ownerUserId: deal.ownerId })).map((deal) => deal.id));
  const duenosVigentes = ficha.deals.filter((deal) => !deal.anulado).map((deal) => ({ ownerUserId: deal.ownerId }));
  const ocultaAjenos = abreOperacion(sujeto) && !marcaOnboardingDelPrograma(sujeto.rol);
  const dealsAjenos = new Set(ocultaAjenos ? ficha.deals.filter((deal) => !dealsQueAbre.has(deal.id)).map((deal) => deal.id) : []);
  const dealsDeOtros: DealDeOtroCloser[] = ficha.deals
    .filter((deal) => dealsAjenos.has(deal.id) && !deal.anulado)
    .map((deal) => ({ etapa: deal.etapa, dueno: deal.ownerNombre }));
  return {
    ficha: {
      ...sinCedulaSiNoLaVe(ficha, sujeto.rol),
      deals: ficha.deals.filter((deal) => !dealsAjenos.has(deal.id)),
      compras: ficha.compras.filter((compra) => !dealsAjenos.has(compra.dealId)),
    },
    basico,
    dealsQueAbre,
    dealsAjenos,
    dealsDeOtros,
    duenosVigentes,
  };
}

export async function fichaDeDealVisible(
  db: Db,
  programId: string,
  dealId: string,
  session: Session,
  rol: Rol | null,
) {
  const actor = actorOperativo(session, rol);
  if (!actor) return null;
  const ficha = await fichaDeDeal(db, programId, dealId, veDetalleTecnico(rol), actor);
  if (!ficha) return null;
  // El rol llega del llamador (rolDeVista en la app, contexto.rol en el MCP): aquí no se leen cookies (ADR 0119 punto 8).
  return abreFichaDeDeal(actor, { ownerUserId: ficha.owner?.id ?? null }) ? { ficha: fichaDeDealParaRol(ficha, rol), actor } : null;
}

/**
 * La pantalla Deals: la primera página de cada columna con las cifras de la columna entera
 * (`primerasPaginasDelTablero`); el resto de una columna llega al bajar, por `masTarjetasDeColumnaAccion`.
 */
export async function tableroDeDealsParaActor(
  db: Db,
  programId: string,
  session: Session,
  busqueda: Record<string, string | string[] | undefined>,
  vistaRecordada: string | null = null,
) {
  const alcance = await alcanceDeDeals(session);
  const vista = vistaDelTablero(busqueda, vistaRecordada);
  const filtros = { ...parsearFiltros(busqueda), vista };
  const [tablero, opciones] = await Promise.all([
    primerasPaginasDelTablero(db, programId, alcance, filtros),
    opcionesDeTablero(db, programId),
  ]);
  return { alcance, vista, filtros, tablero, opciones };
}

export async function bandejaParaActor(
  db: Db,
  programId: string,
  session: Session,
  rol: Rol | null,
) {
  const actor = actorOperativo(session, rol);
  if (!actor) return null;
  const alcance = alcanceDeInbox(session, rol);
  const [inbox, perdidos, secciones] = await Promise.all([
    inboxDelPrograma(db, programId, alcance, undefined, undefined, actor),
    perdidosEnCalendly(db, programId),
    seccionesSinDueno(db, programId),
  ]);
  return { actor, alcance, inbox, perdidos, secciones };
}
