import { fechaCorta, num, pct } from "@/lib/format";
import { listaDeDetalle, type FilasDeEvidencia } from "@/lib/hub/contexto-de-cifras";
import { armarCifra, type CifraDeMetrica, type ExplicacionDeConcepto } from "@/lib/metricas/cifra";
import type { DetalleDeCifra } from "@/lib/queries/vista-metrica";

export const CONCEPTOS_DE_OBJETIVOS = ["cupos_vendidos", "leads", "leads_que_hacen_falta", "llevamos"] as const;
export type ConceptoDeObjetivos = (typeof CONCEPTOS_DE_OBJETIVOS)[number];
export type ExplicacionesDeObjetivos = Record<ConceptoDeObjetivos, ExplicacionDeConcepto>;
type ListaDeObjetivos = "cierres" | "leads";

export interface DatosParaCifrasDeObjetivos {
  leadsDeHoy: number | null;
  dia: { real: number; meta: number | null };
  semana: { real: number; meta: number | null };
  diasDeLaSemana: { dia: number; total: number };
  objetivoDeLeads: number | null;
  leadsQueHacenFalta: { valor: number | null; razon: string | null };
  leadsDeLaSemana: number | null;
}

export interface EntradaDeCifrasDeObjetivos {
  datos: DatosParaCifrasDeObjetivos;
  detalles?: Partial<Record<ListaDeObjetivos, DetalleDeCifra>>;
  evidencia?: Partial<Record<ListaDeObjetivos, FilasDeEvidencia>>;
  enlacesDeLaSemana?: { cupos: string; leads: string };
  explicaciones: ExplicacionesDeObjetivos;
  programa: string;
  lunes: string;
}

export interface CifrasDeObjetivos {
  cuposVendidos: CifraDeMetrica;
  leads: CifraDeMetrica;
  leadsQueHacenFalta: CifraDeMetrica;
  semana: { cupos: CifraDeMetrica; leads: CifraDeMetrica };
}

const fraccion = (llevamos: number, objetivo: number) => (objetivo > 0 ? pct(llevamos / objetivo) : "—");
const soloEnlace = (href: string | undefined, nombre: string, articulo: "los" | "las") =>
  href ? { href, nombre, articulo, total: null, filas: [] } : undefined;

export function cifrasDeObjetivos(e: EntradaDeCifrasDeObjetivos): CifrasDeObjetivos {
  const d = e.datos;
  const comun = {
    filtros: [["Programa", e.programa], ["Día", "Hoy"]] as Array<readonly [string, string]>,
    periodo: "hoy",
    enCurso: true,
  };
  const lista = (clave: ListaDeObjetivos, nombre: string, articulo: "los" | "las") =>
    listaDeDetalle(e.detalles?.[clave], e.evidencia?.[clave], { nombre, articulo });
  const cuposVendidos = armarCifra({
    concepto: "cupos_vendidos", explicacion: e.explicaciones.cupos_vendidos, valor: d.dia.real,
    lista: lista("cierres", "ventas", "las"),
    estado: d.dia.meta !== null && d.dia.meta > 0 ? { fuente: "esperado", llevamos: d.dia.real, esperado: d.dia.meta } : undefined,
    linea: d.dia.meta === null
      ? { antes: "Sin objetivo del día: la cohorte no tiene ventana de ventas" }
      : { antes: "Objetivo del día: ", cifra: num(d.dia.meta, 1), despues: ` · llevas el ${fraccion(d.dia.real, d.dia.meta)}` },
    ...comun,
  });
  const leadsDeHoy = d.leadsDeHoy ?? 0;
  const leads = armarCifra({
    concepto: "leads", explicacion: e.explicaciones.leads, valor: leadsDeHoy,
    lista: lista("leads", "leads", "los"),
    linea: d.objetivoDeLeads === null
      ? { antes: "Sin objetivo de leads por día: se define en la pestaña Programa" }
      : { antes: "Objetivo de leads: ", cifra: `${num(d.objetivoDeLeads, 0)} por día`, despues: ` · llevas el ${fraccion(leadsDeHoy, d.objetivoDeLeads)}` },
    ...comun,
  });
  const leadsQueHacenFalta = armarCifra({
    concepto: "leads_que_hacen_falta", explicacion: e.explicaciones.leads_que_hacen_falta,
    valor: d.leadsQueHacenFalta.valor,
    motivo: d.leadsQueHacenFalta.valor === null ? d.leadsQueHacenFalta.razon ?? "Todavía no hay con qué calcularlos" : undefined,
    linea: { antes: "por día" }, ...comun,
  });
  const { dia: diaHabil, total: diasHabiles } = d.diasDeLaSemana;
  const tiempo = diasHabiles > 0 ? diaHabil / diasHabiles : 0;
  const rango = `${fechaCorta(e.lunes)} a hoy`;
  const deLaSemana = {
    filtros: [["Programa", e.programa], ["Semana", rango]] as Array<readonly [string, string]>,
    periodo: `de la semana, del ${rango}`,
    enCurso: true,
  };
  const avance = (llevamos: number, meta: number, de: string, origenDeLaMeta: string) => ({
    llevamos, meta, esperado: meta * tiempo, fraccionDeTiempo: tiempo, de,
    ambito: "la semana", origenDeLaMeta, dias: "días hábiles de la semana",
  });
  const metaDeCupos = d.semana.meta !== null && d.semana.meta > 0 && diasHabiles > 0 ? d.semana.meta : null;
  const cupos = armarCifra({
    concepto: "llevamos", explicacion: e.explicaciones.llevamos, valor: d.semana.real,
    lista: soloEnlace(e.enlacesDeLaSemana?.cupos, "ventas de la semana", "las"),
    avance: metaDeCupos === null ? undefined : avance(d.semana.real, metaDeCupos, "cupos", "Se calcula: es la parte del objetivo del mes que toca esta semana."),
    estado: metaDeCupos === null || tiempo === 0 ? undefined : { fuente: "esperado", llevamos: d.semana.real, esperado: metaDeCupos * tiempo },
    linea: d.semana.meta === null ? { antes: "Sin objetivo de la semana: el mes no tiene ventana de ventas" } : undefined,
    ...deLaSemana,
  });
  const metaDeLeads = d.objetivoDeLeads !== null && d.objetivoDeLeads > 0 && diasHabiles > 0
    ? d.objetivoDeLeads * diasHabiles : null;
  const leadsSemana = armarCifra({
    concepto: "leads", explicacion: e.explicaciones.leads, valor: d.leadsDeLaSemana,
    motivo: d.leadsDeLaSemana === null ? "No se midieron los leads de la semana" : undefined,
    lista: soloEnlace(e.enlacesDeLaSemana?.leads, "leads de la semana", "los"),
    avance: metaDeLeads === null || d.leadsDeLaSemana === null ? undefined
      : avance(d.leadsDeLaSemana, metaDeLeads, "leads", `Es el objetivo de leads por día (${num(d.objetivoDeLeads!, 0)}) por los ${num(diasHabiles)} días hábiles de la semana.`),
    linea: d.objetivoDeLeads === null ? { antes: "Sin objetivo de leads por día: se define en la pestaña Programa" } : undefined,
    ...deLaSemana,
  });
  return { cuposVendidos, leads, leadsQueHacenFalta, semana: { cupos, leads: leadsSemana } };
}
