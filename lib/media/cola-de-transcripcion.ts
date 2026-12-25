import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { transcripciones } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { Fetcher } from "@/lib/grain/leer";
import { MAX_SEGUNDOS_CRON } from "@/lib/tiempos";
import { consultarTrabajo, ESPERA_DE_TRANSCRIPCION_MS, pedirTranscripcion, type Transcripcion } from "./transcriptor";
import { ESPERA_DE_TRADUCCION_MS, traducir } from "./traductor";

/**
 * La cola de videos por transcribir. Cada reclamo toma un video y da un solo paso pago (transcribir, consultar o traducir), que se
 * guarda antes de dar el siguiente: si la función muere, lo pagado queda.
 */

const TRABAJADORES = 8;
export const MAX_INTENTOS = 5;
/** Más de lo que vive una función: un reclamo vencido es de alguien que ya no va a escribir. También es la pausa antes de reintentar. */
export const VENCE_EL_RECLAMO_MS = 6 * 60_000;
const MARGEN_MS = 50_000;
const PAUSA_POR_RITMO_MS = 5_000;
/** Después de esto no se toma otro video: el paso más largo ya no cabría antes de que corten la función. */
const TOMANDO_VIDEOS_MS = MAX_SEGUNDOS_CRON * 1000 - Math.max(ESPERA_DE_TRANSCRIPCION_MS, ESPERA_DE_TRADUCCION_MS) - MARGEN_MS;

const SIN_TRADUCIR = "No se pudo traducir: el guion quedó en su idioma original.";

type Reclamo = Pick<typeof transcripciones.$inferSelect, "id" | "url" | "guion" | "sinTraducir" | "error" | "modo" | "trabajoExterno" | "intentos"> & { reclamadaEn: Date };
type Cambios = Partial<typeof transcripciones.$inferInsert>;
type Servicio = "transcribir" | "traducir";
/** Qué se guarda del paso y, si el servicio no nos atendió a nosotros, cómo sigue la pasada. */
type Paso = { cambios: Cambios; detener?: Servicio; pausar?: boolean };

/** Toma el video más viejo que nadie tenga y cuenta el intento de una vez: uno que tumba la función también se gasta. */
export async function reclamar(db: Db, { ahora = new Date(), detenidos = new Set() }: { ahora?: Date; detenidos?: ReadonlySet<Servicio> } = {}): Promise<Reclamo | null> {
  const libre = db
    .select({ id: transcripciones.id })
    .from(transcripciones)
    .where(
      and(
        eq(transcripciones.estado, "pendiente"),
        or(isNull(transcripciones.reclamadaEn), lt(transcripciones.reclamadaEn, new Date(ahora.getTime() - VENCE_EL_RECLAMO_MS))),
        detenidos.has("transcribir") ? eq(transcripciones.sinTraducir, true) : undefined,
        detenidos.has("traducir") ? eq(transcripciones.sinTraducir, false) : undefined,
      ),
    )
    .orderBy(asc(transcripciones.createdAt), asc(transcripciones.id))
    .limit(1)
    .for("update", { skipLocked: true });
  const [fila] = await db
    .update(transcripciones)
    .set({ reclamadaEn: ahora, intentos: sql`${transcripciones.intentos} + 1` })
    // Con `=` y no con `IN`: así Postgres resuelve la subconsulta una sola vez y no bloquea de más.
    .where(sql`${transcripciones.id} = (${libre})`)
    .returning();
  return fila ? { ...fila, reclamadaEn: ahora } : null;
}

/** Solo escribe si el video sigue siendo de quien lo reclamó. Insiste una vez: lo que se guarda ya está pagado. */
async function guardar(db: Db, reclamo: Reclamo, cambios: Cambios): Promise<void> {
  const escribir = async () => {
    await db
      .update(transcripciones)
      .set(cambios)
      .where(and(eq(transcripciones.id, reclamo.id), eq(transcripciones.estado, "pendiente"), eq(transcripciones.reclamadaEn, reclamo.reclamadaEn)));
  };
  await escribir().catch(escribir);
}

const terminar = (cambios: Cambios): Cambios => ({ error: null, sinTraducir: false, trabajoExterno: null, ...cambios, reclamadaEn: null, procesadaEn: new Date() });

/** El paso salió bien: el video vuelve a la cola para el siguiente, y el intento no se le cuenta. */
const seguir = (reclamo: Reclamo, cambios: Cambios): Cambios => ({ error: null, intentos: reclamo.intentos - 1, ...cambios, reclamadaEn: null });

/** Un guion ya pagado se entrega aunque no se haya podido traducir. */
const rendirse = (reclamo: Reclamo, motivo: string): Cambios =>
  terminar(reclamo.sinTraducir ? { estado: "listo", sinTraducir: true, error: SIN_TRADUCIR } : { estado: "fallo", error: motivo, trabajoExterno: reclamo.trabajoExterno });

/** No suelta el reclamo: al vencerse, el video vuelve a estar libre. */
const esperar = (reclamo: Reclamo, motivo: string, cambios: Cambios = {}): Cambios =>
  reclamo.intentos >= MAX_INTENTOS ? { ...rendirse(reclamo, motivo), ...cambios } : { error: motivo, ...cambios };

