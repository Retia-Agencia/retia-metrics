import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Session } from "next-auth";
import { calls, deals, dealEtapaHistorial, leads, miembrosPrograma, programs, sources, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { consultarMetricaMcp, resumenDelHubMcp } from "@/lib/mcp/herramientas/metricas";
import type { ContextoMcp } from "@/lib/mcp/herramientas";
import { resumenDeMetrica } from "@/lib/queries/metricas-con-filas";
import { vistaDeLista } from "@/lib/queries/vista-metrica";
import { armarVistaDelDashboard, resolverContextoDeVista } from "@/lib/queries/vista-dashboard";
import { cargarPautaSemanal } from "@/lib/queries/hechos/pauta-semanal";
import { vistaDeEscalera } from "@/lib/queries/vista-escalera";
import { hoyEnBogota } from "@/lib/format";
import { leerProyeccion, ventanaRitmoDeUrl } from "@/lib/queries/proyeccion";
import { leerCumplimientoDeCohorte } from "@/lib/metas/cumplimiento-de-cohorte";
import { calcularProyeccionDeRoas } from "@/lib/queries/proyeccion-roas";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { ejecutarHerramienta } from "@/lib/mcp/herramientas";
import { ErrorDeApp } from "@/lib/errors";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programaA: string;
let programaB: string;
let fuenteA: string;
let fuenteB: string;
let gerenteId: string;
let paidId: string;
let closerId: string;

const HOY = "2026-11-06";
const RANGO = { desde: "2026-11-01", hasta: HOY };

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));

beforeEach(async () => {
  await vaciar();
  const [a, b] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "programa-a", nombre: "Programa A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "programa-b", nombre: "Programa B" },
  ]).returning();
  programaA = a.id;
  programaB = b.id;
  const [origenA, origenB] = await db.insert(sources).values([
    { programId: programaA, nombre: "Formulario A" },
    { programId: programaB, nombre: "Formulario B" },
  ]).returning();
  fuenteA = origenA.id;
  fuenteB = origenB.id;
  const [gerente, paid, closer] = await db.insert(users).values([
    { email: "gerente-metricas@retia.test", rol: "gerente" },
    { email: "paid-metricas@retia.test", rol: "paid_trafficker" },
    { email: "closer-metricas@retia.test", rol: "closer", closerId: "Ana" },
  ]).returning();
  gerenteId = gerente.id;
  paidId = paid.id;
  closerId = closer.id;
  await db.insert(miembrosPrograma).values({ userId: closerId, programId: programaA });

  async function venta(programId: string, correo: string, anulada = false) {
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: correo }).returning();
    await db.insert(submissions).values({
      sourceId: programId === programaA ? fuenteA : fuenteB,
      leadId: lead.id,
      token: correo,
      fechaEnvio: new Date("2026-11-05T08:00:00-05:00"),
      utmSource: "facebook",
      utmMedium: "paid_social",
    });
    const [deal] = await db.insert(deals).values({
      programId,
      leadId: lead.id,
      ownerUserId: closerId,
      etapa: "ganado_parcial",
      valorVendidoUsd: "797",
      anuladoEn: anulada ? new Date("2026-11-05T12:00:00-05:00") : null,
      anuladoPor: anulada ? gerenteId : null,
      motivoAnulacion: anulada ? "Corrección de prueba" : null,
    }).returning();
    await db.insert(dealEtapaHistorial).values({
      dealId: deal.id,
      a: "ganado_parcial",
      fecha: new Date("2026-11-05T10:00:00-05:00"),
    });
    return deal;
  }

  const vigente = await venta(programaA, "vigente@retia.test");
  await venta(programaA, "anulada@retia.test", true);
  await venta(programaB, "otro-programa@retia.test");
  await db.insert(calls).values({
    programId: programaA,
    dealId: vigente.id,
    closerUserId: closerId,
    resultado: "agendada",
    fechaAgenda: new Date("2026-11-06T15:00:00-05:00"),
    createdAt: new Date("2026-11-05T09:00:00-05:00"),
  });
}, 60_000);

afterAll(async () => cerrar());

