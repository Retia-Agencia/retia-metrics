import { and, eq, inArray } from "drizzle-orm";
import { sinTildes } from "@/lib/busqueda-sin-tildes";
import { abonos, cohorts, cuentasPublicitarias, gastoPauta, miembrosPrograma, pautaObjetos, plataformasPago, sources, users } from "@/lib/db/schema";
import { textoDeLaPautaDelPrograma, UTM_DE_LA_PAUTA, type DimensionDeLaPauta } from "@/lib/atribucion/utm-del-envio";
import { plataformasDelPrograma } from "@/lib/catalogo/plataformas";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { ErrorDeApp } from "@/lib/errors";
import { duenosConDealsDelPrograma, type OpcionCatalogo } from "@/lib/queries/kanban";
import { opcionesDeFiltrosDeSku } from "@/lib/queries/filtros-de-sku";
import { hoyEnBogota } from "@/lib/format";
import { CANAL_SIN_ENVIO } from "@/lib/queries/metricas-filtros";
import { HECHOS_CONSULTABLES, type HechoConsultable } from "@/lib/queries/hechos/registro";

export interface FiltroAplicado {
  campo: string;
  id: string | null;
  nombre: string;
  /** `acotado_al_alcance`: se pidió, pero el alcance del rol manda (un closer pidiendo el dueño de otro). */
  origen: "pedido" | "por_defecto" | "acotado_al_alcance";
  como_quitarlo?: string;
  /** Bloques de la salida que este filtro no restringe (557); ausente, el filtro llega a toda cifra. */
  no_aplica_a?: string[];
  /** Con qué relación se atribuye la cifra al closer filtrado (557, `criterioDeCloser` del registro). */
  criterio_de_closer?: string;
}

/**
 * Un valor por id exacto, nombre exacto sin tildes o parte única del nombre; ambiguo o inexistente falla con las
 * opciones (ADR 0119 punto 16). `campo` es el nombre del filtro: es la causa que queda en la bitácora cuando no se resuelve.
 */
const TOPE_DE_OPCIONES_EN_ERROR = 30;

/** Los nombres sin repetir y hasta un tope, con «y N más»: un catálogo de miles de objetos no cabe en un mensaje de error. */
function nombresParaElError(nombres: readonly string[]): string {
  const unicos = [...new Set(nombres)];
  if (unicos.length === 0) return "ninguna";
  const vistos = unicos.slice(0, TOPE_DE_OPCIONES_EN_ERROR).join(", ");
  return unicos.length > TOPE_DE_OPCIONES_EN_ERROR ? `${vistos} y ${unicos.length - TOPE_DE_OPCIONES_EN_ERROR} más (usa el id si el nombre se repite)` : vistos;
}

export function resolverCatalogo(valor: string, opciones: readonly OpcionCatalogo[], tipo: string, programa: string, campo: string): OpcionCatalogo {
  const porId = opciones.find((opcion) => opcion.id === valor);
  if (porId) return porId;
  const buscado = sinTildes(valor.trim());
  const exactos = opciones.filter((opcion) => sinTildes(opcion.nombre) === buscado);
  const candidatos = exactos.length > 0 ? exactos : opciones.filter((opcion) => sinTildes(opcion.nombre).includes(buscado));
  if (candidatos.length === 1) return candidatos[0];
  if (candidatos.length > 1) {
    throw new ErrorDeApp(`"${valor}" es ambiguo: ${candidatos.slice(0, 10).map((c) => `${c.nombre} (${c.id})`).join(", ")}${candidatos.length > 10 ? ` y ${candidatos.length - 10} más` : ""}. Usa el id.`, 422, `${campo}_ambiguo`);
  }
  throw new ErrorDeApp(`${tipo} "${valor}" no existe en ${programa}. Opciones: ${nombresParaElError(opciones.map((o) => o.nombre))}.`, 422, campo);
}

