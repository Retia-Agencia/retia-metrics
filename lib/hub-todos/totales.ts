import type { ProgramaVisible } from "@/lib/auth/alcance";
import { cifrasDeTotalesDePauta } from "@/lib/hub/cifras-de-pauta-de-todos";
import { sumarCifrasDeProgramas, type ConceptoSumableDeTodos } from "@/lib/hub/cifras-de-todos";
import type { CifraDeMetrica } from "@/lib/metricas/cifra";
import type { DatosDelHubDeTodos } from "./cargar-datos";
import type { FiltrosDeTodos } from "./filtros";
import { urlDeListaTodos } from "./navegacion";

/**
 * Los totales de «Retia completa» en `/hub`: qué conceptos se suman entre programas y cómo se separa la caja por moneda.
 * Vive aquí y no en la página porque es una regla de negocio (programa como frontera, moneda visible): la página solo
 * pinta lo que esta función decide. Va en `lib/hub-todos` y no en `lib/hub` porque depende de `DatosDelHubDeTodos`.
 */
const NOMBRE_DE_LA_LISTA = { citas: "citas", realizadas: "llamadas realizadas", ventas: "ventas" } as const;

function sumar(concepto: ConceptoSumableDeTodos, programas: readonly { programa: ProgramaVisible; cifra: CifraDeMetrica }[], motivo: string, lista?: Parameters<typeof sumarCifrasDeProgramas>[0]["lista"]) {
  return sumarCifrasDeProgramas({
    concepto,
    motivoSinDatos: motivo,
    programas: programas.map(({ programa, cifra }) => ({ nombre: programa.nombre, cifra })),
    lista,
  });
}

/** `conListas`: el rol abre listas (el paid trafficker no, como en el Hub de un programa): sin él, el total no enlaza. */
export function totalesDeTodos(datos: DatosDelHubDeTodos, origen: string, hoy: string, conListas: boolean, filtros: FiltrosDeTodos): CifraDeMetrica[] {
  if (datos.seccion === "comercial") {
    const periodo = datos.elegido.contexto.periodo;
    const total = (concepto: "citas" | "shows" | "ventas", campo: "citas" | "realizadas" | "ventas", metrica: "agendas" | "shows" | "cierres") => sumar(
      concepto,
      datos.programas.map((programa) => ({ programa: programa.programa, cifra: programa.cifras.dia[campo] })),
      "Ningún programa tiene dato en el periodo",
      conListas ? { href: urlDeListaTodos({ metrica, periodo, origen, filtros }), nombre: NOMBRE_DE_LA_LISTA[campo], articulo: "las" } : undefined,
    );
    return [total("citas", "citas", "agendas"), total("shows", "realizadas", "shows"), total("ventas", "ventas", "cierres")];
  }
  if (datos.seccion === "dinero") {
    const periodo = datos.elegido.contexto.periodo;
    const total = (concepto: "skus_vendidos" | "vendido" | "recaudado" | "por_cobrar", campo: "skusVendidos" | "vendido" | "recaudado" | "porCobrar") => sumar(
      concepto,
      datos.programas.map((programa) => ({ programa: programa.programa, cifra: programa.cifras.cifras[campo] })),
      "Ningún programa tiene dato en el periodo",
      concepto === "skus_vendidos" || !conListas ? undefined : { href: urlDeListaTodos({ metrica: "contratado", periodo, origen, filtros }), nombre: "líneas", articulo: "las" },
    );
    const monedas = [...new Set(datos.programas.flatMap((programa) => programa.cifras.cifras.entroACaja.map((cifra) => cifra.unidad)))];
    const caja = monedas.map((moneda) => {
      const base = datos.programas.flatMap((programa) => programa.cifras.cifras.entroACaja).find((cifra) => cifra.unidad === moneda)!;
      return sumar(
      "entro_a_caja",
      datos.programas.map((programa) => {
        const cifra = programa.cifras.cifras.entroACaja.find((candidata) => candidata.unidad === moneda)
          ?? { ...base, valor: null, textoDelValor: "—" };
        return { programa: programa.programa, cifra };
      }),
      `Ningún programa tiene caja en ${moneda.toUpperCase()} en el periodo`,
      conListas ? { href: urlDeListaTodos({ metrica: "caja", periodo, origen, moneda: moneda.toUpperCase(), filtros }), nombre: "abonos y devoluciones", articulo: "los" } : undefined,
    );
    });
    return [
      total("skus_vendidos", "skusVendidos"),
      total("vendido", "vendido"),
      total("recaudado", "recaudado"),
      total("por_cobrar", "porCobrar"),
      ...caja,
    ];
  }
  if (datos.seccion === "pauta") {
    return cifrasDeTotalesDePauta({
      programas: datos.programas,
      rango: datos.elegido.contexto.seleccion.rango,
      hoy,
    });
  }
  return [];
}
