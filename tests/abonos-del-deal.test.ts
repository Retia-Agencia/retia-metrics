import { abonoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import {
  abonos,
  changeLog,
  cohorts,
  dealActividades,
  dealEtapaHistorial,
  deals,
  leads,
  miembrosPrograma,
  plataformasPago,
  programs,
  skus,
  users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { anularAbono, cambiarPlataformaDeAbono, pegarComprobante, registrarAbono } from "@/lib/deals/abonos";
import { ComprobanteRepetidoError } from "@/lib/abonos/comprobante-repetido";
import { dealsConAbonoSinComprobante } from "@/lib/deals/abono-sin-comprobante";
import { ErrorDeApp } from "@/lib/errors";
import { saldosDeDeals } from "@/lib/queries/saldo";
import * as moduloLineas from "@/lib/deals/lineas";
import { incluyendoAnulados } from "@/lib/queries/vigente";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * Ticket 060: el dinero entra por el deal y la etapa la mueve el SISTEMA.
 *
 * Cohorte con ticket de 1.000 USD. Cubre: el primer abono lleva a Abonado, el que salda a Completo
 * (por el motor, dejando historial), la reja del sobrepago con la misma cifra que ve el
 * closer, las rejas de quien puede y de en que etapa, y anular: Completo vuelve a Abonado
 * (A2) y, si era el unico abono, a donde estaba antes de pagar (A1).
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let cohortId: string;
let leadN = 0;
let closer: string;
let otroCloser: string;
let gerente: string;
let developer: string;
let plataformaId: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [p] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "p", nombre: "P" })
    .returning();
  programId = p.id;
  const [c] = await insertarCiclosDePrueba(db, {
      programId,
      codigo: "C1",
      metaCupos: 10,
      fechaInicioClases: "2026-10-01",
      fechaInicioVentas: "2026-09-01",
      fechaCierreVentas: "2026-09-30",
    });
  cohortId = c.id;
  await db.insert(skus).values({
    programId, nombre: "Programa virtual", slug: "programa_virtual",
    cohortId, codigo: `p_programa_virtual_${crypto.randomUUID()}`,
    precioListaUsd: "1000", cuentaComoCupo: true,
  });
  const [u] = await db.insert(users).values({ email: "maru@retiagrowth.com", rol: "closer", closerId: "Maru" }).returning();
  closer = u.id;
  const [u2] = await db.insert(users).values({ email: "jero@retiagrowth.com", rol: "closer", closerId: "Jero" }).returning();
  otroCloser = u2.id;
  const [g] = await db.insert(users).values({ email: "gerente@retiagrowth.com", rol: "gerente" }).returning();
  gerente = g.id;
  const [d] = await db.insert(users).values({ email: "dev@retiagrowth.com", rol: "developer" }).returning();
  developer = d.id;
  plataformaId = (await db.insert(plataformasPago).values({ nombre: "Plataforma de prueba" }).returning())[0].id;
});

afterEach(async () => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await cerrar();
});

const comoCloser = () => ({ userId: closer, rol: "closer" as const, operaComoCloser: false });

async function nuevoDeal(etapa: EtapaDeal, extra: Partial<typeof deals.$inferInsert> = {}) {
  const [l] = await db
    .insert(leads)
    .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `lead${++leadN}@correo.co`, nombre: `Lead ${leadN}` })
    .returning();
  const [d] = await db
    .insert(deals)
    .values({ leadId: l.id, programId, cohortId, etapa, ownerUserId: closer,valorVendidoUsd: "1000", ...extra })
    .returning();
  return d.id;
}

/** Los abonos de un deal comparten comprobante (un pago repartido, permitido); cada deal tiene el suyo. */
const abono = (dealId: string, monto: string, extra: Record<string, unknown> = {}) => ({
  dealId,
  fecha: "2026-09-28",
  monto,
  plataformaId,
  comprobanteUrl: `https://drive.google.com/comprobante-${dealId}`,
  ...extra,
});

async function etapaDe(dealId: string) {
  const [d] = await db.select({ etapa: deals.etapa }).from(deals).where(and(eq(deals.id, dealId), incluyendoAnulados(deals)));
  return d.etapa;
}

async function abonosDe(dealId: string) {
  return db.select().from(abonos).where(and(eq(abonos.dealId, dealId), incluyendoAnulados(abonos)));
}

async function historial(dealId: string) {
  return db.select().from(dealEtapaHistorial).where(eq(dealEtapaHistorial.dealId, dealId));
}

async function capturar(p: Promise<unknown>): Promise<ErrorDeApp> {
  try {
    await p;
  } catch (e) {
    return e as ErrorDeApp;
  }
  throw new Error("se esperaba un error");
}

