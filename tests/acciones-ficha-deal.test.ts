import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { abonos, calls, dealLineas, skus, dealActividades, deals, leads, miembrosPrograma, plataformasPago, plataformasPrograma, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { lineaConCupoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import type { Session } from "next-auth";
import type { ContextoMcp } from "@/lib/mcp/herramientas";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { huellaDeCita } from "@/lib/calendly/huella";

/**
 * Ticket 074: las server actions de la ficha del deal, mordidas como las muerde un atacante
 * ("un contrato que nadie mordio es una creencia", AGENTS.md): se invoca la accion a mano,
 * saltandose la interfaz, con la sesion de quien NO deberia poder.
 *
 * Se espera el mensaje de rechazo y **la base sin moverse**. En el mismo viaje: un `userId`
 * o un `ownerUserId` ajeno en el cuerpo se ignora (el actor sale de la sesion), y un deal de
 * un programa que la sesion no ve responde como si no existiera.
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

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath }));

// El reajuste real de la fecha límite, con una falla que el test enciende para probar que la puerta es atómica.
const reajuste = vi.hoisted(() => ({ fallar: false }));
vi.mock("@/lib/deals/pago", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/deals/pago")>();
  return {
    ...real,
    reajustarFechaLimiteAlInicio: (...args: Parameters<typeof real.reajustarFechaLimiteAlInicio>) => {
      if (reajuste.fallar) throw new Error("Falla inyectada en el reajuste de la fecha límite");
      return real.reajustarFechaLimiteAlInicio(...args);
    },
  };
});

// Calendly es un borde de red: se simula solo lo que agendar con hecho toca (reservar, leer y cancelar una cita).
const calendly = vi.hoisted(() => ({
  eventoParaAgendar: vi.fn(),
  reservarCita: vi.fn(),
  cancelarCita: vi.fn(),
  tokenDeCalendlyDelPrograma: vi.fn(),
  citaDeCalendly: vi.fn(),
}));
vi.mock("@/lib/calendly/escritura", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/calendly/escritura")>()),
  eventoParaAgendar: calendly.eventoParaAgendar,
  reservarCita: calendly.reservarCita,
  cancelarCita: calendly.cancelarCita,
  tokenDeCalendlyDelPrograma: calendly.tokenDeCalendlyDelPrograma,
}));
vi.mock("@/lib/calendly/cita", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/calendly/cita")>()),
  citaDeCalendly: calendly.citaDeCalendly,
}));

let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programaA: string;
let programaB: string;
let closerA: string;
let closerB: string;
let gerente: string;
let leadN = 0;

const sesion = (id: string, rol: string, closerId: string | null) => ({ user: { id, email: `${id}@x.co`, rol, closerId } });

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  auth.mockReset();
  revalidatePath.mockReset();
  const [a] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "a", nombre: "A" }).returning();
  programaA = a.id;
  const [b] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "b", nombre: "B" }).returning();
  programaB = b.id;
  const [c1] = await db.insert(users).values({ email: "maru@retiagrowth.com", rol: "closer", closerId: "Maru" }).returning();
  closerA = c1.id;
  const [c2] = await db.insert(users).values({ email: "jero@retiagrowth.com", rol: "closer", closerId: "Jero" }).returning();
  closerB = c2.id;
  const [g] = await db.insert(users).values({ email: "gerente@retiagrowth.com", rol: "gerente" }).returning();
  gerente = g.id;
  // Maru vende solo en A; Jero, en A y en B.
  await db.insert(miembrosPrograma).values([
    { userId: closerA, programId: programaA, activo: true },
    { userId: closerB, programId: programaA, activo: true },
    { userId: closerB, programId: programaB, activo: true },
  ]);
}, 60_000);

afterAll(async () => {
  await cerrar();
});

async function nuevoDeal(programId: string, ownerUserId: string | null) {
  const [l] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `lead${++leadN}@correo.co` }).returning();
  const [d] = await db
    .insert(deals)
    .values({ leadId: l.id, programId, etapa: "atendido", ownerUserId,})
    .returning();
  return d.id;
}

async function deal(dealId: string) {
  const [d] = await db.select().from(deals).where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  return d;
}

const acciones = () => import("@/app/(app)/p/[programa]/deals/[id]/acciones");

// Falla si la acción pierde la marca `comprobanteRepetido`: el diálogo mostraría un error suelto, sin forma de confirmar, y el pago no entraría.
it("registrar un abono con un comprobante de otro deal vuelve marcado para confirmarlo, y confirmado entra", async () => {
  const [cohorte] = await insertarCiclosDePrueba(db, {
    programId: programaA, codigo: "C1", metaCupos: 10,
    fechaInicioClases: "2026-10-01", fechaInicioVentas: "2026-09-01", fechaCierreVentas: "2026-09-30",
  });
  await skuVirtualDePrueba(db, cohorte.id);
  const [plataforma] = await db.insert(plataformasPago).values({ nombre: "Plataforma repetido" }).returning();
  auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
  const entrada = async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    await db.update(deals).set({ cohortId: cohorte.id, valorVendidoUsd: "1000" }).where(eq(deals.id, dealId));
    const linea = await lineaConCupoDePrueba(db, dealId);
    return { dealId, lineaId: linea.id, fecha: "2026-09-28", monto: "300", plataformaId: plataforma.id, comprobanteUrl: "https://drive.google.com/compartido" };
  };
  const { registrarAbonoAccion } = await acciones();

  expect(await registrarAbonoAccion(await entrada())).toMatchObject({ ok: true });
  const repetida = await entrada();
  expect(await registrarAbonoAccion(repetida)).toMatchObject({ ok: false, comprobanteRepetido: true });
  expect(await registrarAbonoAccion({ ...repetida, confirmarComprobanteRepetido: true })).toMatchObject({ ok: true });
});

describe("crear plataforma desde el flujo de abono", () => {
  it("un closer con membresia la crea y vincula al programa del deal", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).crearPlataformaParaAbonoAccion({ dealId, nombre: "Wompi acción" });

    expect(r).toMatchObject({ ok: true, plataforma: { nombre: "Wompi acción" } });
    const [plataforma] = await db.select().from(plataformasPago).where(eq(plataformasPago.nombre, "Wompi acción"));
    expect(await db.select().from(plataformasPrograma).where(and(eq(plataformasPrograma.programId, programaA), eq(plataformasPrograma.plataformaId, plataforma.id)))).toHaveLength(1);
  });

  it("un closer sin membresia no crea la plataforma", async () => {
    const dealId = await nuevoDeal(programaB, closerB);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).crearPlataformaParaAbonoAccion({ dealId, nombre: "No permitido" });

    expect(r).toMatchObject({ ok: false });
    expect(await db.select().from(plataformasPago).where(eq(plataformasPago.nombre, "No permitido"))).toHaveLength(0);
  });
});

describe("abono al mover", () => {
  it("mover a Ganado sin plataforma responde 400 y no escribe el abono", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).moverConHechoAccion({
      dealId,
      a: "ganado_parcial",
      hecho: { tipo: "abono", lineaId: crypto.randomUUID(), fecha: "2026-11-12", monto: "100", moneda: "USD" } as never,
    });

    expect(r).toEqual({ ok: false, error: "Elige la plataforma por la que entró el pago." });
    expect(await db.select().from(abonos).where(eq(abonos.dealId, dealId))).toHaveLength(0);
  });
});

describe("líneas del deal, forjando la peticion", () => {
  it("asignar con reemplazo quita la propuesta en la misma transacción y no deja quitar una línea con abonos", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    const [cohorte] = await insertarCiclosDePrueba(db, { programId: programaA, codigo: "C1", metaCupos: 5 });
    const catalogo = await db.insert(skus).values([
      { programId: programaA, nombre: "Anterior", slug: "anterior", cohortId: cohorte.id, codigo: "A-ANTERIOR-C1", precioListaUsd: "100" },
      { programId: programaA, nombre: "Nuevo", slug: "nuevo", cohortId: cohorte.id, codigo: "A-NUEVO-C1", precioListaUsd: "120" },
      { programId: programaA, nombre: "Tercero", slug: "tercero", cohortId: cohorte.id, codigo: "A-TERCERO-C1", precioListaUsd: "140" },
    ]).returning();
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const a = await acciones();
    expect(await a.asignarSkuAccion({ dealId, skuId: catalogo[0].id })).toMatchObject({ ok: true });
    const [propuesta] = await db.select().from(dealLineas).where(eq(dealLineas.dealId, dealId));

    expect(await a.asignarSkuAccion({
      dealId, skuId: catalogo[1].id, reemplazaLineaId: propuesta.id,
    })).toMatchObject({ ok: true });
    const trasReemplazo = await db.select().from(dealLineas).where(eq(dealLineas.dealId, dealId));
    expect(trasReemplazo.find((linea) => linea.id === propuesta.id)?.anuladaEn).not.toBeNull();
    const nueva = trasReemplazo.find((linea) => linea.skuId === catalogo[1].id)!;
    expect(nueva.anuladaEn).toBeNull();

    await db.insert(abonos).values({
      dealId, lineaId: nueva.id, programId: programaA, fecha: "2026-11-19", monto: "20", moneda: "USD",
    });
    const rechazado = await a.asignarSkuAccion({
      dealId, skuId: catalogo[2].id, reemplazaLineaId: nueva.id,
    });
    expect(rechazado).toEqual({ ok: false, error: "Una línea con abonos no se puede quitar; anúlala." });
    expect((await db.select().from(dealLineas).where(eq(dealLineas.dealId, dealId)))
      .filter((linea) => linea.skuId === catalogo[2].id)).toHaveLength(0);
  });

  it("un closer NO asigna, edita, quita ni anula líneas de un deal ajeno y la base no se mueve", async () => {
    const dealId = await nuevoDeal(programaA, closerB);
    const [cohorte] = await insertarCiclosDePrueba(db, { programId: programaA, codigo: "C1", metaCupos: 5 });
    const [sku] = await db.insert(skus).values({ programId: programaA, nombre: "Virtual", slug: "virtual", cohortId: cohorte.id, codigo: "A-VIRTUAL-C1", precioListaUsd: "100", cuentaComoCupo: true }).returning();
    const [linea] = await db.insert(dealLineas).values({ dealId, programId: programaA, skuId: sku.id, precioListaUsd: "100", valorVendidoUsd: "100" }).returning();
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const a = await acciones();

    const rs = [
      await a.asignarSkuAccion({ dealId, skuId: sku.id }),
      await a.editarValorLineaAccion({ dealId, lineaId: linea.id, valorVendidoUsd: 1 }),
      await a.quitarLineaAccion({ dealId, lineaId: linea.id }),
      await a.anularLineaAccion({ dealId, lineaId: linea.id }),
    ];

    for (const r of rs) expect(r).toMatchObject({ ok: false });
    const filas = await db.select().from(dealLineas).where(eq(dealLineas.dealId, dealId));
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ valorVendidoUsd: "100.00", anuladaEn: null });
  });
});

describe("las puertas de líneas son atómicas", () => {
  // Bug que caza: asignar, quitar y anular desde la ficha corrían sobre el db raíz. Cada escritura confirmaba sola: si el
  // reajuste de la fecha límite fallaba, la línea quedaba creada o anulada con la fecha inválida (Codex, 525 fase 2b).
  it("si el reajuste de la fecha falla, ni la línea nueva ni la anulación quedan", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    const [cohorte] = await insertarCiclosDePrueba(db, { programId: programaA, codigo: "C1", metaCupos: 5 });
    const [sku] = await db.insert(skus).values({ programId: programaA, nombre: "Virtual", slug: "virtual", cohortId: cohorte.id, codigo: "A-VIRTUAL-C1", precioListaUsd: "100", cuentaComoCupo: true }).returning();
    const [linea] = await db.insert(dealLineas).values({ dealId, programId: programaA, skuId: sku.id, precioListaUsd: "100", valorVendidoUsd: "100" }).returning();
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const a = await acciones();

    reajuste.fallar = true;
    try {
      expect(await a.asignarSkuAccion({ dealId, skuId: sku.id })).toMatchObject({ ok: false });
      expect(await a.quitarLineaAccion({ dealId, lineaId: linea.id })).toMatchObject({ ok: false });
      expect(await a.anularLineaAccion({ dealId, lineaId: linea.id })).toMatchObject({ ok: false });
    } finally {
      reajuste.fallar = false;
    }

    const filas = await db.select().from(dealLineas).where(eq(dealLineas.dealId, dealId));
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ id: linea.id, anuladaEn: null });
  });
});

describe("opciones de SKU del deal, forjando la peticion", () => {
  it("un closer no obtiene las opciones de un deal fuera de su programa", async () => {
    const dealId = await nuevoDeal(programaB, closerA);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).opcionesDeSkuDelDealAccion({ dealId });

    expect(r).toMatchObject({ ok: false });
    expect(r).not.toHaveProperty("lineas");
  });
});

describe("anular el deal, forjando la peticion", () => {
  it("un closer NO anula el deal de otro: el mensaje lo dice y la base no se mueve", async () => {
    const dealId = await nuevoDeal(programaA, closerB);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).anularDealAccion({ dealId, motivo: "quiero anularlo" });

    expect(r).toMatchObject({ ok: false });
    expect((r as { error: string }).error).toMatch(/dueño del deal o un administrador/);
    expect((await deal(dealId)).anuladoEn).toBeNull();
  });

  it("el dueño anula, y el actor es el de la sesion aunque el cuerpo traiga otro `anuladoPor`", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).anularDealAccion({ dealId, motivo: "lo registré mal", anuladoPor: closerB, userId: closerB } as never);

    expect(r).toEqual({ ok: true, cancelacionPendiente: false });
    const d = await deal(dealId);
    expect(d.anuladoPor).toBe(closerA);
    // El Kanban es otra ruta: se invalida por su patron.
    expect(revalidatePath).toHaveBeenCalledWith("/p/[programa]/deals", "page");
  });

  it("el gerente anula el deal de un closer", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    auth.mockResolvedValue(sesion(gerente, "gerente", null));
    const r = await (await acciones()).anularDealAccion({ dealId, motivo: "duplicado con otro deal" });
    expect(r).toEqual({ ok: true, cancelacionPendiente: false });
    expect((await deal(dealId)).anuladoPor).toBe(gerente);
  });

  it("un deal de un programa que la sesion NO ve responde como si no existiera", async () => {
    // Maru es dueña de un deal de B, pero solo tiene membresia en A: fuera de su alcance.
    const dealId = await nuevoDeal(programaB, closerA);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).anularDealAccion({ dealId, motivo: "quiero anularlo" });

    expect(r).toEqual({ ok: false, error: "No existe el deal." });
    expect((await deal(dealId)).anuladoEn).toBeNull();
  });

  it("un id que no es un deal responde con error, no revienta", async () => {
    auth.mockResolvedValue(sesion(gerente, "gerente", null));
    const r = await (await acciones()).anularDealAccion({ dealId: "no-es-un-uuid", motivo: "quiero anularlo" });
    expect(r.ok).toBe(false);
  });
});

describe("marcar cortesía, forjando la petición", () => {
  it("el closer dueño recibe el 403 del dominio y la base queda quieta", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).marcarCortesiaAccion({ dealId });

    expect(r).toEqual({ ok: false, error: "Marcar una cortesía es de quien administra." });
    expect(await deal(dealId)).toMatchObject({ etapa: "atendido", cortesia: false, valorVendidoUsd: null });
  });
});

describe("editar el deal, forjando la peticion", () => {
  it("un closer no se reasigna el deal de otro ni el suyo: el `ownerUserId` del cuerpo no manda", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).editarDealAccion({ dealId, ownerUserId: closerB });

    expect(r.ok).toBe(false);
    expect((await deal(dealId)).ownerUserId).toBe(closerA);
  });

  it("el gerente si reasigna", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    auth.mockResolvedValue(sesion(gerente, "gerente", null));
    const r = await (await acciones()).editarDealAccion({ dealId, ownerUserId: closerB });
    expect(r).toEqual({ ok: true });
    expect((await deal(dealId)).ownerUserId).toBe(closerB);
  });

  it("un closer ajeno no edita el deal de otro", async () => {
    const dealId = await nuevoDeal(programaA, closerB);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const r = await (await acciones()).editarDealAccion({ dealId, descuentoUsd: 10 });
    expect(r.ok).toBe(false);
    expect((await deal(dealId)).fechaSeguimiento).toBeNull();
  });
});

describe("registrar una actividad, forjando la peticion", () => {
  it("un closer ajeno no escribe en un deal de otro", async () => {
    const dealId = await nuevoDeal(programaA, closerB);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const r = await (await acciones()).registrarActividadAccion({ dealId, tipo: "nota", nota: "hola" });
    expect(r.ok).toBe(false);
  });

  it("el dueño registra un contacto", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const r = await (await acciones()).registrarActividadAccion({ dealId, tipo: "contacto", canal: "WhatsApp", nota: "Le escribí" });
    expect(r).toEqual({ ok: true });
  });
});

describe("marcar Show sobre una cita existente (ticket 232)", () => {
  it("acepta hora vacía cuando el callId identifica la cita", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    await db.update(deals).set({ etapa: "agendado" }).where(eq(deals.id, dealId));
    const [llamada] = await db.insert(calls).values({
      dealId,
      programId: programaA,
      closerUserId: closerA,
      fechaAgenda: new Date("2026-10-10T15:00:00Z"),
      resultado: "agendada",
      origen: "calendly",
    }).returning();
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).moverConHechoAccion({
      dealId,
      a: "atendido",
      hecho: { tipo: "atendido", callId: llamada.id, dia: "", hora: "", linkGrain: "" },
    });

    expect(r).toMatchObject({ ok: true, etapa: "atendido" });
  });

  it("sin callId sigue exigiendo fecha y hora", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).moverConHechoAccion({
      dealId,
      a: "atendido",
      hecho: { tipo: "atendido", dia: "2026-10-12", hora: "" },
    });

    expect(r).toEqual({ ok: false, error: "Pon la fecha y la hora de la llamada." });
  });
});

describe("mover con hecho agendado en Calendly (ticket 530)", () => {
  it("si el motor rechaza después de reservar, no cancela en Calendly la cita reemplazada y dice que la nueva quedó", async () => {
    // Falla si moverConHecho cancela las citas reemplazadas DENTRO de su transacción: el rechazo revierte el CRM pero
    // no la cancelación, y el lead pierde su cita anterior. Y falla si la persona ve el rechazo del motor en vez de
    // saber que la cita nueva sí quedó reservada (la volvería a agendar).
    const dealId = await nuevoDeal(programaA, closerA);
    await db.update(deals).set({ etapa: "compromiso_verbal" }).where(eq(deals.id, dealId));
    const nueva = new Date("2099-03-02T15:00:00Z");
    calendly.eventoParaAgendar.mockResolvedValue({
      token: "token-de-prueba",
      eventTypeUri: "https://api.calendly.com/event_types/prueba",
      conLocation: false,
      tracking: { codigoDeTracking: null },
      etiqueta: "Agenda de prueba",
    });
    calendly.reservarCita.mockImplementation(async (_token: string, datos: { alAceptar?: (uuid: string | null) => void }) => {
      datos.alAceptar?.(null);
      datos.alAceptar?.("invitado-nueva");
      // Mientras tanto el webhook registró otra cita futura del lead: la nueva la reemplaza.
      await db.insert(calls).values({
        dealId,
        programId: programaA,
        closerUserId: closerA,
        emailLead: "lead@correo.co",
        origen: "calendly",
        resultado: "agendada",
        fechaAgenda: new Date("2099-03-01T15:00:00Z"),
        huellaFila: huellaDeCita("invitado-vieja"),
      });
      return { uuidInvitado: "invitado-nueva", uriEvento: "https://api.calendly.com/scheduled_events/nueva", fecha: nueva, hostEmail: null, joinUrl: null };
    });
    calendly.tokenDeCalendlyDelPrograma.mockResolvedValue("token-de-prueba");
    calendly.citaDeCalendly.mockResolvedValue({ eventUri: "https://api.calendly.com/scheduled_events/vieja" });
    calendly.cancelarCita.mockResolvedValue("cancelada");
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));

    const r = await (await acciones()).moverConHechoAccion({
      dealId,
      a: "agendado",
      hecho: { tipo: "agendado", horaElegida: { tipo: "calendly", fecha: nueva } },
    });

    expect(r.ok).toBe(false);
    expect(r.ok ? null : r.error).toContain("sí quedó reservada en Calendly");
    expect(calendly.reservarCita).toHaveBeenCalledTimes(1);
    expect(calendly.cancelarCita).not.toHaveBeenCalled();
    expect((await deal(dealId)).etapa).toBe("compromiso_verbal");
  });
});

describe("hora manual fuera de Calendly (ticket 292)", () => {
  it("rechaza link inválido y fecha pasada en el borde", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    auth.mockResolvedValue(sesion(closerA, "closer", "Maru"));
    const accionesFicha = await acciones();

    await expect(accionesFicha.agendarLlamadaAccion({
      dealId,
      horaElegida: { tipo: "manual", dia: "2099-10-22", hora: "20:00", link: "no-es-url" },
    })).resolves.toEqual({ ok: false, error: "El link de la reunión no es una URL válida." });
    await expect(accionesFicha.agendarLlamadaAccion({
      dealId,
      horaElegida: { tipo: "manual", dia: "2000-01-01", hora: "20:00", link: "https://meet.google.com/manual" },
    })).resolves.toEqual({ ok: false, error: "La fecha de la cita tiene que estar en el futuro." });
    expect(await db.select().from(calls).where(eq(calls.dealId, dealId))).toHaveLength(0);
  });
});

describe("el paid trafficker no toca deals, forjando la petición (102)", () => {
  // Desde el 102 ve todos los programas (`programaEnAlcance` le dice que sí), así que la única reja
  // de estas acciones es el rol: si alguien la afloja, esto lo dice.
  async function pauta() {
    const [p] = await db.insert(users).values({ email: "pauta@retiagrowth.com", rol: "paid_trafficker" }).returning();
    return p.id;
  }

  it("anular y registrar una actividad: rechazado y la base quieta", async () => {
    const dealId = await nuevoDeal(programaA, closerA);
    auth.mockResolvedValue(sesion(await pauta(), "paid_trafficker", null));
    const a = await acciones();
    expect(await a.anularDealAccion({ dealId, motivo: "forjado" })).toMatchObject({ ok: false });
    expect((await deal(dealId)).anuladoEn).toBeNull();
    const actividades = await db.select().from(dealActividades).where(eq(dealActividades.dealId, dealId));
    expect(await a.registrarActividadAccion({ dealId, tipo: "nota", nota: "forjada" })).toMatchObject({ ok: false });
    expect(await db.select().from(dealActividades).where(eq(dealActividades.dealId, dealId))).toHaveLength(actividades.length);
  });
});

describe("el customer success solo marca onboarding, por la server action (ticket 145)", () => {
  async function cs({ conMembresia }: { conMembresia: boolean }): Promise<string> {
    const [u] = await db.insert(users).values({ email: `cs${++leadN}@retiagrowth.com`, rol: "customer_success" }).returning();
    if (conMembresia) await db.insert(miembrosPrograma).values({ userId: u.id, programId: programaA, activo: true });
    return u.id;
  }
  async function dealGanado(programId: string): Promise<string> {
    const [l] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `lead${++leadN}@correo.co` }).returning();
    const [d] = await db.insert(deals).values({ leadId: l.id, programId, etapa: "ganado_parcial", ownerUserId: closerA }).returning();
    return d.id;
  }

  it("con membresía activa marca y desmarca el onboarding por la acción", async () => {
    const dealId = await dealGanado(programaA);
    auth.mockResolvedValue(sesion(await cs({ conMembresia: true }), "customer_success", null));
    const a = await acciones();
    expect(await a.marcarOnboardedAccion({ dealId })).toEqual({ ok: true });
    expect((await deal(dealId)).onboardedAt).not.toBeNull();
    expect(await a.desmarcarOnboardedAccion({ dealId })).toEqual({ ok: true });
    expect((await deal(dealId)).onboardedAt).toBeNull();
  });

  it("SIN membresía: la acción de onboarding lo rechaza y la fila no se mueve", async () => {
    const dealId = await dealGanado(programaA);
    auth.mockResolvedValue(sesion(await cs({ conMembresia: false }), "customer_success", null));
    // Sin membresía, el deal cae fuera de su alcance: la acción responde como si no existiera.
    expect(await (await acciones()).marcarOnboardedAccion({ dealId })).toMatchObject({ ok: false });
    expect((await deal(dealId)).onboardedAt).toBeNull();
  });

  it("ni con membresía toca lo demás: anular y actividad los rechaza la guarda de operación", async () => {
    const dealId = await dealGanado(programaA);
    auth.mockResolvedValue(sesion(await cs({ conMembresia: true }), "customer_success", null));
    const a = await acciones();
    expect(await a.anularDealAccion({ dealId, motivo: "forjado" })).toMatchObject({ ok: false });
    expect((await deal(dealId)).anuladoEn).toBeNull();
    const actividades = await db.select().from(dealActividades).where(eq(dealActividades.dealId, dealId));
    expect(await a.registrarActividadAccion({ dealId, tipo: "nota", nota: "forjada" })).toMatchObject({ ok: false });
    expect(await db.select().from(dealActividades).where(eq(dealActividades.dealId, dealId))).toHaveLength(actividades.length);
  });
});

describe("customer success con «Opera como closer»: trabaja como closer sin perder lo suyo (ADR 0149)", () => {
  const accionesInbox = () => import("@/app/(app)/p/[programa]/inbox/acciones");
  const sesionCs = (id: string, operaComoCloser: boolean) => ({ user: { ...sesion(id, "customer_success", null).user, operaComoCloser } });

  async function cs(operaComoCloser: boolean): Promise<string> {
    const [u] = await db.insert(users).values({ email: `cs${++leadN}@retiagrowth.com`, rol: "customer_success", operaComoCloser }).returning();
    await db.insert(miembrosPrograma).values({ userId: u.id, programId: programaA, activo: true });
    return u.id;
  }

  // Falla si las acciones de operación vuelven a pedir el rol gerente o closer (el customer success con la
  // capacidad rebotaba en todas y su venta no quedaba en el CRM), o si la puerta se abre sin la capacidad.
  it("con la capacidad reclama un deal sin dueño y le registra el abono de la venta; sin ella, reclamar rebota", async () => {
    const [cohorte] = await insertarCiclosDePrueba(db, {
      programId: programaA, codigo: "C1", metaCupos: 10,
      fechaInicioClases: "2026-10-01", fechaInicioVentas: "2026-09-01", fechaCierreVentas: "2026-09-30",
    });
    await skuVirtualDePrueba(db, cohorte.id);
    const [l] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: `lead${++leadN}@correo.co` }).returning();
    const [d] = await db.insert(deals).values({ leadId: l.id, programId: programaA, cohortId: cohorte.id, etapa: "atendido", ownerUserId: null, valorVendidoUsd: "1000" }).returning();
    const linea = await lineaConCupoDePrueba(db, d.id);
    const [plataforma] = await db.insert(plataformasPago).values({ nombre: "Plataforma 519" }).returning();

    auth.mockResolvedValue(sesionCs(await cs(false), false));
    expect(await (await accionesInbox()).reclamarDealAccion({ dealId: d.id })).toMatchObject({ ok: false });
    expect((await deal(d.id)).ownerUserId).toBeNull();

    const juanjo = await cs(true);
    auth.mockResolvedValue(sesionCs(juanjo, true));
    expect(await (await accionesInbox()).reclamarDealAccion({ dealId: d.id })).toEqual({ ok: true });
    expect((await deal(d.id)).ownerUserId).toBe(juanjo);
    const r = await (await acciones()).registrarAbonoAccion({
      dealId: d.id, lineaId: linea.id, fecha: "2026-09-28", monto: "300", plataformaId: plataforma.id,
      comprobanteUrl: "https://drive.google.com/c",
    });
    expect(r).toMatchObject({ ok: true });
    expect(await db.select().from(abonos).where(eq(abonos.dealId, d.id))).toEqual([expect.objectContaining({ registradoPorUserId: juanjo })]);
  });

  // Falla si la capacidad le quita al customer success el onboarding de los students de otros dueños
  // (`puedeMarcarOnboarding` lo negaba a todo el que trabaja leads salvo en sus propios deals).
  it("con la capacidad sigue marcando el onboarding de un student de otro dueño", async () => {
    const [l] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: `lead${++leadN}@correo.co` }).returning();
    const [d] = await db.insert(deals).values({ leadId: l.id, programId: programaA, etapa: "ganado_parcial", ownerUserId: closerA }).returning();
    auth.mockResolvedValue(sesionCs(await cs(true), true));
    expect(await (await acciones()).marcarOnboardedAccion({ dealId: d.id })).toEqual({ ok: true });
    expect((await deal(d.id)).onboardedAt).not.toBeNull();
  });
});

describe("paid trafficker con «Opera como closer»: el programa operativo exige su membresía (ADR 0149)", () => {
  const sesionPt = (id: string) => ({ user: { ...sesion(id, "paid_trafficker", null).user, operaComoCloser: true } });

  async function ptConCapacidad(conMembresia: boolean): Promise<string> {
    const [u] = await db.insert(users).values({ email: `pt${++leadN}@retiagrowth.com`, rol: "paid_trafficker", operaComoCloser: true }).returning();
    if (conMembresia) await db.insert(miembrosPrograma).values({ userId: u.id, programId: programaA, activo: true });
    return u.id;
  }

  async function dealContactado(ownerUserId: string) {
    const [l] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: `lead${++leadN}@correo.co` }).returning();
    const [d] = await db.insert(deals).values({ leadId: l.id, programId: programaA, etapa: "contactado", ownerUserId }).returning();
    await db.insert(dealActividades).values({ dealId: d.id, tipo: "contacto", canal: "whatsapp", userId: ownerUserId });
    return d.id;
  }

  // Falla si una acción de operación vuelve a mirar solo alcance y dueño: su alcance de pauta ve todo
  // programa, así que con la membresía revocada seguía moviendo el deal que era suyo.
  it("con la membresía revocada ya no escribe en el deal que es suyo", async () => {
    const pt = await ptConCapacidad(true);
    const antes = await dealContactado(pt);
    const despues = await dealContactado(pt);
    auth.mockResolvedValue(sesionPt(pt));
    const a = await acciones();
    expect(await a.registrarActividadAccion({ dealId: antes, tipo: "nota", nota: "con membresía" })).toEqual({ ok: true });

    await db.update(miembrosPrograma).set({ activo: false }).where(eq(miembrosPrograma.userId, pt));
    expect(await a.registrarActividadAccion({ dealId: despues, tipo: "nota", nota: "sin membresía" })).toMatchObject({ ok: false });
    const notas = await db.select().from(dealActividades).where(eq(dealActividades.dealId, despues));
    expect(notas.filter((n) => n.tipo === "nota")).toHaveLength(0);
  });

  // Falla si el menú y `/recursos` vuelven a ofrecer la operación en todo programa del alcance de pauta:
  // con membresía solo en A, el paid trafficker opera A y no B; el gerente, los dos sin preguntar nada.
  it("los programas que opera, entre los visibles, son los de su membresía", async () => {
    const { operativosEntre } = await import("@/lib/auth/operacion");
    const pt = await ptConCapacidad(true);
    const visibles = [{ id: programaA, slug: "a" }, { id: programaB, slug: "b" }];
    expect(await operativosEntre(db, { userId: pt, rol: "paid_trafficker", operaComoCloser: true }, visibles)).toEqual([visibles[0]]);
    expect(await operativosEntre(db, { userId: gerente, rol: "gerente", operaComoCloser: false }, visibles)).toEqual(visibles);
  });

  // Falla si los buscadores vuelven a resolver el programa solo por alcance: sin membresía, el paid
  // trafficker con la capacidad leía los leads de todo programa de su alcance de pauta.
  it("sin membresía no lee leads ni por el buscador de la app ni por el MCP; con ella, sí", async () => {
    await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "ana.buscada@correo.co", nombre: "Ana Buscada" });
    const pt = await ptConCapacidad(false);
    auth.mockResolvedValue(sesionPt(pt));
    const { buscarLeadsAccion } = await import("@/app/(app)/p/[programa]/leads/acciones");
    expect(await buscarLeadsAccion({ programaSlug: "a", texto: "ana" })).toEqual({ ok: false, error: "Ese programa no existe." });

    const { buscarLeadsMcp, buscarMcp } = await import("@/lib/mcp/herramientas/operacion");
    const { ejecutarHerramienta } = await import("@/lib/mcp/herramientas");
    const ctx: ContextoMcp = { db, rol: "paid_trafficker", tokenId: crypto.randomUUID(), escritura: false, session: sesionPt(pt) as unknown as Session };
    await expect(ejecutarHerramienta(buscarLeadsMcp, ctx, buscarLeadsMcp.entrada.parse({ programa: "a", q: "ana" }))).rejects.toThrow("No existe ese programa");
    expect((await ejecutarHerramienta(buscarMcp, ctx, buscarMcp.entrada.parse({ texto: "Ana Buscada" }))).estructurado.programas).toEqual([]);

    await db.insert(miembrosPrograma).values({ userId: pt, programId: programaA, activo: true });
    expect(await buscarLeadsAccion({ programaSlug: "a", texto: "ana" })).toMatchObject({ ok: true, leads: [expect.anything()] });
  });
});
