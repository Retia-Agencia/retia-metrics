import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  calls,
  changeLog,
  dealActividades,
  dealLineas,
  deals,
  leadContactos,
  leads,
  miembrosPrograma,
  programs,
  skus,
  sources,
  submissions,
  users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { abrirDeal, moverEtapa } from "@/lib/deals/mover-etapa";
import { agregarLlamada } from "@/lib/deals/llamadas";
import {
  asignarLlamadaSuelta,
  crearDealDesdeSuelta,
  huellaDeCita,
  registrarLlamadaDeCalendly,
  type CitaDeCalendly,
} from "@/lib/calendly/colgar-llamada";
import { aplicarReglaDeDeal } from "@/lib/ingesta/regla-de-deals";
import { vigente } from "@/lib/queries/vigente";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { codigoDeDeal } from "@/lib/calendly/link-de-agenda";
import { citaYaGuardada } from "@/lib/ingesta/procesar-sobre";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

/**
 * El escritor de las llamadas de Calendly (ticket 096, ADR 0049), contra PGlite: lee la
 * base, le pregunta al emparejador y escribe. Las reglas finas del emparejador tienen su
 * propio test puro (`calendly-emparejador.test.ts`); aqui se prueba que lo que decide
 * llega a la base, con rastro y por el motor.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let leadId: string;
let dealId: string;
let maru: string;
let andrea: string;
let gerente: string;

const HOST_MARU = "maru.tactical@calendly.co";

let n = 0;
function cita(parcial: Partial<CitaDeCalendly> = {}): CitaDeCalendly {
  n += 1;
  return {
    uuidInvitado: `uuid-${n}`,
    inicio: new Date("2026-10-02T15:00:00.000Z"),
    correoInvitado: "Ana@Correo.co ",
    correoHost: null,
    ...parcial,
  };
}

async function deal() {
  const [d] = await db.select().from(deals).where(eq(deals.id, dealId));
  return d;
}

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [p] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "tactical", nombre: "Tactical" })
    .returning();
  programId = p.id;
  const [o] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "otro", nombre: "Otro" })
    .returning();
  otroProgramId = o.id;

  const [l] = await db
    .insert(leads)
    .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "ana@correo.co", nombre: "Ana" })
    .returning();
  leadId = l.id;
  dealId = await abrirDeal(db, { leadId, programId, etapa: "registrado", actor: { tipo: "sistema" } });

  const [m] = await db.insert(users).values({ email: "maru@retiagrowth.com", rol: "closer" }).returning();
  maru = m.id;
  const [a] = await db.insert(users).values({ email: "andrea@retiagrowth.com", rol: "closer" }).returning();
  andrea = a.id;
  const [g] = await db.insert(users).values({ email: "gerente@retiagrowth.com", rol: "gerente" }).returning();
  gerente = g.id;
  await db.insert(miembrosPrograma).values([
    { userId: maru, programId, calendlyEmail: HOST_MARU },
    { userId: andrea, programId, calendlyEmail: "andrea@calendly.co" },
  ]);
});

afterAll(async () => {
  await cerrar();
});

describe("registrarLlamadaDeCalendly: colgada", () => {
  it("el correo del lead cuelga la llamada de su deal, que pasa a Agendado, con rastro", async () => {
    const r = await registrarLlamadaDeCalendly(db, programId, cita({ correoHost: "nadie@calendly.co" }));
    expect(r).toMatchObject({ tipo: "colgada", dealId, movioAAgendado: true, duenoAnterior: null });

    expect((await deal()).etapa).toBe("agendado");
    const [llamada] = await db.select().from(calls).where(eq(calls.dealId, dealId));
    expect(llamada).toMatchObject({
      origen: "calendly",
      resultado: "agendada",
      emailLead: "ana@correo.co",
      calendlyHostEmail: "nadie@calendly.co",
      closerUserId: null,
    });
    const rastro = await db.select().from(changeLog).where(eq(changeLog.registroId, llamada.id));
    expect(rastro.map((c) => c.campo)).toContain("dealId");
  });

  it("la host registrada se queda el deal sin dueño, sin nota", async () => {
    const r = await registrarLlamadaDeCalendly(db, programId, cita({ correoHost: "MARU.tactical@calendly.co" }));
    expect(r).toMatchObject({ tipo: "colgada", duenoAnterior: null });
    expect((await deal()).ownerUserId).toBe(maru);
    expect((await db.select().from(calls).where(eq(calls.dealId, dealId)))[0].closerUserId).toBe(maru);
    expect(await db.select().from(dealActividades)).toHaveLength(0);
  });

  it("con handoff, pasa a la host y acredita al dueño anterior como setter", async () => {
    await db.update(deals).set({ ownerUserId: andrea, handoffEn: new Date() }).where(eq(deals.id, dealId));
    const r = await registrarLlamadaDeCalendly(db, programId, cita({ correoHost: HOST_MARU }));
    expect(r).toMatchObject({ tipo: "colgada", duenoAnterior: andrea });
    expect((await deal()).ownerUserId).toBe(maru);
    expect((await db.select().from(calls).where(eq(calls.dealId, dealId)))[0].setterUserId).toBe(andrea);
    const notas = await db.select().from(dealActividades).where(eq(dealActividades.dealId, dealId));
    expect(notas).toHaveLength(1);
    expect(notas[0]).toMatchObject({ tipo: "nota", userId: null });
  });

  it("con actividad del dueño anterior, pasa a la host y lo acredita como setter", async () => {
    await db.update(deals).set({ ownerUserId: andrea }).where(eq(deals.id, dealId));
    await db.insert(dealActividades).values({ dealId, tipo: "contacto", canal: "whatsapp", userId: andrea });
    await registrarLlamadaDeCalendly(db, programId, cita({ correoHost: HOST_MARU }));
    expect((await deal()).ownerUserId).toBe(maru);
    expect((await db.select().from(calls).where(eq(calls.dealId, dealId)))[0].setterUserId).toBe(andrea);
  });

  it("sin evidencia pasa a la host pero no acredita setter", async () => {
    await db.update(deals).set({ ownerUserId: andrea }).where(eq(deals.id, dealId));
    await registrarLlamadaDeCalendly(db, programId, cita({ correoHost: HOST_MARU }));
    expect((await deal()).ownerUserId).toBe(maru);
    expect((await db.select().from(calls).where(eq(calls.dealId, dealId)))[0].setterUserId).toBeNull();
  });

  it("a deal that returns to setteo after its first cita credits the setter on the later cita, never the first", async () => {
    await db.update(deals).set({ ownerUserId: andrea }).where(eq(deals.id, dealId));
    await registrarLlamadaDeCalendly(db, programId, cita({ correoHost: HOST_MARU }));
    const [primera] = await db.select().from(calls).where(eq(calls.dealId, dealId));
    expect(primera.setterUserId).toBeNull();

    await db.update(deals).set({ etapa: "calificado", ownerUserId: andrea, handoffEn: new Date() }).where(eq(deals.id, dealId));
    await registrarLlamadaDeCalendly(db, programId, cita({ correoHost: HOST_MARU }));
    const citas = await db.select().from(calls).where(eq(calls.dealId, dealId));
    expect(citas.find((llamada) => llamada.id === primera.id)).toMatchObject({ setterUserId: null });
    expect(citas.find((llamada) => llamada.id !== primera.id)).toMatchObject({ setterUserId: andrea, anuladoEn: null });
  });

  it("el código válido cuelga el deal aunque el correo sea distinto y guarda el raw", async () => {
    const r = await registrarLlamadaDeCalendly(db, programId, cita({
      correoInvitado: "otra@correo.co",
      utmContent: codigoDeDeal(dealId),
      nombreInvitado: "Ana Pérez",
      telefonoInvitado: "+57 300 123 4567",
    }));
    expect(r).toMatchObject({ tipo: "colgada", dealId });
    const [llamada] = await db.select().from(calls).where(eq(calls.dealId, dealId));
    expect(llamada.raw).toEqual({ nombre: "Ana Pérez", telefono: "+57 300 123 4567", utmContent: codigoDeDeal(dealId) });
  });

  it("el envío con el link de ESTA cita cuelga el deal aunque el correo de Calendly sea otro", async () => {
    const [fuente] = await db.insert(sources).values({ programId, nombre: "Typeform" }).returning();
    await db.insert(submissions).values({
      sourceId: fuente.id,
      leadId,
      token: "tok-envio",
      respuestas: { "Agenda aquí tu entrevista": "https://calendly.com/d/abc/evento/invitees/uuid-del-envio" },
    });
    const r = await registrarLlamadaDeCalendly(db, programId, cita({ uuidInvitado: "uuid-del-envio", correoInvitado: "otra@correo.co" }));
    expect(r).toMatchObject({ tipo: "colgada", dealId });
    // Otro uuid, sin envío que lo traiga: con un correo desconocido sigue suelta.
    expect(await registrarLlamadaDeCalendly(db, programId, cita({ correoInvitado: "otra@correo.co" }))).toMatchObject({ tipo: "suelta" });
  });

  it("la cita que el webhook ya guardó (suelta) la reconoce el envío por su uuid, sin Calendly", async () => {
    await registrarLlamadaDeCalendly(db, programId, cita({ uuidInvitado: "uuid-guardada", correoInvitado: "otra@correo.co" }));
    const link = "https://calendly.com/d/abc/evento/invitees/uuid-guardada";
    expect(await citaYaGuardada(db, programId, link)).toMatchObject({ estado: "vigente", uuidInvitado: "uuid-guardada" });
    expect(await citaYaGuardada(db, otroProgramId, link)).toBeNull();
    expect(await citaYaGuardada(db, programId, "https://calendly.com/d/abc/evento/invitees/otra")).toBeNull();
  });

  it("un código ajeno o cerrado no casa y cae a la regla de correo", async () => {
    const [leadAjeno] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: otroProgramId, emailNormalizado: "ajeno@correo.co" }).returning();
    const dealAjeno = await abrirDeal(db, { leadId: leadAjeno.id, programId: otroProgramId, etapa: "registrado", actor: { tipo: "sistema" } });
    expect(await registrarLlamadaDeCalendly(db, programId, cita({ utmContent: codigoDeDeal(dealAjeno) }))).toMatchObject({ tipo: "colgada", dealId });

    const [leadCerrado] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "cerrado@correo.co" }).returning();
    const [cerrado] = await db.insert(deals).values({ programId, leadId: leadCerrado.id, etapa: "cierre_perdido" }).returning();
    expect(await registrarLlamadaDeCalendly(db, programId, cita({ utmContent: codigoDeDeal(cerrado.id) }))).toMatchObject({ tipo: "colgada", dealId });
  });

  it("una host que no esta registrada no toca al dueño", async () => {
    await db.update(deals).set({ ownerUserId: andrea }).where(eq(deals.id, dealId));
    await registrarLlamadaDeCalendly(db, programId, cita({ correoHost: "externa@calendly.co" }));
    expect((await deal()).ownerUserId).toBe(andrea);
  });

  it("una host con membresia INACTIVA no cuenta como registrada", async () => {
    await db.update(miembrosPrograma).set({ activo: false }).where(eq(miembrosPrograma.userId, maru));
    await registrarLlamadaDeCalendly(db, programId, cita({ correoHost: HOST_MARU }));
    expect((await deal()).ownerUserId).toBeNull();
  });

  // Falla si Calendly deja de avisar que el lead volvió, o si repetir o reparar una cita reservada ANTES del cierre cambia
  // el SKU de un lead que no ha vuelto (ADR 0157). La regla completa la prueba `lineas-del-deal.test.ts`.
  it("una cita nueva pasa el deal al SKU que vende; una reservada antes del cierre no", async () => {
    const [cerrado, vendiendo] = await insertarCiclosDePrueba(db, [{ programId, codigo: "C3" }, { programId, codigo: "C4" }]);
    const base = { programId, nombre: "Programa virtual", slug: "programa_virtual", cuentaComoCupo: true, precioListaUsd: "100" };
    const [c3, c4] = await db.insert(skus).values([
      { ...base, cohortId: cerrado.id, codigo: "cita_c3", fechaInicioVentas: "2026-01-01", fechaCierreVentas: "2026-01-31" },
      { ...base, cohortId: vendiendo.id, codigo: "cita_c4", predeterminado: true, fechaInicioVentas: "2026-02-01", fechaCierreVentas: "2099-12-31" },
    ]).returning();
    await db.insert(dealLineas).values({ dealId, programId, skuId: c3.id, precioListaUsd: "100", valorVendidoUsd: "100" });
    const skuDelDeal = async () => (await db.select({ skuId: dealLineas.skuId }).from(dealLineas)
      .where(and(eq(dealLineas.dealId, dealId), vigente(dealLineas)))).map((l) => l.skuId);

    const vieja = cita();
    await db.insert(calls).values({
      programId, dealId, origen: "calendly", resultado: "agendada", huellaFila: huellaDeCita(vieja.uuidInvitado),
      fechaAgenda: vieja.inicio, createdAt: new Date("2026-01-15T15:00:00.000Z"),
    });
    expect(await registrarLlamadaDeCalendly(db, programId, { ...vieja, linkCalendly: "https://calendly.test/c" })).toMatchObject({ tipo: "repetida" });
    // Reservadas antes del cierre que entran hoy: una directo de Calendly, otra que ya creó el formulario.
    const tardia = cita({ reservadaEn: "2026-01-20T15:00:00.000Z" });
    const delFormulario = cita({ reservadaEn: "2026-01-20T15:00:00.000Z" });
    await registrarLlamadaDeCalendly(db, programId, tardia);
    await db.insert(calls).values({
      programId, dealId, origen: "calendly", resultado: "agendada", huellaFila: huellaDeCita(delFormulario.uuidInvitado),
      fechaAgenda: delFormulario.inicio,
    });
    await registrarLlamadaDeCalendly(db, programId, delFormulario);
    expect(await skuDelDeal()).toEqual([c3.id]);

    await registrarLlamadaDeCalendly(db, programId, cita());
    expect(await skuDelDeal()).toEqual([c4.id]);
  });

  it("sobre un deal Atendido es una segunda llamada y la etapa no retrocede", async () => {
    await db.insert(calls).values({ dealId, programId, fechaAgenda: new Date("2026-09-30T15:00:00Z"), origen: "crm" });
    await moverEtapa(db, { dealId, a: "agendado", actor: { tipo: "sistema" } });
    await db.update(calls).set({ linkGrain: "https://grain.com/x", resultado: "show" }).where(eq(calls.dealId, dealId));
    await moverEtapa(db, { dealId, a: "atendido", actor: { tipo: "sistema" } });

    const r = await registrarLlamadaDeCalendly(db, programId, cita());
    expect(r).toMatchObject({ tipo: "colgada", movioAAgendado: false });
    expect((await deal()).etapa).toBe("atendido");
    expect(await db.select().from(calls).where(eq(calls.dealId, dealId))).toHaveLength(2);
  });

  it("la misma cita dos veces no duplica la llamada", async () => {
    const c = cita();
    const primera = await registrarLlamadaDeCalendly(db, programId, c);
    const segunda = await registrarLlamadaDeCalendly(db, programId, c);
    expect(segunda).toEqual({ tipo: "repetida", callId: (primera as { callId: string }).callId });
    expect(await db.select().from(calls)).toHaveLength(1);
  });

  it("Calendly reenvía una cita ya colgada de un deal anulado: no falla y no toca el deal", async () => {
    // Falla si el reenvío lanza al buscar el deal vigente: Calendly reintenta el webhook sin parar.
    const c = cita();
    const primera = await registrarLlamadaDeCalendly(db, programId, c);
    await db.update(deals).set({ anuladoEn: new Date(), anuladoPor: gerente, motivoAnulacion: "error" });
    const segunda = await registrarLlamadaDeCalendly(db, programId, c);
    expect(segunda).toEqual({ tipo: "repetida", callId: (primera as { callId: string }).callId });
  });
});

describe("registrarLlamadaDeCalendly: suelta", () => {
  it("un correo que ningun lead del programa tiene deja la llamada suelta", async () => {
    const r = await registrarLlamadaDeCalendly(db, programId, cita({ correoInvitado: "otra@correo.co", correoHost: HOST_MARU }));
    expect(r).toMatchObject({ tipo: "suelta", motivo: "sin_lead" });
    const [llamada] = await db.select().from(calls);
    expect(llamada).toMatchObject({ dealId: null, programId, origen: "calendly", closerUserId: maru });
    expect((await deal()).etapa).toBe("registrado");
  });

  it("el programa es frontera: el mismo correo en OTRO programa no cuelga nada aqui", async () => {
    const r = await registrarLlamadaDeCalendly(db, otroProgramId, cita());
    expect(r).toMatchObject({ tipo: "suelta", motivo: "sin_lead" });
    expect((await deal()).etapa).toBe("registrado");
  });

  it("un correo que entro unido por telefono y nadie confirmo no decide", async () => {
    const [l] = await db
      .insert(leads)
      .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "beto@correo.co", nombre: "Beto" })
      .returning();
    await abrirDeal(db, { leadId: l.id, programId, etapa: "registrado", actor: { tipo: "sistema" } });
    await db
      .insert(leadContactos)
      .values({ leadId: l.id, programId, tipo: "correo", valor: "beto.alt@correo.co", confirmado: false });

    const r = await registrarLlamadaDeCalendly(db, programId, cita({ correoInvitado: "beto.alt@correo.co" }));
    expect(r).toMatchObject({ tipo: "suelta", motivo: "sin_lead" });

    await db.update(leadContactos).set({ confirmado: true }).where(eq(leadContactos.leadId, l.id));
    const r2 = await registrarLlamadaDeCalendly(db, programId, cita({ correoInvitado: "beto.alt@correo.co" }));
    expect(r2).toMatchObject({ tipo: "colgada" });
  });

  it("un lead sin deal abierto deja la llamada suelta", async () => {
    await db.update(deals).set({ anuladoEn: new Date(), anuladoPor: gerente, motivoAnulacion: "error" });
    const r = await registrarLlamadaDeCalendly(db, programId, cita());
    expect(r).toMatchObject({ tipo: "suelta", motivo: "sin_deal_abierto" });
  });
});

describe("asignarLlamadaSuelta", () => {
  async function suelta(host = HOST_MARU): Promise<string> {
    const r = await registrarLlamadaDeCalendly(
      db,
      programId,
      cita({ correoInvitado: "agenda-distinta@correo.co", correoHost: host }),
    );
    expect(r.tipo).toBe("suelta");
    return r.callId;
  }

  it("un closer del programa la cuelga del deal: Agendado, dueño la host y rastro con su nombre", async () => {
    const callId = await suelta();
    const r = await asignarLlamadaSuelta(db, { userId: maru, rol: "closer", operaComoCloser: false }, { callId, dealId });
    expect(r).toMatchObject({ movioAAgendado: true });

    const d = await deal();
    expect(d.etapa).toBe("agendado");
    expect(d.ownerUserId).toBe(maru);
    const rastro = await db
      .select()
      .from(changeLog)
      .where(and(eq(changeLog.registroId, callId), eq(changeLog.campo, "dealId")));
    expect(rastro).toHaveLength(1);
    expect(rastro[0]).toMatchObject({ userId: maru, valorAnterior: null, valorNuevo: dealId });
  });

  it("una llamada ya asignada no se reasigna: 404", async () => {
    const callId = await suelta();
    await asignarLlamadaSuelta(db, { userId: maru, rol: "closer", operaComoCloser: false }, { callId, dealId });
    await expect(asignarLlamadaSuelta(db, { userId: maru, rol: "closer", operaComoCloser: false }, { callId, dealId })).rejects.toMatchObject({
      status: 404,
    });
  });

  it("un closer que no es host recibe 403 y la base no se mueve", async () => {
    const callId = await suelta();
    await expect(asignarLlamadaSuelta(db, { userId: andrea, rol: "closer", operaComoCloser: false }, { callId, dealId })).rejects.toMatchObject({
      status: 403,
    });
    const [llamada] = await db.select().from(calls).where(eq(calls.id, callId));
    expect(llamada.dealId).toBeNull();
    expect((await deal()).ownerUserId).toBeNull();
  });

  it("quien administra puede colgarla aunque no sea el host", async () => {
    const callId = await suelta();
    await expect(asignarLlamadaSuelta(db, { userId: gerente, rol: "gerente", operaComoCloser: false }, { callId, dealId })).resolves.toMatchObject({ movioAAgendado: true });
  });

  it("sin host registrado solo quien administra puede colgarla", async () => {
    const callId = await suelta("externa@calendly.co");
    await expect(asignarLlamadaSuelta(db, { userId: maru, rol: "closer", operaComoCloser: false }, { callId, dealId })).rejects.toMatchObject({ status: 403 });
    await expect(asignarLlamadaSuelta(db, { userId: gerente, rol: "gerente", operaComoCloser: false }, { callId, dealId })).resolves.toMatchObject({ movioAAgendado: true });
  });

  it("al colgar una suelta completa el closer si la cuenta se vinculó después", async () => {
    const callId = await suelta("nueva@calendly.co");
    await db.update(miembrosPrograma).set({ calendlyEmail: "nueva@calendly.co" }).where(eq(miembrosPrograma.userId, maru));
    await asignarLlamadaSuelta(db, { userId: maru, rol: "closer", operaComoCloser: false }, { callId, dealId });
    const [llamada] = await db.select().from(calls).where(eq(calls.id, callId));
    expect(llamada.closerUserId).toBe(maru);
  });

  it("un closer sin membresia en el programa recibe 404", async () => {
    const callId = await suelta();
    const [ajena] = await db.insert(users).values({ email: "ajena@retiagrowth.com", rol: "closer" }).returning();
    await expect(asignarLlamadaSuelta(db, { userId: ajena.id, rol: "closer", operaComoCloser: false }, { callId, dealId })).rejects.toBeInstanceOf(
      ErrorDeApp,
    );
    const [llamada] = await db.select().from(calls).where(eq(calls.id, callId));
    expect(llamada.dealId).toBeNull();
  });

  it("un deal de otro programa no la recibe (ADR 0043)", async () => {
    const callId = await suelta();
    const [l] = await db
      .insert(leads)
      .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: otroProgramId, emailNormalizado: "ana@correo.co", nombre: "Ana" })
      .returning();
    const dealAjeno = await abrirDeal(db, {
      leadId: l.id,
      programId: otroProgramId,
      etapa: "registrado",
      actor: { tipo: "sistema" },
    });
    await expect(
      asignarLlamadaSuelta(db, { userId: maru, rol: "closer", operaComoCloser: false }, { callId, dealId: dealAjeno }),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("crearDealDesdeSuelta", () => {
  async function sueltaDe(correo: string, programa = programId): Promise<string> {
    const r = await registrarLlamadaDeCalendly(
      db,
      programa,
      cita({ correoInvitado: correo, correoHost: HOST_MARU }),
    );
    expect(r.tipo).toBe("suelta");
    return r.callId;
  }

  it("crea lead y deal, cuelga la llamada y deja Agendado con la host como dueña", async () => {
    const callId = await sueltaDe("nueva@correo.co");
    const r = await crearDealDesdeSuelta(
      db,
      { userId: maru, rol: "closer", operaComoCloser: false },
      { callId, nombre: "Nueva Persona", telefono: "+57 300 111 2233" },
    );

    const [lead] = await db.select().from(leads).where(eq(leads.id, r.leadId));
    const [d] = await db.select().from(deals).where(eq(deals.id, r.dealId));
    const [llamada] = await db.select().from(calls).where(eq(calls.id, callId));
    expect(lead).toMatchObject({ emailNormalizado: "nueva@correo.co", nombre: "Nueva Persona" });
    expect(d).toMatchObject({ etapa: "agendado", ownerUserId: maru });
    expect(llamada).toMatchObject({ dealId: r.dealId, closerUserId: maru });
  });

  it("si el correo ya tiene deal abierto devuelve 409 y revierte toda la transacción", async () => {
    const correo = "conflicto@correo.co";
    const callId = await sueltaDe(correo);
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: correo }).returning();
    await abrirDeal(db, { leadId: lead.id, programId, etapa: "registrado", actor: { tipo: "sistema" } });
    const antes = {
      leads: (await db.select().from(leads)).length,
      deals: (await db.select().from(deals)).length,
      calls: (await db.select().from(calls)).length,
    };

    await expect(
      crearDealDesdeSuelta(db, { userId: maru, rol: "closer", operaComoCloser: false }, { callId }),
    ).rejects.toMatchObject({ status: 409 });

    expect({
      leads: (await db.select().from(leads)).length,
      deals: (await db.select().from(deals)).length,
      calls: (await db.select().from(calls)).length,
    }).toEqual(antes);
    expect((await db.select().from(calls).where(eq(calls.id, callId)))[0].dealId).toBeNull();
  });

  // Falla si la suelta no pasa por el aviso de parecidos (ADR 0158), o si avisar deja el lead, el deal o la llamada a medias.
  it("si se parece a otra persona avisa y revierte todo; confirmada, crea y cuelga", async () => {
    const [parecida] = await db.insert(leads)
      .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "parecida@correo.co", telefono: "573009998877" })
      .returning();
    const callId = await sueltaDe("desde-suelta@correo.co");
    const actor = { userId: maru, rol: "closer" as const, operaComoCloser: false };
    const datos = { callId, telefono: "300 999 8877" };

    await expect(crearDealDesdeSuelta(db, actor, datos)).rejects.toMatchObject({
      status: 409, parecidos: [expect.objectContaining({ leadId: parecida.id, motivos: ["telefono"] })],
    });
    expect(await db.select().from(leads).where(eq(leads.emailNormalizado, "desde-suelta@correo.co"))).toEqual([]);
    expect((await db.select().from(calls).where(eq(calls.id, callId)))[0].dealId).toBeNull();

    const r = await crearDealDesdeSuelta(db, actor, { ...datos, parecidosVistos: [parecida.id] });
    expect((await db.select().from(calls).where(eq(calls.id, callId)))[0].dealId).toBe(r.dealId);
  });

  it("una llamada de un programa fuera del alcance responde 404", async () => {
    const callId = await sueltaDe("ajena@correo.co", otroProgramId);
    await expect(
      crearDealDesdeSuelta(db, { userId: maru, rol: "closer", operaComoCloser: false }, { callId }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("reutiliza un lead existente que todavía no tiene deal abierto", async () => {
    const correo = "existente@correo.co";
    const [existente] = await db
      .insert(leads)
      .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: correo, nombre: "Nombre anterior" })
      .returning();
    const callId = await sueltaDe(correo);
    const r = await crearDealDesdeSuelta(
      db,
      { userId: maru, rol: "closer", operaComoCloser: false },
      { callId, nombre: "Nombre nuevo" },
    );
    expect(r.leadId).toBe(existente.id);
    expect(await db.select().from(leads).where(eq(leads.emailNormalizado, correo))).toHaveLength(1);
  });
});

describe("el 052 con la host de la cita", () => {
  it("un envio Con Calendly abre el deal con la closer host como dueña y guarda el host", async () => {
    const [l] = await db
      .insert(leads)
      .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "caro@correo.co", nombre: "Caro", calificacion: "con_calendly" })
      .returning();
    const r = await aplicarReglaDeDeal(
      db,
      { id: l.id, programId, emailNormalizado: "caro@correo.co", hechos: { esParcial: false, agendo: true, leadQuality: null } },
      { estado: "vigente", inicio: new Date("2026-10-02T15:00:00Z"), uuidInvitado: "uuid-caro", correoHost: HOST_MARU },
    );
    const [d] = await db.select().from(deals).where(eq(deals.id, r.dealAbiertoId!));
    expect(d).toMatchObject({ etapa: "agendado", ownerUserId: maru });
    const [llamada] = await db.select().from(calls).where(eq(calls.dealId, d.id));
    expect(llamada).toMatchObject({ calendlyHostEmail: HOST_MARU, closerUserId: maru });
  });

  it("sin host registrada el deal nace sin dueño, como antes", async () => {
    const [l] = await db
      .insert(leads)
      .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "dani@correo.co", nombre: "Dani", calificacion: "con_calendly" })
      .returning();
    const r = await aplicarReglaDeDeal(
      db,
      { id: l.id, programId, emailNormalizado: "dani@correo.co", hechos: { esParcial: false, agendo: true, leadQuality: null } },
      { estado: "vigente", inicio: new Date("2026-10-02T15:00:00Z"), uuidInvitado: "uuid-dani", correoHost: "x@y.co" },
    );
    const [d] = await db.select().from(deals).where(eq(deals.id, r.dealAbiertoId!));
    expect(d.ownerUserId).toBeNull();
  });
});

describe("camino D: la closer agrega la cita a mano", () => {
  it("la llamada queda en su deal, conserva la dueña y no inventa setter", async () => {
    await db.update(deals).set({ ownerUserId: maru }).where(eq(deals.id, dealId));
    const r = await agregarLlamada(db, { userId: maru, rol: "closer", operaComoCloser: false }, {
      dealId,
      fechaAgenda: new Date("2026-10-03T15:00:00Z"),
    });
    const [llamada] = await db.select().from(calls).where(eq(calls.id, r.callId));
    expect(llamada).toMatchObject({ dealId, origen: "crm", resultado: "agendada" });
    expect(await deal()).toMatchObject({ ownerUserId: maru, etapa: "agendado" });
  });
});
