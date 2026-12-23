import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { calls, changeLog, deals, leadContactos, leads, miembrosPrograma, programs, sources, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { EntradaEnvio } from "@/lib/ingesta/envio";
import { ingerirEntradas } from "@/lib/ingesta/ingerir";
import type { ResultadoCita } from "@/lib/ingesta/regla-de-deals";
import { corregirPersona } from "@/lib/leads/corregir-persona";
import { deshacerCorreccionDePersona } from "@/lib/deshacer/persona";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * Ticket 546: corregir la persona cuando quien compró no es quien se registró. Un test por comportamiento, cada uno
 * con el bug que atrapa. La acción del MCP tiene su dueño en `mcp-acciones-corregir-persona.test.ts`.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let sourceId: string;
let closer: string;

const CAMPOS = { token: "Token", correo: "Correo", telefono: "WhatsApp", nombre: "Nombre completo", fechaEnvio: "Submitted At", estadoHoja: "Estado" } as const;

function entrada(o: { token: string; correo: string; nombre: string; telefono?: string; estado?: string; fecha?: string }): EntradaEnvio {
  return {
    sourceId,
    zona: "UTC",
    posicion: null,
    columnas: {
      Token: o.token,
      Correo: o.correo,
      WhatsApp: o.telefono ?? "",
      "Nombre completo": o.nombre,
      "Submitted At": o.fecha ?? "2026-09-20T15:00:00Z",
      Estado: o.estado ?? "",
    },
    campos: { ...CAMPOS },
  };
}

const como = (userId: string, rol: "closer" | "gerente" | "customer_success" = "closer") => ({ userId, rol, operaComoCloser: false });

/** Una persona registrada por el formulario, con su deal de Closer. */
async function registrada() {
  await ingerirEntradas(db, programId, [entrada({ token: "t1", correo: "registro@example.com", nombre: "Quien se registró", telefono: "3000000001" })], { aplicarReglaDeDeals: true });
  const [lead] = await db.select().from(leads).where(eq(leads.emailNormalizado, "registro@example.com"));
  const [deal] = await db.update(deals).set({ ownerUserId: closer }).where(eq(deals.leadId, lead.id)).returning();
  return { lead, deal };
}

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
  sourceId = (await db.insert(sources).values({ programId, nombre: "Typeform", tipo: "google_sheet" }).returning())[0].id;
  const [u] = await db.insert(users).values({ email: "closer@retia.test", rol: "closer" }).returning();
  closer = u.id;
  await db.insert(miembrosPrograma).values({ userId: closer, programId });
});

describe("corregirPersona", () => {
  // Bug que atrapa: el caso del 19-dic se resolvió con SQL a mano; crear otra persona y perder el deal le quitaba la
  // atribución al anuncio. La corrección cambia los cuatro datos en un paso y el deal (persona, envío de origen) sigue igual.
  it("la closer del deal corrige nombre, correo, teléfono y cédula en un paso; el viejo queda contacto y el deal no cambia", async () => {
    const { lead, deal } = await registrada();
    const r = await corregirPersona(db, como(closer), { leadId: lead.id, nombre: "Quien compró", email: " Compra@Example.com ", telefono: "300 000 0002", cedula: "1.000.000" });

    const [despues] = await db.select().from(leads).where(eq(leads.id, lead.id));
    expect(despues).toMatchObject({ nombre: "Quien compró", emailNormalizado: "compra@example.com", telefono: "3000000002", cedula: "1000000" });
    const contactos = await db.select().from(leadContactos).where(eq(leadContactos.leadId, lead.id));
    const principal = (tipo: string) => contactos.filter((c) => c.tipo === tipo && c.esPrincipal).map((c) => c.valor);
    expect(principal("correo")).toEqual(["compra@example.com"]);
    expect(principal("telefono")).toEqual(["3000000002"]);
    expect(contactos.filter((c) => !c.esPrincipal).map((c) => c.valor).sort()).toEqual(["3000000001", "registro@example.com"]);
    const [dealDespues] = await db.select().from(deals).where(eq(deals.id, deal.id));
    expect(dealDespues).toMatchObject({ leadId: lead.id, submissionOrigenId: deal.submissionOrigenId, etapa: deal.etapa, ownerUserId: closer });

    const rastro = await db.select().from(changeLog).where(eq(changeLog.operacionId, r.operacionId));
    expect(new Set(rastro.map((f) => f.userId))).toEqual(new Set([closer]));
    expect(rastro.filter((f) => f.tabla === "leads").map((f) => f.campo).sort()).toEqual(["cedula", "emailNormalizado", "nombre", "telefono"]);
  });

  // Bug que atrapa: sin el rechazo, el correo nuevo chocaba con el índice o, peor, dejaba dos personas con el mismo correo
  // sin decir quién lo tiene; unir personas no es esta acción (ADR 0035).
  it("rechaza un correo que ya es contacto de otra persona del programa y dice de quién", async () => {
    const { lead } = await registrada();
    await ingerirEntradas(db, programId, [entrada({ token: "t2", correo: "otra@example.com", nombre: "Otra Persona" })]);
    const [otra] = await db.select().from(leads).where(eq(leads.emailNormalizado, "otra@example.com"));
    await db.insert(leadContactos).values({ leadId: otra.id, programId, tipo: "correo", valor: "segundo@example.com" });

    await expect(corregirPersona(db, como(closer), { leadId: lead.id, email: "segundo@example.com" }))
      .rejects.toMatchObject({ status: 409, message: expect.stringContaining("Otra Persona") });
  });
});

