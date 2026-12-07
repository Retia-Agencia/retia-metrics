import { eq, inArray } from "drizzle-orm";
import { revalidateTag, unstable_cache } from "next/cache";
import { db as dbDeLaApp } from "@/lib/db";
import { claveDe, unaVezPorElemento, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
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

/** `unstable_cache` necesita el runtime de Next; tests y scripts pueden compartir el cliente de la app. */
export function usaCacheDePauta(db: Db): boolean {
  return Boolean(process.env.NEXT_RUNTIME) && db === dbDeLaApp;
}

const columnasDeObjetoDePauta = {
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
};

async function leerObjetosDePauta(db: Db, programId: string): Promise<ObjetoDePautaCacheado[]> {
  const filas = await db.select(columnasDeObjetoDePauta)
    .from(pautaObjetos)
    .where(eq(pautaObjetos.programId, programId));
  return filas;
}

/** El árbol de un programa, por la caché compartida de Next si aplica. Sin memoria del render: la pone quien llama. */
function leerObjetosDelPrograma(db: Db, programId: string): Promise<ObjetoDePautaCacheado[]> {
  if (!usaCacheDePauta(db)) return leerObjetosDePauta(db, programId);
  return unstable_cache(
    () => leerObjetosDePauta(dbDeLaApp, programId),
    ["pauta-objetos", programId],
    { tags: ["pauta-objetos"], revalidate: SEGUNDOS_DE_CACHE_DE_PAUTA },
  )();
}

export function objetosDePautaDelPrograma(
  db: Db,
  programId: string,
): Promise<ObjetoDePautaCacheado[]> {
  return unaVezPorSolicitud(db, claveDe("objetosDePautaDelPrograma", programId), () => leerObjetosDelPrograma(db, programId));
}

/**
 * El árbol de VARIOS programas. Cada programa queda en la memoria con la clave de `objetosDePautaDelPrograma` (438):
 * quien lo pida suelto, o dentro de otro conjunto, después no relee.
 */
export async function objetosDePautaDeProgramas(
  db: Db,
  programIds: string[],
): Promise<Map<string, ObjetoDePautaCacheado[]>> {
  const unicos = [...new Set(programIds)];
  const arboles = await unaVezPorElemento(db, unicos, (programId) => claveDe("objetosDePautaDelPrograma", programId), async (faltantes) => {
    // Con la caché de Next cada programa ya tiene su entrada, compartida entre solicitudes. Se lee sin memoria: la
    // clave de cada programa ya la tiene este conjunto, y pedirla adentro esperaría a sí misma.
    if (usaCacheDePauta(db)) return Promise.all(faltantes.map((programId) => leerObjetosDelPrograma(db, programId)));

    const filas = await db.select({
      programId: pautaObjetos.programId,
      ...columnasDeObjetoDePauta,
    }).from(pautaObjetos).where(inArray(pautaObjetos.programId, faltantes));
    const porPrograma = new Map(faltantes.map((programId) => [
      programId,
      [] as ObjetoDePautaCacheado[],
    ] as const));
    for (const { programId, ...objeto } of filas) porPrograma.get(programId)?.push(objeto);
    return faltantes.map((programId) => porPrograma.get(programId)!);
  });
  return new Map(unicos.map((programId, i) => [programId, arboles[i]]));
}

export function invalidarObjetosDePauta(): void {
  try {
    revalidateTag("pauta-objetos", { expire: 0 });
  } catch (error) {
    // ponytail: si Next no permite invalidar aquí, el techo de desactualización es SEGUNDOS_DE_CACHE_DE_PAUTA (20 min).
    console.warn("[pauta] no se pudo invalidar la caché del árbol", error);
  }
}
