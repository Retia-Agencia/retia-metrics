import { and, asc, eq, gte, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { db as dbDeLaApp } from "@/lib/db";
import { enTransaccion } from "@/lib/db/en-transaccion";
import {
  changeLog,
  creadores,
  parrillaCambiosDeUnDia,
  parrillaEspacios,
  parrillaNormaEspacios,
  parrillaNormas,
  parrillaNormaTipos,
  tiposPieza,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { diaDeLaSemana, sumarDias } from "@/lib/dias-habiles";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota } from "@/lib/format";
import { loQueVuelveSin, normaVigente, tramosDesde, type CambioDeUnDia, type Norma } from "./espacios-del-dia";
import { creadorActivo, tiposDePieza, validar, type ActorDeMedia } from "./piezas";
import { DIAS, ponerCadaSemana, porHora, type Semana } from "./semana";

/**
 * Leer y guardar las normas de la parrilla y los cambios de un solo día. Qué espacios hay cada día lo responde
 * `espaciosDelDia` con lo que sale de aquí. Los días que ya pasaron no cambian: lo que empezó antes de hoy se releva.
 */

export type NormaGuardada = Norma & { id: string };
export type CambioGuardado = CambioDeUnDia & { id: string };
export interface Parrilla {
  normas: NormaGuardada[];
  cambios: CambioGuardado[];
}

async function leerNormas(db: Db, creadorIds: readonly string[]): Promise<Map<string, NormaGuardada[]>> {
  const filas = await db
    .select({
      id: parrillaNormas.id,
      creadorId: parrillaNormas.creadorId,
      desde: parrillaNormas.desde,
      hasta: parrillaNormas.hasta,
      espacioId: parrillaNormaEspacios.espacioId,
      nombre: parrillaNormaEspacios.nombre,
      hora: parrillaNormaEspacios.hora,
      dia: parrillaNormaTipos.diaSemana,
      tipoId: parrillaNormaTipos.tipoId,
    })
    .from(parrillaNormas)
    .leftJoin(parrillaNormaEspacios, eq(parrillaNormaEspacios.normaId, parrillaNormas.id))
    .leftJoin(parrillaNormaTipos, and(eq(parrillaNormaTipos.normaId, parrillaNormas.id), eq(parrillaNormaTipos.espacioId, parrillaNormaEspacios.espacioId)))
    .where(inArray(parrillaNormas.creadorId, [...creadorIds]))
    .orderBy(asc(parrillaNormas.desde), asc(parrillaNormas.id), asc(parrillaNormaEspacios.hora), asc(parrillaNormaEspacios.espacioId));

  const porCreador = new Map<string, NormaGuardada[]>();
  for (const { id, creadorId, desde, hasta, espacioId, nombre, hora, dia, tipoId } of filas) {
    const suyas = porCreador.get(creadorId) ?? [];
    porCreador.set(creadorId, suyas);
    let norma = suyas.at(-1);
    if (norma?.id !== id) suyas.push((norma = { id, desde, hasta, espacios: [] }));
    if (espacioId === null || nombre === null || hora === null) continue;
    let espacio = norma.espacios.at(-1);
    if (espacio?.id !== espacioId) norma.espacios.push((espacio = { id: espacioId, nombre, hora, tipoPorDia: {} }));
    if (dia !== null && tipoId !== null) espacio.tipoPorDia[dia] = tipoId;
  }
  return porCreador;
}

/** Con qué se responde `espaciosDelDia` para cada creador pedido. Los cambios de un solo día, desde `cambiosDesde` si se dice. */
export async function leerParrilla(db: Db, creadorIds: readonly string[], cambiosDesde?: string): Promise<Map<string, Parrilla>> {
  const vacias = new Map<string, Parrilla>(creadorIds.map((id) => [id, { normas: [], cambios: [] }]));
  if (creadorIds.length === 0) return vacias;
  const [normas, cambios] = await Promise.all([
    leerNormas(db, creadorIds),
    db
      .select()
      .from(parrillaCambiosDeUnDia)
      .where(and(
        inArray(parrillaCambiosDeUnDia.creadorId, [...creadorIds]),
        cambiosDesde ? gte(parrillaCambiosDeUnDia.fecha, cambiosDesde) : undefined,
      ))
      .orderBy(asc(parrillaCambiosDeUnDia.fecha), asc(parrillaCambiosDeUnDia.hora)),
  ]);
  for (const [id, suya] of vacias) suya.normas = normas.get(id) ?? [];
  for (const { id, creadorId, fecha, espacioId, nombre, hora, tipoId } of cambios) {
    vacias.get(creadorId)?.cambios.push({ id, fecha, espacio: { id: espacioId, nombre, hora }, tipoId });
  }
  return vacias;
}

const id = z.string().uuid();
const esquemaEspacio = z.object({
  // Lo pone la pantalla: repetir un guardado que perdió la conexión cae en el mismo espacio y no crea otro.
  id,
  nombre: z.string().trim().min(1, "Ponle nombre a cada espacio.").max(40, "El nombre de un espacio va hasta 40 caracteres."),
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Ponle hora a cada espacio."),
});
const esquemaNorma = z
  .object({
    creadorId: id,
    /** La que se está cambiando, si empieza hoy o después: conserva su fila aunque cambien sus fechas. */
    normaId: id.optional(),
    desde: z.iso.date("Elige desde qué día rige."),
    hasta: z.iso.date("Revisa la fecha en que termina.").nullable(),
    espacios: z.array(esquemaEspacio.extend({ tipoPorDia: z.record(z.string().regex(/^[0-6]$/), id) })).max(24, "Son demasiados espacios al día."),
  })
  .refine((n) => n.hasta === null || n.hasta >= n.desde, "La fecha en que termina va después de la fecha en que empieza.")
  .refine((n) => new Set(n.espacios.map((e) => e.id)).size === n.espacios.length, "Hay un espacio repetido.");
export type EntradaNorma = Omit<z.input<typeof esquemaNorma>, "espacios"> & { espacios: Semana };

const esquemaCambio = z.object({
  creadorId: id,
  fecha: z.iso.date("Elige el día."),
  espacio: esquemaEspacio,
  /** Nulo lo cierra. */
  tipoId: id.nullable(),
});
export type EntradaCambio = z.input<typeof esquemaCambio>;

/** `idNuevo` es el espacio que se crea si el cambio no cabe en los que hay. Lo pone la pantalla, como los demás. */
const esquemaCadaSemana = esquemaCambio.extend({ idNuevo: id });
export type EntradaCadaSemana = z.input<typeof esquemaCadaSemana>;

function exigirQueNoHayaPasado(dia: string): void {
  if (dia < hoyEnBogota()) throw new ErrorDeApp("Solo se cambia desde hoy en adelante: lo pasado queda como fue.", 422);
}

/** El creador con su fila tomada: dos personas que cambian su parrilla a la vez pasan de a una. */
async function tomarCreador(tx: Db, actor: ActorDeMedia, creadorId: string) {
  const creador = await creadorActivo(tx, actor, creadorId);
  await tx.select({ id: creadores.id }).from(creadores).where(eq(creadores.id, creadorId)).for("no key update");
  return creador;
}
type Creador = Awaited<ReturnType<typeof tomarCreador>>;

/** Los que ya existen conservan su id, pero tienen que ser de este creador. */
async function registrarEspacios(tx: Db, creadorId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await tx.insert(parrillaEspacios).values(ids.map((espacioId) => ({ id: espacioId, creadorId }))).onConflictDoNothing();
  const ajenos = await tx.select({ id: parrillaEspacios.id }).from(parrillaEspacios).where(and(inArray(parrillaEspacios.id, ids), ne(parrillaEspacios.creadorId, creadorId)));
  if (ajenos.length > 0) throw new ErrorDeApp("Uno de los espacios es de otro creador.", 404);
}

const tiposDe = (semana: Semana) => semana.flatMap((espacio) => Object.values(espacio.tipoPorDia).filter((tipoId) => tipoId !== undefined));

const tiposPorVenir = (normas: readonly Norma[], hoy: string) => tramosDesde(normas, hoy).flatMap(({ norma }) => tiposDe(norma?.espacios ?? []));

/** Los nombres de los tipos, si los pedidos están activos. Quedan tomados: nadie los desactiva antes de que esto se guarde. */
async function exigirTipos(
  tx: Db,
  pedidos: readonly string[],
  siNo = "Uno de los tipos está desactivado o ya no existe. Escoge otro.",
): Promise<Map<string, string>> {
  const distintos = [...new Set(pedidos)];
  const activos = await tx
    .select({ id: tiposPieza.id })
    .from(tiposPieza)
    .where(and(inArray(tiposPieza.id, distintos), eq(tiposPieza.activo, true)))
    .orderBy(asc(tiposPieza.id))
    .for("key share");
  if (activos.length < distintos.length) throw new ErrorDeApp(siNo, 422);
  return new Map((await tiposDePieza(tx)).map((tipo) => [tipo.id, tipo.nombre]));
}

const DESTAPA_UNO_DESACTIVADO = "Con ese cambio volvería una semana que pide un tipo desactivado. Activa primero ese tipo.";

/** Los creadores, activos o no, cuya parrilla pide ese tipo de hoy en adelante: uno desactivado puede volver con su semana. */
export async function creadoresQuePiden(db: Db, tipoId: string): Promise<{ id: string; nombre: string; activo: boolean }[]> {
  const hoy = hoyEnBogota();
  const todos = await db.select({ id: creadores.id, nombre: creadores.nombre, activo: creadores.activo }).from(creadores).orderBy(asc(creadores.nombre));
  const parrillas = await leerParrilla(db, todos.map((creador) => creador.id), hoy);
  return todos.filter((creador) => {
    const { normas, cambios } = parrillas.get(creador.id)!;
    return cambios.some((cambio) => cambio.tipoId === tipoId) || tiposPorVenir(normas, hoy).includes(tipoId);
  });
}

/** La semana como se lee en la bitácora: "Mañana 08:00 (lun Reel, mar Carrusel); Tarde 18:00 (vacío)". */
function semanaLegible(semana: Semana, nombreDeTipo: Map<string, string>): string {
  return porHora(semana)
    .map(({ nombre, hora, tipoPorDia }) => {
      const dias = DIAS.flatMap(({ valor, corto }) => (tipoPorDia[valor] ? [`${corto} ${nombreDeTipo.get(tipoPorDia[valor]) ?? tipoPorDia[valor]}`] : []));
      return `${nombre} ${hora} (${dias.join(", ") || "vacío"})`;
    })
    .join("; ") || "sin espacios";
}

/** Escribe una norma nueva o, si `reemplaza` a una, le cambia a esa misma fila las fechas y los espacios. */
async function escribirNorma(
  tx: Db,
  { actor, creador, nombreDeTipo }: { actor: ActorDeMedia; creador: Creador; nombreDeTipo: Map<string, string> },
  { desde, hasta, espacios }: Norma,
  reemplaza?: NormaGuardada,
): Promise<void> {
  const etiqueta = `Semana de ${creador.nombre} desde el ${desde}`;
  const rastro = { db: tx, tabla: parrillaNormas, nombreTabla: "parrilla_normas" as const, actorId: actor.id, etiqueta };
  const normaId = reemplaza?.id ?? await crearConRastro(rastro, { creadorId: creador.id, desde, hasta, creadaPor: actor.id });
  if (reemplaza) await editarConRastro(rastro, normaId, { desde, hasta });
  await registrarEspacios(tx, creador.id, espacios.map((espacio) => espacio.id));
  if (reemplaza) await tx.delete(parrillaNormaEspacios).where(eq(parrillaNormaEspacios.normaId, normaId));
  const deLaNorma = { creadorId: creador.id, normaId };
  if (espacios.length > 0) {
    await tx.insert(parrillaNormaEspacios).values(espacios.map(({ id: espacioId, nombre, hora }) => ({ ...deLaNorma, espacioId, nombre, hora })));
  }
  const tipos = espacios.flatMap(({ id: espacioId, tipoPorDia }) =>
    Object.entries(tipoPorDia).flatMap(([dia, tipoId]) => (tipoId ? [{ ...deLaNorma, espacioId, diaSemana: Number(dia), tipoId }] : [])));
  if (tipos.length > 0) await tx.insert(parrillaNormaTipos).values(tipos);
  const valorAnterior = reemplaza ? semanaLegible(reemplaza.espacios, nombreDeTipo) : null;
  const valorNuevo = semanaLegible(espacios, nombreDeTipo);
  if (valorAnterior === valorNuevo) return;
  await tx.insert(changeLog).values({
    tabla: "parrilla_normas",
    registroId: normaId,
    etiqueta,
    campo: "espacios",
    valorAnterior,
    valorNuevo,
    origen: "app",
    userId: actor.id,
  });
}

/** La norma con ese id, si es de este creador y empieza hoy o después. */
function exigirQueSeCambie(normas: readonly NormaGuardada[], normaId: string): NormaGuardada {
  const norma = normas.find((n) => n.id === normaId);
  if (!norma) throw new ErrorDeApp("Esa semana ya no está. Recarga la página.", 404);
  if (norma.desde < hoyEnBogota()) throw new ErrorDeApp("Esa semana empezó antes de hoy y ya no se cambia ni se quita. Pon otra que la releve.", 422);
  return norma;
}

/** La semana tipo de un creador desde hoy o después. Cambia la de `normaId`; sin él, la misma pareja de fechas reemplaza a la que estaba. */
export async function guardarNorma(actor: ActorDeMedia, entrada: EntradaNorma, db: Db = dbDeLaApp): Promise<void> {
  const { creadorId, normaId, ...norma } = validar(esquemaNorma, entrada);
  exigirQueNoHayaPasado(norma.desde);
  await enTransaccion(db, async (tx) => {
    const creador = await tomarCreador(tx, actor, creadorId);
    const normas = (await leerNormas(tx, [creadorId])).get(creadorId) ?? [];
    const misma = normas.find((n) => n.desde === norma.desde && n.hasta === norma.hasta);
    const nombreDeTipo = await exigirTipos(tx, tiposDe(norma.espacios));
    const cambiada = normaId ? exigirQueSeCambie(normas, normaId) : misma;
    if (misma && misma !== cambiada) throw new ErrorDeApp("Ya hay otra semana con esas mismas fechas. Escoge otras, o cambia esa.", 422);
    // Al moverla, los días que deja libres vuelven a la que tapaba.
    if (cambiada) await exigirTipos(tx, tiposPorVenir([...normas.filter((n) => n !== cambiada), norma], hoyEnBogota()), DESTAPA_UNO_DESACTIVADO);
    await escribirNorma(tx, { actor, creador, nombreDeTipo }, norma, cambiada);
  });
}

/**
 * Mover una que ya venía rigiendo: lo que pasó no se toca. Desde hoy hasta la víspera se pone lo que ella tapaba, y al terminar vuelve sola.
 */
export async function retomarNorma(actor: ActorDeMedia, normaId: string, desde: string, db: Db = dbDeLaApp): Promise<void> {
  const buscada = validar(id, normaId);
  const dia = validar(z.iso.date("Elige desde qué día rige."), desde);
  const hoy = hoyEnBogota();
  if (dia <= hoy) throw new ErrorDeApp("Escoge un día después de hoy: esa semana ya está rigiendo.", 422);
  await enTransaccion(db, async (tx) => {
    const [fila] = await tx.select({ creadorId: parrillaNormas.creadorId }).from(parrillaNormas).where(eq(parrillaNormas.id, buscada));
    if (!fila) throw new ErrorDeApp("Esa semana ya no está. Recarga la página.", 404);
    const creador = await tomarCreador(tx, actor, fila.creadorId);
    const normas = (await leerNormas(tx, [fila.creadorId])).get(fila.creadorId) ?? [];
    const norma = normas.find((n) => n.id === buscada);
    if (!norma || norma.desde >= hoy) throw new ErrorDeApp("Esa semana cambió. Recarga la página.", 409);
    if (norma.hasta && dia > norma.hasta) throw new ErrorDeApp("Esa semana termina antes de ese día.", 422);
    const mientras = loQueVuelveSin(normas, norma, hoy, sumarDias(dia, -1));
    const contexto = { actor, creador, nombreDeTipo: await exigirTipos(tx, mientras.flatMap(({ espacios }) => tiposDe(espacios)), DESTAPA_UNO_DESACTIVADO) };
    for (const tramo of mientras) await escribirNorma(tx, contexto, tramo);
  });
}

/** Solo una que empieza hoy o después: al irse, vuelve la anterior. */
export async function quitarNorma(actor: ActorDeMedia, normaId: string, db: Db = dbDeLaApp): Promise<void> {
  const buscada = validar(id, normaId);
  await enTransaccion(db, async (tx) => {
    const [fila] = await tx.select({ creadorId: parrillaNormas.creadorId }).from(parrillaNormas).where(eq(parrillaNormas.id, buscada));
    if (!fila) throw new ErrorDeApp("Esa semana ya no está. Recarga la página.", 404);
    const creador = await tomarCreador(tx, actor, fila.creadorId);
    const normas = (await leerNormas(tx, [fila.creadorId])).get(fila.creadorId) ?? [];
    const norma = exigirQueSeCambie(normas, buscada);
    // La que vuelve pudo quedarse con un tipo que se desactivó mientras esta la tapaba.
    const nombreDeTipo = await exigirTipos(tx, tiposPorVenir(normas.filter((n) => n !== norma), hoyEnBogota()), DESTAPA_UNO_DESACTIVADO);
    await tx.insert(changeLog).values({
      tabla: "parrilla_normas",
      registroId: norma.id,
      etiqueta: `Semana de ${creador.nombre} desde el ${norma.desde}`,
      campo: "borrado",
      valorAnterior: semanaLegible(norma.espacios, nombreDeTipo),
      valorNuevo: null,
      origen: "app",
      userId: actor.id,
    });
    await tx.delete(parrillaNormas).where(eq(parrillaNormas.id, norma.id));
  });
}

/** El cambio de ese espacio ese día, solo si es de este creador: el id del espacio lo manda la pantalla. */
async function cambioDeEseDia(tx: Db, creadorId: string, espacioId: string, fecha: string) {
  const [cambio] = await tx
    .select()
    .from(parrillaCambiosDeUnDia)
    .where(and(
      eq(parrillaCambiosDeUnDia.creadorId, creadorId),
      eq(parrillaCambiosDeUnDia.espacioId, espacioId),
      eq(parrillaCambiosDeUnDia.fecha, fecha),
    ));
  return cambio;
}

const etiquetaDeCambio = (creador: Creador, nombre: string, fecha: string) => `${nombre} de ${creador.nombre} el ${fecha}`;

/** Abre, cambia o cierra un espacio en una fecha, sin tocar la semana tipo. */
export async function cambiarUnDia(actor: ActorDeMedia, entrada: EntradaCambio, db: Db = dbDeLaApp): Promise<void> {
  const { creadorId, fecha, espacio, tipoId } = validar(esquemaCambio, entrada);
  exigirQueNoHayaPasado(fecha);
  await enTransaccion(db, async (tx) => {
    const creador = await tomarCreador(tx, actor, creadorId);
    const normas = (await leerNormas(tx, [creadorId])).get(creadorId) ?? [];
    await exigirTipos(tx, tipoId ? [tipoId] : []);
    const existente = await cambioDeEseDia(tx, creadorId, espacio.id, fecha);
    // Cerrar uno que solo existía ese día es quitarlo: no hay semana tipo que tapar.
    const enLaSemana = normaVigente(normas, fecha)?.espacios.some((e) => e.id === espacio.id && e.tipoPorDia[diaDeLaSemana(fecha)]);
    if (tipoId === null && !enLaSemana) {
      if (existente) await borrarCambio(tx, actor, creador, existente);
      return;
    }
    await registrarEspacios(tx, creadorId, [espacio.id]);
    const rastro = {
      db: tx,
      tabla: parrillaCambiosDeUnDia,
      nombreTabla: "parrilla_cambios_de_un_dia" as const,
      actorId: actor.id,
      etiqueta: etiquetaDeCambio(creador, espacio.nombre, fecha),
    };
    const datos = { nombre: espacio.nombre, hora: espacio.hora, tipoId };
    if (existente) await editarConRastro(rastro, existente.id, datos);
    else await crearConRastro(rastro, { ...datos, creadorId, espacioId: espacio.id, fecha, creadoPor: actor.id });
  });
}

async function borrarCambio(tx: Db, actor: ActorDeMedia, creador: Creador, cambio: typeof parrillaCambiosDeUnDia.$inferSelect): Promise<void> {
  await tx.insert(changeLog).values({
    tabla: "parrilla_cambios_de_un_dia",
    registroId: cambio.id,
    etiqueta: etiquetaDeCambio(creador, cambio.nombre, cambio.fecha),
    campo: "borrado",
    valorAnterior: `${cambio.nombre} ${cambio.hora}${cambio.tipoId ? "" : " (cerrado)"}`,
    valorNuevo: null,
    origen: "app",
    userId: actor.id,
  });
  await tx.delete(parrillaCambiosDeUnDia).where(eq(parrillaCambiosDeUnDia.id, cambio.id));
}

/** Ese día vuelve a lo que diga la semana tipo. */
export async function quitarCambioDeUnDia(actor: ActorDeMedia, cambioId: string, db: Db = dbDeLaApp): Promise<void> {
  const buscado = validar(id, cambioId);
  await enTransaccion(db, async (tx) => {
    const leer = async () => (await tx.select().from(parrillaCambiosDeUnDia).where(eq(parrillaCambiosDeUnDia.id, buscado)))[0];
    const visto = await leer();
    const creador = visto && await tomarCreador(tx, actor, visto.creadorId);
    // Se vuelve a leer con el creador tomado: otra persona pudo quitarlo mientras tanto.
    const cambio = creador && await leer();
    if (!cambio) throw new ErrorDeApp("Ese cambio ya no está. Recarga la página.", 404);
    exigirQueNoHayaPasado(cambio.fecha);
    await borrarCambio(tx, actor, creador, cambio);
  });
}

/**
 * El mismo cambio, todas las semanas desde ese día. Lo que ya venía rigiendo se releva con una copia desde el primer día en que le
 * toque (la norma abierta que vuelve al terminar una temporada también cambia); lo que empieza después se cambia en su sitio.
 */
export async function cambiarCadaSemana(actor: ActorDeMedia, entrada: EntradaCadaSemana, db: Db = dbDeLaApp): Promise<void> {
  const { creadorId, fecha, espacio, tipoId, idNuevo } = validar(esquemaCadaSemana, entrada);
  exigirQueNoHayaPasado(fecha);
  const conElCambio = (semana: Semana) => ponerCadaSemana(semana, diaDeLaSemana(fecha), espacio, tipoId, idNuevo);

  await enTransaccion(db, async (tx) => {
    const creador = await tomarCreador(tx, actor, creadorId);
    const normas = (await leerNormas(tx, [creadorId])).get(creadorId) ?? [];
    const contexto = { actor, creador, nombreDeTipo: await exigirTipos(tx, tipoId ? [tipoId] : []) };

    const porEmpezar = normas.filter((norma) => norma.desde >= fecha);
    const relevos = new Map<NormaGuardada | undefined, string>();
    for (const { desde, norma } of tramosDesde(normas, fecha)) {
      if (!relevos.has(norma) && !(norma && porEmpezar.includes(norma))) relevos.set(norma, desde);
    }

    for (const norma of porEmpezar) {
      const espacios = conElCambio(norma.espacios);
      if (JSON.stringify(espacios) !== JSON.stringify(norma.espacios)) await escribirNorma(tx, contexto, { ...norma, espacios }, norma);
    }
    for (const [norma, desde] of relevos) {
      const antes = norma?.espacios ?? [];
      const espacios = conElCambio(antes);
      if (JSON.stringify(espacios) === JSON.stringify(antes)) continue;
      await escribirNorma(tx, contexto, { desde, hasta: norma?.hasta ?? null, espacios });
    }

    const deEseDia = await cambioDeEseDia(tx, creadorId, espacio.id, fecha);
    if (deEseDia) await borrarCambio(tx, actor, creador, deEseDia);
  });
}