describe("quién corrige la persona", () => {
  // Bug que atrapa: la corrección usaba la puerta de las notas y la cédula, así que customer success (o una closer ajena)
  // cambiaba con quién se habla en un deal que no trabaja. El ticket la limita a gerencia y a quien trabaja un deal suyo.
  it("customer success con membresía y una closer sin deal de la persona son rechazados", async () => {
    const { lead } = await registrada();
    const [cs, ajena] = await db.insert(users).values([
      { email: "cs@retia.test", rol: "customer_success" },
      { email: "ajena@retia.test", rol: "closer" },
    ]).returning();
    await db.insert(miembrosPrograma).values([{ userId: cs.id, programId }, { userId: ajena.id, programId }]);

    await expect(corregirPersona(db, como(cs.id, "customer_success"), { leadId: lead.id, email: "compra@example.com" })).rejects.toMatchObject({ status: 403 });
    await expect(corregirPersona(db, como(ajena.id), { leadId: lead.id, email: "compra@example.com" })).rejects.toMatchObject({ status: 403 });
  });
});

describe("la ingesta después de corregir", () => {
  const CITA: ResultadoCita = { estado: "vigente", inicio: new Date("2099-10-01T15:00:00Z"), uuidInvitado: "UU-546" };

  // Bug que atrapa: un formulario con el correo viejo abría otra persona, el resumen le devolvía el nombre del registro y
  // la cita, buscada solo por el correo principal, se perdía.
  it("un formulario posterior con el correo viejo cae en la misma persona y su deal, no pisa el nombre y cuelga su cita", async () => {
    const { lead, deal } = await registrada();
    await corregirPersona(db, como(closer), { leadId: lead.id, nombre: "Quien compró", email: "compra@example.com" });

    await ingerirEntradas(db, programId, [entrada({ token: "t3", correo: "registro@example.com", nombre: "Quien se registró", estado: "con_calendly", fecha: "2026-09-21T15:00:00Z" })], {
      aplicarReglaDeDeals: true,
      citasPorCorreo: new Map([["registro@example.com", CITA]]),
    });

    expect(await db.select({ id: leads.id }).from(leads)).toEqual([{ id: lead.id }]);
    expect((await db.select({ nombre: leads.nombre }).from(leads))[0].nombre).toBe("Quien compró");
    expect((await db.select({ id: deals.id }).from(deals)).map((d) => d.id)).toEqual([deal.id]);
    expect(await db.select({ dealId: calls.dealId }).from(calls)).toEqual([{ dealId: deal.id }]);
  });

  // Bug que atrapa: corregir de vuelta a un correo que ya era contacto conserva su envío, y la completa del mismo
  // formulario le devolvía el principal al correo equivocado.
  it("la completa del mismo formulario no pisa el correo que una persona escogió a mano", async () => {
    const { lead } = await registrada();
    await ingerirEntradas(db, programId, [entrada({ token: "t5", correo: "bien@example.com", nombre: "Ana", fecha: "1/1/0001 0:00:00" })]);
    await ingerirEntradas(db, programId, [entrada({ token: "t5", correo: "mal@example.com", nombre: "Ana", fecha: "1/1/0001 0:00:00" })]);
    const [ana] = await db.select().from(leads).where(eq(leads.emailNormalizado, "mal@example.com"));
    expect(ana.id).not.toBe(lead.id);
    await corregirPersona(db, { ...como(closer), rol: "gerente" }, { leadId: ana.id, email: "bien@example.com" });
    await ingerirEntradas(db, programId, [entrada({ token: "t5", correo: "mal@example.com", nombre: "Ana" })]);

    expect((await db.select().from(leads).where(eq(leads.id, ana.id)))[0].emailNormalizado).toBe("bien@example.com");
  });

  // Bug que atrapa: un nombre corregido que nada vuelve a cambiar; la persona que llena otra vez con su correo principal
  // trae el nombre que ella misma escribió.
  it("un formulario posterior con el correo principal sí reemplaza el nombre corregido", async () => {
    const { lead } = await registrada();
    await corregirPersona(db, como(closer), { leadId: lead.id, nombre: "Quien compró", email: "compra@example.com" });

    await ingerirEntradas(db, programId, [entrada({ token: "t4", correo: "compra@example.com", nombre: "Nombre que ella escribió", fecha: "2026-09-21T15:00:00Z" })]);

    expect((await db.select({ nombre: leads.nombre }).from(leads).where(eq(leads.id, lead.id)))[0].nombre).toBe("Nombre que ella escribió");
  });
});