export async function duenosPosiblesDelPrograma(db: Db, programId: string): Promise<OpcionCatalogo[]> {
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

/** Quien registró algún abono del programa: puede ser gerencia, que no es miembro ni dueña de deals. */
async function registradoresDeAbonos(db: Db, programId: string): Promise<OpcionCatalogo[]> {
  const filas = await db.selectDistinct({ id: users.id, nombre: users.nombre })
    .from(abonos)
    .innerJoin(users, eq(users.id, abonos.registradoPorUserId))
    .where(eq(abonos.programId, programId));
  return filas.map((fila) => ({ id: fila.id, nombre: fila.nombre ?? "Sin nombre" }));
}

/** Las personas entre las que se elige un dueño; `registrado_por` suma a quienes registraron un abono. Una lectura por dimensión. */
async function opcionesDeDueno(db: Db, programId: string, campo: "dueno" | "registrado_por"): Promise<OpcionCatalogo[]> {
  const posibles = await duenosPosiblesDelPrograma(db, programId);
  return campo === "dueno"
    ? posibles
    : [...new Map([...posibles, ...await registradoresDeAbonos(db, programId)].map((o) => [o.id, o])).values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
}

function elegirDueno(valor: string, opciones: readonly OpcionCatalogo[], programaNombre: string, campo: "dueno" | "registrado_por"): FiltroAplicado {
  const elegido = resolverCatalogo(valor, opciones, campo === "dueno" ? "dueño" : "quien registró", programaNombre, campo);
  return { campo, id: elegido.id, nombre: elegido.nombre, origen: "pedido" };
}

/** Una persona por nombre o id entre las del programa. */
export async function resolverDueno(db: Db, programId: string, programaNombre: string, valor: string, campo: "dueno" | "registrado_por" = "dueno"): Promise<FiltroAplicado> {
  return elegirDueno(valor, await opcionesDeDueno(db, programId, campo), programaNombre, campo);
}

/** Varias personas contra UNA lectura de las opciones: el costo no crece con el número de valores. */
export async function resolverDuenos(db: Db, programId: string, programaNombre: string, valores: readonly string[], campo: "dueno" | "registrado_por" = "dueno"): Promise<FiltroAplicado[]> {
  if (valores.length === 0) return [];
  const opciones = await opcionesDeDueno(db, programId, campo);
  return valores.map((valor) => elegirDueno(valor, opciones, programaNombre, campo));
}

/**
 * El closer del filtro del Hub, entre las opciones de SU selector (`closersConCuenta` del periodo): las mismas que ve la
 * pantalla. La etiqueta del selector es la identidad de closer; si no casa, se prueba el nombre de la persona, siempre
 * dentro de esas opciones. Quien no ve ese selector en la app (`verOpciones` false) recibe el error sin la lista: ni los
 * nombres de las opciones ni los de los candidatos ambiguos.
 */
export async function resolverCloserDelHub(db: Db, programId: string, programaNombre: string, valor: string, opciones: readonly { id: string; label: string }[], verOpciones: boolean): Promise<FiltroAplicado> {
  try {
    return await elegirCloserDelHub(db, programId, programaNombre, valor, opciones);
  } catch (error) {
    if (verOpciones || !(error instanceof ErrorDeApp)) throw error;
    throw new ErrorDeApp(`closer "${valor}" no existe en ${programaNombre} o no se distingue; escribe su nombre completo.`, 422, "closer");
  }
}

async function elegirCloserDelHub(db: Db, programId: string, programaNombre: string, valor: string, opciones: readonly { id: string; label: string }[]): Promise<FiltroAplicado> {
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

/**
 * El parámetro `cohorte=` de Students y de la cartera vencida (ids separados por coma, o «todas»). Las opciones son las
 * cohortes del programa, las mismas del selector de Students; una que no existe falla con ellas.
 */
export function cohorteParaStudents(valor: string, cohortes: readonly { id: string; codigo: string }[], programaNombre: string): string {
  return elegirCohortes(valor, cohortes.map((c) => ({ id: c.id, nombre: c.codigo })), programaNombre).id ?? "todas";
}

/** Desde cuándo se buscan los valores que existen: toda la historia, no el periodo (un canal sin envíos este mes sí existe). */
const TODA_LA_HISTORIA = "0001-01-01";
const TOPE_DE_VALORES = 1_000;

type LectorDeOpciones = (db: Db, programId: string) => Promise<OpcionCatalogo[]>;

/** Las dimensiones cuyo valor en la fila es un id: se piden por el nombre que ve la pantalla, no por un uuid. */
const OPCIONES_POR_ID = {
  fuente: async (db, programId) => await db.select({ id: sources.id, nombre: sources.nombre }).from(sources).where(eq(sources.programId, programId)),
  // Las del programa más las de sus abonos: una plataforma ya desvinculada o inactiva sigue en abonos viejos y se puede filtrar.
  plataforma: async (db, programId) => {
    const [delPrograma, delasAbonos] = await Promise.all([
      plataformasDelPrograma(db, programId),
      db.selectDistinct({ id: plataformasPago.id, nombre: plataformasPago.nombre })
        .from(abonos).innerJoin(plataformasPago, eq(plataformasPago.id, abonos.plataformaId)).where(eq(abonos.programId, programId)),
    ]);
    return [...new Map([...delPrograma.map((p) => ({ id: p.id, nombre: String(p.nombre) })), ...delasAbonos].map((o) => [o.id, o])).values()];
  },
  // Solo los objetos con gasto: son los únicos a los que el filtro puede llegar. El catálogo entero (campañas, conjuntos y
  // anuncios sincronizados) es miles de nombres que nunca darían una fila.
  objeto_de_pauta: async (db, programId) => await db.selectDistinct({ id: pautaObjetos.id, nombre: pautaObjetos.nombre })
    .from(gastoPauta).innerJoin(pautaObjetos, eq(pautaObjetos.id, gastoPauta.pautaObjetoId)).where(eq(pautaObjetos.programId, programId)),
  cuenta_meta: async (db, programId) => await db.select({ id: cuentasPublicitarias.id, nombre: cuentasPublicitarias.nombre }).from(cuentasPublicitarias).where(eq(cuentasPublicitarias.programId, programId)),
} satisfies Record<string, LectorDeOpciones>;

export type DimensionPorId = keyof typeof OPCIONES_POR_ID;
export const DIMENSIONES_POR_ID = Object.keys(OPCIONES_POR_ID) as DimensionPorId[];

/** Los nombres de las dimensiones por id que se piden: el mismo catálogo con que se resuelve su filtro. Una lectura por dimensión. */
export async function opcionesDeDimensionesPorId(db: Db, programId: string, dimensiones: readonly DimensionPorId[]): Promise<Partial<Record<DimensionPorId, OpcionCatalogo[]>>> {
  const leidas = await Promise.all(dimensiones.map(async (dimension) => [dimension, await OPCIONES_POR_ID[dimension](db, programId)] as const));
  return Object.fromEntries(leidas);
}

async function opcionesDeValorAbierto(db: Db, hecho: HechoConsultable, programId: string, dimension: string): Promise<OpcionCatalogo[]> {
  const porId = (OPCIONES_POR_ID as Record<string, LectorDeOpciones>)[dimension];
  if (porId) return porId(db, programId);
  const filas = await HECHOS_CONSULTABLES[hecho].modulo.agrupar(db, {
    programId,
    rango: { desde: TODA_LA_HISTORIA, hasta: hoyEnBogota() },
    agruparPor: [dimension],
    pagina: { numero: 1, tamano: TOPE_DE_VALORES },
  });
  return filas.flatMap((fila) => typeof fila[dimension] === "string" ? [{ id: fila[dimension] as string, nombre: fila[dimension] as string }] : []);
}

/**
 * Los valores abiertos de un hecho (canal, campaña, fuente…) por su texto o parte única de él, entre los que el programa
 * tiene en toda su historia: uno que no existe falla con las opciones en vez de filtrar a cero. Una lectura por dimensión.
 * `campo` es el nombre con que la herramienta pide el filtro, si no es el de la dimensión.
 */
export async function resolverValoresDeHecho(
  db: Db, hecho: HechoConsultable, programId: string, programaNombre: string, dimension: string, valores: readonly string[],
  campo = dimension,
): Promise<FiltroAplicado[]> {
  // Los textos de la pauta son miles (más que el tope de la lista de opciones): se buscan directo antes de listar.
  const directos = dimension in UTM_DE_LA_PAUTA
    ? await Promise.all(valores.map((valor) => textoDeLaPautaDelPrograma(db, programId, dimension as DimensionDeLaPauta, valor.trim())))
    : valores.map(() => null);
  if (directos.every((encontrado) => encontrado !== null)) {
    return directos.map((encontrado) => ({ campo, id: encontrado!, nombre: encontrado!, origen: "pedido" as const }));
  }
  const opciones = await opcionesDeValorAbierto(db, hecho, programId, dimension);
  return valores.map((valor, i) => {
    const directo = directos[i];
    if (directo !== null) return { campo, id: directo, nombre: directo, origen: "pedido" as const };
    const elegido = resolverCatalogo(valor, opciones, campo, programaNombre, campo);
    return { campo, id: elegido.id, nombre: elegido.nombre, origen: "pedido" as const };
  });
}

/** «Sin UTM» en la URL y en el MCP: el filtro de canal lo lleva como `null`. */
export const CANAL_SIN_UTM = "__null__";

/** Cómo se lee un canal del filtro (`null` es «Sin UTM»): el nombre de la barra, de las gráficas y de la lista. */
export function nombreDeCanalDelHub(canal: string | null): string {
  if (canal === null) return "Sin UTM";
  return canal === CANAL_SIN_ENVIO ? "Sin envío de origen" : canal;
}

/**
 * Los canales por los que se filtra el Hub: los de los deals del programa en toda su historia, más «Sin UTM» (hubo envío, sin
 * fuente) y «Sin envío de origen» (ningún envío abrió el deal). El `id` es el valor de `canal=`. Una lectura por solicitud: con
 * `?canal=` la página la pide para validar el canal y otra vez para la barra (medido el 17-dic, unos 40 ms cada una).
 */
export function opcionesDeCanalDelHub(db: Db, programId: string): Promise<OpcionCatalogo[]> {
  return unaVezPorSolicitud(db, claveDe("opcionesDeCanalDelHub", programId), async () => {
    const canales = (await opcionesDeValorAbierto(db, "deal", programId, "canal")).filter((opcion) => opcion.id !== CANAL_SIN_ENVIO);
    return [
      ...canales.sort((a, b) => a.nombre.localeCompare(b.nombre)),
      { id: CANAL_SIN_UTM, nombre: nombreDeCanalDelHub(null) },
      { id: CANAL_SIN_ENVIO, nombre: nombreDeCanalDelHub(CANAL_SIN_ENVIO) },
    ];
  });
}

/** Un canal del Hub por id o nombre; uno que no existe falla con las opciones, nunca filtra a cero. */
export async function resolverCanalDelHub(db: Db, programId: string, programaNombre: string, valor: string): Promise<FiltroAplicado> {
  const elegido = resolverCatalogo(valor, await opcionesDeCanalDelHub(db, programId), "canal", programaNombre, "canal");
  return { campo: "canal", id: elegido.id, nombre: elegido.nombre, origen: "pedido" };
}

/**
 * Los valores de una dimensión de enum cerrado (etapa, área, moneda…) contra su lista del código, no contra los datos: una
 * etapa válida sin filas responde 0, una que no existe falla con la lista. Exacto por valor o por etiqueta, sin tildes.
 */
export function resolverValoresCerrados(hecho: HechoConsultable, dimension: string, valores: readonly string[]): FiltroAplicado[] {
  const lista = HECHOS_CONSULTABLES[hecho].valoresDeDimensiones?.[dimension];
  if (!lista) return valores.map((valor) => ({ campo: dimension, id: valor, nombre: valor, origen: "pedido" as const }));
  return valores.map((valor) => {
    const buscado = sinTildes(valor.trim());
    const elegido = lista.find((o) => sinTildes(o.valor) === buscado || sinTildes(o.etiqueta) === buscado);
    if (!elegido) {
      throw new ErrorDeApp(`${dimension} "${valor}" no existe para ${hecho}. Opciones: ${lista.map((o) => o.valor).join(", ")}.`, 422, dimension);
    }
    return { campo: dimension, id: elegido.valor, nombre: elegido.etiqueta, origen: "pedido" as const };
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
