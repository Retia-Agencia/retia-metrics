import { and, asc, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { crucesDeCrudo, crudos, grabaciones, guiones, tramosOidos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { vigente } from "@/lib/queries/vigente";
import { MAX_SEGUNDOS_CRON } from "@/lib/tiempos";
import { AudioIlegible, comoWav, huecosConVoz, leerIndice, leerTramo, type IndiceDeAudio } from "./audio-del-crudo";
import { crudosDeDrive, CrudoInaccesible, type ArchivoDelCrudo, type FuenteDeCrudos } from "./carpeta-del-crudo";
import { cruzarGuiones, type Palabra, type Propuesta } from "./cruzar-guiones";
import { enSuOrden } from "./grabaciones";
import { ESPERA_DEL_OYENTE_MS, oyenteDeLaApp, type Escucha, type Oyente } from "./oyente";

/**
 * Los cruces por hacer. Cada pasada toma uno y avanza lo que alcance: oye los videos por tramos de cinco minutos y guarda cada tramo
 * apenas lo paga, así que la siguiente sigue donde quedó. Con todo oído, cruza y deja la propuesta. No toca guiones ni piezas.
 */

export const MAX_INTENTOS = 5;
/** Más de lo que vive una función: un reclamo vencido es de alguien que ya no va a escribir. */
export const VENCE_EL_RECLAMO_MS = 6 * 60_000;
/** Cinco minutos en mono a 16 kHz pesan 10 MB: cabe en el límite de 25 MB de los servicios que lo tienen. */
const TRAMO_SEG = 300;
/** Cada tramo se oye un poco más allá de su final, para no partir una palabra. */
const SOLAPE_SEG = 3;
/** Volver a oír un hueco desde un poco antes: con el mismo comienzo, el servicio se lo vuelve a saltar. */
const ANTES_DEL_HUECO_SEG = 4;
const DESPUES_DEL_HUECO_SEG = 2;
const DURACION_MS = MAX_SEGUNDOS_CRON * 1000;
/** Un tramo tarda unos 40 segundos en llegar de Drive: pasado este punto, uno nuevo no alcanza a pagarse. */
const EMPEZANDO_MS = 170_000;
/** Después de esto no se lee ni se paga nada más: queda lo que tarda el servicio y lo que toma guardar. */
const PAGANDO_MS = DURACION_MS - ESPERA_DEL_OYENTE_MS - 15_000;

type Reclamo = Pick<typeof crucesDeCrudo.$inferSelect, "id" | "crudoId" | "url" | "archivos" | "intentos"> & { reclamadoEn: Date };
type Cambios = Partial<typeof crucesDeCrudo.$inferInsert>;
type TramoOido = typeof tramosOidos.$inferSelect;
/** Un paso pago, que se guarda antes de dar el siguiente. Nulo si alcanzó. `detenido`: el servicio no nos atiende y la pasada se corta. */
type Freno = Exclude<Escucha, { tipo: "palabras" }> | null;
type Paso = () => Promise<Freno>;

async function reclamar(db: Db): Promise<Reclamo | null> {
  const ahora = new Date();
  const libre = db
    .select({ id: crucesDeCrudo.id })
    .from(crucesDeCrudo)
    .where(and(
      inArray(crucesDeCrudo.estado, ["en_cola", "oyendo", "cruzando"]),
      or(isNull(crucesDeCrudo.reclamadoEn), lt(crucesDeCrudo.reclamadoEn, new Date(ahora.getTime() - VENCE_EL_RECLAMO_MS))),
    ))
    .orderBy(asc(crucesDeCrudo.pedidoEn), asc(crucesDeCrudo.id))
    .limit(1)
    .for("update", { skipLocked: true });
  const [fila] = await db
    .update(crucesDeCrudo)
    .set({ reclamadoEn: ahora, intentos: sql`${crucesDeCrudo.intentos} + 1` })
    // Con `=` y no con `IN`: así Postgres resuelve la subconsulta una sola vez y no bloquea de más.
    .where(sql`${crucesDeCrudo.id} = (${libre})`)
    .returning();
  return fila ? { ...fila, reclamadoEn: ahora } : null;
}

/** Solo escribe si el cruce sigue siendo de quien lo reclamó; dice si lo hizo. */
async function guardar(db: Db, reclamo: Reclamo, cambios: Cambios): Promise<boolean> {
  const escritas = await db
    .update(crucesDeCrudo)
    .set(cambios)
    .where(and(eq(crucesDeCrudo.id, reclamo.id), eq(crucesDeCrudo.reclamadoEn, reclamo.reclamadoEn)))
    .returning();
  return escritas.length > 0;
}

const fallar = (db: Db, reclamo: Reclamo, motivo: string) => guardar(db, reclamo, { estado: "fallo", motivo, reclamadoEn: null, terminadoEn: new Date() });

/** Por qué ya no vale la pena pagar este cruce, si algo cambió desde que se pidió. */
async function yaNoSirve(db: Db, reclamo: Reclamo): Promise<string | null> {
  const [crudo] = await db
    .select({ url: crudos.url })
    .from(crudos)
    .innerJoin(grabaciones, eq(grabaciones.id, crudos.grabacionId))
    .where(and(eq(crudos.id, reclamo.crudoId), vigente(grabaciones)));
  if (!crudo) return "La grabación se anuló.";
  return crudo.url === reclamo.url ? null : "El link del crudo cambió. Vuelve a pedir el cruce.";
}

/** Deja de leer al pasar la hora: un Drive lento no puede llevarse la función sin que el cruce lo anote. */
const hastaLas = (fuente: FuenteDeCrudos, limite: number): FuenteDeCrudos => ({
  videos: (url) => fuente.videos(url),
  abrir: (video) => {
    const leer = fuente.abrir(video);
    return async (desde, hasta) => {
      if (Date.now() > limite) throw new Error("Se acabó el tiempo de esta pasada.");
      return leer(desde, hasta);
    };
  },
});

/** Un mismo video dos veces en la carpeta se oye una. */
const sinRepetir = (archivos: readonly ArchivoDelCrudo[]) => [...new Map(archivos.filter((a) => !a.ilegible).map((a) => [a.huella, a])).values()];

/** Un resto más corto que medio solape ya lo oye el tramo anterior. */
const cuantosTramos = (duracionSeg: number) => Math.max(1, Math.ceil((duracionSeg - SOLAPE_SEG / 2) / TRAMO_SEG));

export const tramosDe = (archivos: readonly ArchivoDelCrudo[]) =>
  sinRepetir(archivos).flatMap((archivo) => Array.from({ length: cuantosTramos(archivo.duracionSeg) }, (_, i) => ({ archivo, desdeSeg: i * TRAMO_SEG })));

async function revisarVideos(fuente: FuenteDeCrudos, url: string): Promise<ArchivoDelCrudo[]> {
  return Promise.all((await fuente.videos(url)).map(async (video) => {
    try {
      const { duracionSeg } = await leerIndice(fuente.abrir(video), video.bytes);
      return { ...video, duracionSeg, ilegible: null };
    } catch (error) {
      if (error instanceof AudioIlegible) return { ...video, duracionSeg: 0, ilegible: error.message };
      throw error;
    }
  }));
}

/** Corre las palabras y descarta las de afuera. */
const entre = (palabras: readonly Palabra[], corrimiento: number, desde: number, hasta: number): Palabra[] =>
  palabras.map(([texto, a, b]): Palabra => [texto, a + corrimiento, b + corrimiento]).filter(([, a]) => a >= desde && a < hasta);

/** Postgres no guarda el carácter nulo, y un servicio puede devolverlo. */
const limpias = (palabras: readonly Palabra[]) => palabras.map(([texto, a, b]): Palabra => [texto.replaceAll("\u0000", ""), a, b]);

/** Insiste una vez: ya está pagado. */
const guardarLoPagado = (escribir: () => Promise<unknown>) => escribir().catch(escribir);

async function oirTramo(db: Db, archivo: ArchivoDelCrudo, desdeSeg: number, audio: Int16Array, oyente: Oyente): Promise<Freno> {
  const escucha = await oyente.oir(comoWav(audio));
  if (escucha.tipo !== "palabras") return escucha;
  // El solape se reparte por la mitad: lo que empieza antes es de este tramo y lo demás del siguiente.
  const desde = desdeSeg === 0 ? 0 : desdeSeg + SOLAPE_SEG / 2;
  await guardarLoPagado(() => db.insert(tramosOidos).values({
    huella: archivo.huella,
    desdeSeg,
    palabras: limpias(entre(escucha.palabras, desdeSeg, desde, desdeSeg + TRAMO_SEG + SOLAPE_SEG / 2)),
    huecosPorOir: huecosConVoz(audio, escucha.palabras).map(([a, b]) => [a + desdeSeg, b + desdeSeg]),
    huecos: [],
    servicio: oyente.nombre,
    costoUsd: String(escucha.costoUsd),
  }).onConflictDoNothing());
  return null;
}

/** Vuelve a oír, uno por uno, solo los pedazos donde sonaba alguien y no hubo texto. Lo que tampoco salga queda anotado. */
async function oirHuecos(db: Db, tramo: TramoOido, leerAudio: (desde: number, hasta: number) => Promise<Int16Array>, oyente: Oyente, limite: number): Promise<Freno> {
  let { palabras, huecosPorOir, huecos } = tramo;
  let costoUsd = Number(tramo.costoUsd);
  while (huecosPorOir.length > 0) {
    const [desde, hasta] = huecosPorOir[0]!;
    const inicio = Math.max(0, desde - ANTES_DEL_HUECO_SEG);
    const audio = await leerAudio(inicio, hasta + DESPUES_DEL_HUECO_SEG);
    if (Date.now() > limite) return null;
    const escucha = await oyente.oir(comoWav(audio));
    if (escucha.tipo !== "palabras") return escucha;
    const encontradas = limpias(entre(escucha.palabras, inicio, desde, hasta));
    palabras = [...palabras, ...encontradas].sort((x, y) => x[1] - y[1]);
    if (encontradas.length === 0) huecos = [...huecos, [desde, hasta]];
    huecosPorOir = huecosPorOir.slice(1);
    costoUsd += escucha.costoUsd;
    await guardarLoPagado(() => db.update(tramosOidos).set({ palabras, huecosPorOir, huecos, costoUsd: String(costoUsd) }).where(eq(tramosOidos.id, tramo.id)));
  }
  return null;
}

const mensajeDe = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Los pasos que le faltan a un crudo: primero los tramos sin oír y después los huecos. */
async function pasosPendientes(db: Db, archivos: readonly ArchivoDelCrudo[], fuente: FuenteDeCrudos, oyente: Oyente, limite: number): Promise<Paso[]> {
  const unicos = sinRepetir(archivos);
  const oidos = unicos.length === 0 ? [] : await db.select().from(tramosOidos).where(inArray(tramosOidos.huella, unicos.map((archivo) => archivo.huella)));
  const ya = new Set(oidos.map((tramo) => `${tramo.huella} ${tramo.desdeSeg}`));
  const indices = new Map<string, Promise<IndiceDeAudio>>();
  const lectorDe = (archivo: ArchivoDelCrudo) => async (desde: number, hasta: number) => {
    const leer = fuente.abrir(archivo);
    const indice = indices.get(archivo.huella) ?? leerIndice(leer, archivo.bytes);
    indices.set(archivo.huella, indice);
    return leerTramo(await indice, leer, desde, hasta);
  };
  const tramos = tramosDe(archivos)
    .filter(({ archivo, desdeSeg }) => !ya.has(`${archivo.huella} ${desdeSeg}`))
    .map(({ archivo, desdeSeg }): Paso => async () => {
      const audio = await lectorDe(archivo)(desdeSeg, desdeSeg + TRAMO_SEG + SOLAPE_SEG);
      return Date.now() > limite ? null : oirTramo(db, archivo, desdeSeg, audio, oyente);
    });
  const huecos = oidos.filter((tramo) => tramo.huecosPorOir.length > 0).map((tramo): Paso => () =>
    oirHuecos(db, tramo, lectorDe(unicos.find((archivo) => archivo.huella === tramo.huella)!), oyente, limite));
  return [...tramos, ...huecos];
}

/**
 * Da los pasos que quepan en el tiempo, de a uno: Drive no entrega más rápido por pedirle varios tramos juntos, y así cada pasada alcanza
 * a pagar alguno. Se corta si el servicio no atiende o si el cruce ya es de otro.
 */
async function darPasos(db: Db, reclamo: Reclamo, pasos: readonly Paso[], inicio: number): Promise<{ detenido: string | null; motivo: string | null }> {
  let motivo: string | null = null;
  for (const paso of pasos) {
    if (Date.now() - inicio >= EMPEZANDO_MS || !(await guardar(db, reclamo, { estado: "oyendo" }))) break;
    try {
      const freno = await paso();
      if (freno?.tipo === "detenido") return { detenido: freno.motivo, motivo };
      if (freno) motivo = freno.motivo;
    } catch (error) {
      if (error instanceof CrudoInaccesible) throw error;
      console.error("[cruce] un tramo falló", reclamo.id, mensajeDe(error));
      motivo = "No pudimos oír uno de los videos.";
    }
  }
  return { detenido: null, motivo };
}

/** Cuánto hay pagado de estos videos: si cambia, la pasada avanzó. */
async function pagadoDe(db: Db, archivos: readonly ArchivoDelCrudo[]) {
  const huellas = sinRepetir(archivos).map((archivo) => archivo.huella);
  const [fila] = await db
    .select({ tramos: sql<number>`count(*)::int`, porOir: sql<number>`coalesce(sum(jsonb_array_length(${tramosOidos.huecosPorOir})), 0)::int` })
    .from(tramosOidos)
    .where(inArray(tramosOidos.huella, huellas));
  return `${fila!.tramos} ${fila!.porOir}`;
}

async function cruzar(db: Db, reclamo: Reclamo, archivos: readonly ArchivoDelCrudo[]): Promise<Propuesta> {
  const unicos = sinRepetir(archivos);
  const [llevados, tramos] = await Promise.all([
    db.select({ id: guiones.id, texto: guiones.texto }).from(guiones).innerJoin(crudos, eq(crudos.grabacionId, guiones.grabacionId)).where(eq(crudos.id, reclamo.crudoId)).orderBy(...enSuOrden),
    unicos.length === 0
      ? []
      : db.select({ huella: tramosOidos.huella, palabras: tramosOidos.palabras }).from(tramosOidos).where(inArray(tramosOidos.huella, unicos.map((a) => a.huella))).orderBy(asc(tramosOidos.huella), asc(tramosOidos.desdeSeg)),
  ]);
  const cruce = cruzarGuiones(llevados, unicos.map(({ id, huella }) => ({ id, palabras: tramos.filter((tramo) => tramo.huella === huella).flatMap((tramo) => tramo.palabras) })));
  return { ...cruce, videos: unicos.map(({ id, nombre, huella }) => ({ id, nombre, huella })) };
}

async function avanzar(db: Db, reclamo: Reclamo, drive: FuenteDeCrudos, oyente: Oyente, inicio: number): Promise<"listo" | "sigue" | "detenido"> {
  // El intento se cuenta al reclamar: a una función que muere sin avisar también se le acaban.
  const sobra = reclamo.intentos > MAX_INTENTOS ? "Algo falló al cruzar esta grabación." : await yaNoSirve(db, reclamo);
  if (sobra) {
    await fallar(db, reclamo, sobra);
    return "sigue";
  }
  const limite = inicio + PAGANDO_MS;
  const fuente = hastaLas(drive, limite);
  const archivos = reclamo.archivos ?? await revisarVideos(fuente, reclamo.url);
  await guardar(db, reclamo, { archivos, motivo: null });
  const primero = archivos[0];
  if (primero?.ilegible && archivos.every((archivo) => archivo.ilegible)) throw new CrudoInaccesible(primero.ilegible);

  const antes = await pagadoDe(db, archivos);
  // Oír un tramo puede descubrir huecos: se vuelve a preguntar qué falta hasta que nada falte o algo frene.
  for (let pagado = antes; ; ) {
    const pasos = await pasosPendientes(db, archivos, fuente, oyente, limite);
    if (pasos.length === 0) break;
    const { detenido, motivo } = await darPasos(db, reclamo, pasos, inicio);
    const ahora = await pagadoDe(db, archivos);
    if (!detenido && !motivo && ahora !== pagado && Date.now() - inicio < EMPEZANDO_MS) {
      pagado = ahora;
      continue;
    }
    // Un intento solo se gasta cuando nada avanzó.
    const intentos = ahora !== antes || detenido ? 0 : reclamo.intentos;
    if (intentos >= MAX_INTENTOS) await fallar(db, reclamo, motivo ?? "Drive está muy lento. Vuelve a intentarlo más tarde.");
    else if ((await pasosPendientes(db, archivos, fuente, oyente, limite)).length === 0) break;
    else await guardar(db, reclamo, { motivo: detenido ?? motivo, intentos, reclamadoEn: null });
    return detenido ? "detenido" : "sigue";
  }
  await guardar(db, reclamo, { estado: "cruzando" });
  const propuesta = await cruzar(db, reclamo, archivos);
  await guardar(db, reclamo, { estado: "listo", propuesta, motivo: null, reclamadoEn: null, terminadoEn: new Date() });
  return "listo";
}

/** Avanza los cruces pendientes hasta quedarse sin tiempo. Sin servicio que transcriba no hace nada; con la cola vacía, una consulta. */
export async function avanzarCruces(
  db: Db,
  { fuente, oyente = oyenteDeLaApp() }: { fuente?: FuenteDeCrudos; oyente?: Oyente | null } = {},
): Promise<{ listos: number }> {
  const inicio = Date.now();
  let listos = 0;
  if (!oyente) return { listos };
  while (Date.now() - inicio < EMPEZANDO_MS) {
    const reclamo = await reclamar(db);
    if (!reclamo) break;
    try {
      const fin = await avanzar(db, reclamo, fuente ?? crudosDeDrive(), oyente, inicio);
      if (fin === "listo") listos += 1;
      else break;
    } catch (error) {
      const inaccesible = error instanceof CrudoInaccesible;
      if (!inaccesible) console.error("[cruce] un cruce falló sin controlar", reclamo.id, mensajeDe(error));
      const motivo = inaccesible ? error.message : "Algo falló al cruzar esta grabación.";
      if (inaccesible || reclamo.intentos >= MAX_INTENTOS) await fallar(db, reclamo, motivo);
      // Sin soltar el reclamo, el siguiente intento espera a que venza.
      else await guardar(db, reclamo, { motivo });
    }
  }
  return { listos };
}
