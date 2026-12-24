import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { borrarPush, crearPush, crearVersionDePush, editarPush, guardarPush, prenderPush } from "@/lib/catalogo/pushes";
import { archivos, changeLog, integraciones, programs, pushes, pushPlantillas, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esViolacionCheck, esViolacionUnica, nombreDeConstraint } from "@/lib/db/errores";
import { consultarAprobaciones, pedirAprobacion } from "@/lib/pushes/aprobacion";
import { impedimentoDeEnvio, type EntradaPush } from "@/lib/pushes/reglas";
import { AlmacenEnMemoria } from "./helpers/almacen-en-memoria";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { sembrarIntegracion } from "./helpers/integracion-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

let db: Db;
let vaciar: () => Promise<void>;
let cerrar: () => Promise<void>;
let actor: { id: string; rol: "gerente" };
let programId: string;
let otroPrograma: string;

const vispera: Omit<EntradaPush, "programId"> = {
  nombre: "Víspera", momento: "antes", minutos: null, dias: 1, hora: "19:00",
  diasSemanaCita: null, confirmacion: null, resultados: null, frenoHoras: null,
};
const mensaje = { cuerpo: "Hola {{nombre}}, te esperamos.", archivoId: null, botones: [] };

beforeAll(async () => {
  ({ db, vaciar, cerrar } = await crearBaseReutilizable());
});
beforeEach(async () => {
  await vaciar();
  const [gerente] = await db.insert(users).values({ email: "pushes@retia.test", rol: "gerente" }).returning();
  actor = { id: gerente.id, rol: "gerente" };
  const [a, b] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "pushes-a", nombre: "A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "pushes-b", nombre: "B" },
  ]).returning();
  programId = a.id;
  otroPrograma = b.id;
  await sembrarIntegracion(db, programId, "kapso", { llaveApi: "llave" }, { phoneNumberId: "1", wabaId: "2" });
});
afterAll(async () => cerrar());

async function sembrarArchivo(cambio: Partial<typeof archivos.$inferInsert> = {}): Promise<string> {
  const [archivo] = await db.insert(archivos).values({
    programId, ruta: "p/pushes/2026-12/video.mp4", tipoMime: "video/mp4", bytes: 1, estado: "listo", subidoPorUserId: actor.id, ...cambio,
  }).returning();
  return archivo.id;
}

const versiones = () => db.select().from(pushPlantillas).orderBy(pushPlantillas.version);

async function chocaCon(promesa: Promise<unknown>, tipo: (error: unknown) => boolean, constraint: string) {
  const error = await promesa.then(() => null, (e: unknown) => e);
  expect(tipo(error)).toBe(true);
  expect(nombreDeConstraint(error)).toBe(constraint);
}

describe("lo que la base garantiza de un push", () => {
  // Falla si una versión sin aprobar puede reemplazar a la vigente, o si un push queda con dos mensajes a la vez.
  it("una sola versión vigente, y solo si Meta la aprobó", async () => {
    const push = await crearPush(db, actor, { ...vispera, programId });
    const primera = await crearVersionDePush(db, actor, push, mensaje);
    const segunda = await crearVersionDePush(db, actor, push, mensaje);
    const poner = (id: string, valores: Partial<typeof pushPlantillas.$inferInsert>) =>
      db.update(pushPlantillas).set(valores).where(eq(pushPlantillas.id, id));

    await chocaCon(poner(primera, { vigente: true }), esViolacionCheck, "push_plantillas_vigente_aprobada");
    await poner(primera, { vigente: true, aprobadaEn: new Date() });
    await chocaCon(poner(segunda, { vigente: true, aprobadaEn: new Date() }), esViolacionUnica, "push_plantillas_vigente_idx");
  });

  // Falla si una escritura que no pasa por las reglas deja un push que el motor no puede calcular.
  it.each<[string, Partial<typeof pushes.$inferInsert>, string]>([
    ["minutos junto con día y hora", { minutos: 60 }, "pushes_momento"],
    ["día sin hora", { hora: null }, "pushes_momento"],
    ["resultado antes de la cita", { resultados: ["no_show"] }, "pushes_resultados"],
    ["ningún día de la semana", { diasSemanaCita: [] }, "pushes_dias_semana"],
    ["un freno negativo", { frenoHoras: -1 }, "pushes_tiempos"],
  ])("rechaza %s", async (_, cambio, constraint) => {
    await chocaCon(db.insert(pushes).values({ nombre: "Víspera", momento: "antes", dias: 1, hora: "19:00", ...cambio, programId }), esViolacionCheck, constraint);
  });
});