describe("registrarAbono: el dinero mueve el deal", () => {

  it("el primer abono con saldo lleva a Abonado, por el sistema, con su historial y su rastro", async () => {
    const dealId = await nuevoDeal("atendido");

    const r = await registrarAbono(db, comoCloser(), abono(dealId, "300"));

    expect(r).toMatchObject({ etapa: "ganado_parcial", movioElDeal: true, saldo: 700 });
    expect(await etapaDe(dealId)).toBe("ganado_parcial");
    const [fila] = await abonosDe(dealId);
    // El programa sale del deal y el closer de la cuenta, no del input.
    expect(fila).toMatchObject({ programId, moneda: "USD", registradoPorUserId: closer, closerId: "Maru", origen: "app", plataformaId, enlacePagoId: null });
    const h = await historial(dealId);
    expect(h.map((x) => [x.de, x.a, x.userId])).toEqual([["atendido", "ganado_parcial", null]]);
    const rastro = await db.select().from(changeLog).where(and(eq(changeLog.tabla, "abonos"), eq(changeLog.registroId, r.abonoId)));
    expect(rastro.length).toBeGreaterThan(0);
  });

  it("un closer sin closer_id registra el abono con su users.id", async () => {
    await db.update(users).set({ closerId: null }).where(eq(users.id, closer));
    const dealId = await nuevoDeal("atendido");

    await registrarAbono(db, comoCloser(), abono(dealId, "300"));

    expect((await abonosDe(dealId))[0]).toMatchObject({ registradoPorUserId: closer, closerId: null });
  });

  it.each([
    { monto: "300", etapa: "ganado_parcial" as const },
    { monto: "1000", etapa: "ganado_completo" as const },
  ])("un abono sin comprobante lleva a $etapa y queda en la consulta de atención", async ({ monto, etapa }) => {
    const dealId = await nuevoDeal("atendido");
    const r = await registrarAbono(db, comoCloser(), abono(dealId, monto, { comprobanteUrl: undefined }));
    expect(r.etapa).toBe(etapa);
    expect(await dealsConAbonoSinComprobante(db, [dealId])).toEqual(new Set([dealId]));
  });

  it("un segundo abono en Abonado no mueve nada; el que deja saldo cero lo lleva a Completo", async () => {
    const dealId = await nuevoDeal("compromiso_verbal");
    await registrarAbono(db, comoCloser(), abono(dealId, "400"));

    const segundo = await registrarAbono(db, comoCloser(), abono(dealId, "100"));
    expect(segundo).toMatchObject({ etapa: "ganado_parcial", movioElDeal: false, saldo: 500 });

    const ultimo = await registrarAbono(db, comoCloser(), abono(dealId, "500"));
    expect(ultimo).toMatchObject({ etapa: "ganado_completo", movioElDeal: true, saldo: 0 });
    expect((await historial(dealId)).map((x) => x.a)).toEqual(["ganado_parcial", "ganado_completo"]);
  });

  it("los centavos cuentan: 999.99 deja saldo y el ultimo centavo lo cierra", async () => {
    const dealId = await nuevoDeal("atendido");
    expect(await registrarAbono(db, comoCloser(), abono(dealId, "999.99"))).toMatchObject({ etapa: "ganado_parcial", saldo: 0.01 });
    expect(await registrarAbono(db, comoCloser(), abono(dealId, "0.01"))).toMatchObject({ etapa: "ganado_completo", saldo: 0 });
  });
});

describe("abono a una línea sin clasificar", () => {
  it("ADR 0137 punto 14: un abono a una línea sin clasificar elegida mueve la etapa como cualquier abono", async () => {
    const dealId = await nuevoDeal("atendido", { valorVendidoUsd: null });
    const [deal] = await db.select().from(deals).where(eq(deals.id, dealId));
    // Desde el 460 el abono elige su línea: el adicional se asigna aparte (sin clasificar) y se paga por su id.
    const adicional = await db.transaction((tx) => moduloLineas.crearLineaSinClasificar(tx as Db, {
      deal, montoUsd: 1500, cohortId, actorId: closer, etiqueta: "adicional",
    }));

    const r = await registrarAbono(db, comoCloser(), abono(dealId, "1500", { lineaId: adicional.id }));

    expect(r).toMatchObject({ etapa: "ganado_completo", movioElDeal: true, saldo: 0, cohorteAsignada: null });
    expect(await etapaDe(dealId)).toBe("ganado_completo");
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0].valorVendidoUsd).toBe("1500.00");
    expect((await abonosDe(dealId))[0]).toMatchObject({ monto: "1500.00" });
  });

});

describe("registrarAbono: cobro en pesos (ADR 0161)", () => {
  it("guarda los pesos del comprobante y el saldo en USD sale solo del monto", async () => {
    const dealId = await nuevoDeal("atendido");

    const r = await registrarAbono(db, comoCloser(), abono(dealId, "500", { montoCop: "1700000" }));

    expect(r).toMatchObject({ etapa: "ganado_parcial", saldo: 500 });
    expect((await abonosDe(dealId))[0]).toMatchObject({ monto: "500.00", moneda: "USD", montoCop: "1700000.00" });
    expect((await saldosDeDeals(db, [dealId])).get(dealId)).toMatchObject({ abonado: 500, saldo: 500 });
  });

  it.each([
    { nombre: "faltan ceros", montoCop: "170000" },
    { nombre: "sobran ceros", montoCop: "17000000" },
  ])("pesos a los que $nombre: se rechaza con 422 y no escribe nada", async ({ montoCop }) => {
    const dealId = await nuevoDeal("atendido");

    const e = await capturar(registrarAbono(db, comoCloser(), abono(dealId, "500", { montoCop })));

    expect(e.status).toBe(422);
    expect(e.message).toContain("pesos por dólar");
    expect(await abonosDe(dealId)).toHaveLength(0);
  });

  it("la cédula tecleada junto al pago se guarda con él, no sobrevive a un pago rechazado y no pisa la que ya existe", async () => {
    const dealId = await nuevoDeal("atendido");
    const [{ leadId }] = await db.select({ leadId: deals.leadId }).from(deals).where(eq(deals.id, dealId));
    await db.insert(miembrosPrograma).values({ userId: closer, programId }).onConflictDoNothing();
    const cedulaDelLead = async () => (await db.select({ cedula: leads.cedula }).from(leads).where(eq(leads.id, leadId)))[0].cedula;

    const e = await capturar(registrarAbono(db, comoCloser(), abono(dealId, "1000.01", { cedula: "1.020.304.050" })));
    expect(e.status).toBe(422);
    expect(await cedulaDelLead()).toBeNull();

    await registrarAbono(db, comoCloser(), abono(dealId, "300", { cedula: "1.020.304.050" }));
    expect(await cedulaDelLead()).toBe("1020304050");

    await registrarAbono(db, comoCloser(), abono(dealId, "100", { cedula: "999" }));
    expect(await cedulaDelLead()).toBe("1020304050");
  });
});