describe("deshacerCorreccionDePersona", () => {
  // Bug que atrapa: una corrección equivocada sin camino de vuelta (el deshacer general es solo de deals), o un deshacer
  // que se aplica dos veces y deja la persona a medias.
  it("devuelve cada dato y contacto a como estaba, y un segundo deshacer se rechaza", async () => {
    const { lead } = await registrada();
    const contactosAntes = await db.select().from(leadContactos).where(eq(leadContactos.leadId, lead.id));
    const { operacionId } = await corregirPersona(db, como(closer), { leadId: lead.id, nombre: "Quien compró", email: "compra@example.com", telefono: "3000000002" });

    await deshacerCorreccionDePersona(db, como(closer), { leadId: lead.id, operacionId });

    const [despues] = await db.select().from(leads).where(eq(leads.id, lead.id));
    expect(despues).toMatchObject({ nombre: lead.nombre, emailNormalizado: lead.emailNormalizado, telefono: lead.telefono });
    const resumen = (filas: (typeof leadContactos.$inferSelect)[]) => filas.map((c) => `${c.tipo}:${c.valor}:${c.esPrincipal}`).sort();
    expect(resumen(await db.select().from(leadContactos).where(eq(leadContactos.leadId, lead.id)))).toEqual(resumen(contactosAntes));
    await expect(deshacerCorreccionDePersona(db, como(closer), { leadId: lead.id, operacionId })).rejects.toMatchObject({ status: 409 });
  });

  // Bug que atrapa: deshacer borraba el contacto nuevo aunque un formulario ya hubiera llegado con él, y el siguiente
  // formulario con ese correo abría una persona duplicada (ADR 0026: lo usado no se borra).
  it("un correo nuevo que ya trajo un formulario no se borra al deshacer: el siguiente formulario con él cae en la misma persona", async () => {
    const { lead } = await registrada();
    const { operacionId } = await corregirPersona(db, como(closer), { leadId: lead.id, email: "compra@example.com" });
    await ingerirEntradas(db, programId, [entrada({ token: "t5", correo: "compra@example.com", nombre: "Quien se registró", fecha: "2026-09-21T15:00:00Z" })]);

    await deshacerCorreccionDePersona(db, como(closer), { leadId: lead.id, operacionId });
    await ingerirEntradas(db, programId, [entrada({ token: "t6", correo: "compra@example.com", nombre: "Quien se registró", fecha: "2026-09-22T15:00:00Z" })]);

    expect(await db.select({ id: leads.id, correo: leads.emailNormalizado }).from(leads)).toEqual([{ id: lead.id, correo: "registro@example.com" }]);
  });
});