describe("configurar pushes", () => {
  // Falla si un push nace prendido, si cambiar la hora crea o toca un mensaje, o si editar lo pasa a otro programa.
  it("nace apagado; cambiar la hora no toca sus mensajes ni su programa", async () => {
    const id = await crearPush(db, actor, { ...vispera, programId });
    await crearVersionDePush(db, actor, id, mensaje);
    const antes = await versiones();
    const desdeAfuera = { ...vispera, hora: "18:00", programId: otroPrograma };
    await editarPush(db, actor, id, desdeAfuera);
    const [push] = await db.select().from(pushes);
    expect(push).toMatchObject({ activo: false, hora: "18:00", programId });
    expect(await versiones()).toEqual(antes);
  });

  // Falla si repetir un guardado cuya respuesta se perdió crea otro push u otra versión, si el id que manda el navegador
  // alcanza un push de otro programa, o si un mensaje inválido deja guardado el push a medias.
  it("repetir un guardado cae en el mismo push, y un id ajeno o un mensaje inválido no guardan nada", async () => {
    const entrada = { ...vispera, programId };
    const nuevo = { id: crypto.randomUUID(), nuevo: true };
    expect((await guardarPush(db, actor, nuevo, entrada, mensaje)).versionId).not.toBeNull();
    expect(await guardarPush(db, actor, nuevo, entrada, mensaje)).toEqual({ versionId: null });

    const noExiste = { status: 404, message: "No existe ese push." };
    await expect(guardarPush(db, actor, nuevo, { ...entrada, programId: otroPrograma }, null)).rejects.toMatchObject(noExiste);
    const otro = { id: crypto.randomUUID(), nuevo: true };
    await expect(guardarPush(db, actor, { ...otro, nuevo: false }, entrada, mensaje)).rejects.toMatchObject(noExiste);
    await expect(guardarPush(db, actor, otro, entrada, { ...mensaje, cuerpo: "{{nombre}}" })).rejects.toMatchObject({ campo: "cuerpo" });
    expect(await db.select().from(pushes)).toMatchObject([{ id: nuevo.id, programId }]);
    expect(await versiones()).toHaveLength(1);
  });

  it("un mensaje nuevo es otra versión, con nombre propio en Meta y su rastro", async () => {
    const id = await crearPush(db, actor, { ...vispera, programId });
    await crearVersionDePush(db, actor, id, mensaje);
    const segunda = await crearVersionDePush(db, actor, id, { ...mensaje, cuerpo: "Hola {{nombre}}, nos vemos mañana." });
    const filas = await versiones();
    expect(filas.map((fila) => [fila.version, fila.wabaId, fila.vigente])).toEqual([[1, "2", false], [2, "2", false]]);
    expect(new Set(filas.map((fila) => fila.nombreMeta)).size).toBe(2);
    expect(filas[0].nombreMeta).toMatch(/^[a-z0-9_]+$/);
    const rastro = await db.select().from(changeLog).where(eq(changeLog.registroId, segunda));
    expect(rastro.find((fila) => fila.campo === "cuerpo")).toMatchObject({ tabla: "push_plantillas", userId: actor.id });
  });

  // Falla si se borra un push cuyos mensajes ya existen: su historia de envíos quedaría sin nombre.
  it("con mensajes no se borra; sin mensajes sí", async () => {
    const usado = await crearPush(db, actor, { ...vispera, programId });
    await crearVersionDePush(db, actor, usado, mensaje);
    const vacio = await crearPush(db, actor, { ...vispera, programId });
    expect(await borrarPush(db, actor, usado)).toEqual({ borrado: false, referencias: 1 });
    expect(await borrarPush(db, actor, vacio)).toEqual({ borrado: true });
    await prenderPush(db, actor, usado, false);
    expect(await db.select({ id: pushes.id, activo: pushes.activo }).from(pushes)).toEqual([{ id: usado, activo: false }]);
  });

  it("no guarda un mensaje sin número conectado", async () => {
    const sinNumero = await crearPush(db, actor, { ...vispera, programId: otroPrograma });
    await expect(crearVersionDePush(db, actor, sinNumero, mensaje)).rejects.toMatchObject({ status: 422 });
    expect(await versiones()).toHaveLength(0);
  });

  // Falla si a un lead le puede llegar el comprobante de pago de otra persona, o un archivo que nadie verificó.
  it.each<[string, Partial<typeof archivos.$inferInsert>]>([
    ["el de otro programa", { programId: "otro" }],
    ["un comprobante", { ruta: "p/2026-12/comprobante.png" }],
    ["uno sin verificar", { estado: "pendiente" }],
  ])("no adjunta %s", async (_, cambio) => {
    const archivoId = await sembrarArchivo({ ...cambio, ...(cambio.programId && { programId: otroPrograma }) });
    const push = await crearPush(db, actor, { ...vispera, programId });
    await expect(crearVersionDePush(db, actor, push, { ...mensaje, archivoId })).rejects.toMatchObject({ status: 400 });
  });

  it("un closer no puede configurar pushes", async () => {
    const push = await crearPush(db, actor, { ...vispera, programId });
    const closer = { id: actor.id, rol: "closer" as const };
    await expect(crearPush(db, closer, { ...vispera, programId })).rejects.toMatchObject({ status: 403 });
    await expect(crearVersionDePush(db, closer, push, mensaje)).rejects.toMatchObject({ status: 403 });
    const version = await crearVersionDePush(db, actor, push, mensaje);
    const { f } = kapsoDePrueba();
    await expect(pedirAprobacion(db, new AlmacenEnMemoria(), closer, version, f)).rejects.toMatchObject({ status: 403 });
    expect(f).not.toHaveBeenCalled();
  });
});