describe("registrarAbono: las rejas", () => {
  it("un sobrepago se rechaza y no escribe nada", async () => {
    const dealId = await nuevoDeal("atendido");
    await registrarAbono(db, comoCloser(), abono(dealId, "600"));

    const e = await capturar(registrarAbono(db, comoCloser(), abono(dealId, "400.01")));

    expect(e.status).toBe(422);
    // A-24: con el formato del contrato (`usd` de lib/format.ts), coma decimal.
    expect(e.message).toContain("(USD 400,00)");
    expect(e.message).toContain("(USD 400,01)");
    expect(await abonosDe(dealId)).toHaveLength(1);
    expect(await etapaDe(dealId)).toBe("ganado_parcial");
  });

  it("sin valor vendido congela el ticket de la cohorte antes de recibir el abono", async () => {
    const dealId = await nuevoDeal("atendido", { valorVendidoUsd: null });
    await registrarAbono(db, comoCloser(), abono(dealId, "100"));
    expect(await abonosDe(dealId)).toHaveLength(1);
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0].valorVendidoUsd).toBe("1000.00");
    expect(await etapaDe(dealId)).toBe("ganado_parcial");
  });

  it("solo USD: otra moneda es un 400 y no toca la base", async () => {
    const dealId = await nuevoDeal("atendido");
    const e = await capturar(registrarAbono(db, comoCloser(), abono(dealId, "400000", { moneda: "COP" })));
    expect(e.status).toBe(400);
    expect(await abonosDe(dealId)).toHaveLength(0);
  });

  it.each([
    { nombre: "Registrado", etapa: "registrado" as const, pendiente: null },
    { nombre: "Agendado", etapa: "agendado" as const, pendiente: null },
    { nombre: "Agendado + Re-agenda", etapa: "agendado" as const, pendiente: "reagenda" as const },
  ])(
    "desde $nombre no hay flecha a pagar: se rechaza y el abono se deshace",
    async ({ etapa, pendiente }) => {
      const dealId = await nuevoDeal(etapa, { pendiente });
      const e = await capturar(registrarAbono(db, comoCloser(), abono(dealId, "300")));
      expect(e.status).toBe(409);
      expect(await abonosDe(dealId)).toHaveLength(0);
      expect(await etapaDe(dealId)).toBe(etapa);
    },
  );

  it("un deal cerrado o anulado no recibe abonos", async () => {
    for (const etapa of ["ganado_completo", "cierre_perdido"] as const) {
      const id = await nuevoDeal(etapa);
      expect((await capturar(registrarAbono(db, comoCloser(), abono(id, "10")))).status).toBe(409);
    }
    const anulado = await nuevoDeal("atendido", { anuladoEn: new Date(), anuladoPor: gerente, motivoAnulacion: "error" });
    expect((await capturar(registrarAbono(db, comoCloser(), abono(anulado, "10")))).status).toBe(409);
  });

  it("solo quien trabaja leads registra; el gerente necesita la capacidad y el developer pasa", async () => {
    const dealId = await nuevoDeal("atendido");
    expect((await capturar(registrarAbono(db, { userId: otroCloser, rol: "closer", operaComoCloser: false }, abono(dealId, "10")))).status).toBe(403);
    expect((await capturar(registrarAbono(db, { userId: gerente, rol: "gerente", operaComoCloser: false }, abono(dealId, "10")))).status).toBe(403);
    await registrarAbono(db, { userId: gerente, rol: "gerente", operaComoCloser: true }, abono(dealId, "10"));
    const sinDueno = await nuevoDeal("atendido", { ownerUserId: null });
    expect((await capturar(registrarAbono(db, comoCloser(), abono(sinDueno, "10")))).status).toBe(409);
    await registrarAbono(db, { userId: developer, rol: "developer", operaComoCloser: false }, abono(dealId, "10"));
    expect(await abonosDe(dealId)).toHaveLength(2);
  });

  it("una plataforma inactiva se rechaza antes de escribir", async () => {
    const [pl] = await db.insert(plataformasPago).values({ nombre: "Vieja", activo: false }).returning();
    const dealId = await nuevoDeal("atendido");
    const e = await capturar(registrarAbono(db, comoCloser(), abono(dealId, "10", { plataformaId: pl.id })));
    expect(e.status).toBe(400);
    expect(await abonosDe(dealId)).toHaveLength(0);
  });

  it("sin plataforma responde 400 con el mensaje claro y no escribe", async () => {
    const dealId = await nuevoDeal("atendido");
    const sinPlataforma: Record<string, unknown> = { ...abono(dealId, "300") };
    delete sinPlataforma.plataformaId;

    const error = await capturar(registrarAbono(db, comoCloser(), sinPlataforma as never));

    expect(error).toMatchObject({ status: 400, message: "Elige la plataforma por la que entró el pago." });
    expect(await abonosDe(dealId)).toHaveLength(0);
  });

  it("dos abonos simultaneos que saldan el deal: solo uno entra", async () => {
    const dealId = await nuevoDeal("atendido");
    const resultados = await Promise.allSettled([
      registrarAbono(db, comoCloser(), abono(dealId, "1000")),
      registrarAbono(db, comoCloser(), abono(dealId, "1000")),
    ]);
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await abonosDe(dealId)).toHaveLength(1);
  });
});

