import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { asc, eq, inArray } from "drizzle-orm";
import { capacidadesDeEdicion, changeLog, creadores, crudos, grabaciones, guiones, piezaRedes, piezas, programs, tiposPieza, users, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { cargarGrabacion, cargarGrabaciones, cargarMisGrabaciones, grabacionesPorHacer } from "@/lib/media/cargar-grabaciones";
import { cargarPorGrabar } from "@/lib/media/guiones-por-grabar";
import type { DecisionDeGuion } from "@/lib/media/grabaciones";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/** Agendar, pegar el crudo y confirmar, por sus server actions: la petición se forja y la base dice qué cambió. */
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
let ids: Record<"media" | "audiovisual" | "otro", string>;
let creadorId: string;
let tipoId: string;

const HOY = "2026-12-20";
const FECHA = "2026-12-18";
const CARPETA = "https://example.com/carpeta-1";
const VIDEO = { id: "video-de-mentira", nombre: "C0001.MP4" };
const CORREGIDA = "https://example.com/carpeta-buena";

const entrarComo = (quien: keyof typeof ids) =>
  auth.mockResolvedValue({ user: { id: ids[quien], email: `${quien}@retia.test`, rol: quien === "media" ? "media" : "audiovisual", closerId: null } });
const acciones = () => import("@/app/(app)/media/grabaciones/acciones");
const detalle = async (id: string) => (await cargarGrabacion(db, { userId: ids.media, rol: "media", grabacionId: id, hoy: HOY }))!;

/** Una grabación con su crudo y `cuantos` guiones sin confirmar. */
async function grabacionCon(cuantos: number, audiovisualId = ids.audiovisual) {
  const [grabacion] = await db.insert(grabaciones).values({ creadorId, fecha: FECHA, audiovisualId, creadaPor: ids.media }).returning();
  const [crudo] = await db.insert(crudos).values({ grabacionId: grabacion.id, url: CARPETA, subidoPor: audiovisualId }).returning();
  // Postgres no acepta un insert sin filas.
  const llevados = cuantos === 0 ? [] : await db
    .insert(guiones)
    .values(Array.from({ length: cuantos }, (_, i) => ({
      creadorId, titulo: `Guion ${i + 1}`, texto: `Texto ${i + 1}`, origen: "cockpit" as const, grabacionId: grabacion.id, creadoPor: ids.media, createdAt: new Date(Date.UTC(2026, 11, 1, 12, i)),
    })))
    .returning();
  return { id: grabacion.id, crudoId: crudo.id, guiones: llevados };
}
const seGrabo = (guionId: string, crudoId: string): DecisionDeGuion => ({ seGrabo: true, guionId, crudoId, desdeSeg: 60, hastaSeg: 120, tipoId, redes: ["tiktok", "instagram"] });

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => cerrar());

beforeEach(async () => {
  await vaciar();
  auth.mockReset();
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "a", nombre: "A" }).returning();
  const [media, audiovisual, otro] = await db.insert(users).values([
    { email: "media@retia.test", rol: "media", nombre: "Media" },
    { email: "audiovisual@retia.test", rol: "audiovisual", nombre: "Audiovisual" },
    { email: "otro@retia.test", rol: "audiovisual", nombre: "Otro" },
  ]).returning();
  ids = { media: media.id, audiovisual: audiovisual.id, otro: otro.id };
  [{ id: creadorId }] = await db.insert(creadores).values({ nombre: "Ana", slug: "ana", programId: programa.id }).returning();
  [{ id: tipoId }] = await db.insert(tiposPieza).values({ nombre: "Reel", parteUtm: "reel", clase: "se_edita" }).returning();
});

