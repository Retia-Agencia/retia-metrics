import { and, asc, between, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { cuentasPublicitarias, gastoPauta, pautaObjetos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import type { Rango } from "@/lib/queries/dashboard";
import { coberturaDeGastoDeRangos, type CoberturaDeGasto, type PedidoDeGasto } from "@/lib/pauta/cobertura-de-gasto";
import { convertirGasto, type MonedaGasto } from "@/lib/pauta/convertir-gasto";
import { tasasDeRangos, type TasasDelRango } from "@/lib/trm/consultar";
import { rangoUnionPorPrograma } from "@/lib/rangos";
import { aplicarPagina, condicionesDeFiltros, expresionDeOrden, seleccionarDimensiones, totalDeConsulta } from "@/lib/queries/hechos/consultar";
import type { ConsultaAgrupada, ConsultaDeLista, ListaPaginada } from "@/lib/queries/hechos/dimensiones";
import { dimensionesDeDate } from "@/lib/queries/hechos/fechas";

export type DimensionGasto = "dia" | "semana" | "mes" | "moneda" | "objeto_de_pauta" | "cuenta_meta";
export type MedidaGasto = "monto";

/**
 * La cuenta de Meta de un gasto (416): la del objeto de pauta al que está colgado (`pauta_objetos.cuenta_id`). Es la
 * ÚNICA forma de responder "¿de qué cuenta es este gasto?": la usan la tabla de Pauta, «Ver por Cuenta» y el filtro
 * «Ver solo», así las tres dicen lo mismo de cada cuenta. Un gasto cargado a mano (solo `area`) no tiene cuenta: nulo,
 * y la pantalla lo muestra aparte como "Sin cuenta de Meta" para que las cuentas sumen el total.
 */
export const cuentaDelGasto = pautaObjetos.cuentaId;
export const NOMBRE_SIN_CUENTA = "Sin cuenta de Meta";

const dimensiones = {
  ...dimensionesDeDate(gastoPauta.fecha),
  moneda: gastoPauta.moneda,
  objeto_de_pauta: gastoPauta.pautaObjetoId,
  cuenta_meta: cuentaDelGasto,
} as const;

/** El gasto con el objeto de pauta unido: de ahí sale su cuenta. Nunca cambia el número de filas (FK a la llave). */
const conObjeto = eq(pautaObjetos.id, gastoPauta.pautaObjetoId);

export interface FilaGastoNativo {
  gastoId: string;
  dia: string;
  semana: string;
  mes: string;
  moneda: string;
  objeto_de_pauta: string | null;
  cuenta_meta: string | null;
  monto: number;
}

function alcanceNativo(opciones: { programId: string; rango: Rango; filtros?: Partial<Record<DimensionGasto, readonly (string | null)[]>> }) {
  return and(eq(gastoPauta.programId, opciones.programId), between(gastoPauta.fecha, opciones.rango.desde, opciones.rango.hasta), esGastoPaid, condicionesDeFiltros(dimensiones, opciones.filtros));
}

function consultaAgrupada<D extends DimensionGasto>(db: Db, opciones: ConsultaAgrupada<D, D | MedidaGasto>) {
  const agruparPor = opciones.agruparPor.includes("moneda" as D) ? opciones.agruparPor : [...opciones.agruparPor, "moneda" as D];
  const elegidas = seleccionarDimensiones(dimensiones, agruparPor);
  const suma = sql<number>`sum(${gastoPauta.monto})::float8`;
  let consulta = db.select({ ...elegidas, monto: suma }).from(gastoPauta).leftJoin(pautaObjetos, conObjeto).where(alcanceNativo(opciones))
    .groupBy(...agruparPor.map((nombre) => dimensiones[nombre])).$dynamic();
  const orden = expresionDeOrden({ ...dimensiones, monto: suma }, opciones.orden);
  if (orden) consulta = consulta.orderBy(orden);
  return consulta;
}

export async function agrupar<D extends DimensionGasto>(db: Db, opciones: ConsultaAgrupada<D, D | MedidaGasto>) {
  return await aplicarPagina(consultaAgrupada(db, opciones), opciones.pagina);
}

export async function contarGrupos<D extends DimensionGasto>(db: Db, opciones: ConsultaAgrupada<D, D | MedidaGasto>): Promise<number> {
  return totalDeConsulta(db, consultaAgrupada(db, { ...opciones, pagina: undefined }));
}

export async function listar<D extends DimensionGasto = DimensionGasto>(db: Db, opciones: ConsultaDeLista<D, D | MedidaGasto>): Promise<ListaPaginada<FilaGastoNativo>> {
  const construir = () => db.select({ gastoId: gastoPauta.id, ...dimensiones, monto: sql<number>`${gastoPauta.monto}::float8` }).from(gastoPauta).leftJoin(pautaObjetos, conObjeto).where(alcanceNativo(opciones));
  let consulta = construir().$dynamic();
  const orden = expresionDeOrden({ ...dimensiones, monto: gastoPauta.monto }, opciones.orden);
  if (orden) consulta = consulta.orderBy(orden);
  consulta = aplicarPagina(consulta, opciones.pagina);
  const [filas, total] = await Promise.all([consulta, totalDeConsulta(db, construir())]);
  return { filas: filas as FilaGastoNativo[], total };
}

/**
 * El hecho de GASTO convertido (ticket 355, ADR 0115 N1): el gasto de pauta del rango, en una sola
 * moneda, con su cobertura. Una sola función convierte (reusa `convertirGasto`, nunca `monto * tasa`
 * a mano, AGENTS.md) y dice qué días quedan sin TRM y desde/hasta cuándo hay gasto cargado
 * (`coberturaDeGasto`). `cargarRoasDePauta` lo consume en vez de leer `gasto_pauta` por su cuenta,
 * así "cuánto se gastó" vive en un módulo y el ROAS lo importa.
 *
 * El gasto PAID del programa es el que trae `area = 'paid'` o está colgado de un objeto de pauta
 * (ADR 0062): la misma condición que usa `coberturaDeGasto`, para que cobertura y suma no divergan.
 */
export interface FilaGasto {
  fecha: string;
  montoUsd: number;
  /** El `idMeta` del anuncio al que está colgado el gasto, o null si solo trae `area`. */
  idMetaAnuncio: string | null;
}

export interface VistaGasto {
  filas: FilaGasto[];
  totalUsd: number;
  /** Suma USD por `idMeta` de anuncio (los que están colgados de un objeto de pauta). */
  porAnuncio: Map<string, number>;
  /** Suma por cuenta de Meta (`cuentaDelGasto`); la llave `null` es el gasto sin cuenta. Suman `totalUsd`. */
  porCuenta: Map<string | null, number>;
  trmEtiqueta: string | null;
  diasSinTrm: string[];
  cobertura: CoberturaDeGasto;
}

export const esGastoPaid = or(eq(gastoPauta.area, "paid"), isNotNull(gastoPauta.pautaObjetoId));

/** El gasto PAID del rango convertido a `destino`, con la cobertura y la TRM que se usó. */
export async function gastoConvertido(
  db: Db,
  programId: string,
  rango: Rango,
  destino: MonedaGasto = "USD",
): Promise<VistaGasto> {
  return (await gastoConvertidoDeRangos(db, [{ programId, rango }], destino))[0];
}

type GastoCrudo = { fecha: string; monto: string; moneda: string; idMetaAnuncio: string | null; cuentaId: string | null };

/**
 * El gasto convertido de VARIOS pedidos (programa y rango) con una lectura de crudos, una de TRM y dos de cobertura en
 * total (438), y por pedido el armado de siempre. Cada pedido queda en la memoria con las claves de `gastoConvertido`:
 * ROAS y costo por agenda, que todavía piden de a un rango, encuentran su gasto ya leído.
 */
export async function gastoConvertidoDeRangos(
  db: Db,
  pedidos: readonly PedidoDeGasto[],
  destino: MonedaGasto = "USD",
): Promise<VistaGasto[]> {
  const [crudos, tasas, coberturas] = await Promise.all([
    unaVezPorElemento(db, pedidos, (pedido) => claveDe("gastoCrudo", pedido.programId, pedido.rango.desde, pedido.rango.hasta), async (porLeer) => {
      // La lectura de la unión también se recuerda: la unión de un conjunto (las semanas de un periodo) puede ser el rango
      // de otro pedido, y sin esta clave la misma consulta corría dos veces (medido el 8-dic en Pauta del Hub).
      const union = rangoUnionPorPrograma(porLeer);
      const filas = await unaVezPorSolicitud(db, claveDe("gastoCrudoDeLaUnion", union), () => db
        .select({
          programId: gastoPauta.programId,
          fecha: gastoPauta.fecha,
          monto: gastoPauta.monto,
          moneda: gastoPauta.moneda,
          idMetaAnuncio: pautaObjetos.idMeta,
          cuentaId: cuentaDelGasto,
        })
        .from(gastoPauta)
        .leftJoin(pautaObjetos, conObjeto)
        .where(and(esGastoPaid, or(...union.map(({ programId, rango }) =>
          and(eq(gastoPauta.programId, programId), between(gastoPauta.fecha, rango.desde, rango.hasta))))))
        // Un orden fijo: la suma en coma flotante da lo mismo leída por conjunto o sola.
        .orderBy(asc(gastoPauta.fecha), asc(gastoPauta.id)));
      // El mismo predicado de cada pedido, en memoria: su programa y `desde <= fecha <= hasta` (el `between` de siempre).
      return porLeer.map(({ programId, rango }) => filas
        .filter((fila) => fila.programId === programId && rango.desde <= fila.fecha && fila.fecha <= rango.hasta)
        .map(({ fecha, monto, moneda, idMetaAnuncio, cuentaId }): GastoCrudo => ({ fecha, monto, moneda, idMetaAnuncio, cuentaId })));
    }),
    tasasDeRangos(db, pedidos.map((pedido) => pedido.rango)),
    coberturaDeGastoDeRangos(db, pedidos),
  ]);
  return pedidos.map((_, i) => armarGasto(crudos[i], tasas[i], coberturas[i], destino));
}

function armarGasto(crudos: readonly GastoCrudo[], tasas: TasasDelRango, cobertura: CoberturaDeGasto, destino: MonedaGasto): VistaGasto {
  const convertidos = convertirGasto(
    crudos.map((g) => ({ dia: g.fecha, monto: g.monto, moneda: g.moneda })),
    tasas.porDia,
    destino,
  );
  const filas: FilaGasto[] = crudos.map((g, i) => ({
    fecha: g.fecha,
    montoUsd: convertidos.montos[i] ?? 0,
    idMetaAnuncio: g.idMetaAnuncio ?? null,
  }));
  const porAnuncio = new Map<string, number>();
  const porCuenta = new Map<string | null, number>();
  let totalUsd = 0;
  for (const [i, fila] of filas.entries()) {
    totalUsd += fila.montoUsd;
    if (fila.idMetaAnuncio) porAnuncio.set(fila.idMetaAnuncio, (porAnuncio.get(fila.idMetaAnuncio) ?? 0) + fila.montoUsd);
    const cuenta = crudos[i].cuentaId ?? null;
    porCuenta.set(cuenta, (porCuenta.get(cuenta) ?? 0) + fila.montoUsd);
  }
  return { filas, totalUsd, porAnuncio, porCuenta, trmEtiqueta: tasas.etiqueta, diasSinTrm: convertidos.diasSinTrm, cobertura };
}

/** Las cuentas de Meta del programa, por nombre: los renglones de «Por cuenta» y «Ver por Cuenta». Nunca de otro programa. */
export async function cuentasDelPrograma(db: Db, programId: string): Promise<Array<{ id: string; nombre: string }>> {
  return (await cuentasDeProgramas(db, [programId]))[0];
}

/**
 * Las cuentas de VARIOS programas en una lectura (438), una lista por programa en el orden pedido. Cada programa queda en
 * la memoria con la clave de `cuentasDelPrograma`. El orden por nombre es global y el reparto lo conserva.
 */
export async function cuentasDeProgramas(db: Db, programIds: readonly string[]): Promise<Array<Array<{ id: string; nombre: string }>>> {
  return unaVezPorElemento(db, programIds, (programId) => claveDe("cuentasDelPrograma", programId), async (programas) => {
    const filas = await db.select({ programId: cuentasPublicitarias.programId, id: cuentasPublicitarias.id, nombre: cuentasPublicitarias.nombre })
      .from(cuentasPublicitarias).where(inArray(cuentasPublicitarias.programId, programas))
      .orderBy(asc(cuentasPublicitarias.nombre), asc(cuentasPublicitarias.id));
    return programas.map((programId) => filas.filter((fila) => fila.programId === programId).map(({ id, nombre }) => ({ id, nombre })));
  });
}
