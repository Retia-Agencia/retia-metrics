import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { changeLog, creadores, grabaciones, guiones, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { ClaseDeGuion } from "@/lib/media/clases-de-guion";
import { cargarGrabacion } from "@/lib/media/cargar-grabaciones";
import { claveDelTexto } from "@/lib/media/guiones-repetidos";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";

/** Guardar el documento de guiones de un día, por sus server actions: la petición se forja y la base dice qué cambió. */
const auth = vi.fn();
vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
let db: Db;
vi.mock("@/lib/db", () => ({
  get db() {
    return db;
  },
}));

let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let mediaId: string;
let creadorId: string;
let grabacionId: string;

const entrarComo = (rol: "media" | "audiovisual" | "editor") => auth.mockResolvedValue({ user: { id: mediaId, email: "media@retia.test", rol, closerId: null } });
const acciones = () => import("@/app/(app)/media/grabaciones/acciones-documento");
const titulosDeLaGrabacion = async () => (await cargarGrabacion(db, { userId: mediaId, rol: "media", grabacionId, hoy: "2026-12-20" }))!.guiones.map((guion) => guion.titulo);
const nuevo = (titulo: string, texto = `Texto de ${titulo}`, aunqueSeRepita = false) => ({ yaEstaba: false as const, titulo, texto, clase: "guion" as ClaseDeGuion, notas: "", video: null as string | null, aunqueSeRepita });
const queYaEstaba = (id: string, notas = "", clase: ClaseDeGuion = "guion") => ({ yaEstaba: true as const, id, clase, notas, notasVistas: null as string | null, soloNotas: false });
const libre = async (titulo: string, texto: string) => (await db.insert(guiones).values({ creadorId, titulo, texto, origen: "cockpit", creadoPor: mediaId }).returning())[0].id;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => cerrar());
beforeEach(async () => {
  await vaciar();
  mediaId = (await db.insert(users).values({ email: "media@retia.test", nombre: "Media", rol: "media" }).returning())[0].id;
  creadorId = (await db.insert(creadores).values({ nombre: "Ana", slug: "ana" }).returning())[0].id;
  grabacionId = (await db.insert(grabaciones).values({ creadorId, fecha: "2026-12-21", creadaPor: mediaId }).returning())[0].id;
  entrarComo("media");
});