describe("confirmar una grabación", () => {
  // Falla si repetir la confirmación (dos clics, o dos personas) crea la pieza otra vez, o si un guion queda sin su crudo.
  it("14 guiones con 11 grabados dejan 11 piezas y 3 motivos, aunque se confirme a la vez y otra vez después", async () => {
    const a = await acciones();
    const g = await grabacionCon(14);
    entrarComo("media");
    const decisiones: DecisionDeGuion[] = g.guiones.map((guion, i) =>
      i < 11 ? seGrabo(guion.id, g.crudoId) : { seGrabo: false, guionId: guion.id, motivo: `Motivo ${i + 1}` });
    expect(await Promise.all([a.confirmarGrabacionAccion(g.id, decisiones), a.confirmarGrabacionAccion(g.id, decisiones)])).toMatchObject([{ ok: true }, { ok: true }]);
    expect(await a.confirmarGrabacionAccion(g.id, decisiones)).toEqual({ ok: true, creadas: 0 });

    const creadas = await db.select().from(piezas);
    expect(await db.select().from(piezaRedes)).toHaveLength(22);
    expect(creadas.map((pieza) => pieza.guionId).sort()).toEqual(g.guiones.slice(0, 11).map((guion) => guion.id).sort());
    for (const pieza of creadas) expect(pieza).toMatchObject({ crudoUrl: CARPETA, crudoDesdeSeg: 60, crudoHastaSeg: 120, creadorId, tipoId, enviadaEn: null });
    const vista = await detalle(g.id);
    expect(vista.guiones.slice(11).map((guion) => guion.motivo)).toEqual(["Motivo 12", "Motivo 13", "Motivo 14"]);
    expect(vista.paso).toBe("edicion");
    const { columnas } = await cargarGrabaciones(db, { userId: ids.media, rol: "media", pedido: {}, hoy: HOY });
    expect(columnas.map(({ clave, cantidad }) => [clave, cantidad])).toEqual([["agendada", 0], ["falta_carpeta", 0], ["por_confirmar", 0], ["confirmada", 1]]);
    expect(columnas[3].tarjetas).toMatchObject([{ guiones: 14, grabados: 11, estado: "confirmada" }]);
  });

  // Falla si una pantalla sin recargar borra el motivo que otra persona acaba de anotar y manda a editar un video que no existe.
  it("no pisa lo que otra persona marcó entre tanto; quien sí lo vio lo puede cambiar", async () => {
    const a = await acciones();
    const g = await grabacionCon(1);
    const decision = seGrabo(g.guiones[0].id, g.crudoId);
    entrarComo("media");
    await a.confirmarGrabacionAccion(g.id, [{ seGrabo: false, guionId: g.guiones[0].id, motivo: "Se fue la luz" }]);
    expect((await a.confirmarGrabacionAccion(g.id, [decision])).ok).toBe(false);
    expect((await detalle(g.id)).guiones).toMatchObject([{ motivo: "Se fue la luz", pieza: null }]);
    expect(await a.confirmarGrabacionAccion(g.id, [{ ...decision, motivoVisto: "Se fue la luz" }])).toEqual({ ok: true, creadas: 1 });
  });

  // Falla si las piezas nacen sin llegar al editor, si le llegan en otro orden, o si repetir la confirmación las vuelve a enviar.
  it("con editor, las piezas nacen en su cola en el orden de los guiones y una sola vez", async () => {
    const a = await acciones();
    const g = await grabacionCon(3);
    const [editor] = await db.insert(users).values({ email: "editor@retia.test", rol: "editor", nombre: "Editor" }).returning();
    entrarComo("media");
    const decisiones = g.guiones.map((guion) => seGrabo(guion.id, g.crudoId));
    expect(await a.confirmarGrabacionAccion(g.id, decisiones, editor.id)).toEqual({ ok: true, creadas: 3 });
    const enCola = () => db.select({ guionId: piezas.guionId, editorId: piezas.editorId, enviadaEn: piezas.enviadaEn, orden: piezas.ordenEnCola }).from(piezas).orderBy(asc(piezas.ordenEnCola));
    const antes = await enCola();
    expect(antes.map((pieza) => pieza.guionId)).toEqual(g.guiones.map((guion) => guion.id));
    for (const pieza of antes) expect(pieza).toMatchObject({ editorId: editor.id, enviadaEn: expect.any(Date) });
    expect(await a.confirmarGrabacionAccion(g.id, decisiones, editor.id)).toEqual({ ok: true, creadas: 0 });
    expect(await enCola()).toEqual(antes);
  });

  // Falla si desactivar a alguien deja sus grabaciones sin poder cerrarse, o si se le puede agendar otra.
  it("con el creador desactivado se cierra lo agendado y no se agenda nada nuevo", async () => {
    const a = await acciones();
    const g = await grabacionCon(1);
    entrarComo("media");
    await db.update(creadores).set({ activo: false });
    expect((await a.agendarGrabacionAccion({ creadorId, fecha: FECHA, audiovisualId: null })).ok).toBe(false);
    expect(await a.confirmarGrabacionAccion(g.id, [seGrabo(g.guiones[0].id, g.crudoId)])).toEqual({ ok: true, creadas: 1 });
  });

  // Falla si el número de la pestaña no cruza cada grabación con sus guiones: la confirmada seguiría contando.
  it("la pestaña cuenta solo las que esperan a media", async () => {
    const espera = await grabacionCon(2);
    const { guiones: [guion] } = await grabacionCon(1);
    await db.update(guiones).set({ motivoNoGrabado: "Sin tiempo" }).where(eq(guiones.id, guion.id));
    expect(await grabacionesPorHacer(db, [creadorId], HOY)).toMatchObject([{ id: espera.id, creadorId, estado: "por_confirmar" }]);
  });

  // Falla si la base y `estaConfirmada` no coinciden (una se perdería o saldría en dos columnas) o si las páginas repiten o se saltan una del mismo día.
  it("«En edición» llega por páginas y entre todas están una sola vez", async () => {
    const a = await acciones();
    const abiertas = [await grabacionCon(0), await grabacionCon(2)];
    await db.update(guiones).set({ motivoNoGrabado: "Sin tiempo" }).where(eq(guiones.id, abiertas[1].guiones[0].id));
    const confirmadas = [];
    for (let i = 0; i < 23; i++) confirmadas.push((await grabacionCon(1)).id);
    await db.update(guiones).set({ motivoNoGrabado: "Sin tiempo" }).where(inArray(guiones.grabacionId, confirmadas));
    entrarComo("media");
    const { columnas } = await cargarGrabaciones(db, { userId: ids.media, rol: "media", pedido: {}, hoy: HOY });
    expect(columnas[2].tarjetas.map(({ id }) => id).sort()).toEqual(abiertas.map(({ id }) => id).sort());
    expect(columnas[3]).toMatchObject({ clave: "confirmada", cantidad: 23 });
    const resto = await a.masGrabacionesConfirmadasAccion(undefined, columnas[3].tarjetas.length);
    if (!resto.ok) throw new Error(resto.error);
    expect(resto.hayMas).toBe(false);
    expect([...columnas[3].tarjetas, ...resto.tarjetas].map(({ id }) => id).sort()).toEqual(confirmadas.sort());
  });

  // Falla si se ofrece uno al que le apagaron «volver a proponer», si hay que encenderlo a mano, o si llevarlo le deja el motivo viejo (nacería confirmado).
  it("la siguiente grabación ofrece los que no se grabaron salvo los apagados, y al llevarlos vuelven a estar pendientes", async () => {
    const a = await acciones();
    const g = await grabacionCon(2);
    const siguiente = await grabacionCon(0);
    entrarComo("media");
    await a.confirmarGrabacionAccion(g.id, [
      { seGrabo: false, guionId: g.guiones[0].id, motivo: "Se fue la luz" },
      { seGrabo: false, guionId: g.guiones[1].id, motivo: "Se fue la luz", volverAProponer: false },
    ]);
    expect((await cargarPorGrabar(db, { userId: ids.media, rol: "media", pedido: {}, hoy: HOY })).guiones.map((guion) => guion.id)).toEqual([g.guiones[0].id]);
    expect((await detalle(siguiente.id)).libres.map((guion) => guion.id)).toEqual([g.guiones[0].id]);
    expect((await a.llevarGuionesAccion(siguiente.id, [g.guiones[1].id])).ok).toBe(false);
    expect(await a.llevarGuionesAccion(siguiente.id, [g.guiones[0].id])).toEqual({ ok: true });
    expect((await detalle(siguiente.id)).guiones).toMatchObject([{ id: g.guiones[0].id, motivo: null }]);
  });
});