describe("cambiarPlataformaDeAbono", () => {
  it("cambia la plataforma y deja rastro", async () => {
    const dealId = await nuevoDeal("atendido");
    const registrada = await registrarAbono(db, comoCloser(), abono(dealId, "300"));
    const nueva = (await db.insert(plataformasPago).values({ nombre: "Wompi" }).returning())[0];

    await cambiarPlataformaDeAbono(db, comoCloser(), {
      abonoId: registrada.abonoId,
      plataformaId: nueva.id,
      motivo: "Se eligió la plataforma equivocada.",
    });

    const [fila] = await abonosDe(dealId);
    expect(fila).toMatchObject({ enlacePagoId: null, plataformaId: nueva.id, monto: "300.00", fecha: "2026-09-28" });
    const cambios = (await db.select().from(changeLog).where(eq(changeLog.registroId, registrada.abonoId)))
      .filter((c) => c.campo === "plataformaId");
    expect(cambios).toContainEqual(expect.objectContaining({ valorAnterior: plataformaId, valorNuevo: nueva.id, userId: closer }));
  });

  it("exige motivo para corregir una plataforma existente y deja la corrección en la actividad", async () => {
    const dealId = await nuevoDeal("atendido");
    const registrada = await registrarAbono(db, comoCloser(), abono(dealId, "300"));
    const nueva = (await db.insert(plataformasPago).values({ nombre: "Mercado Pago" }).returning())[0];

    const error = await capturar(
      cambiarPlataformaDeAbono(db, comoCloser(), { abonoId: registrada.abonoId, plataformaId: nueva.id }),
    );
    expect(error).toMatchObject({ status: 422, message: "El motivo es obligatorio para cambiar la plataforma del abono." });
    expect((await abonosDe(dealId))[0].plataformaId).toBe(plataformaId);

    const motivo = "El soporte confirma que el pago entró por Mercado Pago.";
    await cambiarPlataformaDeAbono(db, comoCloser(), {
      abonoId: registrada.abonoId,
      plataformaId: nueva.id,
      motivo,
    });

    expect((await abonosDe(dealId))[0].plataformaId).toBe(nueva.id);
    expect(await db.select().from(dealActividades).where(eq(dealActividades.dealId, dealId))).toEqual(
      expect.arrayContaining([expect.objectContaining({ tipo: "nota", userId: closer, nota: expect.stringContaining(motivo) })]),
    );
  });

  it("un abono anulado responde 409 y no se modifica", async () => {
    const dealId = await nuevoDeal("atendido");
    const registrada = await registrarAbono(db, comoCloser(), abono(dealId, "300"));
    await anularAbono(db, comoCloser(), { abonoId: registrada.abonoId, motivo: "Duplicado" });
    const nueva = (await db.insert(plataformasPago).values({ nombre: "Bold" }).returning())[0];

    const error = await capturar(
      cambiarPlataformaDeAbono(db, comoCloser(), { abonoId: registrada.abonoId, plataformaId: nueva.id }),
    );

    expect(error.status).toBe(409);
    expect((await abonosDe(dealId))[0].plataformaId).toBe(plataformaId);
  });

  it("un closer que no es dueño recibe 403; el developer sí puede cambiarla", async () => {
    const dealId = await nuevoDeal("atendido");
    const registrada = await registrarAbono(db, comoCloser(), abono(dealId, "300"));
    const nueva = (await db.insert(plataformasPago).values({ nombre: "PayU" }).returning())[0];

    const error = await capturar(
      cambiarPlataformaDeAbono(
        db,
        { userId: otroCloser, rol: "closer", operaComoCloser: false },
        { abonoId: registrada.abonoId, plataformaId: nueva.id },
      ),
    );
    expect(error.status).toBe(403);

    await cambiarPlataformaDeAbono(
      db,
      { userId: developer, rol: "developer", operaComoCloser: false },
      { abonoId: registrada.abonoId, plataformaId: nueva.id, motivo: "Corrección administrativa." },
    );
    expect((await abonosDe(dealId))[0]).toMatchObject({ enlacePagoId: null, plataformaId: nueva.id });
  });
});

