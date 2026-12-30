import { and, asc, countDistinct, desc, eq, exists, inArray, isNull, not, notExists, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { subeCrudos, type Rol } from "@/lib/auth/roles";
import { creadores, crudos, grabaciones, guiones, piezas, tiposPieza, users } from "@/lib/db/schema";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { vigente } from "@/lib/queries/vigente";
import { POR_EDITAR, leerCuentasDeEdicion } from "./cargar-edicion";
import { leerCruces } from "./cruce-de-crudo";
import { videoDePieza } from "./crudo-de-pieza";
import { editoresActivos } from "./editores";
import { personasActivas } from "./equipo";
import { ESTADOS_DE_GRABACION, estaPendiente, estadoDeGrabacion, pasoDeGrabacion, type GuionPorConfirmar } from "./estado-de-grabacion";
import { estadoDePieza } from "./estado-de-pieza";
import { enSuOrden, guionesConPieza } from "./grabaciones";
import { LETRAS_DEL_COMIENZO, recortar } from "./guion-de-video";
import { comienzoDelTexto, contarGuionesLibres, guionesLibres, suPieza } from "./guiones-por-grabar";
import { llegadaDelCrudo } from "./llegada-del-crudo";
import { oyenteDeLaApp } from "./oyente";
import { creadoresVisibles, filtroDeCreador, tiposDePieza } from "./piezas";
import { leerReglas } from "./reglas-de-parrilla";
import { saludDeEdicion } from "./salud-de-edicion";
import type { AlcanceDeGrabacion, CrudoVista, GrabacionEnLista, GrabacionesVista, GrabacionVista, MiGrabacion, MisGrabacionesVista } from "./tipos-de-grabacion";

/** Lo que leen Media › Grabaciones, el detalle de una y la pantalla de audiovisual. */

/** Sin confirmar: es trabajo pendiente, no historia. */
const GRABACIONES_ABIERTAS = 100;
const CONFIRMADAS_POR_PAGINA = 20;
const ENTREGADAS_A_LA_VISTA = 10;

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

/** Lo mismo que `estaConfirmada`, en la base: lleva guiones y de cada uno se sabe qué pasó. */
function confirmada(db: Db) {
  const llevados = eq(guiones.grabacionId, grabaciones.id);
  const lleva = db.select({ id: guiones.id }).from(guiones).where(llevados);
  const pendientes = db.select({ id: guiones.id }).from(guiones).where(and(llevados, isNull(guiones.motivoNoGrabado), notExists(suPieza(db))));
  return and(exists(lleva), notExists(pendientes))!;
}

/** La más reciente primero; el id desempata, para que una página no repita ni se salte ninguna. */
const filasDeGrabaciones = (db: Db, creadorIds: string[], cuales: SQL) =>
  db
    .select({ id: grabaciones.id, creador: creadores.nombre, fecha: grabaciones.fecha, audiovisual: users.nombre, correo: users.email, total: sql<number>`(count(*) over ())::int` })
    .from(grabaciones)
    .innerJoin(creadores, eq(creadores.id, grabaciones.creadorId))
    .leftJoin(users, eq(users.id, grabaciones.audiovisualId))
    .where(and(inArray(grabaciones.creadorId, creadorIds), vigente(grabaciones), cuales))
    .orderBy(desc(grabaciones.fecha), desc(grabaciones.createdAt), desc(grabaciones.id));

type Fila = Awaited<ReturnType<typeof filasDeGrabaciones>>[number];

async function enLista(db: Db, filas: Fila[], hoy: string): Promise<GrabacionEnLista[]> {
  if (filas.length === 0) return [];
  const ids = filas.map((fila) => fila.id);
  const [susCrudos, susGuiones] = await Promise.all([
    crudosPorGrabacion(db, ids),
    db.select({ id: guiones.id, grabacionId: guiones.grabacionId, motivo: guiones.motivoNoGrabado }).from(guiones).where(inArray(guiones.grabacionId, ids)),
  ]);
  const conPieza = await guionesConPieza(db, susGuiones.map((guion) => guion.id));
  return filas.map(({ id, creador, fecha, audiovisual, correo }) => {
    const llevados = susGuiones.filter((guion) => guion.grabacionId === id).map((guion) => ({ motivo: guion.motivo, tienePieza: conPieza.has(guion.id) }));
    return {
      id,
      creador,
      fecha,
      audiovisual: audiovisual ?? correo,
      estado: estadoDeGrabacion({ fecha, crudos: susCrudos.get(id)?.length ?? 0, guiones: llevados }, hoy),
      guiones: llevados.length,
      grabados: llevados.filter((guion) => guion.tienePieza).length,
    };
  });
}

export async function cargarGrabaciones(
  db: Db,
  { userId, rol, pedido, hoy }: { userId: string; rol: Rol; pedido: Record<string, string | undefined>; hoy: string },
): Promise<GrabacionesVista> {
  const { activos, enFiltro, creadorId, ids } = filtroDeCreador(await creadoresVisibles({ id: userId, rol }, db), pedido.creador);
  const [abiertas, confirmadas, audiovisuales, libres] = await Promise.all([
    filasDeGrabaciones(db, ids, not(confirmada(db))).limit(GRABACIONES_ABIERTAS),
    filasDeGrabaciones(db, ids, confirmada(db)).limit(CONFIRMADAS_POR_PAGINA),
    personasActivas(db, subeCrudos),
    contarGuionesLibres(db, ids),
  ]);
  const lista = await enLista(db, [...abiertas, ...confirmadas], hoy);
  return {
    columnas: ESTADOS_DE_GRABACION.map((clave) => {
      const suyas = lista.filter((grabacion) => grabacion.estado === clave);
      // Las agendadas, de la más cercana a la más lejana.
      return { clave, tarjetas: clave === "agendada" ? suyas.reverse() : suyas, cantidad: clave === "confirmada" ? (confirmadas[0]?.total ?? 0) : suyas.length };
    }),
    hayMasAbiertas: (abiertas[0]?.total ?? 0) > abiertas.length,
    creadores: activos,
    enFiltro,
    audiovisuales,
    creadorId,
    // De un creador inactivo no se agenda.
    sinFecha: activos.flatMap(({ id, nombre }) => (libres.has(id) ? [{ id, nombre, guiones: libres.get(id)! }] : [])),
  };
}

/** La página que sigue de «En edición». */
export async function cargarMasConfirmadas(
  db: Db,
  { userId, rol, creador, offset, hoy }: { userId: string; rol: Rol; creador?: string; offset: number; hoy: string },
): Promise<{ tarjetas: GrabacionEnLista[]; siguienteOffset: number; hayMas: boolean }> {
  const desde = z.number().int().min(0).max(100_000).catch(0).parse(offset);
  const { ids } = filtroDeCreador(await creadoresVisibles({ id: userId, rol }, db), creador);
  const filas = await filasDeGrabaciones(db, ids, confirmada(db)).limit(CONFIRMADAS_POR_PAGINA).offset(desde);
  const siguienteOffset = desde + filas.length;
  return { tarjetas: await enLista(db, filas, hoy), siguienteOffset, hayMas: siguienteOffset < (filas[0]?.total ?? 0) };
}

/** Las del tablero que esperan a media: por confirmar o sin carpeta, la más reciente primero. Con la misma regla y el mismo tope que `cargarGrabaciones`. */
export const grabacionesPorHacer = (db: Db, creadorIds: readonly string[], hoy: string) => unaVezPorSolicitud(db, claveDe("grabacionesPorHacer", creadorIds, hoy), async () => {
  const filas = await db
    .select({
      id: grabaciones.id,
      creadorId: grabaciones.creadorId,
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
    .where(and(inArray(grabaciones.creadorId, [...creadorIds]), vigente(grabaciones), not(confirmada(db))))
    .groupBy(grabaciones.id)
    .orderBy(desc(grabaciones.fecha), desc(grabaciones.createdAt), desc(grabaciones.id))
    .limit(GRABACIONES_ABIERTAS);
  return filas
    .map((fila) => ({ id: fila.id, creadorId: fila.creadorId, fecha: fila.fecha, estado: estadoDeGrabacion(fila, hoy) }))
    .filter(({ estado }) => estado === "por_confirmar" || estado === "falta_carpeta");
});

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

  const disponible = oyenteDeLaApp() !== null;
  const [llevados, libres, porGrabacion, audiovisuales, editores, tipos, [{ cuenta, susEditores }], reglas, cruces] = await Promise.all([
    db
      .select({
        id: guiones.id, titulo: guiones.titulo, comienzo: comienzoDelTexto, clase: guiones.clase, notas: guiones.notasDelCrudo,
        origen: guiones.origen, motivo: guiones.motivoNoGrabado, volverAProponer: guiones.volverAProponer,
      })
      .from(guiones)
      .where(eq(guiones.grabacionId, grabacionId))
      .orderBy(...enSuOrden),
    guionesLibres(db, fila.creadorId, grabacionId),
    crudosPorGrabacion(db, [grabacionId]),
    personasActivas(db, subeCrudos),
    editoresActivos(db),
    tiposDePieza(db),
    leerCuentasDeEdicion(db, [creador], hoy),
    leerReglas(db),
    disponible ? leerCruces(db, grabacionId) : [],
  ]);
  const idsDeGuion = llevados.map((guion) => guion.id);
  const susPiezas = idsDeGuion.length === 0 ? [] : await db
    .select({
      id: piezas.id, guionId: piezas.guionId, clase: tiposPieza.clase, desdeSeg: piezas.crudoDesdeSeg, hastaSeg: piezas.crudoHastaSeg,
      crudoVideoId: piezas.crudoVideoId, crudoVideoNombre: piezas.crudoVideoNombre,
      crudoUrl: piezas.crudoUrl, enviadaEn: piezas.enviadaEn, editadaEn: piezas.editadaEn, aprobadaEn: piezas.aprobadaEn, publicadaEn: piezas.publicadaEn,
      porEditar: sql<boolean>`(${and(POR_EDITAR, eq(piezas.permanente, false))})`,
    })
    .from(piezas)
    .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
    .where(and(inArray(piezas.guionId, idsDeGuion), vigente(piezas)));
  const piezaDe = new Map(susPiezas.map((pieza) => [pieza.guionId, pieza]));
  const susCrudos = porGrabacion.get(grabacionId) ?? [];

  const guionesVista = llevados.map((guion) => {
    const pieza = piezaDe.get(guion.id);
    const estado = pieza ? estadoDePieza(pieza) : null;
    const numero = susCrudos.findIndex((crudo) => crudo.url === pieza?.crudoUrl) + 1;
    return {
      ...guion,
      comienzo: recortar(guion.comienzo, LETRAS_DEL_COMIENZO),
      pieza: pieza ? { id: pieza.id, estado, porEnviar: estado === "grabado" && pieza.clase === "se_edita", crudo: numero || null, video: videoDePieza(pieza), desdeSeg: pieza.desdeSeg, hastaSeg: pieza.hastaSeg } : null,
    };
  });
  const alcance = alcanceDeGrabacion({
    fecha: fila.fecha,
    porEditar: llevados.filter((guion) => piezaDe.get(guion.id)?.porEditar).length,
    sinConfirmar: guionesVista.filter((guion) => estaPendiente({ motivo: guion.motivo, tienePieza: guion.pieza !== null })).length,
  }, cuenta, reglas.diasParaElCrudo);

  return {
    id: fila.id,
    creadorId: creador.id,
    creador: creador.nombre,
    fecha: fila.fecha,
    audiovisual: fila.audiovisualId ? { id: fila.audiovisualId, nombre: fila.audiovisual ?? fila.correo ?? "Sin nombre" } : null,
    paso: pasoDeGrabacion({ crudos: susCrudos.length, guiones: guionesVista.map((g) => ({ motivo: g.motivo, tienePieza: g.pieza !== null })) }),
    crudos: susCrudos,
    busqueda: { disponible, cruces },
    guiones: guionesVista,
    libres,
    alcance,
    audiovisuales,
    tipos: tipos.filter((tipo) => tipo.activo && tipo.clase === "se_edita").map(({ id, nombre }) => ({ id, nombre })),
    editores,
    susEditores,
  };
}

/** El texto entero de un guion, si es de un creador que ve. */
export async function cargarTextoDeGuion(db: Db, { userId, rol, guionId }: { userId: string; rol: Rol; guionId: string }): Promise<string> {
  const visibles = await creadoresVisibles({ id: userId, rol }, db);
  const [guion] = z.uuid().safeParse(guionId).success
    ? await db.select({ texto: guiones.texto }).from(guiones).where(and(eq(guiones.id, guionId), inArray(guiones.creadorId, visibles.map((creador) => creador.id))))
    : [];
  if (!guion) throw new ErrorDeApp("No encontramos ese guion. Recarga la página.", 404);
  return guion.texto;
}

/** Todo lo que falta por entregar y, de lo entregado, lo último: es lo que se corrige. */
export async function cargarMisGrabaciones(db: Db, { userId, hoy }: { userId: string; hoy: string }): Promise<MisGrabacionesVista> {
  const suyas = eq(grabaciones.audiovisualId, userId);
  const deEsta = eq(crudos.grabacionId, grabaciones.id);
  const conCrudo = exists(db.select({ id: crudos.id }).from(crudos).where(deEsta));
  const ultimas = db.select({ id: grabaciones.id }).from(grabaciones).where(and(suyas, vigente(grabaciones), conCrudo)).orderBy(desc(grabaciones.fecha), desc(grabaciones.createdAt)).limit(ENTREGADAS_A_LA_VISTA);
  const filas = await db
    .select({ id: grabaciones.id, creador: creadores.nombre, fecha: grabaciones.fecha })
    .from(grabaciones)
    .innerJoin(creadores, eq(creadores.id, grabaciones.creadorId))
    .where(and(suyas, vigente(grabaciones), or(not(conCrudo), inArray(grabaciones.id, ultimas))))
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