describe("el puesto y las notas son de una sola grabación", () => {
  const anotar = (id: string, puesto: number) => db.update(guiones).set({ puesto, notasDelCrudo: "C0001 - 0:10" }).where(eq(guiones.id, id));
  const comoQuedo = async (id: string) => (await db.select({ grabacionId: guiones.grabacionId, puesto: guiones.puesto, notas: guiones.notasDelCrudo }).from(guiones).where(eq(guiones.id, id)))[0];

  // Falla si al pasar a otra grabación, o al anular la suya, un guion se lleva el minuto del crudo viejo; o si pierde el suyo el que se queda.
  it("al llevarlo a otra se borran las viejas, y al anular solo las conserva el que se queda con su motivo", async () => {
    const a = await acciones();
    const g = await grabacionCon(3);
    const siguiente = await grabacionCon(0);
    for (const [i, guion] of g.guiones.entries()) await anotar(guion.id, i + 4);
    entrarComo("media");
    await a.confirmarGrabacionAccion(g.id, g.guiones.slice(0, 2).map((guion) => ({ seGrabo: false as const, guionId: guion.id, motivo: "Se fue la luz" })));
    expect(await a.llevarGuionesAccion(siguiente.id, [g.guiones[0].id])).toEqual({ ok: true });
    expect(await a.anularGrabacionAccion(g.id, "Se canceló")).toEqual({ ok: true });
    expect(await comoQuedo(g.guiones[0].id)).toEqual({ grabacionId: siguiente.id, puesto: 1, notas: null });
    expect(await comoQuedo(g.guiones[1].id)).toEqual({ grabacionId: g.id, puesto: 5, notas: "C0001 - 0:10" });
    expect(await comoQuedo(g.guiones[2].id)).toEqual({ grabacionId: null, puesto: null, notas: null });
  });

  // Falla si uno que se suma se mete entre los que ya estaban y les cambia el número.
  it("los de antes conservan su lugar y lo que se suma va al final", async () => {
    const a = await acciones();
    const g = await grabacionCon(2);
    const [viejo] = await db.insert(guiones).values({ creadorId, titulo: "Viejo", texto: "Texto", origen: "cockpit", creadoPor: ids.media, createdAt: new Date("2026-01-01") }).returning();
    entrarComo("media");
    expect(await a.agregarGuionAccion(g.id, { titulo: "Nuevo", texto: "Texto", clase: "pregunta", origen: "cockpit" })).toEqual({ ok: true });
    expect(await a.llevarGuionesAccion(g.id, [viejo.id])).toEqual({ ok: true });
    expect((await detalle(g.id)).guiones.map((guion) => guion.titulo)).toEqual(["Guion 1", "Guion 2", "Nuevo", "Viejo"]);
  });
});

