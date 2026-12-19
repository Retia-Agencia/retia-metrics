import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq, ne, sql } from "drizzle-orm";
import { abonos, archivos, calls, changeLog, dealActividades, dealEtapaHistorial, dealLineas, deals, leads, miembrosPrograma, motivos, notificacionesCalendly, plataformasPago, programs, reversiones, skus, sources, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { crearConRastro, editarConRastro } from "@/lib/crm/rastro";
import { anularAbono, pegarComprobante, registrarAbono } from "@/lib/deals/abonos";
import { anularAbonoComo, anularDealComo, anularLlamadaComo } from "@/lib/deals/anular";
import { anularActividad } from "@/lib/deals/actividades";
import { anularDeal } from "@/lib/deals/anular-deal";
import { actualizarVentaTrasCambiarLineas, anularLinea, asignarLineaYRecalcular, cambiarSkuDeLinea } from "@/lib/deals/cambios-de-linea";
import { marcarCortesia } from "@/lib/deals/cortesia";
import { editarValorDeLinea, pasarAlSkuQueVende, recalcularDealPorLineas } from "@/lib/deals/lineas";
import { registrarVentaDeLaPasarela } from "@/lib/deals/venta-de-la-pasarela";
import { huellaDeCita } from "@/lib/calendly/huella";
import type { FetchLike } from "@/lib/calendly/cita";
import { deshacerEvento, eventosDeshacibles, type EventoDeshacible } from "@/lib/deshacer/deshacer";
import type { ReservasDeCitas } from "@/lib/deshacer/anulacion";
import { reservasDeLoQueVuelve } from "@/lib/deshacer/reservas";
import { ErrorDeApp } from "@/lib/errors";
import { fecha, fechaHoraEnBogota, monto } from "@/lib/format";
import { vigente } from "@/lib/queries/vigente";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { comisionesDeDeals } from "@/lib/queries/comision";
import { REGISTRO } from "@/lib/deshacer/registro";
import { leerHechos, moverEtapa } from "@/lib/deals/mover-etapa";
import { cambiarDuenoDeal } from "@/lib/deals/cambiar-dueno";
import { cajaRecaudada, ventasConDiaEn } from "@/lib/queries/dashboard";
import { fichaDeDeal } from "@/lib/queries/ficha-deal";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { anularLlamada, corregirResultado, marcarFallida, reagendarLlamada } from "@/lib/deals/llamadas";
import { abonoDePrueba, lineaConCupoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { sembrarIntegracion } from "./helpers/integracion-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let leadId: string;
let autor: string;
let dueno: string;
let ajeno: string;
let gerente: string;
let developer: string;

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
beforeEach(async () => {
  await vaciar();
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "deshacer", nombre: "Deshacer" }).returning();
  programId = programa.id;
  const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "lead@correo.co" }).returning();
  leadId = lead.id;
  const filas = await db.insert(users).values([
    { email: "autor@retia.co", rol: "closer" },
    { email: "dueno@retia.co", rol: "closer" },
    { email: "ajeno@retia.co", rol: "closer" },
    { email: "gerente@retia.co", rol: "gerente" },
    { email: "developer@retia.co", rol: "developer" },
  ]).returning();
  [autor, dueno, ajeno, gerente, developer] = filas.map((fila) => fila.id);
});
afterAll(async () => cerrar());

const actor = (userId: string, rol: "closer" | "gerente" | "developer" = "closer") => ({ userId, rol, operaComoCloser: false });

async function deal(ownerUserId: string | null = autor): Promise<string> {
  return crearConRastro(
    { db, tabla: deals, nombreTabla: "deals", actorId: autor, etiqueta: "Lead", desdeElMotor: true },
    { leadId, programId, ownerUserId, etapa: "en_gestion" },
  );
}

async function dealConCita(
  estado: { etapa: "agendado" | "atendido"; pendiente?: "seguimiento" | null } = { etapa: "agendado" },
): Promise<{ dealId: string; callId: string }> {
  const dealId = await crearConRastro(
    { db, tabla: deals, nombreTabla: "deals", actorId: autor, etiqueta: "Lead", desdeElMotor: true },
    { leadId, programId, ownerUserId: autor, etapa: estado.etapa, pendiente: estado.pendiente ?? null },
  );
  const callId = await crearConRastro(
    { db, tabla: calls, nombreTabla: "calls", actorId: autor, etiqueta: "Lead" },
    { dealId, programId, origen: "crm", resultado: "agendada", closerUserId: autor },
  );
  return { dealId, callId };
}

async function evento(tabla: string, registroId: string, campo: string): Promise<string> {
  const [fila] = await db.select({ id: changeLog.id }).from(changeLog)
    .where(and(eq(changeLog.tabla, tabla), eq(changeLog.registroId, registroId), eq(changeLog.campo, campo)));
  return fila.id;
}

async function eventoEditado(tabla: string, registroId: string, campo: string): Promise<string> {
  const filas = await db.select({ id: changeLog.id, anterior: changeLog.valorAnterior }).from(changeLog)
    .where(and(eq(changeLog.tabla, tabla), eq(changeLog.registroId, registroId), eq(changeLog.campo, campo)));
  const fila = filas.find((cambio) => cambio.anterior !== null);
  if (!fila) throw new Error("No existe el cambio editado esperado.");
  return fila.id;
}

async function error(p: Promise<unknown>): Promise<ErrorDeApp> {
  try { await p; } catch (e) { return e as ErrorDeApp; }
  throw new Error("Se esperaba ErrorDeApp");
}

