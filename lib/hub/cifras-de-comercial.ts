/**
 * Hub › Comercial como Cifras (ticket 419, enmienda del 13-nov, fase E-2).
 *
 * Recibe lo que la página YA consultó (`VistaDelDashboard` y los detalles de cada lista) y lo
 * vuelve `CifraDeMetrica`. No consulta la base ni recalcula: el valor de cada cifra es el campo de la vista que hoy
 * pinta la pantalla, y las partes de cada tasa son las del grupo de citas que trae la consulta (N1).
 *
 * El TEXTO de cada concepto llega por `explicaciones` y no vive aquí: es de la ficha del concepto (E-1), y quien llama
 * le pone el universo de la pestaña (DC-2). La proyección por rol tampoco se decide aquí: a quien no abre listas le
 * llegan los detalles sin enlace (`sinListas`) y la cifra sale sin evidencia.
 *
 * Módulo PURO (solo importa tipos de `lib/queries/`): su salida viaja como props a un componente cliente.
 */
import {
  comparacionCon as comparar, enCurso as estaEnCurso, filtrosDelHub as filtrosDe, listaDeDetalle as listaDe, periodoEnPalabras,
  type ContextoDelHub, type FilasDeEvidencia,
} from "@/lib/hub/contexto-de-cifras";
import { num } from "@/lib/format";
import { armarCifra, lineaDeBase, type CifraDeMetrica, type ExplicacionDeConcepto } from "@/lib/metricas/cifra";
import { entradaDesdeRazon } from "@/lib/metricas/razon-a-cifra";
import type { EmbudoDelRango } from "@/lib/queries/dashboard";
import type { ShowPorCita } from "@/lib/queries/tasa-show-por-cita";
import { codigoDeCloser, enlaceDeCitasConfirmadas, type DetalleDeCifra } from "@/lib/queries/vista-metrica";

/** Los conceptos de Comercial que este módulo pinta. El texto de cada uno lo entrega quien llama. */
export const CONCEPTOS_DE_COMERCIAL = [
  "citas", "citas_confirmadas", "shows", "ventas", "show_por_cita", "ventas_sobre_llamadas", "ventas_sobre_citas",
  "asistencia", "cierre_de_ventas", "cita_a_venta", "citas_sin_marcar", "vendido", "recaudado", "por_cobrar",
] as const;
type ConceptoDeComercial = (typeof CONCEPTOS_DE_COMERCIAL)[number];
export type ExplicacionesDeComercial = Record<ConceptoDeComercial, ExplicacionDeConcepto>;

/** Las listas que abre Comercial: las cinco primeras filas de cada una, ya escritas, las lee la página. */
type ListaDeComercial = "agendas" | "shows" | "citas_sin_marcar" | "grupo_citas" | "grupo_shows" | "grupo_pendientes" | "cierres";

export type ContextoDeComercial = ContextoDelHub;

const BASE_DE_LAS_TASAS = "personas ya tienen resultado marcado";
const MOTIVO_SIN_CITAS = "Sin citas en el periodo";

// ---------------------------------------------------------------------------------------------------------------
// El día: las seis cifras del Excel, con el mismo valor para pantalla y MCP.

/** Qué tan completa está una tasa del día: la misma forma `{estado, razon}` que la celda de Pauta; `razon` dice por qué falta o es parcial. */
export interface CoberturaDeTasa {
  /** Proporción de lo necesario que sí está cubierto; null cuando no hay base. */
  cobertura: number | null;
  estado: "ok" | "parcial" | "sin_dato";
  razon: string | null;
}

export interface CifrasDelDia {
  citas: CifraDeMetrica;
  /** La línea «Confirmadas» del panel de Citas (421): de esas mismas citas, las que el closer marcó confirmadas. */
  confirmadas: CifraDeMetrica;
  realizadas: CifraDeMetrica;
  ventas: CifraDeMetrica;
  showPorCita: CifraDeMetrica;
  ventasSobreLlamadas: CifraDeMetrica;
  ventasSobreCitas: CifraDeMetrica;
  partes: {
    showPorCita: readonly [number, number];
    ventasSobreLlamadas: readonly [number, number];
    ventasSobreCitas: readonly [number, number];
  };
  coberturas: {
    showPorCita: CoberturaDeTasa;
    ventasSobreLlamadas: CoberturaDeTasa;
    ventasSobreCitas: CoberturaDeTasa;
  };
}