describe("hasta cuándo alcanza una grabación", () => {
  // Falla si suma el que no se grabó o lo de otra grabación sin confirmar, si olvida lo que ya esperaba, o si inventa fecha sin capacidad.
  it("cuenta lo grabado y lo que falta por confirmar, más lo que ya esperaba edición", async () => {
    const a = await acciones();
    const g = await grabacionCon(3);
    const otra = await grabacionCon(2);
    entrarComo("media");
    await a.confirmarGrabacionAccion(g.id, [seGrabo(g.guiones[0].id, g.crudoId), { seGrabo: false, guionId: g.guiones[1].id, motivo: "No le gustó", volverAProponer: false }]);
    await a.confirmarGrabacionAccion(otra.id, [seGrabo(otra.guiones[0].id, otra.crudoId)]);
    const esperado = { videos: 2, sinConfirmar: 1, otros: 1, diasParaElCrudo: 1 };
    expect((await detalle(g.id)).alcance).toEqual({ ...esperado, hasta: null, hayCapacidad: false });

    const [editor] = await db.insert(users).values({ email: "editor@retia.test", rol: "editor", nombre: "Editor" }).returning();
    await db.insert(capacidadesDeEdicion).values({ editorId: editor.id, creadorId, videosPorDia: 2, diasQueEdita: [1, 2, 3, 4, 5], rigeDesde: "2026-12-01", creadaPor: ids.media });
    // Hoy es domingo: dos el lunes y el tercero el martes.
    expect((await detalle(g.id)).alcance).toEqual({ ...esperado, hasta: "2026-12-22", hayCapacidad: true });
  });
});

