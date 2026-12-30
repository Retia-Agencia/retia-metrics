import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { colecciones, coleccionesVideos, creadores, guiones, guionesLimpios, piezas, programs, tiposPieza, transcripciones, users, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { cargarColeccion, cargarColecciones } from "@/lib/media/cargar-colecciones";
import { cargarPorGrabar } from "@/lib/media/guiones-por-grabar";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/** De una colección a un guion por video, por sus server actions. */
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
let ana: string;
let beto: string;

const acciones = () => import("@/app/(app)/media/guiones/acciones");
const quien = () => ({ userId: mediaId, rol: "media" as const });
const video = (externalId: string) => ({ red: "instagram", externalId });

async function coleccionCon(nombre: string, creadorId: string | null, videos: string[]) {
  const [{ id }] = await db.insert(colecciones).values({ nombre, creadorId }).returning();
  await db.insert(coleccionesVideos).values(videos.map((externalId) => ({ coleccionId: id, ...video(externalId), url: `https://example.com/${externalId}` })));
  return id;
}
const transcrito = (externalId: string, guion: string, sinTraducir = false) =>
  db.insert(transcripciones).values({ ...video(externalId), url: `https://example.com/${externalId}`, estado: "listo", guion, sinTraducir, origen: "manual" });

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => cerrar());

beforeEach(async () => {
  await vaciar();
  const [a, b] = await db.insert(programs).values([{ ...PROGRAMA_DE_PRUEBA, slug: "a", nombre: "A" }, { ...PROGRAMA_DE_PRUEBA, slug: "b", nombre: "B" }]).returning();
  [{ id: mediaId }] = await db.insert(users).values({ email: "media@retia.test", rol: "media", nombre: "Media" }).returning();
  await db.insert(usuariosProgramasAlcance).values({ userId: mediaId, programId: a.id });
  [{ id: ana }, { id: beto }] = await db.insert(creadores).values([{ nombre: "Ana", slug: "ana", programId: a.id }, { nombre: "Beto", slug: "beto", programId: b.id }]).returning();
  auth.mockResolvedValue({ user: { id: mediaId, email: "media@retia.test", rol: "media", closerId: null } });
});

// Falla si el mismo video, que está en dos colecciones de un creador, le deja dos guiones: se grabaría dos veces.
it("un video da un solo guion por creador, con el texto limpio si lo hay, aunque dos personas lo pasen a la vez", async () => {
  const a = await acciones();
  await transcrito("1", "Original uno");
  await transcrito("2", "Original dos");
  await db.insert(guionesLimpios).values({ ...video("1"), texto: "Limpio uno", modelo: "prueba" });
  const una = await coleccionCon("Una", ana, ["1", "2"]);
  const otra = await coleccionCon("Otra", ana, ["1"]);

  const resultados = await Promise.all([a.pasarAGuionesAccion(una, [video("1"), video("2")]), a.pasarAGuionesAccion(otra, [video("1")])]);
  expect(resultados.map((r) => r.ok)).toEqual([true, true]);
  const creados = await db.select().from(guiones);
  expect(creados.map(({ texto, creadorId }) => ({ texto, creadorId })).sort((x, y) => x.texto.localeCompare(y.texto))).toEqual([
    { texto: "Limpio uno", creadorId: ana },
    { texto: "Original dos", creadorId: ana },
  ]);
});

// Falla si un guion en otro idioma llega a grabación, o si se pasan unos sí y otros no sin decirlo.
it("con un video sin traducir no pasa ninguno", async () => {
  const a = await acciones();
  await transcrito("1", "En español");
  await transcrito("2", "In English", true);
  const id = await coleccionCon("Mezclada", ana, ["1", "2"]);
  expect((await a.pasarAGuionesAccion(id, [video("1"), video("2")])).ok).toBe(false);
  expect(await db.select().from(guiones)).toEqual([]);
});

// Falla si pasar de página repite un video y se salta otro (los de un mismo pegado entran con la misma hora), o si el link a un video de otra página no lo abre.
it("una colección larga se recorre completa por páginas y abre un video aunque esté en otra", async () => {
  const todos = Array.from({ length: 30 }, (_, i) => String(i + 1));
  const id = await coleccionCon("Larga", ana, todos);
  const leer = async (pedido: Parameters<typeof cargarColeccion>[1]["pedido"]) => (await cargarColeccion(db, { ...quien(), coleccionId: id, pedido }))!;
  const [primera, segunda] = [await leer({}), await leer({ pagina: "2" })];
  const vistos = [...primera.videos, ...segunda.videos].map((v) => v.externalId);
  expect(vistos).toHaveLength(todos.length);
  expect(new Set(vistos)).toEqual(new Set(todos));
  const lejano = segunda.videos[0]!;
  expect((await leer({ video: lejano.clave })).abierto?.externalId).toBe(lejano.externalId);
});

// Falla si se cruza la frontera de programa, o si lo que no tiene creador desaparece para media (D3).
it("media con un solo programa ve lo suyo y lo que no tiene creador, y no puede tocar lo de otro programa", async () => {
  const a = await acciones();
  await coleccionCon("De Ana", ana, ["1"]);
  await coleccionCon("De nadie", null, ["1"]);
  const ajena = await coleccionCon("De Beto", beto, ["1"]);
  const { colecciones: lista } = await cargarColecciones(db, { ...quien(), pedido: {} });
  expect(lista.map((c) => c.nombre).sort()).toEqual(["De Ana", "De nadie"]);
  expect(await cargarColeccion(db, { ...quien(), coleccionId: ajena, pedido: {} })).toBeNull();
  expect((await a.quitarVideosAccion(ajena, [video("1")])).ok).toBe(false);
  expect(await db.select().from(coleccionesVideos).where(eq(coleccionesVideos.coleccionId, ajena))).toHaveLength(1);
});

// Falla si el guion de un video ya grabado se cambia o se borra por debajo de su pieza.
it("un guion que ya se grabó sale de la lista y no se corrige ni se quita desde aquí", async () => {
  const a = await acciones();
  const [grabado, libre] = await db.insert(guiones).values(["Grabado", "Libre"].map((titulo) => ({ creadorId: ana, titulo, texto: "Texto", origen: "cockpit" as const }))).returning();
  const [tipo] = await db.insert(tiposPieza).values({ nombre: "Reel", parteUtm: "reel", clase: "se_edita" }).returning();
  await db.insert(piezas).values({ creadorId: ana, tipoId: tipo.id, nombre: "Grabado", codigo: "abc123", red: "instagram", guionId: grabado.id });

  const { guiones: porGrabar } = await cargarPorGrabar(db, { ...quien(), pedido: {}, hoy: "2026-12-29" });
  expect(porGrabar.map((g) => g.id)).toEqual([libre.id]);
  expect((await a.corregirGuionAccion(grabado.id, { titulo: "Otro", texto: "Otro", clase: "guion" })).ok).toBe(false);
  expect((await a.quitarGuionAccion(grabado.id)).ok).toBe(false);
  expect(await a.quitarGuionAccion(libre.id)).toEqual({ ok: true });
  expect((await db.select().from(guiones)).map((g) => g.texto)).toEqual(["Texto"]);
});
