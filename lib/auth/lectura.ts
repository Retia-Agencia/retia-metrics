import { alcanceDeDealsDeRol } from "./alcance-deals";
import {
  abreFichaDeLead, abreOperacion, administraGlobal, administraUsuarios, esAccesoTotal, esAdministrador, manejaPauta,
  leePrograma, marcaOnboardingDelPrograma, puedeVerOperacion, trabajaContenido, veEquipoComercial, veLeadsDePauta,
  veTableroDelPrograma, veTodosLosDuenos, type Rol,
} from "./roles";

/**
 * Lo que una persona puede leer por SQL (`consultar_datos`, ADR 0135). `fijar_alcance` las guarda en la transacción y
 * cada vista de `mcp_lectura` y `mcp_tablas` filtra con ellas: la base nunca compara roles.
 * La columna booleana de cada una en `mcp_lectura.alcance` la exige `tests/mcp-lectura-tablas.test.ts`.
 */
export const CAPACIDADES_DE_LECTURA = [
  "acceso_total", "ve_equipo", "deals_todos", "tablero", "deals_propios", "estudiantes", "personas", "administra",
  "usuarios_global", "usuarios_limitado", "pauta", "contenido", "sin_limite", "lee_programa", "ficha_de_lead",
] as const;
export type CapacidadDeLectura = (typeof CAPACIDADES_DE_LECTURA)[number];

/** Las que una función central decide por programa: quien entra solo por «Opera como closer» las tiene donde opera. */
const POR_PROGRAMA = ["deals_propios", "ficha_de_lead", "personas"] as const satisfies readonly CapacidadDeLectura[];
type CapacidadPorPrograma = (typeof POR_PROGRAMA)[number];

export interface SujetoDeLectura {
  userId: string;
  rol: Rol | null;
  operaComoCloser: boolean;
  alcanceLimitado: boolean;
  /** Los programas que opera (`operativosEntre`); solo cuentan si abre la operación por la capacidad y no por su rol. */
  operaEn: readonly string[];
}

export interface CapacidadesDeLectura {
  /** Las que valen en todo programa del alcance. */
  capacidades: CapacidadDeLectura[];
  /** Las que valen solo en esos programas. */
  soloEn: Partial<Record<CapacidadDeLectura, readonly string[]>>;
}

/** Cada capacidad es la respuesta de la función central que decide la pantalla equivalente. */
export function capacidadesDeLectura(sujeto: SujetoDeLectura): CapacidadesDeLectura {
  const { rol, alcanceLimitado } = sujeto;
  const global = administraGlobal({ rol, alcanceLimitado });
  // `operaEnPrograma`: quien abre la operación por su rol opera todo programa que ve; por la capacidad, solo donde opera.
  const opera: "todos" | readonly string[] = !abreOperacion(sujeto) ? [] : puedeVerOperacion(rol) ? "todos" : sujeto.operaEn;
  // `programaDeFichaDeLead`: quien abre la operación abre la ficha donde opera; quien no, en todo su alcance.
  const ficha = abreOperacion(sujeto) ? opera : abreFichaDeLead(sujeto) ? "todos" : [];
  const porPrograma: Record<CapacidadPorPrograma, "todos" | readonly string[]> = {
    deals_propios: opera,
    ficha_de_lead: ficha,
    personas: veLeadsDePauta(rol) ? "todos" : ficha,
  };
  const tiene: Record<Exclude<CapacidadDeLectura, CapacidadPorPrograma>, boolean> = {
    acceso_total: esAccesoTotal(rol),
    // Quien ve los deals de todos ve en su ficha y en Calls quién los trabaja, aunque no abra las listas del Hub.
    ve_equipo: veEquipoComercial(rol) || veTodosLosDuenos(rol),
    deals_todos: alcanceDeDealsDeRol(rol, sujeto.userId).tipo === "todos",
    tablero: veTableroDelPrograma(rol),
    estudiantes: marcaOnboardingDelPrograma(rol),
    administra: esAdministrador(rol),
    usuarios_global: administraUsuarios(rol) && global,
    usuarios_limitado: administraUsuarios(rol) && !global,
    pauta: manejaPauta(rol),
    contenido: trabajaContenido(rol),
    sin_limite: !alcanceLimitado,
    lee_programa: leePrograma(rol),
  };
  const esPorPrograma = (capacidad: CapacidadDeLectura): capacidad is CapacidadPorPrograma =>
    (POR_PROGRAMA as readonly CapacidadDeLectura[]).includes(capacidad);
  return {
    capacidades: CAPACIDADES_DE_LECTURA.filter((capacidad) =>
      esPorPrograma(capacidad) ? porPrograma[capacidad] === "todos" : tiene[capacidad]),
    soloEn: Object.fromEntries(POR_PROGRAMA.flatMap((capacidad) => {
      const programas = porPrograma[capacidad];
      return programas !== "todos" && programas.length > 0 ? [[capacidad, programas]] : [];
    })),
  };
}