describe("el crudo y la grabación", () => {
  // Falla si se agenda dejando los guiones por fuera, o si queda una grabación a medias cuando uno ya no está libre o es de otro creador.
  it("se agenda con sus guiones o no se agenda", async () => {
    const a = await acciones();
    const ocupada = await grabacionCon(1);
    const [libre] = await db.insert(guiones).values({ creadorId, titulo: "Libre", texto: "Texto", origen: "cockpit", creadoPor: ids.media }).returning();
    entrarComo("media");
    const agendar = (guionIds: string[]) => a.agendarGrabacionAccion({ creadorId, fecha: FECHA, audiovisualId: null, guionIds });
    const [beto] = await db.insert(creadores).values({ nombre: "Beto", slug: "beto" }).returning();
    const [ajeno] = await db.insert(guiones).values({ creadorId: beto.id, titulo: "Ajeno", texto: "Texto", origen: "cockpit", creadoPor: ids.media }).returning();
    expect((await agendar([libre.id, ocupada.guiones[0].id])).ok).toBe(false);
    expect((await agendar([libre.id, ajeno.id])).ok).toBe(false);
    expect(await db.select().from(grabaciones)).toHaveLength(1);
    const agendada = await agendar([libre.id]);
    if (!agendada.ok || !agendada.id) throw new Error("No se agendó.");
    expect((await detalle(agendada.id)).guiones.map((guion) => guion.id)).toEqual([libre.id]);
  });

  // Falla si el link se corrige solo en la grabación: el editor seguiría abriendo la carpeta equivocada, o el video que estaba en ella.
  it("corregir el link llega a las piezas vigentes que lo tenían y a ninguna otra", async () => {
    const a = await acciones();
    const g = await grabacionCon(3);
    const ajena = await grabacionCon(1);
    entrarComo("media");
    const conVideo = (guionId: string, crudoId: string) => ({ ...seGrabo(guionId, crudoId), video: { ...VIDEO, carpeta: CARPETA } });
    await a.confirmarGrabacionAccion(g.id, g.guiones.slice(0, 2).map((guion) => conVideo(guion.id, g.crudoId)));
    await a.confirmarGrabacionAccion(ajena.id, [conVideo(ajena.guiones[0].id, ajena.crudoId)]);
    expect((await detalle(g.id)).guiones[0].pieza).toMatchObject({ video: VIDEO });
    const [conOtroLink] = g.guiones;
    await db.update(piezas).set({ crudoUrl: "https://example.com/aparte" }).where(eq(piezas.guionId, conOtroLink.id));
    entrarComo("audiovisual");
    expect((await a.quitarCrudoAccion(g.id, g.crudoId)).ok).toBe(false);
    expect(await a.corregirCrudoAccion(g.id, g.crudoId, CORREGIDA)).toEqual({ ok: true });
    // Quien tenía la pantalla abierta desde antes todavía manda el video de la otra carpeta.
    entrarComo("media");
    expect(await a.confirmarGrabacionAccion(g.id, [conVideo(g.guiones[2].id, g.crudoId)])).toEqual({ ok: true, creadas: 1 });
    const links = new Map((await db.select().from(piezas)).map((pieza) => [pieza.guionId, [pieza.crudoUrl, pieza.crudoVideoId]]));
    expect([conOtroLink.id, g.guiones[1].id, g.guiones[2].id, ajena.guiones[0].id].map((id) => links.get(id))).toEqual([["https://example.com/aparte", VIDEO.id], [CORREGIDA, null], [CORREGIDA, null], [CARPETA, VIDEO.id]]);
  });

  // Falla si la pantalla vuelve a cargar los guiones enteros, o si al abrir uno llega cortado.
  it("la pantalla trae cómo empieza cada guion y el texto entero llega al abrirlo", async () => {
    const g = await grabacionCon(1);
    const texto = `Mira a la cámara. ${"Haz una pausa. ".repeat(40)}Cierra con una pregunta.`;
    await db.update(guiones).set({ texto }).where(eq(guiones.id, g.guiones[0].id));
    entrarComo("media");
    const [{ comienzo }] = (await detalle(g.id)).guiones;
    expect(comienzo).toMatch(/^Mira a la cámara\. .+…$/);
    expect(comienzo.length).toBeLessThanOrEqual(160);
    expect(await (await acciones()).textoDeGuionAccion(g.guiones[0].id)).toEqual({ ok: true, texto });
  });

  // Falla si con el id de un guion se lee el de un creador de otro programa.
  it("no entrega el texto de un guion de un creador que la persona no ve", async () => {
    const [otro] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "b", nombre: "B" }).returning();
    await db.insert(usuariosProgramasAlcance).values({ userId: ids.media, programId: otro.id });
    const g = await grabacionCon(1);
    entrarComo("media");
    expect((await (await acciones()).textoDeGuionAccion(g.guiones[0].id)).ok).toBe(false);
  });

  // Falla si se anula una de la que salieron piezas, o si al anular los guiones quedan atrapados en ella.
  it("se anula solo sin piezas: sus guiones quedan libres y el apagado sigue sin ofrecerse", async () => {
    const a = await acciones();
    const conPiezas = await grabacionCon(1);
    const g = await grabacionCon(2);
    const siguiente = await grabacionCon(0);
    entrarComo("media");
    await a.confirmarGrabacionAccion(conPiezas.id, [seGrabo(conPiezas.guiones[0].id, conPiezas.crudoId)]);
    expect((await a.anularGrabacionAccion(conPiezas.id, "Repetida")).ok).toBe(false);
    await a.confirmarGrabacionAccion(g.id, [{ seGrabo: false, guionId: g.guiones[1].id, motivo: "No le gustó", volverAProponer: false }]);
    expect(await a.anularGrabacionAccion(g.id, "Se canceló")).toEqual({ ok: true });
    expect((await detalle(siguiente.id)).libres.map((guion) => guion.id)).toEqual([g.guiones[0].id]);
    expect(await cargarGrabacion(db, { userId: ids.media, rol: "media", grabacionId: g.id, hoy: HOY })).toBeNull();
  });
});