const modoDe = (reclamo: Reclamo) => (reclamo.modo === "generate" ? "generate" : "auto");

function trasTranscribir(reclamo: Reclamo, resultado: Transcripcion): Cambios {
  const modo = modoDe(reclamo);
  switch (resultado.tipo) {
    case "texto": {
      const { guion, idioma, coberturaSeg } = resultado;
      const leido = { guion, idioma, modo, coberturaSeg: coberturaSeg === null ? null : String(coberturaSeg) };
      return idioma === "es" ? terminar({ ...leido, estado: "listo" }) : seguir(reclamo, { ...leido, sinTraducir: true, trabajoExterno: null, intentos: 0 });
    }
    case "en_espera":
      return seguir(reclamo, { trabajoExterno: resultado.trabajo });
    case "sin_texto":
      return modo === "auto"
        ? seguir(reclamo, { modo: "generate", trabajoExterno: null })
        : terminar({ estado: "sin_transcript", modo, error: "No se encontró voz ni texto en el video." });
    case "fallo":
      return terminar({ estado: "fallo", modo, error: resultado.motivo });
    case "cuenta_detenida":
    case "ritmo":
      return seguir(reclamo, { error: resultado.motivo });
    case "reintentar":
      return esperar(reclamo, resultado.motivo, resultado.trabajoPerdido ? { trabajoExterno: null } : {});
  }
}

async function transcribir(reclamo: Reclamo, fetcher: Fetcher): Promise<Paso> {
  const resultado = reclamo.trabajoExterno
    ? await consultarTrabajo(reclamo.trabajoExterno, fetcher)
    : await pedirTranscripcion(reclamo.url, modoDe(reclamo), fetcher);
  return {
    cambios: trasTranscribir(reclamo, resultado),
    detener: resultado.tipo === "cuenta_detenida" ? "transcribir" : undefined,
    pausar: resultado.tipo === "ritmo",
  };
}

async function ponerEnEspanol(reclamo: Reclamo, fetcher: Fetcher): Promise<Paso> {
  const resultado = await traducir(reclamo.guion ?? "", fetcher);
  switch (resultado.tipo) {
    case "texto":
      return { cambios: terminar({ estado: "listo", guion: resultado.guion }) };
    case "incompleta":
      return { cambios: rendirse(reclamo, SIN_TRADUCIR) };
    case "reintentar":
      return { cambios: esperar(reclamo, "El servicio que traduce no respondió.") };
    case "ritmo":
      return { cambios: seguir(reclamo, { error: resultado.motivo }), pausar: true };
    case "cuenta_detenida":
      return { cambios: seguir(reclamo, { error: resultado.motivo }), detener: "traducir" };
  }
}

async function darUnPaso(reclamo: Reclamo, fetcher: Fetcher): Promise<Paso> {
  if (reclamo.intentos > MAX_INTENTOS) return { cambios: rendirse(reclamo, reclamo.error ?? "No se pudo transcribir.") };
  return reclamo.sinTraducir ? ponerEnEspanol(reclamo, fetcher) : transcribir(reclamo, fetcher);
}

/** Avanza la cola hasta vaciarla, quedarse sin tiempo o que los dos servicios estén detenidos. Con la cola vacía hace una sola consulta. */
export async function avanzarCola(db: Db, { fetcher = fetch, pausaMs = PAUSA_POR_RITMO_MS }: { fetcher?: Fetcher; pausaMs?: number } = {}): Promise<{ pasos: number; detenidos: Servicio[] }> {
  const limite = Date.now() + TOMANDO_VIDEOS_MS;
  const detenidos = new Set<Servicio>();
  let pasos = 0;
  const siguiente = () => (Date.now() < limite && detenidos.size < 2 ? reclamar(db, { detenidos }) : null);

  async function trabajar(primero: Reclamo | null) {
    for (let reclamo = primero; reclamo; reclamo = await siguiente()) {
      pasos += 1;
      try {
        const { cambios, detener, pausar } = await darUnPaso(reclamo, fetcher);
        if (detener) detenidos.add(detener);
        await guardar(db, reclamo, cambios);
        if (pausar) await new Promise((seguir) => setTimeout(seguir, pausaMs));
      } catch (error) {
        console.error("[transcribir] un video falló sin controlar", reclamo.id, error instanceof Error ? error.message : error);
      }
    }
  }

  const primero = await siguiente();
  if (!primero) return { pasos, detenidos: [] };
  // Un trabajador que se cae no puede cortar los pasos que otros ya pagaron.
  const terminados = await Promise.allSettled([trabajar(primero), ...Array.from({ length: TRABAJADORES - 1 }, async () => trabajar(await siguiente()))]);
  for (const uno of terminados) {
    if (uno.status === "rejected") console.error("[transcribir] un trabajador se cayó", uno.reason instanceof Error ? uno.reason.message : uno.reason);
  }
  return { pasos, detenidos: [...detenidos] };
}
