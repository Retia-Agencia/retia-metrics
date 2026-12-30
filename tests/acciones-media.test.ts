import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { changeLog, creadores, piezas, programs, sources, tiposPieza, usuariosProgramasAlcance, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * Tickets 316 y 317: las server actions de media se muerden forjando la peticion. La barrera de
 * rol y el alcance son de servidor; el programa de una pieza sale de su creador y el actor, de la
 * sesion, nunca del input. `auth` esta mockeado y la base PGlite se inyecta.
 */
const auth = vi.fn();
vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
let db: Db;
vi.mock("@/lib/db", () => ({
  get db() {
    return db;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programA: string;
let programB: string;
let ids: Record<"media" | "acotado" | "closer" | "paid", string>;

const sesion = (rol: string, id: string) => ({ user: { id, email: `${rol}@retia.co`, rol, closerId: null } });

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => cerrar());

beforeEach(async () => {
  await vaciar();
  auth.mockReset();
  const [a] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "a", nombre: "A" }).returning();
  const [b] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "b", nombre: "B" }).returning();
  programA = a.id;
  programB = b.id;
  const [m, ac, c, p] = await db
    .insert(users)
    .values([
      { email: "media@retia.co", rol: "media", nombre: "Media" },
      { email: "acotado@retia.co", rol: "media", nombre: "Acotado" },
      { email: "closer@retia.co", rol: "closer", nombre: "Closer" },
      { email: "paid@retia.co", rol: "paid_trafficker", nombre: "Paid" },
    ])
    .returning();
  ids = { media: m.id, acotado: ac.id, closer: c.id, paid: p.id };
  await db.insert(usuariosProgramasAlcance).values({ userId: ac.id, programId: programB });
});

async function acciones() {
  return import("@/app/(app)/media/acciones");
}
const crearReel = async () => (await import("@/app/(app)/media/parrilla/acciones")).crearTipoAccion({ nombre: "Reel", clase: "se_edita" });