type PlantillaDeMeta = { id: string; name: string; status: string; category: string; rejected_reason?: string };

/** Un Kapso con sus plantillas en memoria: rechaza un nombre repetido y busca por parte del nombre, como Meta. */
function kapsoDePrueba() {
  const plantillas: PlantillaDeMeta[] = [];
  const creadas: Record<string, unknown>[] = [];
  const f = vi.fn(async (entrada: string | URL | Request, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(String(entrada));
    if (pathname.endsWith("/whatsapp/media")) return Response.json({ data: { target: { handle: "4::muestra" } } });
    if (init?.method === "POST") {
      const cuerpo = JSON.parse(String(init.body)) as { name: string; category: string };
      if (plantillas.some(({ name }) => name === cuerpo.name)) return Response.json({ error: { message: "raw error" } }, { status: 400 });
      creadas.push(cuerpo);
      const plantilla = { id: `meta-${plantillas.length + 1}`, name: cuerpo.name, status: "PENDING", category: cuerpo.category };
      plantillas.push(plantilla);
      return Response.json({ id: plantilla.id, status: plantilla.status, category: plantilla.category });
    }
    const id = pathname.split("/message_templates/")[1];
    if (!id) return Response.json({ data: plantillas.filter(({ name }) => name.includes(searchParams.get("name") ?? "")).reverse() });
    const plantilla = plantillas.find((otra) => otra.id === id);
    return plantilla ? Response.json(plantilla) : Response.json({ error: { message: "raw error" } }, { status: 404 });
  });
  /** Meta decide sobre la plantilla de una versión. */
  const decidir = (version: number, cambio: Partial<PlantillaDeMeta>) =>
    Object.assign(plantillas.find(({ name }) => name.endsWith(`_v${version}`))!, cambio);
  return { f: f as typeof f & typeof globalThis.fetch, plantillas, creadas, decidir };
}

