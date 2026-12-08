import { programaDeLaFichaPorSlug, programaVisiblePorSlug, type ProgramaVisible } from "@/lib/auth/alcance";
import { programaOperativoPorSlug, programasOperativos, type ActorDeOperacion } from "@/lib/auth/operacion";
import { ErrorDeApp } from "@/lib/errors";
import { abreOperacionMcp, type ContextoMcp } from "./tipos";

export async function programaVisible(contexto: ContextoMcp, slug: string) {
  const programa = await programaVisiblePorSlug(
    contexto.session.user.id,
    contexto.rol,
    slug,
    contexto.db,
  );
  if (!programa) throw new ErrorDeApp("No existe ese programa", 404);
  return programa;
}

/** El programa de la pestaña Programa (`programaDeLaFichaPorSlug`): el visible y, para quien administra, también el inactivo (ADR 0150). */
export async function programaDeLaFichaMcp(contexto: ContextoMcp, slug: string): Promise<ProgramaVisible> {
  const programa = await programaDeLaFichaPorSlug(contexto.session.user.id, contexto.rol, slug, contexto.db);
  if (!programa) throw new ErrorDeApp("No existe ese programa", 404);
  return programa;
}

function actorDeOperacion(contexto: ContextoMcp): ActorDeOperacion {
  return { userId: contexto.session.user.id, rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser };
}

/**
 * El programa de una herramienta o acción de operación (ADR 0149): `programaOperativoPorSlug`, el
 * mismo resolvedor de las pantallas, acciones y CSV. Fuera de él responde 404 como un slug ajeno.
 */
export async function programaOperativoMcp(contexto: ContextoMcp, slug: string): Promise<ProgramaVisible> {
  const programa = await programaOperativoPorSlug(contexto.db, actorDeOperacion(contexto), slug);
  if (!programa) throw new ErrorDeApp("No existe ese programa", 404);
  return programa;
}

/** Los programas operativos de la conexión, para lo que recorre todos (Buscar en el CRM). */
export function programasOperativosMcp(contexto: ContextoMcp): Promise<ProgramaVisible[]> {
  return programasOperativos(contexto.db, actorDeOperacion(contexto));
}

/**
 * Para lo que abre también quien NO opera (opciones de filtros del tablero, la ficha básica del lead
 * del customer success): quien abre la operación pide el programa operativo; los demás, el visible.
 */
export function programaOperativoOVisible(contexto: ContextoMcp, slug: string): Promise<ProgramaVisible> {
  return abreOperacionMcp(contexto) ? programaOperativoMcp(contexto, slug) : programaVisible(contexto, slug);
}
