import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { capacidadesDeEdicion, changeLog, creadores, piezas, programs, tiposPieza, users, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { sumarDias } from "@/lib/dias-habiles";
import { hoyEnBogota } from "@/lib/format";
import { cargarEdicion, cargarMiCola } from "@/lib/media/cargar-edicion";
import { cargarInicio } from "@/lib/media/cargar-inicio";
import { editarPieza } from "@/lib/media/piezas";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/** Repartir, entregar y aprobar (ticket 580), por sus server actions: la petición se forja y la base dice qué cambió. */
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
let ids: Record<"media" | "acotado" | "editor" | "otro", string>;
let creadorId: string;
let tipoId: string;

const FRAME = "https://example.com/video";
const TODOS_LOS_DIAS = [0, 1, 2, 3, 4, 5, 6];

const entrarComo = (quien: keyof typeof ids) => {
  const rol = quien === "editor" || quien === "otro" ? "editor" : "media";
  auth.mockResolvedValue({ user: { id: ids[quien], email: `${quien}@retia.test`, rol, closerId: null } });
};
const acciones = () => import("@/app/(app)/media/edicion/acciones");

let n = 0;
async function pieza(o: Partial<typeof piezas.$inferInsert> = {}) {
  n += 1;
  const [fila] = await db
    .insert(piezas)
    .values({ nombre: `Pieza ${n}`, tipoId, creadorId, red: "instagram", codigo: `edi${String(n).padStart(5, "0")}`, crudoUrl: "https://example.com/crudo", ...o })
    .returning();
  return fila;
}
const enCola = (editorId: string, ordenEnCola: number, o: Partial<typeof piezas.$inferInsert> = {}) =>
  pieza({ editorId, enviadaEn: new Date(), enviadaPor: ids.media, ordenEnCola, ...o });
const entregada = () => ({ editadoUrl: FRAME, editadaEn: new Date(), editadaPor: ids.editor });
const leer = async (id: string) => (await db.select().from(piezas).where(eq(piezas.id, id)))[0];

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => cerrar());

beforeEach(async () => {
  await vaciar();
  auth.mockReset();
  const [a, b] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "a", nombre: "A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "b", nombre: "B" },
  ]).returning();
  const [media, acotado, editor, otro] = await db.insert(users).values([
    { email: "media@retia.test", rol: "media", nombre: "Media" },
    { email: "acotado@retia.test", rol: "media", nombre: "Acotado" },
    { email: "editor@retia.test", rol: "editor", nombre: "Editor" },
    { email: "otro@retia.test", rol: "editor", nombre: "Otro" },
  ]).returning();
  ids = { media: media.id, acotado: acotado.id, editor: editor.id, otro: otro.id };
  await db.insert(usuariosProgramasAlcance).values({ userId: acotado.id, programId: b.id });
  const [creador] = await db.insert(creadores).values({ nombre: "Ana", slug: "ana", programId: a.id }).returning();
  creadorId = creador.id;
  const [tipo] = await db.insert(tiposPieza).values({ nombre: "Reel", parteUtm: "reel", clase: "se_edita" }).returning();
  tipoId = tipo.id;
});

