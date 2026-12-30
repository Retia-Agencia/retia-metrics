import { and, eq, exists, gte, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { trabajaContenido } from "@/lib/auth/roles";
import { creadores as tablaCreadores, piezas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { vigente } from "@/lib/queries/vigente";
import { agendaDeCreador } from "./agenda-de-creador";
import { leerCuentasDeEdicion } from "./cargar-edicion";
import { personasActivas } from "./equipo";
import { inicioDelGuion } from "./inicio-del-guion";
import { leerParrilla } from "./normas";
import { tiposDePieza } from "./piezas";
import { redesDeLaPieza } from "./redes-de-pieza";
import { leerReglas } from "./reglas-de-parrilla";
import type { ClaseDeContenido } from "./semana";
import type { DestinoDePieza, FiltroDeCreadores } from "./tipos-de-parrilla";

/** Lo que leen la parrilla (326) y las saludes de Hoy (581): la agenda de varios creadores, con un número fijo de consultas. */

const COLUMNAS_DE_AGENDA = {
  id: piezas.id,
  nombre: piezas.nombre,
  creadorId: piezas.creadorId,
  programId: piezas.programId,
  tipoId: piezas.tipoId,
  redes: redesDeLaPieza,
  codigo: piezas.codigo,
  cta: piezas.cta,
  inicio: inicioDelGuion,
  permanente: piezas.permanente,
  fechaPublicacion: piezas.fechaPublicacion,
  espacioId: piezas.espacioId,
  ordenEnCola: piezas.ordenEnCola,
  crudoUrl: piezas.crudoUrl,
  enviadaEn: piezas.enviadaEn,
  editadoUrl: piezas.editadoUrl,
  editadaEn: piezas.editadaEn,
  aprobadaEn: piezas.aprobadaEn,
  publicadaEn: piezas.publicadaEn,
};

const movida = alias(piezas, "movida");

type Creador = Pick<typeof tablaCreadores.$inferSelect, "id" | "nombre" | "slug" | "encargadoId">;

export async function leerAgendas<C extends Creador>(db: Db, creadores: readonly C[], { desde, hasta, hoy }: { desde: string; hasta: string; hoy: string }) {
  const ids = creadores.map((creador) => creador.id);
  // La fila de hoy en adelante depende de lo que ya se publicó desde hoy, aunque el rango empiece después.
  const primero = desde < hoy ? desde : hoy;
  // Una puesta a mano en un día viejo sigue en la fila si perdió su espacio: hay que ver qué se publicó ese día.
  const elDiaDeUnaMovida = db
    .select({ id: movida.id })
    .from(movida)
    .where(and(eq(movida.creadorId, piezas.creadorId), eq(movida.fechaPublicacion, piezas.fechaPublicacion), isNotNull(movida.espacioId), isNull(movida.publicadaEn), vigente(movida), vigente(piezas)));
  const leerPiezas = async () => db
    .select(COLUMNAS_DE_AGENDA)
    .from(piezas)
    .where(and(
      inArray(piezas.creadorId, ids),
      eq(piezas.permanente, false),
      vigente(piezas),
      or(isNull(piezas.publicadaEn), gte(piezas.fechaPublicacion, primero), exists(elDiaDeUnaMovida)),
    ));
  const [cuentas, [filas, parrillas], tipos, reglas] = await Promise.all([
    leerCuentasDeEdicion(db, creadores, hoy),
    // Y qué espacios tenía: los cambios de un día se leen desde la más vieja.
    leerPiezas().then(async (filas) => {
      const conEspacio = filas.flatMap((pieza) => (pieza.espacioId && pieza.fechaPublicacion ? [pieza.fechaPublicacion] : []));
      return [filas, await leerParrilla(db, ids, [primero, ...conEspacio].sort()[0])] as const;
    }),
    tiposDePieza(db),
    leerReglas(db),
  ]);
  const claseDe = new Map(tipos.map((tipo) => [tipo.id, tipo.clase]));
  const piezasDe = Map.groupBy(filas, (pieza) => pieza.creadorId);

  return {
    tipos,
    reglas,
    agendas: cuentas.map(({ creador, cuenta, vistas }) => {
      const parrilla = parrillas.get(creador.id) ?? { normas: [], cambios: [] };
      const { capacidades, entregadasHoy } = cuenta;
      const agenda = agendaDeCreador({
        desde, hasta, hoy, capacidades, entregadasHoy, reglas, tipos: claseDe,
        piezas: piezasDe.get(creador.id) ?? [],
        normas: parrilla.normas,
        cambios: parrilla.cambios,
      });
      return { creador, cuenta, vistas, parrilla, agenda };
    }),
  };
}

export type AgendaLeida = Awaited<ReturnType<typeof leerAgendas>>["agendas"][number];

/** Los espacios sin publicar de hoy en adelante: a dónde se puede mover una pieza. */
export function destinosDe(agenda: Pick<AgendaLeida["agenda"], "dias">, tipoDe: ReadonlyMap<string, { nombre: string; clase: ClaseDeContenido }>, hoy: string): DestinoDePieza[] {
  return agenda.dias.filter(({ dia }) => dia >= hoy).flatMap(({ dia, espacios }) =>
    espacios.filter(({ estado }) => estado !== "publicada").map(({ id, hora, tipoId, pieza }) => ({
      dia, espacioId: id, hora, tipo: tipoDe.get(tipoId)!.nombre, clase: tipoDe.get(tipoId)!.clase, pieza: pieza && { id: pieza.id, nombre: pieza.nombre },
    })));
}

/** Un creador, los de una persona de media, o todos. */
export function elegirCreadores<C extends Creador>(activos: readonly C[], pedido: Record<string, string | undefined>, userId: string): { elegidos: C[]; propio: string | null } {
  const losDe = (encargadoId: string | null | undefined) => activos.filter((creador) => creador.encargadoId !== null && creador.encargadoId === encargadoId);
  const propio = losDe(userId).length > 0 ? userId : null;
  const uno = activos.filter((creador) => creador.id === pedido.creador);
  if (uno.length > 0) return { elegidos: uno, propio };
  const suyos = losDe(pedido.encargado || propio);
  return { elegidos: suyos.length > 0 ? suyos : [...activos], propio };
}

export async function opcionesDelFiltro(db: Db, activos: readonly Creador[], propio: string | null): Promise<FiltroDeCreadores> {
  const personas = await personasActivas(db, trabajaContenido);
  return {
    creadores: activos.map(({ id, nombre }) => ({ id, nombre })),
    encargados: personas.filter((persona) => activos.some((creador) => creador.encargadoId === persona.id)),
    propio,
  };
}