function contexto(userId: string, rol: ContextoMcp["rol"]): ContextoMcp {
  return {
    db,
    session: { user: { id: userId, email: `${rol}@retia.test`, name: rol } } as Session,
    rol,
    tokenId: crypto.randomUUID(),
    escritura: false,
  };
}

describe("herramientas MCP de métricas", () => {
  it("resumen_del_hub conserva la cifra de la página y excluye anuladas y otro programa", async () => {
    const entradaDeVista = { programId: programaA, hoy: HOY, periodo: { preset: "custom" as const, a: RANGO, comparaciones: [] }, preset: "custom" };
    const contextoVista = await resolverContextoDeVista(entradaDeVista, db);
    const pagina = await armarVistaDelDashboard(entradaDeVista, db, contextoVista);

    const salida = await ejecutarHerramienta(resumenDelHubMcp, contexto(gerenteId, "gerente"), {
      programa: "programa-a", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta,
    });
    const estructurado = salida.estructurado as {
      cifras: { ventas: { valor: number }; vendido: { valor: number }; recaudado: { valor: number }; por_cobrar: { valor: number }; sobrepago: { valor: number } };
      tasas: { asistencia: { valor: number | null; base: number }; cita_a_venta: { valor: number | null; base: number } };
    };

    expect(pagina.embudo.cierres).toBe(1);
    expect(estructurado.cifras.ventas.valor).toBe(pagina.embudo.cierres);
    expect(estructurado.cifras.vendido.valor).toBe(pagina.dinero.vendido);
    // Falla si el sobrepago no se expone: sin él, Vendido no cuadra con Recaudado + Por cobrar (557, H-MET-7).
    const { vendido, recaudado, por_cobrar: porCobrar, sobrepago } = estructurado.cifras;
    expect(sobrepago.valor).toBe(pagina.dinero.sobrepago);
    expect(recaudado.valor + porCobrar.valor - sobrepago.valor).toBeCloseTo(vendido.valor);
    expect(estructurado.tasas.asistencia.valor).toBe(pagina.embudo.razonShow.valor);
    expect(estructurado.tasas.cita_a_venta.valor).toBe(pagina.embudo.agendaAVenta);
    // Falla si la tasa del grupo vuelve sin su base: un 0 % de una cita cancelada se leía como «sin citas».
    expect(estructurado.tasas.asistencia.base).toBe(pagina.embudo.razonShow.base);
    expect(estructurado.tasas.cita_a_venta.base).toBe(pagina.embudo.grupo.razonAgendaAVenta.base);
    expect(resumenDelHubMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    expect(Object.keys(salida.estructurado)).not.toContain("vista");
    expect(JSON.stringify(salida.estructurado)).not.toMatch(/"(?:contratadoUsd|embudo|cierres|dinero)"\s*:/);
    expect(salida.texto).toContain("cobertura");
  });

  it("resumen_del_hub conserva Pauta, pérdidas y cita a pago de los loaders de las pantallas", async () => {
    const hoyMcp = hoyEnBogota();
    const entradaDeVista = { programId: programaA, hoy: HOY, periodo: { preset: "custom" as const, a: RANGO, comparaciones: [] }, preset: "custom" };
    const contextoVista = await resolverContextoDeVista(entradaDeVista, db);
    const pagina = await armarVistaDelDashboard(entradaDeVista, db, contextoVista);
    const [pauta, escalera, salida] = await Promise.all([
      cargarPautaSemanal(db, { programId: programaA, rango: pagina.periodo.a, hoy: hoyMcp, cohorteId: contextoVista.filtroDeCohorte.cohorteId, paso: "semana", porCuenta: false }),
      vistaDeEscalera({ programId: programaA, slug: "programa-a", hoy: hoyMcp, periodo: pagina.periodo, claveCloser: pagina.claveCloser, cohorteId: pagina.filtroDeCohorte.cohorteId, cohorteIdDeB: pagina.filtroDeCohorte.cohorteIdDeB, origen: "/p/programa-a/hub?seccion=comercial", conEquipo: true }, db),
      ejecutarHerramienta(resumenDelHubMcp, contexto(gerenteId, "gerente"), { programa: "programa-a", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta }),
    ]);
    const mcp = salida.estructurado as {
      pauta: Array<{ clave: string; nombre: string; unidad: string; valor: number | null; cobertura: unknown }>;
      perdidos: Array<{ motivo: string; deals: number; ticket_perdido_usd: number; deals_sin_ticket: number }>;
      dias_cita_a_pago: { pago_rapido: number | null; pago_despues: number | null };
    };
    // Falla si la pauta pierde su nota y sus partes, o si sus filas no dicen que son solo Paid (557, H-MET-5 y H-MET-6).
    expect(mcp.pauta).toEqual(pauta.filas.map(({ clave, nombre, unidad, celdas: { total } }) => ({
      clave, nombre: `Paid · ${nombre}`, unidad, valor: total.valor, cobertura: total.cobertura, partes: total.partes ?? null, nota: total.nota ?? null,
    })));
    expect(mcp.perdidos).toEqual(pagina.embudoEtapas.motivosDePerdida.map((fila) => ({ motivo: fila.motivo, deals: fila.deals, ticket_perdido_usd: fila.ticketPerdidoUsd, deals_sin_ticket: fila.dealsSinTicket })));
    expect(mcp.dias_cita_a_pago).toMatchObject({
      pago_rapido: escalera.principal.celdas.pago_rapido.diasMedianos,
      pago_despues: escalera.principal.celdas.pago_despues.diasMedianos,
    });
    expect(mcp.dias_cita_a_pago.pago_rapido).toBeNull();
    expect(mcp.dias_cita_a_pago.pago_despues).toBeNull();
    expect(mcp.pauta.some((fila) => fila.valor === null)).toBe(true);
  });

  it("resumen_del_hub conserva Planeación, Cumplimiento y ROAS de los loaders de las pantallas", async () => {
    const hoy = hoyEnBogota();
    const ahora = new Date();
    const ventana = ventanaRitmoDeUrl(undefined);
    const [planeacion, cumplimiento, roas, salida] = await Promise.all([
      leerProyeccion({ programId: programaA, hoy, ahora, ventanaDiasHabiles: ventana }, db),
      leerCumplimientoDeCohorte(programaA, null, hoy, db),
      calcularProyeccionDeRoas(db, { programId: programaA, rango: RANGO, hoy, ahora }),
      ejecutarHerramienta(resumenDelHubMcp, contexto(gerenteId, "gerente"), {
        programa: "programa-a", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta,
      }),
    ]);
    const proyeccion = (salida.estructurado as { proyeccion: Record<string, Record<string, unknown>> }).proyeccion;
    expect(proyeccion.dias_del_ritmo.valor).toBe(planeacion.supuestos.ventanaDiasHabiles);
    expect(proyeccion.citas_minimas.valor).toBe(planeacion.supuestos.muestraMinima);
    expect(proyeccion.ventas).toMatchObject(planeacion.proyeccion);
    expect(proyeccion.leads_que_hacen_falta).toMatchObject(planeacion.leadsRequeridosDia);
    expect(proyeccion.presupuesto).toMatchObject({ valor: cumplimiento.inversion?.llevamos ?? null, meta: cumplimiento.inversion?.meta ?? null, moneda: "COP" });
    expect(proyeccion.agendas_dia.valor).toBe(cumplimiento.agendasPorDia?.valor ?? null);
    expect(proyeccion.agendas_req.valor).toBe(cumplimiento.requeridos?.agendasDia.valor ?? null);
    expect(proyeccion.inversion_req).toMatchObject({ valor: cumplimiento.requeridos?.inversionDiaMeta ?? null, moneda: "COP" });
    expect(proyeccion.roas_proy).toMatchObject({ valor: roas.valor, razon: roas.motivo });
    // Falla si la salida no dice de dónde sale la conversión de leads_que_hacen_falta (557, H-MET-9).
    expect(proyeccion.conversion).toEqual({
      origen: planeacion.supuestos.conversion.origen,
      cohorte: planeacion.supuestos.conversion.cohorteCodigo,
      objetivo_agenda_a_venta: planeacion.supuestos.conversion.objetivoAgendaAVenta,
      show: planeacion.supuestos.conversion.razonShow.valor,
      cierre: planeacion.supuestos.conversion.razonCierre.valor,
      agendas_por_registro: planeacion.supuestos.agendasPorRegistro,
    });
  });

  // Atrapa: el MCP no podía filtrar el resumen por closer ni cohorte como la barra del Hub (551), ni negar closer a quien no ve al equipo.
  it("resumen_del_hub filtra por closer y cohorte como la vista del Hub y niega el closer a un paid trafficker", async () => {
    const [ciclo] = await insertarCiclosDePrueba(db, { programId: programaA, codigo: "C9", metaCupos: 5 });
    const periodo = { preset: "custom" as const, a: RANGO, comparaciones: [] };
    const directa = async (extra: object) => {
      const entrada = { programId: programaA, hoy: HOY, periodo, preset: "custom", ...extra };
      return armarVistaDelDashboard(entrada, db, await resolverContextoDeVista(entrada, db));
    };
    const pedir = (extra: object) => ejecutarHerramienta(resumenDelHubMcp, contexto(gerenteId, "gerente"), {
      programa: "programa-a", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, ...extra,
    });
    const ventas = (salida: { estructurado: unknown }) => (salida.estructurado as { cifras: { ventas: { valor: number } } }).cifras.ventas.valor;

    const delCloser = await pedir({ closer: closerId });
    expect(ventas(delCloser)).toBe((await directa({ claveCloser: closerId })).embudo.cierres);
    // Falla si el filtro de closer dice llegar a bloques que no alcanza o calla su criterio (557, H-MET-4 y H-MET-10).
    expect(delCloser.estructurado.filtros_aplicados).toContainEqual(expect.objectContaining({
      campo: "closer", id: closerId, origen: "pedido",
      no_aplica_a: expect.arrayContaining(["pauta", "perdidos", "norte", "proyeccion", "cifras_derivadas.leads"]),
      criterio_de_closer: expect.stringContaining("el dueño del deal"),
    }));
    expect((delCloser.estructurado.cifras_derivadas as { leads: { total: number | null; razon: string | null } }).leads).toMatchObject({ total: null, razon: expect.stringContaining("closer") });

    const deLaCohorte = await pedir({ cohorte: "C9" });
    expect(ventas(deLaCohorte)).toBe((await directa({ filtroDeCohorte: { parametro: ciclo.id } })).embudo.cierres);
    expect(resumenDelHubMcp.salida.safeParse(deLaCohorte.estructurado).success).toBe(true);
    // Falla si Cumplimiento vuelve a leer la cohorte pedida mientras Planeación lee la activa (557, H-MET-3): aquí no hay activa.
    const proyeccionDeLaCohorte = (deLaCohorte.estructurado as { proyeccion: { cohorte: string | null; agendas_req: { razon: string | null } } }).proyeccion;
    expect(proyeccionDeLaCohorte.cohorte).toBeNull();
    expect(proyeccionDeLaCohorte.agendas_req.razon).toBe("No hay una cohorte abierta para calcular el ritmo requerido.");
    expect(deLaCohorte.estructurado.filtros_aplicados).toContainEqual(expect.objectContaining({ campo: "cohorte", no_aplica_a: expect.arrayContaining(["norte"]) }));

    await expect(ejecutarHerramienta(resumenDelHubMcp, contexto(paidId, "paid_trafficker"), {
      programa: "programa-a", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, closer: closerId,
    })).rejects.toMatchObject({ status: 403 });
  });

  // Falla si la proyección de pauta (sin closer) vuelve a romper la salida de la lista: el servidor responde «Error interno.».
  it("consultar_metrica como paid trafficker devuelve las listas con filas sin closer y cumple su esquema", async () => {
    const pedir = (metrica: string) => ejecutarHerramienta(consultarMetricaMcp, contexto(paidId, "paid_trafficker"), {
      programa: "programa-a", metrica, periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, pagina: 1, tamano_de_pagina: 50,
    } as never);
    const registros = await pedir("registros");
    expect((registros.estructurado.filas as unknown[]).length).toBeGreaterThan(0);
    for (const metrica of ["registros", "embudo_comercial_creados", "agendas_creadas", "pauta_meta"]) {
      const salida = await pedir(metrica).catch((error: unknown) => {
        if (error instanceof ErrorDeApp) return null;
        throw error;
      });
      if (salida) expect(consultarMetricaMcp.salida.safeParse(salida.estructurado).success, metrica).toBe(true);
    }
  });

  // Falla si una tasa con citas sin resultado vuelve a salir con cobertura 1 y sin razón, o un valor null sin motivo.
  it("resumen_del_hub dice la cobertura y la razón de las tasas del día cuando hay citas sin resultado", async () => {
    const pedir = (extra: object = {}) => ejecutarHerramienta(resumenDelHubMcp, contexto(gerenteId, "gerente"), {
      programa: "programa-a", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, ...extra,
    });
    type Tasa = { valor: number | null; cobertura: number | null; parcial: boolean; cobertura_detalle: { estado: string; razon: string | null } };
    const tasas = (await pedir()).estructurado.tasas as unknown as Record<string, Tasa>;
    const detalle = tasas.show_por_cita;
    // La única cita del periodo ya pasó y nadie marcó su resultado: no hay show que calcular, y el motivo lo dice.
    expect(detalle.valor).toBeNull();
    expect(detalle.cobertura_detalle).toEqual({ estado: "sin_dato", razon: expect.stringContaining("sin resultado") });
    expect(detalle.cobertura).not.toBe(1);
    expect(tasas.ventas_sobre_llamadas.cobertura_detalle.estado).toBe("sin_dato");
  });

  // Falla si una tasa calculable con una cita sin resultado sale completa: debe ser parcial, con la mitad cubierta.
  it("resumen_del_hub marca parcial el show cuando una de dos citas pasadas no tiene resultado", async () => {
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "con-show@retia.test" }).returning();
    const [deal] = await db.insert(deals).values({ programId: programaA, leadId: lead.id, ownerUserId: closerId, etapa: "calificado" }).returning();
    await db.insert(calls).values({
      programId: programaA, dealId: deal.id, closerUserId: closerId, resultado: "show",
      fechaAgenda: new Date("2026-11-06T14:00:00-05:00"), createdAt: new Date("2026-11-05T09:00:00-05:00"),
    });
    const salida = await ejecutarHerramienta(resumenDelHubMcp, contexto(gerenteId, "gerente"), {
      programa: "programa-a", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta,
    });
    const tasa = (salida.estructurado.tasas as unknown as Record<string, { valor: number | null; cobertura: number | null; parcial: boolean; cobertura_detalle: { estado: string; razon: string | null } }>).show_por_cita;
    expect(tasa).toMatchObject({ valor: 0.5, cobertura: 0.5, parcial: true });
    expect(tasa.cobertura_detalle).toEqual({ estado: "parcial", razon: expect.stringContaining("sin resultado") });
  });

  // Falla si un periodo que aún no llega devuelve ceros sin decir que es futuro (H-MET-20).
  it("resumen_del_hub avisa cuando el periodo empieza después de hoy", async () => {
    const salida = await ejecutarHerramienta(resumenDelHubMcp, contexto(gerenteId, "gerente"), { programa: "programa-a", periodo: "2099-01" });
    expect(salida.texto).toContain("empieza después de hoy");
  });

  it("resumen_del_hub conserva su gate y oculta un programa ajeno", async () => {
    expect(resumenDelHubMcp.puede(contexto(closerId, "closer"))).toBe(false);
    await expect(ejecutarHerramienta(resumenDelHubMcp, contexto(closerId, "closer"), {
      programa: "programa-b", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta,
    })).rejects.toMatchObject({ status: 404, message: expect.stringMatching(/^No existe ese programa/) });
  });

  it("falla si una tasa de ventas sobre citas que pasa de 100 % llega sin la nota que la explica (557, H-MET-5)", async () => {
    // Una segunda venta sin cita en el periodo: dos ventas sobre una cita.
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "sin-cita@retia.test" }).returning();
    const [deal] = await db.insert(deals).values({ programId: programaA, leadId: lead.id, ownerUserId: closerId, etapa: "ganado_parcial", valorVendidoUsd: "797" }).returning();
    await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_parcial", fecha: new Date("2026-11-05T11:00:00-05:00") });
    const salida = await ejecutarHerramienta(resumenDelHubMcp, contexto(gerenteId, "gerente"), {
      programa: "programa-a", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta,
    });
    const tasas = (salida.estructurado as { tasas: Record<"ventas_sobre_citas" | "ventas_sobre_llamadas", { valor: number | null; nota: string | null }> }).tasas;
    expect(tasas.ventas_sobre_citas.valor).toBeGreaterThan(1);
    expect(tasas.ventas_sobre_citas.nota).toContain("periodos anteriores");
    expect(tasas.ventas_sobre_llamadas.nota).toBeNull();
  });

  it("consultar_metrica conserva el número de la función de página", async () => {
    const [pagina] = await resumenDeMetrica("cierres", { programId: programaA, rango: RANGO, hoy: HOY }, db);
    const salida = await ejecutarHerramienta(consultarMetricaMcp, contexto(gerenteId, "gerente"), {
      programa: "programa-a", metrica: "cierres", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, pagina: 1, tamano_de_pagina: 50,
    });
    const resumen = salida.estructurado.resumen as { total: number };

    expect(pagina.subtotal.cantidad).toBe(1);
    expect(resumen.total).toBe(pagina.subtotal.cantidad);
    expect(consultarMetricaMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    expect(JSON.stringify(salida.estructurado)).not.toMatch(/"(?:contratadoUsd|embudo|cierres|dinero)"\s*:/);
  });

  // Atrapa: un SKU mal escrito o de otro programa filtraba a cero y la IA leía una cifra falsa (551, ADR 0119 punto 16).
  it("consultar_metrica rechaza un SKU que no existe en el programa en vez de responder cero", async () => {
    const pedir = (filtro: object) => ejecutarHerramienta(consultarMetricaMcp, contexto(gerenteId, "gerente"), {
      programa: "programa-a", metrica: "cierres", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, pagina: 1, tamano_de_pagina: 50, ...filtro,
    });
    await expect(pedir({ nombre_del_sku: "no-existe" })).rejects.toMatchObject({ status: 422 });
    await expect(pedir({ sku: "00000000-0000-4000-8000-000000000000" })).rejects.toMatchObject({ status: 422 });
  });

  // Atrapa: el closer solo entraba como código de 64 caracteres y un canal mal escrito respondía cero (554, hallazgos 9 y 10).
  it("consultar_metrica acepta el closer por nombre y rechaza un closer o un canal que no existen con sus opciones", async () => {
    const pedir = (metrica: "cierres" | "registros", filtro: object) => ejecutarHerramienta(consultarMetricaMcp, contexto(gerenteId, "gerente"), {
      programa: "programa-a", metrica, periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, pagina: 1, tamano_de_pagina: 50, ...filtro,
    });
    const total = (salida: { estructurado: unknown }) => (salida.estructurado as { resumen: { total: number } }).resumen.total;
    expect(total(await pedir("cierres", { closer: "ana" }))).toBe(total(await pedir("cierres", {})));
    // Un closer del programa sin filas en el periodo responde 0 (como resumen_del_hub), no «no existe»; y el filtro sí recorta.
    const [beto] = await db.insert(users).values({ email: "beto-metricas@retia.test", rol: "closer", closerId: "Beto" }).returning();
    const [leadDeBeto] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "beto@retia.test" }).returning();
    await db.insert(deals).values({ programId: programaA, leadId: leadDeBeto.id, ownerUserId: beto.id, etapa: "calificado" });
    expect(total(await pedir("cierres", { closer: "beto" }))).toBe(0);
    expect(total(await pedir("cierres", { closer: "ana" }))).toBe(1);
    await expect(pedir("cierres", { closer: "Nadie" })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("Opciones:") });
    await expect(pedir("registros", { canal: "no-existe" })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("Opciones:") });
    // Una métrica sin closer devolvía una lista vacía con «—» en vez de decir que el filtro no aplica.
    await expect(pedir("registros", { closer: "ana" })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("no se atribuye a un closer") });
    // Falla si una métrica que rechaza el filtro de closer se desglosa por closer igual (H-MET-14).
    expect((await pedir("registros", {})).estructurado.desgloses).toMatchObject({ por_responsable: [] });
    // Falla si el paso «desglosar por origen» pierde los filtros que la consulta ya traía (H-MET-17).
    const pasos = (await pedir("cierres", { closer: "ana" })).estructurado.siguientes_pasos as { clave: string; argumentos: { filtros?: Record<string, string[]> } }[];
    expect(pasos.find((paso) => paso.clave === "desglosar_por_origen")!.argumentos.filtros).toEqual({ dueno: ["ana"] });
  });

  // Atrapa: una coincidencia parcial (closer «an» → Ana, fuente «face» → facebook) se aplicaba sin decir a qué se resolvió (554, revisión de #319).
  it("consultar_metrica nombra en filtros_aplicados a qué se resolvió un closer o un origen parcial", async () => {
    const pedir = (metrica: "cierres" | "registros", filtro: object) => ejecutarHerramienta(consultarMetricaMcp, contexto(gerenteId, "gerente"), {
      programa: "programa-a", metrica, periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, pagina: 1, tamano_de_pagina: 50, ...filtro,
    });
    const porCloser = (await pedir("cierres", { closer: "an" })).estructurado;
    // Falla si el filtro de closer calla con qué criterio se le atribuye la métrica (557, H-MET-10): cierres va por dueño del deal.
    expect(porCloser.filtros_aplicados).toContainEqual(expect.objectContaining({
      campo: "closer", id: closerId, nombre: "Ana", origen: "pedido", criterio_de_closer: "Atribución: el dueño del deal.",
    }));
    const porFuente = (await pedir("registros", { source: "face" })).estructurado;
    expect(porFuente.filtros_aplicados).toContainEqual(expect.objectContaining({ campo: "source", id: "facebook", nombre: "facebook", origen: "pedido" }));
    expect(consultarMetricaMcp.salida.safeParse(porCloser).success && consultarMetricaMcp.salida.safeParse(porFuente).success).toBe(true);
  });

  // Atrapa: el MCP no podía filtrar por cohorte; respondía todas sin decirlo, mientras el Hub filtraba (512).
  it("consultar_metrica filtra por la cohorte pedida y, sin pedirla, declara que son todas", async () => {
    await insertarCiclosDePrueba(db, { programId: programaA, codigo: "C9", metaCupos: 5 });
    const pedir = (cohorte?: string) => ejecutarHerramienta(consultarMetricaMcp, contexto(gerenteId, "gerente"), {
      programa: "programa-a", metrica: "cierres", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, pagina: 1, tamano_de_pagina: 50,
      ...(cohorte ? { cohorte } : {}),
    });
    const [conCohorte, sinCohorte] = [await pedir("C9"), await pedir()];

    expect((conCohorte.estructurado.resumen as { total: number }).total).toBe(0);
    expect(conCohorte.estructurado.filtros_aplicados).toContainEqual(expect.objectContaining({ campo: "cohorte", nombre: "C9", origen: "pedido" }));
    expect((sinCohorte.estructurado.resumen as { total: number }).total).toBe(1);
    expect(sinCohorte.estructurado.filtros_aplicados).toContainEqual(expect.objectContaining({ campo: "cohorte", id: null, origen: "por_defecto" }));
    expect(consultarMetricaMcp.salida.safeParse(conCohorte.estructurado).success).toBe(true);
  });

  // falla si, sin cohorte, «Desde el inicio» deja de ser el mismo periodo del Hub (arranca en la activa) o «todas» deja de traer la historia completa.
  it("consultar_metrica desde el inicio: sin cohorte arranca en la activa, con todas en lo primero del programa", async () => {
    await insertarCiclosDePrueba(db, { programId: programaA, codigo: "C9", metaCupos: 5, fechaInicioVentas: "2026-11-06", fechaCierreVentas: "2099-12-31" });
    const ventas = async (cohorte?: string) => {
      const salida = await ejecutarHerramienta(consultarMetricaMcp, contexto(gerenteId, "gerente"), {
        programa: "programa-a", metrica: "cierres", periodo: "desde_el_inicio", pagina: 1, tamano_de_pagina: 50, ...(cohorte ? { cohorte } : {}),
      });
      return (salida.estructurado.resumen as { total: number }).total;
    };
    // La única venta es del 5-nov, un día antes de que abriera C9.
    expect([await ventas(), await ventas("todas")]).toEqual([0, 1]);
  });

  it("consultar_metrica aplica los filtros de origen igual que la función de página", async () => {
    const busqueda = { periodo: "custom", a_desde: RANGO.desde, a_hasta: RANGO.hasta, comparar: "no" };
    const pagina = await vistaDeLista({
      programId: programaA,
      metrica: "registros",
      busqueda,
      hoy: HOY,
      source: "facebook",
      pagina: 1,
    }, db);
    const salida = await ejecutarHerramienta(consultarMetricaMcp, contexto(gerenteId, "gerente"), {
      programa: "programa-a",
      metrica: "registros",
      periodo: "custom",
      desde: RANGO.desde,
      hasta: RANGO.hasta,
      source: "facebook",
      pagina: 1, tamano_de_pagina: 50,
    });
    const resumen = salida.estructurado.resumen as { total: number };

    expect(resumen.total).toBe(pagina?.lista.subtotal.cantidad);
  });

  it("consultar_metrica convierte una combinación inexistente en error de aplicación", async () => {
    await expect(ejecutarHerramienta(consultarMetricaMcp, contexto(gerenteId, "gerente"), {
      programa: "programa-a",
      metrica: "caja",
      periodo: "hoy",
      pago: "completo",
      pagina: 1, tamano_de_pagina: 50,
    })).rejects.toMatchObject({ status: 404, message: expect.stringContaining("no admite pago") });
  });

  it("una llamada forjada de un closer a otro programa no confirma que exista", async () => {
    await expect(ejecutarHerramienta(consultarMetricaMcp, contexto(closerId, "closer"), {
      programa: "programa-b", metrica: "no_agendaron", periodo: "hoy", pagina: 1, tamano_de_pagina: 50,
    })).rejects.toMatchObject({ status: 404, message: expect.stringMatching(/^No existe ese programa/) });
  });

  // Falla si No agendaron se acota al closer sin declararlo en filtros_aplicados.
  it("No agendaron de un closer declara que está acotado a sus deals", async () => {
    const salida = await ejecutarHerramienta(consultarMetricaMcp, contexto(closerId, "closer"), {
      programa: "programa-a", metrica: "no_agendaron", periodo: "hoy", pagina: 1, tamano_de_pagina: 50,
    });
    expect(salida.estructurado.filtros_aplicados).toContainEqual(expect.objectContaining({ campo: "dueno", id: closerId, origen: "acotado_al_alcance" }));
  });

  // Falla si el rechazo de una métrica deja de decir cuáles abre el rol y, al closer, dónde están sus propias cifras.
  it("a quien ve el programa pero no la métrica se le dice que es la métrica y cuáles sí abre", async () => {
    const rechazo = ejecutarHerramienta(consultarMetricaMcp, contexto(closerId, "closer"), {
      programa: "programa-a", metrica: "caja", periodo: "hoy", pagina: 1, tamano_de_pagina: 50,
    });
    await expect(rechazo).rejects.toMatchObject({ status: 403, message: expect.stringMatching(/^Esa métrica del programa no está disponible para tu rol\. Con tu rol abres: no_agendaron\. .*mis_cifras/) });
  });

  it("paid trafficker no recibe closers, deals ni montos", async () => {
    const salida = await ejecutarHerramienta(consultarMetricaMcp, contexto(paidId, "paid_trafficker"), {
      programa: "programa-a", metrica: "agendas_creadas", periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, pagina: 1, tamano_de_pagina: 50,
    });
    const filas = salida.estructurado.filas as Array<{ responsable: unknown; valor: unknown }>;

    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({ responsable: null, valor: null });
    expect(JSON.stringify(salida.estructurado)).not.toContain("Ana");
  });
});
