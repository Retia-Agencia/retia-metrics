import { and, eq } from "drizzle-orm";
import { creadores, piezas, tiposPieza } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { redesDeLaPieza } from "@/lib/media/redes-de-pieza";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { UTM_MEDIUM_CONTENIDO, UTM_SOURCE_CREADOR } from "./canal";
import { campanaDePieza } from "./campana-de-pieza";
import { destinoDeCaptacion, generarLink } from "./link-de-captacion";

export { campanaDePieza };

/** Sin programa no hay link: el creador no tiene embudo (ADR 0110 punto 2). */
const SIN_PROGRAMA_SIN_LINK =
  "Este creador no tiene programa: su contenido se planea pero no tiene link ni mide ventas. Asígnale un programa para generarlo.";

/** El día va en el link: uno copiado antes de saberlo deja de ser el de la pieza al publicarla. */
const SIN_DIA_SIN_LINK = "El link lleva el día en que sale la pieza. Cópialo desde Inicio el día que la publiques.";

const SIN_RED_SIN_LINK = "Esta pieza no tiene redes. Edítala y elige al menos una.";

/** Lo que el link necesita de una pieza, para quien ya la leyó. */
export interface PiezaConLink {
  programId: string | null;
  /** Vacía solo en un link fijo sin red. */
  redes: readonly { red: string }[];
  codigo: string;
  fechaPublicacion: string | null;
  permanente: boolean;
  parteUtm: string;
  creadorSlug: string;
}

export interface LinkDeRed {
  /** Nula en el link fijo sin red. */
  red: string | null;
  url: string;
}

/**
 * Los links de una pieza de contenido, uno por red (tickets 317 y 588, ADR 0108 y 0166). Salen del MISMO generador que el
 * organico y el closer (`generarLink`), sobre la fuente principal del programa de la pieza.
 * Derivado, nunca guardado (ADR 0024): cambiar la fuente cambia todos los links sin migrar.
 *
 *  - `utm_source` = la red, o `creador` en un link fijo sin red: es lo único que cambia de una red a otra
 *  - `utm_campaign` = `<tipo>_<creador>_<aaaammdd>` (o `<tipo>_<creador>` si es permanente)
 *  - `utm_content` = el codigo opaco de la pieza; solo lo lee el emparejador, con ese medio.
 *
 * Recibe el id, o la pieza vigente ya leída con el día en que se va a publicar como `fechaPublicacion`: así el link que se
 * copia hoy es el mismo que queda al publicarla.
 */
export async function linksDePieza(db: Db, pieza: string | PiezaConLink): Promise<LinkDeRed[]> {
  const fila = typeof pieza === "string" ? await leerPieza(db, pieza) : pieza;
  if (!fila.programId) throw new ErrorDeApp(SIN_PROGRAMA_SIN_LINK, 422);
  if (!fila.permanente && !fila.fechaPublicacion) throw new ErrorDeApp(SIN_DIA_SIN_LINK, 422);
  // Sin esto saldría con `creador`, el origen de un link fijo, y nadie lo notaría.
  if (!fila.permanente && fila.redes.length === 0) throw new ErrorDeApp(SIN_RED_SIN_LINK, 422);
  const destino = await destinoDeCaptacion(db, fila.programId);
  const redes = fila.redes.length > 0 ? fila.redes.map(({ red }) => red) : [null];
  return redes.map((red) => ({
    red,
    url: generarLink(destino.url, {
      source: red ?? UTM_SOURCE_CREADOR,
      medium: UTM_MEDIUM_CONTENIDO,
      campaign: campanaDePieza(fila),
      content: fila.codigo,
    }),
  }));
}

/** Los links, uno por red, o por qué no hay: lo que una pantalla muestra. */
export async function linksOMotivo(db: Db, pieza: PiezaConLink): Promise<{ ok: true; links: LinkDeRed[] } | { ok: false; motivo: string }> {
  try {
    return { ok: true, links: await linksDePieza(db, pieza) };
  } catch (error) {
    if (!(error instanceof ErrorDeApp)) throw error;
    return { ok: false, motivo: error.message };
  }
}

async function leerPieza(db: Db, piezaId: string): Promise<PiezaConLink> {
  const [fila] = await db
    .select({
      programId: piezas.programId,
      redes: redesDeLaPieza,
      codigo: piezas.codigo,
      fechaPublicacion: piezas.fechaPublicacion,
      permanente: piezas.permanente,
      anuladoEn: piezas.anuladoEn,
      parteUtm: tiposPieza.parteUtm,
      creadorSlug: creadores.slug,
    })
    .from(piezas)
    .innerJoin(creadores, eq(creadores.id, piezas.creadorId))
    .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
    // Incluye las anuladas para poder decir "esta anulada" en vez de "no existe".
    .where(and(eq(piezas.id, piezaId), incluyendoAnulados(piezas)));
  if (!fila) throw new ErrorDeApp("No existe la pieza.", 404);
  if (fila.anuladoEn) throw new ErrorDeApp("La pieza está anulada: no tiene link.", 422);
  return fila;
}