describe("aprobación en Meta", () => {
  const almacen = new AlmacenEnMemoria();
  let push: string;
  beforeEach(async () => { push = await crearPush(db, actor, { ...vispera, programId }); });

  const mandar = async (f: typeof globalThis.fetch, entrada = mensaje as Parameters<typeof crearVersionDePush>[3]) => {
    const id = await crearVersionDePush(db, actor, push, entrada);
    await pedirAprobacion(db, almacen, actor, id, f);
    return id;
  };
  const enUso = async () => (await versiones()).filter(({ vigente }) => vigente).map(({ version }) => version);
  const enviables = async () => (await versiones()).filter((v) => impedimentoDeEnvio(v, "2") === null).map(({ version }) => version);

  // Falla si un push se queda sin mensaje mientras Meta revisa el nuevo, si uno viejo pisa a uno nuevo, o si una pausa
  // revive el anterior.
  it("la vigente envía hasta que aprueben una más nueva, y nunca se vuelve atrás", async () => {
    const { f, decidir } = kapsoDePrueba();
    await mandar(f);
    expect(await enviables()).toEqual([]);
    decidir(1, { status: "APPROVED" });
    await consultarAprobaciones(db, programId, f);
    await mandar(f);
    await mandar(f);
    expect(await enviables()).toEqual([1]);

    decidir(3, { status: "APPROVED" });
    await Promise.all([consultarAprobaciones(db, programId, f), consultarAprobaciones(db, programId, f)]);
    expect(await enviables()).toEqual([3]);
    decidir(2, { status: "APPROVED" });
    decidir(3, { status: "PAUSED" });
    await consultarAprobaciones(db, programId, f);
    expect(await enUso()).toEqual([3]);
    expect(await enviables()).toEqual([]);
    // Preguntar no es un hecho: si dejara rastro, cada visita a la pantalla llenaría la bitácora.
    expect(await db.select().from(changeLog).where(eq(changeLog.campo, "consultadaEn"))).toEqual([]);
  });

  // Falla si un push queda prendido sin nada que mandar, o si no se puede apagar cuando Meta pausa su mensaje.
  it("solo se prende con un mensaje que se puede enviar, y siempre se puede apagar", async () => {
    const { f, decidir } = kapsoDePrueba();
    const prendido = async () => (await db.select().from(pushes))[0].activo;
    await expect(prenderPush(db, actor, push, true)).rejects.toMatchObject({ status: 422, message: expect.stringContaining("falta el mensaje") });
    await mandar(f);
    await expect(prenderPush(db, actor, push, true)).rejects.toMatchObject({ status: 422, message: expect.stringContaining("revisando") });
    expect(await prendido()).toBe(false);

    decidir(1, { status: "APPROVED" });
    await consultarAprobaciones(db, programId, f);
    await mandar(f);
    await prenderPush(db, actor, push, true);
    expect(await prendido()).toBe(true);

    decidir(1, { status: "PAUSED" });
    await consultarAprobaciones(db, programId, f);
    await prenderPush(db, actor, push, false);
    expect(await prendido()).toBe(false);
    await expect(prenderPush(db, actor, push, true)).rejects.toMatchObject({ status: 422, message: expect.stringContaining("pausó") });
  });

  // Falla si una caída de Kapso deja el mensaje atascado, o si reintentar crea dos plantillas.
  it("si la respuesta se pierde queda por enviar, y el reintento la encuentra", async () => {
    const { f, creadas } = kapsoDePrueba();
    const id = await crearVersionDePush(db, actor, push, mensaje);
    const sinRespuesta = vi.fn(async (...args: Parameters<typeof globalThis.fetch>) => {
      const respuesta = await f(...args);
      if (args[1]?.method === "POST") throw new TypeError("raw error");
      return respuesta;
    });
    await expect(pedirAprobacion(db, almacen, actor, id, sinRespuesta)).rejects.toMatchObject({ message: expect.stringContaining("no respondió") });
    expect((await versiones())[0].estado).toBe("por_enviar");
    await pedirAprobacion(db, almacen, actor, id, f);
    expect((await versiones())[0]).toMatchObject({ estado: "en_revision", plantillaMetaId: "meta-1" });
    expect(creadas).toHaveLength(1);
  });

  // Falla si mandarlo desde dos pestañas a la vez le dice a una que corrija un mensaje que sí quedó en revisión.
  it("dos envíos a la vez del mismo mensaje dejan una plantilla y ningún error", async () => {
    const { f, creadas } = kapsoDePrueba();
    const id = await crearVersionDePush(db, actor, push, mensaje);
    const busquedas: (() => void)[] = [];
    const juntos = (async (...args: Parameters<typeof globalThis.fetch>) => {
      if (args[1]?.method !== "POST" && busquedas.length < 2) {
        const respuesta = await f(...args);
        await new Promise<void>((seguir) => { if (busquedas.push(seguir) === 2) busquedas.forEach((soltar) => soltar()); });
        return respuesta;
      }
      return f(...args);
    }) as typeof globalThis.fetch;
    await Promise.all([pedirAprobacion(db, almacen, actor, id, juntos), pedirAprobacion(db, almacen, actor, id, juntos)]);
    expect((await versiones())[0]).toMatchObject({ estado: "en_revision", plantillaMetaId: "meta-1" });
    expect(creadas).toHaveLength(1);
  });

  // Falla si algo que no es una aprobación deja enviar, o si a gerencia le llega el texto crudo de Meta.
  it.each<[string, Partial<PlantillaDeMeta>, string, RegExp]>([
    ["un estado que no conocemos", { status: "NEW_STATUS" }, "bloqueada", /no reconocemos/],
    ["una razón conocida", { status: "REJECTED", rejected_reason: "INVALID_FORMAT" }, "rechazada", /formato/],
    ["una razón nueva", { status: "REJECTED", rejected_reason: "NEW_REASON" }, "rechazada", /no dijo por qué/],
    ["una plantilla borrada en Meta", { id: "borrada" }, "bloqueada", /ya no tiene/],
  ])("%s no se envía y se explica en palabras", async (_, cambio, estado, motivo) => {
    const { f, decidir } = kapsoDePrueba();
    await mandar(f);
    decidir(1, { status: "APPROVED" });
    await consultarAprobaciones(db, programId, f);
    decidir(1, cambio);
    await consultarAprobaciones(db, programId, f);
    const [version] = await versiones();
    expect(version).toMatchObject({ estado, motivo: expect.stringMatching(motivo) });
    expect(version.motivo).not.toMatch(/raw|NEW|INVALID/);
    expect(await enviables()).toEqual([]);
  });

  // Falla si una respuesta que se demoró deshace la aprobación que otra consulta ya guardó.
  it("una respuesta que llega tarde no pisa a la más nueva", async () => {
    const { f, decidir } = kapsoDePrueba();
    await mandar(f);
    let soltar = () => {};
    const espera = new Promise<void>((resolver) => { soltar = resolver; });
    const lenta = consultarAprobaciones(db, programId, async (...args) => {
      const respuesta = await f(...args);
      await espera;
      return respuesta;
    });
    await vi.waitFor(() => expect(f).toHaveBeenCalledTimes(3));
    await new Promise((resolver) => setTimeout(resolver, 5));
    decidir(1, { status: "APPROVED" });
    await consultarAprobaciones(db, programId, f);
    soltar();
    await lenta;
    expect(await enviables()).toEqual([1]);
  });

  // Falla si, al cambiar de cuenta de WhatsApp, se intenta usar allá un mensaje que esa cuenta no tiene.
  it("lo de otra cuenta no se envía ni se manda a aprobar", async () => {
    const { f, decidir } = kapsoDePrueba();
    await mandar(f);
    decidir(1, { status: "APPROVED" });
    await consultarAprobaciones(db, programId, f);
    const pendiente = await crearVersionDePush(db, actor, push, mensaje);
    await db.update(integraciones).set({ config: { phoneNumberId: "1", wabaId: "3" } }).where(eq(integraciones.programId, programId));
    f.mockClear();
    await expect(pedirAprobacion(db, almacen, actor, pendiente, f)).rejects.toMatchObject({ status: 409 });
    await consultarAprobaciones(db, programId, f);
    expect(f).not.toHaveBeenCalled();
    expect(impedimentoDeEnvio((await versiones())[0], "3")).toMatch(/otra cuenta/);
  });

  // Falla si Meta recibe la plantilla sin la muestra del archivo o sin un ejemplo por dato: la rechaza siempre.
  it("la plantilla lleva la muestra del archivo, un ejemplo por dato y sus botones", async () => {
    const { f, creadas } = kapsoDePrueba();
    await mandar(f, {
      cuerpo: "Hola {{nombre}}, es a las {{hora}}. {{nombre}}, te esperamos.",
      archivoId: await sembrarArchivo(),
      botones: [{ accion: "confirmar", texto: "Confirmar" }],
    });
    expect(creadas[0]).toMatchObject({
      category: "UTILITY", parameter_format: "NAMED",
      components: [
        { type: "HEADER", format: "VIDEO", example: { header_handle: ["4::muestra"] } },
        { type: "BODY", example: { body_text_named_params: [{ param_name: "nombre" }, { param_name: "hora" }] } },
        { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Confirmar" }] },
      ],
    });
  });
});
