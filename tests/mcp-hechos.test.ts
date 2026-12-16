import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { Session } from "next-auth";
import { calls, cohorts, cuentasPublicitarias, dealEtapaHistorial, dealLineas, deals, gastoPauta, leads, miembrosPrograma, pautaObjetos, programs, skus, sources, submissions, users, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { capacidadesMcp } from "@/lib/mcp/herramientas/capacidades";
import { consultarHechosMcp } from "@/lib/mcp/herramientas/hechos";
import type { ContextoMcp } from "@/lib/mcp/herramientas";
import { fichaDeLeadMcp } from "@/lib/mcp/herramientas/operacion";
import { TIPOS_DE_CITA } from "@/lib/deals/tipo-de-cita";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { ejecutarHerramienta } from "@/lib/mcp/herramientas";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let gerenteId: string;
let paidId: string;
let closerId: string;
let leadId: string;
let slug: string;

// Escenario de noviembre: sin reloj fijo, la cohorte de noviembre dejó de estar activa el 1-dic y el test se rompió solo.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-20T17:00:00.000Z"));
});
afterAll(() => vi.useRealTimers());

// Las consultas del MCP solo LEEN: se siembra una vez. El único test que escribe (sin dueño / sin cohorte)
// agrega filas propias y solo afirma sobre las agendas "sin dueño" y "sin cohorte", que la siembra no tiene.
beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  await vaciar();
  slug = "hechos-a";
  const [programa] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug, nombre: "Hechos A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "hechos-b", nombre: "Hechos B" },
  ]).returning();
  const [gerente, paid, closer] = await db.insert(users).values([
    { email: "gerente-hechos@retia.test", nombre: "Gerente", rol: "gerente" },
    { email: "paid-hechos@retia.test", nombre: "Paid", rol: "paid_trafficker" },
    { email: "closer-hechos@retia.test", nombre: "Nicolás", rol: "closer", closerId: "Nicolás" },
  ]).returning();
  gerenteId = gerente.id;
  paidId = paid.id;
  closerId = closer.id;
  await db.insert(miembrosPrograma).values({ userId: closerId, programId: programa.id });
  await db.insert(usuariosProgramasAlcance).values({ userId: paidId, programId: programa.id });
  const [cohorte] = await insertarCiclosDePrueba(db, { programId: programa.id, codigo: "H-1", metaCupos: 10, fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01" });
  const [fuente] = await db.insert(sources).values({ programId: programa.id, nombre: "Formulario" }).returning();
  const [lead] = await db.insert(leads).values({ programId: programa.id, emailNormalizado: "hecho@retia.test", nombre: "Hecho", fechaPrimeraAplicacion: new Date("2026-11-01T12:00:00-05:00") }).returning();
  leadId = lead.id;
  const [envio] = await db.insert(submissions).values({ leadId, sourceId: fuente.id, token: "hecho", fechaEnvio: new Date("2026-11-05T10:00:00-05:00"), utmSource: "instagram", utmMedium: "paid_social", utmCampaign: "Campaña H", utmTerm: "Anuncio H" }).returning();
  const [deal] = await db.insert(deals).values({ programId: programa.id, leadId, submissionOrigenId: envio.id, cohortId: cohorte.id, ownerUserId: closer.id, etapa: "ganado_parcial", valorVendidoUsd: "797" }).returning();
  await db.insert(dealEtapaHistorial).values({ dealId: deal.id, de: "agendado", a: "ganado_parcial", userId: closer.id, fecha: new Date("2026-11-06T12:00:00-05:00") });
  await db.insert(calls).values({ programId: programa.id, dealId: deal.id, closerUserId: closer.id, resultado: "show", fechaAgenda: new Date("2026-11-06T09:00:00-05:00"), fechaLlamada: new Date("2026-11-06T09:00:00-05:00"), origen: "app" });
  await abonoDePrueba(db, [
    { programId: programa.id, dealId: deal.id, fecha: "2026-11-07", monto: "100", moneda: "USD", registradoPorUserId: closer.id },
    { programId: programa.id, dealId: deal.id, fecha: "2026-11-07", monto: "200000", moneda: "COP", registradoPorUserId: closer.id },
    { programId: programa.id, dealId: deal.id, fecha: "2026-11-07", monto: "50", moneda: "USD", registradoPorUserId: closer.id, anuladoEn: new Date(), anuladoPor: gerente.id, motivoAnulacion: "prueba" },
  ]);
  await db.insert(gastoPauta).values({ programId: programa.id, fecha: "2026-11-05", monto: "300000", moneda: "COP", origen: "manual", area: "paid" });
});
afterAll(async () => cerrar());

