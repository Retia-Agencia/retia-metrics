import { alcanceDeDealsDeRol } from "./alcance-deals";
import {
  abreFichaDeLead, abreOperacion, administraGlobal, administraUsuarios, esAccesoTotal, esAdministrador, manejaPauta,
  leePrograma, marcaOnboardingDelPrograma, trabajaContenido, veEquipoComercial, veLeadsDePauta, veTableroDelPrograma, type Rol,
} from "./roles";

/**
 * Lo que una persona puede leer por SQL (`consultar_datos`, ADR 0135). `fijar_alcance` las guarda en la transacción y
 * cada vista de `mcp_lectura` y `mcp_tablas` filtra con ellas: la base nunca compara roles.
 * La columna booleana de cada una en `mcp_lectura.alcance` la exige `tests/mcp-lectura-tablas.test.ts`.
 */
export const CAPACIDADES_DE_LECTURA = [
  "acceso_total", "ve_equipo", "deals_todos", "tablero", "deals_propios", "estudiantes", "personas", "administra",
  "usuarios_global", "usuarios_limitado", "pauta", "contenido", "sin_limite", "lee_programa",
] as const;
export type CapacidadDeLectura = (typeof CAPACIDADES_DE_LECTURA)[number];

export interface SujetoDeLectura {
  userId: string;
  rol: Rol | null;
  operaComoCloser: boolean;
  alcanceLimitado: boolean;
}

/** Cada capacidad es la respuesta de la función central que decide la pantalla equivalente. */
export function capacidadesDeLectura(sujeto: SujetoDeLectura): CapacidadDeLectura[] {
  const { rol, alcanceLimitado } = sujeto;
  const global = administraGlobal({ rol, alcanceLimitado });
  const tiene: Record<CapacidadDeLectura, boolean> = {
    acceso_total: esAccesoTotal(rol),
    ve_equipo: veEquipoComercial(rol),
    deals_todos: alcanceDeDealsDeRol(rol, sujeto.userId).tipo === "todos",
    tablero: veTableroDelPrograma(rol),
    deals_propios: abreOperacion(sujeto),
    estudiantes: marcaOnboardingDelPrograma(rol),
    personas: abreFichaDeLead(sujeto) || veLeadsDePauta(rol),
    administra: esAdministrador(rol),
    usuarios_global: administraUsuarios(rol) && global,
    usuarios_limitado: administraUsuarios(rol) && !global,
    pauta: manejaPauta(rol),
    contenido: trabajaContenido(rol),
    sin_limite: !alcanceLimitado,
    lee_programa: leePrograma(rol),
  };
  return CAPACIDADES_DE_LECTURA.filter((capacidad) => tiene[capacidad]);
}