describe("deshacer cambios", () => {
  it("el registro clasifica exhaustivamente cada columna en uno y solo un sentido", () => {
    for (const reglas of Object.values(REGISTRO)) {
      for (const regla of Object.values(reglas)) {
        expect(("restaurar" in regla) !== ("no" in regla)).toBe(true);
      }
    }
  });

  it("la creación es un solo grupo deshacible con id mínimo y resumen estructurado", async () => {
    const dealId = await deal();
    const filas = await db.select().from(changeLog).where(eq(changeLog.registroId, dealId));
    const esperado = filas.map((fila) => fila.id).sort((a, b) => a.localeCompare(b))[0];
    const eventos = await eventosDeshacibles(db, actor(autor), dealId);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ id: esperado, puedeDeshacer: true });
    expect(eventos[0].resumen).toEqual(expect.arrayContaining([
      { campo: "leadId", ahora: leadId, quedaria: null },
      { campo: "programId", ahora: programId, quedaria: null },
    ]));
  });

  it("el cambio de dueño y su marca del sistema forman un grupo y se restauran por dominio", async () => {
    const dealId = await deal(autor);
    await cambiarDuenoDeal(db, {
      dealId, ownerActual: autor, ownerNuevo: dueno, actorId: autor, etiqueta: "Lead",
    });
    const eventos = await eventosDeshacibles(db, actor(autor), dealId);
    const cambio = eventos.find((evento) => evento.resumen.some((campo) => campo.campo === "ownerUserId"));
    expect(cambio?.resumen.map((campo) => campo.campo).sort()).toEqual(["ownerNovedadEn", "ownerUserId"]);
    expect(cambio?.puedeDeshacer).toBe(true);
    await deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId: cambio!.id } });
    expect((await db.select({ owner: deals.ownerUserId, novedad: deals.ownerNovedadEn }).from(deals).where(eq(deals.id, dealId)))[0])
      .toEqual({ owner: autor, novedad: null });
  });

  it("la ficha proyecta deshacer, deshecho y las filas escritas al deshacer", async () => {
    const dealId = await deal();
    await editarConRastro(
      { db, tabla: deals, nombreTabla: "deals", actorId: autor, etiqueta: "Lead" },
      dealId,
      { acuerdoPago: "Base" },
    );
    await editarConRastro(
      { db, tabla: deals, nombreTabla: "deals", actorId: autor, etiqueta: "Lead" },
      dealId,
      { acuerdoPago: "Primero" },
    );
    const changeLogId = await eventoEditado("deals", dealId, "acuerdoPago");
    const antes = (await fichaDeDeal(db, programId, dealId, false, actor(autor)))!.log.find((fila) => fila.id === changeLogId);
    expect(antes).toMatchObject({ deshacer: { puede: true }, deshecho: null, esDeshacer: false });

    await deshacerEvento(db, actor(autor), {
      dealId,
      evento: { tipo: "cambio", changeLogId },
      motivo: "Dato equivocado",
    });

    const log = (await fichaDeDeal(db, programId, dealId, false, actor(autor)))!.log;
    expect(log.find((fila) => fila.id === changeLogId)).toMatchObject({
      deshacer: { puede: false },
      deshecho: { porNombre: "autor@retia.co", motivo: "Dato equivocado" },
      esDeshacer: false,
    });
    expect(log).toEqual(expect.arrayContaining([expect.objectContaining({ esDeshacer: true })]));
  });

  it("corregir etapa sin fila rechaza al closer ajeno sin mover la base", async () => {
    const dealId = await deal(dueno);
    await db.insert(miembrosPrograma).values({ userId: ajeno, programId });
    const antes = await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, dealId));
    const e = await error(deshacerEvento(db, actor(ajeno), {
      dealId,
      evento: { tipo: "etapa", id: null, a: "registrado" },
    }));
    expect(e.status).toBe(403);
    expect((await db.select({ etapa: deals.etapa }).from(deals).where(eq(deals.id, dealId)))[0].etapa).toBe("en_gestion");
    expect(await db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, dealId))).toEqual(antes);
  });

  it("restaura un cambio viejo, guarda motivo vacío como null y solo permite una vez", async () => {
    const dealId = await deal(dueno);
    await editarConRastro({ db, tabla: deals, nombreTabla: "deals", actorId: autor, etiqueta: "Lead" }, dealId, { acuerdoPago: "Primero" });
    const changeLogId = await evento("deals", dealId, "acuerdoPago");
    await editarConRastro({ db, tabla: deals, nombreTabla: "deals", actorId: dueno, etiqueta: "Lead" }, dealId, { acuerdoPago: "Después" });

    expect((await error(deshacerEvento(db, actor(ajeno), { dealId, evento: { tipo: "cambio", changeLogId } }))).status).toBe(403);
    expect((await db.select({ valor: deals.acuerdoPago }).from(deals).where(eq(deals.id, dealId)))[0].valor).toBe("Después");
    await deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId }, motivo: "   " });
    expect((await db.select({ valor: deals.acuerdoPago }).from(deals).where(eq(deals.id, dealId)))[0].valor).toBeNull();
    expect((await db.select({ motivo: reversiones.motivo }).from(reversiones))[0].motivo).toBeNull();
    const [filaDeReversion] = await db.select({ id: changeLog.id }).from(changeLog).where(eq(changeLog.reversionId, (await db.select({ id: reversiones.id }).from(reversiones))[0].id));
    expect((await error(deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId: filaDeReversion.id } }))).status).toBe(409);
    const repetido = await error(deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId } }));
    expect(repetido.status).toBe(409);
    expect(repetido.message).toBe("Esto ya se deshizo.");
  });

  it.each([
    ["autor", () => actor(autor)], ["dueño", () => actor(dueno)],
    ["gerente", () => actor(gerente, "gerente")], ["developer", () => actor(developer, "developer")],
  ])("%s puede deshacer", async (_nombre, quien) => {
    const dealId = await deal(dueno);
    await editarConRastro({ db, tabla: deals, nombreTabla: "deals", actorId: autor, etiqueta: "Lead" }, dealId, { acuerdoPago: "Dos cuotas" });
    await deshacerEvento(db, quien(), { dealId, evento: { tipo: "cambio", changeLogId: await evento("deals", dealId, "acuerdoPago") } });
    expect((await db.select({ valor: deals.acuerdoPago }).from(deals).where(eq(deals.id, dealId)))[0].valor).toBeNull();
  });

  it("una actividad creada se anula y deja de estar vigente", async () => {
    const dealId = await deal();
    const actividadId = await crearConRastro(
      { db, tabla: dealActividades, nombreTabla: "deal_actividades", actorId: autor, etiqueta: "Lead" },
      { dealId, tipo: "contacto", userId: autor, nota: "Contestó" },
    );
    await deshacerEvento(db, actor(autor), {
      dealId,
      evento: { tipo: "cambio", changeLogId: await evento("deal_actividades", actividadId, "dealId") },
    });
    expect(await db.select().from(dealActividades).where(and(eq(dealActividades.id, actividadId), vigente(dealActividades)))).toHaveLength(0);
    const [filaDeal] = await db.select().from(deals).where(eq(deals.id, dealId));
    expect((await leerHechos(db, filaDeal, null, null)).tieneContactoRegistrado).toBe(false);
  });

  it("una llamada de Calendly asignada vuelve a sueltas y una llamada CRM creada se anula", async () => {
    const dealId = await deal();
    const sueltaId = await crearConRastro(
      { db, tabla: calls, nombreTabla: "calls", actorId: null, etiqueta: "Lead" },
      { programId, origen: "calendly", emailLead: "lead@correo.co" },
    );
    await editarConRastro({ db, tabla: calls, nombreTabla: "calls", actorId: autor, etiqueta: "Lead" }, sueltaId, { dealId, cohortId: crypto.randomUUID() });
    const asignacion = (await fichaDeDeal(db, programId, dealId, false, actor(autor)))?.log.find((fila) => fila.tipo === "cambio" && fila.tabla === "calls" && fila.deshacer?.puede);
    expect(asignacion?.deshacer?.cambios).toEqual([{ etiqueta: "Llamada", ahora: "En este deal", quedaria: "Vuelve a las llamadas sin asignar" }]);
    await deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId: await evento("calls", sueltaId, "dealId") } });
    expect((await db.select({ dealId: calls.dealId }).from(calls).where(eq(calls.id, sueltaId)))[0].dealId).toBeNull();

    const crm = await crearConRastro(
      { db, tabla: calls, nombreTabla: "calls", actorId: autor, etiqueta: "Lead" },
      { dealId, programId, origen: "crm", resultado: "agendada", closerUserId: autor },
    );
    await deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId: await evento("calls", crm, "dealId") } });
    expect(await db.select().from(calls).where(and(eq(calls.id, crm), vigente(calls)))).toHaveLength(0);
  });

  it.each(["ganado_parcial", "ganado_completo", "cierre_perdido"] as const)("no corrige desde %s", async (etapa) => {
    const dealId = await deal();
    await db.update(deals).set({ etapa }).where(eq(deals.id, dealId));
    const e = await error(deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "etapa", id: null, a: "contactado" } }));
    expect(e.status).toBe(409);
    expect((await db.select({ etapa: deals.etapa }).from(deals).where(eq(deals.id, dealId)))[0].etapa).toBe(etapa);
  });

  it("deshacer una cortesía restaura el valor y saca el deal de Completo", async () => {
    const dealId = await deal(gerente);
    await db.update(deals).set({ etapa: "ganado_completo", valorVendidoUsd: "1000" }).where(eq(deals.id, dealId));
    const linea = await lineaConCupoDePrueba(db, dealId);
    await db.insert(dealEtapaHistorial).values({ dealId, de: "contactado", a: "ganado_completo", userId: gerente });
    await editarConRastro(
      { db, tabla: deals, nombreTabla: "deals", actorId: gerente, etiqueta: "Lead" },
      dealId,
      { cortesia: true, valorVendidoUsd: "0" },
    );
    await deshacerEvento(db, actor(gerente, "gerente"), {
      dealId,
      evento: { tipo: "cambio", changeLogId: await evento("deals", dealId, "cortesia") },
    });
    expect((await db.select({ etapa: deals.etapa, cortesia: deals.cortesia, valor: deals.valorVendidoUsd }).from(deals).where(eq(deals.id, dealId)))[0])
      .toEqual({ etapa: "contactado", cortesia: false, valor: null });
    // ADR 0137 punto 8: al salir de cortesía el valor propuesto sigue congelado en la línea.
    expect((await db.select().from(dealLineas).where(eq(dealLineas.id, linea.id)))[0].valorVendidoUsd).toBe("1000.00");
    expect(await ventasConDiaEn(db, { desde: "2026-01-01", hasta: "2026-12-31" })).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ dealId })]),
    );
  });

  it("el valor vendido de una venta no se ofrece ni se restaura fuera de una cortesía", async () => {
    const dealId = await deal();
    await db.update(deals).set({ etapa: "ganado_parcial", valorVendidoUsd: "1000" }).where(eq(deals.id, dealId));
    await editarConRastro({ db, tabla: deals, nombreTabla: "deals", actorId: autor, etiqueta: "Lead" }, dealId, { valorVendidoUsd: "900" });
    const changeLogId = await eventoEditado("deals", dealId, "valorVendidoUsd");
    expect((await eventosDeshacibles(db, actor(autor), dealId)).find((evento) => evento.id === changeLogId)?.puedeDeshacer).toBe(false);
    const e = await error(deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId } }));
    expect(e).toMatchObject({ status: 409, message: "El valor vendido de una venta no se restaura en crudo." });
    expect((await db.select({ valor: deals.valorVendidoUsd }).from(deals).where(eq(deals.id, dealId)))[0].valor).toBe("900.00");
  });

  it("deshacer la creación de un abono lo anula y recalcula la etapa", async () => {
    const dealId = await deal();
    await db.update(deals).set({ etapa: "ganado_parcial", valorVendidoUsd: "1000" }).where(eq(deals.id, dealId));
    const linea = await lineaConCupoDePrueba(db, dealId);
    await db.insert(dealEtapaHistorial).values({ dealId, de: "atendido", a: "ganado_parcial", userId: autor });
    const abonoId = await crearConRastro(
      { db, tabla: abonos, nombreTabla: "abonos", actorId: autor, etiqueta: "Lead" },
      { dealId, lineaId: linea.id, programId, fecha: "2026-11-03", monto: "300", moneda: "USD", registradoPorUserId: autor, origen: "app" },
    );
    await deshacerEvento(db, actor(autor), {
      dealId,
      evento: { tipo: "cambio", changeLogId: await evento("abonos", abonoId, "dealId") },
    });
    expect(await db.select().from(abonos).where(and(eq(abonos.id, abonoId), vigente(abonos)))).toHaveLength(0);
    expect((await db.select({ etapa: deals.etapa }).from(deals).where(eq(deals.id, dealId)))[0].etapa).toBe("atendido");
  });

  // Falla si el saldo que escribe el sobrepago confirmado hace que el alta del pago deje de leerse como alta.
  it("un pago con sobrepago confirmado se ofrece y se deshace anulándolo", async () => {
    const dealId = await deal();
    await db.update(deals).set({ etapa: "atendido", valorVendidoUsd: "100" }).where(eq(deals.id, dealId));
    await lineaConCupoDePrueba(db, dealId);
    const [plataforma] = await db.insert(plataformasPago).values({ nombre: "Plataforma de sobrepago" }).returning();
    const { abonoId } = await registrarAbono(db, actor(autor), {
      dealId, fecha: "2026-11-03", monto: "150", plataformaId: plataforma.id,
      comprobanteUrl: "https://drive.google.com/sobrepago", confirmarSobrepago: true,
    });

    const ficha = await fichaDeDeal(db, programId, dealId, false, actor(autor));
    const eventoCreacion = ficha?.abonos.find((abono) => abono.id === abonoId)?.eventoCreacion;
    expect(eventoCreacion).toMatchObject({ cambios: [{ quedaria: "Anulado: deja de contar en las cifras" }] });

    await deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId: eventoCreacion!.id } });
    expect((await db.select().from(abonos).where(eq(abonos.id, abonoId)))[0].anuladoEn).not.toBeNull();
    expect((await db.select({ etapa: deals.etapa }).from(deals).where(eq(deals.id, dealId)))[0].etapa).toBe("atendido");
  });

  // Falla si el alta de un pago ya anulado sin pasar por deshacer ofrece un botón que siempre responde «ya está anulado».
  it("no ofrece deshacer el alta de un pago que ya está anulado", async () => {
    const dealId = await deal();
    await db.update(deals).set({ etapa: "ganado_parcial", valorVendidoUsd: "1000" }).where(eq(deals.id, dealId));
    const linea = await lineaConCupoDePrueba(db, dealId);
    const abonoId = await crearConRastro(
      { db, tabla: abonos, nombreTabla: "abonos", actorId: autor, etiqueta: "Lead" },
      { dealId, lineaId: linea.id, programId, fecha: "2026-11-03", monto: "300", moneda: "USD", registradoPorUserId: autor, origen: "app" },
    );
    const alta = async () => (await eventosDeshacibles(db, actor(autor), dealId)).find((fila) => fila.tabla === "abonos" && fila.esCreacion);
    expect((await alta())?.puedeDeshacer).toBe(true);
    await anularAbono(db, actor(autor), { abonoId });
    expect((await alta())?.puedeDeshacer).toBe(false);
  });

  // Falla si un cambio viejo con una columna que ya no existe muestra un botón que siempre responde error.
  it("un cambio con un campo retirado no se ofrece", async () => {
    const dealId = await deal();
    await editarConRastro({ db, tabla: deals, nombreTabla: "deals", actorId: autor, etiqueta: "Lead" }, dealId, { acuerdoPago: "Dos cuotas", areaDeclaradaId: crypto.randomUUID() });
    const eventos = await eventosDeshacibles(db, actor(autor), dealId);
    expect(eventos.find((fila) => fila.resumen.some((cambio) => cambio.campo === "acuerdoPago"))?.puedeDeshacer).toBe(false);
  });

  // Falla si llenar un campo vacío de un registro que creó el sistema se toma por su alta: anular le quitaba el dueño al
  // deal, o el Grain a la cita, y decía que quedó anulado.
  it("anular un registro que creó el sistema lo anula a él, no a la primera edición de una persona", async () => {
    const dealId = await crearConRastro(
      { db, tabla: deals, nombreTabla: "deals", actorId: null, etiqueta: "Lead", desdeElMotor: true },
      { leadId, programId, etapa: "en_gestion" },
    );
    await cambiarDuenoDeal(db, { dealId, ownerActual: null, ownerNuevo: dueno, actorId: gerente, etiqueta: "Lead" });
    const callId = await crearConRastro(
      { db, tabla: calls, nombreTabla: "calls", actorId: null, etiqueta: "Lead" },
      { dealId, programId, origen: "calendly", resultado: "agendada", closerUserId: dueno },
    );
    const linkGrain = "https://grain.com/share/prueba";
    await editarConRastro({ db, tabla: calls, nombreTabla: "calls", actorId: dueno, etiqueta: "Lead" }, callId, { linkGrain });

    // Una cita de Calendly con deal se anula (546): queda anulada ella, con el Grain que la persona le puso.
    await anularLlamadaComo(db, actor(gerente, "gerente"), { callId }, { origen: "app" });
    expect((await db.select().from(calls).where(eq(calls.id, callId)))[0]).toMatchObject({ linkGrain, anuladoPor: gerente });

    await anularDealComo(db, actor(gerente, "gerente"), { dealId }, { origen: "app" });
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0]).toMatchObject({ ownerUserId: dueno, anuladoPor: gerente });
  });

  it("un campo contable del abono no se ofrece ni se restaura en crudo", async () => {
    const dealId = await deal();
    const linea = await lineaConCupoDePrueba(db, dealId);
    const abonoId = await crearConRastro(
      { db, tabla: abonos, nombreTabla: "abonos", actorId: autor, etiqueta: "Lead" },
      { dealId, lineaId: linea.id, programId, fecha: "2026-11-03", monto: "300", moneda: "USD", registradoPorUserId: autor },
    );
    await editarConRastro({ db, tabla: abonos, nombreTabla: "abonos", actorId: autor, etiqueta: "Lead" }, abonoId, { monto: "400" });
    const changeLogId = await eventoEditado("abonos", abonoId, "monto");
    const ofrecido = (await eventosDeshacibles(db, actor(autor), dealId)).find((evento) => evento.id === changeLogId);
    expect(ofrecido?.puedeDeshacer).toBe(false);
    const e = await error(deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId } }));
    expect(e).toMatchObject({ status: 409, message: "Un pago mal registrado se deshace anulando el abono." });
    expect((await db.select({ monto: abonos.monto }).from(abonos).where(eq(abonos.id, abonoId)))[0].monto).toBe("400.00");
  });

  // Falla si el aviso confirmado que acompaña al comprobante bloquea deshacerlo: el botón se ofrecía y respondía con error.
  it("un comprobante repetido que se confirmó se puede deshacer sin anular el abono", async () => {
    const comprobanteUrl = "https://drive.google.com/pago-compartido";
    const [otroLead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "otro@correo.co" }).returning();
    const [otroDeal] = await db.insert(deals).values({ leadId: otroLead.id, programId, ownerUserId: dueno, etapa: "atendido" }).returning();
    const otraLinea = await lineaConCupoDePrueba(db, otroDeal.id);
    await db.insert(abonos).values({ dealId: otroDeal.id, lineaId: otraLinea.id, programId, fecha: "2026-11-03", monto: "300", registradoPorUserId: dueno, comprobanteUrl });
    const dealId = await deal();
    const linea = await lineaConCupoDePrueba(db, dealId);
    const abonoId = await crearConRastro(
      { db, tabla: abonos, nombreTabla: "abonos", actorId: autor, etiqueta: "Lead" },
      { dealId, lineaId: linea.id, programId, fecha: "2026-11-03", monto: "300", moneda: "USD", registradoPorUserId: autor },
    );
    await pegarComprobante(db, actor(autor), { abonoId, comprobanteUrl, confirmarComprobanteRepetido: true });

    await deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId: await evento("abonos", abonoId, "comprobanteUrl") } });

    expect((await db.select().from(abonos).where(eq(abonos.id, abonoId)))[0]).toMatchObject({ comprobanteUrl: null, anuladoEn: null });
  });

  it("Calendly no restaura su hora; una llamada CRM sí", async () => {
    const dealId = await deal();
    const anterior = new Date("2026-11-05T15:00:00Z");
    const nueva = new Date("2026-11-06T15:00:00Z");
    for (const origen of ["calendly", "crm"] as const) {
      const callId = await crearConRastro(
        { db, tabla: calls, nombreTabla: "calls", actorId: autor, etiqueta: "Lead" },
        { dealId, programId, origen, resultado: "agendada", fechaAgenda: anterior },
      );
      await editarConRastro({ db, tabla: calls, nombreTabla: "calls", actorId: autor, etiqueta: "Lead" }, callId, { fechaAgenda: nueva });
      const changeLogId = await eventoEditado("calls", callId, "fechaAgenda");
      const eventoVisible = (await eventosDeshacibles(db, actor(autor), dealId)).find((evento) => evento.id === changeLogId);
      expect(eventoVisible?.puedeDeshacer).toBe(origen === "crm");
      if (origen === "calendly") {
        expect((await error(deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId } }))).message)
          .toBe("La hora de la cita la manda Calendly; se reagenda.");
      } else {
        await deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId } });
        expect((await db.select({ fecha: calls.fechaAgenda }).from(calls).where(eq(calls.id, callId)))[0].fecha).toEqual(anterior);
      }
    }
  });

  it("restaura resultados corregibles por el dominio y rechaza un resultado actual no corregible", async () => {
    const dealId = await deal();
    const callId = await crearConRastro(
      { db, tabla: calls, nombreTabla: "calls", actorId: autor, etiqueta: "Lead" },
      { dealId, programId, origen: "crm", resultado: "show", fechaAgenda: new Date("2026-11-01T15:00:00Z"), closerUserId: autor },
    );
    await editarConRastro({ db, tabla: calls, nombreTabla: "calls", actorId: autor, etiqueta: "Lead" }, callId, { resultado: "no_show" });
    await deshacerEvento(db, actor(autor), {
      dealId,
      evento: { tipo: "cambio", changeLogId: await eventoEditado("calls", callId, "resultado") },
      motivo: "Resultado equivocado",
    });
    expect((await db.select({ resultado: calls.resultado }).from(calls).where(eq(calls.id, callId)))[0].resultado).toBe("show");

    const otro = await crearConRastro(
      { db, tabla: calls, nombreTabla: "calls", actorId: autor, etiqueta: "Lead" },
      { dealId, programId, origen: "crm", resultado: "show", closerUserId: autor },
    );
    await editarConRastro({ db, tabla: calls, nombreTabla: "calls", actorId: autor, etiqueta: "Lead" }, otro, { resultado: "agendada" });
    const changeLogId = await eventoEditado("calls", otro, "resultado");
    expect((await eventosDeshacibles(db, actor(autor), dealId)).find((evento) => evento.id === changeLogId)?.puedeDeshacer).toBe(false);
    expect((await error(deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId } }))).status).toBe(409);
  });

  it("al deshacer una sola falla (no_show) limpia Re-agenda", async () => {
    const { dealId, callId } = await dealConCita();
    await marcarFallida(db, actor(autor), { callId, resultado: "no_show" });

    await deshacerEvento(db, actor(autor), {
      dealId,
      evento: { tipo: "cambio", changeLogId: await eventoEditado("calls", callId, "resultado") },
    });

    expect((await db.select({ resultado: calls.resultado }).from(calls).where(eq(calls.id, callId)))[0].resultado).toBe("agendada");
    expect((await db.select({ pendiente: deals.pendiente }).from(deals).where(eq(deals.id, dealId)))[0].pendiente).toBeNull();
  });

  // Falla si deshacer Agendado → Atendido devuelve la etapa y deja la llamada Realizada (554): el deal en Agendado con su
  // cita dada por hecha, que la bandeja ya no pide marcar. La marca queda deshecha una sola vez.
  it("deshacer Agendado → Atendido deja la llamada como estaba antes del movimiento", async () => {
    const { dealId, callId } = await dealConCita();
    await db.update(calls).set({ fechaAgenda: new Date("2026-09-15T15:00:00Z") }).where(eq(calls.id, callId));
    await moverEtapa(db, { dealId, a: "atendido", actor: { tipo: "usuario", ...actor(autor) } });
    const [movimiento] = await db.select({ id: dealEtapaHistorial.id }).from(dealEtapaHistorial)
      .where(and(eq(dealEtapaHistorial.dealId, dealId), eq(dealEtapaHistorial.a, "atendido")));
    const pedido = { dealId, evento: { tipo: "etapa" as const, id: movimiento.id, a: "agendado" as const } };

    expect(await deshacerEvento(db, actor(autor), pedido)).toHaveLength(1);

    expect((await db.select({ resultado: calls.resultado, fechaLlamada: calls.fechaLlamada }).from(calls).where(eq(calls.id, callId)))[0])
      .toEqual({ resultado: "agendada", fechaLlamada: null });
    const deshechos = (await eventosDeshacibles(db, actor(autor), dealId)).filter((evento) => evento.deshecho);
    expect(deshechos.map((evento) => [evento.tabla, evento.puedeDeshacer]).sort()).toEqual([["calls", false], ["deal_etapa_historial", false]]);
    expect((await error(deshacerEvento(db, actor(autor), pedido))).status).toBe(409);
  });

  // Falla si deshacer Agendado → Atendido pisa lo que se corrigió después en la llamada (un no show) y lo pierde (554).
  it("deshacer Agendado → Atendido no pisa un resultado corregido después", async () => {
    const { dealId, callId } = await dealConCita();
    await db.update(calls).set({ fechaAgenda: new Date("2026-09-15T15:00:00Z") }).where(eq(calls.id, callId));
    await moverEtapa(db, { dealId, a: "atendido", actor: { tipo: "usuario", ...actor(autor) } });
    const [movimiento] = await db.select({ id: dealEtapaHistorial.id }).from(dealEtapaHistorial)
      .where(and(eq(dealEtapaHistorial.dealId, dealId), eq(dealEtapaHistorial.a, "atendido")));
    const [motivo] = await db.insert(motivos).values({ nombre: "No asistió", tipo: "reagenda" }).returning();
    await corregirResultado(db, actor(autor), { callId, resultado: "no_show", motivo: "No se conectó", motivoReagendaId: motivo.id });

    const avisos = await deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "etapa", id: movimiento.id, a: "agendado" } });

    expect(avisos).toEqual(["La llamada cambió después de ese movimiento: queda como está."]);
    expect((await db.select({ resultado: calls.resultado }).from(calls).where(eq(calls.id, callId)))[0].resultado).toBe("no_show");
  });

  it("con dos no shows, deshacer uno conserva Re-agenda", async () => {
    const { dealId, callId } = await dealConCita();
    await marcarFallida(db, actor(autor), { callId, resultado: "no_show" });
    const primerEvento = await eventoEditado("calls", callId, "resultado");
    const segundoCallId = await crearConRastro(
      { db, tabla: calls, nombreTabla: "calls", actorId: autor, etiqueta: "Lead" },
      { dealId, programId, origen: "crm", resultado: "agendada", closerUserId: autor },
    );
    await marcarFallida(db, actor(autor), { callId: segundoCallId, resultado: "no_show" });

    await deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId: primerEvento } });

    expect((await db.select({ pendiente: deals.pendiente }).from(deals).where(eq(deals.id, dealId)))[0].pendiente).toBe("reagenda");
  });

  it("restaura el pendiente anterior al no show", async () => {
    const { dealId, callId } = await dealConCita({ etapa: "atendido", pendiente: "seguimiento" });
    const [motivo] = await db.insert(motivos).values({ nombre: "No asistió", tipo: "reagenda" }).returning();
    await marcarFallida(db, actor(autor), { callId, resultado: "no_show", motivoId: motivo.id });

    await deshacerEvento(db, actor(autor), {
      dealId,
      evento: { tipo: "cambio", changeLogId: await eventoEditado("calls", callId, "resultado") },
    });

    expect((await db.select({ pendiente: deals.pendiente }).from(deals).where(eq(deals.id, dealId)))[0].pendiente).toBe("seguimiento");
  });

  it("un closer ajeno no deshace la llamada fallida ni su Re-agenda", async () => {
    const { dealId, callId } = await dealConCita();
    await marcarFallida(db, actor(autor), { callId, resultado: "no_show" });
    const changeLogId = await eventoEditado("calls", callId, "resultado");
    const antes = {
      deal: (await db.select().from(deals).where(eq(deals.id, dealId)))[0],
      call: (await db.select().from(calls).where(eq(calls.id, callId)))[0],
      reversiones: await db.select().from(reversiones),
    };

    expect((await error(deshacerEvento(db, actor(ajeno), {
      dealId,
      evento: { tipo: "cambio", changeLogId },
    }))).status).toBe(403);
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0]).toEqual(antes.deal);
    expect((await db.select().from(calls).where(eq(calls.id, callId)))[0]).toEqual(antes.call);
    expect(await db.select().from(reversiones)).toEqual(antes.reversiones);
  });

  it("un choque de otro índice único no se traduce como evento ya deshecho", async () => {
    const dealId = await deal();
    const linea = await lineaConCupoDePrueba(db, dealId);
    const archivoId = crypto.randomUUID();
    await db.insert(archivos).values({
      id: archivoId, programId, ruta: `${archivoId}.png`, tipoMime: "image/png", bytes: 8,
      estado: "listo", subidoPorUserId: autor,
    });
    const primero = await crearConRastro(
      { db, tabla: abonos, nombreTabla: "abonos", actorId: autor, etiqueta: "Lead" },
      { dealId, lineaId: linea.id, programId, fecha: "2026-11-03", monto: "100", moneda: "USD", registradoPorUserId: autor },
    );
    await editarConRastro({ db, tabla: abonos, nombreTabla: "abonos", actorId: autor, etiqueta: "Lead" }, primero, { comprobanteArchivoId: archivoId });
    await editarConRastro({ db, tabla: abonos, nombreTabla: "abonos", actorId: autor, etiqueta: "Lead" }, primero, { comprobanteArchivoId: null });
    await crearConRastro(
      { db, tabla: abonos, nombreTabla: "abonos", actorId: autor, etiqueta: "Lead" },
      { dealId, lineaId: linea.id, programId, fecha: "2026-11-03", monto: "50", moneda: "USD", registradoPorUserId: autor, comprobanteArchivoId: archivoId },
    );
    const filas = await db.select().from(changeLog).where(and(
      eq(changeLog.registroId, primero), eq(changeLog.campo, "comprobanteArchivoId"),
    ));
    const cambio = filas.find((fila) => fila.valorAnterior === archivoId && fila.valorNuevo === null)!;
    const e = await error(deshacerEvento(db, actor(autor), {
      dealId,
      evento: { tipo: "cambio", changeLogId: cambio.id },
    }));
    expect(e.message).not.toBe("Esto ya se deshizo.");
    expect(e).not.toBeInstanceOf(ErrorDeApp);
    expect(await db.select().from(reversiones).where(eq(reversiones.eventoId, cambio.id))).toHaveLength(0);
  });

  it("valida la fecha límite anterior antes de restaurarla", async () => {
    const [cohorte] = await insertarCiclosDePrueba(db, {
      programId, codigo: "LIM", metaCupos: 10, fechaInicioVentas: "2026-10-01", fechaCierreVentas: "2026-11-15", fechaInicioClases: "2026-11-20",
    });
    // El inicio de clases del ciclo se lee de sus SKUs (525 fase 2b).
    await skuVirtualDePrueba(db, cohorte.id);
    const dealId = await deal();
    await db.update(deals).set({ cohortId: cohorte.id, fechaLimitePago: "2026-12-01" }).where(eq(deals.id, dealId));
    await editarConRastro({ db, tabla: deals, nombreTabla: "deals", actorId: autor, etiqueta: "Lead" }, dealId, { fechaLimitePago: "2026-11-10" });
    const changeLogId = await eventoEditado("deals", dealId, "fechaLimitePago");
    const e = await error(deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId } }));
    expect(e.status).toBe(422);
    expect((await db.select({ fecha: deals.fechaLimitePago }).from(deals).where(eq(deals.id, dealId)))[0].fecha).toBe("2026-11-10");
    expect(await db.select().from(reversiones)).toHaveLength(0);
  });
});