describe("anularAbono: la etapa se recalcula", () => {
  it("relee el abono despues del bloqueo y conserva la primera anulacion ante una lectura obsoleta", async () => {
    const dealId = await nuevoDeal("atendido");
    const a = await registrarAbono(db, comoCloser(), abono(dealId, "400"));
    const [obsoleto] = await abonosDe(dealId);
    await anularAbono(db, comoCloser(), { abonoId: a.abonoId, motivo: "Primera anulacion" });
    const [primera] = await abonosDe(dealId);
    const orden: string[] = [];

    // PGlite serializa transacciones: solo la primera lectura se sustituye por la fila
    // anterior. El bloqueo y las lecturas posteriores usan la base real del test.
    const conLecturaObsoleta = {
      transaction: (fn: (tx: Db) => Promise<unknown>) => db.transaction(async (tx) => {
        const select = tx.select.bind(tx);
        vi.spyOn(tx, "select").mockImplementation((...args) => {
          const consulta = select(...args);
          const from = consulta.from.bind(consulta);
          consulta.from = ((tabla: Parameters<typeof from>[0]) => {
            const q = from(tabla);
            if (tabla === abonos && orden.length === 0) {
              const where = q.where.bind(q);
              q.where = ((...condiciones: Parameters<typeof where>) => {
                const resultado = where(...condiciones);
                orden.push("lectura obsoleta");
                vi.spyOn(resultado, "execute").mockResolvedValue([obsoleto]);
                return resultado;
              }) as typeof q.where;
            } else if (tabla === abonos) {
              orden.push("lectura fresca");
            }
            if (tabla === deals) {
              const bloquear = q.for.bind(q);
              q.for = ((...opciones: Parameters<typeof bloquear>) => {
                orden.push("bloqueo");
                return bloquear(...opciones);
              }) as typeof q.for;
            }
            return q;
          }) as typeof consulta.from;
          return consulta;
        });
        return fn(tx as unknown as Db);
      }),
    } as unknown as Db;

    const e = await capturar(anularAbono(conLecturaObsoleta, { userId: gerente, rol: "gerente", operaComoCloser: false }, { abonoId: a.abonoId, motivo: "Segunda anulacion" }));
    expect(e).toMatchObject({ status: 409, message: "El abono ya está anulado." });
    expect(orden.slice(0, 3)).toEqual(["lectura obsoleta", "bloqueo", "lectura fresca"]);
    expect((await abonosDe(dealId))[0]).toMatchObject({
      anuladoPor: closer, motivoAnulacion: "Primera anulacion", anuladoEn: primera.anuladoEn,
    });
  });

  it("anular el abono que cerró el deal lo saca de Completo, con su historial", async () => {
    const dealId = await nuevoDeal("compromiso_verbal");
    await registrarAbono(db, comoCloser(), abono(dealId, "400"));
    const cierre = await registrarAbono(db, comoCloser(), abono(dealId, "600"));
    expect(await etapaDe(dealId)).toBe("ganado_completo");

    const r = await anularAbono(db, comoCloser(), { abonoId: cierre.abonoId, motivo: "Monto mal tecleado" });

    expect(r).toMatchObject({ etapa: "ganado_parcial", movioElDeal: true });
    expect((await historial(dealId)).map((x) => [x.de, x.a])).toEqual([
      ["compromiso_verbal", "ganado_parcial"],
      ["ganado_parcial", "ganado_completo"],
      ["ganado_completo", "ganado_parcial"],
    ]);
    const saldo = (await saldosDeDeals(db, [dealId])).get(dealId)!;
    expect(saldo).toMatchObject({ abonado: 400, saldo: 600 });
    const [anulado] = await db.select().from(abonos).where(eq(abonos.id, cierre.abonoId));
    expect(anulado).toMatchObject({ anuladoPor: closer, motivoAnulacion: "Monto mal tecleado" });
    expect(anulado.anuladoEn).not.toBeNull();
  });

  it("si el deal estaba en Completo por UN solo abono, vuelve a la etapa de donde venía", async () => {
    const dealId = await nuevoDeal("contactado");
    const unico = await registrarAbono(db, comoCloser(), abono(dealId, "1000"));
    expect(await etapaDe(dealId)).toBe("ganado_completo");

    const r = await anularAbono(db, comoCloser(), { abonoId: unico.abonoId, motivo: "Era otro cliente" });

    expect(r).toMatchObject({ etapa: "contactado", movioElDeal: true });
    expect(await etapaDe(dealId)).toBe("contactado");
  });

  it("anular el único abono de un Abonado lo devuelve a Atendido, no a otra etapa", async () => {
    const dealId = await nuevoDeal("atendido");
    const primero = await registrarAbono(db, comoCloser(), abono(dealId, "300"));
    const r = await anularAbono(db, comoCloser(), { abonoId: primero.abonoId, motivo: "Duplicado" });
    expect(r.etapa).toBe("atendido");
    // Y puede volver a pagar: el deal quedó en una etapa desde donde hay flecha a pagar.
    expect((await registrarAbono(db, comoCloser(), abono(dealId, "300"))).etapa).toBe("ganado_parcial");
  });

  it("sin historial de pago (deal migrado) vuelve a Compromiso Verbal", async () => {
    const dealId = await nuevoDeal("ganado_parcial");
    const [a] = await abonoDePrueba(db, { dealId, programId, fecha: "2026-09-01", monto: "300", closerId: "Maru" })
      ;
    const r = await anularAbono(db, comoCloser(), { abonoId: a.id, motivo: "No entró la plata" });
    expect(r.etapa).toBe("compromiso_verbal");
  });

  it("anular un abono que no era el último no mueve el deal", async () => {
    const dealId = await nuevoDeal("atendido");
    const a1 = await registrarAbono(db, comoCloser(), abono(dealId, "300"));
    await registrarAbono(db, comoCloser(), abono(dealId, "200"));
    const r = await anularAbono(db, comoCloser(), { abonoId: a1.abonoId, motivo: "Error de tecleo" });
    expect(r).toMatchObject({ etapa: "ganado_parcial", movioElDeal: false });
    expect((await saldosDeDeals(db, [dealId])).get(dealId)).toMatchObject({ abonado: 200, saldo: 800 });
  });

  it("el motivo es opcional, el blanco queda nulo y un abono no se anula dos veces", async () => {
    const dealId = await nuevoDeal("atendido");
    const a = await registrarAbono(db, comoCloser(), abono(dealId, "300"));
    await anularAbono(db, comoCloser(), { abonoId: a.abonoId, motivo: "  " });
    expect((await db.select({ motivo: abonos.motivoAnulacion }).from(abonos).where(eq(abonos.id, a.abonoId)))[0].motivo).toBeNull();
    expect((await capturar(anularAbono(db, comoCloser(), { abonoId: a.abonoId, motivo: "Otra vez" }))).status).toBe(409);
  });

  it("un closer ajeno no anula; el autor puede aun con la cohorte cerrada", async () => {
    const dealId = await nuevoDeal("atendido");
    const a = await registrarAbono(db, comoCloser(), abono(dealId, "300"));

    expect((await capturar(anularAbono(db, { userId: otroCloser, rol: "closer", operaComoCloser: false }, { abonoId: a.abonoId, motivo: "x" }))).status).toBe(403);

    await db.update(cohorts).set({ fechaInicioVentas: "2000-01-01", fechaCierreVentas: "2000-01-02" }).where(eq(cohorts.id, cohortId));
    const r = await anularAbono(db, comoCloser(), { abonoId: a.abonoId, motivo: "x" });
    expect(r.etapa).toBe("atendido");
  });

  it("dos closers sin closer_id: uno no anula el abono del otro; quién cobró lo dice la FK", async () => {
    await db.update(users).set({ closerId: null }).where(inArray(users.id, [closer, otroCloser]));
    const dealId = await nuevoDeal("atendido");
    const a = await registrarAbono(db, comoCloser(), abono(dealId, "300"));

    expect((await capturar(anularAbono(db, { userId: otroCloser, rol: "closer", operaComoCloser: false }, { abonoId: a.abonoId, motivo: "x" }))).status).toBe(403);
    expect(await anularAbono(db, comoCloser(), { abonoId: a.abonoId, motivo: "Error de tecleo" })).toMatchObject({ etapa: "atendido" });
  });

  it("anular el abono de un Completo cuando el lead ya tiene otro deal abierto se bloquea con un 409 claro (D3)", async () => {
    const dealId = await nuevoDeal("atendido");
    const cierre = await registrarAbono(db, comoCloser(), abono(dealId, "1000"));
    expect(await etapaDe(dealId)).toBe("ganado_completo");
    // El lead vuelve a aplicar y abre un segundo deal: el cupo estaba libre porque el primero es Completo.
    const [d] = await db.select({ leadId: deals.leadId }).from(deals).where(eq(deals.id, dealId));
    await db.insert(deals).values({ leadId: d.leadId, programId, cohortId, etapa: "contactado", ownerUserId: closer });

    const e = await capturar(anularAbono(db, comoCloser(), { abonoId: cierre.abonoId, motivo: "Error" }));

    expect(e.status).toBe(409);
    expect(e.message).toContain("otro deal abierto");
    // No se escribio nada: el abono sigue vigente y el deal sigue Completo.
    const [fila] = await db.select().from(abonos).where(eq(abonos.id, cierre.abonoId));
    expect(fila.anuladoEn).toBeNull();
    expect(await etapaDe(dealId)).toBe("ganado_completo");
  });

  it("y si el otro deal ya se cerró o se anuló, la anulación sí procede", async () => {
    const dealId = await nuevoDeal("atendido");
    const cierre = await registrarAbono(db, comoCloser(), abono(dealId, "1000"));
    const [d] = await db.select({ leadId: deals.leadId }).from(deals).where(eq(deals.id, dealId));
    await db.insert(deals).values({ leadId: d.leadId, programId, cohortId, etapa: "cierre_perdido", ownerUserId: closer });
    await db.insert(deals).values({ leadId: d.leadId, programId, cohortId, etapa: "contactado", ownerUserId: closer, anuladoEn: new Date(), anuladoPor: gerente, motivoAnulacion: "error" });
    const r = await anularAbono(db, comoCloser(), { abonoId: cierre.abonoId, motivo: "Error" });
    expect(r.etapa).toBe("atendido");
  });

  it("anular en un deal perdido escribe la anulación y no mueve la etapa", async () => {
    const dealId = await nuevoDeal("cierre_perdido");
    const [a] = await abonoDePrueba(db, { dealId, programId, fecha: "2026-09-01", monto: "100", closerId: "Maru" });
    const r = await anularAbono(db, { userId: gerente, rol: "gerente", operaComoCloser: false }, { abonoId: a.id, motivo: "Devuelto" });
    expect(r).toMatchObject({ etapa: "cierre_perdido", movioElDeal: false });
  });

  // Falla si anular un abono de un deal en A futuro o perdido, con otro abono vigente, intenta devolverlo a Ganado
  // Pago Parcial: no hay flecha desde ahí y la anulación responde 422 (ticket 552, punto 9).
  it.each(["a_futuro", "cierre_perdido"] as const)("en %s con otro abono vigente, anular no mueve la etapa", async (etapa) => {
    const dealId = await nuevoDeal("atendido");
    const a1 = await registrarAbono(db, comoCloser(), abono(dealId, "300"));
    await registrarAbono(db, comoCloser(), abono(dealId, "200"));
    await db.update(deals).set({ etapa }).where(eq(deals.id, dealId));

    const r = await anularAbono(db, comoCloser(), { abonoId: a1.abonoId, motivo: "Error de tecleo" });

    expect(r).toMatchObject({ etapa, movioElDeal: false });
    expect((await saldosDeDeals(db, [dealId])).get(dealId)).toMatchObject({ abonado: 200 });
  });
});

