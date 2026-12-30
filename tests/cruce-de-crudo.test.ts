import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { creadores, crucesDeCrudo, crudos, grabaciones, guiones, piezas, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { avanzarCruces, MAX_INTENTOS } from "@/lib/media/cola-de-cruces";
import { leerCruces, pedirCruce } from "@/lib/media/cruce-de-crudo";
import { cruzarGuiones, type Palabra } from "@/lib/media/cruzar-guiones";
import { oyenteDeLaApp } from "@/lib/media/oyente";
import type { ActorDeMedia } from "@/lib/media/piezas";
import inventado from "./fixtures/crudo-inventado.json";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { carpetaCon, oyenteDeMentira, videoDeCamara } from "./helpers/crudo-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/** Drive y el servicio que transcribe son de mentira; la base, la cola, la lectura del audio y el cruce son los de verdad. */

const PALABRAS = inventado.palabras as unknown as Palabra[];
const GUIONES = Object.entries(inventado.guiones).map(([numero, texto]) => ({ numero, texto }));
/** Corrido 100 s, el guion 2 queda partido entre el primer tramo de cinco minutos y el segundo. */
const MULETILLAS = Array.from({ length: 110 }, (_, i): Palabra => ["eh", i * 3, i * 3 + 0.5]).filter(([, a]) => a < 99 || a > 317);
const DICHO = [...MULETILLAS, ...PALABRAS.map(([texto, a, b]): Palabra => [texto, a + 100, b + 100])].sort((x, y) => x[1] - y[1]);
const VIDEO = { toma: videoDeCamara(330) };
const LINK = "https://drive.google.com/drive/folders/carpeta-de-mentira";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let actor: ActorDeMedia;
let grabacionId: string;
let crudoId: string;
let numeroDe: Map<string, string>;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => cerrar());
beforeEach(async () => {
  await vaciar();
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "a", nombre: "A" }).returning();
  const [media] = await db.insert(users).values({ email: "media@retia.test", rol: "media", nombre: "Media" }).returning();
  actor = { id: media!.id, rol: "media" };
  const [creador] = await db.insert(creadores).values({ nombre: "Ana", slug: "ana", programId: programa!.id }).returning();
  const [grabacion] = await db.insert(grabaciones).values({ creadorId: creador!.id, fecha: "2026-12-18", audiovisualId: media!.id, creadaPor: media!.id }).returning();
  grabacionId = grabacion!.id;
  const [crudo] = await db.insert(crudos).values({ grabacionId, url: LINK, subidoPor: media!.id }).returning();
  crudoId = crudo!.id;
  const llevados = await db
    .insert(guiones)
    .values(GUIONES.map(({ numero, texto }) => ({ creadorId: creador!.id, titulo: numero, texto, origen: "cockpit" as const, grabacionId, creadoPor: media!.id })))
    .returning();
  numeroDe = new Map(llevados.map((guion) => [guion.id, guion.titulo]));
});

const cruce = async () => (await leerCruces(actor, grabacionId, db))[0]!;
const tomaDe = async (numero: string) => (await cruce()).propuesta?.guiones.find((guion) => numeroDe.get(guion.guionId) === numero);

describe("cruzar guiones", () => {
  // Falla si al tocar un umbral o la comparación se pierde un guion dicho, se inventa uno o se corre el inicio.
  it("ubica cada guion que se dijo y ninguno que no", () => {
    const { guiones: cruzados } = cruzarGuiones(GUIONES.map(({ numero, texto }) => ({ id: numero, texto })), [{ id: "toma", palabras: PALABRAS }]);
    const dichos = inventado.verdad.filter(([numero]) => numero !== 0);
    for (const { guionId, estado, toma, otrasTomas } of cruzados) {
      const suyos = dichos.filter(([numero]) => String(numero) === guionId).map(([, desde]) => desde!);
      const hallados = [toma, ...otrasTomas].flatMap((una) => (una ? [una.desde] : [])).sort((a, b) => a - b);
      expect({ guionId, estado, tomas: hallados.length }).toEqual({ guionId, estado: suyos.length ? "grabado" : "no_encontrado", tomas: suyos.length });
      hallados.forEach((desde, i) => expect(Math.abs(desde - suyos[i]!)).toBeLessThan(1.5));
    }
  });
});

describe("el servicio que transcribe", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  // Falla si el audio de un creador sale sin que nadie haya puesto la llave.
  it("sin llave no existe", () => {
    vi.stubEnv("GROQ_API_KEY", "");
    expect(oyenteDeLaApp()).toBeNull();
  });

  // Falla si un texto que llega sin horas se guarda como silencio: quedaría pagado y todos sus guiones, como no grabados.
  it("distingue el silencio de un texto sin horas", async () => {
    vi.stubEnv("GROQ_API_KEY", "de-prueba");
    const contesta = async (cuerpo: unknown) => {
      vi.stubGlobal("fetch", async () => Response.json(cuerpo));
      return oyenteDeLaApp()!.oir(Buffer.alloc(44 + 32_000 * 36));
    };
    expect(await contesta({ text: "", words: [] })).toMatchObject({ tipo: "palabras", palabras: [] });
    expect(await contesta({ text: "hola" })).toMatchObject({ tipo: "detenido" });
    expect(await contesta({ text: "hola", words: [{ word: "hola", start: 1, end: 1.4 }] })).toEqual({ tipo: "palabras", palabras: [["hola", 1, 1.4]], costoUsd: expect.closeTo(0.00111, 6) });
  });
});