describe("deshacer una anulación", () => {
  const RANGO = { desde: "2026-01-01", hasta: "2026-12-31" };
  type Pedido = { dealId: string; registroId: string; quien?: ReturnType<typeof actor> };
  type Anulable = Pedido & { anular: () => Promise<unknown> };

  const filaDeDeal = async (dealId: string) => (await db.select().from(deals).where(eq(deals.id, dealId)))[0];
  const enTransaccion = <T>(fn: (tx: Db) => Promise<T>) =>
    (db as unknown as { transaction: (fn: (tx: Db) => Promise<T>) => Promise<T> }).transaction(fn);

  /** Lo que el Hub y la ficha cuentan de este deal, y qué registros suyos están vigentes. */
  async function loQueCuenta(dealId: string) {
    const { etapa, pendiente, cohortId, valorVendidoUsd, fechaLimitePago, anuladoEn, cortesia } = await filaDeDeal(dealId);
    const ids = (filas: { id: string }[]) => filas.map((fila) => fila.id).sort();
    return {
      etapa, pendiente, cohortId, valorVendidoUsd, fechaLimitePago, anuladoEn, cortesia,
      saldo: (await saldosDeDeals(db, [dealId])).get(dealId),
      comision: (await comisionesDeDeals(db, [dealId])).get(dealId),
      ventas: await ventasConDiaEn(db, RANGO),
      entroACaja: await cajaRecaudada({ programId, rango: RANGO }, db),
      vigentes: {
        lineas: (await db.select().from(dealLineas).where(and(eq(dealLineas.dealId, dealId), vigente(dealLineas))))
          .map((linea) => `${linea.id}: comisión ${linea.comisionPorcentaje}`).sort(),
        abonos: ids(await db.select().from(abonos).where(and(eq(abonos.dealId, dealId), vigente(abonos)))),
        llamadas: ids(await db.select().from(calls).where(and(eq(calls.dealId, dealId), vigente(calls)))),
        actividades: ids(await db.select().from(dealActividades).where(and(eq(dealActividades.dealId, dealId), vigente(dealActividades)))),
      },
    };
  }

  const plataforma = async () => (await db.insert(plataformasPago).values({ nombre: "Plataforma de la venta" }).returning())[0].id;

  const COMPROBANTE = "https://drive.google.com/venta";

  async function venta(montos: string[] = ["300"]) {
    const dealId = await deal();
    await db.update(deals).set({ etapa: "atendido", valorVendidoUsd: "1000" }).where(eq(deals.id, dealId));
    const linea = await lineaConCupoDePrueba(db, dealId);
    const plataformaId = await plataforma();
    const pagar = async (valor: string, dia = "2026-11-03") => (await registrarAbono(db, actor(autor), {
      dealId, fecha: dia, monto: valor, plataformaId, comprobanteUrl: COMPROBANTE, confirmarSobrepago: true,
    })).abonoId;
    const abonoIds: string[] = [];
    for (const valor of montos) abonoIds.push(await pagar(valor));
    return { dealId, lineaId: linea.id, abonoIds, pagar };
  }

  const llamada = (dealId: string, actorId: string | null = autor, valores: Partial<typeof calls.$inferInsert> = {}) => crearConRastro(
    { db, tabla: calls, nombreTabla: "calls", actorId, etiqueta: "Lead" },
    { dealId, programId, origen: "crm", resultado: "agendada", closerUserId: autor, ...valores },
  );

  const anularSuLinea = async (dealId: string, lineaId: string, quien = actor(autor)) => {
    const fila = await filaDeDeal(dealId);
    return enTransaccion((tx) => anularLinea(tx, { deal: fila, lineaId, rol: quien.rol, actorId: quien.userId, etiqueta: "Lead" }));
  };

  const otroSku = async () => skuVirtualDePrueba(db, (await insertarCiclosDePrueba(db, { programId, codigo: "C9" }))[0].id);

  const asignarSku = async (dealId: string, skuId: string, confirmarRepetido?: boolean) => {
    const fila = await filaDeDeal(dealId);
    return (await enTransaccion((tx) => asignarLineaYRecalcular(tx, { deal: fila, skuId, confirmarRepetido, actorId: autor, etiqueta: "Lead" }))).id;
  };

  /** El lead vuelve cuando los demás SKUs ya cerraron ventas: la propuesta sin pagar del deal pasa a `nuevo`. Devuelve el anterior. */
  async function elLeadVuelve(dealId: string, nuevo: typeof skus.$inferSelect) {
    const [anterior] = await db.update(skus).set({ fechaCierreVentas: "2098-12-31" }).where(ne(skus.id, nuevo.id)).returning();
    await db.update(skus).set({ predeterminado: true }).where(eq(skus.id, nuevo.id));
    await pasarAlSkuQueVende(db, { dealId, regreso: new Date("2099-01-05T15:00:00Z"), etiqueta: "Lead" });
    return anterior;
  }

  const YA_PASO = "2025-01-10T15:00:00Z";
  const POR_VENIR = new Date("2099-01-10T15:00:00Z");

  /** Dos citas sin marcar que conviven: una que ya pasó y otra por venir. */
  async function dosCitas() {
    const dealId = await deal();
    return {
      dealId,
      vencida: await llamada(dealId, autor, { fechaAgenda: new Date(YA_PASO) }),
      porVenir: await llamada(dealId, autor, { fechaAgenda: POR_VENIR }),
    };
  }

  /** La anulación que el registro tiene hoy: la que nadie ha deshecho. */
  async function anulacionDe({ dealId, registroId, quien = actor(autor) }: Pedido): Promise<EventoDeshacible> {
    const eventos = await eventosDeshacibles(db, quien, dealId);
    const anulacion = eventos.find((fila) => fila.registroId === registroId && fila.anulacion && !fila.deshecho);
    if (!anulacion) throw new Error("El registro no tiene una anulación por deshacer.");
    return anulacion;
  }

  const recuperar = async (pedido: Pedido, reservas?: ReservasDeCitas) => deshacerEvento(
    db, pedido.quien ?? actor(autor), { dealId: pedido.dealId, evento: { tipo: "cambio", changeLogId: (await anulacionDe(pedido)).id } }, { reservas },
  );

  /** Lo que la ficha dice antes de confirmar de las anulaciones del deal. */
  const avisosAntes = async (dealId: string) => (await fichaDeDeal(db, programId, dealId, false, actor(autor)))!.log
    .flatMap((fila) => fila.tipo === "cambio" && fila.gesto === "anulacion" ? fila.deshacer?.avisos ?? [] : []);

  const movimientos = (dealId: string) => db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, dealId));

  const ANULABLES: [string, () => Promise<Anulable>][] = [
    ["el abono que abrió la venta", async () => {
      const { dealId, abonoIds: [registroId] } = await venta();
      return { dealId, registroId, anular: () => anularAbono(db, actor(autor), { abonoId: registroId }) };
    }],
    ["el abono que completó la venta", async () => {
      const { dealId, abonoIds: [, registroId] } = await venta(["300", "700"]);
      return { dealId, registroId, anular: () => anularAbono(db, actor(autor), { abonoId: registroId }) };
    }],
    ["el único abono de una venta directa, que no tiene dueño", async () => {
      const [ciclo] = await insertarCiclosDePrueba(db, { programId, codigo: "C1" });
      await skuVirtualDePrueba(db, ciclo.id);
      const dealId = await deal(null);
      await db.update(deals).set({ etapa: "calificado", cohortId: ciclo.id }).where(eq(deals.id, dealId));
      const { abonoId: registroId } = await registrarVentaDeLaPasarela(db, {
        dealId, monto: "1000", moneda: "USD", plataformaId: await plataforma(), fecha: "2026-11-03", origen: "hotmart", referenciaExterna: "compra",
      });
      const quien = actor(gerente, "gerente");
      return { dealId, registroId, quien, anular: () => anularAbono(db, quien, { abonoId: registroId }) };
    }],
    ["el abono de un deal en Cierre Perdido", async () => {
      const { dealId, abonoIds: [registroId] } = await venta();
      const [motivo] = await db.insert(motivos).values({ nombre: "Se arrepintió", tipo: "perdida" }).returning();
      await moverEtapa(db, { dealId, a: "cierre_perdido", actor: { tipo: "usuario", ...actor(autor) }, motivoId: motivo.id });
      return { dealId, registroId, anular: () => anularAbono(db, actor(autor), { abonoId: registroId }) };
    }],
    ["el único abono de un deal en A futuro, con su % de comisión", async () => {
      const { dealId, abonoIds: [registroId] } = await venta();
      const [motivo] = await db.insert(motivos).values({ nombre: "Viaja después", tipo: "a_futuro" }).returning();
      await moverEtapa(db, { dealId, a: "a_futuro", actor: { tipo: "usuario", ...actor(autor) }, motivoId: motivo.id });
      return { dealId, registroId, anular: () => anularAbono(db, actor(autor), { abonoId: registroId }) };
    }],
    ["una línea con su abono, que además bajó la fecha límite de pago", async () => {
      const [ciclo] = await insertarCiclosDePrueba(db, { programId, codigo: "C1", fechaInicioClases: "2026-12-15" });
      await db.insert(skus).values({
        programId, cohortId: ciclo.id, nombre: "Presencial", slug: "presencial", codigo: "presencial_c1", precioListaUsd: "1000", fechaInicioClases: "2026-11-20",
      });
      const { dealId, lineaId: registroId } = await venta();
      await db.update(deals).set({ fechaLimitePago: "2026-12-10" }).where(eq(deals.id, dealId));
      return {
        dealId, registroId,
        anular: async () => {
          await anularSuLinea(dealId, registroId);
          expect((await filaDeDeal(dealId)).fechaLimitePago).toBe("2026-11-20");
        },
      };
    }],
    ["la línea sin pagar de un deal con varias", async () => {
      const { dealId } = await venta(["1000"]);
      const registroId = await asignarSku(dealId, (await otroSku()).id);
      return { dealId, registroId, anular: () => anularSuLinea(dealId, registroId) };
    }],
    ["una línea que ya convivía con otra del mismo SKU", async () => {
      const { dealId } = await venta(["1000"]);
      const sku = await otroSku();
      await asignarSku(dealId, sku.id);
      // Dato antiguo: `insertarLinea` rechaza repetir el SKU sin `confirmarRepetido`; esta fila se inserta directa para tener las dos juntas.
      const [repetida] = await db.insert(dealLineas).values({
        dealId, programId: sku.programId, skuId: sku.id, precioListaUsd: sku.precioListaUsd, valorVendidoUsd: sku.precioListaUsd,
      }).returning();
      const registroId = repetida.id;
      const rastro = { actorId: autor, etiqueta: "Lead" };
      await enTransaccion(async (tx) => {
        await recalcularDealPorLineas(tx, dealId, rastro);
        await actualizarVentaTrasCambiarLineas(tx, dealId, rastro);
      });
      return { dealId, registroId, anular: () => anularSuLinea(dealId, registroId) };
    }],
    ["la línea de una cortesía", async () => {
      const { dealId, lineaId: registroId } = await venta([]);
      const quien = actor(gerente, "gerente");
      await marcarCortesia(db, quien, { dealId });
      return { dealId, registroId, quien, anular: () => anularSuLinea(dealId, registroId, quien) };
    }],
    ["una cita deshaciendo su alta", async () => {
      const { dealId, callId: registroId } = await dealConCita();
      const changeLogId = await evento("calls", registroId, "dealId");
      return { dealId, registroId, anular: () => deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId } }) };
    }],
    ["una cita que creó el sistema", async () => {
      const dealId = await deal();
      const registroId = await llamada(dealId, null);
      return { dealId, registroId, anular: () => anularLlamadaComo(db, actor(gerente, "gerente"), { callId: registroId }, { origen: "app" }) };
    }],
    ["una cita vencida, con otra por venir", async () => {
      const { dealId, vencida: registroId } = await dosCitas();
      return { dealId, registroId, anular: () => anularLlamada(db, actor(autor), { callId: registroId }) };
    }],
    ["una cita por venir, con otra vencida", async () => {
      const { dealId, porVenir: registroId } = await dosCitas();
      return { dealId, registroId, anular: () => anularLlamada(db, actor(autor), { callId: registroId }) };
    }],
    ["una actividad", async () => {
      const dealId = await deal();
      const registroId = await crearConRastro(
        { db, tabla: dealActividades, nombreTabla: "deal_actividades", actorId: autor, etiqueta: "Lead" },
        { dealId, tipo: "contacto", userId: autor, nota: "Contestó" },
      );
      return { dealId, registroId, anular: () => anularActividad(db, actor(autor), { actividadId: registroId }) };
    }],
    ["un deal con su cita", async () => {
      const { dealId } = await dealConCita();
      return { dealId, registroId: dealId, anular: () => anularDealComo(db, actor(gerente, "gerente"), { dealId }, { origen: "app" }) };
    }],
    ["un deal perdido cuyo envío de origen comparte otro deal abierto del mismo lead, como deja la migración", async () => {
      const [fuente] = await db.insert(sources).values({ programId, nombre: "Formulario" }).returning();
      const [envio] = await db.insert(submissions).values({
        leadId, sourceId: fuente.id, token: crypto.randomUUID(), fechaEnvio: new Date("2026-11-01T15:00:00Z"),
      }).returning();
      const dealId = await deal();
      await db.update(deals).set({ etapa: "cierre_perdido", submissionOrigenId: envio.id }).where(eq(deals.id, dealId));
      await db.update(deals).set({ submissionOrigenId: envio.id }).where(eq(deals.id, await deal()));
      return { dealId, registroId: dealId, anular: () => anularDeal(db, actor(autor), { dealId }) };
    }],
  ];

  // Falla si recuperar deja otra etapa, saldo, comisión, fecha límite, Ventas o Entró a caja, o si olvida algo que cayó con el
  // registro: el Hub contaría una venta de menos (o de más) por un error que la persona creyó corregido. También si una cita
  // vencida no se puede recuperar porque hay otra por venir, o al revés, y si un movimiento de etapa que escribió no dice que
  // salió de un deshacer.
  it.each(ANULABLES)("anular y recuperar %s deja todo como estaba", async (_nombre, crear) => {
    const { anular, ...pedido } = await crear();
    const antes = await loQueCuenta(pedido.dealId);
    await anular();
    expect(await loQueCuenta(pedido.dealId)).not.toEqual(antes);
    expect((await anulacionDe(pedido)).puedeDeshacer).toBe(true);
    const previos = (await movimientos(pedido.dealId)).map((fila) => fila.id);
    await recuperar(pedido);
    expect(await loQueCuenta(pedido.dealId)).toEqual(antes);
    expect((await movimientos(pedido.dealId)).filter((fila) => !previos.includes(fila.id) && fila.reversionId == null)).toEqual([]);
  });

  // Falla si deshacer el pago que abrió la venta deja congelado el % de comisión (el pago real siguiente cobraría el % de
  // otro día), o si recuperar esa anulación congela el % de hoy del SKU en vez del de la venta y cambia la comisión del closer.
  it("deshacer el pago que abrió la venta suelta el % de comisión y recuperarlo devuelve el de la venta", async () => {
    const { dealId, lineaId, pagar } = await venta([]);
    const comision = async () => {
      const { vigentes, comision: total } = await loQueCuenta(dealId);
      return { lineas: vigentes.lineas, total };
    };
    const antes = await comision();
    const abonoId = await pagar("300");
    const vendida = await comision();
    await deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId: await evento("abonos", abonoId, "dealId") } });
    expect(await comision()).toEqual(antes);

    const [{ skuId }] = await db.select({ skuId: dealLineas.skuId }).from(dealLineas).where(eq(dealLineas.id, lineaId));
    await db.update(skus).set({ comisionPorcentaje: "25" }).where(eq(skus.id, skuId));
    await recuperar({ dealId, registroId: abonoId });
    expect(await comision()).toEqual(vendida);
  });

  // Falla si, con dos pagos deshechos, recuperar primero el más antiguo (su anulación no soltó el %: el deal seguía vendido)
  // congela el % de hoy del SKU en vez del que soltó la anulación del segundo.
  it("con dos pagos deshechos, recuperar primero el más antiguo devuelve el % de la venta", async () => {
    const { dealId, lineaId, abonoIds } = await venta(["300", "200"]);
    const vendida = (await loQueCuenta(dealId)).comision;
    for (const pago of abonoIds) {
      await deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId: await evento("abonos", pago, "dealId") } });
    }
    const [{ skuId }] = await db.select({ skuId: dealLineas.skuId }).from(dealLineas).where(eq(dealLineas.id, lineaId));
    await db.update(skus).set({ comisionPorcentaje: "30" }).where(eq(skus.id, skuId));
    await recuperar({ dealId, registroId: abonoIds[0] });
    expect((await loQueCuenta(dealId)).comision).toEqual(vendida);
  });

  // Falla si recuperar el pago de una venta deshecha no devuelve su % cuando el deal se perdió mientras tanto: la línea queda
  // vacía y la venta siguiente congela el % de ese día.
  it("recuperar el pago de una venta que se perdió mientras tanto devuelve el % de la venta", async () => {
    const { dealId, lineaId, abonoIds: [registroId] } = await venta();
    const vendida = (await loQueCuenta(dealId)).vigentes.lineas;
    await anularAbono(db, actor(autor), { abonoId: registroId });
    const [motivo] = await db.insert(motivos).values({ nombre: "No le alcanza", tipo: "perdida" }).returning();
    await moverEtapa(db, { dealId, a: "cierre_perdido", actor: { tipo: "usuario", ...actor(autor) }, motivoId: motivo.id });
    const [{ skuId }] = await db.select({ skuId: dealLineas.skuId }).from(dealLineas).where(eq(dealLineas.id, lineaId));
    await db.update(skus).set({ comisionPorcentaje: "25" }).where(eq(skus.id, skuId));

    await recuperar({ dealId, registroId });

    expect((await loQueCuenta(dealId)).vigentes.lineas).toEqual(vendida);
  });

  // Falla si la línea que pasó a otro SKU mientras la venta estaba deshecha recupera el % del SKU anterior: el aviso dice
  // que vuelve pagando el SKU nuevo, con su precio y su comisión.
  it("recuperar el pago de una línea que pasó a otro SKU le congela el % del SKU nuevo", async () => {
    const { dealId, lineaId, abonoIds: [registroId] } = await venta();
    await anularAbono(db, actor(autor), { abonoId: registroId });
    const nuevo = await otroSku();
    await db.update(skus).set({ comisionPorcentaje: "40" }).where(eq(skus.id, nuevo.id));
    await elLeadVuelve(dealId, nuevo);

    await recuperar({ dealId, registroId });

    expect((await db.select({ skuId: dealLineas.skuId, comision: dealLineas.comisionPorcentaje }).from(dealLineas)
      .where(eq(dealLineas.id, lineaId)))[0]).toEqual({ skuId: nuevo.id, comision: "40.00" });
  });

  // Falla si el % que `pasarAlSkuQueVende` vacía al cambiar el SKU se lee como soltado y recuperar le devuelve a la línea el
  // % del SKU anterior. Pasa cuando la línea aún tenía el % congelado al volver el lead (un pago anulado en A futuro).
  it("recuperar un pago anulado en A futuro, con la línea ya en otro SKU, no le devuelve el % del anterior", async () => {
    const { dealId, lineaId, abonoIds: [registroId] } = await venta();
    const comoAutor = { tipo: "usuario", ...actor(autor) } as const;
    const motivo = async (tipo: "a_futuro" | "recuperacion") =>
      (await db.insert(motivos).values({ nombre: `Motivo ${tipo}`, tipo }).returning())[0].id;
    await moverEtapa(db, { dealId, a: "a_futuro", actor: comoAutor, motivoId: await motivo("a_futuro") });
    await anularAbono(db, actor(autor), { abonoId: registroId });
    const nuevo = await otroSku();
    await db.update(skus).set({ comisionPorcentaje: "40" }).where(eq(skus.id, nuevo.id));
    await elLeadVuelve(dealId, nuevo);
    await moverEtapa(db, { dealId, a: "en_gestion", actor: comoAutor, motivoId: await motivo("recuperacion") });

    await recuperar({ dealId, registroId });

    // Fuera de la venta la línea no tiene %: la próxima venta congela el del SKU nuevo.
    expect((await db.select({ skuId: dealLineas.skuId, comision: dealLineas.comisionPorcentaje }).from(dealLineas)
      .where(eq(dealLineas.id, lineaId)))[0]).toEqual({ skuId: nuevo.id, comision: null });
  });

  // Falla si, con la venta deshecha y un pago posterior que la reabrió con el % de ese día, recuperar los pagos originales
  // deja ese %: la venta vuelve a abrirse en su fecha original y el pago que la abre fija el %.
  it("recuperar los pagos que abrieron la venta antes de un pago posterior devuelve su %", async () => {
    const { dealId, lineaId, abonoIds, pagar } = await venta(["100", "150"]);
    const vendida = (await loQueCuenta(dealId)).comision;
    for (const pago of abonoIds) {
      await deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId: await evento("abonos", pago, "dealId") } });
    }
    const [{ skuId }] = await db.select({ skuId: dealLineas.skuId }).from(dealLineas).where(eq(dealLineas.id, lineaId));
    await db.update(skus).set({ comisionPorcentaje: "30" }).where(eq(skus.id, skuId));
    await pagar("60", "2026-11-10");
    expect((await loQueCuenta(dealId)).comision).not.toEqual(vendida);

    for (const registroId of abonoIds) await recuperar({ dealId, registroId });

    expect((await loQueCuenta(dealId)).comision).toEqual(vendida);
  });

  /** Una venta de un pago con dos líneas: la segunda entra ya vendida y congela su % al asignarse. */
  async function ventaDeDosLineas() {
    const { dealId, lineaId, abonoIds: [abonoId] } = await venta(["100"]);
    const sku = await otroSku();
    await db.update(skus).set({ comisionPorcentaje: "20" }).where(eq(skus.id, sku.id));
    const segunda = await asignarSku(dealId, sku.id);
    const porcentaje = async (id: string) =>
      (await db.select({ comision: dealLineas.comisionPorcentaje }).from(dealLineas).where(eq(dealLineas.id, id)))[0].comision;
    return { dealId, lineaId, segunda, skuId: sku.id, abonoId, porcentaje };
  }

  // Falla si recuperar una línea le devuelve a otra línea el % que soltó la anulación de un pago: el deal sigue sin pagos y
  // ese % no es de ninguna venta.
  it("recuperar una línea no le devuelve a otra el % que soltó un pago anulado", async () => {
    const { dealId, lineaId, segunda, abonoId, porcentaje } = await ventaDeDosLineas();
    await anularSuLinea(dealId, segunda);
    await anularAbono(db, actor(autor), { abonoId });

    await recuperar({ dealId, registroId: segunda });

    expect(await porcentaje(lineaId)).toBeNull();
  });

  // Falla si la línea que vuelve a un deal con pagos congela el % de hoy de su SKU en vez del que le soltó la anulación del
  // pago, que ya volvió.
  it("una línea que vuelve a un deal con pagos toma el % que le soltó el pago anulado", async () => {
    const { dealId, segunda, skuId, abonoId, porcentaje } = await ventaDeDosLineas();
    const vendida = await porcentaje(segunda);
    await anularAbono(db, actor(autor), { abonoId });
    await anularSuLinea(dealId, segunda);
    await recuperar({ dealId, registroId: abonoId });
    await db.update(skus).set({ comisionPorcentaje: "12" }).where(eq(skus.id, skuId));

    await recuperar({ dealId, registroId: segunda });

    expect(vendida).toBe("20.00");
    expect(await porcentaje(segunda)).toBe(vendida);
  });

  // Falla si, con dos cupos anulados del mismo SKU, solo se puede recuperar uno, en cualquiera de los dos órdenes.
  it.each([false, true])("dos cupos del mismo SKU que se anularon se recuperan los dos (al revés: %s)", async (alReves) => {
    const { dealId, lineaId } = await venta([]);
    const [{ skuId }] = await db.select({ skuId: dealLineas.skuId }).from(dealLineas).where(eq(dealLineas.id, lineaId));
    const segunda = await asignarSku(dealId, skuId, true);
    await anularSuLinea(dealId, lineaId);
    await anularSuLinea(dealId, segunda);

    for (const registroId of alReves ? [segunda, lineaId] : [lineaId, segunda]) await recuperar({ dealId, registroId });

    expect((await db.select().from(dealLineas).where(and(eq(dealLineas.dealId, dealId), vigente(dealLineas)))).map((linea) => linea.id).sort())
      .toEqual([lineaId, segunda].sort());
  });

  // Falla si un sobrepago que ya existía antes de anular se lee como que otro pago ocupó el lugar, y el segundo no vuelve.
  it("un deal pagado de más vuelve con todos sus abonos, uno por uno", async () => {
    const { dealId, abonoIds } = await venta(["600", "500"]);
    const antes = await loQueCuenta(dealId);
    for (const abonoId of abonoIds) await anularAbono(db, actor(autor), { abonoId });
    await anularDeal(db, actor(autor), { dealId });
    for (const registroId of [dealId, ...abonoIds]) await recuperar({ dealId, registroId });
    expect(await loQueCuenta(dealId)).toEqual(antes);
  });

  // Falla si una cita vuelve contando para el closer que ya no tiene el deal, o si la que hospeda otra persona cambia de manos
  // sin que el deal haya cambiado de dueño.
  it.each([
    ["el deal cambió de manos: su cita vuelve para el dueño de hoy", () => dueno, () => dueno],
    ["el deal sigue con su dueño: la cita vuelve para quien la hospeda", () => autor, () => ajeno],
  ])("%s", async (_nombre, duenoDeHoy, closerEsperado) => {
    const dealId = await deal();
    const registroId = await llamada(dealId, autor, { closerUserId: ajeno, fechaAgenda: POR_VENIR });
    await anularLlamada(db, actor(autor), { callId: registroId });
    await cambiarDuenoDeal(db, { dealId, ownerActual: autor, ownerNuevo: duenoDeHoy(), actorId: gerente, etiqueta: "Lead" });
    await recuperar({ dealId, registroId, quien: actor(gerente, "gerente") });
    expect((await db.select().from(calls).where(eq(calls.id, registroId)))[0].closerUserId).toBe(closerEsperado());
  });

  // Falla si el rechazo aconseja un paso que esa etapa no permite o que deja el deal en Re-agenda: la persona no tendría cómo
  // quedarse con la cita que vale.
  it.each<["ganado_parcial" | "ganado_completo", string, (viva: string, pedido: Pedido) => Promise<unknown>]>([
    ["ganado_parcial", "reagenda", (callId) => reagendarLlamada(db, actor(autor), { callId, fechaAgenda: POR_VENIR })],
    ["ganado_completo", "cancelada", async (callId, pedido) => {
      await marcarFallida(db, actor(autor), { callId, resultado: "cancelada" });
      await recuperar(pedido);
    }],
  ])("en %s, con otra cita por venir, lo que aconseja el rechazo deja la hora que vale", async (etapa, consejo, seguirlo) => {
    const dealId = await deal();
    await db.update(deals).set({ etapa }).where(eq(deals.id, dealId));
    const pedido = { dealId, registroId: await llamada(dealId, autor, { fechaAgenda: POR_VENIR }) };
    await anularLlamada(db, actor(autor), { callId: pedido.registroId });
    const viva = await llamada(dealId, autor, { fechaAgenda: new Date("2099-02-10T15:00:00Z") });
    expect(await error(recuperar(pedido))).toMatchObject({ status: 409, message: expect.stringContaining(consejo) });
    await seguirlo(viva, pedido);
    const agendadas = await db.select({ hora: calls.fechaAgenda }).from(calls)
      .where(and(eq(calls.dealId, dealId), eq(calls.resultado, "agendada"), vigente(calls)));
    expect(agendadas).toEqual([{ hora: POR_VENIR }]);
    expect(await filaDeDeal(dealId)).toMatchObject({ etapa, pendiente: null });
  });

  // Falla si lo recuperado no se puede volver a anular (su alta ya gastó su reversión), si un closer ajeno recupera lo que
  // no es suyo, o si el historial pierde quién anuló y quién deshizo.
  it("un abono se anula y se recupera dos veces, y el historial dice quién hizo cada cosa", async () => {
    const { dealId, abonoIds: [registroId] } = await venta();
    const antes = await loQueCuenta(dealId);
    for (const vuelta of [1, 2]) {
      await anularAbonoComo(db, actor(gerente, "gerente"), { abonoId: registroId }, { origen: "app" });
      expect((await loQueCuenta(dealId)).ventas, `vuelta ${vuelta}`).toEqual([]);
      expect((await error(recuperar({ dealId, registroId, quien: actor(ajeno) }))).status).toBe(403);
      await recuperar({ dealId, registroId });
      expect(await loQueCuenta(dealId), `vuelta ${vuelta}`).toEqual(antes);
    }
    const historial = (await fichaDeDeal(db, programId, dealId, false, actor(autor)))!.log
      .flatMap((fila) => fila.tipo === "cambio" && fila.tabla === "abonos" && fila.gesto
        ? [[fila.gesto, fila.porNombre, fila.deshecho?.porNombre ?? null]] : []);
    const unaVuelta = [["recuperacion", "autor@retia.co", null], ["anulacion", "gerente@retia.co", "autor@retia.co"]];
    expect(historial).toEqual([...unaVuelta, ...unaVuelta]);
  });

  // Falla si recuperar el deal revive una cita que alguien ya había anulado por otra razón.
  it("un deal vuelve sin la cita que ya estaba anulada", async () => {
    const { dealId, callId } = await dealConCita();
    await anularLlamada(db, actor(autor), { callId });
    const vigenteId = await llamada(dealId);
    await anularDealComo(db, actor(gerente, "gerente"), { dealId }, { origen: "app" });
    await recuperar({ dealId, registroId: dealId });
    expect((await loQueCuenta(dealId)).vigentes.llamadas).toEqual([vigenteId]);
  });

  // Falla si un Agendado que se queda sin cita porque se anuló la suya no cae en «Re-agenda sin fecha» de la bandeja, si se
  // le pone cuando aún le queda otra cita, o si deshacer la anulación le deja la Re-agenda (554, hallazgo 15, Mani).
  it("anular la única cita de un Agendado le pone Re-agenda; con otra cita no, y deshacer la anulación la quita", async () => {
    const { dealId, callId } = await dealConCita();
    const otra = await llamada(dealId, autor, { fechaAgenda: POR_VENIR });
    await anularLlamada(db, actor(autor), { callId });
    expect((await filaDeDeal(dealId)).pendiente).toBeNull();

    await anularLlamada(db, actor(autor), { callId: otra });
    expect((await filaDeDeal(dealId)).pendiente).toBe("reagenda");
    await recuperar({ dealId, registroId: otra });
    expect(await filaDeDeal(dealId)).toMatchObject({ etapa: "agendado", pendiente: null });
  });

  // Falla si un abono vuelve a contar colgado de un deal o de una línea que siguen anulados.
  it.each([
    ["el deal", (dealId: string) => anularDeal(db, actor(autor), { dealId }), (dealId: string) => dealId],
    ["la línea", (dealId: string, lineaId: string) => anularSuLinea(dealId, lineaId), (_dealId: string, lineaId: string) => lineaId],
  ])("un abono no vuelve mientras %s está anulado, y después sí", async (_nombre, anularPadre, padre) => {
    const { dealId, lineaId, abonoIds: [registroId] } = await venta();
    const antes = await loQueCuenta(dealId);
    await anularAbono(db, actor(autor), { abonoId: registroId });
    const pedido = { dealId, registroId };
    const anulacion = await anulacionDe(pedido);
    await anularPadre(dealId, lineaId);
    expect((await anulacionDe(pedido)).puedeDeshacer).toBe(false);
    expect((await error(deshacerEvento(db, actor(autor), { dealId, evento: { tipo: "cambio", changeLogId: anulacion.id } }))).status).toBe(409);
    await recuperar({ dealId, registroId: padre(dealId, lineaId) });
    expect((await loQueCuenta(dealId)).vigentes.abonos).toEqual([]);
    await recuperar(pedido);
    expect(await loQueCuenta(dealId)).toEqual(antes);
  });

  // Falla si una línea quitada sin pagar no se puede recuperar porque el deal dejó de ser una venta después de quitarla.
  it("una línea sin pagar vuelve aunque el deal ya no esté ganado, y no lo mueve", async () => {
    const { dealId, abonoIds: [abonoId] } = await venta();
    const registroId = await asignarSku(dealId, (await otroSku()).id);
    await anularSuLinea(dealId, registroId);
    await anularAbono(db, actor(autor), { abonoId });
    await recuperar({ dealId, registroId });
    const despues = await loQueCuenta(dealId);
    expect(despues).toMatchObject({ etapa: "atendido", ventas: [] });
    expect(despues.vigentes.lineas).toHaveLength(2);
  });

  const AVISADOS: [string, () => Promise<Pedido & { aviso: string }>][] = [
    ["que entró otro del mismo monto y otra fecha", async () => {
      const { dealId, abonoIds: [registroId], pagar } = await venta();
      await anularAbono(db, actor(autor), { abonoId: registroId });
      await pagar("300", "2026-11-20");
      return { dealId, registroId, aviso: `${monto(300, "USD")} del ${fecha("2026-11-20")}` };
    }],
    ["que el deal pasó a otro SKU porque el lead volvió", async () => {
      const { dealId, abonoIds: [registroId] } = await venta();
      await anularAbono(db, actor(autor), { abonoId: registroId });
      const nuevo = await otroSku();
      const anterior = await elLeadVuelve(dealId, nuevo);
      return { dealId, registroId, aviso: `de ${anterior.codigo} a ${nuevo.codigo}` };
    }],
    ["que su línea quedaría pagada de más porque bajó de valor", async () => {
      const { dealId, lineaId, abonoIds: [registroId] } = await venta(["800"]);
      await anularAbono(db, actor(autor), { abonoId: registroId });
      const fila = await filaDeDeal(dealId);
      await enTransaccion((tx) => editarValorDeLinea(tx, { deal: fila, lineaId, valorVendidoUsd: 600, actorId: autor, etiqueta: "Lead" }));
      return { dealId, registroId, aviso: `pagado de más por ${monto(200, "USD")}` };
    }],
  ];

  // Falla si el abono vuelve a otro SKU, deja la línea pagada de más o repite una cuota sin que la persona lo lea antes de
  // confirmar, o si alguno de esos casos, que son legítimos, impide recuperar.
  it.each(AVISADOS)("de un abono avisa antes %s, y no impide recuperar", async (_nombre, crear) => {
    const { aviso, ...pedido } = await crear();
    expect(await avisosAntes(pedido.dealId)).toEqual([expect.stringContaining(aviso)]);
    await recuperar(pedido);
    expect((await loQueCuenta(pedido.dealId)).vigentes.abonos).toContain(pedido.registroId);
  });

  // Falla si un pago que se pasó al deal correcto vuelve a contar en el equivocado sin que nadie lo lea ni quede escrito.
  it("un abono cuyo comprobante ya está en el deal de otra persona lo avisa antes y después, vuelve y deja rastro", async () => {
    const { dealId, abonoIds: [registroId] } = await venta();
    await anularAbono(db, actor(autor), { abonoId: registroId });
    const [otraPersona] = await db.insert(leads).values({
      fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "otra@correo.co", nombre: "Otra Persona",
    }).returning();
    const [elCorrecto] = await db.insert(deals).values({ leadId: otraPersona.id, programId, ownerUserId: dueno, etapa: "atendido" }).returning();
    await abonoDePrueba(db, { dealId: elCorrecto.id, programId, fecha: "2026-11-03", monto: "300", moneda: "USD", comprobanteUrl: COMPROBANTE });
    const nombraALaOtra = [expect.stringContaining("Otra Persona")];
    expect(await avisosAntes(dealId)).toEqual(nombraALaOtra);
    expect(await recuperar({ dealId, registroId })).toEqual(nombraALaOtra);
    expect((await loQueCuenta(dealId)).vigentes.abonos).toEqual([registroId]);
    const rastro = await db.select().from(changeLog).where(and(eq(changeLog.registroId, registroId), eq(changeLog.campo, "comprobante_repetido")));
    expect(rastro.map((fila) => fila.valorNuevo)).toEqual(nombraALaOtra);
  });

  const OCUPADOS: [string, () => Promise<Pedido & { dealQueOcupa?: string }>][] = [
    ["un deal cuando el lead abrió otro", async () => {
      const dealId = await deal();
      await anularDeal(db, actor(autor), { dealId });
      return { dealId, registroId: dealId, dealQueOcupa: await deal() };
    }],
    ["un abono cuando otro posterior ya ocupó su saldo", async () => {
      const { dealId, abonoIds: [, registroId], pagar } = await venta(["300", "700"]);
      await anularAbono(db, actor(autor), { abonoId: registroId });
      await pagar("500");
      return { dealId, registroId };
    }],
    ["un abono que se volvió a registrar el mismo día, aunque quepa en el saldo", async () => {
      const { dealId, abonoIds: [registroId], pagar } = await venta();
      await anularAbono(db, actor(autor), { abonoId: registroId });
      await pagar("300");
      return { dealId, registroId };
    }],
    ["un abono cuando su duplicado ya se recuperó", async () => {
      const { dealId, abonoIds: [registroId, duplicadoId] } = await venta(["300", "300"]);
      await anularAbono(db, actor(autor), { abonoId: duplicadoId });
      await anularAbono(db, actor(autor), { abonoId: registroId });
      await recuperar({ dealId, registroId: duplicadoId });
      return { dealId, registroId };
    }],
    ["un abono que se registró en reemplazo de otro, cuando ese otro ya volvió", async () => {
      const { dealId, abonoIds: [reemplazadoId], pagar } = await venta(["700"]);
      await anularAbono(db, actor(autor), { abonoId: reemplazadoId });
      const registroId = await pagar("700", "2026-11-04");
      await anularAbono(db, actor(autor), { abonoId: registroId });
      await recuperar({ dealId, registroId: reemplazadoId });
      return { dealId, registroId };
    }],
    ["un abono desde A futuro, donde el deal no recibe pagos, aunque el reloj no separe la venta de su anulación", async () => {
      const { dealId, abonoIds: [registroId] } = await venta();
      await anularAbono(db, actor(autor), { abonoId: registroId });
      // PGlite mide en milisegundos: cuando la venta y la anulación caían en el mismo, la etapa al anular salía de la venta.
      // El empate se fuerza reescribiendo filas, y cada reescritura cambia su xid: la venta va primero y la anulación
      // después, para que el orden de escritura siga siendo el real.
      const delAbono = eq(changeLog.registroId, registroId);
      const delDeal = eq(dealEtapaHistorial.dealId, dealId);
      await db.update(dealEtapaHistorial).set({ fecha: sql`(${db.select({ d: changeLog.detectadoEn }).from(changeLog).where(and(delAbono, eq(changeLog.campo, "anuladoEn")))})` })
        .where(and(delDeal, eq(dealEtapaHistorial.a, "ganado_parcial")));
      await db.update(changeLog).set({ etiqueta: sql`${changeLog.etiqueta}` }).where(delAbono);
      await db.update(dealEtapaHistorial).set({ de: "ganado_parcial" }).where(and(delDeal, eq(dealEtapaHistorial.de, "ganado_parcial")));
      const [motivo] = await db.insert(motivos).values({ nombre: "Viaje próximo", tipo: "a_futuro" }).returning();
      await moverEtapa(db, { dealId, a: "a_futuro", actor: { tipo: "usuario", ...actor(autor) }, motivoId: motivo.id });
      return { dealId, registroId };
    }],
    ["una línea sin pagar cuando devolvería el deal a Ganado Parcial y el lead abrió otro", async () => {
      const { dealId } = await venta(["1000"]);
      const registroId = await asignarSku(dealId, (await otroSku()).id);
      await anularSuLinea(dealId, registroId);
      return { dealId, registroId, dealQueOcupa: await deal() };
    }],
    ["una línea cuando su abono ya se registró en otra", async () => {
      const { dealId, lineaId: registroId, pagar } = await venta();
      await anularSuLinea(dealId, registroId);
      await asignarSku(dealId, (await otroSku()).id);
      await pagar("300");
      return { dealId, registroId };
    }],
    ["una línea cuando el deal ya tiene otra del mismo SKU", async () => {
      const { dealId } = await venta();
      const sku = await otroSku();
      const registroId = await asignarSku(dealId, sku.id);
      await anularSuLinea(dealId, registroId);
      await asignarSku(dealId, sku.id);
      return { dealId, registroId };
    }],
    ["una línea de reemplazo cuando la reemplazada ya volvió", async () => {
      const { dealId } = await venta();
      const sku = await otroSku();
      const reemplazada = await asignarSku(dealId, sku.id);
      await anularSuLinea(dealId, reemplazada);
      const registroId = await asignarSku(dealId, sku.id);
      await anularSuLinea(dealId, registroId);
      await recuperar({ dealId, registroId: reemplazada });
      return { dealId, registroId };
    }],
    ["una línea cuando la otra del deal pasó a su SKU", async () => {
      const dealId = await deal();
      await lineaConCupoDePrueba(db, dealId);
      const sku = await otroSku();
      const registroId = await asignarSku(dealId, sku.id);
      await anularSuLinea(dealId, registroId);
      await elLeadVuelve(dealId, sku);
      return { dealId, registroId };
    }],
    ["la línea de una cortesía cuando el deal, ya sin la marca, recibió un pago", async () => {
      const { dealId, lineaId: registroId } = await venta([]);
      await marcarCortesia(db, actor(gerente, "gerente"), { dealId });
      await anularSuLinea(dealId, registroId, actor(gerente, "gerente"));
      const otra = await asignarSku(dealId, (await otroSku()).id);
      await registrarAbono(db, actor(autor), {
        dealId, lineaId: otra, fecha: "2026-11-03", monto: "300", plataformaId: (await db.select().from(plataformasPago))[0].id, comprobanteUrl: COMPROBANTE,
      });
      return { dealId, registroId };
    }],
    ["la línea de una cortesía cuando el deal, ya sin la marca, recibió otra línea", async () => {
      const { dealId, lineaId: registroId } = await venta([]);
      await marcarCortesia(db, actor(gerente, "gerente"), { dealId });
      await anularSuLinea(dealId, registroId, actor(gerente, "gerente"));
      await asignarSku(dealId, (await otroSku()).id);
      return { dealId, registroId, quien: actor(gerente, "gerente") };
    }],
    ["un deal cuando su envío de origen ya abrió otro deal vigente", async () => {
      const [fuente] = await db.insert(sources).values({ programId, nombre: "Formulario" }).returning();
      const [envio] = await db.insert(submissions).values({
        leadId, sourceId: fuente.id, token: crypto.randomUUID(), fechaEnvio: new Date("2026-11-01T15:00:00Z"),
      }).returning();
      const dealId = await deal();
      await db.update(deals).set({ submissionOrigenId: envio.id }).where(eq(deals.id, dealId));
      await anularDeal(db, actor(autor), { dealId });
      // Separar el correo mudó el envío a otra persona y le abrió su propio deal.
      const [otraPersona] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "separada@correo.co" }).returning();
      await db.update(submissions).set({ leadId: otraPersona.id }).where(eq(submissions.id, envio.id));
      await db.insert(deals).values({ leadId: otraPersona.id, programId, etapa: "registrado", submissionOrigenId: envio.id });
      return { dealId, registroId: dealId };
    }],
    ["un abono cuando el deal ya es una cortesía", async () => {
      const { dealId, abonoIds: [registroId] } = await venta();
      await anularAbono(db, actor(autor), { abonoId: registroId });
      await marcarCortesia(db, actor(gerente, "gerente"), { dealId });
      return { dealId, registroId };
    }],
    ["una cita cuando el deal ya tiene otra agendada", async () => {
      const { dealId, callId: registroId } = await dealConCita();
      await anularLlamada(db, actor(autor), { callId: registroId });
      await llamada(dealId);
      return { dealId, registroId };
    }],
    ["una cita con crédito de setteo cuando otra ya lo tiene", async () => {
      const dealId = await deal();
      const conCredito = { resultado: "show", setterUserId: dueno } as const;
      const registroId = await llamada(dealId, autor, conCredito);
      await anularLlamada(db, actor(autor), { callId: registroId });
      await llamada(dealId, autor, conCredito);
      return { dealId, registroId };
    }],
  ];

  // Falla si recuperar duplica lo que ya tomó su lugar (dos deals abiertos, dos deals vigentes con el mismo envío de origen,
  // el mismo pago o el mismo SKU dos veces, un pago o un SKU que entró después en una cortesía), si un pago vuelve a contar en una etapa que no los recibe, o si responde con el error crudo del índice
  // único en vez de decir quién lo ocupa.
  it.each(OCUPADOS)("no recupera %s y no escribe nada", async (_nombre, crear) => {
    const { dealQueOcupa, ...pedido } = await crear();
    const antes = await loQueCuenta(pedido.dealId);
    const deshechos = await db.select().from(reversiones);
    const e = await error(recuperar(pedido));
    expect(e).toBeInstanceOf(ErrorDeApp);
    expect(e).toMatchObject({ status: 409, ...(dealQueOcupa ? { dealId: dealQueOcupa } : {}) });
    expect(await loQueCuenta(pedido.dealId)).toEqual(antes);
    expect(await db.select().from(reversiones)).toEqual(deshechos);
  });

  // Falla si recuperar la línea de una cortesía devuelve la marca a un deal que se perdió o pasó a A futuro mientras tanto
  // (quedaría fuera de Completo con la marca, el bug del punto 10), o si responde con el 422 crudo del motor (ticket 552).
  it.each(["perdida", "a_futuro"] as const)("la línea de una cortesía vuelve sin la marca si el deal pasó por %s", async (tipo) => {
    const { dealId, lineaId: registroId } = await venta([]);
    await marcarCortesia(db, actor(gerente, "gerente"), { dealId });
    await anularSuLinea(dealId, registroId, actor(gerente, "gerente"));
    const [motivo] = await db.insert(motivos).values({ nombre: `Motivo ${tipo}`, tipo }).returning();
    const destino = tipo === "perdida" ? "cierre_perdido" : "a_futuro";
    await moverEtapa(db, { dealId, a: destino, actor: { tipo: "usuario", ...actor(autor) }, motivoId: motivo.id });

    await recuperar({ dealId, registroId, quien: actor(gerente, "gerente") });

    expect(await filaDeDeal(dealId)).toMatchObject({ etapa: destino, cortesia: false });
    expect((await loQueCuenta(dealId)).vigentes.lineas).toHaveLength(1);
  });

  // Falla si un closer, dueño del deal, le devuelve la marca de cortesía recuperando la línea que gerencia anuló: poner o
  // quitar la marca es de quien administra, en la app y en el MCP (ticket 552, segunda revisión; ADR 0117).
  it("solo quien administra recupera la línea de una cortesía, y con ella la marca", async () => {
    const { dealId, lineaId: registroId } = await venta([]);
    await marcarCortesia(db, actor(gerente, "gerente"), { dealId });
    await anularSuLinea(dealId, registroId, actor(gerente, "gerente"));
    const antes = await loQueCuenta(dealId);

    expect((await anulacionDe({ dealId, registroId })).puedeDeshacer).toBe(false);
    await expect(recuperar({ dealId, registroId })).rejects.toMatchObject({ status: 403 });
    expect(await loQueCuenta(dealId)).toEqual(antes);

    await recuperar({ dealId, registroId, quien: actor(gerente, "gerente") });
    expect(await filaDeDeal(dealId)).toMatchObject({ cortesia: true, etapa: "ganado_completo" });
  });

  // Falla si una anulación vieja, sin marca de operación, revive por la hora algo que pudo anular otra acción o calla que eso
  // queda por fuera, o si un registro sin alta en la bitácora no se puede recuperar.
  it("una anulación vieja devuelve solo lo pedido y dice qué falta", async () => {
    const { dealId, callId } = await dealConCita();
    await db.delete(changeLog);
    await anularDeal(db, actor(autor), { dealId });
    await db.update(changeLog).set({ operacionId: null });
    expect((await anulacionDe({ dealId, registroId: dealId })).anulacion)
      .toMatchObject({ vuelven: { llamadas: 0, abonos: 0 }, noVuelven: { llamadas: 1, abonos: 0 } });
    await recuperar({ dealId, registroId: dealId });
    expect(await loQueCuenta(dealId)).toMatchObject({ anuladoEn: null, vigentes: { llamadas: [] } });
    await recuperar({ dealId, registroId: callId });
    expect((await loQueCuenta(dealId)).vigentes.llamadas).toEqual([callId]);
  });

  // Falla si deshacer devuelve la línea vieja de un cambio de SKU: el deal quedaría con las dos y vendería dos cupos.
  it("lo que anula Cambiar SKU no se ofrece ni se recupera", async () => {
    const { dealId, lineaId, abonoIds: [abonoId] } = await venta();
    const sku = await otroSku();
    const fila = await filaDeDeal(dealId);
    await enTransaccion((tx) => cambiarSkuDeLinea(tx, {
      deal: fila, lineaId, skuId: sku.id, motivo: "Se equivocó de grupo", abonos: "descartar", actorId: autor, etiqueta: "Lead",
    }));
    const despues = await loQueCuenta(dealId);
    for (const registroId of [lineaId, abonoId]) {
      const anulacion = await anulacionDe({ dealId, registroId });
      expect(anulacion).toMatchObject({ puedeDeshacer: false, razon: expect.any(String) });
      expect((await error(recuperar({ dealId, registroId }))).status).toBe(409);
    }
    expect(await loQueCuenta(dealId)).toEqual(despues);
  });

  const invitado = (status: "active" | "canceled"): FetchLike => async (url) => {
    const uri = "https://api.calendly.com/scheduled_events/CITA";
    const cuerpo = url.includes("/users/me") ? { resource: { current_organization: "https://api.calendly.com/organizations/ORG" } }
      : url.startsWith(`${uri}/invitees`) ? { collection: [{ uri: `${uri}/invitees/INVITADO`, status }] }
      : { collection: [{ uri, start_time: YA_PASO, status }] };
    return { ok: true, status: 200, json: async () => cuerpo };
  };

  // Falla si una cita cuya reserva se canceló mientras estaba anulada vuelve como agendada, aunque su hora ya haya pasado: el
  // deal diría que la persona no llegó, cuando avisó. Sin respuesta de Calendly vuelve como estaba, con aviso. También si pide
  // agendar otra y levanta la alerta cuando el deal ya tiene una por venir.
  it.each<[string, FetchLike, { resultado: string; pendiente: string | null; avisos: number; novedades: number; otra?: Date }]>([
    ["cancelada", invitado("canceled"), { resultado: "cancelada", pendiente: "reagenda", avisos: 1, novedades: 1 }],
    ["cancelada y otra cita por venir", invitado("canceled"), { resultado: "cancelada", pendiente: null, avisos: 1, novedades: 0, otra: POR_VENIR }],
    ["en pie", invitado("active"), { resultado: "agendada", pendiente: null, avisos: 0, novedades: 0 }],
    ["sin respuesta de Calendly", async () => { throw new Error("Calendly no responde"); }, { resultado: "agendada", pendiente: null, avisos: 1, novedades: 0 }],
  ])("una cita con su reserva %s vuelve en el estado que corresponde", async (_nombre, fetch, esperado) => {
    await sembrarIntegracion(db, programId, "calendly", { token: "token", claveFirma: "clave" });
    const dealId = await deal();
    await db.update(deals).set({ etapa: "agendado" }).where(eq(deals.id, dealId));
    const callId = await llamada(dealId, null, {
      origen: "calendly", emailLead: "lead@correo.co", fechaAgenda: new Date(YA_PASO), huellaFila: huellaDeCita("INVITADO"),
    });
    if (esperado.otra) await llamada(dealId, autor, { fechaAgenda: esperado.otra });
    await anularDeal(db, actor(autor), { dealId });
    const pedido = { dealId, registroId: dealId };
    const reservas = await reservasDeLoQueVuelve(db, { dealId, evento: { tipo: "cambio", changeLogId: (await anulacionDe(pedido)).id } }, { fetch });
    const avisos = await recuperar(pedido, reservas);
    expect(avisos).toHaveLength(esperado.avisos);
    expect(avisos.join()).toContain(esperado.otra ? fechaHoraEnBogota(esperado.otra) : "");
    expect(await db.select().from(notificacionesCalendly)).toHaveLength(esperado.novedades);
    expect((await db.select().from(calls).where(eq(calls.id, callId)))[0]).toMatchObject({ resultado: esperado.resultado, anuladoEn: null });
    expect((await filaDeDeal(dealId)).pendiente).toBe(esperado.pendiente);
  });
});