describe("comprobante posterior", () => {
  it("completa el comprobante de Ganado completo y deja la nota firmada por el actor", async () => {
    const dealId = await nuevoDeal("ganado_completo");
    const [registrado] = await abonoDePrueba(db, {
      dealId,
      programId,
      fecha: "2026-09-28",
      monto: "1000",
      moneda: "USD",
      registradoPorUserId: closer,
    });

    await pegarComprobante(db, comoCloser(), {
      abonoId: registrado.id,
      comprobanteUrl: "https://drive.google.com/completo",
    });

    expect((await abonosDe(dealId))[0].comprobanteUrl).toBe("https://drive.google.com/completo");
    expect(await db.select().from(dealActividades).where(eq(dealActividades.dealId, dealId))).toMatchObject([
      {
        tipo: "nota",
        userId: closer,
        nota: "Se pegó el comprobante del abono con el deal ya en Ganado completo.",
      },
    ]);
  });

  it("ignora abonos anulados y pegar el link deja rastro", async () => {
    const dealId = await nuevoDeal("atendido");
    const registrado = await registrarAbono(db, comoCloser(), abono(dealId, "300", { comprobanteUrl: undefined }));
    expect(await dealsConAbonoSinComprobante(db, [dealId])).toEqual(new Set([dealId]));

    await pegarComprobante(db, comoCloser(), { abonoId: registrado.abonoId, comprobanteUrl: "https://drive.google.com/soporte" });
    expect(await dealsConAbonoSinComprobante(db, [dealId])).toEqual(new Set());
    expect((await abonosDe(dealId))[0].comprobanteUrl).toBe("https://drive.google.com/soporte");
    expect(await db.select().from(changeLog).where(and(eq(changeLog.tabla, "abonos"), eq(changeLog.registroId, registrado.abonoId), eq(changeLog.campo, "comprobanteUrl")))).toHaveLength(1);

    const otro = await nuevoDeal("atendido");
    const anulado = await registrarAbono(db, comoCloser(), abono(otro, "100", { comprobanteUrl: undefined }));
    await anularAbono(db, comoCloser(), { abonoId: anulado.abonoId, motivo: "Duplicado" });
    expect(await dealsConAbonoSinComprobante(db, [otro])).toEqual(new Set());
  });

  it("rechaza al closer que no es dueño", async () => {
    const dealId = await nuevoDeal("atendido");
    const registrado = await registrarAbono(db, comoCloser(), abono(dealId, "300", { comprobanteUrl: undefined }));
    const error = await capturar(pegarComprobante(db, { userId: otroCloser, rol: "closer", operaComoCloser: false }, {
      abonoId: registrado.abonoId,
      comprobanteUrl: "https://drive.google.com/ajeno",
    }));
    expect(error.status).toBe(403);
    expect((await abonosDe(dealId))[0].comprobanteUrl).toBeNull();
  });

  // Falla si pegar un comprobante después acepta lo que registrar el abono rechaza, en especial un enlace que vence.
  it("rechaza un link que no es URL o que vence", async () => {
    const dealId = await nuevoDeal("atendido");
    const registrado = await registrarAbono(db, comoCloser(), abono(dealId, "300", { comprobanteUrl: undefined }));
    for (const comprobanteUrl of ["no-es-url", "https://cubo.example.test/pago.png?X-Amz-Expires=3600"]) {
      const error = await capturar(pegarComprobante(db, comoCloser(), { abonoId: registrado.abonoId, comprobanteUrl }));
      expect(error.status, comprobanteUrl).toBe(400);
    }
    expect((await abonosDe(dealId))[0].comprobanteUrl).toBeNull();
  });
});

