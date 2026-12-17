import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dealEtapaHistorial, calls, deals, leads, programs, users, definicionCitas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { tiposDeCitasDelDeal } from "@/lib/deals/tipo-de-cita";
import { citasPorTipoDelRango } from "@/lib/queries/tipo-de-cita";
import { listaDeMetrica, resumenDeMetrica } from "@/lib/queries/metricas-con-filas";
import { agrupar as agruparVentas, listar as listarVentas } from "@/lib/queries/hechos/venta";
import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

/**
 * Este test necesita Postgres porque protege la paridad entre el `lag()` de la vista y su gemela en memoria.
 * Falla si cambia el orden fecha/created_at/id, si una anulada entra en la secuencia o si los repartos dejan de
 * partir exactamente las cifras canónicas de Citas, o si los grupos de cierre dejan de sumar las Ventas (una venta sin llamada no puede desaparecer).
 */

const RANGO = { desde: "2026-11-01", hasta: "2026-11-30" };
const fecha = (dia: number) => new Date(`2026-11-${String(dia).padStart(2, "0")}T10:00:00-05:00`);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let ventaEnLlamada: string;
let ventaConSeguimiento: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  await vaciar();
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "tipos-de-cita", nombre: "Tipos" }).returning();
  programId = programa.id;
  const [setter] = await db.insert(users).values({ email: "setter-tipos@retia.test", rol: "closer" }).returning();
  let numero = 0;
  const crearDeal = async (etapa: "en_gestion" | "ganado_parcial" = "en_gestion") => {
    numero += 1;
    const [lead] = await db.insert(leads).values({
      programId,
      emailNormalizado: `tipo-${numero}@retia.test`,
      fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    }).returning();
    // deals_venta_con_dueno: una venta siempre tiene dueño.
    return db.insert(deals).values({ programId, leadId: lead.id, etapa, ownerUserId: etapa === "ganado_parcial" ? setter.id : null })
      .returning().then(([deal]) => deal);
  };

  const secuencia = await crearDeal();
  await db.insert(calls).values([
    { id: id(1), programId, dealId: secuencia.id, fechaAgenda: fecha(1), createdAt: fecha(1), resultado: "show" },
    { id: id(2), programId, dealId: secuencia.id, fechaAgenda: fecha(2), createdAt: fecha(2), resultado: "no_show" },
    { id: id(3), programId, dealId: secuencia.id, fechaAgenda: fecha(3), createdAt: fecha(3), resultado: "cancelada" },
    { id: id(4), programId, dealId: secuencia.id, fechaAgenda: fecha(4), createdAt: fecha(4), resultado: "reagendada" },
    { id: id(5), programId, dealId: secuencia.id, fechaAgenda: fecha(5), createdAt: fecha(5), resultado: "agendada" },
    { id: id(6), programId, dealId: secuencia.id, fechaAgenda: fecha(6), createdAt: fecha(6), resultado: "show" },
    { id: id(7), programId, dealId: secuencia.id, fechaAgenda: fecha(7), createdAt: fecha(7), resultado: "show" },
  ]);

  const conSetter = await crearDeal();
  await db.insert(calls).values({ id: id(8), programId, dealId: conSetter.id, setterUserId: setter.id, fechaAgenda: fecha(8), createdAt: fecha(8), resultado: "show" });
  await db.insert(calls).values({ id: id(9), programId, dealId: null, fechaAgenda: fecha(9), createdAt: fecha(9), resultado: "show" });

  const conAnulada = await crearDeal();
  await db.insert(calls).values([
    { id: id(10), programId, dealId: conAnulada.id, fechaAgenda: fecha(10), createdAt: fecha(10), resultado: "no_show" },
    { id: id(11), programId, dealId: conAnulada.id, fechaAgenda: fecha(11), createdAt: fecha(11), resultado: "show", anuladoEn: fecha(20), anuladoPor: setter.id, motivoAnulacion: "captura duplicada" },
    { id: id(12), programId, dealId: conAnulada.id, fechaAgenda: fecha(12), createdAt: fecha(12), resultado: "show" },
  ]);

  const empate = await crearDeal();
  await db.insert(calls).values([
    { id: id(20), programId, dealId: empate.id, fechaAgenda: fecha(13), createdAt: fecha(13), resultado: "show" },
    { id: id(21), programId, dealId: empate.id, fechaAgenda: fecha(13), createdAt: fecha(14), resultado: "no_show" },
    { id: id(22), programId, dealId: empate.id, fechaAgenda: fecha(13), createdAt: fecha(14), resultado: "show" },
  ]);

  const ventaPrimera = await crearDeal("ganado_parcial");
  const ventaSetting = await crearDeal("ganado_parcial");
  const ventaSinLlamada = await crearDeal("ganado_parcial");
  await db.insert(calls).values([
    { id: id(30), programId, dealId: ventaPrimera.id, fechaAgenda: fecha(14), createdAt: fecha(14), resultado: "cerrada" },
    { id: id(31), programId, dealId: ventaSetting.id, setterUserId: setter.id, fechaAgenda: fecha(14), createdAt: fecha(14), resultado: "cerrada" },
  ]);
  await db.insert(dealEtapaHistorial).values([ventaPrimera, ventaSetting, ventaSinLlamada].map((deal) => ({
    dealId: deal.id,
    de: "compromiso_verbal" as const,
    a: "ganado_parcial" as const,
    fecha: fecha(15),
  })));

  // Con abono: la llamada atendida del día del primer pago cierra «en la llamada»; la de días antes, «con seguimiento».
  const pagadaEnLlamada = await crearDeal("ganado_parcial");
  const pagadaConSeguimiento = await crearDeal("ganado_parcial");
  ventaEnLlamada = pagadaEnLlamada.id;
  ventaConSeguimiento = pagadaConSeguimiento.id;
  await db.insert(calls).values([
    { id: id(32), programId, dealId: pagadaEnLlamada.id, fechaAgenda: fecha(16), createdAt: fecha(16), resultado: "cerrada" },
    { id: id(33), programId, dealId: pagadaConSeguimiento.id, fechaAgenda: fecha(17), createdAt: fecha(17), resultado: "cerrada" },
  ]);
  await db.insert(dealEtapaHistorial).values([
    { dealId: pagadaEnLlamada.id, de: "compromiso_verbal" as const, a: "ganado_parcial" as const, fecha: fecha(16) },
    { dealId: pagadaConSeguimiento.id, de: "compromiso_verbal" as const, a: "ganado_parcial" as const, fecha: fecha(19) },
  ]);
  await abonoDePrueba(db, [
    { dealId: pagadaEnLlamada.id, programId, fecha: "2026-11-16", monto: "100", moneda: "USD" },
    { dealId: pagadaConSeguimiento.id, programId, fecha: "2026-11-19", monto: "100", moneda: "USD" },
  ]);
});

