import type { ProgramaVisible } from "@/lib/auth/alcance";
import { veEquipoComercial, type Rol } from "@/lib/auth/roles";
import type { Db } from "@/lib/db/tipos";
import { cargarDatosDelHubDelPrograma } from "@/lib/hub-programa/cargar-datos";
import { cifrasComercialesDelPrograma, cifrasDeDineroDelPrograma, cifrasDeObjetivosDelPrograma } from "@/lib/hub-programa/cifras-del-programa";
import type { SeccionDelHub } from "@/lib/nav";
import { parametrosDeComparaciones, parsearPeriodoUrl, periodoPorDefectoDelHub } from "@/lib/periodo";
import { cargarPautasSemanales } from "@/lib/queries/hechos/pauta-semanal";
import { armarDatosDeObjetivos, rangoDeLaSemana } from "@/lib/queries/objetivos";
import { ventanaRitmoDeUrl } from "@/lib/queries/proyeccion";
import { resolverContextosDeVista, type EntradaDeVista } from "@/lib/queries/vista-dashboard";
import { TODAS_LAS_COHORTES } from "@/lib/queries/cohorte-del-hub";
import type { FiltrosDeTodos } from "@/lib/hub-todos/filtros";

type Busqueda = Record<string, string | string[] | undefined>;

function texto(valor: string | string[] | undefined): string | undefined {
  return typeof valor === "string" && valor !== "" ? valor : undefined;
}

/**
 * `/hub` no compara (514): la franja y la tabla nunca muestran el cambio, así que una comparación de un enlace viejo
 * solo cambiaría el detalle de abajo y no habría control para quitarla. Se descartan sus claves antes de leer el periodo.
 */
function sinComparaciones(busqueda: Busqueda): Busqueda {
  const limpia = { ...busqueda };
  for (const clave of Object.keys(parametrosDeComparaciones([]))) delete limpia[clave];
  return limpia;
}

interface EntradaDelHubDeTodos {
  programas: ProgramaVisible[];
  rol: Rol | null;
  busqueda: Busqueda;
  seccion: SeccionDelHub;
  hoy: string;
  origen: string;
  elegido?: string;
  filtros?: FiltrosDeTodos;
}

export async function contextosDelHubDeTodos(db: Db, entrada: EntradaDelHubDeTodos) {
  const programas = entrada.filtros?.incluidos ?? entrada.programas;
  const elegido = programas.find((programa) => programa.slug === entrada.elegido) ?? programas[0];
  if (!elegido) throw new Error("El Hub de todos necesita al menos un programa visible");
  const ventanaRitmo = ventanaRitmoDeUrl(entrada.busqueda.ritmo);
  const seccion = entrada.seccion;
  const esObjetivos = seccion === "objetivos";
  const entradasDeVista = programas.map((programa): EntradaDeVista => seccion === "objetivos"
    ? { programId: programa.id, hoy: entrada.hoy, periodo: { preset: "hoy" }, preset: "hoy", claveCloser: null }
    : {
        programId: programa.id,
        hoy: entrada.hoy,
        periodo: parsearPeriodoUrl(sinComparaciones(entrada.busqueda), {
          porDefecto: periodoPorDefectoDelHub(seccion, { todos: false }),
        }),
        // El filtro global ya fue traducido a la cohorte propia de este programa; «todas» conserva su vida completa.
        filtroDeCohorte: { parametro: entrada.filtros?.cohortePorPrograma.get(programa.id) ?? TODAS_LAS_COHORTES },
        filtrosDeSku: { nombreDeSku: entrada.filtros?.nombreDeSku },
        preset: texto(entrada.busqueda.rango) ?? "hoy",
        desde: texto(entrada.busqueda.desde),
        hasta: texto(entrada.busqueda.hasta),
        claveCloser: null,
      });
  // Una resolución para todos los programas (438): sus lecturas no crecen con el número de programas.
  const contextos = resolverContextosDeVista(entradasDeVista, db);
  const bases = await Promise.all(programas.map(async (programa, i) => {
    const entradaDeVista = entradasDeVista[i];
    // La promesa de SU contexto: Objetivos arranca a la par, como cuando cada programa resolvía el suyo.
    const contextoPendiente = contextos.then((todos) => todos[i]);
    const datosDeObjetivos = esObjetivos
      ? armarDatosDeObjetivos({ programId: programa.id, hoy: entrada.hoy, ventanaRitmo, contexto: contextoPendiente }, db)
      : null;
    const contexto = await contextoPendiente;
    return { programa, entradaDeVista, contexto, datosDeObjetivos };
  }));
  return { elegido, ventanaRitmo, bases };
}

type ContextosDelHubDeTodos = Awaited<ReturnType<typeof contextosDelHubDeTodos>>;