describe("quién puede hacer cada paso", () => {
  // Falla si una acción distinta de entregar admite al editor: se aprobaría sus propios videos o se cambiaría la cola.
  it("el editor solo entrega: enviar, ordenar, aprobar, corregir y fijar capacidad le responden que no", async () => {
    const a = await acciones();
    const grabada = await pieza();
    const [una, otra] = [await enCola(ids.editor, 1), await enCola(ids.editor, 2)];
    const lista = await enCola(ids.editor, 3, entregada());
    entrarComo("editor");
    const respuestas = [
      await a.enviarAEditorAccion({ piezaIds: [grabada.id], editorId: ids.editor }),
      await a.intercambiarEnColaAccion(una.id, otra.id),
      await a.aprobarAccion(lista.id),
      await a.pedirCorreccionAccion(lista.id),
      await a.guardarCapacidadAccion({ editorId: ids.editor, creadorId, videosPorDia: 1, diasQueEdita: [1], rigeDesde: hoyEnBogota() }),
    ];
    expect(respuestas.map((respuesta) => respuesta.ok)).toEqual([false, false, false, false, false]);
    expect(await db.select().from(changeLog)).toEqual([]);
  });

  // Falla si la entrega deja de mirar de quién es la pieza, o si la respuesta le confirma al editor que la ajena existe.
  it("el editor entrega la suya; una ajena responde igual que una que no existe y no se escribe", async () => {
    const a = await acciones();
    const [suya, ajena] = [await enCola(ids.editor, 1), await enCola(ids.otro, 1)];
    entrarComo("editor");
    expect(await a.entregarAccion(suya.id, FRAME)).toEqual({ ok: true });
    expect(await leer(suya.id)).toMatchObject({ editadoUrl: FRAME, editadaPor: ids.editor });
    const conAjena = await a.entregarAccion(ajena.id, FRAME);
    expect(conAjena.ok).toBe(false);
    expect(conAjena).toEqual(await a.entregarAccion(crypto.randomUUID(), FRAME));
    expect((await leer(ajena.id)).editadoUrl).toBeNull();
  });

  // Falla si un paso nuevo olvida el alcance: media de un programa aprobaría las piezas de otro.
  it("media con alcance en otro programa no aprueba ni envía piezas de este", async () => {
    const a = await acciones();
    const [grabada, lista] = [await pieza(), await enCola(ids.editor, 1, entregada())];
    entrarComo("acotado");
    expect((await a.aprobarAccion(lista.id)).ok).toBe(false);
    expect((await a.enviarAEditorAccion({ piezaIds: [grabada.id], editorId: ids.editor })).ok).toBe(false);
    expect(await db.select().from(changeLog)).toEqual([]);
  });
});

describe("los pasos de una pieza", () => {
  // Falla si el envío escribe las que sí puede y deja las demás: media creería que el lote quedó completo o que no quedó.
  it("un envío con una pieza anulada no envía ninguna; sin ella, entran al final de la cola en el orden pedido", async () => {
    const a = await acciones();
    await enCola(ids.editor, 7);
    const [una, otra] = [await pieza(), await pieza()];
    const anulada = await pieza({ anuladoEn: new Date(), anuladoPor: ids.media, motivoAnulacion: "Repetida" });
    entrarComo("media");
    expect((await a.enviarAEditorAccion({ piezaIds: [una.id, anulada.id], editorId: ids.editor })).ok).toBe(false);
    expect((await leer(una.id)).enviadaEn).toBeNull();
    expect(await a.enviarAEditorAccion({ piezaIds: [otra.id, una.id], editorId: ids.editor })).toEqual({ ok: true });
    expect([(await leer(otra.id)).ordenEnCola, (await leer(una.id)).ordenEnCola]).toEqual([8, 9]);
  });

  // Falla si la corrección deja la aprobación o la entrega puestas (la pieza no volvería a la cola) o si pierde su puesto.
  it("pedir corrección vacía entrega y aprobación, y conserva editor, puesto y link", async () => {
    const a = await acciones();
    const aprobada = await enCola(ids.editor, 4, { ...entregada(), aprobadaEn: new Date(), aprobadaPor: ids.media });
    entrarComo("media");
    expect(await a.pedirCorreccionAccion(aprobada.id)).toEqual({ ok: true });
    expect(await leer(aprobada.id)).toMatchObject({
      editadaEn: null, editadaPor: null, aprobadaEn: null, aprobadaPor: null,
      editorId: ids.editor, ordenEnCola: 4, editadoUrl: FRAME,
    });
  });
});

describe("editar los datos de una pieza enviada", () => {
  // Falla si el formulario de la pieza le quita el crudo a un video que ya está en una cola: el editor no podría hacerlo.
  it("la carpeta del crudo se cambia, pero no se quita", async () => {
    const enviada = await enCola(ids.editor, 1);
    const editar = (crudoUrl: string | null) => editarPieza(
      { id: ids.media, rol: "media" },
      enviada.id,
      { nombre: enviada.nombre, tipoId, red: "instagram", cta: null, copy: null, fechaPublicacion: null, crudoUrl, crudoDesdeSeg: null, crudoHastaSeg: null },
      db,
    );
    await expect(editar(null)).rejects.toMatchObject({ status: 422 });
    await editar("https://example.com/otro");
    expect((await leer(enviada.id)).crudoUrl).toBe("https://example.com/otro");
  });
});

