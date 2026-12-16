import { db as dbDeLaApp } from "@/lib/db";
import type { Db } from "@/lib/db/tipos";
import { diasHabilesEntre, esperadoLineal, metaDeHoy, ultimoDiaDelMes } from "@/lib/dias-habiles";
import { alertasDelPrograma, type Alerta } from "@/lib/queries/alertas";
import { cohorteActiva } from "@/lib/queries/cohortes";
import {
  armarMetasDelMes,
  leerCohortesYCupos,
  nombreDelMes,
  type CohorteParaMetas,
} from "@/lib/queries/metas";
import { leerProyeccion } from "@/lib/queries/proyeccion";
import { dineroDeConjuntosDeLineas, type DineroDeVentas } from "@/lib/queries/dinero-de-ventas";
import { cuposDeLaCohorte, type CupoVendido } from "@/lib/queries/ventas-de-la-cohorte";

/**
 * "¿Vamos a llegar?" (371, `docs/_archivo/hub.md` §0 G-7): lo que llevamos contra la meta del mes y de la
 * cohorte activa, en cupos y en USD. Son las cuatro combinaciones, siempre, y NO dependen de ningun
 * filtro: la funcion recibe solo programa y hoy (ADR 0023: la meta es de la cohorte, no se reparte).
 *
 * Una sola definicion por cifra (ADR 0115 N1): cupos = `cuposDeLaCohorte` / `leerCohortesYCupos`
 * (ADR 0159); esperado y por dia habil = `lib/dias-habiles.ts`; Vendido = `dineroDeConjuntosDeLineas`, solo el de
 * esos cupos; proyeccion = `leerProyeccion` (253). Esta funcion solo las junta.
 */

type TonoDeMeta = "ok" | "atencion" | "peligro" | "neutro";

export interface CeldaDeMeta {
  llevamos: number;
  /** Nula = sin meta configurada: la pantalla lo dice, nunca pinta 0 %. */
  meta: number | null;
  pct: number | null;
  faltan: number | null;
  /** Nulo si la ventana no tiene fechas (cohorte "por definir"): no se inventa un dia. */
  esperado: number | null;
  /** Meta de apertura de hoy (352): lo que faltaba al abrir hoy entre los habiles que quedan contando hoy. */
  porDiaHabil: number | null;
  /** Solo la cohorte; nula sin ritmo (la razon vive en `razonProyeccion`). */
  proyeccion: number | null;
  tono: TonoDeMeta;
}

export interface CuadranteDeMeta {
  cupos: CeldaDeMeta;
  usd: CeldaDeMeta;
  diasHabilesQueQuedan: number;
}

export interface VamosALlegar {
  hoy: string;
  mes: { clave: string; nombre: string; cierre: string; sinMeta: boolean; cuadrante: CuadranteDeMeta };
  cohorte:
    | { id: string; codigo: string; cierre: string | null; desdeLista: string; sinMeta: boolean; razonProyeccion: string | null; cuadrante: CuadranteDeMeta }
    | null;
}

const VACIO = (llevamos: number): CeldaDeMeta => ({
  llevamos, meta: null, pct: null, faltan: null, esperado: null, porDiaHabil: null, proyeccion: null, tono: "neutro",
});

/** Una celda: la misma cuenta para cupos y para USD, solo cambia la unidad de lo que entra. */
export function celdaDeMeta(args: {
  llevamos: number;
  meta: number | null;
  esperado: number | null;
  /** Lo llevado antes de hoy, en la misma unidad (alimenta la meta de hoy; las de hoy no se descuentan). */
  antesDeHoy: number;
  hoy: string;
  cierre: string | null;
  proyeccion?: number | null;
  umbral?: Pick<Alerta, "aceptable" | "disparada"> | null;
}): CeldaDeMeta {
  if (args.meta === null || args.meta <= 0) return VACIO(args.llevamos);
  const cumplimiento = args.esperado === null || args.esperado <= 0 ? null : args.llevamos / args.esperado;
  const tono: TonoDeMeta = !args.umbral || cumplimiento === null
    ? "neutro"
    : args.umbral.disparada
      ? "peligro"
      : cumplimiento * 100 < args.umbral.aceptable
        ? "atencion"
        : "ok";
  return {
    llevamos: args.llevamos,
    meta: args.meta,
    pct: args.llevamos / args.meta,
    faltan: Math.max(args.meta - args.llevamos, 0),
    esperado: args.esperado,
    porDiaHabil: args.cierre === null
      ? null
      : metaDeHoy({ meta: args.meta, vendidosAntesDeHoy: args.antesDeHoy, hoy: args.hoy, cierre: args.cierre }),
    proyeccion: args.proyeccion ?? null,
    tono,
  };
}

