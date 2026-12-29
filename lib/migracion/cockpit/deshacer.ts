import { and, eq, inArray, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { creadores as moldeCreadores } from "@/lib/catalogo/creadores";
import {
  calificaciones,
  candidatos,
  changeLog,
  colecciones,
  coleccionesVideos,
  descartes,
  guionesLimpios,
  referentes,
  referentesSugeridos,
  tandas,
  tematicas,
  transcripciones,
  trasladoCockpit,
  videosGrabados,
  videosReferentes,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esViolacionForanea } from "@/lib/db/errores";
import { ErrorDeApp } from "@/lib/errors";
import { BLOQUES, HUELLA_DE_REUTILIZADOS, type Bloque } from "./tipos";

/**
 * La reversa del traslado del cockpit (ticket 322; molde de `migracion:deshacer`): borra lo que
 * trajo el traslado, reconocido por su huella (`traslado_cockpit`), y nada mas. Lo que alguien
 * creo despues en el CRM no esta en la huella y no se toca.
 *
 * - Se niega, sin borrar nada, si algo creado DESPUES apunta a lo trasladado (la FK `restrict`
 *   de la base lo dice) o si un creador trasladado ya se uso: ahi es historia del negocio.
 * - Las puentes y los videos de coleccion caen con su padre (`on delete cascade`).
 * - Con bloque solo se borra, y solo se revisa, lo de ese bloque.
 * - Se niega si el CRM ya trabajó sobre lo trasladado (`USO_EN_EL_CRM`): borrar ahí perdería ese trabajo.
 * - Corre dentro de la transaccion del llamador, que la deshace en el ensayo.
 */

/** Del hijo al padre: el orden en que las FK dejan borrar. */
const ORDEN: { nombre: string; tabla: PgTable; id: PgColumn }[] = [
  { nombre: "calificaciones", tabla: calificaciones, id: calificaciones.id },
  { nombre: "descartes", tabla: descartes, id: descartes.id },
  { nombre: "candidatos", tabla: candidatos, id: candidatos.id },
  { nombre: "videos_grabados", tabla: videosGrabados, id: videosGrabados.id },
  { nombre: "videos_referentes", tabla: videosReferentes, id: videosReferentes.id },
  { nombre: "colecciones", tabla: colecciones, id: colecciones.id },
  { nombre: "guiones_limpios", tabla: guionesLimpios, id: guionesLimpios.id },
  { nombre: "transcripciones", tabla: transcripciones, id: transcripciones.id },
  { nombre: "tandas", tabla: tandas, id: tandas.id },
  { nombre: "referentes_sugeridos", tabla: referentesSugeridos, id: referentesSugeridos.id },
  { nombre: "referentes", tabla: referentes, id: referentes.id },
  { nombre: "tematicas", tabla: tematicas, id: tematicas.id },
];

export type ResultadoReversaCockpit =
  | { estado: "deshecho"; borrado: Record<string, number> }
  | { estado: "negado"; motivo: string };

class Negado extends Error {}

/**
 * Une la fila con su huella solo si se tocó después: la huella lleva la fecha de la última escritura del traslado, y una fecha
 * posterior en la fila es del CRM. Cada lectura nombra su tabla (ADR 0026).
 */
const tocadaDespues = (nombre: string, id: PgColumn, fecha: PgColumn) =>
  and(eq(trasladoCockpit.tabla, nombre), eq(trasladoCockpit.filaId, id), sql`${fecha} > ${trasladoCockpit.createdAt}`);

/** Trabajo del CRM sobre tandas y transcripciones trasladadas, que ninguna FK frena. */
async function usoDeTranscribir(tx: Db): Promise<string | null> {
  const [suelta] = await tx
    .select({ id: transcripciones.id })
    .from(transcripciones)
    .innerJoin(trasladoCockpit, and(eq(trasladoCockpit.tabla, "tandas"), eq(trasladoCockpit.filaId, transcripciones.tandaId)))
    .where(
      sql`not exists (select 1 from ${trasladoCockpit} h where h.tabla = 'transcripciones' and h.fila_id = ${transcripciones}.id)`,
    )
    .limit(1);
  if (suelta) return "una tanda trasladada ya tiene videos pegados en el CRM";
  const [retrabajada] = await tx
    .select({ id: transcripciones.id })
    .from(transcripciones)
    .innerJoin(trasladoCockpit, tocadaDespues("transcripciones", transcripciones.id, transcripciones.procesadaEn))
    .limit(1);
  return retrabajada ? "una transcripción trasladada se volvió a procesar en el CRM" : null;
}

/** Trabajo del CRM sobre creadores, colecciones, guiones limpios y fichas trasladados. */
async function usoDeColecciones(tx: Db): Promise<string | null> {
  const [cambiada] = await tx
    .select({ id: colecciones.id })
    .from(colecciones)
    .innerJoin(trasladoCockpit, tocadaDespues("colecciones", colecciones.id, colecciones.updatedAt))
    .limit(1);
  if (cambiada) return "una colección trasladada ya se cambió en el CRM";
  const [agregado] = await tx
    .select({ id: trasladoCockpit.id })
    .from(coleccionesVideos)
    .innerJoin(trasladoCockpit, and(eq(trasladoCockpit.tabla, "colecciones"), eq(trasladoCockpit.filaId, coleccionesVideos.coleccionId)))
    .where(
      sql`not exists (select 1 from ${trasladoCockpit} h where h.tabla = 'colecciones_videos'
        and h.ref_cockpit = ${trasladoCockpit}.ref_cockpit || ':' || ${coleccionesVideos.red} || ':' || ${coleccionesVideos.externalId})`,
    )
    .limit(1);
  if (agregado) return "una colección trasladada ya tiene videos agregados en el CRM";
  const [relimpiado] = await tx
    .select({ id: guionesLimpios.id })
    .from(guionesLimpios)
    .innerJoin(trasladoCockpit, tocadaDespues("guiones_limpios", guionesLimpios.id, guionesLimpios.updatedAt))
    .limit(1);
  if (relimpiado) return "un guion limpio trasladado ya se cambió en el CRM";
  const [actualizada] = await tx
    .select({ id: videosReferentes.id })
    .from(videosReferentes)
    .innerJoin(trasladoCockpit, tocadaDespues("videos_referentes", videosReferentes.id, videosReferentes.traidoEn))
    .limit(1);
  if (actualizada) return "la ficha de un video trasladado ya se actualizó en el CRM";
  const [editado] = await tx
    .select({ id: changeLog.id })
    .from(changeLog)
    .innerJoin(trasladoCockpit, and(eq(trasladoCockpit.tabla, "creadores"), eq(trasladoCockpit.filaId, changeLog.registroId)))
    .where(and(eq(changeLog.tabla, "creadores"), sql`${changeLog.detectadoEn} > ${trasladoCockpit.createdAt}`))
    .limit(1);
  if (editado) return "un creador trasladado ya se editó en el CRM";
  // Al borrar su creador, un guion limpio del CRM quedaría sin él y sin aviso (`on delete set null`).
  const [ajeno] = await tx
    .select({ id: guionesLimpios.id })
    .from(guionesLimpios)
    .innerJoin(trasladoCockpit, and(eq(trasladoCockpit.tabla, "creadores"), eq(trasladoCockpit.filaId, guionesLimpios.creadorId)))
    .where(sql`not exists (select 1 from ${trasladoCockpit} h where h.tabla = 'guiones_limpios' and h.fila_id = ${guionesLimpios}.id)`)
    .limit(1);
  return ajeno ? "un creador trasladado ya tiene guiones limpios del CRM" : null;
}

const USO_EN_EL_CRM: Record<Bloque, (tx: Db) => Promise<string | null>> = {
  transcribir: usoDeTranscribir,
  colecciones: usoDeColecciones,
};

export async function deshacerCockpit(tx: Db, actorId: string, bloque?: Bloque): Promise<ResultadoReversaCockpit> {
  for (const revisar of bloque ? [USO_EN_EL_CRM[bloque]] : Object.values(USO_EN_EL_CRM)) {
    const uso = await revisar(tx);
    if (uso) return { estado: "negado", motivo: uso };
  }
  const delBloque: string[] | null = bloque ? Object.values(BLOQUES[bloque]) : null;
  const pasos = delBloque ? ORDEN.filter((p) => delBloque.includes(p.nombre)) : ORDEN;
  const borrado: Record<string, number> = {};
  const huella = await tx.select().from(trasladoCockpit);
  const idsDe = (tabla: string) => huella.filter((h) => h.tabla === tabla).map((h) => h.filaId);

  try {
    for (const paso of pasos) {
      const ids = idsDe(paso.nombre);
      borrado[paso.nombre] = 0;
      for (let i = 0; i < ids.length; i += 1000) {
        const lote = ids.slice(i, i + 1000);
        const quitadas = await tx.delete(paso.tabla).where(inArray(paso.id, lote)).returning();
        borrado[paso.nombre] += quitadas.length;
      }
    }

    // Los creadores salen por el molde: si ya se usaron (una pieza, un candidato nuevo), se niega.
    const molde = moldeCreadores(tx);
    const conCreadores = !delBloque || delBloque.includes("creadores");
    if (conCreadores) borrado.creadores = 0;
    for (const id of conCreadores ? idsDe("creadores") : []) {
      if (!(await molde.leer(id))) continue; // ya lo borraron en el CRM
      const r = await molde.borrarSiNoSeUso(actorId, id);
      if (!r.borrado) throw new Negado(`un creador trasladado ya tiene ${r.referencias} referencia(s) nuevas`);
      borrado.creadores += 1;
    }

    const deLaHuella = delBloque && conCreadores ? [...delBloque, HUELLA_DE_REUTILIZADOS] : delBloque;
    await tx.delete(trasladoCockpit).where(deLaHuella ? inArray(trasladoCockpit.tabla, deLaHuella) : sql`true`);
  } catch (e) {
    if (e instanceof Negado) return { estado: "negado", motivo: e.message };
    // El molde de creadores convierte la violación de la FK en un `ErrorDeApp`.
    if (esViolacionForanea(e) || e instanceof ErrorDeApp) {
      return { estado: "negado", motivo: "algo creado despues del traslado apunta a lo trasladado" };
    }
    throw e;
  }
  return { estado: "deshecho", borrado };
}

/** Cuantas filas del traslado hay hoy, por tabla (para comparar contra el cockpit). */
export async function conteoDeLaHuella(tx: Db): Promise<Record<string, number>> {
  const filas = await tx
    .select({ tabla: trasladoCockpit.tabla, n: sql<number>`count(*)::int` })
    .from(trasladoCockpit)
    .groupBy(trasladoCockpit.tabla);
  return Object.fromEntries(filas.map((f) => [f.tabla, f.n]));
}