describe("comprobante que ya está en otro deal", () => {
  const link = "https://drive.google.com/pago-compartido";

  async function avisosConfirmados(abonoId: string) {
    return db.select().from(changeLog).where(and(eq(changeLog.registroId, abonoId), eq(changeLog.campo, "comprobante_repetido")));
  }

  // Falla si el mismo enlace entra callado en el deal de otra persona (al registrar o al pegar), si el aviso no dice de
  // quién es, si el rechazo deja algo escrito, o si confirmarlo no deja constancia de quién lo hizo.
  it("el mismo enlace se rechaza diciendo de quién es, y solo confirmado entra y deja rastro", async () => {
    const primero = await nuevoDeal("atendido");
    const nombreDelPrimero = `Lead ${leadN}`;
    await registrarAbono(db, comoCloser(), abono(primero, "300", { comprobanteUrl: link }));

    const segundo = await nuevoDeal("atendido");
    const datos = abono(segundo, "200", { comprobanteUrl: ` ${link} ` });
    const alRegistrar = await capturar(registrarAbono(db, comoCloser(), datos));
    expect(alRegistrar).toBeInstanceOf(ComprobanteRepetidoError);
    expect(alRegistrar.status).toBe(422);
    expect(alRegistrar.message).toContain(nombreDelPrimero);
    expect(alRegistrar.message).toContain("maru@retiagrowth.com");
    expect(await abonosDe(segundo)).toHaveLength(0);
    const registrado = await registrarAbono(db, comoCloser(), { ...datos, confirmarComprobanteRepetido: true });
    expect(await avisosConfirmados(registrado.abonoId)).toMatchObject([{ tabla: "abonos", userId: closer }]);

    const tercero = await nuevoDeal("atendido");
    const { abonoId } = await registrarAbono(db, comoCloser(), abono(tercero, "100", { comprobanteUrl: undefined }));
    expect(await capturar(pegarComprobante(db, comoCloser(), { abonoId, comprobanteUrl: link }))).toBeInstanceOf(ComprobanteRepetidoError);
    expect((await abonosDe(tercero))[0].comprobanteUrl).toBeNull();
    await pegarComprobante(db, comoCloser(), { abonoId, comprobanteUrl: link, confirmarComprobanteRepetido: true });
    expect((await abonosDe(tercero))[0].comprobanteUrl).toBe(link);
    expect(await avisosConfirmados(abonoId)).toMatchObject([{ tabla: "abonos", userId: closer }]);
  });

  // Falla si el aviso revela a una persona de otro programa, o si un abono o un deal anulado sigue frenando el pago bueno.
  it("no avisa por otro programa ni por un abono o un deal anulado", async () => {
    const [otroPrograma] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "otro", nombre: "Otro" }).returning();
    const [ajeno] = await db.insert(leads)
      .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: otroPrograma.id, emailNormalizado: "ajeno@correo.co", nombre: "Persona Ajena" })
      .returning();
    const [dealAjeno] = await db.insert(deals)
      .values({ leadId: ajeno.id, programId: otroPrograma.id, etapa: "atendido", ownerUserId: closer, valorVendidoUsd: "1000" })
      .returning();
    await abonoDePrueba(db, { dealId: dealAjeno.id, programId: otroPrograma.id, fecha: "2026-09-28", monto: "300", comprobanteUrl: link });

    const conAbonoAnulado = await nuevoDeal("atendido");
    const anulado = await registrarAbono(db, comoCloser(), abono(conAbonoAnulado, "300", { comprobanteUrl: link }));
    await anularAbono(db, comoCloser(), { abonoId: anulado.abonoId, motivo: "Era de otra persona" });

    const anulable = await nuevoDeal("atendido");
    await registrarAbono(db, comoCloser(), abono(anulable, "300", { comprobanteUrl: link }));
    await db.update(deals).set({ anuladoEn: new Date(), anuladoPor: closer, motivoAnulacion: "Duplicado" }).where(eq(deals.id, anulable));

    const bueno = await nuevoDeal("atendido");
    const { abonoId } = await registrarAbono(db, comoCloser(), abono(bueno, "300", { comprobanteUrl: link }));
    expect(await avisosConfirmados(abonoId)).toHaveLength(0);
  });
});

