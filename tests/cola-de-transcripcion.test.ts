import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { tandas, transcripciones, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { avanzarCola, MAX_INTENTOS } from "@/lib/media/cola-de-transcripcion";
import { VENCE_EL_RECLAMO_MS } from "@/lib/media/reclamo";
import type { ActorDeMedia } from "@/lib/media/piezas";
import { reintentarVideo, transcribirLinks } from "@/lib/media/transcribir-links";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";

/** No son puros: quién se queda con un video y qué se guarda de lo pagado lo deciden el UPDATE y sus condiciones. La red es de mentira. */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let actor: ActorDeMedia;

const LINK = "https://www.tiktok.com/@ana.prueba/video/7300000000000000001";
const OTRO = "https://www.tiktok.com/@ana.prueba/video/7300000000000000002";

const json = (estado: number, cuerpo: unknown) => new Response(JSON.stringify(cuerpo), { status: estado });
const texto = (text: string, lang: string) => ({ content: [{ text, offset: 0, duration: 4200 }], lang });
const traducido = (traduccion: string | null) => json(200, { content: [{ type: "text", text: JSON.stringify({ traduccion }) }], stop_reason: "end_turn" });

/** Los dos servicios: qué contesta cada uno y cuántas veces se le pidió algo que cuesta. */
function servicios({ transcribir, consultar, traducir }: Partial<Record<"transcribir" | "consultar" | "traducir", (url: string) => Response | Promise<Response>>>) {
  const pedidas: string[] = [];
  const falta = () => json(500, {});
  const fetcher = async (url: string) => {
    if (url.startsWith("https://api.anthropic.com/")) return (traducir ?? falta)(url);
    if (!url.includes("?")) return (consultar ?? falta)(url);
    pedidas.push(url);
    return (transcribir ?? falta)(url);
  };
  return { fetcher, pedidas };
}

const video = async () => (await db.select().from(transcripciones))[0]!;
const vencerElReclamo = () => db.update(transcripciones).set({ reclamadaEn: new Date(Date.now() - VENCE_EL_RECLAMO_MS - 1000) });

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => cerrar());
beforeEach(async () => {
  await vaciar();
  vi.stubEnv("SUPADATA_API_KEY", "de-prueba");
  vi.stubEnv("ANTHROPIC_API_KEY", "de-prueba");
  const [media] = await db.insert(users).values({ email: "media@retia.test", rol: "media", nombre: "Media" }).returning();
  actor = { id: media.id, rol: "media" };
});
afterEach(() => vi.unstubAllEnvs());

