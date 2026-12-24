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
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { diaDeLaSemana } from "@/lib/dias-habiles";
import { ErrorDeApp } from "@/lib/errors";
import { hoyEnBogota } from "@/lib/format";
import { normaVigente, tramosDesde, type CambioDeUnDia, type Norma } from "./espacios-del-dia";
import { creadorActivo, tiposDePieza, validar, type ActorDeMedia } from "./piezas";
import { DIAS, ponerCadaSemana, porHora, type Semana } from "./semana";

/**
 * Leer y guardar las normas de la parrilla y los cambios de un solo día. Qué espacios hay cada día lo responde
 * `espaciosDelDia` con lo que sale de aquí. Lo que ya empezó no se edita: se releva desde hoy o después.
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

const tiposDe = (semana: Semana) => semana.flatMap((espacio) => Object.values(espacio.tipoPorDia));

const nombresDe = (tipos: Awaited<ReturnType<typeof tiposDePieza>>) => new Map(tipos.map((tipo) => [tipo.id, tipo.nombre]));

/** Los nombres de los tipos, si todos se pueden poner: activos, o desactivados que esta parrilla ya usaba. */
async function exigirTipos(tx: Db, pedidos: (string | undefined)[], normas: NormaGuardada[]): Promise<Map<string, string>> {
  const tipos = await tiposDePieza(tx);
  const yaPuestos = normas.flatMap((norma) => tiposDe(norma.espacios));
  const sePuede = new Set([...tipos.filter((tipo) => tipo.activo).map((tipo) => tipo.id), ...yaPuestos]);
  if (pedidos.some((tipoId) => tipoId && !sePuede.has(tipoId))) throw new ErrorDeApp("Uno de los tipos está desactivado o ya no existe. Escoge otro.", 422);
  return nombresDe(tipos);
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

/** Escribe una norma nueva o, si `reemplaza` a una, le cambia los espacios. */
async function escribirNorma(
  tx: Db,
  { actor, creador, nombreDeTipo }: { actor: ActorDeMedia; creador: Creador; nombreDeTipo: Map<string, string> },
  { desde, hasta, espacios }: Norma,
  reemplaza?: NormaGuardada,
): Promise<void> {
  const etiqueta = `Semana de ${creador.nombre} desde el ${desde}`;
  const normaId = reemplaza?.id ?? await crearConRastro(
    { db: tx, tabla: parrillaNormas, nombreTabla: "parrilla_normas", actorId: actor.id, etiqueta },
    { creadorId: creador.id, desde, hasta, creadaPor: actor.id },
  );
  await registrarEspacios(tx, creador.id, espacios.map((espacio) => espacio.id));
  if (reemplaza) await tx.delete(parrillaNormaEspacios).where(eq(parrillaNormaEspacios.normaId, normaId));
  const deLaNorma = { creadorId: creador.id, normaId };
  if (espacios.length > 0) {
    await tx.insert(parrillaNormaEspacios).values(espacios.map(({ id: espacioId, nombre, hora }) => ({ ...deLaNorma, espacioId, nombre, hora })));
  }
  const tipos = espacios.flatMap(({ id: espacioId, tipoPorDia }) =>
    Object.entries(tipoPorDia).flatMap(([dia, tipoId]) => (tipoId ? [{ ...deLaNorma, espacioId, diaSemana: Number(dia), tipoId }] : [])));
  if (tipos.length > 0) await tx.insert(parrillaNormaTipos).values(tipos);
  await tx.insert(changeLog).values({
    tabla: "parrilla_normas",
    registroId: normaId,
    etiqueta,
    campo: "espacios",
    valorAnterior: reemplaza ? semanaLegible(reemplaza.espacios, nombreDeTipo) : null,
    valorNuevo: semanaLegible(espacios, nombreDeTipo),
    origen: "app",
    userId: actor.id,
  });
}

const YA_EMPEZO = "La semana de ese día empezó hoy y ya no se cambia. Pon el cambio desde mañana o después.";

/** La semana tipo de un creador desde un día. La misma pareja de fechas reemplaza a la que estaba, si no ha empezado. */
export async function guardarNorma(actor: ActorDeMedia, entrada: EntradaNorma, db: Db = dbDeLaApp): Promise<void> {
  const { creadorId, ...norma } = validar(esquemaNorma, entrada);
  exigirQueNoHayaPasado(norma.desde);
  await enTransaccion(db, async (tx) => {
    const creador = await tomarCreador(tx, actor, creadorId);
    const normas = (await leerNormas(tx, [creadorId])).get(creadorId) ?? [];
    const misma = normas.find((n) => n.desde === norma.desde && n.hasta === norma.hasta);
    if (misma && misma.desde <= hoyEnBogota()) throw new ErrorDeApp(YA_EMPEZO, 422);
    const nombreDeTipo = await exigirTipos(tx, tiposDe(norma.espacios), normas);
    await escribirNorma(tx, { actor, creador, nombreDeTipo }, norma, misma);
  });
}

/** Solo una que no ha empezado: al irse, sigue rigiendo la anterior. */
export async function quitarNorma(actor: ActorDeMedia, normaId: string, db: Db = dbDeLaApp): Promise<void> {
  const buscada = validar(id, normaId);
  await enTransaccion(db, async (tx) => {
    const [fila] = await tx.select({ creadorId: parrillaNormas.creadorId }).from(parrillaNormas).where(eq(parrillaNormas.id, buscada));
    if (!fila) throw new ErrorDeApp("Esa semana ya no está. Recarga la página.", 404);
    const creador = await tomarCreador(tx, actor, fila.creadorId);
    const norma = (await leerNormas(tx, [fila.creadorId])).get(fila.creadorId)?.find((n) => n.id === buscada);
    if (!norma) throw new ErrorDeApp("Esa semana ya no está. Recarga la página.", 404);
    if (norma.desde <= hoyEnBogota()) throw new ErrorDeApp("Esa semana ya empezó y no se quita. Pon otra que la releve.", 422);
    await tx.insert(changeLog).values({
      tabla: "parrilla_normas",
      registroId: norma.id,
      etiqueta: `Semana de ${creador.nombre} desde el ${norma.desde}`,
      campo: "borrado",
      valorAnterior: semanaLegible(norma.espacios, nombresDe(await tiposDePieza(tx))),
      valorNuevo: null,
      origen: "app",
      userId: actor.id,
    });
    await tx.delete(parrillaNormas).where(eq(parrillaNormas.id, norma.id));
  });
}

const etiquetaDeCambio = (creador: Creador, nombre: string, fecha: string) => `${nombre} de ${creador.nombre} el ${fecha}`;

/** Abre, cambia o cierra un espacio en una fecha, sin tocar la semana tipo. */
export async function cambiarUnDia(actor: ActorDeMedia, entrada: EntradaCambio, db: Db = dbDeLaApp): Promise<void> {
  const { creadorId, fecha, espacio, tipoId } = validar(esquemaCambio, entrada);
  exigirQueNoHayaPasado(fecha);
  await enTransaccion(db, async (tx) => {
    const creador = await tomarCreador(tx, actor, creadorId);
    const normas = (await leerNormas(tx, [creadorId])).get(creadorId) ?? [];
    await exigirTipos(tx, [tipoId ?? undefined], normas);
    const [existente] = await tx
      .select()
      .from(parrillaCambiosDeUnDia)
      .where(and(eq(parrillaCambiosDeUnDia.espacioId, espacio.id), eq(parrillaCambiosDeUnDia.fecha, fecha)));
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
export async function cambiarCadaSemana(actor: ActorDeMedia, entrada: EntradaCambio, db: Db = dbDeLaApp): Promise<void> {
  const { creadorId, fecha, espacio, tipoId } = validar(esquemaCambio, entrada);
  exigirQueNoHayaPasado(fecha);
  const hoy = hoyEnBogota();
  const idNuevo = crypto.randomUUID();
  const conElCambio = (semana: Semana) => ponerCadaSemana(semana, diaDeLaSemana(fecha), espacio, tipoId, idNuevo);

  await enTransaccion(db, async (tx) => {
    const creador = await tomarCreador(tx, actor, creadorId);
    const normas = (await leerNormas(tx, [creadorId])).get(creadorId) ?? [];
    const contexto = { actor, creador, nombreDeTipo: await exigirTipos(tx, [tipoId ?? undefined], normas) };

    const porEmpezar = normas.filter((norma) => norma.desde >= fecha && norma.desde > hoy);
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
      if (norma?.desde === desde) throw new ErrorDeApp(YA_EMPEZO, 422);
      await escribirNorma(tx, contexto, { desde, hasta: norma?.hasta ?? null, espacios });
    }

    const [deEseDia] = await tx.select().from(parrillaCambiosDeUnDia).where(and(eq(parrillaCambiosDeUnDia.espacioId, espacio.id), eq(parrillaCambiosDeUnDia.fecha, fecha)));
    if (deEseDia) await borrarCambio(tx, actor, creador, deEseDia);
  });
}
