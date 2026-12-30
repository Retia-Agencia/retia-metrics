import { and, asc, countDistinct, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { subeCrudos, type Rol } from "@/lib/auth/roles";
import { creadores, crudos, grabaciones, guiones, piezas, tiposPieza, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { vigente } from "@/lib/queries/vigente";
import { POR_EDITAR, leerCuentasDeEdicion } from "./cargar-edicion";
import { personasActivas } from "./equipo";
import { ESTADOS_DE_GRABACION, estaPendiente, estadoDeGrabacion, quedoLibre, type GuionPorConfirmar } from "./estado-de-grabacion";
import { guionesConPieza } from "./grabaciones";
import { llegadaDelCrudo } from "./llegada-del-crudo";
import { creadoresVisibles } from "./piezas";
import { leerReglas } from "./reglas-de-parrilla";
import { saludDeEdicion } from "./salud-de-edicion";
import type { AlcanceDeGrabacion, CrudoVista, GrabacionesVista, GrabacionVista, MiGrabacion, MisGrabacionesVista } from "./tipos-de-grabacion";

/** Lo que leen Media › Grabaciones, el detalle de una y la pantalla de audiovisual. */

const GRABACIONES_POR_LISTA = 100;

async function crudosPorGrabacion(db: Db, ids: readonly string[]): Promise<Map<string, CrudoVista[]>> {
  const porGrabacion = new Map<string, CrudoVista[]>();
  if (ids.length === 0) return porGrabacion;
  const filas = await db
    .select({ id: crudos.id, url: crudos.url, grabacionId: crudos.grabacionId })
    .from(crudos)
    .where(inArray(crudos.grabacionId, [...ids]))
    .orderBy(asc(crudos.createdAt), asc(crudos.id));
  for (const { grabacionId, ...crudo } of filas) porGrabacion.set(grabacionId, [...(porGrabacion.get(grabacionId) ?? []), crudo]);
  return porGrabacion;
}

export async function cargarGrabaciones(
  db: Db,
  { userId, rol, pedido, hoy }: { userId: string; rol: Rol; pedido: Record<string, string | undefined>; hoy: string },
): Promise<GrabacionesVista> {
  const visibles = await creadoresVisibles({ id: userId, rol }, db);
  const creadorId = visibles.find((creador) => creador.id === pedido.creador)?.id ?? null;
  const ids = creadorId ? [creadorId] : visibles.map((creador) => creador.id);

  const [filas, audiovisuales] = await Promise.all([
    db
      .select({ id: grabaciones.id, creador: creadores.nombre, fecha: grabaciones.fecha, audiovisual: users.nombre, correo: users.email })
      .from(grabaciones)
      .innerJoin(creadores, eq(creadores.id, grabaciones.creadorId))
      .leftJoin(users, eq(users.id, grabaciones.audiovisualId))
      .where(and(inArray(grabaciones.creadorId, ids), vigente(grabaciones)))
      .orderBy(desc(grabaciones.fecha), desc(grabaciones.createdAt))
      .limit(GRABACIONES_POR_LISTA + 1),
    personasActivas(db, subeCrudos),
  ]);
  const mostradas = filas.slice(0, GRABACIONES_POR_LISTA);
  const mostradasIds = mostradas.map((fila) => fila.id);
  const [susCrudos, susGuiones] = await Promise.all([
    crudosPorGrabacion(db, mostradasIds),
    mostradasIds.length === 0
      ? []
      : db.select({ id: guiones.id, grabacionId: guiones.grabacionId, motivo: guiones.motivoNoGrabado }).from(guiones).where(inArray(guiones.grabacionId, mostradasIds)),
  ]);
  const conPieza = await guionesConPieza(db, susGuiones.map((guion) => guion.id));

  const lista = mostradas.map(({ correo, ...fila }) => {
    const llevados = susGuiones.filter((guion) => guion.grabacionId === fila.id).map((guion) => ({ motivo: guion.motivo, tienePieza: conPieza.has(guion.id) }));
    return {
      ...fila,
      audiovisual: fila.audiovisual ?? correo,
      estado: estadoDeGrabacion({ fecha: fila.fecha, crudos: susCrudos.get(fila.id)?.length ?? 0, guiones: llevados }, hoy),
      guiones: llevados.length,
      grabados: llevados.filter((guion) => guion.tienePieza).length,
    };
  });
  return {
    grabaciones: lista.sort((a, b) => {
      const porEstado = ESTADOS_DE_GRABACION.indexOf(a.estado) - ESTADOS_DE_GRABACION.indexOf(b.estado);
      // Las agendadas, de la más cercana a la más lejana; las demás, la más reciente primero.
      return porEstado || (a.estado === "agendada" ? a.fecha.localeCompare(b.fecha) : b.fecha.localeCompare(a.fecha));
    }),
    hayMas: filas.length > mostradas.length,
    creadores: visibles.filter((creador) => creador.activo).map(({ id, nombre }) => ({ id, nombre })),
    audiovisuales,
    creadorId,
  };
}

/** Cuántas de la lista esperan a media: por confirmar o sin carpeta. Con la misma regla y el mismo tope que `cargarGrabaciones`. */
export async function contarGrabaciones(db: Db, creadorIds: readonly string[], hoy: string): Promise<number> {
  const filas = await db
    .select({
      fecha: grabaciones.fecha,
      crudos: countDistinct(crudos.id),
      guiones: sql<GuionPorConfirmar[]>`coalesce(jsonb_agg(distinct jsonb_build_object(
        'id', ${guiones.id}, 'motivo', ${guiones.motivoNoGrabado}, 'tienePieza', ${piezas.id} is not null
      )) filter (where ${guiones.id} is not null), '[]'::jsonb)`,
    })
    .from(grabaciones)
    .leftJoin(crudos, eq(crudos.grabacionId, grabaciones.id))
    .leftJoin(guiones, eq(guiones.grabacionId, grabaciones.id))
    .leftJoin(piezas, and(eq(piezas.guionId, guiones.id), vigente(piezas)))
    .where(and(inArray(grabaciones.creadorId, [...creadorIds]), vigente(grabaciones)))
    .groupBy(grabaciones.id)
    .orderBy(desc(grabaciones.fecha), desc(grabaciones.createdAt))
    .limit(GRABACIONES_POR_LISTA);
  return filas.filter((fila) => ["por_confirmar", "falta_carpeta"].includes(estadoDeGrabacion(fila, hoy))).length;
}

/** Los que siguen por confirmar llegan los días hábiles de la regla después de grabar, u hoy si ese día ya pasó. */
function alcanceDeGrabacion(
  { fecha, porEditar, sinConfirmar }: { fecha: string; porEditar: number; sinConfirmar: number },
  cuenta: Awaited<ReturnType<typeof leerCuentasDeEdicion>>[number]["cuenta"],
  diasParaElCrudo: number,
): AlcanceDeGrabacion | null {
  const videos = porEditar + sinConfirmar;
  if (videos === 0) return null;
  const llega = llegadaDelCrudo(fecha, diasParaElCrudo);
  const llegan = { dia: llega > cuenta.hoy ? llega : cuenta.hoy, videos: sinConfirmar };
  return {
    videos,
    sinConfirmar,
    otros: cuenta.porEditar - porEditar,
    hasta: saludDeEdicion({ ...cuenta, llegan: sinConfirmar > 0 ? llegan : undefined })?.trabajoHasta ?? null,
    hayCapacidad: cuenta.capacidades.length > 0,
    diasParaElCrudo,
  };
}

/** Nulo si no existe, está anulada o es de un creador que no ve. */
export async function cargarGrabacion(
  db: Db,
  { userId, rol, grabacionId, hoy }: { userId: string; rol: Rol; grabacionId: string; hoy: string },
): Promise<GrabacionVista | null> {
  if (!z.string().uuid().safeParse(grabacionId).success) return null;
  const visibles = await creadoresVisibles({ id: userId, rol }, db);
  const [fila] = await db
    .select({ id: grabaciones.id, creadorId: grabaciones.creadorId, fecha: grabaciones.fecha, audiovisualId: users.id, audiovisual: users.nombre, correo: users.email })
    .from(grabaciones)
    .leftJoin(users, eq(users.id, grabaciones.audiovisualId))
    .where(and(eq(grabaciones.id, grabacionId), vigente(grabaciones)));
  const creador = visibles.find((c) => c.id === fila?.creadorId);
  if (!fila || !creador) return null;

  const [llevados, candidatos, porGrabacion, audiovisuales, tipos, [{ cuenta }], reglas] = await Promise.all([
    db.select().from(guiones).where(eq(guiones.grabacionId, grabacionId)).orderBy(asc(guiones.createdAt), asc(guiones.id)),
    db
      .select({ id: guiones.id, titulo: guiones.titulo, grabacionId: guiones.grabacionId, motivo: guiones.motivoNoGrabado, volverAProponer: guiones.volverAProponer })
      .from(guiones)
      .where(and(
        eq(guiones.creadorId, fila.creadorId),
        or(isNull(guiones.grabacionId), and(isNotNull(guiones.motivoNoGrabado), guiones.volverAProponer, ne(guiones.grabacionId, grabacionId))),
      ))
      .orderBy(asc(guiones.createdAt), asc(guiones.id)),
    crudosPorGrabacion(db, [grabacionId]),
    personasActivas(db, subeCrudos),
    db.select({ id: tiposPieza.id, nombre: tiposPieza.nombre }).from(tiposPieza).where(and(eq(tiposPieza.activo, true), eq(tiposPieza.clase, "se_edita"))).orderBy(asc(tiposPieza.nombre)),
    leerCuentasDeEdicion(db, [creador], hoy),
    leerReglas(db),
  ]);
  const idsDeGuion = [...llevados, ...candidatos].map((guion) => guion.id);
  const susPiezas = idsDeGuion.length === 0 ? [] : await db
    .select({ guionId: piezas.guionId, url: piezas.crudoUrl, desdeSeg: piezas.crudoDesdeSeg, hastaSeg: piezas.crudoHastaSeg, porEditar: sql<boolean>`(${and(POR_EDITAR, eq(piezas.permanente, false))})` })
    .from(piezas)
    .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
    .where(and(inArray(piezas.guionId, idsDeGuion), vigente(piezas)));
  const piezaDe = new Map(susPiezas.map((pieza) => [pieza.guionId, pieza]));
  const susCrudos = porGrabacion.get(grabacionId) ?? [];

  const guionesVista = llevados.map((guion) => {
    const pieza = piezaDe.get(guion.id);
    const numero = susCrudos.findIndex((crudo) => crudo.url === pieza?.url) + 1;
    return {
      id: guion.id,
      titulo: guion.titulo,
      texto: guion.texto,
      origen: guion.origen,
      motivo: guion.motivoNoGrabado,
      volverAProponer: guion.volverAProponer,
      pieza: pieza ? { crudo: numero || null, desdeSeg: pieza.desdeSeg, hastaSeg: pieza.hastaSeg } : null,
    };
  });
  const alcance = alcanceDeGrabacion({
    fecha: fila.fecha,
    porEditar: llevados.filter((guion) => piezaDe.get(guion.id)?.porEditar).length,
    sinConfirmar: guionesVista.filter((guion) => estaPendiente({ motivo: guion.motivo, tienePieza: guion.pieza !== null })).length,
  }, cuenta, reglas.diasParaElCrudo);
  const libres = candidatos
    .filter((guion) => quedoLibre({ ...guion, tienePieza: piezaDe.has(guion.id) }))
    .map((guion) => ({ id: guion.id, titulo: guion.titulo, motivo: guion.motivo }));

  return {
    id: fila.id,
    creadorId: creador.id,
    creador: creador.nombre,
    fecha: fila.fecha,
    audiovisual: fila.audiovisualId ? { id: fila.audiovisualId, nombre: fila.audiovisual ?? fila.correo ?? "Sin nombre" } : null,
    estado: estadoDeGrabacion({ fecha: fila.fecha, crudos: susCrudos.length, guiones: guionesVista.map((g) => ({ motivo: g.motivo, tienePieza: g.pieza !== null })) }, hoy),
    crudos: susCrudos,
    guiones: guionesVista,
    // Los que se quedaron sin grabar van de primeros.
    libres: [...libres.filter((guion) => guion.motivo !== null), ...libres.filter((guion) => guion.motivo === null)],
    alcance,
    audiovisuales,
    tipos,
  };
}

export async function cargarMisGrabaciones(db: Db, { userId, hoy }: { userId: string; hoy: string }): Promise<MisGrabacionesVista> {
  const filas = await db
    .select({ id: grabaciones.id, creador: creadores.nombre, fecha: grabaciones.fecha })
    .from(grabaciones)
    .innerJoin(creadores, eq(creadores.id, grabaciones.creadorId))
    .where(and(eq(grabaciones.audiovisualId, userId), vigente(grabaciones)))
    .orderBy(asc(grabaciones.fecha), asc(grabaciones.createdAt));
  const susCrudos = await crudosPorGrabacion(db, filas.map((fila) => fila.id));
  const todas: MiGrabacion[] = filas.map((fila) => ({ ...fila, crudos: susCrudos.get(fila.id) ?? [] }));
  const sinCarpeta = todas.filter((grabacion) => grabacion.crudos.length === 0);
  return {
    faltaCarpeta: sinCarpeta.filter((grabacion) => grabacion.fecha < hoy),
    proximas: sinCarpeta.filter((grabacion) => grabacion.fecha >= hoy),
    entregadas: todas.filter((grabacion) => grabacion.crudos.length > 0).reverse(),
  };
}
