import type { Db } from "@/lib/db/tipos";
import { lunesDe } from "@/lib/dias-habiles";
import { lineasVendidasDelRango, type LineaVendidaDelRango } from "@/lib/queries/dashboard";
import { filtroDeCohortes } from "@/lib/queries/deal-en-ciclo";
import type { FiltroDeSku } from "@/lib/queries/filtros-de-sku";
import { limitesDePagina, type ConsultaAgrupada, type ConsultaDeLista, type Filtros, type ListaPaginada, type Orden } from "@/lib/queries/hechos/dimensiones";

export type DimensionLinea = "dia" | "semana" | "mes" | "dueno" | "cohorte" | FiltroDeSku;
export type MedidaLinea = "cupos" | "lineas" | "vendido";

export interface FilaLinea {
  id_de_la_linea: string;
  id_del_deal: string;
  dia: string;
  semana: string;
  mes: string;
  dueno: string | null;
  cohorte: string;
  nombre_del_sku: string;
  sku: string;
  cupos: number;
  lineas: number;
  vendido: number;
}

const centavos = (valor: number) => Math.round(valor * 100) / 100;

function filaDe(linea: LineaVendidaDelRango): FilaLinea {
  return {
    id_de_la_linea: linea.lineaId, id_del_deal: linea.dealId, dia: linea.dia, semana: lunesDe(linea.dia), mes: `${linea.dia.slice(0, 7)}-01`,
    dueno: linea.ownerUserId, cohorte: linea.cicloId, nombre_del_sku: linea.skuSlug, sku: linea.skuId,
    cupos: linea.cuentaComoCupo ? 1 : 0, lineas: 1, vendido: linea.precio,
  };
}

/**
 * Una fila por línea vendida: las MISMAS que suman Vendido y Cupos del Hub (`lineasVendidasDelRango`, ADR 0159), repartidas aquí
 * por dimensión. La cohorte es la del SKU de la línea, no la del deal; el dueño, el del deal.
 */
async function leer(db: Db, opciones: ConsultaAgrupada<DimensionLinea, string> | ConsultaDeLista<DimensionLinea, string>): Promise<FilaLinea[]> {
  const filtros: Filtros<DimensionLinea> = opciones.filtros ?? {};
  const cohortes = (filtros.cohorte ?? []).filter((id): id is string => id !== null);
  const lineas = await lineasVendidasDelRango({
    programId: opciones.programId,
    rango: opciones.rango,
    cohorteId: cohortes.length > 0 ? filtroDeCohortes(cohortes) : null,
  }, db);
  const nombres = opciones.filtrosDeSku?.nombresDeSku ?? [];
  const skuIds = opciones.filtrosDeSku?.skuIds ?? [];
  const filas = lineas
    .filter((linea) => (nombres.length === 0 || nombres.includes(linea.skuSlug)) && (skuIds.length === 0 || skuIds.includes(linea.skuId)))
    .map(filaDe);
  const pedidos = Object.entries(filtros).filter(([, valores]) => valores && valores.length > 0) as Array<[DimensionLinea, readonly (string | null)[]]>;
  return filas.filter((fila) => pedidos.every(([dimension, valores]) => valores.includes(fila[dimension])));
}

type Valor = string | number | null;

/** El orden de la base: nulos al final en ascendente, al principio en descendente. */
function comparar(a: Valor, b: Valor): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

function ordenar<F extends object>(filas: F[], llaves: readonly string[], orden: Orden<string> | undefined): F[] {
  const pedida = orden?.campo;
  const campos = [...(pedida ? [pedida] : []), ...llaves.filter((llave) => llave !== pedida)];
  return [...filas].sort((a, b) => {
    for (const campo of campos) {
      const resultado = comparar((a as Record<string, Valor>)[campo], (b as Record<string, Valor>)[campo]) * (campo === pedida && orden?.sentido === "desc" ? -1 : 1);
      if (resultado !== 0) return resultado;
    }
    return 0;
  });
}

function pagina<F>(filas: F[], pedida: ConsultaDeLista<DimensionLinea, string>["pagina"] | undefined): F[] {
  if (!pedida) return filas;
  const { limite, offset } = limitesDePagina(pedida);
  return filas.slice(offset, offset + limite);
}

function agrupadas<D extends DimensionLinea>(filas: FilaLinea[], opciones: ConsultaAgrupada<D, string>) {
  const grupos = new Map<string, Record<string, Valor>>();
  for (const fila of filas) {
    const clave = JSON.stringify(opciones.agruparPor.map((dimension) => fila[dimension]));
    const grupo = grupos.get(clave) ?? { ...Object.fromEntries(opciones.agruparPor.map((dimension) => [dimension, fila[dimension]])), cupos: 0, lineas: 0, vendido: 0 };
    grupo.cupos = (grupo.cupos as number) + fila.cupos;
    grupo.lineas = (grupo.lineas as number) + 1;
    grupo.vendido = (grupo.vendido as number) + fila.vendido;
    grupos.set(clave, grupo);
  }
  return ordenar([...grupos.values()].map((grupo) => ({ ...grupo, vendido: centavos(grupo.vendido as number) })), opciones.agruparPor, opciones.orden);
}

export async function agrupar<D extends DimensionLinea>(
  db: Db,
  opciones: ConsultaAgrupada<D, D | MedidaLinea>,
): Promise<Array<Record<D, string | null> & Record<MedidaLinea, number>>> {
  return pagina(agrupadas(await leer(db, opciones), opciones), opciones.pagina) as Array<Record<D, string | null> & Record<MedidaLinea, number>>;
}

export async function contarGrupos<D extends DimensionLinea>(db: Db, opciones: ConsultaAgrupada<D, D | MedidaLinea>): Promise<number> {
  return agrupadas(await leer(db, opciones), opciones).length;
}

export async function listar<D extends DimensionLinea = DimensionLinea>(
  db: Db,
  opciones: ConsultaDeLista<D, D | MedidaLinea>,
): Promise<ListaPaginada<FilaLinea>> {
  const filas = ordenar(await leer(db, opciones), ["dia", "id_de_la_linea"], opciones.orden);
  return { filas: pagina(filas, opciones.pagina), total: filas.length };
}