describe("la cola de cruces", () => {
  // Falla si una caída del servicio, o volver a pedir el cruce, hace pagar otra vez un tramo ya oído; si el minuto sale contado desde el
  // tramo y no desde el video; o si un video dañado se lleva a los buenos.
  it("retoma donde quedó sin volver a pagar y deja solo una propuesta", async () => {
    const fuente = carpetaCon({ ...VIDEO, danado: VIDEO.toma.subarray(0, 5000) });
    const caido = oyenteDeMentira(DICHO, (desde) => (desde === 300 ? { tipo: "detenido", motivo: "Se acabó el cupo." } : null));
    await pedirCruce(actor, crudoId, db, caido.oyente);
    await avanzarCruces(db, { fuente, oyente: caido.oyente });
    expect(await cruce()).toMatchObject({ estado: "oyendo", motivo: "Se acabó el cupo.", avance: { oidos: 1, total: 2 }, propuesta: null });

    const { oyente, pedidos } = oyenteDeMentira(DICHO);
    await avanzarCruces(db, { fuente, oyente });
    expect(pedidos).toEqual([300]);
    const listo = await cruce();
    expect(listo).toMatchObject({ estado: "listo", motivo: null, avance: { oidos: 2, total: 2 }, guionesSinCruzar: [] });
    expect(listo.archivos.filter((archivo) => archivo.ilegible).map((archivo) => archivo.id)).toEqual(["danado"]);
    const partido = await tomaDe("2");
    expect(partido).toMatchObject({ estado: "grabado", toma: { archivoId: "toma", parecido: 1 } });
    expect(Math.abs(partido!.toma!.desde - 293.3)).toBeLessThan(1);

    await pedirCruce(actor, crudoId, db, oyente);
    await avanzarCruces(db, { fuente, oyente });
    expect((await cruce()).estado).toBe("listo");
    expect(pedidos).toEqual([300]);
    // Confirmar es de media: el motor no crea piezas.
    expect(await db.select().from(piezas)).toEqual([]);
  });

  // Falla si lo que el servicio se saltó no se vuelve a oír, si se pierde porque el servicio no atendió ese pedido, o si queda en otro segundo.
  it("vuelve a oír el hueco donde sí hablaban, aunque la primera vez no lo atiendan", async () => {
    const saltado = ([, a]: Palabra) => a > 234 && a < 255;
    let atiende = false;
    const { oyente, pedidos } = oyenteDeMentira(DICHO, (desde) => {
      if (desde === 0) return { tipo: "palabras", palabras: DICHO.filter((palabra) => palabra[1] < 303 && !saltado(palabra)), costoUsd: 0.1 };
      return desde === 300 || atiende ? null : { tipo: "reintentar", motivo: "Muchos pedidos a la vez." };
    });
    await pedirCruce(actor, crudoId, db, oyente);
    await avanzarCruces(db, { fuente: carpetaCon(VIDEO), oyente });
    expect(await cruce()).toMatchObject({ estado: "oyendo", motivo: "Muchos pedidos a la vez." });
    atiende = true;
    await avanzarCruces(db, { fuente: carpetaCon(VIDEO), oyente });
    expect(pedidos.filter((desde) => desde === 0 || desde === 300)).toHaveLength(2);
    const recuperado = await tomaDe("3");
    expect(recuperado?.estado).toBe("grabado");
    expect(Math.abs(recuperado!.toma!.desde - 235.3)).toBeLessThan(1.5);
  });

  // Falla si se paga por oír una grabación anulada, o si un cruce que tumba la función cada vez se vuelve a pagar para siempre.
  it.each([
    ["la grabación se anuló", () => db.update(grabaciones).set({ anuladoEn: new Date(), anuladoPor: actor.id, motivoAnulacion: "Error" })],
    ["ya se le acabaron los intentos", () => db.update(crucesDeCrudo).set({ intentos: MAX_INTENTOS })],
  ])("no paga nada si %s", async (_caso, cambiar) => {
    const { oyente, pedidos } = oyenteDeMentira(DICHO);
    await pedirCruce(actor, crudoId, db, oyente);
    await cambiar();
    await avanzarCruces(db, { fuente: carpetaCon(VIDEO), oyente });
    expect(pedidos).toEqual([]);
    expect((await db.select().from(crucesDeCrudo))[0]).toMatchObject({ estado: "fallo", reclamadoEn: null });
  });

  // Falla si el cruce de una carpeta equivocada queda como el de la carpeta corregida.
  it("si corrigen el link y lo vuelven a pedir, el que iba a medias no escribe", async () => {
    const corregido = "https://drive.google.com/drive/folders/la-correcta";
    const { oyente } = oyenteDeMentira(DICHO, async (desde) => {
      if (desde === 0) {
        await db.update(crudos).set({ url: corregido }).where(eq(crudos.id, crudoId));
        await pedirCruce(actor, crudoId, db, oyente);
      }
      return null;
    });
    await pedirCruce(actor, crudoId, db, oyente);
    // La carpeta corregida no abre: si algo quedara listo, sería de la equivocada.
    const fuente = carpetaCon(VIDEO);
    await avanzarCruces(db, { fuente: { ...fuente, videos: async (url) => { if (url === corregido) throw new Error("sin red"); return fuente.videos(url); } }, oyente });
    const [fila] = await db.select().from(crucesDeCrudo);
    expect(fila).toMatchObject({ url: corregido, estado: "en_cola", archivos: null, propuesta: null });
  });
});