afterAll(async () => cerrar());

describe("tipo de cita", () => {
  it("la vista y la gemela en memoria clasifican igual toda la secuencia", async () => {
    const filas = await db.select().from(calls);
    const enMemoria = tiposDeCitasDelDeal(filas);
    const deLaVista = await db.select({ id: definicionCitas.idDeLaLlamada, tipo: definicionCitas.tipo }).from(definicionCitas);
    expect(new Map(deLaVista.map((fila) => [fila.id, fila.tipo]))).toEqual(enMemoria);
    expect(enMemoria.get(id(1))).toBe("primera");
    expect(enMemoria.get(id(9))).toBe("primera");
    expect(enMemoria.get(id(8))).toBe("setting");
    expect(enMemoria.get(id(2))).toBe("seguimiento");
    expect([id(3), id(4), id(5)].map((callId) => enMemoria.get(callId))).toEqual(["reagenda", "reagenda", "reagenda"]);
    expect(enMemoria.get(id(6))).toBe("sin_definir");
    expect(enMemoria.has(id(11))).toBe(false);
    expect(enMemoria.get(id(12))).toBe("reagenda");
    expect([id(20), id(21), id(22)].map((callId) => enMemoria.get(callId))).toEqual(["primera", "seguimiento", "reagenda"]);
  });

  it("los tipos parten exactamente las Citas del Hub", async () => {
    const alcance = { programId, rango: RANGO };
    const [porCita, [citas]] = await Promise.all([
      citasPorTipoDelRango(alcance, db),
      resumenDeMetrica("agendas", { ...alcance, hoy: RANGO.hasta }, db),
    ]);
    expect(Object.values(porCita).reduce((suma, cantidad) => suma + cantidad, 0)).toBe(citas.subtotal.cantidad);
    for (const [tipo, cantidad] of Object.entries(porCita)) {
      const [lista] = await listaDeMetrica("agendas", { ...alcance, hoy: RANGO.hasta, tipoDeCita: tipo as keyof typeof porCita }, 1, db);
      expect(lista.subtotal.cantidad, `lista de Citas ${tipo}`).toBe(cantidad);
    }
  });

  it("los grupos de cierre parten exactamente las Ventas del Hub y cada venta cae en el suyo", async () => {
    const alcance = { programId, rango: RANGO };
    const [filas, [ventas]] = await Promise.all([
      agruparVentas(db, { ...alcance, agruparPor: ["grupo_de_cierre"] }),
      resumenDeMetrica("cierres", { ...alcance, hoy: RANGO.hasta }, db),
    ]);
    expect(filas.reduce((suma, fila) => suma + fila.ventas, 0)).toBe(ventas.subtotal.cantidad);
    expect(Object.fromEntries(filas.map((fila) => [fila.grupo_de_cierre, fila.ventas]))).toEqual({
      ventas_sin_llamada: 3, cerro_en_la_llamada: 1, cerro_con_seguimiento: 1,
    });
  });

  it("filtrar por grupo de cierre devuelve exactamente las ventas de ese grupo, agrupado y en la lista", async () => {
    const alcance = { programId, rango: RANGO };
    for (const [grupo, dealId] of [["cerro_en_la_llamada", ventaEnLlamada], ["cerro_con_seguimiento", ventaConSeguimiento]] as const) {
      const filtros = { grupo_de_cierre: [grupo] };
      const agrupadas = await agruparVentas(db, { ...alcance, agruparPor: ["grupo_de_cierre"], filtros });
      expect(agrupadas, grupo).toEqual([{ grupo_de_cierre: grupo, ventas: 1 }]);
      const lista = await listarVentas(db, { ...alcance, filtros, pagina: { numero: 1, tamano: 50 } });
      expect(lista.total, grupo).toBe(1);
      expect(lista.filas.map((fila) => fila.dealId), grupo).toEqual([dealId]);
    }
  });
});
