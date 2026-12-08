import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { esAdministrador, type Rol } from "@/lib/auth/roles";
import { cierresDeVentasWhatsapp, programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { moldeDeCatalogo } from "./molde";

/**
 * El cierre de ventas por WhatsApp de cada programa (ticket 509): a qué grupo de ventas manda Juanito el cierre de
 * ayer y si está encendido. Calcado de `reportes-whatsapp.ts`: una fila por programa, el molde deja el rastro y solo
 * quien administra la edita.
 */

/** El unico esquema de la configuracion; crear y editar validan exactamente lo mismo. */
export const esquemaCierreDeVentasWhatsapp = z.object({
  programId: z.string().uuid("Programa inválido."),
  activo: z.boolean(),
  // La misma regla que `reportes_whatsapp.destino`, sin el nulo: este envío no tiene grupo por defecto.
  destino: z.string()
    .trim()
    .regex(/^[0-9-]+@g\.us$/, "El grupo debe ser un id de WhatsApp que termina en @g.us."),
});

export interface EntradaCierreDeVentasWhatsapp {
  activo: boolean;
  destino: string;
}
export type CierreDeVentasWhatsapp = typeof cierresDeVentasWhatsapp.$inferSelect;
type ActorCierre = { id: string; rol: Rol };

export interface CierreDeVentasActivo {
  programId: string;
  programa: string;
  slug: string;
  destino: string;
}

/** Configuraciones que pueden producir un envío: encendidas y de un programa activo. */
export async function cierresDeVentasActivos(db: Db): Promise<CierreDeVentasActivo[]> {
  return db
    .select({
      programId: programs.id,
      programa: programs.nombre,
      slug: programs.slug,
      destino: cierresDeVentasWhatsapp.destino,
    })
    .from(cierresDeVentasWhatsapp)
    .innerJoin(programs, eq(programs.id, cierresDeVentasWhatsapp.programId))
    .where(and(eq(cierresDeVentasWhatsapp.activo, true), eq(programs.activo, true)))
    .orderBy(programs.nombre);
}

function catalogo(db: Db) {
  return moldeDeCatalogo(
    {
      tabla: cierresDeVentasWhatsapp,
      nombreTabla: "cierres_de_ventas_whatsapp",
      esquema: esquemaCierreDeVentasWhatsapp,
      etiqueta: (fila) => `Cierre de ventas por WhatsApp · ${String(fila.programId)}`,
      nombreEntidad: "un cierre de ventas por WhatsApp",
      mensajeDuplicado: "Ese programa ya tiene un cierre de ventas por WhatsApp.",
    },
    db,
  );
}

export async function cierreDeVentasDelPrograma(db: Db, programId: string): Promise<CierreDeVentasWhatsapp | null> {
  return unaVezPorSolicitud(db, claveDe("cierreDeVentasDelPrograma", programId), async () => {
    const [fila] = await db
      .select()
      .from(cierresDeVentasWhatsapp)
      .where(eq(cierresDeVentasWhatsapp.programId, programId));
    return fila ?? null;
  });
}

export async function guardarCierreDeVentas(
  db: Db,
  actor: ActorCierre,
  programId: string,
  input: EntradaCierreDeVentasWhatsapp,
): Promise<CierreDeVentasWhatsapp> {
  if (!esAdministrador(actor.rol)) {
    throw new ErrorDeApp("Solo quien administra configura el cierre de ventas.", 403);
  }
  return normalizando(async () => {
    const datos = esquemaCierreDeVentasWhatsapp.parse({ programId, ...input });
    const actual = await cierreDeVentasDelPrograma(db, programId);
    const guardada = actual
      ? await catalogo(db).editar(actor.id, actual.id, datos)
      : await catalogo(db).crear(actor.id, datos);
    return guardada as CierreDeVentasWhatsapp;
  });
}
