import { and, eq, gte, lte, sql } from "drizzle-orm";
import {
  cuadresPauta,
  cuentasPublicitarias,
  gastoPauta,
  pautaObjetos,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { diasDelRango, sumarDias } from "@/lib/dias-habiles";
import type { TokensMeta } from "@/lib/integraciones";
import { gastoDiarioDeCuenta } from "./meta-api";
import { mensajeSeguroDePauta, type FetchMeta } from "./sincronizar";

// ponytail: una unidad cubre el redondeo diario de Meta sin esconder pérdidas reales.
const TOLERANCIA_CUADRE = 1;
const PRIMER_DIA_CUADRE = "2026-10-08";

export interface ResumenCuadrePauta {
  cuentas: number;
  dias: number;
  descuadres: number;
  errores: string[];
}

export async function cuadrarPauta(
  db: Db,
  args: { tokens: TokensMeta; hoy: string; f?: FetchMeta },
): Promise<ResumenCuadrePauta> {
  const desde = [sumarDias(args.hoy, -30), PRIMER_DIA_CUADRE].sort().at(-1)!;
  const hasta = sumarDias(args.hoy, -1);
  const dias = diasDelRango(desde, hasta);
  const cuentas = (await db.select().from(cuentasPublicitarias))
    .filter((cuenta) => args.tokens.has(cuenta.programId));
  const resultados = await Promise.allSettled(cuentas.map(async (cuenta) => {
    const token = args.tokens.get(cuenta.programId)!;
    const [gastoMeta, gastosCrm] = await Promise.all([
      gastoDiarioDeCuenta(cuenta.idMeta, desde, hasta, token, args.f),
      db.select({
        fecha: gastoPauta.fecha,
        monto: sql<string>`coalesce(sum(${gastoPauta.monto}), 0)::numeric(14,2)`,
      }).from(gastoPauta).innerJoin(
        pautaObjetos,
        eq(gastoPauta.pautaObjetoId, pautaObjetos.id),
      ).where(and(
        eq(gastoPauta.origen, "meta_api"),
        eq(pautaObjetos.cuentaId, cuenta.id),
        gte(gastoPauta.fecha, desde),
        lte(gastoPauta.fecha, hasta),
      )).groupBy(gastoPauta.fecha),
    ]);
    const crmPorDia = new Map(gastosCrm.map((fila) => [fila.fecha, fila.monto]));
    const valores = dias.map((fecha) => ({
      cuentaId: cuenta.id,
      fecha,
      gastoMeta: gastoMeta.get(fecha) ?? "0",
      gastoCrm: crmPorDia.get(fecha) ?? "0",
    }));
    if (valores.length > 0) {
      await db.insert(cuadresPauta).values(valores).onConflictDoUpdate({
        target: [cuadresPauta.cuentaId, cuadresPauta.fecha],
        set: {
          gastoMeta: sql`excluded.gasto_meta`,
          gastoCrm: sql`excluded.gasto_crm`,
          revisadoEn: sql`now()`,
        },
      });
    }
    return valores.filter((fila) =>
      Math.abs(Number(fila.gastoMeta) - Number(fila.gastoCrm)) > TOLERANCIA_CUADRE).length;
  }));
  const errores: string[] = [];
  let descuadres = 0;
  resultados.forEach((resultado, indice) => {
    if (resultado.status === "fulfilled") descuadres += resultado.value;
    else errores.push(`${cuentas[indice].nombre}: ${mensajeSeguroDePauta(resultado.reason, args.tokens)}`);
  });
  return {
    cuentas: cuentas.length,
    dias: dias.length * (cuentas.length - errores.length),
    descuadres,
    errores,
  };
}