describe("audiovisual", () => {
  // Falla si una acción olvida mirar de quién es la grabación, o si la respuesta le confirma que la ajena existe.
  it("ve y toca solo las suyas; una ajena responde igual que una que no existe y la base no se mueve", async () => {
    const a = await acciones();
    const suya = await grabacionCon(1);
    const ajena = await grabacionCon(1, ids.otro);
    entrarComo("audiovisual");
    const vista = await cargarMisGrabaciones(db, { userId: ids.audiovisual, hoy: HOY });
    expect(vista).toEqual({ faltaCarpeta: [], proximas: [], entregadas: [{ id: suya.id, creador: "Ana", fecha: FECHA, crudos: [{ id: suya.crudoId, url: CARPETA }] }] });

    const noExiste = await a.pegarCrudoAccion(crypto.randomUUID(), CORREGIDA);
    expect(noExiste.ok).toBe(false);
    expect(await a.pegarCrudoAccion(ajena.id, CORREGIDA)).toEqual(noExiste);
    expect(await a.corregirCrudoAccion(ajena.id, ajena.crudoId, CORREGIDA)).toEqual(noExiste);
    expect(await a.quitarCrudoAccion(ajena.id, ajena.crudoId)).toEqual(noExiste);
    // Las de media le niegan el paso hasta en la suya.
    const deMedia = [
      await a.guionesParaAgendarAccion(creadorId),
      await a.textoDeGuionAccion(suya.guiones[0].id),
      await a.masGrabacionesConfirmadasAccion(creadorId, 0),
      await a.agendarGrabacionAccion({ creadorId, fecha: FECHA, audiovisualId: ids.audiovisual }),
      await a.cambiarGrabacionAccion(suya.id, { fecha: HOY, audiovisualId: ids.otro }),
      await a.anularGrabacionAccion(suya.id, "Porque sí"),
      await a.agregarGuionAccion(suya.id, { titulo: "Uno", texto: "Texto", clase: "guion", origen: "cockpit" }),
      await a.llevarGuionesAccion(suya.id, [ajena.guiones[0].id]),
      await a.confirmarGrabacionAccion(suya.id, [seGrabo(suya.guiones[0].id, suya.crudoId)]),
    ];
    expect(deMedia.map((respuesta) => respuesta.ok)).toEqual(deMedia.map(() => false));
    expect(await db.select().from(changeLog)).toEqual([]);

    expect(await a.pegarCrudoAccion(suya.id, CORREGIDA)).toEqual({ ok: true });
    expect(await db.select({ url: crudos.url }).from(crudos).where(eq(crudos.grabacionId, suya.id)).orderBy(asc(crudos.createdAt))).toEqual([{ url: CARPETA }, { url: CORREGIDA }]);
  });
});