export interface EntradaDeCifrasDelDia {
  embudo: EmbudoDelRango;
  showPorCita: ShowPorCita;
  detalles?: Partial<Record<ListaDeComercial, DetalleDeCifra>>;
  evidencia?: Partial<Record<ListaDeComercial, FilasDeEvidencia>>;
  explicaciones: ExplicacionesDeComercial;
  contexto: ContextoDeComercial;
}

export function cifrasDelDia(e: EntradaDeCifrasDelDia): CifrasDelDia {
  const filtros = filtrosDe(e.contexto);
  const periodo = periodoEnPalabras(e.contexto);
  const enCurso = estaEnCurso(e.contexto);
  const comun = { filtros, periodo, enCurso };
  const listaSinMarcar = listaDe(e.detalles?.citas_sin_marcar, e.evidencia?.citas_sin_marcar, { nombre: "citas sin resultado", articulo: "las" });
  const partesShow = [e.showPorCita.realizadas, e.showPorCita.citasQueYaDebianOcurrir] as const;
  const partesLlamadas = [e.embudo.cierres, e.embudo.llamadasConShow] as const;
  const partesCitas = [e.embudo.cierres, e.embudo.agendas] as const;
  const razon = (partes: readonly [number, number], motivo: string) => entradaDesdeRazon({
    valor: partes[1] === 0 ? null : partes[0] / partes[1],
    base: partes[1], faltan: 0, motivo: partes[1] === 0 ? motivo : null,
  });
  const listaDeCitas = listaDe(e.detalles?.agendas, e.evidencia?.agendas, { nombre: "citas", articulo: "las" });
  const sinCitas = e.embudo.agendas === 0;
  const { citasQueYaDebianOcurrir: debidas, sinMarcar } = e.showPorCita;
  const razonEnCurso = "El periodo sigue en curso: faltan citas por ocurrir.";
  const coberturaDe = (valor: number | null, motivoSinDato: string, cobertura: number | null, razonParcial: string | null): CoberturaDeTasa => {
    if (valor === null) return { cobertura: null, estado: "sin_dato", razon: motivoSinDato };
    const razon = razonParcial ?? (enCurso ? razonEnCurso : null);
    return { cobertura, estado: razon ? "parcial" : "ok", razon };
  };
  const coberturaDeResultados = debidas === 0 ? null : (debidas - sinMarcar) / debidas;
  const razonSinResultado = sinMarcar > 0 ? `${num(sinMarcar)} sin resultado` : null;
  const motivoSinShow = debidas === 0
    ? "Sin citas que ya debían ocurrir o ya ocurrieron en el periodo" : "Todas las citas debidas siguen sin resultado";
  const motivoSinLlamadas = debidas > 0 && sinMarcar === debidas ? "Todas las citas debidas siguen sin resultado" : "Sin llamadas realizadas en el periodo";
  return {
    citas: armarCifra({
      concepto: "citas", explicacion: e.explicaciones.citas, valor: e.embudo.agendas, lista: listaDeCitas, ...comun,
    }),
    confirmadas: armarCifra({
      concepto: "citas_confirmadas", explicacion: e.explicaciones.citas_confirmadas, valor: e.embudo.confirmadas,
      // Sin citas no hay «de N»: un «0 de 0» aparenta una tasa que no existe. El conteo en sí sí es 0.
      linea: sinCitas ? undefined : { antes: "de ", cifra: num(e.embudo.agendas) },
      // Sin filas: la lista es la de Citas con el filtro, y sus primeras filas no se leen otra vez (0 consultas nuevas).
      lista: listaDeCitas
        ? { href: enlaceDeCitasConfirmadas(listaDeCitas.href), total: e.embudo.confirmadas, filas: [], nombre: "citas confirmadas", articulo: "las" }
        : undefined,
      ...comun,
    }),
    realizadas: armarCifra({
      concepto: "shows", explicacion: e.explicaciones.shows, valor: e.embudo.llamadasConShow,
      parcial: e.showPorCita.sinMarcar > 0 && listaSinMarcar
        ? { texto: `${num(e.showPorCita.sinMarcar)} sin resultado`, lista: { href: listaSinMarcar.href, nombre: listaSinMarcar.nombre } }
        : undefined,
      lista: listaDe(e.detalles?.shows, e.evidencia?.shows, { nombre: "llamadas realizadas", articulo: "las" }), ...comun,
    }),
    ventas: armarCifra({
      concepto: "ventas", explicacion: e.explicaciones.ventas, valor: e.embudo.cierres,
      lista: listaDe(e.detalles?.cierres, e.evidencia?.cierres, { nombre: "ventas", articulo: "las" }), ...comun,
    }),
    showPorCita: armarCifra({
      concepto: "show_por_cita", explicacion: e.explicaciones.show_por_cita,
      valor: e.showPorCita.porcentaje,
      motivo: e.showPorCita.porcentaje === null
        ? motivoSinShow
        : undefined,
      parcial: e.showPorCita.porcentaje !== null && e.showPorCita.sinMarcar > 0
        ? `${num(e.showPorCita.sinMarcar)} sin resultado`
        : undefined,
      partes: partesShow, linea: lineaDeBase(partesShow, e.showPorCita.porcentaje),
      lista: listaDe(e.detalles?.shows, e.evidencia?.shows, { nombre: "llamadas realizadas", articulo: "las", parte: "arriba" }), ...comun,
    }),
    ventasSobreLlamadas: armarCifra({
      concepto: "ventas_sobre_llamadas", explicacion: e.explicaciones.ventas_sobre_llamadas,
      ...razon(partesLlamadas, motivoSinLlamadas),
      // El denominador (llamadas realizadas) depende del resultado de la cita: con citas sin marcar la tasa es parcial, como show por cita.
      parcial: partesLlamadas[1] > 0 && e.showPorCita.sinMarcar > 0 ? `${num(e.showPorCita.sinMarcar)} sin resultado` : undefined,
      partes: partesLlamadas, linea: lineaDeBase(partesLlamadas, partesLlamadas[1] === 0 ? null : partesLlamadas[0] / partesLlamadas[1]),
      lista: listaDe(e.detalles?.cierres, e.evidencia?.cierres, { nombre: "ventas", articulo: "las", parte: "arriba" }), ...comun,
    }),
    ventasSobreCitas: armarCifra({
      concepto: "ventas_sobre_citas", explicacion: e.explicaciones.ventas_sobre_citas,
      ...razon(partesCitas, MOTIVO_SIN_CITAS), partes: partesCitas, linea: lineaDeBase(partesCitas, partesCitas[1] === 0 ? null : partesCitas[0] / partesCitas[1]),
      lista: listaDe(e.detalles?.cierres, e.evidencia?.cierres, { nombre: "ventas", articulo: "las", parte: "arriba" }), ...comun,
    }),
    partes: { showPorCita: partesShow, ventasSobreLlamadas: partesLlamadas, ventasSobreCitas: partesCitas },
    coberturas: {
      showPorCita: coberturaDe(e.showPorCita.porcentaje, motivoSinShow, coberturaDeResultados, razonSinResultado),
      ventasSobreLlamadas: coberturaDe(partesLlamadas[1] === 0 ? null : partesLlamadas[0] / partesLlamadas[1], motivoSinLlamadas, coberturaDeResultados, partesLlamadas[1] > 0 ? razonSinResultado : null),
      ventasSobreCitas: coberturaDe(partesCitas[1] === 0 ? null : partesCitas[0] / partesCitas[1], MOTIVO_SIN_CITAS, 1, null),
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Cifras clave

export interface EntradaDeCifrasClave {
  embudo: EmbudoDelRango;
  /** El embudo del periodo de comparación, solo si se pidió comparar. */
  anterior?: EmbudoDelRango | null;
  /** Contra qué se compara, en palabras: "el periodo anterior", "C5 al mismo día". Nunca "periodo B". */
  referencia?: string;
  detalles?: Partial<Record<ListaDeComercial, DetalleDeCifra>>;
  evidencia?: Partial<Record<ListaDeComercial, FilasDeEvidencia>>;
  explicaciones: ExplicacionesDeComercial;
  contexto: ContextoDeComercial;
}

export interface CifrasClaveDeComercial {
  citas: CifraDeMetrica;
  asistencia: CifraDeMetrica;
  cierreDeVentas: CifraDeMetrica;
  citaAVenta: CifraDeMetrica;
  /** Solo si hay citas pasadas sin resultado: es el aviso que hoy acompaña a las tasas. */
  sinMarcar: CifraDeMetrica | null;
}

interface PartesDelGrupo {
  embudo: EmbudoDelRango;
  anterior?: EmbudoDelRango | null;
  referencia?: string;
  detalles?: Partial<Record<ListaDeComercial, DetalleDeCifra>>;
  evidencia?: Partial<Record<ListaDeComercial, FilasDeEvidencia>>;
  filtros: Array<readonly [string, string]>;
  periodo: string;
  enCurso: boolean;
  /**
   * Las cifras clave del programa avisan «parcial» con la regla del grupo de citas (más del 10 % sin marcar,
   * `UMBRAL_SIN_MARCAR`), igual que la tarjeta que reemplazan. Las filas por closer y Hoy no la usan.
   */
  avisarSinMarcarDelGrupo?: boolean;
}

/** El aviso de la tarjeta vieja, en una frase: solo si la razón no trae ya el suyo. */
function parcialDelGrupo(p: PartesDelGrupo, deLaRazon: { valor?: number | null; parcial?: string | { texto: string } }): string | undefined {
  if (typeof deLaRazon.parcial === "string") return deLaRazon.parcial;
  const g = p.embudo.grupo;
  if (!p.avisarSinMarcarDelGrupo || !g.parcial || deLaRazon.valor == null) return undefined;
  return `Calculado sobre ${num(g.deals)} de ${num(g.deals + g.sinMarcar)} personas: ${num(g.sinMarcar)} con su cita sin marcar.`;
}

const comunDe = (p: PartesDelGrupo) => ({ filtros: p.filtros, periodo: p.periodo, enCurso: p.enCurso });
const referenciaDe = (p: PartesDelGrupo) => (p.anterior ? p.referencia : undefined);

// Las tres tasas del grupo de citas, las mismas para el programa, para la fila de un closer y para el día de Hoy.

function cifraDeAsistencia(p: PartesDelGrupo, explicacion: ExplicacionDeConcepto): CifraDeMetrica {
  const g = p.embudo.grupo;
  const deLaRazon = entradaDesdeRazon(p.embudo.razonShow, { base: BASE_DE_LAS_TASAS });
  return armarCifra({
    concepto: "asistencia",
    explicacion,
    ...deLaRazon,
    parcial: parcialDelGrupo(p, deLaRazon),
    partes: [g.conShow, g.deals],
    comparacion: comparar(referenciaDe(p), p.anterior?.razonShow.valor),
    lista: listaDe(p.detalles?.grupo_citas, p.evidencia?.grupo_citas, { nombre: "personas con resultado marcado", articulo: "las", parte: "abajo" }),
    ...comunDe(p),
  });
}

function cifraDeCierreDeVentas(p: PartesDelGrupo, explicacion: ExplicacionDeConcepto): CifraDeMetrica {
  const g = p.embudo.grupo;
  const deLaRazon = entradaDesdeRazon(p.embudo.razonCierre, { base: BASE_DE_LAS_TASAS });
  return armarCifra({
    concepto: "cierre_de_ventas",
    explicacion,
    ...deLaRazon,
    parcial: parcialDelGrupo(p, deLaRazon),
    partes: [g.vendidos, g.conShow],
    comparacion: comparar(referenciaDe(p), p.anterior?.razonCierre.valor),
    lista: listaDe(p.detalles?.grupo_shows, p.evidencia?.grupo_shows, { nombre: "personas con cita realizada", articulo: "las", parte: "abajo" }),
    ...comunDe(p),
  });
}

function cifraDeCitaAVenta(p: PartesDelGrupo, explicacion: ExplicacionDeConcepto): CifraDeMetrica {
  const g = p.embudo.grupo;
  const deLaRazon = entradaDesdeRazon(g.razonAgendaAVenta, { base: BASE_DE_LAS_TASAS });
  return armarCifra({
    concepto: "cita_a_venta",
    explicacion,
    // El valor es el campo que hoy pinta la pantalla; de la razón del grupo solo sale si es parcial.
    valor: p.embudo.agendaAVenta,
    motivo: p.embudo.agendaAVenta === null ? g.razonAgendaAVenta.motivo ?? MOTIVO_SIN_CITAS : undefined,
    parcial: p.embudo.agendaAVenta === null ? undefined : deLaRazon.parcial,
    partes: [g.vendidos, g.deals],
    comparacion: comparar(referenciaDe(p), p.anterior?.agendaAVenta),
    lista: listaDe(p.detalles?.grupo_citas, p.evidencia?.grupo_citas, { nombre: "personas del grupo de citas", articulo: "las", parte: "abajo" }),
    ...comunDe(p),
  });
}

function tasasDelGrupo(p: PartesDelGrupo, x: ExplicacionesDeComercial): Pick<CifrasClaveDeComercial, "asistencia" | "cierreDeVentas" | "citaAVenta"> {
  return {
    asistencia: cifraDeAsistencia(p, x.asistencia),
    cierreDeVentas: cifraDeCierreDeVentas(p, x.cierre_de_ventas),
    citaAVenta: cifraDeCitaAVenta(p, x.cita_a_venta),
  };
}

/** Las citas pasadas sin resultado del grupo: `null` si no hay ninguna. */
function cifraSinMarcar(p: PartesDelGrupo, explicacion: ExplicacionDeConcepto): CifraDeMetrica | null {
  const sinMarcar = p.embudo.grupo.sinMarcar;
  if (sinMarcar <= 0) return null;
  return armarCifra({
    concepto: "citas_sin_marcar",
    explicacion,
    valor: sinMarcar,
    filtros: p.filtros,
    periodo: p.periodo,
    lista: listaDe(p.detalles?.grupo_pendientes, p.evidencia?.grupo_pendientes, { nombre: "personas con cita sin marcar", articulo: "las" }),
  });
}

export function cifrasClaveDeComercial(e: EntradaDeCifrasClave): CifrasClaveDeComercial {
  const c = e.contexto;
  const partes: PartesDelGrupo = {
    embudo: e.embudo,
    anterior: e.anterior,
    referencia: e.referencia,
    detalles: e.detalles,
    evidencia: e.evidencia,
    filtros: filtrosDe(c),
    periodo: periodoEnPalabras(c),
    enCurso: estaEnCurso(c),
    avisarSinMarcarDelGrupo: true,
  };
  return {
    citas: armarCifra({
      concepto: "citas",
      explicacion: e.explicaciones.citas,
      valor: e.embudo.agendas,
      comparacion: comparar(e.anterior ? e.referencia : undefined, e.anterior?.agendas),
      lista: listaDe(e.detalles?.agendas, e.evidencia?.agendas, { nombre: "citas", articulo: "las" }),
      filtros: partes.filtros,
      periodo: partes.periodo,
      enCurso: partes.enCurso,
    }),
    ...tasasDelGrupo(partes, e.explicaciones),
    sinMarcar: cifraSinMarcar(partes, e.explicaciones.citas_sin_marcar),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// La tabla de closers: cada celda, una Cifra.

/** Lo que la tabla necesita de una fila del comparativo (`VistaDelDashboard["comparativo"][number]`). */
type FilaDelComparativo = EmbudoDelRango & { clave: string; closerId: string | null };

export interface EntradaDeCifrasDeCloser {
  fila: FilaDelComparativo;
  citasSinResultado?: DetalleDeCifra;
  detalles?: Partial<Record<ListaDeComercial, DetalleDeCifra>>;
  evidencia?: Partial<Record<ListaDeComercial, FilasDeEvidencia>>;
  explicaciones: ExplicacionesDeComercial;
  contexto: ContextoDeComercial;
}

export interface CifrasDeCloser {
  clave: string;
  closer: string;
  asistencia: CifraDeMetrica;
  cierreDeVentas: CifraDeMetrica;
  citaAVenta: CifraDeMetrica;
  citasSinResultado: CifraDeMetrica;
}

export function cifrasDeCloser(e: EntradaDeCifrasDeCloser): CifrasDeCloser {
  const c = e.contexto;
  const closer = e.fila.closerId ?? "Sin closer";
  const filtros = filtrosDe(c, closer);
  const periodo = periodoEnPalabras(c);
  const enCurso = estaEnCurso(c);
  const valor = e.citasSinResultado?.resumen.grupos
    .filter((grupo) => grupo.claveCloser === e.fila.clave)
    .reduce((total, grupo) => total + grupo.cantidad, 0) ?? 0;
  const lista = e.citasSinResultado?.resumen.disponible && e.citasSinResultado.href
    ? (() => {
        const [ruta, consulta = ""] = e.citasSinResultado.href.split("?");
        const parametros = new URLSearchParams(consulta);
        parametros.set("closer", codigoDeCloser(e.fila.clave));
        return { href: `${ruta}?${parametros}`, total: valor, filas: [], nombre: "citas sin resultado", articulo: "las" as const };
      })()
    : undefined;
  const partes: PartesDelGrupo = {
    embudo: e.fila, detalles: e.detalles, evidencia: e.evidencia, filtros, periodo, enCurso,
  };
  return {
    clave: e.fila.clave,
    closer,
    ...tasasDelGrupo(partes, e.explicaciones),
    citasSinResultado: armarCifra({
      concepto: "citas_sin_marcar",
      explicacion: e.explicaciones.citas_sin_marcar,
      valor,
      lista,
      filtros,
      periodo,
      enCurso,
    }),
  };
}
