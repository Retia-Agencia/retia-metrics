import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { changeLog, deals, leads, miembrosPrograma, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { alcanceDeDealsDeRol } from "@/lib/auth/alcance-deals";
import { escribeEnLaPersona } from "@/lib/auth/roles";
import { fijarCedula } from "@/lib/leads/fijar-cedula";
import { normalizarCedula } from "@/lib/leads/cedula";
import { leadsQueCasan } from "@/lib/queries/busqueda-de-leads";
import { leadsDelPrograma } from "@/lib/queries/leads";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

/**
 * Ticket 517: la cédula del lead. Un test por comportamiento, cada uno con el bug que atrapa.
 */

describe("escribeEnLaPersona", () => {
  // Bug que atrapa: decidir por la bandera y no por el rol le quitaba la cédula de los students ajenos
  // al customer success que además opera como closer (ADR 0149), y se la daba a un closer en deals ajenos.
  it("el customer success que opera como closer sigue escribiendo en students ajenos; el closer no", () => {
    const ajeno = { trabajaUnDealDelLead: false, membresiaActiva: true };
    expect(escribeEnLaPersona({ rol: "customer_success", operaComoCloser: true }, ajeno)).toBe(true);
    expect(escribeEnLaPersona({ rol: "closer", operaComoCloser: false }, ajeno)).toBe(false);
  });
});

describe("normalizarCedula", () => {
  it("quita espacios, puntos y guiones y sube las letras: dos escrituras de la misma cédula son una", () => {
    // Bug: guardar "1.020.304.050" y "1020304050" como cédulas distintas hace que la búsqueda
    // por puntos no encuentre lo guardado sin ellos.
    expect(normalizarCedula(" 1.020.304-050 ")).toBe("1020304050");
    expect(normalizarCedula("ab 123-456")).toBe("AB123456");
    expect(normalizarCedula(" . - ")).toBe("");
  });
});

describe("fijarCedula", () => {
  let db: Db;
  let cerrar: () => Promise<void>;
  let vaciar: () => Promise<void>;
  let programId: string;
  let leadId: string;
  let closerDueno: string;
  let closerAjeno: string;
  let csConMembresia: string;
  let csSinMembresia: string;
  let gerente: string;

  beforeAll(async () => {
    ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  });
  afterAll(async () => {
    await cerrar();
  });

  beforeEach(async () => {
    await vaciar();
    const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "p", nombre: "P" }).returning();
    programId = p.id;
    const crear = async (email: string, rol: "closer" | "customer_success" | "gerente", conMembresia: boolean) => {
      const [u] = await db.insert(users).values({ email, rol }).returning();
      if (conMembresia) await db.insert(miembrosPrograma).values({ userId: u.id, programId });
      return u.id;
    };
    closerDueno = await crear("dueno@retiagrowth.com", "closer", true);
    closerAjeno = await crear("ajeno@retiagrowth.com", "closer", true);
    csConMembresia = await crear("cs@retiagrowth.com", "customer_success", true);
    csSinMembresia = await crear("cs-fuera@retiagrowth.com", "customer_success", false);
    gerente = await crear("gerente@retiagrowth.com", "gerente", false);
    const [l] = await db
      .insert(leads)
      .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "ana@correo.co", nombre: "Ana" })
      .returning();
    leadId = l.id;
    await db.insert(deals).values({ leadId, programId, etapa: "ganado_parcial", ownerUserId: closerDueno });
  });

  const como = (userId: string, rol: "closer" | "customer_success" | "gerente") => ({ userId, rol, operaComoCloser: false });
  const cedulaGuardada = async () => (await db.select({ c: leads.cedula }).from(leads).where(eq(leads.id, leadId)))[0].c;

  it("el closer dueño y el customer success con membresía escriben; el closer ajeno y el customer success sin membresía no", async () => {
    // Bug: abrir la escritura a cualquier rol que ve la ficha, o dejarla solo a quien trabaja el deal
    // (Juanjo, customer success, es quien más la necesita).
    await fijarCedula(db, como(closerDueno, "closer"), { leadId, cedula: "100200300" });
    expect(await cedulaGuardada()).toBe("100200300");
    await fijarCedula(db, como(csConMembresia, "customer_success"), { leadId, cedula: "1.020.304.050" });
    expect(await cedulaGuardada()).toBe("1020304050");
    await fijarCedula(db, como(gerente, "gerente"), { leadId, cedula: "9999" });
    expect(await cedulaGuardada()).toBe("9999");

    await expect(fijarCedula(db, como(closerAjeno, "closer"), { leadId, cedula: "1" })).rejects.toMatchObject({ status: 403 });
    // Fuera de su alcance el lead no existe (ADR 0048): 404, no 403.
    await expect(fijarCedula(db, como(csSinMembresia, "customer_success"), { leadId, cedula: "1" })).rejects.toMatchObject({ status: 404 });
    expect(await cedulaGuardada()).toBe("9999");
  });

  it("deja rastro en change_log con el actor, el valor anterior y el nuevo; vaciar la borra; repetir el mismo valor no escribe", async () => {
    // Bug: escribir la cédula sin bitácora (nadie sabría quién la cambió) o llenar la bitácora de no-cambios.
    await fijarCedula(db, como(closerDueno, "closer"), { leadId, cedula: "123456" });
    await fijarCedula(db, como(closerDueno, "closer"), { leadId, cedula: "123.456" });
    await fijarCedula(db, como(csConMembresia, "customer_success"), { leadId, cedula: "  " });
    expect(await cedulaGuardada()).toBeNull();
    const rastro = await db
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.tabla, "leads"), eq(changeLog.registroId, leadId), eq(changeLog.campo, "cedula")))
      .orderBy(changeLog.detectadoEn);
    expect(rastro.map((r) => [r.valorAnterior, r.valorNuevo, r.userId])).toEqual([
      [null, "123456", closerDueno],
      ["123456", null, csConMembresia],
    ]);
  });

  it("el buscador encuentra la cédula escrita con puntos aunque se guardó sin ellos, y solo dentro del programa", async () => {
    // Bug: buscar "1.020.304.050" sin resultados porque se compara el texto crudo con el normalizado.
    await fijarCedula(db, como(closerDueno, "closer"), { leadId, cedula: "1020304050" });
    const [otro] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "q", nombre: "Q" }).returning();
    await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: otro.id, emailNormalizado: "otra@correo.co", cedula: "1020304050" });
    expect(await leadsQueCasan(db, programId, "1.020.304.050", { porCedula: true })).toEqual(new Set([leadId]));
    expect(await leadsQueCasan(db, programId, "020304", { porCedula: true })).toEqual(new Set([leadId]));
    expect(await leadsQueCasan(db, programId, "9.999.999", { porCedula: true })).toEqual(new Set());
    // Falla si quien no ve la cédula (`veCedula`) la confirma o la arma por partes buscándola.
    expect(alcanceDeDealsDeRol("consulta", gerente)).toEqual({ tipo: "todos", sinCedula: true });
    for (const q of ["1.020.304.050", "020304"]) expect((await leadsDelPrograma(db, programId, { q, sinCedula: true })).total).toBe(0);
  });
});
