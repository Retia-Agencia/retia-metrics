import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { linksDePieza } from "@/lib/atribucion/link-de-pieza";
import { capacidadesDeEdicion, changeLog, creadores, piezaRedes, piezas, programs, sources, tiposPieza, users, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { sumarDias } from "@/lib/dias-habiles";
import { hoyEnBogota } from "@/lib/format";
import { cargarAjustes } from "@/lib/media/cargar-ajustes";
import { cargarDatosDeMedia } from "@/lib/media/cargar-datos";
import { POR_EDITAR, cargarEdicion, cargarMiCola, masDeEdicion } from "@/lib/media/cargar-edicion";
import { cargarInicio } from "@/lib/media/cargar-inicio";
import { cargarMes, cargarSemana } from "@/lib/media/cargar-parrilla";
import { estadoDePieza } from "@/lib/media/estado-de-pieza";
import { editarPieza } from "@/lib/media/piezas";
import { esperaEdicion } from "@/lib/media/salida-de-edicion";
import { vigente } from "@/lib/queries/vigente";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { piezaEnRedes } from "./helpers/pieza-en-redes";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * Repartir, entregar y aprobar (ticket 580), y mover y publicar en la parrilla (326), por sus server actions: la petición se
 * forja y la base dice qué cambió.
 */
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
/** En dos redes: todo lo que aquí se cuenta (cola, envío, parrilla, cierre) la contaría dos veces si la uniera con sus redes. */
function pieza(o: Partial<typeof piezas.$inferInsert> = {}) {
  n += 1;
  return piezaEnRedes(db, { nombre: `Pieza ${n}`, tipoId, creadorId, codigo: `edi${String(n).padStart(5, "0")}`, crudoUrl: "https://example.com/crudo", ...o }, ["instagram", "tiktok"]);
}
const enCola = (editorId: string, ordenEnCola: number, o: Partial<typeof piezas.$inferInsert> = {}) =>
  pieza({ editorId, enviadaEn: new Date(), enviadaPor: ids.media, ordenEnCola, ...o });
const entregada = () => ({ editadoUrl: FRAME, editadaEn: new Date(), editadaPor: ids.editor });
const videosDe = async (id: string) =>
  Object.fromEntries((await db.select().from(piezaRedes).where(eq(piezaRedes.piezaId, id))).map(({ red, publicadaUrl }) => [red, publicadaUrl]));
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
  // Falla si una acción distinta de entregar admite al editor: se aprobaría sus propios videos, se cambiaría la cola o leería la de otro.
  it("el editor solo entrega: enviar, ordenar, aprobar, corregir, fijar capacidad y leer las colas le responden que no", async () => {
    const a = await acciones();
    const grabada = await pieza();
    const [una, otra] = [await enCola(ids.editor, 1), await enCola(ids.editor, 2)];
    const lista = await enCola(ids.editor, 3, entregada());
    entrarComo("editor");
    const respuestas = [
      await a.enviarAEditorAccion({ piezaIds: [grabada.id], editorId: ids.editor }),
      await a.intercambiarEnColaAccion(una.id, otra.id),
      await a.aprobarAccion(lista.id),
      await a.pedirCorreccionAccion(lista.id, "Baja la música"),
      await a.guardarCapacidadAccion({ editorId: ids.editor, creadorId, videosPorDia: 1, diasQueEdita: [1], rigeDesde: hoyEnBogota() }),
      await a.masVideosDeEdicionAccion({ clave: ids.otro, creador: null, offset: 0 }),
    ];
    expect(respuestas.map((respuesta) => respuesta.ok)).toEqual(respuestas.map(() => false));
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

  // Falla si un envío deja de mirar de qué cola salió la pieza: dos personas envían lo mismo a editores distintos, a las dos les sale
  // «Videos enviados» y el segundo le quita el trabajo al primero sin que nadie se entere.
  it("dos envíos del mismo video a editores distintos: gana el primero, y cambiarlo exige decir de qué cola sale", async () => {
    const a = await acciones();
    const { id } = await pieza();
    entrarComo("media");
    const enviar = (editorId: string, desdeEditorId?: string) => a.enviarAEditorAccion({ piezaIds: [id], editorId, desdeEditorId });
    expect(await enviar(ids.editor)).toEqual({ ok: true });
    expect((await enviar(ids.otro)).ok).toBe(false);
    expect((await leer(id)).editorId).toBe(ids.editor);
    expect(await enviar(ids.otro, ids.editor)).toEqual({ ok: true });
    expect((await leer(id)).editorId).toBe(ids.otro);
  });

  // Falla si la corrección deja la aprobación o la entrega puestas (la pieza no volvería a la cola), si pierde su puesto o si la nota no le llega al editor.
  it("pedir corrección vacía entrega y aprobación, conserva editor, puesto y link, y le lleva la nota al editor", async () => {
    const a = await acciones();
    const aprobada = await enCola(ids.editor, 4, { ...entregada(), aprobadaEn: new Date(), aprobadaPor: ids.media });
    entrarComo("media");
    expect(await a.pedirCorreccionAccion(aprobada.id, " Baja la música ")).toEqual({ ok: true });
    expect(await leer(aprobada.id)).toMatchObject({
      editadaEn: null, editadaPor: null, aprobadaEn: null, aprobadaPor: null,
      editorId: ids.editor, ordenEnCola: 4, editadoUrl: FRAME,
    });
    expect((await cargarMiCola(db, { userId: ids.editor, hoy: hoyEnBogota() })).ahora).toMatchObject({ porCorregir: true, notaDeCorreccion: "Baja la música" });
  });

  // Falla si se puede devolver un video sin decir qué cambiar: al editor le volvería a la cola sin saber qué corregir.
  it("pedir corrección sin nota se rechaza y la pieza sigue por aprobar", async () => {
    const a = await acciones();
    const lista = await enCola(ids.editor, 1, entregada());
    entrarComo("media");
    expect(await a.pedirCorreccionAccion(lista.id, "  \n ")).toEqual({ ok: false, error: "Escribe qué cambiar." });
    expect(await leer(lista.id)).toEqual(lista);
  });
});

describe("editar los datos de una pieza enviada", () => {
  // Falla si el formulario de la pieza le quita el crudo a un video que ya está en una cola: el editor no podría hacerlo.
  it("la carpeta del crudo se cambia, pero no se quita", async () => {
    const enviada = await enCola(ids.editor, 1);
    const editar = (crudoUrl: string | null) => editarPieza(
      { id: ids.media, rol: "media" },
      enviada.id,
      { nombre: enviada.nombre, tipoId, redes: ["instagram", "tiktok"], cta: null, copy: null, fechaPublicacion: null, crudoUrl, crudoDesdeSeg: null, crudoHastaSeg: null },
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
    const { capacidades } = await cargarAjustes(db, { userId: ids.media, rol: "media", hoy });
    expect(capacidades).toMatchObject([{ editorId: ids.editor, hoy: { videosPorDia: 2, rigeDesde: hoy }, cambios: [{ videosPorDia: 5, rigeDesde: sumarDias(hoy, 1) }] }]);
  });

  // Falla si la cola solo lee lo que espera aprobación: al aprobarle un video de hoy, le aparecería otro.
  it("lo entregado hoy descuenta aunque ya esté aprobado, y el editor no ve la cola de otro", async () => {
    const hoy = hoyEnBogota();
    await db.insert(capacidadesDeEdicion).values({ editorId: ids.editor, creadorId, videosPorDia: 2, diasQueEdita: TODOS_LOS_DIAS, rigeDesde: hoy, creadaPor: ids.media });
    await enCola(ids.editor, 1, { ...entregada(), aprobadaEn: new Date(), aprobadaPor: ids.media });
    const [segunda, tercera] = [await enCola(ids.editor, 2), await enCola(ids.editor, 3)];
    const ajena = await enCola(ids.otro, 1);
    const cola = await cargarMiCola(db, { userId: ids.editor, hoy, piezaId: ajena.id });
    expect(cola).toMatchObject({ ahora: { id: segunda.id }, tocanHoy: 1, hoy: [], despues: [{ id: tercera.id }], entregados: [{ paso: "aprobado" }], abierto: null });
  });

  // Falla si al filtrar por creador el segundo de la cola sale como «Ahora»: media creería que el editor está en otro video. Y si a
  // media con alcance le llega el video de un creador que no ve, o si el cupo olvida lo que ya se entregó hoy.
  it("«Ahora» es el primero de toda la cola aunque se mire un solo creador, y lo ajeno no sale", async () => {
    const hoy = hoyEnBogota();
    const [{ id: programId }] = await db.select().from(programs).where(eq(programs.slug, "b"));
    const [bea] = await db.insert(creadores).values({ nombre: "Bea", slug: "bea", programId }).returning();
    await db.insert(capacidadesDeEdicion).values({ editorId: ids.editor, creadorId: bea.id, videosPorDia: 3, diasQueEdita: TODOS_LOS_DIAS, rigeDesde: hoy, creadaPor: ids.media });
    const deAna = await enCola(ids.editor, 1);
    const deBea = await enCola(ids.editor, 2, { creadorId: bea.id });
    await enCola(ids.editor, 3, { creadorId: bea.id, ...entregada() });
    const suCola = async (userId: string, pedido = {}) => {
      const { columnas } = await cargarEdicion(db, { userId, rol: "media", pedido, hoy });
      const { tarjetas, cupo } = columnas.find(({ clave }) => clave === ids.editor)!;
      return { cola: tarjetas.map(({ id, puesto }) => [id, puesto?.turno]), cupo };
    };
    expect((await suCola(ids.media)).cola).toEqual([[deAna.id, "ahora"], [deBea.id, "hoy"]]);
    const soloBea = { cola: [[deBea.id, "hoy"]], cupo: { total: 3, ocupado: 2 } };
    expect(await suCola(ids.media, { creador: bea.id })).toEqual(soloBea);
    expect(await suCola(ids.acotado)).toEqual(soloBea);
  });

  // Falla si al bajar por una columna se repite o se salta un video con la misma fecha y el mismo nombre, o si la segunda página trae
  // los de un creador que quien pregunta no ve.
  it("la segunda página sigue donde quedó la primera y respeta el alcance", async () => {
    const hoy = hoyEnBogota();
    const [{ id: programId }] = await db.select().from(programs).where(eq(programs.slug, "b"));
    const [bea] = await db.insert(creadores).values({ nombre: "Bea", slug: "bea", programId }).returning();
    const editadaEn = new Date();
    const crear = (o: Partial<typeof piezas.$inferInsert>) => Promise.all(Array.from({ length: 35 }, () => pieza({ nombre: "Igual", creadorId: bea.id, ...o })));
    const esperados = { "por-enviar": await crear({}), "por-aprobar": await crear({ editorId: ids.editor, enviadaEn: editadaEn, enviadaPor: ids.media, ordenEnCola: 1, ...entregada(), editadaEn }) };
    await pieza();
    await enCola(ids.editor, 2, entregada());

    const quien = { userId: ids.acotado, rol: "media" as const, pedido: {}, hoy };
    const { columnas } = await cargarEdicion(db, quien);
    for (const [clave, piezasDeBea] of Object.entries(esperados)) {
      const primera = columnas.find((columna) => columna.clave === clave)!;
      expect(primera).toMatchObject({ cantidad: 35 });
      const segunda = await masDeEdicion(db, { ...quien, clave, offset: primera.tarjetas.length });
      expect(segunda).toMatchObject({ siguienteOffset: 35, hayMas: false });
      const vistos = [...primera.tarjetas, ...segunda.tarjetas].map(({ id }) => id);
      expect(vistos).toHaveLength(35);
      expect(new Set(vistos)).toEqual(new Set(piezasDeBea.map(({ id }) => id)));
    }
  });
});

describe("Hoy", () => {
  // Falla si Hoy cuenta como material lo que Edición no reparte, si gasta otra vez el cupo de hoy o si cuenta con quien ya no edita: la fecha de grabar saldría corrida.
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

    // Quedan 2: hoy cabe 1 de los 2 del cupo, porque ya entregó otro, y mañana queda 1 para 2.
    const { creadores: [ana] } = await cargarInicio(db, { userId: ids.media, rol: "media", pedido: {}, hoy });
    expect(ana.tiras.slice(0, 3).map(({ edicion }) => edicion)).toEqual(["lleno", "medio", "vacio"]);
  });
});

