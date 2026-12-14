import { and, eq } from "drizzle-orm";
import { sinTildes } from "@/lib/busqueda-sin-tildes";
import { inArray } from "drizzle-orm";
import { cohorts, miembrosPrograma, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { duenosConDealsDelPrograma, type OpcionCatalogo } from "@/lib/queries/kanban";
import { opcionesDeFiltrosDeSku } from "@/lib/queries/filtros-de-sku";
import { hoyEnBogota } from "@/lib/format";
import { HECHOS_CONSULTABLES, type HechoConsultable } from "@/lib/queries/hechos/registro";

export interface FiltroAplicado {
  campo: string;
  id: string | null;
  nombre: string;
  origen: "pedido" | "por_defecto";
  como_quitarlo?: string;
}

/**
 * Un valor por id exacto, nombre exacto sin tildes o parte única del nombre; ambiguo o inexistente falla con las
 * opciones (ADR 0119 punto 16). `campo` es el nombre del filtro: es la causa que queda en la bitácora cuando no se resuelve.
 */
export function resolverCatalogo(valor: string, opciones: readonly OpcionCatalogo[], tipo: string, programa: string, campo: string): OpcionCatalogo {
  const porId = opciones.find((opcion) => opcion.id === valor);
  if (porId) return porId;
  const buscado = sinTildes(valor.trim());
  const exactos = opciones.filter((opcion) => sinTildes(opcion.nombre) === buscado);
  const candidatos = exactos.length > 0 ? exactos : opciones.filter((opcion) => sinTildes(opcion.nombre).includes(buscado));
  if (candidatos.length === 1) return candidatos[0];
  if (candidatos.length > 1) {
    throw new ErrorDeApp(`"${valor}" es ambiguo: ${candidatos.map((c) => `${c.nombre} (${c.id})`).join(", ")}. Usa el id.`, 422, `${campo}_ambiguo`);
  }
  throw new ErrorDeApp(`${tipo} "${valor}" no existe en ${programa}. Opciones: ${opciones.length > 0 ? opciones.map((o) => o.nombre).join(", ") : "ninguna"}.`, 422, campo);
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

/**
 * El closer del filtro del Hub, entre las opciones de SU selector (`closersConCuenta` del periodo): las mismas que ve la
 * pantalla. La etiqueta del selector es la identidad de closer; si no casa, se prueba el nombre de la persona, siempre
 * dentro de esas opciones.
 */
export async function resolverCloserDelHub(db: Db, programId: string, programaNombre: string, valor: string, opciones: readonly { id: string; label: string }[]): Promise<FiltroAplicado> {
  const porEtiqueta = opciones.map((o) => ({ id: o.id, nombre: o.label }));
  const ids = new Set(opciones.map((o) => o.id));
  let elegido: OpcionCatalogo;
  try {
    elegido = resolverCatalogo(valor, porEtiqueta, "closer con actividad en el periodo", programaNombre, "closer");
  } catch (error) {
    const porNombre = (await duenosPosiblesDelPrograma(db, programId)).filter((o) => ids.has(o.id));
    try {
      elegido = resolverCatalogo(valor, porNombre, "closer con actividad en el periodo", programaNombre, "closer");
    } catch {
      throw error;
    }
  }
  return { campo: "closer", id: elegido.id, nombre: elegido.nombre, origen: "pedido" };
}

/** El nombre del SKU (su slug, como `?sku_nombre=` del Hub) por slug o nombre; uno que no existe falla con las opciones. */
export async function resolverNombreDeSku(db: Db, programId: string, programaNombre: string, valor: string): Promise<FiltroAplicado> {
  const { nombres } = await opcionesDeFiltrosDeSku(db, programId);
  const porSlug = nombres.find((n) => n.slug === valor.trim());
  const elegido = porSlug
    ? { id: porSlug.slug, nombre: porSlug.nombre }
    : resolverCatalogo(valor, nombres.map((n) => ({ id: n.slug, nombre: n.nombre })), "SKU", programaNombre, "nombre_del_sku");
  return { campo: "nombre_del_sku", id: elegido.id, nombre: elegido.nombre, origen: "pedido" };
}

/** Un SKU puntual por id o código; uno de otro programa o inexistente falla con las opciones, nunca filtra a cero. */
export async function resolverSku(db: Db, programId: string, programaNombre: string, valor: string): Promise<FiltroAplicado> {
  const { skus } = await opcionesDeFiltrosDeSku(db, programId);
  const elegido = resolverCatalogo(valor, skus.map((s) => ({ id: s.id, nombre: s.codigo })), "SKU", programaNombre, "sku");
  return { campo: "sku", id: elegido.id, nombre: elegido.nombre, origen: "pedido" };
}

/** Una o varias cohortes por nombre o id, separadas por coma. El `id` es el valor de `?cohorte=` que pide ese filtro. */
export async function resolverCohorte(db: Db, programId: string, programaNombre: string, valor: string): Promise<FiltroAplicado> {
  const filas = await db.select({ id: cohorts.id, nombre: cohorts.codigo }).from(cohorts).where(eq(cohorts.programId, programId));
  return elegirCohortes(valor, filas, programaNombre);
}

/** Las cohortes pedidas entre unas opciones ya cargadas (por nombre o id, separadas por coma); «todas» deja `id` en null. */
export function elegirCohortes(valor: string, opciones: readonly OpcionCatalogo[], programaNombre: string): FiltroAplicado {
  const valores = valor.split(",").map((v) => v.trim()).filter(Boolean);
  if (valores.some((v) => sinTildes(v) === "todas")) return { campo: "cohorte", id: null, nombre: "Todas", origen: "pedido" };
  const elegidas = (valores.length > 0 ? valores : [valor]).map((v) => resolverCatalogo(v, opciones, "cohorte", programaNombre, "cohorte"));
  return { campo: "cohorte", id: elegidas.map((e) => e.id).join(","), nombre: elegidas.map((e) => e.nombre).join(" + "), origen: "pedido" };
}

/** Desde cuándo se buscan los valores que existen: toda la historia, no el periodo (un canal sin envíos este mes sí existe). */
const TODA_LA_HISTORIA = "0001-01-01";
const TOPE_DE_VALORES = 1_000;

/**
 * Los valores abiertos de un hecho (canal, campaña, fuente…) por su texto o parte única de él, entre los que el programa
 * tiene en toda su historia: uno que no existe falla con las opciones en vez de filtrar a cero. Una lectura por dimensión.
 * `campo` es el nombre con que la herramienta pide el filtro, si no es el de la dimensión.
 */
export async function resolverValoresDeHecho(
  db: Db, hecho: HechoConsultable, programId: string, programaNombre: string, dimension: string, valores: readonly string[],
  campo = dimension,
): Promise<FiltroAplicado[]> {
  const filas = await HECHOS_CONSULTABLES[hecho].modulo.agrupar(db, {
    programId,
    rango: { desde: TODA_LA_HISTORIA, hasta: hoyEnBogota() },
    agruparPor: [dimension],
    pagina: { numero: 1, tamano: TOPE_DE_VALORES },
  });
  const opciones = filas.flatMap((fila) => typeof fila[dimension] === "string" ? [{ id: fila[dimension] as string, nombre: fila[dimension] as string }] : []);
  return valores.map((valor) => {
    const elegido = resolverCatalogo(valor, opciones, campo, programaNombre, campo);
    return { campo, id: elegido.id, nombre: elegido.nombre, origen: "pedido" as const };
  });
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
