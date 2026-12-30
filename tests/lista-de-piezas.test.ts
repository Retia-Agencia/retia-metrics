import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { creadores, grabaciones, guiones, piezas, programs, tiposPieza, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ESTADOS_DE_PIEZA, estaAtrasada, estadoDePieza } from "@/lib/media/estado-de-pieza";
import { carpetasDeMedia, filtroDePiezasDesdeUrl, hayFiltroActivo, piezasDeMedia, PIEZAS_POR_PAGINA } from "@/lib/media/lista-de-piezas";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { piezaEnRedes } from "./helpers/pieza-en-redes";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * Ticket 321: la lista de piezas filtra, ordena y pagina en SQL. Lo que un bug aqui hace no es
 * fallar: es mostrar una pieza de otro programa o contar mal. El estado se decide en dos
 * lugares (la insignia y el filtro) y los dos tienen que dar lo mismo. Las carpetas (333) cuentan sobre las mismas filas.
 */
let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let creadorA: string;
let creadorB: string;
let ajeno: string;
let tipoReel: string;
let tipoHistoria: string;
const HOY = "2026-10-29";

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => {
  await cerrar();
});

let n = 0;
function pieza(o: Partial<typeof piezas.$inferInsert> & { creadorId: string }, redes?: string[]) {
  n += 1;
  return piezaEnRedes(db, { nombre: `Pieza ${n}`, tipoId: tipoReel, codigo: `cod${String(n).padStart(5, "0")}`, fechaPublicacion: "2026-11-05", ...o }, redes);
}

beforeEach(async () => {
  await vaciar();
  const [pa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "a", nombre: "A" }).returning();
  const [pb] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "b", nombre: "B" }).returning();
  const [r, h] = await db.insert(tiposPieza).values([
    { nombre: "Reel", parteUtm: "reel", clase: "se_edita" },
    { nombre: "Historia", parteUtm: "historia", clase: "se_edita" },
  ]).returning();
  tipoReel = r.id;
  tipoHistoria = h.id;
  const [a, b, x] = await db
    .insert(creadores)
    .values([
      { nombre: "Ana", slug: "ana", programId: pa.id },
      { nombre: "Beto", slug: "beto", programId: pa.id },
      { nombre: "Ajeno", slug: "ajeno", programId: pb.id },
    ])
    .returning();
  creadorA = a.id;
  creadorB = b.id;
  ajeno = x.id;
}, 60_000);

describe("filtro desde la URL", () => {
  it("valida contra listas blancas: un valor raro vuelve al default", () => {
    const f = filtroDePiezasDesdeUrl({ estado: "inventado", creador: "no-es-uuid", red: "myspace", orden: "drop table", q: "  hola  " });
    expect(f).toMatchObject({ estado: null, creadorId: null, tipoId: null, red: null, q: "hola", orden: "creada:desc" });
    const raro = filtroDePiezasDesdeUrl({ alerta: "otra", mes: "2026-13", grabacion: "x" });
    expect(raro).toMatchObject({ atrasada: false, mes: null, grabacion: null });
    expect(hayFiltroActivo(raro)).toBe(false);
    expect(hayFiltroActivo(f)).toBe(true);
    expect(hayFiltroActivo(filtroDePiezasDesdeUrl({}))).toBe(false);
  });
});

