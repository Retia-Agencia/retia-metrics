import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  changeLog,
  creadores,
  parrillaCambiosDeUnDia,
  parrillaEspacios,
  parrillaNormaEspacios,
  parrillaNormas,
  parrillaNormaTipos,
  programs,
  tiposPieza,
  users,
  usuariosProgramasAlcance,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { diaDeLaSemana, diasDelRango, sumarDias } from "@/lib/dias-habiles";
import { hoyEnBogota } from "@/lib/format";
import { espaciosDelDia } from "@/lib/media/espacios-del-dia";
import { leerParrilla } from "@/lib/media/normas";
import { ponerCadaSemana } from "@/lib/media/semana";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/** Guardar espacios y normas por sus server actions: qué día cambia lo decide lo que quedó en la base. */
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
let ids: Record<"media" | "acotado", string>;
let creadorId: string;
let programaAjeno: string;
let organico: string;
let venta: string;

const hoy = hoyEnBogota();
const enDias = (n: number) => sumarDias(hoy, n);
const TODOS_LOS_DIAS = [0, 1, 2, 3, 4, 5, 6];
const ESPACIO = { id: "11111111-1111-4111-8111-111111111111", nombre: "Mañana", hora: "08:00" };
const ID_NUEVO = "22222222-2222-4222-8222-222222222222";
const semanaDe = (tipoId: string) => [{ ...ESPACIO, tipoPorDia: Object.fromEntries(TODOS_LOS_DIAS.map((dia) => [dia, tipoId])) }];

const entrarComo = (quien: keyof typeof ids) => auth.mockResolvedValue({ user: { id: ids[quien], email: `${quien}@retia.test`, rol: "media", closerId: null } });
const acciones = () => import("@/app/(app)/media/parrilla/acciones");
const parrilla = async () => (await leerParrilla(db, [creadorId])).get(creadorId)!;
const tiposDel = async (dia: string) => espaciosDelDia(dia, await parrilla()).map((espacio) => espacio.tipoId);

/** Una norma que ya venía puesta: por la pantalla no se puede guardar hacia atrás. */
async function yaPuesta(desde: string, hasta: string | null, tipoId: string) {
  await db.insert(parrillaEspacios).values({ id: ESPACIO.id, creadorId }).onConflictDoNothing();
  const [{ id: normaId }] = await db.insert(parrillaNormas).values({ creadorId, desde, hasta }).returning();
  const deLaNorma = { creadorId, normaId, espacioId: ESPACIO.id };
  await db.insert(parrillaNormaEspacios).values({ ...deLaNorma, nombre: ESPACIO.nombre, hora: ESPACIO.hora });
  await db.insert(parrillaNormaTipos).values(TODOS_LOS_DIAS.map((diaSemana) => ({ ...deLaNorma, diaSemana, tipoId })));
}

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
  const [media, acotado] = await db.insert(users).values([
    { email: "media@retia.test", rol: "media", nombre: "Media" },
    { email: "acotado@retia.test", rol: "media", nombre: "Acotado" },
  ]).returning();
  ids = { media: media.id, acotado: acotado.id };
  await db.insert(usuariosProgramasAlcance).values({ userId: acotado.id, programId: b.id });
  programaAjeno = b.id;
  creadorId = (await db.insert(creadores).values({ nombre: "Ana", slug: "ana", programId: a.id }).returning())[0].id;
  const tipos = await db.insert(tiposPieza).values([
    { nombre: "Orgánico de prueba", parteUtm: "organico_prueba", clase: "se_edita" },
    { nombre: "Venta de prueba", parteUtm: "venta_prueba", clase: "se_edita" },
  ]).returning();
  [organico, venta] = tipos.map((tipo) => tipo.id);
  entrarComo("media");
});

