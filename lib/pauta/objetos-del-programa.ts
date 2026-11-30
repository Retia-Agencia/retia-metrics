import { eq } from "drizzle-orm";
import { revalidateTag, unstable_cache } from "next/cache";
import { db as dbDeLaApp } from "@/lib/db";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { pautaObjetos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";

/**
 * Techo de desactualización del árbol cacheado: el Hub refresca el árbol durante el render (cada
 * MINUTOS_ENTRE_FOTOS), donde Next no deja invalidar etiquetas; con el mismo ritmo nada queda más viejo que antes.
 */
export const SEGUNDOS_DE_CACHE_DE_PAUTA = 20 * 60;

export interface ObjetoDePautaCacheado {
  id: string;
  idMeta: string;
  nivel: "campana" | "conjunto" | "anuncio";
  padreIdMeta: string | null;
  nombre: string;
  estado: string;
  proposito: "agenda" | "lanzamiento" | "otro" | null;
  cuentaId: string;
  urlTags: string | null;
  eventoOptimizacion: string | null;
}

async function leerObjetosDePauta(db: Db, programId: string): Promise<ObjetoDePautaCacheado[]> {
  const filas = await db.select({
    id: pautaObjetos.id,
    idMeta: pautaObjetos.idMeta,
    nivel: pautaObjetos.nivel,
    padreIdMeta: pautaObjetos.padreIdMeta,
    nombre: pautaObjetos.nombre,
    estado: pautaObjetos.estado,
    proposito: pautaObjetos.proposito,
    cuentaId: pautaObjetos.cuentaId,
    urlTags: pautaObjetos.urlTags,
    eventoOptimizacion: pautaObjetos.eventoOptimizacion,
  }).from(pautaObjetos).where(eq(pautaObjetos.programId, programId));
  return filas;
}

export function objetosDePautaDelPrograma(
  db: Db,
  programId: string,
): Promise<ObjetoDePautaCacheado[]> {
  return unaVezPorSolicitud(db, claveDe("objetosDePautaDelPrograma", programId), () => {
    if (db !== dbDeLaApp) return leerObjetosDePauta(db, programId);
    return unstable_cache(
      () => leerObjetosDePauta(dbDeLaApp, programId),
      ["pauta-objetos", programId],
      { tags: ["pauta-objetos"], revalidate: SEGUNDOS_DE_CACHE_DE_PAUTA },
    )();
  });
}

export function invalidarObjetosDePauta(): void {
  try {
    revalidateTag("pauta-objetos", { expire: 0 });
  } catch (error) {
    // ponytail: si Next no permite invalidar aquí, el techo de desactualización es SEGUNDOS_DE_CACHE_DE_PAUTA (20 min).
    console.warn("[pauta] no se pudo invalidar la caché del árbol", error);
  }
}