describe("la parrilla", () => {
  const hoy = hoyEnBogota();
  const manana = sumarDias(hoy, 1);
  const TARDE = "11111111-1111-4111-8111-111111111111";
  const parrilla = () => import("@/app/(app)/media/parrilla/acciones");
  const publicar = async (...args: Parameters<Awaited<ReturnType<typeof deMedia>>["marcarPublicadaAccion"]>) => (await deMedia()).marcarPublicadaAccion(...args);
  const deMedia = () => import("@/app/(app)/media/acciones");
  const enLaTarde = (dia: string) => ({ espacioId: TARDE, dia });
  const puestaEn = async (id: string) => {
    const { espacioId, fechaPublicacion } = await leer(id);
    return { espacioId, dia: fechaPublicacion };
  };
  const EN_LA_FILA = { espacioId: null, dia: null };

  beforeEach(async () => {
    entrarComo("media");
    const espacios = [{ id: TARDE, nombre: "Tarde", hora: "15:00", tipoPorDia: Object.fromEntries(TODOS_LOS_DIAS.map((dia) => [dia, tipoId])) }];
    expect(await (await parrilla()).guardarNormaAccion({ creadorId, desde: hoy, hasta: null, espacios })).toEqual({ ok: true });
  });

  // Falla si `POR_EDITAR` y su gemela en memoria se separan: Inicio contaría un trabajo y la agenda repartiría otro.
  it("la base y la memoria coinciden en qué espera a un editor", async () => {
    const hechos = [
      { crudoUrl: null }, {}, { editorId: ids.editor, enviadaEn: new Date(), enviadaPor: ids.media, ordenEnCola: 1 }, entregada(),
      { ...entregada(), aprobadaEn: new Date(), aprobadaPor: ids.media }, { publicadaEn: new Date(), fechaPublicacion: hoy },
    ];
    for (const tipo of await db.select().from(tiposPieza)) for (const hecho of hechos) await pieza({ ...hecho, tipoId: tipo.id });
    const deLaBase = await db.select({ id: piezas.id }).from(piezas).innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId)).where(and(vigente(piezas), POR_EDITAR));
    const todas = await db.select().from(piezas).innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId)).where(vigente(piezas));
    const enMemoria = todas.filter((fila) => esperaEdicion(estadoDePieza(fila.piezas), fila.tipos_pieza.clase)).map((fila) => fila.piezas.id);
    expect(enMemoria.length).toBeGreaterThan(0);
    expect(deLaBase.map((fila) => fila.id).sort()).toEqual(enMemoria.sort());
  });

  // Falla si mover deja a la anterior con su fecha (dos en un espacio) o si acepta un destino que la pantalla no ofrece.
  it("mover pone la pieza, devuelve a la fila la que estaba y rechaza lo que no se puede", async () => {
    const a = await parrilla();
    const [una, otra, publicada] = [await pieza(), await pieza(), await pieza({ publicadaEn: new Date(), fechaPublicacion: hoy })];
    const [disenada] = await db.select().from(tiposPieza).where(eq(tiposPieza.clase, "se_disena"));
    const historia = await pieza({ tipoId: disenada.id });
    expect(await a.moverAEspacioAccion(una.id, enLaTarde(manana))).toEqual({ ok: true });
    expect(await a.moverAEspacioAccion(otra.id, enLaTarde(manana))).toEqual({ ok: true });
    expect([await puestaEn(una.id), await puestaEn(otra.id)]).toEqual([EN_LA_FILA, enLaTarde(manana)]);

    const rechazos = [
      await a.moverAEspacioAccion(una.id, enLaTarde(sumarDias(hoy, -1))),
      await a.moverAEspacioAccion(una.id, { espacioId: crypto.randomUUID(), dia: manana }),
      await a.moverAEspacioAccion(historia.id, enLaTarde(manana)),
      await a.moverAEspacioAccion(publicada.id, enLaTarde(manana)),
    ];
    entrarComo("acotado");
    rechazos.push(await a.moverAEspacioAccion(una.id, enLaTarde(manana)), await a.pasarAlProximoEspacioAccion(otra.id));
    entrarComo("editor");
    rechazos.push(await a.moverAEspacioAccion(una.id, enLaTarde(manana)), await a.pasarAlProximoEspacioAccion(otra.id));
    expect(rechazos.map((respuesta) => respuesta.ok)).toEqual(rechazos.map(() => false));
    expect(await puestaEn(otra.id)).toEqual(enLaTarde(manana));

    entrarComo("media");
    expect(await a.pasarAlProximoEspacioAccion(otra.id)).toEqual({ ok: true });
    expect(await puestaEn(otra.id)).toEqual(EN_LA_FILA);
  });

  // Falla si a un video sin grabar se le puede quitar el día: no entra a la fila y desaparece de la parrilla.
  it("un video sin grabar no se pasa al próximo espacio, y la parrilla no lo ofrece", async () => {
    const [grabado, sinGrabar] = [await pieza({ espacioId: TARDE, fechaPublicacion: hoy }), await pieza({ espacioId: TARDE, fechaPublicacion: manana, crudoUrl: null })];
    const { filas: [{ dias }] } = await cargarSemana(db, { userId: ids.media, rol: "media", pedido: { semana: manana, mover: sinGrabar.id }, hoy });
    expect(dias.flatMap(({ espacios }) => espacios).find((espacio) => espacio.pieza?.id === sinGrabar.id)?.pieza?.vuelveALaFila).toBe(false);
    expect((await (await parrilla()).pasarAlProximoEspacioAccion(sinGrabar.id)).ok).toBe(false);
    expect(await puestaEn(sinGrabar.id)).toEqual(enLaTarde(manana));
    expect(await (await parrilla()).pasarAlProximoEspacioAccion(grabado.id)).toEqual({ ok: true });
  });

  // Falla si dos personas dejan dos piezas en un espacio, o si a la segunda le sale «Error interno».
  it("dos piezas al mismo espacio a la vez: queda una, y a quien pierde se le dice qué pasó", async () => {
    const a = await parrilla();
    const [una, otra, tercera] = [await pieza(), await pieza(), await pieza()];
    await Promise.all([una, otra].map((p) => a.moverAEspacioAccion(p.id, enLaTarde(manana))));
    expect([await puestaEn(una.id), await puestaEn(otra.id)]).toContainEqual(EN_LA_FILA);

    // La base de prueba atiende de a una petición: el que llega en medio lo pone un disparador.
    await db.execute(sql.raw(`
      create function se_adelanta() returns trigger language plpgsql as $$ begin
        if new.id = '${una.id}' and new.espacio_id is not null then
          update piezas set espacio_id = new.espacio_id, fecha_publicacion = new.fecha_publicacion where id = '${tercera.id}';
        end if;
        return new;
      end $$;`));
    await db.execute(sql.raw("create trigger se_adelanta before update on piezas for each row execute function se_adelanta()"));
    try {
      const respuesta = await a.moverAEspacioAccion(una.id, enLaTarde(sumarDias(hoy, 2)));
      expect(respuesta).toEqual({ ok: false, error: expect.stringContaining("Otra persona") });
    } finally {
      await db.execute(sql.raw("drop function se_adelanta cascade"));
    }
  });

  // Falla si el link copiado antes de publicar no es el que queda: los registros de ese video no se podrían juntar.
  it("«Ya publiqué» guarda día y espacio, y el link es el mismo que se copió", async () => {
    const [{ programId }] = await db.select().from(creadores).where(eq(creadores.id, creadorId));
    await db.insert(sources).values({ programId: programId!, nombre: "Principal", tipo: "webhook", proveedor: "typeform", activo: true, principal: true, urlPublica: "https://form.typeform.com/to/prueba" });
    const { id } = await enCola(ids.editor, 1, { ...entregada(), programId, aprobadaEn: new Date(), aprobadaPor: ids.media });
    const { paraPublicar } = await cargarInicio(db, { userId: ids.media, rol: "media", pedido: {}, hoy });
    const copiado = paraPublicar.hoy.find((renglon) => renglon.pieza?.id === id)?.pieza?.link;

    expect((await publicar(id, { dia: manana, espacioId: TARDE })).ok).toBe(false);
    expect(await publicar(id, enLaTarde(hoy))).toEqual({ ok: true });
    expect(await puestaEn(id)).toEqual(enLaTarde(hoy));
    expect(copiado).toEqual({ ok: true, links: await linksDePieza(db, id) });
    expect(await publicar(id, { links: [{ red: "tiktok", url: FRAME }] })).toEqual({ ok: true });
    expect(await leer(id)).toMatchObject({ espacioId: TARDE, fechaPublicacion: hoy });
    expect(await videosDe(id)).toEqual({ instagram: null, tiktok: FRAME });
  });

  // Falla si «Por publicar» cuenta un video sin grabar o sin aprobar, o si a uno sin aprobar se le ofrece publicarlo antes que aprobarlo.
  it("«Por publicar» cuenta solo lo que ya puede salir, de hoy o de antes", async () => {
    const aprobada = () => ({ ...entregada(), aprobadaEn: new Date(), aprobadaPor: ids.media });
    const ayer = sumarDias(hoy, -1);
    for (const hechos of [{ crudoUrl: null }, entregada(), aprobada()]) await pieza({ ...hechos, fechaPublicacion: ayer });
    for (const hechos of [entregada(), aprobada(), { ...aprobada(), publicadaEn: new Date() }]) await pieza({ ...hechos, fechaPublicacion: hoy });
    const { paraPublicar } = await cargarInicio(db, { userId: ids.media, rol: "media", pedido: {}, hoy });
    expect(paraPublicar.atrasadas.map(({ sigue }) => sigue).sort()).toEqual(["aprobar", "grabar", "publicar"]);
    expect(paraPublicar.porPublicar).toBe(2);
  });

  // Falla si «Ya publiqué» no tiene vuelta atrás, si al deshacer pierde su día (un carrusel sin día no sale en la parrilla) o si la deshace quien no lleva a ese creador.
  it("«Todavía no la publiqué» le quita la marca y el link de cada red, conserva dónde iba y deja rastro", async () => {
    const { quitarPublicadaAccion } = await deMedia();
    const { id } = await enCola(ids.editor, 1, { ...entregada(), aprobadaEn: new Date(), aprobadaPor: ids.media });
    await publicar(id, { links: [{ red: "instagram", url: FRAME }, { red: "tiktok", url: FRAME }], ...enLaTarde(hoy) });
    for (const quien of ["acotado", "editor"] as const) {
      entrarComo(quien);
      expect((await quitarPublicadaAccion(id)).ok).toBe(false);
    }
    entrarComo("media");
    expect(await quitarPublicadaAccion(id)).toEqual({ ok: true });
    expect(await leer(id)).toMatchObject({ publicadaEn: null, fechaPublicacion: hoy, espacioId: TARDE, editadoUrl: FRAME, aprobadaPor: ids.media });
    expect(await videosDe(id)).toEqual({ instagram: null, tiktok: null });
    expect(await db.select().from(changeLog).where(and(eq(changeLog.registroId, id), eq(changeLog.campo, "publicadaEn")))).toHaveLength(2);
    // Marcada por error antes de su día: hoy no era el suyo.
    await publicar(id, { dia: hoy, espacioId: null });
    expect(await quitarPublicadaAccion(id)).toEqual({ ok: true });
    expect(await puestaEn(id)).toEqual(EN_LA_FILA);
  });

  // Falla si la ficha cambia la fecha y deja el espacio: la base rechaza quitarla y, con otra, la pieza ocupa un espacio que nadie escogió.
  // Y falla si guardar otro campo escribe la fecha que tenía la pantalla: desharía el movimiento que otra persona acaba de hacer.
  it("cambiar la fecha desde la ficha suelta el espacio; guardar sin tocarla conserva donde la pusieron", async () => {
    const { id, nombre } = await pieza();
    await (await parrilla()).moverAEspacioAccion(id, enLaTarde(manana));
    const guardar = (fechaPublicacion?: string | null) =>
      editarPieza({ id: ids.media, rol: "media" }, id, { nombre, tipoId, redes: ["instagram", "tiktok"], cta: null, copy: null, fechaPublicacion, crudoUrl: FRAME, crudoDesdeSeg: null, crudoHastaSeg: null }, db);
    await guardar();
    expect(await puestaEn(id)).toEqual(enLaTarde(manana));
    await guardar(null);
    expect(await puestaEn(id)).toEqual(EN_LA_FILA);
  });

  // Falla si una pieza que pasa a otra clase de contenido sigue ocupando un espacio que no es para ella, o si se puede pasar a un tipo desactivado.
  it("cambiar de clase suelta el espacio y conserva el día; a un tipo desactivado no se pasa, pero quien ya lo tenía lo conserva", async () => {
    const { id, nombre } = await pieza();
    await (await parrilla()).moverAEspacioAccion(id, enLaTarde(manana));
    const [otroReel, carrusel] = await db.insert(tiposPieza).values([
      { nombre: "Otro reel", parteUtm: "otro_reel", clase: "se_edita" },
      { nombre: "Otro carrusel", parteUtm: "otro_carrusel", clase: "se_disena" },
    ]).returning();
    const pasarA = (tipo: string) =>
      editarPieza({ id: ids.media, rol: "media" }, id, { nombre, tipoId: tipo, redes: ["instagram", "tiktok"], cta: null, copy: null, crudoUrl: FRAME, crudoDesdeSeg: null, crudoHastaSeg: null }, db);
    await pasarA(otroReel.id);
    expect(await puestaEn(id)).toEqual(enLaTarde(manana));
    await db.update(tiposPieza).set({ activo: false });
    await expect(pasarA(carrusel.id)).rejects.toMatchObject({ status: 422 });
    await pasarA(otroReel.id);
    await db.update(tiposPieza).set({ activo: true });
    await pasarA(carrusel.id);
    expect(await puestaEn(id)).toEqual({ espacioId: null, dia: manana });
    // Ya publicada, corregir el tipo no borra en qué espacio salió.
    await db.update(piezas).set({ espacioId: enLaTarde(manana).espacioId, publicadaEn: new Date() }).where(eq(piezas.id, id));
    await pasarA(otroReel.id);
    expect(await puestaEn(id)).toEqual(enLaTarde(manana));
  });

  // Falla si el cierre cuenta solo lo que salió en un espacio, o si suma anuladas o piezas de otro mes.
  it("los publicados del mes son los que da la lista de Piezas con el mismo filtro", async () => {
    const publicada = { publicadaEn: new Date(), fechaPublicacion: hoy };
    await pieza({ ...publicada, espacioId: TARDE });
    await pieza(publicada);
    await pieza({ ...publicada, anuladoEn: new Date() });
    await pieza({ ...publicada, fechaPublicacion: sumarDias(`${hoy.slice(0, 7)}-01`, -1) });
    await pieza({ fechaPublicacion: hoy });
    const entrada = { userId: ids.media, rol: "media" as const, hoy };
    const { cierre } = await cargarMes(db, { ...entrada, pedido: {} });
    const { total } = await cargarDatosDeMedia(db, { ...entrada, pedido: { creador: creadorId, mes: hoy.slice(0, 7), estado: "publicado" } });
    expect(cierre).toMatchObject([{ creadorId, publicadas: 2 }]);
    expect(total).toBe(2);
  });

  // Falla si quien lleva creadores no entra viendo los suyos, o si no puede ver los demás.
  it("quien lleva creadores ve los suyos; con «todos» los ve todos, y quien no lleva ninguno también", async () => {
    const [bea] = await db.insert(creadores).values({ nombre: "Bea", slug: "bea", encargadoId: ids.media }).returning();
    const ven = async (quien: "media" | "otro", pedido = {}) => (await cargarSemana(db, { userId: ids[quien], rol: "media", pedido, hoy })).filas.map((fila) => fila.creador);
    expect(await ven("media")).toEqual(["Bea"]);
    expect(await ven("media", { encargado: "todos" })).toEqual(["Ana", "Bea"]);
    expect(await ven("media", { creador: creadorId })).toEqual(["Ana"]);
    expect(await ven("otro")).toEqual(["Ana", "Bea"]);
    expect(await ven("otro", { encargado: ids.media })).toEqual([bea.nombre]);
  });
});