function contexto(userId: string, rol: ContextoMcp["rol"]): ContextoMcp {
  const session = { user: { id: userId, email: `${rol}@retia.test`, name: rol, rol, operaComoCloser: false, closerId: rol === "closer" ? "Nicolás" : null, alcanceLimitado: rol === "closer" } } as Session;
  return { db, session, rol, tokenId: crypto.randomUUID(), escritura: false };
}

const periodo = { periodo: "custom" as const, desde: "2026-11-01", hasta: "2026-11-30" };

describe("consultar_hechos", () => {
  it.each([
    ["envio", "dia", "envios"], ["agenda", "dia", "agendas"], ["cita", "dia", "citas"],
    ["venta", "dia", "ventas"], ["linea", "dia", "vendido"], ["deal", "dia", "deals"], ["abono", "dia", "abonos"], ["gasto", "dia", "monto"],
  ] as const)("%s lista y agrupa con totales paginados", async (hecho, dimension, medida) => {
    const base = { programa: slug, hecho, ...periodo, pagina: 1, tamano_de_pagina: 1 };
    const lista = (await ejecutarHerramienta(consultarHechosMcp, contexto(gerenteId, "gerente"), consultarHechosMcp.entrada.parse(base))).estructurado;
    expect(lista.filas).toHaveLength(Math.min(1, lista.total as number));
    const grupo = (await ejecutarHerramienta(consultarHechosMcp, contexto(gerenteId, "gerente"), consultarHechosMcp.entrada.parse({ ...base, agrupar_por: [dimension] }))).estructurado;
    expect(grupo.total).toBeGreaterThan(0);
    expect((grupo.filas as Record<string, unknown>[])[0]).toHaveProperty(medida);
  });

  it("excluye el abono anulado y separa COP de USD aunque no se pida moneda", async () => {
    const resultado = await ejecutarHerramienta(consultarHechosMcp, contexto(gerenteId, "gerente"), consultarHechosMcp.entrada.parse({ programa: slug, hecho: "abono", ...periodo, agrupar_por: ["dia"], tamano_de_pagina: 50 }));
    const filas = resultado.estructurado.filas as Array<Record<string, unknown>>;
    expect(filas).toHaveLength(2);
    expect(new Set(filas.map((fila) => fila.moneda))).toEqual(new Set(["COP", "USD"]));
    expect(filas.reduce((total, fila) => total + Number(fila.abonos), 0)).toBe(2);
  });

  it("resuelve dueño por nombre igual que por id y cohorte todas no filtra", async () => {
    const pedir = async (valor: string) => ejecutarHerramienta(consultarHechosMcp, contexto(gerenteId, "gerente"), consultarHechosMcp.entrada.parse({ programa: slug, hecho: "venta", ...periodo, filtros: { dueno: [valor], cohorte: ["todas"] } }));
    expect((await pedir("Nicolas")).estructurado.total).toBe((await pedir(closerId)).estructurado.total);
    await expect(pedir("Nadie")).rejects.toThrow(/en Hechos A.*Opciones/);
  });

  // Atrapa: un canal mal escrito filtraba a cero filas sin aviso (554, hallazgo 9).
  it("un canal que no existe en el programa falla con sus opciones", async () => {
    await expect(ejecutarHerramienta(consultarHechosMcp, contexto(gerenteId, "gerente"), consultarHechosMcp.entrada.parse({ programa: slug, hecho: "envio", ...periodo, filtros: { canal: ["no-existe"] } })))
      .rejects.toMatchObject({ status: 422, message: expect.stringContaining("Opciones:") });
  });

  // Atrapa: registrado_por por nombre rompía con un error interno de uuid, y un enum mal escrito (etapa, hora, moneda…) filtraba
  // a cero sin aviso; una etapa válida sin filas tiene que seguir respondiendo 0 (554, revisión de #319).
  it("registrado_por acepta el nombre y los enums cerrados se validan contra la lista del código, no contra los datos", async () => {
    const pedir = (hecho: "abono" | "agenda" | "cita" | "deal" | "envio", filtros: Record<string, (string | null)[]>) =>
      ejecutarHerramienta(consultarHechosMcp, contexto(gerenteId, "gerente"), consultarHechosMcp.entrada.parse({ programa: slug, hecho, ...periodo, filtros }));
    const total = async (...args: Parameters<typeof pedir>) => (await pedir(...args)).estructurado.total;
    expect(await total("abono", { registrado_por: ["Nicolas"] })).toBe(await total("abono", { registrado_por: [closerId] }));
    expect(await total("abono", { registrado_por: ["Nicolas"] })).toBe(2);
    await expect(pedir("abono", { registrado_por: ["Nadie"] })).rejects.toMatchObject({ status: 422, message: expect.stringContaining("Opciones:") });
    expect(await total("abono", { moneda: ["cop"] })).toBe(1);
    expect(await total("agenda", { etapa: ["calificado"] })).toBe(0);
    const invalidos: Array<[Parameters<typeof pedir>[0], string, string]> = [
      ["abono", "moneda", "EUR"], ["agenda", "etapa", "no_existe"], ["agenda", "hora", "25"], ["agenda", "tiene_envio", "quizas"],
      ["cita", "ocurrio", "tal_vez"], ["cita", "tipo", "no_existe"], ["cita", "resultado", "cancelada"], ["deal", "etapa", "no_existe"], ["envio", "area", "no_existe"], ["envio", "tipo", "no_existe"],
    ];
    for (const [hecho, dimension, valor] of invalidos) {
      await expect(pedir(hecho, { [dimension]: [valor] }), `${hecho}.${dimension}`).rejects.toMatchObject({ status: 422, message: expect.stringContaining("Opciones:") });
    }
  });

  // Atrapa: la cuenta y el objeto de pauta solo se aceptaban por uuid y el error ofrecía uuids (554, revisión de #319).
  it("cuenta_meta y objeto_de_pauta se piden por nombre y el error ofrece nombres", async () => {
    const [{ id: programId }] = await db.select({ id: programs.id }).from(programs).where(eq(programs.slug, "hechos-b"));
    const [cuenta] = await db.insert(cuentasPublicitarias).values({ programId, idMeta: "cuenta-hechos", nombre: "Cuenta Hechos", moneda: "COP", zonaHoraria: "America/Bogota" }).returning();
    const [objeto] = await db.insert(pautaObjetos).values({ cuentaId: cuenta.id, programId, idMeta: "camp-hechos", nivel: "campana", nombre: "Campaña Hechos", estado: "ACTIVE" }).returning();
    await db.insert(gastoPauta).values({ programId, fecha: "2026-11-05", monto: "100000", moneda: "COP", origen: "manual", pautaObjetoId: objeto.id });
    const pedir = (filtros: Record<string, string[]>) =>
      ejecutarHerramienta(consultarHechosMcp, contexto(gerenteId, "gerente"), consultarHechosMcp.entrada.parse({ programa: "hechos-b", hecho: "gasto", ...periodo, filtros }));
    const total = async (filtros: Record<string, string[]>) => (await pedir(filtros)).estructurado.total;
    expect(await total({ cuenta_meta: ["Cuenta Hechos"] })).toBe(await total({ cuenta_meta: [cuenta.id] }));
    expect(await total({ objeto_de_pauta: ["Campaña Hechos"] })).toBe(1);
    const error = await pedir({ objeto_de_pauta: ["no-existe"] }).catch((e: Error) => e);
    expect(error).toMatchObject({ status: 422, message: expect.stringContaining("Campaña Hechos") });
    expect((error as Error).message).not.toContain(objeto.id);
  });

  // Falla si el periodo se calcula antes que el filtro: con una cohorte pasada, «Desde el inicio» arranca en la activa y la respuesta sale vacía.
  // «Sin cohorte» no tiene inicio propio: arrancar en la activa, o en la cohorte que lo acompaña, deja por fuera las filas viejas.
  it("desde el inicio arranca en la cohorte del filtro", async () => {
    const [{ id: programId }] = await db.select({ id: programs.id }).from(programs).where(eq(programs.slug, "hechos-b"));
    await insertarCiclosDePrueba(db, [
      { programId, codigo: "H-0", fechaInicioVentas: "2026-09-01", fechaCierreVentas: "2026-10-31" },
      { programId, codigo: "H-1", fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30" },
    ]);
    const desde = async (filtros?: { cohorte: (string | null)[] }) => {
      const pedido = consultarHechosMcp.entrada.parse({ programa: "hechos-b", hecho: "venta", periodo: "desde_el_inicio", filtros });
      return ((await ejecutarHerramienta(consultarHechosMcp, contexto(gerenteId, "gerente"), pedido)).estructurado.periodo as { desde: string }).desde;
    };
    expect([await desde(), await desde({ cohorte: ["H-0"] })]).toEqual(["2026-11-01", "2026-09-01"]);
    expect([await desde({ cohorte: [null] }), await desde({ cohorte: ["H-1", null] })]).toEqual(["2026-09-01", "2026-09-01"]);
  });

  it("conserva sin dueño y sin cohorte, y rechaza todas junto con otra cohorte", async () => {
    const programId = (await db.select({ id: programs.id }).from(programs).where(eq(programs.slug, slug)))[0].id;
    const [sinAsignar] = await db.insert(leads).values({
      programId,
      emailNormalizado: "sin-asignar@retia.test",
      fechaPrimeraAplicacion: new Date("2026-11-01T12:00:00-05:00"),
    }).returning();
    const [dealSinAsignar] = await db.insert(deals).values({
      programId,
      leadId: sinAsignar.id,
      etapa: "agendado",
    }).returning();
    await db.insert(calls).values({
      programId,
      dealId: dealSinAsignar.id,
      fechaAgenda: new Date("2026-11-08T12:00:00-05:00"),
      origen: "app",
    });
    const pedir = (filtros: Record<string, (string | null)[]>) => ejecutarHerramienta(consultarHechosMcp, 
      contexto(gerenteId, "gerente"),
      consultarHechosMcp.entrada.parse({ programa: slug, hecho: "agenda", ...periodo, filtros, campos: ["dueno", "cohorte"] }),
    );
    const sinDueno = (await pedir({ dueno: [null] })).estructurado;
    expect(sinDueno.total).toBe(1);
    expect(sinDueno.filtros_aplicados).toContainEqual(expect.objectContaining({ campo: "dueno", id: null, nombre: "Sin dueño" }));
    const sinCohorte = (await pedir({ cohorte: [null] })).estructurado;
    expect(sinCohorte.total).toBe(1);
    expect(sinCohorte.filtros_aplicados).toContainEqual(expect.objectContaining({ campo: "cohorte", id: null, nombre: "Sin cohorte" }));
    await expect(pedir({ cohorte: ["todas", null] })).rejects.toMatchObject({ status: 422, message: "todas no se combina con otras cohortes" });
  });

  // Falla si el rechazo no dice con qué sí se agrupa, o si nombra las dimensiones del equipo a quien puede no verlas.
  it("una dimensión que no existe se rechaza con las que sí sirven, sin las del equipo", () => {
    const { error } = consultarHechosMcp.entrada.safeParse({ programa: slug, hecho: "abono", ...periodo, agrupar_por: ["hora"] });
    expect(error?.issues[0].message).toMatch(/^hora no existe para abono\. Opciones: .*\bmoneda\b/);
    expect(error?.issues[0].message).not.toMatch(/dueno|registrado_por/);
  });

  it("respeta frontera y permisos comerciales", async () => {
    await expect(ejecutarHerramienta(consultarHechosMcp, contexto(paidId, "paid_trafficker"), consultarHechosMcp.entrada.parse({ programa: "hechos-b", hecho: "envio", ...periodo }))).rejects.toThrow("No existe ese programa");
    await expect(ejecutarHerramienta(consultarHechosMcp, contexto(paidId, "paid_trafficker"), consultarHechosMcp.entrada.parse({ programa: slug, hecho: "venta", ...periodo, agrupar_por: ["dueno"] }))).rejects.toThrow("Tu rol no ve el trabajo por closer");
    await expect(ejecutarHerramienta(consultarHechosMcp, contexto(gerenteId, "gerente"), consultarHechosMcp.entrada.parse({ programa: slug, hecho: "venta", ...periodo, agrupar_por: ["dueno"] }))).resolves.toBeDefined();
    // Falla si `linea` deja agrupar o filtrar por dueño a quien no ve al equipo comercial.
    for (const extra of [{ agrupar_por: ["dueno"] }, { filtros: { dueno: [closerId] } }]) {
      await expect(ejecutarHerramienta(consultarHechosMcp, contexto(paidId, "paid_trafficker"), consultarHechosMcp.entrada.parse({ programa: slug, hecho: "linea", ...periodo, ...extra }))).rejects.toThrow("Tu rol no ve el trabajo por closer");
    }
    await expect(ejecutarHerramienta(consultarHechosMcp, contexto(paidId, "paid_trafficker"), consultarHechosMcp.entrada.parse({ programa: slug, hecho: "linea", ...periodo, agrupar_por: ["cohorte"] }))).resolves.toBeDefined();
    expect(consultarHechosMcp.puede(contexto(closerId, "closer"))).toBe(false);
  });

  it("paid trafficker no puede pedir dimensiones del equipo mediante campos", async () => {
    for (const campo of ["dueno", "registrado_por"] as const) {
      await expect(ejecutarHerramienta(consultarHechosMcp, 
        contexto(paidId, "paid_trafficker"),
        consultarHechosMcp.entrada.parse({ programa: slug, hecho: "abono", ...periodo, campos: [campo] }),
      )).rejects.toMatchObject({ status: 403, message: expect.stringContaining("Tu rol no ve el trabajo por closer") });
    }
  });

  // Falla si un orden o unos campos que no existen le listan a pauta «dueno» o «registrado_por» entre las opciones (552).
  it("el rechazo de un orden o unos campos mal escritos lista solo lo que el rol puede usar", async () => {
    const pedir = (rol: ContextoMcp["rol"], userId: string, extra: Record<string, unknown>) => ejecutarHerramienta(consultarHechosMcp,
      contexto(userId, rol), consultarHechosMcp.entrada.parse({ programa: slug, hecho: "abono", ...periodo, ...extra }));
    const malEscritos = [{ orden: { campo: "zzz", sentido: "asc" } }, { campos: ["zzz"] }];
    for (const extra of malEscritos) {
      const deGerencia = await pedir("gerente", gerenteId, extra).catch((error: Error) => error.message);
      expect(deGerencia).toMatch(/\bdueno\b.*\bregistrado_por\b|\bregistrado_por\b.*\bdueno\b/);
      const dePauta = await pedir("paid_trafficker", paidId, extra).catch((error: Error) => error.message);
      expect(dePauta).toMatch(/Opciones: .*\bmoneda\b/);
      expect(dePauta).not.toMatch(/\bdueno\b|\bregistrado_por\b/);
    }
  });

  it("la proyección de paid trafficker quita siempre las dimensiones del equipo", async () => {
    const pedidos = [
      { programa: slug, hecho: "abono" as const, ...periodo },
      { programa: slug, hecho: "abono" as const, ...periodo, agrupar_por: ["dia" as const] },
    ];
    for (const pedido of pedidos) {
      const salida = await ejecutarHerramienta(consultarHechosMcp, 
        contexto(paidId, "paid_trafficker"),
        consultarHechosMcp.entrada.parse(pedido),
      );
      for (const fila of salida.estructurado.filas as Record<string, unknown>[]) {
        expect(fila).not.toHaveProperty("dueno");
        expect(fila).not.toHaveProperty("dueno_nombre");
        expect(fila).not.toHaveProperty("registrado_por");
        expect(fila).not.toHaveProperty("registrado_por_nombre");
      }
    }
  });

  // Falla si una venta o una agenda no se pueden agrupar por la campaña y el anuncio del lead, o si una dimensión que es un id
  // (la fuente) sale sin su nombre: el agente mostraría un uuid.
  it("ventas y agendas se agrupan por campaña y anuncio, y la fuente llega con su nombre", async () => {
    const agrupar = (hecho: "venta" | "agenda" | "envio", agrupar_por: string[]) => ejecutarHerramienta(consultarHechosMcp, contexto(gerenteId, "gerente"),
      consultarHechosMcp.entrada.parse({ programa: slug, hecho, ...periodo, agrupar_por }));
    expect((await agrupar("venta", ["campana", "anuncio"])).estructurado.filas).toContainEqual(expect.objectContaining({ campana: "Campaña H", anuncio: "Anuncio H" }));
    expect((await agrupar("agenda", ["campana"])).estructurado.filas).toContainEqual(expect.objectContaining({ campana: "Campaña H" }));
    expect((await agrupar("envio", ["fuente"])).estructurado.filas).toContainEqual(expect.objectContaining({ fuente_nombre: "Formulario" }));
  });

  // Falla si un anuncio real queda rechazado como «no existe» porque el programa tiene más anuncios que el tope de la lista de
  // opciones (1.000): el texto libre del envío se busca directo, también sin mayúsculas.
  it("un anuncio más allá del tope de opciones se acepta", async () => {
    const [{ id: programId }] = await db.select({ id: programs.id }).from(programs).where(eq(programs.slug, "hechos-b"));
    const [fuente] = await db.insert(sources).values({ programId, nombre: "Formulario B" }).returning();
    const [lead] = await db.insert(leads).values({ programId, emailNormalizado: "anuncios@retia.test", nombre: "Anuncios", fechaPrimeraAplicacion: new Date("2026-11-01T12:00:00-05:00") }).returning();
    const anuncios = Array.from({ length: 1_001 }, (_, i) => `Anuncio ${String(i).padStart(4, "0")}`);
    await db.insert(submissions).values(anuncios.map((anuncio, i) => ({ leadId: lead.id, sourceId: fuente.id, token: `anuncio-${i}`,
      fechaEnvio: new Date("2026-11-05T10:00:00-05:00"), utmSource: "instagram", utmMedium: "paid_social", utmTerm: anuncio })));
    const total = async (anuncio: string[]) => (await ejecutarHerramienta(consultarHechosMcp, contexto(gerenteId, "gerente"),
      consultarHechosMcp.entrada.parse({ programa: "hechos-b", hecho: "envio", ...periodo, filtros: { anuncio } }))).estructurado.total;
    // La lista de opciones va en orden ascendente: «Anuncio 1000» es el que queda fuera del tope.
    expect(await total(["Anuncio 1000"])).toBe(1);
    expect(await total(["anuncio 1000"])).toBe(1);
  });

  it("gerencia recibe dueño y quién registró con sus nombres", async () => {
    const salida = await ejecutarHerramienta(consultarHechosMcp, 
      contexto(gerenteId, "gerente"),
      consultarHechosMcp.entrada.parse({ programa: slug, hecho: "abono", ...periodo, campos: ["dueno", "registrado_por"] }),
    );
    for (const fila of salida.estructurado.filas as Record<string, unknown>[]) {
      expect(fila).toMatchObject({
        dueno: closerId,
        dueno_nombre: "Nicolás",
        registrado_por: closerId,
        registrado_por_nombre: "Nicolás",
      });
    }
  });

  it("capacidades proyecta por rol y publica el esquema de hechos", async () => {
    const paid = await ejecutarHerramienta(capacidadesMcp, contexto(paidId, "paid_trafficker"), { detalle: "esquema", herramienta: "consultar_hechos" });
    expect(paid.estructurado.acciones).toEqual([]);
    const consulta = (paid.estructurado.consultas as Array<{ hechos: Record<string, { dimensiones: string[]; valores?: Record<string, Array<{ valor: string; etiqueta: string }>> }> }>)[0];
    expect(consulta.hechos.venta.dimensiones).not.toContain("dueno");
    expect(consulta.hechos.cita.valores?.tipo).toEqual(Object.entries(TIPOS_DE_CITA).map(([valor, ficha]) => ({ valor, etiqueta: ficha.nombre })));
    const gerente = await ejecutarHerramienta(capacidadesMcp, contexto(gerenteId, "gerente"), { detalle: "esquema", herramienta: "consultar_hechos" });
    expect((gerente.estructurado.consultas as Array<{ hechos: Record<string, { dimensiones: string[] }> }>)[0].hechos.venta.dimensiones).toContain("dueno");
    const pendientes = gerente.estructurado.todavia_solo_en_la_app as Array<{ grupo: string; capacidad: string }>;
    expect(pendientes).toEqual([]);
    expect(pendientes.every((fila) => ["operacion", "configuracion"].includes(fila.grupo))).toBe(true);
    expect(pendientes.every((fila) => fila.capacidad.length > 0 && !/Accion\b/.test(fila.capacidad))).toBe(true);
  });

  // Falla si pedir una sola cosa vuelve a traer el catálogo entero, o si el índice vuelve a traer descripciones y esquemas.
  it("capacidades devuelve solo lo pedido, y un índice cuando no se pide nada", async () => {
    const escribe = { ...contexto(gerenteId, "gerente"), escritura: true };
    const pedir = async (pedido: Record<string, unknown>) => {
      const { estructurado } = await ejecutarHerramienta(capacidadesMcp, escribe, capacidadesMcp.entrada.parse(pedido));
      return estructurado as { consultas: Array<Record<string, unknown>>; acciones: Array<Record<string, unknown>> };
    };
    const consulta = await pedir({ herramienta: "bandeja", detalle: "esquema" });
    expect(consulta.consultas.map((fila) => fila.nombre)).toEqual(["bandeja"]);
    expect(consulta.consultas[0]).toHaveProperty("entrada");
    expect(consulta.acciones).toEqual([]);
    const accion = await pedir({ accion: "reasignar_deal", detalle: "esquema" });
    expect(accion.acciones.map((fila) => fila.clave)).toEqual(["reasignar_deal"]);
    expect(accion.acciones[0]).toHaveProperty("argumentos");
    expect(accion.consultas).toEqual([]);
    for (const nombre of ["preparar_accion", "confirmar_cambio"]) {
      expect((await pedir({ herramienta: nombre })).consultas.map((fila) => fila.nombre)).toEqual([nombre]);
    }
    expect(await pedir({ tabla: "deals" })).toMatchObject({ consultas: [], acciones: [] });
    const indice = await pedir({});
    expect(new Set(indice.consultas.flatMap(Object.keys))).toEqual(new Set(["nombre", "titulo"]));
    expect(new Set(indice.acciones.flatMap(Object.keys))).toEqual(new Set(["clave", "titulo"]));
  });

  // Falla si `capacidades` lista las tablas sin que se pidan (la respuesta crece para todos) o si un secreto sale como legible.
  it("capacidades publica la clase de las columnas de una tabla solo a pedido", async () => {
    const sinPedido = await ejecutarHerramienta(capacidadesMcp, contexto(gerenteId, "gerente"), { detalle: "nombre" });
    expect(sinPedido.estructurado.tabla).toBeUndefined();
    expect(JSON.stringify(sinPedido.estructurado)).not.toContain("mcp_tokens");
    // Una tabla que el rol no lee no se describe: la de credenciales no se ofrece ni a gerencia.
    await expect(ejecutarHerramienta(capacidadesMcp, contexto(gerenteId, "gerente"), { detalle: "nombre", tabla: "mcp_tokens" })).rejects.toThrow(/No existe la tabla/);
    const gerente = await ejecutarHerramienta(capacidadesMcp, contexto(gerenteId, "gerente"), { detalle: "nombre", tabla: "deals" });
    const tabla = gerente.estructurado.tabla as { nombre: string; columnas: Array<{ nombre: string; clase: string }> };
    expect(tabla.nombre).toBe("deals");
  });

  // 528: agrupar por SKU es UNA consulta con página y total en SQL (antes, una por SKU y la página cortada en memoria). Falla si
  // el grupo cuenta líneas en vez de deals, pierde al deal que tiene dos SKUs o se aparta del filtro por ese mismo SKU.
  it("agrupa por SKU con la misma cifra que el filtro por ese SKU y pagina los grupos", async () => {
    const [programa] = await db.select({ id: programs.id }).from(programs).where(eq(programs.slug, slug));
    const [ciclo] = await db.select({ id: cohorts.id }).from(cohorts).where(eq(cohorts.programId, programa.id));
    const [mentoria] = await db.insert(skus).values({ programId: programa.id, nombre: "Mentoría", slug: "mentoria", cohortId: ciclo.id, codigo: "hechos_a_mentoria_h1", precioListaUsd: "200" }).returning();
    const [venta] = await db.select({ id: deals.id }).from(deals).where(eq(deals.leadId, leadId));
    const [otraPersona] = await db.insert(leads).values({ programId: programa.id, emailNormalizado: "solo-mentoria@retia.test", fechaPrimeraAplicacion: new Date("2026-11-02T12:00:00-05:00") }).returning();
    const [soloMentoria] = await db.insert(deals).values({ programId: programa.id, leadId: otraPersona.id, cohortId: ciclo.id, ownerUserId: closerId, etapa: "ganado_parcial", valorVendidoUsd: "200" }).returning();
    await db.insert(dealEtapaHistorial).values({ dealId: soloMentoria.id, de: "agendado", a: "ganado_parcial", userId: closerId, fecha: new Date("2026-11-09T12:00:00-05:00") });
    // Dos líneas de Mentoría en el deal de siempre: cuenta una vez en su grupo.
    await db.insert(dealLineas).values([venta, venta, soloMentoria].map((deal) => ({ dealId: deal.id, programId: programa.id, skuId: mentoria.id, precioListaUsd: "200", valorVendidoUsd: "200" })));
    const pedir = async (extra: Record<string, unknown>) => (await ejecutarHerramienta(consultarHechosMcp, contexto(gerenteId, "gerente"),
      consultarHechosMcp.entrada.parse({ programa: slug, hecho: "venta", ...periodo, ...extra }))).estructurado;

    const primera = await pedir({ agrupar_por: ["nombre_del_sku"], tamano_de_pagina: 1 });
    const segunda = await pedir({ agrupar_por: ["nombre_del_sku"], tamano_de_pagina: 1, pagina: 2 });
    expect([primera.total, primera.hay_otra_pagina, segunda.hay_otra_pagina]).toEqual([2, true, false]);
    const grupos = [...primera.filas as Record<string, unknown>[], ...segunda.filas as Record<string, unknown>[]];
    expect(grupos).toEqual([{ nombre_del_sku: "mentoria", ventas: 2 }, { nombre_del_sku: "programa_virtual", ventas: 1 }]);
    for (const grupo of grupos) {
      expect((await pedir({ filtros: { nombre_del_sku: [grupo.nombre_del_sku] } })).total).toBe(grupo.ventas);
    }
    const porId = await pedir({ agrupar_por: ["sku"], filtros: { sku: [mentoria.id] } });
    expect(porId.filas).toEqual([{ sku: mentoria.id, ventas: 2 }]);
    // Falla si ordenar por una dimensión que no se agrupa vuelve a romper la consulta en vez de explicar qué pedir.
    await expect(pedir({ agrupar_por: ["dia"], orden: { campo: "sku", sentido: "asc" } }))
      .rejects.toMatchObject({ status: 422, message: "Para ordenar por sku, agrupa por sku." });
  });

  it("ficha de lead acepta alias y canónico, pero no ambos", async () => {
    await expect(ejecutarHerramienta(fichaDeLeadMcp, contexto(gerenteId, "gerente"), fichaDeLeadMcp.entrada.parse({ programa: slug, id: leadId }))).resolves.toBeDefined();
    await expect(ejecutarHerramienta(fichaDeLeadMcp, contexto(gerenteId, "gerente"), fichaDeLeadMcp.entrada.parse({ programa: slug, id_de_la_persona: leadId }))).resolves.toBeDefined();
    expect(() => fichaDeLeadMcp.entrada.parse({ programa: slug, id: leadId, id_de_la_persona: leadId })).toThrow();
  });
});
