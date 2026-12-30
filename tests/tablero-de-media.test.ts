import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { creadores, guiones, piezas, programs, tiposPieza, usuariosProgramasAlcance, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { sumarDias } from "@/lib/dias-habiles";
import { medianocheDeBogota } from "@/lib/format";
import { cargarEdicion } from "@/lib/media/cargar-edicion";
import { cargarGrabaciones } from "@/lib/media/cargar-grabaciones";
import { cargarPieza } from "@/lib/media/cargar-pieza";
import { cargarTablero, masDelTablero } from "@/lib/media/cargar-tablero";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { piezaEnRedes } from "./helpers/pieza-en-redes";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/** Media › Hoy › Tablero y el panel de una pieza (ticket 588). */
let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let media: string;
let acotado: string;
let ana: string;
let ajeno: string;
let tipoId: string;
const HOY = "2026-10-29";
const CRUDO = "https://drive.google.com/crudo";
const instante = new Date("2026-10-28T15:00:00-05:00");

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => {
  await cerrar();
});

beforeEach(async () => {
  await vaciar();
  const [a, b] = await db.insert(programs).values([{ ...PROGRAMA_DE_PRUEBA, slug: "a", nombre: "A" }, { ...PROGRAMA_DE_PRUEBA, slug: "b", nombre: "B" }]).returning();
  const usuarios = await db.insert(users).values([{ email: "media@retia.test", rol: "media" }, { email: "acotado@retia.test", rol: "media" }]).returning();
  [media, acotado] = usuarios.map(({ id }) => id);
  await db.insert(usuariosProgramasAlcance).values({ userId: acotado, programId: a.id });
  [{ id: tipoId }] = await db.insert(tiposPieza).values({ nombre: "Reel", parteUtm: "reel", clase: "se_edita" }).returning();
  const lista = await db.insert(creadores).values([{ nombre: "Ana", slug: "ana", programId: a.id }, { nombre: "Ajeno", slug: "ajeno", programId: b.id }]).returning();
  [ana, ajeno] = lista.map(({ id }) => id);
}, 60_000);

let n = 0;
const pieza = (o: Partial<typeof piezas.$inferInsert> = {}) => {
  n += 1;
  return piezaEnRedes(db, { nombre: `Pieza ${n}`, tipoId, creadorId: ana, codigo: `tab${String(n).padStart(5, "0")}`, ...o });
};
const tablero = (pedido: Record<string, string> = {}, userId = media) => cargarTablero(db, { userId, rol: "media", pedido, hoy: HOY });
const totales = async (pedido?: Record<string, string>) => Object.fromEntries((await tablero(pedido)).columnas.map(({ clave, cantidad }) => [clave, cantidad]));

