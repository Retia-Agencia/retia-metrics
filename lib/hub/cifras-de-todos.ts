import { formatearValor, type CifraDeMetrica } from "@/lib/metricas/cifra";

export type ConceptoSumableDeTodos =
  | "citas" | "shows" | "ventas" | "skus_vendidos"
  | "vendido" | "recaudado" | "por_cobrar" | "entro_a_caja"
  | "inversion" | "agendas" | "facturacion";

interface AporteDePrograma {
  nombre: string;
  cifra: CifraDeMetrica;
}

/**
 * El total de «Retia completa» en `/hub` (508): la suma de la MISMA cifra de cada programa, armada por su propio Hub.
 * El tipo del concepto solo admite conteos y dinero (ADR 0048): una tasa no se puede pasar. La lista del programa no
 * viaja al total: su evidencia es la lista de todos (`/hub/lista`), si se da.
 */
/** Suma únicamente cifras del mismo concepto y unidad; un dato ausente nunca aporta cero. */
export function sumarCifrasDeProgramas(e: {
  concepto: ConceptoSumableDeTodos;
  programas: readonly AporteDePrograma[];
  motivoSinDatos: string;
  lista?: { href: string; nombre: string; articulo?: "los" | "las" };
}): CifraDeMetrica {
  if (e.programas.length === 0) throw new Error("La suma necesita al menos un programa");
  const base = e.programas[0].cifra;
  if (base.concepto !== e.concepto) throw new Error("El concepto de la suma no coincide con sus cifras");
  if (e.programas.some(({ cifra }) => cifra.concepto !== base.concepto || cifra.unidad !== base.unidad)) {
    throw new Error("Solo se suman cifras del mismo concepto y unidad");
  }
  const conDato = e.programas.filter(({ cifra }) => cifra.valor !== null);
  const sinDato = e.programas.filter(({ cifra }) => cifra.valor === null).map(({ nombre }) => nombre);
  const valor = conDato.length === 0 ? null : conDato.reduce((suma, { cifra }) => suma + cifra.valor!, 0);
  // Un programa con su cifra «Parcial» deja parcial el total: la suma hereda su motivo, con el nombre del programa.
  const parciales = conDato.flatMap(({ nombre, cifra }) => cifra.parcial
    ? [`${nombre}: ${typeof cifra.parcial === "string" ? cifra.parcial : cifra.parcial.texto}`.replace(/\.?$/, ".")] : []);
  const motivos = [
    ...(valor !== null && sinDato.length > 0
      ? [`${sinDato.join(", ")} no ${sinDato.length === 1 ? "tiene" : "tienen"} dato en el periodo y no ${sinDato.length === 1 ? "suma" : "suman"}.`]
      : []),
    ...parciales,
  ];
  const parcial = valor !== null && motivos.length > 0 ? motivos.join(" ") : null;
  const nombres = e.programas.map(({ nombre }) => nombre).join(", ");
  const detalle = e.programas.map(({ nombre, cifra }) => `${nombre}: ${cifra.textoDelValor}`).join("; ");
  const textoDelValor = valor === null ? "—" : formatearValor(base.unidad, valor);
  return {
    ...base,
    concepto: e.concepto,
    valor,
    textoDelValor,
    vacio: valor === null,
    deMeta: null,
    estado: null,
    barra: null,
    linea: null,
    comparacion: null,
    etiquetas: parcial ? ["Parcial"] : [],
    parcial,
    ariaLabel: `${base.rotulo}: ${textoDelValor}`,
    explicacion: {
      ...base.explicacion,
      // Los filtros del programa (periodo, cohorte, área) se conservan; «Programa» pasa a la lista de los que suman.
      filtros: [["Programas", nombres] as const, ...base.explicacion.filtros.filter(([nombre]) => nombre !== "Programa" && nombre !== "Programas")],
      lectura: [
        ...(valor === null ? [["—", `No se puede calcular. ${e.motivoSinDatos}. «—» nunca significa cero.`] as const] : []),
        ...(parcial ? [["Parcial", parcial] as const] : []),
        ["Suma de programas", detalle],
      ],
      evidencia: e.lista ? {
        href: e.lista.href,
        boton: valor === null ? null : `Ver ${e.lista.articulo ?? "las"} ${e.lista.nombre}`,
        filas: [],
        nota: null,
      } : null,
    },
  };
}
