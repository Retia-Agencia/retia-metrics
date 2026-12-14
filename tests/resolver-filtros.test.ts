import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deals, leads, miembrosPrograma, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { resolverCatalogo, resolverCloserDelHub, resolverCohorte, resolverDueno, resolverDuenos } from "@/lib/queries/resolver-filtros";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let nicolasA: string;
let cohorteId: string;

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
beforeEach(async () => {
  await vaciar();
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "resolver", nombre: "Resolver" }).returning();
  programId = programa.id;
  const [a, b, cesar] = await db.insert(users).values([
    { email: "nico-a@retia.test", nombre: "Nicolás Pérez", rol: "closer", closerId: "nico-a" },
    { email: "nico-b@retia.test", nombre: "Nicolás Rojas", rol: "closer", closerId: "nico-b" },
    { email: "cesar@retia.test", nombre: "César Núñez", rol: "closer", closerId: "cesar" },
  ]).returning();
  nicolasA = a.id;
  await db.insert(miembrosPrograma).values([a, b, cesar].map((usuario) => ({ userId: usuario.id, programId })));
  const [cohorte] = await insertarCiclosDePrueba(db, { programId, codigo: "NOV-26", metaCupos: 10, fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01" });
  cohorteId = cohorte.id;
  const [lead] = await db.insert(leads).values({ programId, emailNormalizado: "dueno@retia.test", fechaPrimeraAplicacion: new Date("2026-11-01T12:00:00-05:00") }).returning();
  await db.insert(deals).values({ programId, leadId: lead.id, ownerUserId: a.id, cohortId: cohorte.id, etapa: "agendado" });
});
afterAll(async () => cerrar());

describe("resolución de filtros semánticos", () => {
  it("resuelve dueño por id, nombre exacto sin tildes y coincidencia única", async () => {
    expect((await resolverDueno(db, programId, "Resolver", nicolasA)).id).toBe(nicolasA);
    expect((await resolverDueno(db, programId, "Resolver", "cesar nunez")).nombre).toBe("César Núñez");
    expect((await resolverDueno(db, programId, "Resolver", "Rojas")).nombre).toBe("Nicolás Rojas");
  });

  it("un nombre inexistente o ambiguo falla con opciones e ids, nunca como cero filas", async () => {
    await expect(resolverDueno(db, programId, "Resolver", "Nadie")).rejects.toThrow(/en Resolver.*Opciones:.*Nicolás/);
    await expect(resolverDueno(db, programId, "Resolver", "Nicolás")).rejects.toThrow(new RegExp(`ambiguo:.*${nicolasA}.*Usa el id`));
  });

  it("resuelve cohorte por código o id y todas quita el filtro", async () => {
    expect((await resolverCohorte(db, programId, "Resolver", "nov-26")).id).toBe(cohorteId);
    expect((await resolverCohorte(db, programId, "Resolver", cohorteId)).id).toBe(cohorteId);
    expect((await resolverCohorte(db, programId, "Resolver", "todas")).id).toBeNull();
    // Falla si el MCP ignora la segunda cohorte de «NOV-26, DIC-26» y responde por una sola sin decirlo.
    const [otra] = await insertarCiclosDePrueba(db, { programId, codigo: "DIC-26", metaCupos: 10, fechaInicioVentas: "2026-12-01", fechaCierreVentas: "2026-12-30", fechaInicioClases: "2027-01-10" });
    expect(await resolverCohorte(db, programId, "Resolver", "nov-26, DIC-26")).toMatchObject({ id: `${cohorteId},${otra.id}`, nombre: "NOV-26 + DIC-26" });
    await expect(resolverCohorte(db, programId, "Resolver", "nov-26, ENE-27")).rejects.toThrow(/Opciones:/);
  });

  it("quien no ve el selector de closer recibe el error sin nombres de opciones ni de candidatos", async () => {
    const opciones = [{ id: "a", label: "Gerente Uno" }, { id: "b", label: "Gerente Dos" }];
    await expect(resolverCloserDelHub(db, programId, "Resolver", "zzz", opciones, true)).rejects.toThrow(/Opciones:.*Gerente Uno/);
    const sinLista = await resolverCloserDelHub(db, programId, "Resolver", "zzz", opciones, false).catch((e: Error) => e.message);
    expect(sinLista).toMatch(/no existe en Resolver/);
    expect(sinLista).not.toMatch(/Gerente/);
    // Un ambiguo tampoco filtra los candidatos.
    const ambiguo = await resolverCloserDelHub(db, programId, "Resolver", "Gerente", opciones, false).catch((e: Error) => e.message);
    expect(ambiguo).not.toMatch(/Gerente (Uno|Dos)/);
    // Con un nombre que sí casa, el resultado es el mismo para los dos.
    expect((await resolverCloserDelHub(db, programId, "Resolver", "Gerente Uno", opciones, false)).id).toBe("a");
  });

  it("un catálogo enorme falla con nombres sin repetir y un conteo, no con miles de líneas", async () => {
    const opciones = Array.from({ length: 500 }, (_, i) => ({ id: `id-${i}`, nombre: `Objeto ${i % 100}` }));
    const mensaje = await Promise.resolve().then(() => resolverCatalogo("zzz", opciones, "objeto_de_pauta", "Resolver", "objeto_de_pauta")).then(() => "", (e: Error) => e.message);
    expect(mensaje).toMatch(/y 70 más/);
    expect(mensaje.match(/Objeto 7\b/g)).toHaveLength(1);
    expect(mensaje.length).toBeLessThan(700);
  });

  it("varios dueños leen las opciones una vez, no una por valor", async () => {
    const lecturas = vi.spyOn(db, "selectDistinct");
    await resolverDuenos(db, programId, "Resolver", ["cesar"], "dueno");
    const conUno = lecturas.mock.calls.length;
    lecturas.mockClear();
    const resueltos = await resolverDuenos(db, programId, "Resolver", ["cesar", "Rojas", nicolasA, "cesar nunez"], "dueno");
    expect(lecturas.mock.calls.length).toBe(conUno);
    expect(resueltos.map((r) => r.nombre)).toEqual(["César Núñez", "Nicolás Rojas", "Nicolás Pérez", "César Núñez"]);
    lecturas.mockRestore();
  });
});