describe("guardar el documento de guiones", () => {
  // Falla si los guiones quedan revueltos (todos con la misma hora de creación) o sin rastro de quién los puso.
  it("los crea en el orden del documento y con rastro", async () => {
    const titulos = Array.from({ length: 12 }, (_, i) => `Guion ${12 - i}`);
    expect(await (await acciones()).guardarDocumentoAccion(grabacionId, { origen: "cockpit", guiones: titulos.map((titulo) => nuevo(titulo)) })).toEqual({ ok: true });
    expect(await titulosDeLaGrabacion()).toEqual(titulos);
    const rastro = await db.select().from(changeLog).where(eq(changeLog.campo, "titulo"));
    expect(rastro.map((fila) => [fila.tabla, fila.userId])).toEqual(titulos.map(() => ["guiones", mediaId]));
  });

  // Falla si un repetido entra sin que nadie lo decida (también al repetir el guardado), o si por él queda la mitad del documento.
  it("no duplica uno que ya está sin que la persona lo decida, y entonces no guarda ninguno", async () => {
    const { guardarDocumentoAccion, guionesParaCompararAccion } = await acciones();
    const id = await libre("La pausa", "Haz una pausa.");
    expect(await guionesParaCompararAccion(grabacionId)).toMatchObject({ ok: true, existentes: [{ id, donde: "libre" }] });

    const repetido = { origen: "cockpit" as const, guiones: [nuevo("Uno"), nuevo("Otro título", "Haz una pausa")] };
    expect((await guardarDocumentoAccion(grabacionId, repetido)).ok).toBe(false);
    expect(await titulosDeLaGrabacion()).toEqual([]);

    expect(await guardarDocumentoAccion(grabacionId, { origen: "cockpit", guiones: [queYaEstaba(id), nuevo("Uno")] })).toEqual({ ok: true });
    expect(await titulosDeLaGrabacion()).toEqual(["La pausa", "Uno"]);
    expect((await guardarDocumentoAccion(grabacionId, { origen: "cockpit", guiones: [nuevo("Uno")] })).ok).toBe(false);
    expect(await guardarDocumentoAccion(grabacionId, { origen: "cockpit", guiones: [nuevo("Uno", undefined, true)] })).toEqual({ ok: true });
    expect(await titulosDeLaGrabacion()).toHaveLength(3);
  });

  // Falla si la base y el navegador resumen distinto un mismo texto: el repetido entraría como nuevo.
  it("la huella que saca la base es la misma que saca la ventana", async () => {
    // 55, 56 y 64 letras: donde el resumen pasa a otro bloque.
    const textos = ["¿QUÉ  ÑAME, güera?", "pin\u0303a y cafe\u0301", "1\uFE0F\u20E3 Hola 😀 «uno»\u00A0dos", "Straße Ø ª ½ İK", ...[55, 56, 64, 5000].map((largo) => "a".repeat(largo))];
    for (const texto of textos) await libre("Uno", texto);
    const resultado = await (await acciones()).guionesParaCompararAccion(grabacionId);
    expect(resultado.ok && resultado.existentes.map(({ clave }) => clave).sort()).toEqual(textos.map(claveDelTexto).sort());
  });

  // Falla si lo que dice el documento de cada guion se pierde al guardar, o si una nota queda en otro.
  it("guarda qué es cada uno y sus notas, también en el que ya estaba por grabar", async () => {
    const id = await libre("La pausa", "Haz una pausa.");
    const guion = [{ ...nuevo("Uno"), notas: "C0001 - 0:10" }, queYaEstaba(id, "C0002 - 0:20", "anuncio"), { ...nuevo("¿Y tú?"), clase: "pregunta" as const }];
    expect(await (await acciones()).guardarDocumentoAccion(grabacionId, { origen: "cockpit", guiones: guion })).toEqual({ ok: true });
    const { guiones: llevados } = (await cargarGrabacion(db, { userId: mediaId, rol: "media", grabacionId, hoy: "2026-12-20" }))!;
    expect(llevados.map(({ titulo, clase, notas }) => [titulo, clase, notas])).toEqual([["Uno", "guion", "C0001 - 0:10"], ["La pausa", "anuncio", "C0002 - 0:20"], ["¿Y tú?", "pregunta", null]]);
  });

  // Falla si volver a pegar el documento no trae los minutos, si pisa unas notas que la persona no vio, o si mueve o cambia de tipo al guion.
  it("al que ya está en la grabación solo le agrega las notas, y no pisa otras sin que se vean", async () => {
    const { guardarDocumentoAccion, guionesParaCompararAccion } = await acciones();
    await guardarDocumentoAccion(grabacionId, { origen: "cockpit", guiones: [nuevo("Uno"), nuevo("Dos")] });
    const [{ id }] = await db.select({ id: guiones.id }).from(guiones).where(eq(guiones.titulo, "Uno"));
    const anotar = (notas: string, notasVistas: string | null) => guardarDocumentoAccion(grabacionId, { origen: "cockpit", guiones: [{ ...queYaEstaba(id, notas, "anuncio"), notasVistas, soloNotas: true }] });
    const comoQueda = async () => (await db.select({ clase: guiones.clase, puesto: guiones.puesto, notas: guiones.notasDelCrudo }).from(guiones).where(eq(guiones.id, id)))[0];

    expect(await anotar("C0001 - 0:10", null)).toEqual({ ok: true });
    expect(await comoQueda()).toEqual({ clase: "guion", puesto: 1, notas: "C0001 - 0:10" });
    expect(await guionesParaCompararAccion(grabacionId)).toMatchObject({ ok: true, existentes: expect.arrayContaining([expect.objectContaining({ id, notas: "C0001 - 0:10" })]) });

    expect((await anotar("C0009 - 1:00", null)).ok).toBe(false);
    expect((await comoQueda()).notas).toBe("C0001 - 0:10");
    expect(await anotar("C0009 - 1:00", "C0001 - 0:10")).toEqual({ ok: true });
    expect((await comoQueda()).notas).toBe("C0009 - 1:00");

    // Otra persona lo sacó mientras se revisaba: anotarlo no lo trae de vuelta.
    await db.update(guiones).set({ grabacionId: null, puesto: null, notasDelCrudo: null }).where(eq(guiones.id, id));
    expect((await anotar("C0009 - 1:00", null)).ok).toBe(false);
  });

  // Falla si el video de referencia no queda en su columna, o si otro guion del mismo video entra sin avisar.
  it("guarda el video de referencia y con él reconoce un repetido", async () => {
    const { guardarDocumentoAccion } = await acciones();
    const con = (titulo: string, video: string) => ({ origen: "cockpit" as const, guiones: [{ ...nuevo(titulo), video }] });
    expect(await guardarDocumentoAccion(grabacionId, con("Uno", "instagram.com/reel/AAAAB/?igsh=x"))).toEqual({ ok: true });
    expect(await db.select({ red: guiones.videoRed, externalId: guiones.videoExternalId, url: guiones.videoUrl }).from(guiones)).toEqual([{ red: "instagram", externalId: "1", url: "https://www.instagram.com/p/AAAAB/" }]);
    expect((await guardarDocumentoAccion(grabacionId, con("Dos", "https://www.instagram.com/p/AAAAB/"))).ok).toBe(false);
  });

  // Falla si audiovisual o un editor lee o carga guiones forjando la petición, aunque la grabación sea suya.
  it.each(["audiovisual", "editor"] as const)("%s no puede ver ni cargar guiones", async (rol) => {
    await db.update(grabaciones).set({ audiovisualId: mediaId }).where(eq(grabaciones.id, grabacionId));
    await libre("La pausa", "Haz una pausa.");
    entrarComo(rol);
    const { guardarDocumentoAccion, guionesParaCompararAccion } = await acciones();
    expect((await guionesParaCompararAccion(grabacionId)).ok).toBe(false);
    expect((await guardarDocumentoAccion(grabacionId, { origen: "cockpit", guiones: [nuevo("Uno")] })).ok).toBe(false);
    expect(await db.select().from(guiones)).toHaveLength(1);
  });
});