describe("la capacidad y la cola", () => {
  it("un cambio desde mañana queda como cambio que viene, y lo pasado no se escribe", async () => {
    const a = await acciones();
    const hoy = hoyEnBogota();
    entrarComo("media");
    const guardar = (videosPorDia: number, rigeDesde: string) =>
      a.guardarCapacidadAccion({ editorId: ids.editor, creadorId, videosPorDia, diasQueEdita: TODOS_LOS_DIAS, rigeDesde });
    expect(await guardar(2, hoy)).toEqual({ ok: true });
    expect(await guardar(5, sumarDias(hoy, 1))).toEqual({ ok: true });
    expect((await guardar(9, sumarDias(hoy, -1))).ok).toBe(false);
    const { capacidades } = await cargarEdicion(db, { userId: ids.media, rol: "media", pedido: {}, hoy });
    expect(capacidades).toMatchObject([{ editorId: ids.editor, hoy: { videosPorDia: 2, rigeDesde: hoy }, cambios: [{ videosPorDia: 5, rigeDesde: sumarDias(hoy, 1) }] }]);
  });

  // Falla si la cola solo lee lo que espera aprobación: al aprobarle un video de hoy, le aparecería otro.
  it("lo entregado hoy descuenta aunque ya esté aprobado, y el editor no ve la cola de otro", async () => {
    const hoy = hoyEnBogota();
    await db.insert(capacidadesDeEdicion).values({ editorId: ids.editor, creadorId, videosPorDia: 2, diasQueEdita: TODOS_LOS_DIAS, rigeDesde: hoy, creadaPor: ids.media });
    await enCola(ids.editor, 1, { ...entregada(), aprobadaEn: new Date(), aprobadaPor: ids.media });
    const [segunda, tercera] = [await enCola(ids.editor, 2), await enCola(ids.editor, 3)];
    await enCola(ids.otro, 1);
    const cola = await cargarMiCola(db, { userId: ids.editor, hoy });
    expect(cola.tocanHoy.map((p) => p.id)).toEqual([segunda.id]);
    expect(cola.siguen.map((p) => p.id)).toEqual([tercera.id]);
    expect(cola.enRevision).toEqual([]);
  });
});

describe("Inicio", () => {
  // Falla si Inicio cuenta como material lo que Edición no reparte, si gasta otra vez el cupo de hoy o si cuenta con quien ya no edita: la fecha de grabar saldría corrida.
  it("cuenta lo que espera a un editor, descuenta lo entregado hoy y solo cuenta con editores activos", async () => {
    const hoy = hoyEnBogota();
    const manana = sumarDias(hoy, 1);
    const capacidad = { creadorId, videosPorDia: 2, diasQueEdita: TODOS_LOS_DIAS, rigeDesde: hoy, creadaPor: ids.media };
    await db.insert(capacidadesDeEdicion).values([{ ...capacidad, editorId: ids.editor }, { ...capacidad, editorId: ids.otro }]);
    await db.update(users).set({ activo: false }).where(eq(users.id, ids.otro));
    const [disenada] = await db.select().from(tiposPieza).where(eq(tiposPieza.clase, "se_disena"));
    const [sinCapacidad] = await db.insert(users).values({ email: "sin-capacidad@retia.test", rol: "editor", nombre: "Sin capacidad" }).returning();

    await pieza();
    await enCola(ids.editor, 1);
    await enCola(ids.editor, 2, { ...entregada(), aprobadaEn: new Date(), aprobadaPor: ids.media });
    await enCola(sinCapacidad.id, 1, entregada());
    await pieza({ tipoId: disenada.id });
    await pieza({ permanente: true });
    await pieza({ anuladoEn: new Date() });

    expect(await cargarInicio(db, { userId: ids.media, rol: "media", hoy })).toMatchObject([
      { creador: "Ana", porEditar: 2, entregadasHoy: 1, capacidades: [{ editorId: ids.editor }], salud: { trabajoHasta: manana, primerDiaSinMaterial: manana } },
    ]);
  });
});
