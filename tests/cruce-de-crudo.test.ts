import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { creadores, crucesDeCrudo, crudos, grabaciones, guiones, piezas, programs, users, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { avanzarCruces, MAX_INTENTOS } from "@/lib/media/cola-de-cruces";
import { leerCruces, loQueSeOyo, pedirCruce, type CruceDeCrudo } from "@/lib/media/cruce-de-crudo";
import { cruzarGuiones, type GuionCruzado, type Palabra } from "@/lib/media/cruzar-guiones";
import { alCambiarDeCrudo, enSegundos, filasDelCruce, hallazgosDelCruce, marcaInicial } from "@/lib/media/hallazgos-del-cruce";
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
let programaId: string;
let numeroDe: Map<string, string>;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => cerrar());
beforeEach(async () => {
  await vaciar();
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "a", nombre: "A" }).returning();
  programaId = programa!.id;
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

const cruce = async () => (await leerCruces(db, grabacionId))[0]!;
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

describe("lo que propone el cruce en la lista", () => {
  const CRUDOS = ["uno", "dos"].map((id) => ({ id, url: `https://example.com/${id}` }));
  const LISTA = ["a", "b", "c", "d"].map((id) => ({ id, motivo: null, volverAProponer: true, crudoAnterior: null }));
  const toma = (desde: number) => ({ archivoId: "video", desde, hasta: desde + 30.2, parecido: 1, final: true });
  const cruzado = (guionId: string, estado: GuionCruzado["estado"], desde?: number): GuionCruzado =>
    ({ guionId, estado, toma: desde === undefined ? null : toma(desde), otrasTomas: [], seParece: null });
  const cruceDe = (crudoId: string, guiones: GuionCruzado[]): CruceDeCrudo =>
    ({ crudoId, url: `https://example.com/${crudoId}`, estado: "listo", motivo: null, avance: null, ilegibles: 0, propuesta: { guiones, videos: [{ id: "video", nombre: "C1133.MP4" }] } });
  const filas = (cruces: CruceDeCrudo[], tocadas = {}) => filasDelCruce(LISTA, CRUDOS, tocadas, hallazgosDelCruce(LISTA, cruces));
  const resumen = (lista: ReturnType<typeof filas>) => lista.map(({ marca }) => [marca.que, marca.crudoId, marca.desde, marca.hasta]);

  // Falla si algo que el cruce no encontró llega marcado como grabado, si sin propuesta deja de venir todo marcado, o si un encontrado del
  // segundo crudo pierde contra el «no apareció» del primero.
  it("marca solo lo encontrado, en su crudo, y sin propuesta lo marca todo", () => {
    expect(resumen(filas([]))).toEqual(LISTA.map(() => ["se_grabo", "uno", "", ""]));
    const cruces = [
      cruceDe("uno", [cruzado("a", "no_encontrado"), cruzado("b", "dudoso", 60), cruzado("c", "muy_corto")]),
      cruceDe("dos", [cruzado("a", "grabado", 90.7), cruzado("b", "no_encontrado"), cruzado("c", "muy_corto")]),
    ];
    // El crudo de «a» es solo de su fila: «c» y «d» no lo heredan.
    expect(resumen(filas(cruces))).toEqual([["se_grabo", "dos", "01:30", "02:01"], ["sin_decidir", "uno", "01:00", "01:31"], ["sin_decidir", "uno", "", ""], ["sin_decidir", "uno", "", ""]]);
    expect(filas(cruces).map(({ hallazgo }) => hallazgo?.estado)).toEqual(["encontrado", "por_revisar", "corto", "sin_buscar"]);
  });

  // Falla si un resultado que llega tarde borra lo que la persona ya había decidido en esa fila.
  it("un resultado nuevo no mueve la fila que la persona ya tocó", () => {
    const tocada = { ...marcaInicial(LISTA[0]!), que: "no_se_grabo" as const, motivo: "No alcanzó el tiempo" };
    const [a, b] = filas([cruceDe("uno", [cruzado("a", "grabado", 60), cruzado("b", "grabado", 100)])], { a: tocada });
    expect(a!.marca).toMatchObject({ que: "no_se_grabo", motivo: "No alcanzó el tiempo", toma: null, desde: "" });
    expect(b!.marca).toMatchObject({ que: "se_grabo", desde: "01:40" });
  });

  // Falla si al cambiar el crudo, o al corregir su link, la pieza queda con el video y los minutos de la otra carpeta.
  it("el video y los minutos son del crudo de donde salieron", () => {
    const hallazgo = hallazgosDelCruce(LISTA, [cruceDe("uno", [cruzado("a", "grabado", 60)])])!.get("a")!;
    const enOtro = alCambiarDeCrudo(marcaInicial(LISTA[0]!, hallazgo), "dos", hallazgo);
    expect(enOtro).toMatchObject({ crudoId: "dos", toma: null, desde: "", hasta: "" });
    expect(alCambiarDeCrudo(enOtro, "uno", hallazgo)).toMatchObject({ crudoId: "uno", toma: { videoId: "video" }, desde: "01:00" });
    const corregidos = [{ ...CRUDOS[0]!, url: "https://example.com/corregida" }, CRUDOS[1]!];
    expect(filasDelCruce(LISTA, corregidos, { a: marcaInicial(LISTA[0]!, hallazgo) }, null)[0]!.marca).toMatchObject({ que: "se_grabo", toma: null, desde: "" });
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
    expect(listo).toMatchObject({ estado: "listo", motivo: null, avance: null, ilegibles: 1 });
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

  // Falla si repetir la búsqueda deja la lista sin propuesta mientras avanza, o si la de una carpeta se muestra en otra.
  it("repetirla conserva la propuesta anterior; con el link corregido, no", async () => {
    const { oyente } = oyenteDeMentira(DICHO);
    await pedirCruce(actor, crudoId, db, oyente);
    await avanzarCruces(db, { fuente: carpetaCon(VIDEO), oyente });
    const { propuesta } = await cruce();
    expect(propuesta?.videos).toEqual([{ id: "toma", nombre: "toma.MP4" }]);
    await pedirCruce(actor, crudoId, db, oyente);
    expect(await cruce()).toMatchObject({ estado: "en_cola", propuesta });

    await avanzarCruces(db, { fuente: carpetaCon(VIDEO), oyente });
    await db.update(crudos).set({ url: "https://drive.google.com/drive/folders/la-correcta" }).where(eq(crudos.id, crudoId));
    expect(await leerCruces(db, grabacionId)).toEqual([]);
    await pedirCruce(actor, crudoId, db, oyente);
    expect(await cruce()).toMatchObject({ estado: "en_cola", propuesta: null });
  });

  // Falla si se puede leer lo que se habló fuera de los guiones, o lo de un creador de otro programa.
  it("lo que se oyó sale solo dentro de una toma propuesta y para quien ve a ese creador", async () => {
    const { oyente } = oyenteDeMentira(DICHO);
    await pedirCruce(actor, crudoId, db, oyente);
    await avanzarCruces(db, { fuente: carpetaCon(VIDEO), oyente });
    const { guionId, toma } = (await tomaDe("2"))!;
    const pedida = { videoId: toma!.archivoId, ...enSegundos(toma!) };
    const dicho = DICHO.filter(([, desde, hasta]) => desde >= toma!.desde - 0.05 && hasta <= toma!.hasta + 0.05).map(([texto]) => texto).join(" ");
    expect(dicho).not.toBe("");
    expect(await loQueSeOyo(actor, crudoId, guionId, pedida, db)).toBe(dicho);

    const otroGuion = [...numeroDe].find(([, numero]) => numero === "3")![0];
    await expect(loQueSeOyo(actor, crudoId, guionId, { ...pedida, desdeSeg: 0 }, db)).rejects.toMatchObject({ status: 404 });
    await expect(loQueSeOyo(actor, crudoId, otroGuion, pedida, db)).rejects.toMatchObject({ status: 404 });
    const [otroPrograma] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "b", nombre: "B" }).returning();
    await db.update(creadores).set({ programId: otroPrograma!.id });
    await db.insert(usuariosProgramasAlcance).values({ userId: actor.id, programId: programaId });
    await expect(loQueSeOyo(actor, crudoId, guionId, pedida, db)).rejects.toMatchObject({ status: 404 });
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