/** La entrada del cargador de un programa del Hub de todos: el mismo cargador de su Hub, sin «Configurar» ni «Ver solo». */
export function entradaDelProgramaDeTodos(
  entrada: Pick<EntradaDelHubDeTodos, "rol" | "busqueda" | "hoy" | "origen">,
  ventanaRitmo: ContextosDelHubDeTodos["ventanaRitmo"],
  base: ContextosDelHubDeTodos["bases"][number],
  seccion: SeccionDelHub,
) {
  return {
    programa: base.programa,
    rol: entrada.rol,
    busqueda: entrada.busqueda,
    seccion,
    hoy: entrada.hoy,
    ventanaRitmo,
    entradaDeVista: base.entradaDeVista,
    contexto: base.contexto,
    datosDeObjetivos: base.datosDeObjetivos,
    origen: entrada.origen,
    configurar: null,
    corte: null,
  };
}

export async function cargarDatosDelHubDeTodos(
  db: Db,
  entrada: EntradaDelHubDeTodos,
  /** La cabecera de `/hub` ya los pidió para pintar el periodo: se reutilizan, nunca se resuelven dos veces. */
  contextos: ContextosDelHubDeTodos | Promise<ContextosDelHubDeTodos> = contextosDelHubDeTodos(db, entrada),
) {
  const { elegido, ventanaRitmo, bases } = await contextos;

  if (entrada.seccion === "pauta") {
    // 438: la tabla de todos los programas en una lectura por conjunto, cada uno con su rango y su cohorte.
    const semanales = await cargarPautasSemanales(db, bases.map((base) => ({
      programId: base.programa.id,
      rango: base.contexto.seleccion.rango,
      hoy: entrada.hoy,
      cohorteId: base.contexto.filtroDeCohorte.cohorteId,
      paso: "semana" as const,
    })));
    const programas = bases.map((base, i) => ({ ...base, semanal: semanales[i] }));
    const seleccionado = programas.find(({ programa }) => programa.id === elegido.id)!;
    const datos = await cargarDatosDelHubDelPrograma(db, entradaDelProgramaDeTodos(entrada, ventanaRitmo, seleccionado, "pauta"));
    if (datos.seccion !== "pauta") throw new Error("El cargador no devolvió Pauta");
    return { seccion: "pauta", programas, elegido: { ...seleccionado, datos }, ventanaRitmo } as const;
  }

  if (entrada.seccion === "comercial") {
    const programas = await Promise.all(bases.map(async (base) => {
      const datos = await cargarDatosDelHubDelPrograma(db, entradaDelProgramaDeTodos(entrada, ventanaRitmo, base, "comercial"));
      if (datos.seccion !== "comercial") throw new Error("El cargador no devolvió Comercial");
      return {
        ...base,
        datos,
        cifras: cifrasComercialesDelPrograma({
          datos,
          programa: base.programa,
          hoy: entrada.hoy,
          origen: entrada.origen,
          veEquipo: veEquipoComercial(entrada.rol),
        }),
      };
    }));
    return { seccion: "comercial", programas, elegido: programas.find((p) => p.programa.id === elegido.id)!, ventanaRitmo } as const;
  }

  if (entrada.seccion === "dinero") {
    const programas = await Promise.all(bases.map(async (base) => {
      const datos = await cargarDatosDelHubDelPrograma(db, entradaDelProgramaDeTodos(entrada, ventanaRitmo, base, "dinero"));
      if (datos.seccion !== "dinero") throw new Error("El cargador no devolvió Dinero");
      return { ...base, datos, cifras: cifrasDeDineroDelPrograma({ datos, programa: base.programa, hoy: entrada.hoy }) };
    }));
    return { seccion: "dinero", programas, elegido: programas.find((p) => p.programa.id === elegido.id)!, ventanaRitmo } as const;
  }

  const programas = await Promise.all(bases.map(async (base) => {
    const datos = await cargarDatosDelHubDelPrograma(db, entradaDelProgramaDeTodos(entrada, ventanaRitmo, base, "objetivos"));
    if (datos.seccion !== "objetivos") throw new Error("El cargador no devolvió Objetivos");
    return {
      ...base,
      datos,
      cifras: cifrasDeObjetivosDelPrograma({
        objetivos: datos.objetivos,
        programa: base.programa.nombre,
        lunes: rangoDeLaSemana(entrada.hoy).desde,
        detalles: datos.detalles,
        evidencia: datos.evidencia,
      }),
    };
  }));
  return { seccion: "objetivos", programas, elegido: programas.find((p) => p.programa.id === elegido.id)!, ventanaRitmo } as const;
}

export type DatosDelHubDeTodos = Awaited<ReturnType<typeof cargarDatosDelHubDeTodos>>;
