import { and, desc, eq, lt } from "drizzle-orm";
import { fotosPauta, gastoPauta, pautaObjetos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { olvidarDeLaSolicitud } from "@/lib/db/por-solicitud";
import { ErrorDeApp } from "@/lib/errors";
import { fechaDeInstanteEnBogota } from "@/lib/format";
import {
  mensajeSeguroDePauta,
  sincronizarPautaEnVentana,
  type FetchMeta,
} from "./sincronizar";
import { tokensMeta, type TokensMeta } from "@/lib/integraciones";

const MINUTOS_ENTRE_FOTOS = 20;
const DIAS_DE_FOTOS = 30;
const LOTE = 200;

export type ResultadoSincronizacionDiaEnCurso =
  | { estado: "reciente"; ultimaFoto: Date }
  | { estado: "corriendo" }
  | { estado: "ok"; fotos: number; omitidas: number; programasConError: string[] }
  | { estado: "error"; error: string };

const UNA_HORA_MS = 60 * 60_000;

/** El Hub refresca en segundo plano cuando nunca ha corrido o la ultima corrida ya envejecio. */
export function debeSincronizarDesdeElHub(ultimoInicio: Date | null, ahora: Date): boolean {
  return ultimoInicio === null || ahora.getTime() - ultimoInicio.getTime() > UNA_HORA_MS;
}

/**
 * Lo que la página del Hub programa con `after` cuando se abre Pauta: refresca el día en curso si la última
 * sincronización ya envejeció. Nunca lanza (corre después de la respuesta): un fallo solo queda en el registro.
 */
export async function sincronizarPautaDesdeElHub(
  db: Db,
  { ultimaSincronizacion, ahora }: { ultimaSincronizacion: Date | null; ahora: Date },
): Promise<void> {
  if (!debeSincronizarDesdeElHub(ultimaSincronizacion, ahora)) return;
  try {
    const resultado = await sincronizarDiaEnCurso(db, {
      tokens: await tokensMeta(db),
      ahora,
      disparadaPor: "hub",
    });
    if (resultado.estado === "error") {
      console.error("hub pauta: no se pudo sincronizar el dia en curso", resultado.error);
    }
  } catch (error) {
    console.error("hub pauta: no se pudo sincronizar el dia en curso", error);
  }
}

type AcumuladoCampana = {
  programId: string;
  campanaId: string;
  gastoCentavos: number;
  moneda: string;
  agendasMeta: number;
  tieneAgendas: boolean;
  registrosMeta: number;
  tieneRegistros: boolean;
};

function centavos(monto: string): number {
  return Math.round(Number(monto) * 100);
}

export async function sincronizarDiaEnCurso(
  db: Db,
  args: { tokens: TokensMeta; ahora: Date; disparadaPor: "endpoint" | "hub"; f?: FetchMeta },
): Promise<ResultadoSincronizacionDiaEnCurso> {
  try {
    const [ultima] = await db.select({ tomadaEn: fotosPauta.tomadaEn })
      .from(fotosPauta)
      .orderBy(desc(fotosPauta.tomadaEn))
      .limit(1);
    const limiteReciente = new Date(
      args.ahora.getTime() - MINUTOS_ENTRE_FOTOS * 60_000,
    );
    if (ultima && ultima.tomadaEn > limiteReciente) {
      return { estado: "reciente", ultimaFoto: ultima.tomadaEn };
    }

    const hoy = fechaDeInstanteEnBogota(args.ahora);
    let sincronizacion;
    try {
      sincronizacion = await sincronizarPautaEnVentana(db, {
        tokens: args.tokens,
        desde: hoy,
        hasta: hoy,
        disparadaPor: args.disparadaPor,
        refrescarArbol: true,
        ahora: args.ahora,
        f: args.f,
      });
    } catch (error) {
      if (error instanceof ErrorDeApp && error.status === 409) {
        return { estado: "corriendo" };
      }
      throw error;
    } finally {
      // Cada prefijo es el nombre de una clave real (`claveDe("<nombre>", ...)`) que lee gasto o el árbol de pauta. Las
      // lecturas de la unión tienen su propia clave: sin ellas el Hub seguía viendo el gasto de antes (528).
      olvidarDeLaSolicitud("coberturaDeGasto:");
      olvidarDeLaSolicitud("diasConGastoDeLaUnion:");
      olvidarDeLaSolicitud("gastoExtremos:");
      olvidarDeLaSolicitud("gastoCrudo:");
      olvidarDeLaSolicitud("gastoCrudoDeLaUnion:");
      olvidarDeLaSolicitud("gastoParaCostoPorAgenda:");
      olvidarDeLaSolicitud("programaMideAgendasMeta:");
      olvidarDeLaSolicitud("arbolDePauta:");
      olvidarDeLaSolicitud("idsDeCampanas");
      olvidarDeLaSolicitud("objetosDePautaDelPrograma:");
      olvidarDeLaSolicitud("anunciosActivosParaOrigen:");
      olvidarDeLaSolicitud("cargarRoasDePauta:");
      olvidarDeLaSolicitud("resumenDeMetrica:");
    }
    // Falla total (ninguna cuenta se leyo): error global. Parcial: la foto sale sin los programas
    // con una cuenta caida, cuyo gasto puede estar viejo y no se fotografia como fresco.
    if (sincronizacion.estado === "error" && sincronizacion.cuentasLeidas === 0) {
      return { estado: "error", error: sincronizacion.error ?? "Error interno." };
    }

    const excluidos = new Set(sincronizacion.programasConError);
    const resultado = await db.transaction(async (tx) => {
      const transaccion = tx as Db;
      const [gastos, objetos] = await Promise.all([
        transaccion.select({
          programId: gastoPauta.programId,
          pautaObjetoId: gastoPauta.pautaObjetoId,
          monto: gastoPauta.monto,
          moneda: gastoPauta.moneda,
          agendasMeta: gastoPauta.agendasMeta,
          registrosMeta: gastoPauta.registrosMeta,
        }).from(gastoPauta).where(and(
          eq(gastoPauta.fecha, hoy),
          eq(gastoPauta.origen, "meta_api"),
        )),
        transaccion.select({
          id: pautaObjetos.id,
          idMeta: pautaObjetos.idMeta,
          nivel: pautaObjetos.nivel,
          padreIdMeta: pautaObjetos.padreIdMeta,
          programId: pautaObjetos.programId,
        }).from(pautaObjetos),
      ]);
      const objetosPorId = new Map(objetos.map((objeto) => [objeto.id, objeto]));
      const objetosPorIdMeta = new Map(objetos.map((objeto) => [objeto.idMeta, objeto]));
      const acumulados = new Map<string, AcumuladoCampana>();
      let omitidas = sincronizacion.omitidas;

      for (const gasto of gastos) {
        if (excluidos.has(gasto.programId)) continue;
        const anuncio = gasto.pautaObjetoId ? objetosPorId.get(gasto.pautaObjetoId) : undefined;
        const conjunto = anuncio?.nivel === "anuncio" && anuncio.padreIdMeta
          ? objetosPorIdMeta.get(anuncio.padreIdMeta)
          : undefined;
        const campana = conjunto?.nivel === "conjunto" && conjunto.padreIdMeta
          ? objetosPorIdMeta.get(conjunto.padreIdMeta)
          : undefined;
        if (campana?.nivel !== "campana") {
          omitidas += 1;
          continue;
        }
        const acumulado = acumulados.get(campana.id) ?? {
          programId: campana.programId,
          campanaId: campana.id,
          gastoCentavos: 0,
          moneda: gasto.moneda,
          agendasMeta: 0,
          tieneAgendas: false,
          registrosMeta: 0,
          tieneRegistros: false,
        };
        acumulado.gastoCentavos += centavos(gasto.monto);
        if (gasto.agendasMeta !== null) {
          acumulado.agendasMeta += gasto.agendasMeta;
          acumulado.tieneAgendas = true;
        }
        if (gasto.registrosMeta !== null) {
          acumulado.registrosMeta += gasto.registrosMeta;
          acumulado.tieneRegistros = true;
        }
        acumulados.set(campana.id, acumulado);
      }

      const fotos = [...acumulados.values()].map((acumulado) => ({
        tomadaEn: args.ahora,
        fecha: hoy,
        programId: acumulado.programId,
        campanaId: acumulado.campanaId,
        gasto: (acumulado.gastoCentavos / 100).toFixed(2),
        moneda: acumulado.moneda,
        agendasMeta: acumulado.tieneAgendas ? acumulado.agendasMeta : null,
        registrosMeta: acumulado.tieneRegistros ? acumulado.registrosMeta : null,
      }));
      for (let i = 0; i < fotos.length; i += LOTE) {
        await transaccion.insert(fotosPauta).values(fotos.slice(i, i + LOTE));
      }
      await transaccion.delete(fotosPauta).where(lt(
        fotosPauta.tomadaEn,
        new Date(args.ahora.getTime() - DIAS_DE_FOTOS * 24 * 60 * 60_000),
      ));
      return { fotos: fotos.length, omitidas };
    });
    return { estado: "ok", ...resultado, programasConError: sincronizacion.programasConError };
  } catch (error) {
    return { estado: "error", error: mensajeSeguroDePauta(error, args.tokens) };
  }
}
