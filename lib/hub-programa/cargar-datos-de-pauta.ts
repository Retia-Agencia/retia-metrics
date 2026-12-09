import { objetivosDeCohortes, type ObjetivoDeCohorte } from "@/lib/catalogo/objetivos";
import type { Db } from "@/lib/db/tipos";
import { horaDelDiaEnBogota } from "@/lib/format";
import {
  cargarDatosDelHubDelPrograma,
  type DatosDelHubDelPrograma,
  type EntradaDeDatosDelHubDelPrograma,
} from "@/lib/hub-programa/cargar-datos";
import { leerCumplimientoDeCohorte, type CumplimientoDeCohorteLeido } from "@/lib/metas/cumplimiento-de-cohorte";
import { corteSinDetalleDeHoy, corteSinElCanalMeta, type OpcionDeCorte } from "@/lib/pauta/corte-de-pauta";
import { verPorOrigen } from "@/lib/pauta/cifras-de-origen";
import { graficaDiariaDePauta } from "@/lib/pauta/grafica-diaria";
import { opcionesDeCorteDePauta } from "@/lib/pauta/opciones-de-corte";
import { cargarPautaSemanalDelCorte } from "@/lib/pauta/pauta-semanal-del-corte";
import { cargarEmbudoComercialPorPauta, type GrupoDelEmbudoComercial, type NivelDeEmbudoComercial } from "@/lib/queries/embudo-comercial-por-pauta";
import * as agenda from "@/lib/queries/hechos/agenda";
import { pasoDeTablaDePauta, type VistaPautaSemanal } from "@/lib/queries/hechos/pauta-semanal";
import { trazaPorAnuncio, type TrazaPorAnuncio } from "@/lib/queries/traza-por-anuncio";
import { cohorteDeLaPauta } from "@/lib/queries/vista-dashboard";
import { costoPorAgendaDeVentana } from "@/lib/semaforo/costo-por-agenda";
import { semaforoDelPrograma, type MetricaSemaforo } from "@/lib/semaforo/semaforo";
import type { Tramo } from "@/lib/series-pasos";

/** Más tramos que esto no se piden a Meta uno por uno: la serie de agendas de Meta se omite y la gráfica lo dice. */
const TRAMOS_MAXIMOS_SEGUN_META = 45;

type DatosDePautaBase = Extract<DatosDelHubDelPrograma, { seccion: "pauta" }>;

/** Las agendas por día del periodo anterior, para la línea punteada de la gráfica (comparar). */
export type AgendasPorDiaDelPeriodoAnterior = ReadonlyArray<{ dia?: string | null; agendas: number }>;

/** Lo que la vista «Resultados» de Pauta pinta además de lo que ya trae el cargador del Hub (semáforo, tabla y gráfica). */
export interface LecturasDeResultadosDePauta {
  /** `null`: el corte no tiene detalle de hoy y el semáforo solo muestra su aviso. */
  semaforo: { metrica: MetricaSemaforo; tipo: "dia" | "cierre"; ahora: Date } | null;
  tabla: { vista: VistaPautaSemanal; objetivos: ObjetivoDeCohorte[] };
  grafica: {
    config: ReturnType<typeof graficaDiariaDePauta>["config"];
    tramos: Tramo[];
    cumplimiento: CumplimientoDeCohorteLeido;
    anterior: AgendasPorDiaDelPeriodoAnterior | null;
    /** Agendas según Meta por tramo; `null` si no se piden (otra unidad, corte sin detalle o demasiados tramos). */
    segunMeta: Array<number | null> | null;
  };
}

/** Lo que la vista «Origen y calidad» de Pauta pinta además de lo que ya trae el cargador del Hub. */
export interface LecturasDeCalidadDePauta {
  traza: TrazaPorAnuncio;
  /** Solo en «Ver por» Campaña o Anuncio. */
  embudoPorPauta: { nivel: NivelDeEmbudoComercial; grupos: GrupoDelEmbudoComercial[]; opcionesDeCorte: OpcionDeCorte[] } | null;
}

/**
 * Lo que `CuerpoDelHub` recibe: las secciones de siempre tal cual las arma `cargarDatosDelHubDelPrograma`, y Pauta con
 * las lecturas de sus componentes en `pantalla`. Los componentes de `components/` no consultan la base: todo llega aquí.
 */
export type DatosDeLaPantallaDelHub =
  | Exclude<DatosDelHubDelPrograma, { seccion: "pauta" }>
  | (Extract<DatosDePautaBase, { vista: "resultados" }> & { pantalla: LecturasDeResultadosDePauta })
  | (Extract<DatosDePautaBase, { vista: "calidad" }> & { pantalla: LecturasDeCalidadDePauta });

async function agendasSegunMeta(db: Db, args: { programId: string; cohorteId: string | null; corte: EntradaDeDatosDelHubDelPrograma["corte"] }, tramos: readonly Tramo[]): Promise<Array<number | null> | null> {
  if (tramos.length > TRAMOS_MAXIMOS_SEGUN_META) return null;
  const costos = await Promise.all(tramos.map((tramo) => costoPorAgendaDeVentana(db, {
    programId: args.programId, desde: tramo.desde, hasta: tramo.hasta, cohorteId: args.cohorteId, corte: corteSinElCanalMeta(args.corte),
  })));
  return costos.map((costo) => costo.agendasMeta);
}