describe("la lista de piezas", () => {
  it("el estado y la alerta del filtro coinciden con los de la insignia para cada pieza", async () => {
    const [{ id: userId }] = await db.insert(users).values({ email: "e@retia.test", rol: "media", nombre: "E" }).returning();
    const crudo = { crudoUrl: "https://example.com/crudo" };
    const enviada = { ...crudo, enviadaEn: new Date(), enviadaPor: userId, editorId: userId };
    const editada = { ...enviada, editadaEn: new Date(), editadoUrl: "https://example.com/editado" };
    await pieza({ creadorId: creadorA, nombre: "sin hechos" });
    await pieza({ creadorId: creadorA, nombre: "sin fecha", fechaPublicacion: null });
    await pieza({ creadorId: creadorA, nombre: "hoy", fechaPublicacion: HOY });
    await pieza({ creadorId: creadorA, nombre: "vieja", fechaPublicacion: "2026-10-01" });
    await pieza({ creadorId: creadorA, ...crudo });
    await pieza({ creadorId: creadorA, ...enviada });
    await pieza({ creadorId: creadorA, ...editada });
    await pieza({ creadorId: creadorA, ...editada, aprobadaEn: new Date(), aprobadaPor: userId });
    await pieza({ creadorId: creadorA, fechaPublicacion: "2026-10-01", publicadaEn: new Date() });
    const todas = await piezasDeMedia(db, [creadorA], filtroDePiezasDesdeUrl({}), HOY, 1);
    expect(todas.total).toBe(9);
    for (const estado of ESTADOS_DE_PIEZA) {
      const r = await piezasDeMedia(db, [creadorA], filtroDePiezasDesdeUrl({ estado }), HOY, 1);
      expect(r.total).toBe(1);
      expect(r.filas.every((p) => estadoDePieza(p) === estado)).toBe(true);
    }
    expect(todas.filas.filter((p) => estadoDePieza(p) === null)).toHaveLength(4);
    const atrasadas = await piezasDeMedia(db, [creadorA], filtroDePiezasDesdeUrl({ alerta: "atrasada" }), HOY, 1);
    expect(atrasadas.filas.map((p) => p.nombre)).toEqual(["vieja"]);
    expect(todas.filas.filter((p) => estaAtrasada(p, HOY)).map((p) => p.nombre)).toEqual(["vieja"]);
    expect((await piezasDeMedia(db, [creadorA], filtroDePiezasDesdeUrl({ mes: "2026-10" }), HOY, 1)).total).toBe(3);
  });

  it("las carpetas no cuentan piezas ajenas, anuladas ni permanentes, y agrupan por grabación", async () => {
    const [g] = await db.insert(grabaciones).values({ creadorId: creadorA, fecha: "2026-10-20" }).returning();
    const [guion] = await db.insert(guiones).values({ creadorId: creadorA, titulo: "G", texto: "t", origen: "cockpit", grabacionId: g.id }).returning();
    await pieza({ creadorId: creadorA, guionId: guion.id, fechaPublicacion: "2026-10-01" });
    await pieza({ creadorId: creadorA, guionId: guion.id, publicadaEn: new Date() });
    await pieza({ creadorId: creadorA });
    await pieza({ creadorId: creadorA, anuladoEn: new Date(), motivoAnulacion: "x" });
    await pieza({ creadorId: creadorA, permanente: true, fechaPublicacion: null });
    await pieza({ creadorId: ajeno });
    const lista = [{ id: creadorA, nombre: "Ana" }, { id: creadorB, nombre: "Beto" }];
    const carpetas = (q: Record<string, string>) => carpetasDeMedia(db, lista, filtroDePiezasDesdeUrl(q), HOY);

    expect(await carpetas({})).toEqual([{ id: creadorA, creador: "Ana", fecha: null, total: 3, publicadas: 1, atrasadas: 1 }]);
    expect(await carpetas({ creador: creadorA })).toEqual([
      { id: g.id, creador: null, fecha: "2026-10-20", total: 2, publicadas: 1, atrasadas: 1 },
      { id: "sin", creador: null, fecha: null, total: 1, publicadas: 0, atrasadas: 0 },
    ]);
    // Con otro filtro, o sin ninguna grabación, va la lista.
    expect(await carpetas({ red: "instagram" })).toBeNull();
    await pieza({ creadorId: creadorB });
    expect(await carpetas({ creador: creadorB })).toBeNull();
    expect((await piezasDeMedia(db, [creadorA], filtroDePiezasDesdeUrl({ grabacion: g.id }), HOY, 1)).total).toBe(2);
    expect((await piezasDeMedia(db, [creadorA], filtroDePiezasDesdeUrl({ grabacion: "sin" }), HOY, 1)).total).toBe(1);
  });

  // Falla si la marca de compartido mira la propia pieza o una anulada: la ficha avisaría que cambia otra que no existe.
  it("el guion es compartido solo si otra pieza vigente lo usa", async () => {
    const [guion] = await db.insert(guiones).values({ creadorId: creadorA, titulo: "G", texto: "t", origen: "cockpit" }).returning();
    await pieza({ creadorId: creadorA, guionId: guion.id });
    await pieza({ creadorId: creadorA, guionId: guion.id, anuladoEn: new Date(), motivoAnulacion: "x" });
    const leer = async () => (await piezasDeMedia(db, [creadorA], filtroDePiezasDesdeUrl({}), HOY, 1)).filas.map((p) => p.guion);
    expect(await leer()).toEqual([{ texto: "t", origen: "cockpit", compartido: false }]);
    await pieza({ creadorId: creadorA, guionId: guion.id });
    expect((await leer()).map((g) => g?.compartido)).toEqual([true, true]);
  });

  it("el programa es frontera: ignora piezas de creadores fuera de la lista y un creador ajeno en la URL", async () => {
    await pieza({ creadorId: creadorA });
    await pieza({ creadorId: ajeno });
    const sinFiltro = await piezasDeMedia(db, [creadorA, creadorB], filtroDePiezasDesdeUrl({}), HOY, 1);
    expect(sinFiltro.total).toBe(1);
    const forzado = await piezasDeMedia(db, [creadorA, creadorB], filtroDePiezasDesdeUrl({ creador: ajeno }), HOY, 1);
    expect(forzado.total).toBe(1);
    expect((await piezasDeMedia(db, [], filtroDePiezasDesdeUrl({}), HOY, 1)).total).toBe(0);
  });

  it("no cuenta las anuladas", async () => {
    await pieza({ creadorId: creadorA });
    await pieza({ creadorId: creadorA, anuladoEn: new Date(), motivoAnulacion: "x" });
    expect((await piezasDeMedia(db, [creadorA], filtroDePiezasDesdeUrl({}), HOY, 1)).total).toBe(1);
  });

  it("filtra por creador, tipo, red y texto (literal: % no es comodin)", async () => {
    await pieza({ creadorId: creadorA, nombre: "Objeción del precio", tipoId: tipoHistoria }, ["tiktok"]);
    await pieza({ creadorId: creadorB, nombre: "100% real" });
    await pieza({ creadorId: creadorB, nombre: "Otra" });
    const cuenta = async (q: Record<string, string>) => (await piezasDeMedia(db, [creadorA, creadorB], filtroDePiezasDesdeUrl(q), HOY, 1)).total;
    expect(await cuenta({ creador: creadorB })).toBe(2);
    expect(await cuenta({ tipo: tipoHistoria })).toBe(1);
    expect(await cuenta({ red: "tiktok" })).toBe(1);
    expect(await cuenta({ q: "precio" })).toBe(1);
    expect(await cuenta({ q: "beto" })).toBe(2); // por nombre del creador
    expect(await cuenta({ q: "%" })).toBe(1); // solo "100% real"
    expect(await cuenta({ q: "_" })).toBe(0);
  });

  // Falla si las redes se unen a la pieza: una de dos redes saldría dos veces y el total, la página y la carpeta contarían de más.
  it("una pieza en dos redes es una fila y vale una, y sale al filtrar por cualquiera de las dos", async () => {
    const { id } = await pieza({ creadorId: creadorA }, ["tiktok", "instagram"]);
    await pieza({ creadorId: creadorA }, ["linkedin"]);
    const cargar = (q: Record<string, string>) => piezasDeMedia(db, [creadorA], filtroDePiezasDesdeUrl(q), HOY, 1);
    const todas = await cargar({});
    expect([todas.total, todas.filas.length]).toEqual([2, 2]);
    expect(todas.filas.find((fila) => fila.id === id)?.redes).toEqual([{ red: "instagram", publicadaUrl: null }, { red: "tiktok", publicadaUrl: null }]);
    for (const red of ["instagram", "tiktok"]) expect(await cargar({ red })).toMatchObject({ total: 1, filas: [{ id }] });
    expect(await carpetasDeMedia(db, [{ id: creadorA, nombre: "Ana" }, { id: creadorB, nombre: "Beto" }], filtroDePiezasDesdeUrl({}), HOY)).toMatchObject([{ total: 2 }]);
  });

  it("ordena por creador, nombre y fecha (las sin fecha al final)", async () => {
    await pieza({ creadorId: creadorB, nombre: "B pieza", fechaPublicacion: "2026-11-01" });
    await pieza({ creadorId: creadorA, nombre: "Z pieza", fechaPublicacion: "2026-11-09" });
    await pieza({ creadorId: creadorA, nombre: "M pieza", fechaPublicacion: null });
    const nombres = async (orden: string) => (await piezasDeMedia(db, [creadorA, creadorB], filtroDePiezasDesdeUrl({ orden }), HOY, 1)).filas.map((p) => p.nombre);
    expect(await nombres("nombre:asc")).toEqual(["B pieza", "M pieza", "Z pieza"]);
    expect(await nombres("fecha:asc")).toEqual(["B pieza", "Z pieza", "M pieza"]);
    expect(await nombres("fecha:desc")).toEqual(["Z pieza", "B pieza", "M pieza"]);
    expect((await nombres("creador:desc"))[0]).toBe("B pieza");
    expect((await nombres("creador:asc"))[2]).toBe("B pieza");
  });

  it("pagina: el total no depende de la pagina y una pagina fuera de rango cae en la ultima", async () => {
    for (let i = 0; i < PIEZAS_POR_PAGINA + 3; i++) await pieza({ creadorId: creadorA });
    const f = filtroDePiezasDesdeUrl({});
    const p1 = await piezasDeMedia(db, [creadorA], f, HOY, 1);
    const p2 = await piezasDeMedia(db, [creadorA], f, HOY, 2);
    const p9 = await piezasDeMedia(db, [creadorA], f, HOY, 9);
    expect([p1.total, p2.total, p1.paginas]).toEqual([PIEZAS_POR_PAGINA + 3, PIEZAS_POR_PAGINA + 3, 2]);
    expect(p1.filas).toHaveLength(PIEZAS_POR_PAGINA);
    expect(p2.filas).toHaveLength(3);
    expect(p9.pagina).toBe(2);
    expect(new Set([...p1.filas, ...p2.filas].map((p) => p.id)).size).toBe(PIEZAS_POR_PAGINA + 3);
  });
});
