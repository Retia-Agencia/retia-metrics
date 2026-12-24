import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { borrarPush, crearPush, crearVersionDePush, editarPush, prenderPush } from "@/lib/catalogo/pushes";
import { archivos, changeLog, programs, pushes, pushPlantillas, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esViolacionCheck, esViolacionUnica, nombreDeConstraint } from "@/lib/db/errores";
import type { EntradaPush } from "@/lib/pushes/reglas";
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
  it("con mensajes se apaga y no se borra; sin mensajes sí se borra", async () => {
    const usado = await crearPush(db, actor, { ...vispera, programId });
    await crearVersionDePush(db, actor, usado, mensaje);
    const vacio = await crearPush(db, actor, { ...vispera, programId });
    await prenderPush(db, actor, usado, true);
    expect(await borrarPush(db, actor, usado)).toEqual({ borrado: false, referencias: 1 });
    expect(await borrarPush(db, actor, vacio)).toEqual({ borrado: true });
    await prenderPush(db, actor, usado, false);
    expect(await db.select({ id: pushes.id, activo: pushes.activo }).from(pushes)).toEqual([{ id: usado, activo: false }]);
  });

  it("no guarda un mensaje sin número conectado ni con el archivo de otro programa", async () => {
    const sinNumero = await crearPush(db, actor, { ...vispera, programId: otroPrograma });
    await expect(crearVersionDePush(db, actor, sinNumero, mensaje)).rejects.toMatchObject({ status: 422 });
    const [ajeno] = await db.insert(archivos)
      .values({ programId: otroPrograma, ruta: "b/video", tipoMime: "image/png", bytes: 1, subidoPorUserId: actor.id }).returning();
    const push = await crearPush(db, actor, { ...vispera, programId });
    await expect(crearVersionDePush(db, actor, push, { ...mensaje, archivoId: ajeno.id })).rejects.toMatchObject({ status: 400 });
    expect(await versiones()).toHaveLength(0);
  });

  it("un closer no puede configurar pushes", async () => {
    const push = await crearPush(db, actor, { ...vispera, programId });
    const closer = { id: actor.id, rol: "closer" as const };
    await expect(crearPush(db, closer, { ...vispera, programId })).rejects.toMatchObject({ status: 403 });
    await expect(crearVersionDePush(db, closer, push, mensaje)).rejects.toMatchObject({ status: 403 });
  });
});