/** Lo ya leido de la base, sin reloj: lo que `armarVamosALlegar` necesita. */
interface EntradaDeVamosALlegar {
  hoy: string;
  cohortes: readonly CohorteParaMetas[];
  /** Cupos vendidos del programa en el mes, hasta hoy. */
  cupos: readonly CupoVendido[];
  /** El dinero de los cuatro grupos de `cuposPorHorizonte`. */
  vendido: Record<keyof ReturnType<typeof cuposPorHorizonte>, DineroDeVentas>;
  cohorteActiva: { id: string; cupos: readonly CupoVendido[] } | null;
  proyeccion: { valor: number | null; razon: string | null } | null;
  umbrales: readonly Pick<Alerta, "metrica" | "aceptable" | "disparada">[];
}

/** Los cuatro grupos de cupos que pinta la tarjeta: mes y cohorte, con y sin los de hoy. */
function cuposPorHorizonte(hoy: string, cupos: readonly CupoVendido[], cohorte: readonly CupoVendido[]) {
  const mes = cupos.filter((cupo) => cupo.dia.slice(0, 7) === hoy.slice(0, 7) && cupo.dia <= hoy);
  const antesDeHoy = (grupo: readonly CupoVendido[]) => grupo.filter((cupo) => cupo.dia < hoy);
  return { mes, mesAntes: antesDeHoy(mes), cohorte, cohorteAntes: antesDeHoy(cohorte) };
}

