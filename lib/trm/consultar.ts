import { and, asc, desc, gte, lte } from "drizzle-orm";
import { tasasCambio } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { fecha, hoyEnBogota, num } from "@/lib/format";
import { desplazarFecha, fechaBogotaSchema } from "./fecha";

export async function trmDeHoy(
  db: Db,
): Promise<{ pesosPorDolar: number; vigenteDesde: string; cubreHoy: boolean } | null> {
  const hoy = hoyEnBogota();
  const [fila] = await db.select({
    pesosPorDolar: tasasCambio.pesosPorDolar,
    vigenteDesde: tasasCambio.vigenteDesde,
    vigenteHasta: tasasCambio.vigenteHasta,
  }).from(tasasCambio)
    .where(lte(tasasCambio.vigenteDesde, hoy))
    .orderBy(desc(tasasCambio.vigenteDesde))
    .limit(1);
  return fila ? {
    pesosPorDolar: Number(fila.pesosPorDolar),
    vigenteDesde: fila.vigenteDesde,
    cubreHoy: hoy <= fila.vigenteHasta,
  } : null;
}

export interface TasasDelRango {
  porDia: Map<string, number>;
  faltantes: string[];
  etiqueta: string | null;
}

type FilaDeTasa = { vigenteDesde: string; vigenteHasta: string; pesosPorDolar: string };

export async function tasasDelRango(db: Db, desde: string, hasta: string): Promise<TasasDelRango> {
  return (await tasasDeRangos(db, [{ desde, hasta }]))[0];
}

/**
 * La TRM de VARIOS rangos con una sola lectura de `tasas_cambio` (438): la de la unión [menor desde, mayor hasta], y por
 * rango el cálculo de siempre. Da lo mismo que leer cada rango solo: una publicación que no toca el rango no cubre
 * ninguno de sus días, y `vigente_desde` es único, así que el orden de búsqueda no cambia. Cada rango queda en la
 * memoria con la clave de `tasasDelRango`: quien lo pida suelto después no relee.
 */
export async function tasasDeRangos(
  db: Db,
  rangos: ReadonlyArray<{ desde: string; hasta: string }>,
): Promise<TasasDelRango[]> {
  for (const rango of rangos) {
    fechaBogotaSchema.parse(rango.desde);
    fechaBogotaSchema.parse(rango.hasta);
  }
  return unaVezPorElemento(db, rangos, (rango) => claveDe("tasas", rango.desde, rango.hasta), async (porLeer) => {
    const desde = porLeer.reduce((menor, rango) => rango.desde < menor ? rango.desde : menor, porLeer[0].desde);
    const hasta = porLeer.reduce((mayor, rango) => rango.hasta > mayor ? rango.hasta : mayor, porLeer[0].hasta);
    // La lectura de la unión también se recuerda: la unión de un conjunto (las semanas de un periodo) puede ser el rango
    // de otro pedido, y sin esta clave la misma consulta corría dos veces (medido el 8-dic en Pauta del Hub).
    const filas = await unaVezPorSolicitud(db, claveDe("tasasDeLaUnion", desde, hasta), () => db.select({
      vigenteDesde: tasasCambio.vigenteDesde,
      vigenteHasta: tasasCambio.vigenteHasta,
      pesosPorDolar: tasasCambio.pesosPorDolar,
    }).from(tasasCambio).where(and(
      lte(tasasCambio.vigenteDesde, hasta),
      gte(tasasCambio.vigenteHasta, desde),
    )).orderBy(asc(tasasCambio.vigenteDesde)));
    return porLeer.map((rango) => tasasDeFilas(filas, rango.desde, rango.hasta));
  });
}

/** Las tasas de un rango sobre las publicaciones leídas (ordenadas por `vigente_desde`): por día, los días sin TRM y la etiqueta. */
function tasasDeFilas(filas: readonly FilaDeTasa[], desde: string, hasta: string): TasasDelRango {
  const porDia = new Map<string, number>();
  const faltantes: string[] = [];
  const publicacionesUsadas = new Map<string, { valor: number; vigenteDesde: string }>();
  for (let dia = desde; dia <= hasta; dia = desplazarFecha(dia, 1)) {
    const fila = filas.find((candidata) => candidata.vigenteDesde <= dia && dia <= candidata.vigenteHasta);
    if (!fila) {
      faltantes.push(dia);
      continue;
    }
    const valor = Number(fila.pesosPorDolar);
    porDia.set(dia, valor);
    publicacionesUsadas.set(fila.vigenteDesde, { valor, vigenteDesde: fila.vigenteDesde });
  }

  const publicaciones = [...publicacionesUsadas.values()];
  const valores = [...new Set(publicaciones.map((publicacion) => publicacion.valor))];
  let etiqueta: string | null = null;
  if (valores.length === 1) {
    etiqueta = etiquetaUnica(valores[0], publicaciones[0].vigenteDesde);
  } else if (valores.length > 1) {
    etiqueta = `TRM ${num(Math.min(...valores))} a ${num(Math.max(...valores))}`;
  }
  return { porDia, faltantes, etiqueta };
}

function etiquetaUnica(valor: number, vigenteDesde: string): string {
  return `TRM ${num(valor)} (${fecha(vigenteDesde)})`;
}
