import { and, desc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";
import { cuentasPublicitarias, gastoPauta, pautaObjetos, pautaSincronizaciones } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esViolacionUnica } from "@/lib/db/errores";
import { ErrorDeApp } from "@/lib/errors";
import { sumarDias } from "@/lib/dias-habiles";
import {
  arbolDeCuenta,
  CAMPOS_ANUNCIO_META,
  CAMPOS_CAMPANA_META,
  CAMPOS_CONJUNTO_META,
  insightsPorAnuncioYDia,
  mapearObjetosDePauta,
  objetosPorId,
  type AnuncioConocido,
  type ObjetoDePautaMeta,
} from "./meta-api";
import { registrarGasto } from "./gasto";
import { tokensMeta, type TokensMeta } from "@/lib/integraciones";
import { ocultarSecreto } from "@/lib/integraciones/ocultar-secreto";
import { exigirAdministraElPrograma, type ActorDeCuentaMeta } from "@/lib/catalogo/meta";
import { hoyEnBogota } from "@/lib/format";
import { invalidarObjetosDePauta } from "./objetos-del-programa";

export type FetchMeta = typeof globalThis.fetch;
const LOTE = 200;
const HORAS_ENTRE_ARBOLES = 24;

/** Una corrida 'corriendo' más vieja que esto murió a mitad y libera el candado. */
export const MINUTOS_PARA_CORRIDA_CORTADA = 15;

/** Meta reporta el gasto como texto; lo pasamos tal cual y solo redondeamos si trae más de 2 decimales. */
function montoEnDosDecimales(monto: string): string {
  return /^\d+(\.\d{1,2})?$/.test(monto) ? monto : Number(monto).toFixed(2);
}

export interface ResumenSincronizacionPauta {
  estado: "ok" | "error";
  filas: number;
  omitidas: number;
  error?: string;
  /** Programas con alguna cuenta activa que fallo en esta corrida. Una falla general los deja vacios y `cuentasLeidas` en 0. */
  programasConError: string[];
  /** Cuentas que si se leyeron: en 0 con estado error la falla es total; mayor que 0, parcial. */
  cuentasLeidas: number;
}

/** Deja en cada cuenta su propio resultado: el semaforo avisa por cuenta, no por corrida. */
async function marcarResultadoPorCuenta(
  db: Db,
  marcas: { ok: string[]; fallos: { id: string; error: string }[] },
): Promise<void> {
  if (marcas.ok.length > 0) {
    await db.update(cuentasPublicitarias)
      .set({ sincronizadaOkEn: sql`now()` })
      .where(inArray(cuentasPublicitarias.id, marcas.ok));
  }
  for (const { id, error } of marcas.fallos) {
    await db.update(cuentasPublicitarias)
      .set({ errorDeSincronizacionEn: sql`now()`, errorDeSincronizacion: error })
      .where(eq(cuentasPublicitarias.id, id));
  }
}

export function mensajeSeguroDePauta(error: unknown, tokens: TokensMeta): string {
  let mensaje = error instanceof Error ? error.message : "Error interno.";
  for (const token of tokens.values()) mensaje = ocultarSecreto(mensaje, token);
  return mensaje;
}

type ArgsSincronizacionPauta = {
  tokens: TokensMeta;
  desde: string;
  hasta: string;
  disparadaPor: "cron" | "manual" | "endpoint" | "hub";
  refrescarArbol: boolean;
  ahora?: Date;
  f?: FetchMeta;
  programId?: string;
};

