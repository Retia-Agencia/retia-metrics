import { and, eq } from "drizzle-orm";
import { sinTildes } from "@/lib/busqueda-sin-tildes";
import { inArray } from "drizzle-orm";
import { cohorts, miembrosPrograma, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { duenosConDealsDelPrograma, type OpcionCatalogo } from "@/lib/queries/kanban";

export interface FiltroAplicado {
  campo: string;
  id: string | null;
  nombre: string;
  origen: "pedido" | "por_defecto";
  como_quitarlo?: string;
}

export type HalladoEnCatalogo =
  | { tipo: "uno"; opcion: OpcionCatalogo }
  | { tipo: "ambiguo"; candidatos: OpcionCatalogo[] }
  | { tipo: "ninguno" };

/**
 * El emparejamiento de un valor pedido con un catálogo: el id exacto, luego el nombre exacto y por último el que lo contiene,
 * sin importar mayúsculas ni tildes. Lo comparten los filtros y el programa de las herramientas del MCP.
 */
export function buscarEnCatalogo(valor: string, opciones: readonly OpcionCatalogo[]): HalladoEnCatalogo {
  const porId = opciones.find((opcion) => opcion.id === valor);
  if (porId) return { tipo: "uno", opcion: porId };
  const buscado = sinTildes(valor.trim());
  const exactos = opciones.filter((opcion) => sinTildes(opcion.nombre) === buscado);
  const candidatos = exactos.length > 0 ? exactos : opciones.filter((opcion) => sinTildes(opcion.nombre).includes(buscado));
  if (candidatos.length === 1) return { tipo: "uno", opcion: candidatos[0] };
  return candidatos.length > 1 ? { tipo: "ambiguo", candidatos } : { tipo: "ninguno" };
}

/** `campo` es el nombre del filtro: es la causa que queda en la bitácora cuando no se resuelve. */
function resolverCatalogo(valor: string, opciones: readonly OpcionCatalogo[], tipo: string, programa: string, campo: string): OpcionCatalogo {
  const hallado = buscarEnCatalogo(valor, opciones);
  if (hallado.tipo === "uno") return hallado.opcion;
  if (hallado.tipo === "ambiguo") {
    throw new ErrorDeApp(`"${valor}" es ambiguo: ${hallado.candidatos.map((c) => `${c.nombre} (${c.id})`).join(", ")}. Usa el id.`, 422, `${campo}_ambiguo`);
  }
  throw new ErrorDeApp(`No hay ningún ${tipo} "${valor}" en ${programa}. Opciones: ${opciones.map((o) => o.nombre).join(", ")}`, 422, campo);
}

async function duenosPosiblesDelPrograma(db: Db, programId: string): Promise<OpcionCatalogo[]> {
  const [miembros, conDeals] = await Promise.all([
    db.selectDistinct({ id: users.id, nombre: users.nombre })
      .from(miembrosPrograma)
      .innerJoin(users, eq(users.id, miembrosPrograma.userId))
      .where(and(eq(miembrosPrograma.programId, programId), eq(miembrosPrograma.activo, true), eq(users.activo, true))),
    duenosConDealsDelPrograma(db, programId),
  ]);
  return [...new Map([...miembros, ...conDeals].map((fila) => [fila.id, {
    id: fila.id,
    nombre: fila.nombre ?? "Sin nombre",
  }])).values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
}

export async function resolverDueno(db: Db, programId: string, programaNombre: string, valor: string): Promise<FiltroAplicado> {
  const elegido = resolverCatalogo(valor, await duenosPosiblesDelPrograma(db, programId), "dueño", programaNombre, "dueno");
  return { campo: "dueno", id: elegido.id, nombre: elegido.nombre, origen: "pedido" };
}

/** Una o varias cohortes por nombre o id, separadas por coma. El `id` es el valor de `?cohorte=` que pide ese filtro. */
export async function resolverCohorte(db: Db, programId: string, programaNombre: string, valor: string): Promise<FiltroAplicado> {
  const valores = valor.split(",").map((v) => v.trim()).filter(Boolean);
  if (valores.some((v) => sinTildes(v) === "todas")) return { campo: "cohorte", id: null, nombre: "Todas", origen: "pedido" };
  const filas = await db.select({ id: cohorts.id, nombre: cohorts.codigo }).from(cohorts).where(eq(cohorts.programId, programId));
  const elegidas = (valores.length > 0 ? valores : [valor]).map((v) => resolverCatalogo(v, filas, "cohorte", programaNombre, "cohorte"));
  return { campo: "cohorte", id: elegidas.map((e) => e.id).join(","), nombre: elegidas.map((e) => e.nombre).join(" + "), origen: "pedido" };
}

export async function nombresDeUsuariosYCohortes(db: Db, userIds: readonly string[], cohorteIds: readonly string[]) {
  const [usuarios, cohortes] = await Promise.all([
    userIds.length ? db.select({ id: users.id, nombre: users.nombre }).from(users).where(inArray(users.id, [...userIds])) : [],
    cohorteIds.length ? db.select({ id: cohorts.id, nombre: cohorts.codigo }).from(cohorts).where(inArray(cohorts.id, [...cohorteIds])) : [],
  ]);
  return {
    usuarios: new Map(usuarios.map((fila) => [fila.id, fila.nombre ?? "Sin nombre"])),
    cohortes: new Map(cohortes.map((fila) => [fila.id, fila.nombre])),
  };
}
