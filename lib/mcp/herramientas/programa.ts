import { z } from "zod";
import {
  programaDeLaFichaPorSlug,
  programasInactivosParaAdministrar,
  programasVisibles,
  programaVisiblePorSlug,
  type ProgramaVisible,
} from "@/lib/auth/alcance";
import { programaOperativoPorSlug, programasOperativos, type ActorDeOperacion } from "@/lib/auth/operacion";
import { ErrorDeApp } from "@/lib/errors";
import { buscarEnCatalogo } from "@/lib/queries/resolver-filtros";
import { abreOperacionMcp, type ContextoMcp } from "./tipos";

/** Anota en la bitácora el programa que resolvió la llamada (ticket 529); si resuelve otro distinto, no atribuye ninguno. */
function anotarPrograma<P extends ProgramaVisible>(contexto: ContextoMcp, programa: P): P {
  const anotacion = contexto.anotacion;
  if (anotacion) {
    if (anotacion.programId === null) anotacion.programId = programa.id;
    else if (anotacion.programId !== programa.id) anotacion.ambiguo = true;
  }
  return programa;
}

/** Lo que dice todo parámetro `programa`: una sola frase para las tres puertas (visible, ficha y operativo). */
export const DESCRIPCION_DEL_PROGRAMA = "Nombre o slug del programa, como lo devuelve programas_visibles.";

/** El parámetro `programa` de toda herramienta que lo pide. */
export const campoPrograma = z.string().min(1).max(100).describe(DESCRIPCION_DEL_PROGRAMA);

/** Una puerta: cómo se pide un programa por slug y qué programas se ven por ella. Ninguna lista sale de otra puerta. */
interface PuertaDePrograma {
  porSlug(slug: string): Promise<ProgramaVisible | null>;
  lista(): Promise<readonly { slug: string; nombre: string }[]>;
}

/**
 * El programa que pidió la persona, por slug exacto o, si no, por nombre (sin mayúsculas ni tildes) entre los programas de
 * ESTA puerta. La lista solo se lee cuando el slug no resuelve. Si no hay uno solo, la respuesta nombra lo que esa persona ve
 * por esa puerta: un programa ajeno y uno que no existe responden igual.
 */
async function resolverPrograma(contexto: ContextoMcp, pedido: string, puerta: PuertaDePrograma): Promise<ProgramaVisible> {
  const exacto = await puerta.porSlug(pedido);
  if (exacto) return anotarPrograma(contexto, exacto);
  const lista = await puerta.lista();
  const hallado = buscarEnCatalogo(pedido, lista.map((programa) => ({ id: programa.slug, nombre: programa.nombre })));
  if (hallado.tipo === "uno") {
    const resuelto = await puerta.porSlug(hallado.opcion.id);
    if (resuelto) return anotarPrograma(contexto, resuelto);
  }
  if (hallado.tipo === "ambiguo") {
    throw new ErrorDeApp(
      `«${pedido}» corresponde a más de un programa: ${hallado.candidatos.map((c) => `${c.nombre} (${c.id})`).join(", ")}. Usa el slug.`,
      422,
      "programa_ambiguo",
    );
  }
  const visibles = lista.map((programa) => `${programa.nombre} (${programa.slug})`).join(", ");
  throw new ErrorDeApp(
    `No existe ese programa. ${visibles ? `Programas que puedes consultar: ${visibles}.` : "No tienes programas para consultar."}`,
    404,
    "programa",
  );
}

export function programaVisible(contexto: ContextoMcp, pedido: string): Promise<ProgramaVisible> {
  const { id: userId } = contexto.session.user;
  return resolverPrograma(contexto, pedido, {
    porSlug: (slug) => programaVisiblePorSlug(userId, contexto.rol, slug, contexto.db),
    lista: () => programasVisibles(userId, contexto.rol, contexto.db),
  });
}

/** El programa de la pestaña Programa (`programaDeLaFichaPorSlug`): el visible y, para quien administra, también el inactivo. */
export function programaDeLaFichaMcp(contexto: ContextoMcp, pedido: string): Promise<ProgramaVisible> {
  const { id: userId } = contexto.session.user;
  return resolverPrograma(contexto, pedido, {
    porSlug: (slug) => programaDeLaFichaPorSlug(userId, contexto.rol, slug, contexto.db),
    lista: async () => [
      ...(await programasVisibles(userId, contexto.rol, contexto.db)),
      ...(await programasInactivosParaAdministrar(userId, contexto.rol, contexto.db)),
    ],
  });
}

function actorDeOperacion(contexto: ContextoMcp): ActorDeOperacion {
  return { userId: contexto.session.user.id, rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser };
}

/**
 * El programa de una herramienta o acción de operación (ADR 0149): `programaOperativoPorSlug`, el
 * mismo resolvedor de las pantallas, acciones y CSV. Fuera de él responde 404 como un slug ajeno.
 */
export function programaOperativoMcp(contexto: ContextoMcp, pedido: string): Promise<ProgramaVisible> {
  return resolverPrograma(contexto, pedido, {
    porSlug: (slug) => programaOperativoPorSlug(contexto.db, actorDeOperacion(contexto), slug),
    lista: () => programasOperativos(contexto.db, actorDeOperacion(contexto)),
  });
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