async function guardarObjetosDePauta(
  db: Db,
  cuenta: { id: string; programId: string },
  objetos: readonly ObjetoDePautaMeta[],
): Promise<void> {
  for (let i = 0; i < objetos.length; i += LOTE) {
    await db.insert(pautaObjetos).values(objetos.slice(i, i + LOTE).map((objeto) => ({
      ...objeto,
      cuentaId: cuenta.id,
      programId: cuenta.programId,
    }))).onConflictDoUpdate({
      target: pautaObjetos.idMeta,
      set: {
        cuentaId: cuenta.id,
        programId: cuenta.programId,
        nivel: sql`excluded.nivel`,
        padreIdMeta: sql`excluded.padre_id_meta`,
        nombre: sql`excluded.nombre`,
        estado: sql`excluded.estado`,
        objetivo: sql`excluded.objetivo`,
        eventoOptimizacion: sql`excluded.evento_optimizacion`,
        formato: sql`excluded.formato`,
        urlTags: sql`excluded.url_tags`,
        actualizadoEn: sql`now()`,
      },
    });
  }
}

/** Escritor compartido por el cron y las fotos del día; `refrescarArbol` conserva el refresco total del cron. */
export async function sincronizarPautaEnVentana(
  db: Db,
  args: ArgsSincronizacionPauta,
): Promise<ResumenSincronizacionPauta> {
  const limite = new Date(Date.now() - MINUTOS_PARA_CORRIDA_CORTADA * 60_000);
  await db.update(pautaSincronizaciones).set({
    estado: "error",
    fin: new Date(),
    error: "La corrida se cortó sin terminar.",
  }).where(and(
    eq(pautaSincronizaciones.estado, "corriendo"),
    lt(pautaSincronizaciones.inicio, limite),
  ));

  let corrida: { id: string };
  try {
    [corrida] = await db.insert(pautaSincronizaciones).values({
      disparadaPor: args.disparadaPor,
      desde: args.desde,
      hasta: args.hasta,
    }).returning();
  } catch (error) {
    if (esViolacionUnica(error)) {
      throw new ErrorDeApp("Ya hay una sincronización corriendo.", 409);
    }
    throw error;
  }

  let filas = 0;
  let omitidas = 0;
  let escribioObjetos = false;
  let cuentasCargadas: { id: string }[] | null = null;
  try {
    const cuentas = await db.select().from(cuentasPublicitarias)
      .where(and(
        eq(cuentasPublicitarias.activo, true),
        args.programId ? eq(cuentasPublicitarias.programId, args.programId) : undefined,
      ));
    cuentasCargadas = cuentas;
    const resultados = await Promise.allSettled(cuentas.map(async (cuenta) => {
      const token = args.tokens.get(cuenta.programId);
      if (!token) throw new Error("el programa no tiene Meta conectado en Integraciones.");
      let omitidasDeCuenta = 0;
      let debeRefrescarArbol = args.refrescarArbol;
      if (!debeRefrescarArbol) {
        const [objetoMasNuevo] = await db.select({ actualizadoEn: pautaObjetos.actualizadoEn })
          .from(pautaObjetos)
          .where(eq(pautaObjetos.cuentaId, cuenta.id))
          .orderBy(desc(pautaObjetos.actualizadoEn))
          .limit(1);
        const referencia = args.ahora ?? new Date();
        debeRefrescarArbol = !objetoMasNuevo
          || objetoMasNuevo.actualizadoEn < new Date(
            referencia.getTime() - HORAS_ENTRE_ARBOLES * 60 * 60_000,
          );
      }
      if (debeRefrescarArbol) {
        const anunciosGuardados = await db.select({
          idMeta: pautaObjetos.idMeta,
          actualizadoEn: pautaObjetos.actualizadoEn,
          formato: pautaObjetos.formato,
          urlTags: pautaObjetos.urlTags,
        }).from(pautaObjetos).where(and(
          eq(pautaObjetos.cuentaId, cuenta.id),
          eq(pautaObjetos.nivel, "anuncio"),
        ));
        const conocidos = new Map(anunciosGuardados.map((anuncio) => [anuncio.idMeta, {
          actualizadoEn: anuncio.actualizadoEn,
          formato: anuncio.formato as AnuncioConocido["formato"],
          urlTags: anuncio.urlTags,
        }]));
        const arbol = await arbolDeCuenta(cuenta.idMeta, token, conocidos, args.f);
        escribioObjetos = true;
        await guardarObjetosDePauta(db, cuenta, arbol);
      }
      let objetos = await db.select({ id: pautaObjetos.id, idMeta: pautaObjetos.idMeta })
        .from(pautaObjetos)
        .where(eq(pautaObjetos.cuentaId, cuenta.id));
      let ids = new Map(objetos.map((objeto) => [objeto.idMeta, objeto.id]));
      const insights = await insightsPorAnuncioYDia(
        cuenta.idMeta, args.desde, args.hasta, token, args.f,
      );
      const idsDesconocidos = [...new Set(insights
        .filter((insight) => !ids.has(insight.adId))
        .map((insight) => insight.adId))];
      if (idsDesconocidos.length > 0) {
        const anunciosCrudos = await objetosPorId(
          cuenta.idMeta, "ads", idsDesconocidos, CAMPOS_ANUNCIO_META, token, args.f,
        );
        const idsConjuntos = [...new Set(anunciosCrudos.flatMap((anuncio) => {
          const id = typeof anuncio.adset_id === "string" ? anuncio.adset_id : null;
          return id && !ids.has(id) ? [id] : [];
        }))];
        const conjuntosCrudos = await objetosPorId(
          cuenta.idMeta, "adsets", idsConjuntos, CAMPOS_CONJUNTO_META, token, args.f,
        );
        const idsCampanas = [...new Set([...anunciosCrudos, ...conjuntosCrudos].flatMap((objeto) => {
          const id = typeof objeto.campaign_id === "string" ? objeto.campaign_id : null;
          return id && !ids.has(id) ? [id] : [];
        }))];
        const campanasCrudas = await objetosPorId(
          cuenta.idMeta, "campaigns", idsCampanas, CAMPOS_CAMPANA_META, token, args.f,
        );
        escribioObjetos = true;
        await guardarObjetosDePauta(db, cuenta, [
          ...mapearObjetosDePauta("campana", campanasCrudas),
          ...mapearObjetosDePauta("conjunto", conjuntosCrudos),
          ...mapearObjetosDePauta("anuncio", anunciosCrudos),
        ]);
        objetos = await db.select({ id: pautaObjetos.id, idMeta: pautaObjetos.idMeta })
          .from(pautaObjetos)
          .where(eq(pautaObjetos.cuentaId, cuenta.id));
        ids = new Map(objetos.map((objeto) => [objeto.idMeta, objeto.id]));
      }
      const aceptados = insights.flatMap((insight) => {
        const pautaObjetoId = ids.get(insight.adId);
        if (!pautaObjetoId) {
          omitidasDeCuenta += 1;
          return [];
        }
        return [{
          programId: cuenta.programId,
          fecha: insight.fecha,
          monto: montoEnDosDecimales(insight.monto),
          moneda: cuenta.moneda,
          agendasMeta: insight.agendas,
          registrosMeta: insight.registros,
          impresiones: insight.impresiones,
          alcance: insight.alcance,
          clicsEnlace: insight.clicsEnlace,
          vistasLanding: insight.vistasLanding,
          origen: "meta_api" as const,
          pautaObjetoId,
          area: null,
        }];
      });
      // Meta omite los anuncios sin entrega, asi que un dia corregido a cero no vuelve en
      // los insights: la ventana de la cuenta se pone en cero y se reescribe con lo que
      // trajo esta corrida, en la misma transaccion para que nadie lea el cero a medias.
      await db.transaction(async (tx) => {
        await (tx as Db).update(gastoPauta)
          .set({
            monto: "0", agendasMeta: null, registrosMeta: null,
            impresiones: null, alcance: null, clicsEnlace: null, vistasLanding: null,
            actualizadoEn: sql`now()`,
          })
          .where(and(
            eq(gastoPauta.origen, "meta_api"),
            gte(gastoPauta.fecha, args.desde),
            lte(gastoPauta.fecha, args.hasta),
            inArray(
              gastoPauta.pautaObjetoId,
              (tx as Db).select({ id: pautaObjetos.id }).from(pautaObjetos)
                .where(eq(pautaObjetos.cuentaId, cuenta.id)),
            ),
          ));
        await registrarGasto(tx as Db, aceptados);
      });
      return { filas: aceptados.length, omitidas: omitidasDeCuenta };
    }));
    const errores: string[] = [];
    const marcas: { ok: string[]; fallos: { id: string; error: string }[] } = { ok: [], fallos: [] };
    const programasConError = new Set<string>();
    resultados.forEach((resultado, indice) => {
      if (resultado.status === "fulfilled") {
        filas += resultado.value.filas;
        omitidas += resultado.value.omitidas;
        marcas.ok.push(cuentas[indice].id);
      } else {
        const mensajeDeCuenta = mensajeSeguroDePauta(resultado.reason, args.tokens);
        errores.push(`${cuentas[indice].nombre}: ${mensajeDeCuenta}`);
        marcas.fallos.push({ id: cuentas[indice].id, error: mensajeDeCuenta });
        programasConError.add(cuentas[indice].programId);
      }
    });
    await marcarResultadoPorCuenta(db, marcas);
    if (errores.length > 0) {
      const error = errores.join(" · ");
      await db.update(pautaSincronizaciones).set({
        estado: "error", fin: new Date(), filas, error,
      }).where(eq(pautaSincronizaciones.id, corrida.id));
      return {
        estado: "error", filas, omitidas, error,
        programasConError: [...programasConError],
        cuentasLeidas: marcas.ok.length,
      };
    }
    await db.update(pautaSincronizaciones).set({
      estado: "ok", fin: new Date(), filas,
    }).where(eq(pautaSincronizaciones.id, corrida.id));
    return { estado: "ok", filas, omitidas, programasConError: [], cuentasLeidas: marcas.ok.length };
  } catch (error) {
    const mensaje = mensajeSeguroDePauta(error, args.tokens);
    // Si las cuentas ya estaban cargadas, el fallo general es de todas; si no, no hay a quien culpar.
    if (cuentasCargadas && cuentasCargadas.length > 0) {
      await marcarResultadoPorCuenta(db, {
        ok: [],
        fallos: cuentasCargadas.map((cuenta) => ({ id: cuenta.id, error: mensaje })),
      }).catch(() => undefined);
    }
    await db.update(pautaSincronizaciones).set({
      estado: "error", fin: new Date(), filas, error: mensaje,
    }).where(eq(pautaSincronizaciones.id, corrida.id));
    return { estado: "error", filas, omitidas, error: mensaje, programasConError: [], cuentasLeidas: 0 };
  } finally {
    if (escribioObjetos) invalidarObjetosDePauta();
  }
}

export async function sincronizarPauta(
  db: Db,
  args: { tokens: TokensMeta; hoy: string; disparadaPor: "cron" | "manual"; programId?: string; f?: FetchMeta },
): Promise<ResumenSincronizacionPauta> {
  return sincronizarPautaEnVentana(db, {
    ...args,
    desde: sumarDias(args.hoy, -6),
    hasta: args.hoy,
    refrescarArbol: true,
  });
}

/** El botón «Sincronizar» de la pestaña Programa y su acción del MCP: solo las cuentas activas de ese programa. */
export async function sincronizarPautaDelPrograma(
  db: Db,
  actor: ActorDeCuentaMeta,
  programId: string,
  f?: FetchMeta,
): Promise<ResumenSincronizacionPauta> {
  await exigirAdministraElPrograma(db, actor, programId);
  return sincronizarPauta(db, { tokens: await tokensMeta(db), hoy: hoyEnBogota(), disparadaPor: "manual", programId, f });
}
