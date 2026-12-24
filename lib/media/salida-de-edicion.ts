import type { claseDeContenidoEnum } from "@/lib/db/schema";
import { cuposPorDia, type RitmoDeEdicion } from "./capacidad-de-edicion";
import type { EstadoDePieza } from "./estado-de-pieza";

export type ClaseDeContenido = (typeof claseDeContenidoEnum.enumValues)[number];

/** Lo que todavía espera a un editor: `POR_EDITAR`, en memoria. */
export function esperaEdicion(estado: EstadoDePieza | null, clase: ClaseDeContenido): boolean {
  return estado === "enviado" || (estado === "grabado" && clase === "se_edita");
}

export interface PiezaPorEditar {
  id: string;
  ordenEnCola: number | null;
  /** Nula si todavía no tiene editor. */
  enviadaEn: Date | null;
  fechaPublicacion: string | null;
}

const comparar = <V extends number | string>(a: V, b: V) => (a < b ? -1 : a > b ? 1 : 0);

/** Primero las colas de los editores, en el orden que puso media; después lo que falta por enviar, lo que se publica antes primero. */
function porTurno(a: PiezaPorEditar, b: PiezaPorEditar): number {
  return comparar(a.ordenEnCola ?? Infinity, b.ordenEnCola ?? Infinity)
    || comparar(a.enviadaEn?.getTime() ?? Infinity, b.enviadaEn?.getTime() ?? Infinity)
    || comparar(a.fechaPublicacion ?? "9999", b.fechaPublicacion ?? "9999")
    || comparar(a.id, b.id);
}

/**
 * Qué día sale de edición cada pieza de UN creador, en el orden en que salen. Suma a todos sus editores, como `saludDeEdicion`:
 * las dos cuentas acaban el mismo día. `sale` es nulo si con la capacidad anotada no sale en un año.
 */
export function salidaDeEdicion<P extends PiezaPorEditar>(porEditar: readonly P[], ritmo: RitmoDeEdicion): { pieza: P; sale: string | null }[] {
  const cola = [...porEditar].sort(porTurno);
  const salidas: string[] = [];
  for (const { dia, cupo } of cuposPorDia(ritmo)) {
    if (salidas.length >= cola.length) break;
    for (let i = 0; i < cupo; i++) salidas.push(dia);
  }
  return cola.map((pieza, i) => ({ pieza, sale: salidas[i] ?? null }));
}