describe("guardar normas", () => {
  // Falla si guardar una norma futura edita la que rige en vez de relevarla: cambiaría lo que se publica esta semana.
  it("una norma futura no mueve ningún día antes de su fecha", async () => {
    await yaPuesta(enDias(-30), null, organico);
    const { guardarNormaAccion } = await acciones();
    expect(await guardarNormaAccion({ creadorId, desde: enDias(7), hasta: null, espacios: semanaDe(venta) })).toEqual({ ok: true });

    const { normas, cambios } = await parrilla();
    for (const dia of diasDelRango(enDias(-7), enDias(6))) expect(espaciosDelDia(dia, { normas, cambios }), dia).toEqual([{ ...ESPACIO, tipoId: organico }]);
    expect(await tiposDel(enDias(7))).toEqual([venta]);
  });

  // Falla si el cambio solo toca la norma que rige ese día: se perdería al empezar la siguiente o al volver la anterior.
  it("«todos los martes desde ese día» también cambia la que vuelve al terminar una temporada y las que empiezan después", async () => {
    await yaPuesta(enDias(-30), null, organico);
    await yaPuesta(enDias(-1), enDias(8), organico);
    await yaPuesta(enDias(21), null, organico);
    const { cambiarCadaSemanaAccion } = await acciones();
    expect(await cambiarCadaSemanaAccion({ creadorId, fecha: enDias(7), espacio: ESPACIO, tipoId: venta, idNuevo: ID_NUEVO })).toEqual({ ok: true });

    const esperado = { 0: organico, 7: venta, 8: organico, 14: venta, 15: organico, 21: venta, 22: organico, 28: venta };
    for (const [n, tipoId] of Object.entries(esperado)) expect(await tiposDel(enDias(Number(n))), `en ${n} días`).toEqual([tipoId]);
  });

  // Falla si lo que empieza hoy se trata como pasado: corregir un error del mismo día tendría que esperar a mañana.
  it("una semana que empieza hoy se reemplaza y se quita hoy; una de ayer no se quita", async () => {
    await yaPuesta(enDias(-1), null, organico);
    await yaPuesta(hoy, null, organico);
    const { guardarNormaAccion, quitarNormaAccion } = await acciones();
    expect(await guardarNormaAccion({ creadorId, desde: hoy, hasta: null, espacios: semanaDe(venta) })).toEqual({ ok: true });
    expect(await tiposDel(hoy)).toEqual([venta]);

    const [deAyer, deHoy] = (await parrilla()).normas;
    expect(await quitarNormaAccion(deHoy.id)).toEqual({ ok: true });
    expect(await tiposDel(hoy)).toEqual([organico]);
    expect((await quitarNormaAccion(deAyer.id)).ok).toBe(false);
  });

  // Falla si mover las fechas de una semana pone otra y deja viva la vieja, o si por ahí se cambia una que ya venía rigiendo.
  it("cambiar las fechas de una semana mueve esa misma y deja rastro; ni una de antes de hoy ni dos con las mismas fechas", async () => {
    await yaPuesta(enDias(-1), null, organico);
    await yaPuesta(enDias(7), null, organico);
    await yaPuesta(enDias(20), null, organico);
    const [deAyer, movida] = (await parrilla()).normas;
    const { guardarNormaAccion } = await acciones();
    const mover = (normaId: string, desde: string, hasta: string | null) => guardarNormaAccion({ creadorId, normaId, desde, hasta, espacios: semanaDe(venta) });

    expect(await mover(movida.id, enDias(5), enDias(9))).toEqual({ ok: true });
    const { normas } = await parrilla();
    expect(normas.map(({ id, desde, hasta }) => [id === movida.id, desde, hasta])).toEqual([
      [false, enDias(-1), null],
      [true, enDias(5), enDias(9)],
      [false, enDias(20), null],
    ]);
    const rastro = await db.select({ campo: changeLog.campo }).from(changeLog).where(eq(changeLog.registroId, movida.id));
    expect(rastro.map(({ campo }) => campo).sort()).toEqual(["desde", "espacios", "hasta"]);

    expect((await mover(deAyer.id, hoy, null)).ok).toBe(false);
    expect((await mover(movida.id, enDias(20), null)).ok).toBe(false);
  });

  // Falla si mover una semana que ya rige cambia lo que pasó, tapa una temporada más nueva o no la deja volver.
  it("mover una que ya venía rigiendo deja hasta la víspera lo que ella tapaba, y luego sigue", async () => {
    await yaPuesta(enDias(-30), enDias(3), venta);
    await yaPuesta(enDias(-2), null, organico);
    await yaPuesta(enDias(5), enDias(5), organico);
    const deAntes = (await parrilla()).normas.find((norma) => norma.desde === enDias(-2))!;
    const { retomarNormaAccion } = await acciones();
    expect(await retomarNormaAccion(deAntes.id, enDias(7))).toEqual({ ok: true });

    const esperado = { [-1]: [organico], 0: [venta], 3: [venta], 4: [], 5: [organico], 6: [], 7: [organico], 30: [organico] };
    for (const [n, tipos] of Object.entries(esperado)) expect(await tiposDel(enDias(Number(n))), `en ${n} días`).toEqual(tipos);
    expect((await retomarNormaAccion(deAntes.id, hoy)).ok).toBe(false);
  });

  // Falla si desactivar solo mira la semana de hoy, o si quitar una semana destapa otra que pide un tipo ya desactivado.
  it("ningún espacio por venir queda pidiendo un tipo desactivado", async () => {
    await yaPuesta(enDias(-1), null, organico);
    await yaPuesta(enDias(7), null, venta);
    const { activarTipoAccion, guardarNormaAccion, quitarNormaAccion } = await acciones();
    expect(await activarTipoAccion(venta, false)).toMatchObject({ ok: false, error: expect.stringContaining("Ana") });

    expect(await guardarNormaAccion({ creadorId, desde: hoy, hasta: null, espacios: semanaDe(venta) })).toEqual({ ok: true });
    expect(await activarTipoAccion(organico, false)).toEqual({ ok: true });
    const deHoy = (await parrilla()).normas.find((norma) => norma.desde === hoy)!;
    expect((await quitarNormaAccion(deHoy.id)).ok).toBe(false);
  });

  // Falla si una de las escrituras olvida preguntar por el programa del creador: las pantallas ya lo esconden, la acción no.
  it("quien solo ve otro programa no escribe en la parrilla de este creador", async () => {
    entrarComo("acotado");
    const a = await acciones();
    const cambio = { creadorId, fecha: hoy, espacio: ESPACIO, tipoId: venta };
    for (const intento of [
      a.guardarNormaAccion({ creadorId, desde: hoy, hasta: null, espacios: semanaDe(venta) }),
      a.cambiarUnDiaAccion(cambio),
      a.cambiarCadaSemanaAccion({ ...cambio, idNuevo: ID_NUEVO }),
      a.asignarEncargadoAccion(creadorId, ids.acotado),
    ]) expect((await intento).ok).toBe(false);
    for (const tabla of [parrillaNormas, parrillaCambiosDeUnDia, parrillaEspacios]) expect(await db.select().from(tabla)).toEqual([]);

    // Con un creador que sí ve, tampoco alcanza el espacio de este.
    await db.insert(parrillaEspacios).values({ id: ESPACIO.id, creadorId });
    await db.insert(parrillaCambiosDeUnDia).values({ creadorId, espacioId: ESPACIO.id, fecha: hoy, nombre: ESPACIO.nombre, hora: ESPACIO.hora, tipoId: venta });
    const [suyo] = await db.insert(creadores).values({ nombre: "Beto", slug: "beto", programId: programaAjeno }).returning();
    const cerrar = { creadorId: suyo.id, fecha: hoy, espacio: ESPACIO, tipoId: null };
    await a.cambiarUnDiaAccion(cerrar);
    await a.cambiarCadaSemanaAccion({ ...cerrar, idNuevo: ID_NUEVO });
    expect(await db.select().from(parrillaCambiosDeUnDia)).toHaveLength(1);
  });

  // Falla si solo cuentan las piezas como uso: la base no impide cambiar la clase, y la semana pediría otra cantidad de videos.
  it("un tipo puesto en una semana, aunque no tenga piezas, no cambia quién lo hace", async () => {
    await yaPuesta(enDias(-1), null, organico);
    const { editarTipoAccion } = await acciones();
    expect((await editarTipoAccion(organico, { nombre: "Orgánico de prueba", clase: "se_disena" })).ok).toBe(false);
    expect(await editarTipoAccion(venta, { nombre: "Venta de prueba", clase: "se_disena" })).toEqual({ ok: true });
  });
});

// Falla si cambiarle la hora a los martes corre la hora de los demás días: la hora es del espacio entero.
it("un día que pasa a otra hora se va a otro espacio y los demás días se quedan", () => {
  const martes = 2;
  const semana = ponerCadaSemana(semanaDe("reel"), martes, { ...ESPACIO, hora: "15:00" }, "venta", "nuevo");
  expect(semana.map(({ id, hora, tipoPorDia }) => [id, hora, tipoPorDia[martes], tipoPorDia[diaDeLaSemana("2026-12-23")]])).toEqual([
    [ESPACIO.id, "08:00", undefined, "reel"],
    ["nuevo", "15:00", "venta", undefined],
  ]);
});
