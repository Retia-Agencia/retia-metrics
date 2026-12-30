import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { changeLog, creadores, grabaciones, guiones, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { cargarGrabacion } from "@/lib/media/cargar-grabaciones";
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
const nuevo = (titulo: string, texto = `Texto de ${titulo}`, aunqueSeRepita = false) => ({ titulo, texto, video: null as string | null, aunqueSeRepita });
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
    expect(await (await acciones()).guardarDocumentoAccion(grabacionId, { origen: "cockpit", nuevos: titulos.map((titulo) => nuevo(titulo)), llevar: [] })).toEqual({ ok: true });
    expect(await titulosDeLaGrabacion()).toEqual(titulos);
    const rastro = await db.select().from(changeLog).where(eq(changeLog.campo, "titulo"));
    expect(rastro.map((fila) => [fila.tabla, fila.userId])).toEqual(titulos.map(() => ["guiones", mediaId]));
  });

  // Falla si un repetido entra sin que nadie lo decida (también al repetir el guardado), o si por él queda la mitad del documento.
  it("no duplica uno que ya está sin que la persona lo decida, y entonces no guarda ninguno", async () => {
    const { guardarDocumentoAccion, guionesParaCompararAccion } = await acciones();
    const id = await libre("La pausa", "Haz una pausa.");
    expect(await guionesParaCompararAccion(grabacionId)).toMatchObject({ ok: true, existentes: [{ id, donde: "libre" }] });

    const repetido = { origen: "cockpit" as const, nuevos: [nuevo("Uno"), nuevo("Otro título", "Haz una pausa")], llevar: [] };
    expect((await guardarDocumentoAccion(grabacionId, repetido)).ok).toBe(false);
    expect(await titulosDeLaGrabacion()).toEqual([]);

    expect(await guardarDocumentoAccion(grabacionId, { origen: "cockpit", nuevos: [nuevo("Uno")], llevar: [id] })).toEqual({ ok: true });
    expect((await titulosDeLaGrabacion()).sort()).toEqual(["La pausa", "Uno"]);
    expect((await guardarDocumentoAccion(grabacionId, { origen: "cockpit", nuevos: [nuevo("Uno")], llevar: [] })).ok).toBe(false);
    expect(await guardarDocumentoAccion(grabacionId, { origen: "cockpit", nuevos: [nuevo("Uno", undefined, true)], llevar: [] })).toEqual({ ok: true });
    expect(await titulosDeLaGrabacion()).toHaveLength(3);
  });

  // Falla si el video de referencia no queda en su columna, o si otro guion del mismo video entra sin avisar.
  it("guarda el video de referencia y con él reconoce un repetido", async () => {
    const { guardarDocumentoAccion } = await acciones();
    const con = (titulo: string, video: string) => ({ origen: "cockpit" as const, nuevos: [{ ...nuevo(titulo), video }], llevar: [] });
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
    expect((await guardarDocumentoAccion(grabacionId, { origen: "cockpit", nuevos: [nuevo("Uno")], llevar: [] })).ok).toBe(false);
    expect(await db.select().from(guiones)).toHaveLength(1);
  });
});