/** Arma las cuatro combinaciones sin base ni reloj. */
function armarVamosALlegar(entrada: EntradaDeVamosALlegar): VamosALlegar {
  const { hoy } = entrada;
  const mesClave = hoy.slice(0, 7);
  const finDeMes = ultimoDiaDelMes(mesClave);
  const umbralDe = (metrica: Alerta["metrica"]) => entrada.umbrales.find((u) => u.metrica === metrica) ?? null;

  // MES: la meta del mes de 146 (`armarMetasDelMes`), sin reescribirla.
  const metasMes = armarMetasDelMes({ cohortes: entrada.cohortes, cupos: entrada.cupos, mes: mesClave, hoy });
  const precioPorCohorte = new Map(entrada.cohortes.map((c) => [c.id, c.precioUsd]));
  const grupos = cuposPorHorizonte(hoy, entrada.cupos, entrada.cohorteActiva?.cupos ?? []);
  const esperadoUsdMes = metasMes.filas.reduce(
    (total, fila) => total + fila.esperado * (precioPorCohorte.get(fila.cohorteId) ?? 0),
    0,
  );
  const mesSinPrecio = metasMes.filas.some((fila) => precioPorCohorte.get(fila.cohorteId) == null);
  const mesSinMeta = metasMes.mesSinVentana || metasMes.metaCupos <= 0;
  const umbralMes = umbralDe("meta_mes");
  const mes: VamosALlegar["mes"] = {
    clave: mesClave,
    nombre: nombreDelMes(mesClave),
    cierre: finDeMes,
    sinMeta: mesSinMeta,
    cuadrante: {
      cupos: celdaDeMeta({
        llevamos: grupos.mes.length, meta: mesSinMeta ? null : metasMes.metaCupos, esperado: metasMes.esperado,
        antesDeHoy: grupos.mesAntes.length, hoy, cierre: finDeMes, umbral: umbralMes,
      }),
      usd: celdaDeMeta({
        llevamos: entrada.vendido.mes.vendido, meta: mesSinMeta || mesSinPrecio ? null : metasMes.metaUsd,
        esperado: mesSinPrecio ? null : esperadoUsdMes, antesDeHoy: entrada.vendido.mesAntes.vendido, hoy, cierre: finDeMes,
        umbral: umbralMes,
      }),
      diasHabilesQueQuedan: diasHabilesEntre(hoy, finDeMes),
    },
  };

  // COHORTE: la activa, con su meta de cupos y la misma regla de USD que el mes: cupos x precio de la cohorte.
  const activa = entrada.cohorteActiva && entrada.cohortes.find((c) => c.id === entrada.cohorteActiva!.id);
  if (!activa || !entrada.cohorteActiva) return { hoy, mes, cohorte: null };
  const metaCupos = activa.metaCupos;
  const metaUsd = activa.precioUsd === null ? null : metaCupos * activa.precioUsd;
  const ventana = activa.fechaInicioVentas && activa.fechaCierreVentas
    ? { inicio: activa.fechaInicioVentas, cierre: activa.fechaCierreVentas }
    : null;
  const esperadoCupos = ventana ? esperadoLineal({ meta: metaCupos, ...ventana, hasta: hoy }) : null;
  const esperadoUsd = ventana && metaUsd !== null ? esperadoLineal({ meta: metaUsd, ...ventana, hasta: hoy }) : null;
  const llevamosUsd = entrada.vendido.cohorte.vendido;
  const proyectados = entrada.proyeccion?.valor ?? null;
  // Los cupos que la proyeccion ve sin vender se valoran al precio de la cohorte: la misma regla de la meta.
  const proyeccionUsd = proyectados === null || activa.precioUsd === null
    ? null
    : llevamosUsd + Math.max(proyectados - grupos.cohorte.length, 0) * activa.precioUsd;
  const umbralCohorte = umbralDe("meta_cohorte");
  const sinMetaCohorte = metaCupos <= 0;
  return {
    hoy,
    mes,
    cohorte: {
      id: activa.id,
      codigo: activa.codigo,
      cierre: activa.fechaCierreVentas,
      // La lista de la cohorte parte del dia mas viejo que cuenta: el inicio de ventas o un cupo anterior (DA-2).
      desdeLista: [...(activa.fechaInicioVentas ? [activa.fechaInicioVentas] : []), ...grupos.cohorte.map((cupo) => cupo.dia)].sort()[0] ?? hoy,
      sinMeta: sinMetaCohorte,
      razonProyeccion: entrada.proyeccion?.razon ?? null,
      cuadrante: {
        cupos: celdaDeMeta({
          llevamos: grupos.cohorte.length, meta: metaCupos, esperado: esperadoCupos, antesDeHoy: grupos.cohorteAntes.length,
          hoy, cierre: ventana?.cierre ?? null, proyeccion: proyectados, umbral: umbralCohorte,
        }),
        usd: celdaDeMeta({
          llevamos: llevamosUsd, meta: metaUsd, esperado: esperadoUsd,
          antesDeHoy: entrada.vendido.cohorteAntes.vendido, hoy, cierre: ventana?.cierre ?? null,
          proyeccion: proyeccionUsd, umbral: umbralCohorte,
        }),
        diasHabilesQueQuedan: ventana ? diasHabilesEntre(hoy, ventana.cierre) : 0,
      },
    },
  };
}

/** Lee lo necesario y arma. Recibe SOLO programa y hoy: ningun filtro de la URL entra aqui. */
export async function leerVamosALlegar(programId: string, hoy: string, db: Db = dbDeLaApp): Promise<VamosALlegar> {
  const mesClave = hoy.slice(0, 7);
  const [{ cohortes, cupos }, activa, alertas, proyeccion] = await Promise.all([
    leerCohortesYCupos(db, programId, { desde: `${mesClave}-01`, hasta: hoy }),
    cohorteActiva(programId, db, hoy),
    alertasDelPrograma(programId, hoy, db),
    leerProyeccion({ programId, hoy }, db),
  ]);
  const deLaActiva = activa ? await cuposDeLaCohorte(db, activa.id, hoy) : [];
  const grupos = cuposPorHorizonte(hoy, cupos, deLaActiva);
  const [mes, mesAntes, cohorte, cohorteAntes] = await dineroDeConjuntosDeLineas(
    db, [grupos.mes, grupos.mesAntes, grupos.cohorte, grupos.cohorteAntes],
  );
  return armarVamosALlegar({
    hoy,
    cohortes,
    cupos,
    vendido: { mes, mesAntes, cohorte, cohorteAntes },
    cohorteActiva: activa ? { id: activa.id, cupos: deLaActiva } : null,
    proyeccion: activa ? proyeccion.proyeccion : null,
    umbrales: alertas,
  });
}