describe("registrarAbono: la cohorte se asigna sola la primera vez que el deal recibe plata (063)", () => {
  it("un deal sin cohorte (Sin SKU) no recibe la activa por fecha: rechaza con 409 y no escribe (ADR 0140)", async () => {
    const dealId = await nuevoDeal("atendido", { cohortId: null, valorVendidoUsd: null });
    const error = await capturar(registrarAbono(db, comoCloser(), abono(dealId, "300")));
    expect(error.status).toBe(409);
    expect(await abonosDe(dealId)).toHaveLength(0);
    const [d] = await db.select({ cohortId: deals.cohortId }).from(deals).where(eq(deals.id, dealId));
    expect(d.cohortId).toBeNull();
  });

  it("un deal que ya tiene cohorte no se toca", async () => {
    const [otra] = await insertarCiclosDePrueba(db, { programId, codigo: "C2", metaCupos: 10, fechaInicioClases: "2026-12-01", fechaCierreVentas: "2026-11-25" });
    await skuVirtualDePrueba(db, otra.id);
    const dealId = await nuevoDeal("atendido", { cohortId: otra.id });
    const r = await registrarAbono(db, comoCloser(), abono(dealId, "300"));
    expect(r.cohorteAsignada).toBeNull();
    const [d] = await db.select({ cohortId: deals.cohortId }).from(deals).where(eq(deals.id, dealId));
    expect(d.cohortId).toBe(otra.id);
  });

});

import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

// La cohorte activa se deduce de su ventana y del día de hoy (ADR 0137 punto 5): el test fija
// un día dentro de las ventanas que siembra, en vez de marcar la cohorte activa a mano.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-15T17:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
});