describe("la cola de transcripción", () => {
  // Falla si quien llega tarde escribe encima de quien retomó el video.
  it("un reclamo que ya es de otro no escribe su resultado", async () => {
    await transcribirLinks(actor, LINK, db);
    const { fetcher } = servicios({
      transcribir: async () => {
        await db.update(transcripciones).set({ reclamadaEn: new Date(Date.now() + 1000) });
        return json(200, texto("Llegué tarde", "es"));
      },
    });
    await avanzarCola(db, { fetcher });
    expect(await video()).toMatchObject({ estado: "pendiente", guion: null });
  });

  // Falla si una traducción caída hace pagar la transcripción otra vez.
  it("si falla la traducción, el siguiente intento solo traduce", async () => {
    await transcribirLinks(actor, LINK, db);
    let responde = false;
    const { fetcher, pedidas } = servicios({
      transcribir: () => json(200, texto("Hello", "en")),
      traducir: () => (responde ? traducido("Hola") : json(500, {})),
    });
    await avanzarCola(db, { fetcher });
    expect(await video()).toMatchObject({ estado: "pendiente", guion: "Hello", sinTraducir: true });

    responde = true;
    await vencerElReclamo();
    await avanzarCola(db, { fetcher });
    expect(await video()).toMatchObject({ estado: "listo", guion: "Hola", idioma: "en", sinTraducir: false, error: null });
    expect(pedidas).toHaveLength(1);
  });

  // Falla si un guion pagado se pierde o queda sin aviso cuando nunca se pudo traducir.
  it("tras el último intento entrega el guion en su idioma, con aviso", async () => {
    await transcribirLinks(actor, LINK, db);
    const { fetcher, pedidas } = servicios({ transcribir: () => json(200, texto("Hello", "en")), traducir: () => json(500, {}) });
    for (let intento = 0; intento < MAX_INTENTOS; intento += 1) {
      await avanzarCola(db, { fetcher });
      await vencerElReclamo();
    }
    expect(await video()).toMatchObject({ estado: "listo", guion: "Hello", sinTraducir: true, error: expect.stringContaining("idioma original") });
    expect(pedidas).toHaveLength(1);
  });

  // Falla si un video en espera se pide otra vez en lugar de consultarse: se paga doble.
  it("lo que queda en espera se consulta y no se vuelve a pedir", async () => {
    await transcribirLinks(actor, LINK, db);
    const { fetcher, pedidas } = servicios({
      transcribir: () => json(202, { jobId: "trabajo-1" }),
      consultar: (url) => (url.endsWith("/trabajo-1") ? json(200, { status: "completed", ...texto("Hola", "es") }) : json(404, {})),
    });
    await avanzarCola(db, { fetcher });
    expect(await video()).toMatchObject({ estado: "listo", guion: "Hola" });
    expect(pedidas).toHaveLength(1);
  });

  // Falla si un video sin voz se sigue pagando después de escuchar el audio una vez.
  it("sin texto escucha el audio una sola vez y queda sin guion", async () => {
    await transcribirLinks(actor, LINK, db);
    const { fetcher, pedidas } = servicios({ transcribir: () => json(206, {}) });
    await avanzarCola(db, { fetcher });
    expect(await video()).toMatchObject({ estado: "sin_transcript" });
    expect(pedidas.map((url) => new URL(url).searchParams.get("mode"))).toEqual(["auto", "generate"]);
  });

  // Falla si quedarse sin cupo gasta los intentos del video o lo da por fallido.
  it("sin cupo del mes el video espera en la cola sin contar el intento y con el motivo", async () => {
    await transcribirLinks(actor, LINK, db);
    const { fetcher } = servicios({ transcribir: () => json(429, { error: "limit-exceeded", details: "Plan usage limit was exceeded." }) });
    expect((await avanzarCola(db, { fetcher })).detenidos).toEqual(["transcribir"]);
    expect(await video()).toMatchObject({ estado: "pendiente", intentos: 0, reclamadaEn: null, error: expect.stringContaining("cupo") });
  });

  // Falla si un límite de velocidad gasta los intentos del video o detiene la cola en vez de frenarla.
  it("si piden ir más despacio, hace una pausa y sigue sin contar el intento", async () => {
    await transcribirLinks(actor, LINK, db);
    const intentos: number[] = [];
    const { fetcher } = servicios({
      transcribir: async () => {
        intentos.push((await video()).intentos);
        return intentos.length <= MAX_INTENTOS ? json(429, { error: "limit-exceeded" }) : json(200, texto("Hola", "es"));
      },
    });
    expect((await avanzarCola(db, { fetcher, pausaMs: 0 })).detenidos).toEqual([]);
    expect(await video()).toMatchObject({ estado: "listo", guion: "Hola", error: null });
    expect(new Set(intentos)).toEqual(new Set([1]));
  });

  // Falla si un corte por tiempo, que se cobra, se vuelve a pedir sin que nadie lo decida.
  it("si tarda demasiado termina en fallo y no se vuelve a pedir solo", async () => {
    await transcribirLinks(actor, LINK, db);
    const { fetcher, pedidas } = servicios({ transcribir: () => Promise.reject(new DOMException("se acabó el tiempo", "TimeoutError")) });
    await avanzarCola(db, { fetcher });
    expect(await video()).toMatchObject({ estado: "fallo", error: expect.stringContaining("Tardó demasiado") });
    expect(pedidas).toHaveLength(1);
  });

  // Falla si una traducción cortada se guarda como si estuviera completa.
  it("una traducción cortada entrega el guion original de una vez", async () => {
    await transcribirLinks(actor, LINK, db);
    const { fetcher } = servicios({
      transcribir: () => json(200, texto("Hello world", "en")),
      traducir: () => json(200, { content: [{ type: "text", text: "Hola" }], stop_reason: "max_tokens" }),
    });
    await avanzarCola(db, { fetcher });
    expect(await video()).toMatchObject({ estado: "listo", guion: "Hello world", sinTraducir: true });
  });

  // Falla si la respuesta de un modelo que no pudo traducir vuelve a entrar como guion en español.
  it.each([
    ["dice que no pudo", () => traducido(null)],
    ["lo explica por fuera del formato", () => json(200, { content: [{ type: "text", text: "No puedo procesar este texto." }], stop_reason: "end_turn" })],
  ])("si el modelo %s, queda el guion original sin traducir", async (_, traducir) => {
    await transcribirLinks(actor, LINK, db);
    const { fetcher } = servicios({ transcribir: () => json(200, texto("Hello world", "en")), traducir });
    await avanzarCola(db, { fetcher });
    expect(await video()).toMatchObject({ guion: "Hello world", sinTraducir: true });
  });
});

describe("los links de una tanda", () => {
  // Falla si volver a pegar un link crea otra tanda, vacía, o lo pone dos veces en la cola.
  it("un link repetido no se encola y no deja una tanda vacía", async () => {
    await transcribirLinks(actor, LINK, db);
    await expect(transcribirLinks(actor, LINK, db)).rejects.toThrow("Ninguno de esos links es nuevo");
    await transcribirLinks(actor, `${LINK} ${OTRO}`, db);
    const filas = await db.select().from(transcripciones);
    expect(filas.map((fila) => fila.url).sort()).toEqual([LINK, OTRO]);
    expect(await db.select().from(tandas)).toHaveLength(2);
  });

  // Falla si la petición forjada de un video listo lo paga otra vez; el que quedó sin traducir sí vuelve, con su guion.
  it("un guion listo no se reintenta, salvo el que quedó sin traducir", async () => {
    await transcribirLinks(actor, LINK, db);
    const { id } = await video();
    await db.update(transcripciones).set({ estado: "listo", guion: "Hello", idioma: "en" }).where(eq(transcripciones.id, id));
    await expect(reintentarVideo(actor, id, db)).rejects.toThrow("ya no está para reintentar");
    expect(await video()).toMatchObject({ estado: "listo" });

    await db.update(transcripciones).set({ sinTraducir: true }).where(eq(transcripciones.id, id));
    await reintentarVideo(actor, id, db);
    expect(await video()).toMatchObject({ estado: "pendiente", guion: "Hello", sinTraducir: true });
  });
});