async function lecturasDeResultados(db: Db, entrada: EntradaDeDatosDelHubDelPrograma, datos: Extract<DatosDePautaBase, { vista: "resultados" }>): Promise<LecturasDeResultadosDePauta> {
  const { programa, busqueda, hoy, contexto, origen } = entrada;
  const corte = entrada.corte ?? null;
  const rango = contexto.seleccion.rango;
  const cohorteId = cohorteDeLaPauta(contexto);
  const { config, tramos } = graficaDiariaDePauta(origen, rango, hoy);
  const sinDetalleDeHoy = corte !== null && corteSinDetalleDeHoy(corte);
  const tipo: "dia" | "cierre" = horaDelDiaEnBogota(datos.ahora) >= 18 ? "cierre" : "dia";
  // La tabla lee los objetivos de la cohorte de la pauta; el cargador, los de la elegida. Si es la misma, no se lee dos veces.
  const objetivosDeLaTabla = cohorteId === (contexto.filtroDeCohorte.elegida?.id ?? null)
    ? Promise.resolve(datos.objetivosDeLaCohorte)
    : cohorteId ? objetivosDeCohortes(db, [cohorteId]) : Promise.resolve([]);
  const [semaforo, vista, objetivos, cumplimiento, anterior, segunMeta] = await Promise.all([
    sinDetalleDeHoy
      ? null
      : semaforoDelPrograma(db, { programId: programa.id, ahora: datos.ahora, tipo, corte: corteSinElCanalMeta(corte) })
        .then((metrica) => ({ metrica, tipo, ahora: datos.ahora })),
    cargarPautaSemanalDelCorte(db, {
      programId: programa.id, rango, hoy, cohorteId,
      paso: pasoDeTablaDePauta(busqueda.tabla), porCuenta: busqueda.por_cuenta === "1", corte,
    }),
    objetivosDeLaTabla,
    leerCumplimientoDeCohorte(programa.id, cohorteId, hoy, db),
    contexto.periodo.b && config.unidad !== "plata"
      ? (corte ? agenda.agendasPorDiaDelCorte(db, { programId: programa.id, ...contexto.periodo.b, cohorteId, corte })
        : agenda.agendasDePauta(db, { programId: programa.id, rango: contexto.periodo.b, cohorteId }))
      : null,
    config.unidad === "cupos" && !corteSinDetalleDeHoy(corte) ? agendasSegunMeta(db, { programId: programa.id, cohorteId, corte }, tramos) : null,
  ]);
  return { semaforo, tabla: { vista, objetivos }, grafica: { config, tramos, cumplimiento, anterior, segunMeta } };
}

async function lecturasDeCalidad(db: Db, entrada: EntradaDeDatosDelHubDelPrograma): Promise<LecturasDeCalidadDePauta> {
  const { programa, busqueda, contexto } = entrada;
  const rango = contexto.seleccion.rango;
  const verPor = verPorOrigen(busqueda.ver_por);
  const nivel: NivelDeEmbudoComercial | null = verPor === "campana" ? "campana" : verPor === "anuncio" ? "anuncio" : null;
  const [traza, embudoPorPauta] = await Promise.all([
    trazaPorAnuncio(db, { programId: programa.id, rango }),
    nivel
      // La tabla por campaña y anuncio (458): el universo de Comercial, no el del ROAS.
      ? Promise.all([
        cargarEmbudoComercialPorPauta(db, { programId: programa.id, rango, cohorteId: cohorteDeLaPauta(contexto) }, nivel),
        opcionesDeCorteDePauta(db, programa.id),
      ]).then(([grupos, opcionesDeCorte]) => ({ nivel, grupos, opcionesDeCorte }))
      : null,
  ]);
  return { traza, embudoPorPauta };
}

/**
 * Los datos de `CuerpoDelHub`. Para Pauta suma a `cargarDatosDelHubDelPrograma` las lecturas que antes hacían sus
 * componentes (semáforo, tabla semanal, gráfica diaria, «sin origen» y el embudo por campaña): solo las de la vista que
 * se ve (197 §5). `base` evita leer dos veces lo que `/hub` ya cargó para el programa que detalla.
 */
export async function cargarDatosDeLaPantallaDelHub(
  db: Db,
  entrada: EntradaDeDatosDelHubDelPrograma,
  base?: DatosDelHubDelPrograma,
): Promise<DatosDeLaPantallaDelHub> {
  const datos = base ?? await cargarDatosDelHubDelPrograma(db, entrada);
  if (datos.seccion !== "pauta") return datos;
  if (datos.vista === "resultados") return { ...datos, pantalla: await lecturasDeResultados(db, entrada, datos) };
  return { ...datos, pantalla: await lecturasDeCalidad(db, entrada) };
}