describe("las acciones de media", () => {
  it("un closer y un paid trafficker reciben ok:false y la base no se mueve", async () => {
    const a = await acciones();
    for (const [rol, id] of [["closer", ids.closer], ["paid_trafficker", ids.paid]] as const) {
      auth.mockResolvedValue(sesion(rol, id));
      const r1 = await a.crearCreadorAccion({ nombre: "X", slug: "x", programId: programA });
      const r2 = await crearReel();
      expect(r1.ok).toBe(false);
      expect(r2.ok).toBe(false);
    }
    expect(await db.select().from(creadores)).toEqual([]);
    expect(await db.select().from(changeLog)).toEqual([]);
  });

  // Falla si la misma persona queda dos veces por una tilde o una mayúscula, o si corregirla le cambia el slug que ya viaja en sus links.
  it("el slug sale del nombre, un nombre repetido no entra y corregir al creador lo conserva", async () => {
    const a = await acciones();
    auth.mockResolvedValue(sesion("media", ids.media));
    expect(await a.crearCreadorAccion({ nombre: "Milena Morales", programId: programA })).toEqual({ ok: true });
    expect((await a.crearCreadorAccion({ nombre: "milena  MORALES", programId: programB })).ok).toBe(false);
    expect(await a.crearCreadorAccion({ nombre: "Ñandú Álvarez", programId: programA })).toEqual({ ok: true });
    const slugs = (await db.select({ slug: creadores.slug }).from(creadores)).map((c) => c.slug).sort();
    expect(slugs).toEqual(["milena-morales", "nandu-alvarez"]);
    const [milena] = await db.select().from(creadores).where(eq(creadores.slug, "milena-morales"));
    await db.update(creadores).set({ cuentas: { instagram: "@milena" } }).where(eq(creadores.id, milena.id));
    expect((await a.editarCreadorAccion(milena.id, { nombre: "Nandu Alvarez", programId: programA })).ok).toBe(false);
    expect(await a.editarCreadorAccion(milena.id, { nombre: "Milena M.", programId: programB })).toEqual({ ok: true });
    expect(await a.activarCreadorAccion(milena.id, false)).toEqual({ ok: true });
    const [despues] = await db.select().from(creadores).where(eq(creadores.id, milena.id));
    expect(despues).toMatchObject({ nombre: "Milena M.", slug: "milena-morales", cuentas: { instagram: "@milena" }, programId: programB, activo: false });
    expect((await a.crearCreadorAccion({ nombre: "!!!", programId: programA })).ok).toBe(false);
  });

  it("media crea creador, tipo y pieza; el programa sale del creador aunque el input traiga otro", async () => {
    const a = await acciones();
    auth.mockResolvedValue(sesion("media", ids.media));
    expect(await a.crearCreadorAccion({ nombre: "Ana", slug: "ana", programId: programA })).toEqual({ ok: true });
    expect(await crearReel()).toMatchObject({ ok: true });
    const [creador] = await db.select().from(creadores);
    const [tipo] = await db.select({ id: (await import("@/lib/db/schema")).tiposPieza.id }).from((await import("@/lib/db/schema")).tiposPieza);
    const forjado = { nombre: "Forjada", creadorId: creador.id, tipoId: tipo.id, redes: ["instagram"], fechaPublicacion: "2026-10-30", programId: programB, creadaPor: ids.closer } as never;
    const r = await a.crearPiezaAccion(forjado);
    expect(r.ok).toBe(true);
    // El programa de prueba no tiene fuente principal: la pieza se crea y el porque del link vuelve en el resultado.
    expect(r.ok && r.links === undefined && typeof r.sinLink === "string").toBe(true);
    const [pieza] = await db.select().from(piezas);
    expect(pieza.programId).toBe(programA);
    expect(pieza.creadaPor).toBe(ids.media);
  });

  it("media acotado a B no toca nada de A ni de un creador sin programa", async () => {
    const a = await acciones();
    auth.mockResolvedValue(sesion("media", ids.media));
    await a.crearCreadorAccion({ nombre: "Ana", slug: "ana", programId: programA });
    await crearReel();
    const [creador] = await db.select().from(creadores);
    const [{ id: tipoId }] = await db.select({ id: (await import("@/lib/db/schema")).tiposPieza.id }).from((await import("@/lib/db/schema")).tiposPieza);

    auth.mockResolvedValue(sesion("media", ids.acotado));
    const r = await a.crearPiezaAccion({ nombre: "Reel de prueba", creadorId: creador.id, tipoId, redes: ["instagram"], fechaPublicacion: "2026-10-30" });
    expect(r.ok).toBe(false);
    expect((await a.crearCreadorAccion({ nombre: "S", slug: "s" })).ok).toBe(false);
    expect(await db.select().from(piezas).where(eq(piezas.creadorId, creador.id))).toEqual([]);
  });

  it("al crear una pieza vuelve su link con el UTM del builder; un creador sin programa no tiene link (porque claro)", async () => {
    const a = await acciones();
    auth.mockResolvedValue(sesion("media", ids.media));
    await db.insert(sources).values({
      programId: programA,
      nombre: "Form",
      tipo: "google_sheet",
      principal: true,
      urlPublica: "https://form.example.com/f",
    } as never);
    await a.crearCreadorAccion({ nombre: "Ana", slug: "ana", programId: programA });
    await a.crearCreadorAccion({ nombre: "Sol", slug: "sol" });
    await crearReel();
    const [{ id: tipoId }] = await db.select({ id: tiposPieza.id }).from(tiposPieza);
    const todos = await db.select().from(creadores);
    const ana = todos.find((c) => c.slug === "ana")!;
    const sol = todos.find((c) => c.slug === "sol")!;

    const conLink = await a.crearPiezaAccion({ nombre: "Reel de prueba", creadorId: ana.id, tipoId, redes: ["instagram"], fechaPublicacion: "2026-10-30" });
    const [link] = (conLink.ok && conLink.links) || [];
    const url = new URL(link.url);
    const [pieza] = await db.select().from(piezas).where(eq(piezas.creadorId, ana.id));
    expect(url.searchParams.get("utm_source")).toBe("instagram");
    expect(url.searchParams.get("utm_medium")).toBe("contenido");
    expect(url.searchParams.get("utm_content")).toBe(pieza.codigo);

    const sinLink = await a.crearPiezaAccion({ nombre: "Reel de prueba", creadorId: sol.id, tipoId, redes: ["instagram"], fechaPublicacion: "2026-10-30" });
    expect(sinLink.ok && sinLink.links).toBeFalsy();
    expect(sinLink.ok && sinLink.sinLink).toMatch(/no tiene programa/);
  });

});
