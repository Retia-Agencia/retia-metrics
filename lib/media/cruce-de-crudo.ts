import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db as dbDeLaApp } from "@/lib/db";
import { crucesDeCrudo, crudos, grabaciones, guiones, tramosOidos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { vigente } from "@/lib/queries/vigente";
import { tramosDe } from "./cola-de-cruces";
import type { Cruce } from "./cruzar-guiones";
import { oyenteDeLaApp, type Oyente } from "./oyente";
import { creadoresVisibles, validar, type ActorDeMedia } from "./piezas";

/** Pedir el cruce de un crudo y leer su propuesta. Confirmar qué se grabó sigue siendo de media, en `grabaciones.ts`. */

export type CruceDeCrudo = {
  crudoId: string;
  estado: (typeof crucesDeCrudo.$inferSelect)["estado"];
  /** Por qué falló, o qué está esperando. */
  motivo: string | null;
  pedidoEn: Date;
  /** Tramos de cinco minutos ya oídos y en total; nulo hasta que se revisa la carpeta. */
  avance: { oidos: number; total: number } | null;
  /** Lo pagado por oír estos videos, aunque se haya pagado en un cruce anterior. */
  costoUsd: number;
  /** `ilegible`: por qué no se pudo oír. `huecos`: segundos donde suena alguien y no salió texto. */
  archivos: { id: string; nombre: string; duracionSeg: number; ilegible: string | null; huecos: [desde: number, hasta: number][] }[];
  propuesta: Cruce | null;
  /** Los guiones que se llevaron después de cruzar: volver a pedirlo los busca sin pagar otra vez. */
  guionesSinCruzar: string[];
};

const idDeCrudo = z.string().uuid("Elige el crudo.");

/** Pone el crudo en la cola. Pedirlo otra vez mientras avanza no hace nada; ya terminado, lo repite con los guiones de ahora. */
export async function pedirCruce(actor: ActorDeMedia, crudoId: string, db: Db = dbDeLaApp, oyente: Oyente | null = oyenteDeLaApp()): Promise<void> {
  const id = validar(idDeCrudo, crudoId);
  const visibles = await creadoresVisibles(actor, db);
  const [crudo] = await db
    .select({ url: crudos.url })
    .from(crudos)
    .innerJoin(grabaciones, eq(grabaciones.id, crudos.grabacionId))
    .where(and(eq(crudos.id, id), inArray(grabaciones.creadorId, visibles.map((creador) => creador.id)), vigente(grabaciones)));
  if (!crudo) throw new ErrorDeApp("No encontramos ese crudo. Recarga la página.", 404);
  if (!oyente) throw new ErrorDeApp("Todavía no hay un servicio que transcriba los crudos.", 503);

  const deNuevo = {
    url: crudo.url, pedidoPor: actor.id, pedidoEn: new Date(), estado: "en_cola" as const, motivo: null, reclamadoEn: null, intentos: 0, archivos: null, propuesta: null, terminadoEn: null,
  };
  await db
    .insert(crucesDeCrudo)
    .values({ crudoId: id, ...deNuevo })
    .onConflictDoUpdate({
      target: crucesDeCrudo.crudoId,
      set: deNuevo,
      setWhere: sql`${crucesDeCrudo.estado} IN ('listo', 'fallo') OR ${crucesDeCrudo.url} <> ${crudo.url}`,
    });
}

/** Los cruces de una grabación, uno por crudo que lo haya pedido. Vacío si no existe o es de un creador que la persona no ve. */
export async function leerCruces(actor: ActorDeMedia, grabacionId: string, db: Db = dbDeLaApp): Promise<CruceDeCrudo[]> {
  const id = validar(z.string().uuid("No encontramos esa grabación."), grabacionId);
  const visibles = await creadoresVisibles(actor, db);
  const filas = await db
    .select({ cruce: crucesDeCrudo })
    .from(crucesDeCrudo)
    // Si corrigieron el link, lo cruzado era de otra carpeta.
    .innerJoin(crudos, and(eq(crudos.id, crucesDeCrudo.crudoId), eq(crudos.url, crucesDeCrudo.url)))
    .innerJoin(grabaciones, eq(grabaciones.id, crudos.grabacionId))
    .where(and(eq(grabaciones.id, id), inArray(grabaciones.creadorId, visibles.map((creador) => creador.id)), vigente(grabaciones)));
  if (filas.length === 0) return [];

  const huellas = [...new Set(filas.flatMap(({ cruce }) => (cruce.archivos ?? []).map((archivo) => archivo.huella)))];
  const [llevados, tramos] = await Promise.all([
    db.select({ id: guiones.id }).from(guiones).where(eq(guiones.grabacionId, id)),
    huellas.length === 0
      ? []
      : db.select({ huella: tramosOidos.huella, huecos: tramosOidos.huecos, huecosPorOir: tramosOidos.huecosPorOir, costoUsd: tramosOidos.costoUsd }).from(tramosOidos).where(inArray(tramosOidos.huella, huellas)),
  ]);
  const actuales = new Set(llevados.map((guion) => guion.id));

  return filas.map(({ cruce }) => {
    const archivos = cruce.archivos ?? [];
    const suyos = tramos.filter((tramo) => archivos.some((archivo) => archivo.huella === tramo.huella));
    const cruzados = new Set(cruce.propuesta?.guiones.map((guion) => guion.guionId));
    return {
      crudoId: cruce.crudoId,
      estado: cruce.estado,
      motivo: cruce.motivo,
      pedidoEn: cruce.pedidoEn,
      avance: cruce.archivos && { oidos: suyos.length, total: tramosDe(archivos).length },
      costoUsd: suyos.reduce((suma, tramo) => suma + Number(tramo.costoUsd), 0),
      archivos: archivos.map(({ id: archivoId, nombre, duracionSeg, ilegible, huella }) => ({
        id: archivoId, nombre, duracionSeg, ilegible, huecos: suyos.filter((tramo) => tramo.huella === huella).flatMap((tramo) => [...tramo.huecos, ...tramo.huecosPorOir]),
      })),
      propuesta: cruce.propuesta && { ...cruce.propuesta, guiones: cruce.propuesta.guiones.filter((guion) => actuales.has(guion.guionId)) },
      guionesSinCruzar: cruce.propuesta ? [...actuales].filter((guion) => !cruzados.has(guion)) : [],
    };
  });
}
