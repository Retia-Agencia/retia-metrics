import { and, eq, gte, inArray, isNotNull, lte, max, min, or } from "drizzle-orm";
import { gastoPauta } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { fecha } from "@/lib/format";
import { sumarDias } from "@/lib/dias-habiles";
import { rangoUnionPorPrograma } from "@/lib/rangos";

export interface CoberturaDeGasto {
  primerDia: string | null;
  ultimoDia: string | null;
  diasSinFila: string[];
}

const esGastoPaid = or(
  eq(gastoPauta.area, "paid"),
  isNotNull(gastoPauta.pautaObjetoId),
);

/** Un programa y un rango: lo que piden juntas las lecturas de gasto por conjunto (438). */
export interface PedidoDeGasto {
  programId: string;
  rango: { desde: string; hasta: string };
}

export async function coberturaDeGasto(
  db: Db,
  programId: string,
  rango: { desde: string; hasta: string },
): Promise<CoberturaDeGasto> {
  return (await coberturaDeGastoDeRangos(db, [{ programId, rango }]))[0];
}

/**
 * La cobertura de VARIOS pedidos con dos lecturas en total (438): los extremos de todos los programas, agrupados por
 * programa, y los días con fila de todos los pedidos, cada programa con la unión de sus rangos. Cada programa y cada
 * pedido quedan en la memoria con la clave de `coberturaDeGasto`, así quien los pida sueltos no relee.
 */
export async function coberturaDeGastoDeRangos(db: Db, pedidos: readonly PedidoDeGasto[]): Promise<CoberturaDeGasto[]> {
  const [extremos, diasConFila] = await Promise.all([
    unaVezPorElemento(db, pedidos.map((pedido) => pedido.programId), (programId) => claveDe("gastoExtremos", programId), async (programas) => {
      const filas = await db.select({ programId: gastoPauta.programId, primerDia: min(gastoPauta.fecha), ultimoDia: max(gastoPauta.fecha) })
        .from(gastoPauta).where(and(inArray(gastoPauta.programId, programas), esGastoPaid)).groupBy(gastoPauta.programId);
      return programas.map((programId) => {
        const fila = filas.find((candidata) => candidata.programId === programId);
        return { primerDia: fila?.primerDia ?? null, ultimoDia: fila?.ultimoDia ?? null };
      });
    }),
    unaVezPorElemento(db, pedidos, (pedido) => claveDe("coberturaDeGasto", pedido.programId, pedido.rango.desde, pedido.rango.hasta), async (porLeer) => {
      // La lectura de la unión también se recuerda: puede ser el rango de otro pedido (medido el 8-dic en Pauta del Hub).
      const union = rangoUnionPorPrograma(porLeer);
      const filas = await unaVezPorSolicitud(db, claveDe("diasConGastoDeLaUnion", union), () => db
        .selectDistinct({ programId: gastoPauta.programId, dia: gastoPauta.fecha }).from(gastoPauta)
        .where(and(esGastoPaid, or(...union.map(({ programId, rango }) =>
          and(eq(gastoPauta.programId, programId), gte(gastoPauta.fecha, rango.desde), lte(gastoPauta.fecha, rango.hasta)))))));
      // El mismo predicado de cada pedido, en memoria: su programa y `desde <= dia <= hasta`.
      return porLeer.map(({ programId, rango }) => filas
        .filter((fila) => fila.programId === programId && rango.desde <= fila.dia && fila.dia <= rango.hasta)
        .map((fila) => fila.dia));
    }),
  ]);
  return pedidos.map((pedido, i) => coberturaDeDias(extremos[i], diasConFila[i], pedido.rango));
}

function coberturaDeDias(
  extremos: { primerDia: string | null; ultimoDia: string | null },
  diasConFila: readonly string[],
  rango: { desde: string; hasta: string },
): CoberturaDeGasto {
  const enRango = new Set(diasConFila);
  const diasSinFila: string[] = [];
  for (let dia = rango.desde; dia <= rango.hasta; dia = sumarDias(dia, 1)) {
    if (!enRango.has(dia)) diasSinFila.push(dia);
  }
  return { primerDia: extremos.primerDia, ultimoDia: extremos.ultimoDia, diasSinFila };
}

/**
 * Un día está cubierto si cae entre el primer y el último gasto cargado Y tiene al menos una fila. Un hueco
 * en medio no es un cero: pudo ser un sync que no corrió (412 F; antes todo lo de en medio pasaba por cubierto
 * y un costo salía "COP 0" sobre días que nadie leyó). Meta no devuelve filas de un día sin entrega, así que una
 * pausa real también cuenta como hueco: el costo de esa ventana queda en "—" con el motivo, nunca en un 0.
 */
export function diaCubierto(dia: string, cobertura: CoberturaDeGasto): boolean {
  return cobertura.primerDia !== null && cobertura.ultimoDia !== null
    && cobertura.primerDia <= dia && dia <= cobertura.ultimoDia
    && !cobertura.diasSinFila.includes(dia);
}

export function motivoDeGasto(cobertura: CoberturaDeGasto): string {
  if (cobertura.primerDia === null) return "Sin gasto de Meta cargado";
  if (cobertura.diasSinFila.some((dia) => dia < cobertura.primerDia!)) {
    return `Gasto de Meta desde el ${fecha(cobertura.primerDia)}`;
  }
  if (cobertura.ultimoDia !== null && cobertura.diasSinFila.some((dia) => dia > cobertura.ultimoDia!)) {
    return `Gasto de Meta hasta el ${fecha(cobertura.ultimoDia)}`;
  }
  const hueco = cobertura.diasSinFila.find((dia) => dia >= cobertura.primerDia! && dia <= (cobertura.ultimoDia ?? dia));
  if (hueco) return `Sin gasto de Meta cargado el ${fecha(hueco)}`;
  return `Gasto de Meta desde el ${fecha(cobertura.primerDia)}`;
}