describe("el tablero", () => {
  // Falla si un guion ya grabado sigue en Guionado, si una pieza sale en dos columnas, o si lo publicado hace meses llena la última.
  it("cada video va en una sola columna", async () => {
    const [suelto, grabado] = await db.insert(guiones).values([
      { creadorId: ana, titulo: "Sin grabar", texto: "t", origen: "cockpit" },
      { creadorId: ana, titulo: "Grabado", texto: "t", origen: "cockpit" },
    ]).returning();
    await pieza({ guionId: grabado.id, crudoUrl: CRUDO });
    await pieza();
    await pieza({ crudoUrl: CRUDO, enviadaEn: instante, enviadaPor: media, editorId: media, notaDeCorreccion: "Subtítulos" });
    await pieza({ publicadaEn: instante });
    await pieza({ publicadaEn: medianocheDeBogota(sumarDias(HOY, -31)) });
    await pieza({ anuladoEn: instante, motivoAnulacion: "x" });
    await pieza({ permanente: true });

    expect(await totales()).toEqual({ guionado: 2, grabado: 1, enviado: 1, editado: 0, aprobado: 0, publicado: 1 });
    const { columnas } = await tablero();
    expect(columnas[0].tarjetas).toMatchObject([{ clase: "pieza" }, { clase: "guion", id: suelto.id }]);
    expect(columnas[2].tarjetas).toMatchObject([{ porCorregir: true }]);
  });

  // Falla si una pantalla ignora en la URL a un creador desactivado: mostraría los videos de todos bajo un enlace que pide uno.
  it("un creador desactivado se filtra igual en Tablero, Edición y Grabaciones, y uno ajeno se ignora", async () => {
    await db.update(creadores).set({ activo: false }).where(eq(creadores.id, ana));
    for (const cargar of [cargarTablero, cargarEdicion, cargarGrabaciones]) {
      expect(await cargar(db, { userId: media, rol: "media", pedido: { creador: ana }, hoy: HOY })).toMatchObject({ creadorId: ana });
      expect(await cargar(db, { userId: acotado, rol: "media", pedido: { creador: ajeno }, hoy: HOY })).toMatchObject({ creadorId: null });
    }
  });

  // Falla si un programa sin creadores se ignora: saldrían los videos de todos bajo un enlace que pide uno.
  it("con un programa solo salen sus videos, aunque no tenga ninguno", async () => {
    await pieza({ crudoUrl: CRUDO });
    expect(await totales({ programa: "programa-sin-creadores" })).toMatchObject({ grabado: 0 });
  });

  // Falla si un enlace viejo de Piezas deja de filtrar: el cierre del mes abriría otro número.
  it("los filtros de los enlaces viejos siguen valiendo", async () => {
    await db.insert(guiones).values({ creadorId: ana, titulo: "Sin grabar", texto: "t", origen: "cockpit" });
    await pieza({ publicadaEn: medianocheDeBogota("2026-08-10"), fechaPublicacion: "2026-08-10" });
    await pieza({ publicadaEn: instante, fechaPublicacion: "2026-10-28" });
    expect(await totales({ mes: "2026-08", estado: "publicado" })).toEqual({ publicado: 1 });
    expect(await totales({ mes: "2026-08" })).toMatchObject({ guionado: 0, publicado: 1 });
  });

  // Falla si al bajar por Guionado se repite o se salta un video donde se juntan piezas y guiones, o si la segunda página trae los
  // de un creador que quien pregunta no ve. Todos nacen en el mismo instante: el orden tiene que desempatar solo.
  it("la segunda página sigue donde quedó la primera y respeta el alcance", async () => {
    const createdAt = instante;
    const deAna = [
      ...await Promise.all(Array.from({ length: 20 }, () => pieza({ createdAt }))),
      ...await db.insert(guiones).values(Array.from({ length: 25 }, (_, i) => ({ creadorId: ana, titulo: `Guion ${i}`, texto: "t", origen: "cockpit" as const, createdAt }))).returning(),
    ].map(({ id }) => id);
    await pieza({ creadorId: ajeno, createdAt });
    await db.insert(guiones).values({ creadorId: ajeno, titulo: "De otro", texto: "t", origen: "cockpit", createdAt });

    const [guionado] = (await tablero({}, acotado)).columnas;
    expect(guionado.cantidad).toBe(45);
    const mas = (offset: number, pedido = {}) => masDelTablero(db, { userId: acotado, rol: "media", pedido, hoy: HOY, columna: "guionado", offset });
    const segunda = await mas(guionado.tarjetas.length);
    expect(segunda).toMatchObject({ siguienteOffset: 45, hayMas: false });
    const vistos = [...guionado.tarjetas, ...segunda.tarjetas].map(({ id }) => id);
    expect(vistos).toHaveLength(45);
    expect(new Set(vistos)).toEqual(new Set(deAna));
    expect((await mas(0, { creador: ajeno })).tarjetas.every(({ creadorId }) => creadorId === ana)).toBe(true);
  });
});

describe("el panel de una pieza", () => {
  // Falla si el id de la URL abre lo que no se ve: cualquiera con el enlace leería el guion de otro programa.
  it("solo abre una pieza viva de un creador que ve", async () => {
    const abrir = (piezaId: string, userId = acotado) => cargarPieza(db, { userId, rol: "media", piezaId, hoy: HOY });
    const { id: suya } = await pieza();
    const { id: deOtro } = await pieza({ creadorId: ajeno });
    const { id: anulada } = await pieza({ anuladoEn: instante, motivoAnulacion: "x" });
    expect((await abrir(suya))?.pieza.id).toBe(suya);
    expect(await abrir(deOtro)).toBeNull();
    expect((await abrir(deOtro, media))?.pieza.id).toBe(deOtro);
    expect(await abrir(anulada)).toBeNull();
    expect(await abrir("no-es-un-id")).toBeNull();
  });
});
