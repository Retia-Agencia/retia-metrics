import { abonoDePrueba, lineaConCupoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Session } from "next-auth";
import {
  cuentasPublicitarias,
  deals,
  dealEtapaHistorial,
  calls,
  gastoPauta,
  leads,
  miembrosPrograma,
  pautaObjetos,
  programs,
  sources,
  submissions,
  tasasCambio,
  users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { ContextoMcp } from "@/lib/mcp/herramientas";
import { eq } from "drizzle-orm";
import { carteraVencidaMcp, origenDelProgramaMcp, pautaRoasMcp } from "@/lib/mcp/herramientas/decisiones";
import { studentsMcp } from "@/lib/mcp/herramientas/students";
import { cargarDatosDeStudents } from "@/lib/students/cargar-datos";
import { lineasDeStudents } from "@/lib/students/lineas-de-students";
import { carteraVencida } from "@/lib/queries/cartera";
import { cierreDelDiaDeBogota, hoyEnBogota } from "@/lib/format";
import { resolverFiltroStudents, studentsDelPrograma } from "@/lib/queries/estudiantes";
import { origenDelPrograma, resumenDeOrigen } from "@/lib/queries/origen";
import { estadoDeCobertura } from "@/lib/cobertura";
import { cargarRoasDePauta, MOTIVO_GASTO_POR_CANAL, MOTIVO_LANZAMIENTO_SIN_REGISTROS } from "@/lib/queries/roas-de-pauta";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { ejecutarHerramienta } from "@/lib/mcp/herramientas";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programaA: string;
let programaB: string;
let cohorteA: string;
let fuenteA: string;
let fuenteB: string;
let gerenteId: string;
let paidId: string;
let closerId: string;
let actorId: string;
let anuncioDbId: string;
let secuencia = 0;

const HOY = "2026-11-06";
const RANGO = { desde: "2026-11-01", hasta: HOY };

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));

beforeEach(async () => {
  await vaciar();
  const [a, b] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "decision-a", nombre: "Decisión A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "decision-b", nombre: "Decisión B" },
  ]).returning();
  programaA = a.id;
  programaB = b.id;
  const [ca] = await insertarCiclosDePrueba(db, {
    programId: programaA,
    codigo: "A1",
    metaCupos: 10,
    fechaInicioVentas: "2026-10-01",
    fechaCierreVentas: "2026-11-30",
    fechaInicioClases: "2026-12-01",
  });
  cohorteA = ca.id;
  await skuVirtualDePrueba(db, cohorteA);
  await insertarCiclosDePrueba(db, {
    programId: programaB,
    codigo: "B1",
    metaCupos: 10,
    fechaInicioVentas: "2026-10-01",
    fechaCierreVentas: "2026-11-30",
    fechaInicioClases: "2026-12-01",
  });
  const [sa, sb] = await db.insert(sources).values([
    { programId: programaA, nombre: "Formulario A" },
    { programId: programaB, nombre: "Formulario B" },
  ]).returning();
  fuenteA = sa.id;
  fuenteB = sb.id;
  const [gerente, paid, closer, actor] = await db.insert(users).values([
    { email: "gerente-decision@retia.test", rol: "gerente" },
    { email: "paid-decision@retia.test", rol: "paid_trafficker" },
    { email: "closer-decision@retia.test", rol: "closer", closerId: "Closer" },
    { email: "actor-decision@retia.test", rol: "developer" },
  ]).returning();
  gerenteId = gerente.id;
  paidId = paid.id;
  closerId = closer.id;
  actorId = actor.id;
  await db.insert(miembrosPrograma).values({ userId: closerId, programId: programaA });

  const cuenta = (await db.insert(cuentasPublicitarias).values({
    programId: programaA,
    idMeta: "cuenta-a",
    nombre: "Cuenta A",
    moneda: "COP",
    zonaHoraria: "America/Bogota",
  }).returning())[0];
  const objetos = await db.insert(pautaObjetos).values([
    { cuentaId: cuenta.id, programId: programaA, idMeta: "camp-a", nivel: "campana", nombre: "Campaña A", estado: "ACTIVE" },
    { cuentaId: cuenta.id, programId: programaA, idMeta: "set-a", nivel: "conjunto", padreIdMeta: "camp-a", nombre: "Conjunto A", estado: "ACTIVE" },
    { cuentaId: cuenta.id, programId: programaA, idMeta: "ad-a", nivel: "anuncio", padreIdMeta: "set-a", nombre: "Anuncio A", estado: "ACTIVE" },
  ]).returning();
  anuncioDbId = objetos.find((objeto) => objeto.idMeta === "ad-a")!.id;
  await db.insert(tasasCambio).values({
    vigenteDesde: "2026-11-02",
    vigenteHasta: HOY,
    pesosPorDolar: "4000",
    fuente: "prueba",
  });
  await db.insert(gastoPauta).values({
    programId: programaA,
    fecha: "2026-11-02",
    monto: "400000",
    moneda: "COP",
    origen: "meta_api",
    pautaObjetoId: anuncioDbId,
  });
});

afterAll(async () => cerrar());

function contexto(userId: string, rol: ContextoMcp["rol"]): ContextoMcp {
  return {
    db,
    session: {
      user: {
        id: userId,
        email: `${rol}@retia.test`,
        name: rol,
        rol,
        operaComoCloser: false,
        closerId: rol === "closer" ? "Closer" : null,
        alcanceLimitado: rol === "closer",
      },
    } as Session,
    rol,
    tokenId: crypto.randomUUID(),
    escritura: false,
  };
}

async function lead(programId: string, correo: string) {
  return (await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: correo, nombre: correo.split("@")[0] }).returning())[0];
}

async function dealVencido(args: {
  programId?: string;
  correo: string;
  anulado?: boolean;
  moneda?: string;
  cohortId?: string;
  valorVendidoUsd?: string;
  abono?: string;
  fechaLimitePago?: string;
}) {
  const programId = args.programId ?? programaA;
  const persona = await lead(programId, args.correo);
  const [deal] = await db.insert(deals).values({
    programId,
    leadId: persona.id,
    cohortId: args.cohortId ?? (programId === programaA ? cohorteA : null),
    etapa: "ganado_parcial",
    valorVendidoUsd: args.valorVendidoUsd ?? "800",
    fechaLimitePago: args.fechaLimitePago ?? "2026-10-31",
    ownerUserId: closerId,
    anuladoEn: args.anulado ? new Date("2026-11-01T12:00:00-05:00") : null,
    anuladoPor: args.anulado ? actorId : null,
    motivoAnulacion: args.anulado ? "Duplicado" : null,
  }).returning();
  await abonoDePrueba(db, {
    programId,
    dealId: deal.id,
    fecha: "2026-10-20",
    monto: args.abono ?? "200",
    moneda: args.moneda ?? "USD",
  });
  return deal;
}

async function envio(programId: string, sourceId: string, correo: string, utmId: string | null) {
  const persona = await lead(programId, correo);
  const [fila] = await db.insert(submissions).values({
    sourceId,
    leadId: persona.id,
    token: `token-${++secuencia}`,
    fechaEnvio: new Date("2026-11-01T10:00:00-05:00"),
    utmSource: utmId ? "facebook" : null,
    utmMedium: utmId ? "paid_social" : null,
    utmId,
  }).returning();
  return { persona, fila };
}

describe("cartera_vencida", () => {
  it("conserva la cartera de Students, excluye anulados y otro programa, y muestra moneda", async () => {
    const vigente = await dealVencido({ correo: "vigente@retia.test" });
    await dealVencido({ correo: "anulado@retia.test", anulado: true });
    await dealVencido({ programId: programaB, correo: "otro@retia.test" });
    const directa = await carteraVencida(db, programaA, HOY, cohorteA);
    const salida = await ejecutarHerramienta(carteraVencidaMcp, contexto(gerenteId, "gerente"), {
      programa: "decision-a", tamano_de_pagina: 50,
      cohorte: cohorteA,
    });
    const filas = salida.estructurado.filas as Array<{ id_del_deal: string; saldo: { moneda: string; legible: string } }>;

    expect(directa.vencidos.map((fila) => fila.dealId)).toEqual([vigente.id]);
    expect(filas.map((fila) => fila.id_del_deal)).toEqual(directa.vencidos.map((fila) => fila.dealId));
    expect(salida.estructurado).toMatchObject({ pagina: 1, hay_otra_pagina: false });
    expect(filas[0].saldo).toMatchObject({ moneda: "USD", legible: "USD 600,00" });
    expect(carteraVencidaMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    expect(JSON.stringify(salida.estructurado)).not.toMatch(/"(?:dealId|leadId|ownerUserId|nombreLead|emailLead|fechaLimite|fechaPropia|diasDeAtraso|acuerdoPago|enlaceLead|fechaDeCorte)"\s*:/);
  });

  // Falla si el saldo vencido total vuelve a ser solo de la página, o si un closer recibe el enlace a un deal que no abre (H-OPE-14, H-CLO-8).
  it("totaliza el saldo vencido de todas las páginas por moneda y enlaza solo los deals que quien consulta abre", async () => {
    const propio = await dealVencido({ correo: "cartera-propia@retia.test" });
    const ajeno = await dealVencido({ correo: "cartera-ajena@retia.test" });
    await db.update(deals).set({ ownerUserId: gerenteId }).where(eq(deals.id, ajeno.id));
    const salida = await ejecutarHerramienta(carteraVencidaMcp, contexto(closerId, "closer"), { programa: "decision-a", tamano_de_pagina: 1 });
    expect(salida.estructurado).toMatchObject({ total: 2, hay_otra_pagina: true, saldo_vencido_total: [{ valor: 1200, moneda: "USD" }] });
    const enlaces = async (pagina: number) => ((await ejecutarHerramienta(carteraVencidaMcp, contexto(closerId, "closer"), { programa: "decision-a", tamano_de_pagina: 50, pagina })).estructurado.filas as Array<{ id_del_deal: string; enlace: string | null }>);
    expect(Object.fromEntries((await enlaces(1)).map((fila) => [fila.id_del_deal, fila.enlace]))).toEqual({ [propio.id]: expect.stringContaining(propio.id), [ajeno.id]: null });
  });

  it("acepta la cohorte por nombre, y una que no existe falla con sus opciones en vez de traer toda la cartera", async () => {
    const vencido = await dealVencido({ correo: "cartera-por-nombre@retia.test" });
    const porNombre = await ejecutarHerramienta(carteraVencidaMcp, contexto(gerenteId, "gerente"), { programa: "decision-a", tamano_de_pagina: 50, cohorte: "a1" });
    expect((porNombre.estructurado.filas as Array<{ id_del_deal: string }>).map((fila) => fila.id_del_deal)).toEqual([vencido.id]);
    await expect(ejecutarHerramienta(carteraVencidaMcp, contexto(gerenteId, "gerente"), { programa: "decision-a", tamano_de_pagina: 50, cohorte: "zzz" }))
      .rejects.toMatchObject({ status: 422, message: expect.stringContaining("Opciones: A1") });
  });

  it("compone la pertenencia y el orden de Students con los saldos y vencimientos de cartera", async () => {
    const [otraCohorte] = await insertarCiclosDePrueba(db, {
      programId: programaA,
      codigo: "A2",
      metaCupos: 10,
      fechaInicioVentas: "2027-01-01",
      fechaCierreVentas: "2027-01-31",
      fechaInicioClases: "2027-02-01",
    });
    const saldoMenor = await dealVencido({
      correo: "alfa@retia.test", cohortId: cohorteA, valorVendidoUsd: "700", abono: "300", fechaLimitePago: "2026-10-20",
    });
    const saldoMayor = await dealVencido({
      correo: "zulu@retia.test", cohortId: cohorteA, valorVendidoUsd: "900", abono: "100", fechaLimitePago: "2026-10-30",
    });
    const excluido = await dealVencido({
      correo: "excluido@retia.test", cohortId: otraCohorte.id, valorVendidoUsd: "1000", abono: "50",
    });
    const resueltos = resolverFiltroStudents({
      cohortes: [{ id: cohorteA, estado: "activo" }, { id: otraCohorte.id, estado: "cerrado" }],
      cohorte: cohorteA,
      orden: "saldo:desc",
    });
    const [students, cartera] = await Promise.all([
      studentsDelPrograma(db, programaA, resueltos.filtro, hoyEnBogota()),
      carteraVencida(db, programaA, hoyEnBogota(), resueltos.filtro.cicloId),
    ]);
    const salida = await ejecutarHerramienta(carteraVencidaMcp, contexto(gerenteId, "gerente"), {
      programa: "decision-a", tamano_de_pagina: 50,
      cohorte: cohorteA,
      orden: "saldo:desc",
    });
    const filas = salida.estructurado.filas as Array<{
      id_del_deal: string;
      saldo: { valor: number; moneda: string } | null;
      fecha_limite: string;
      dias_de_atraso: number;
    }>;
    const vencidosPorId = new Map(cartera.vencidos.map((fila) => [fila.dealId, fila]));
    const idsSegunStudents = students.filter((fila) => vencidosPorId.has(fila.dealId)).map((fila) => fila.dealId);

    expect(cartera.vencidos.map((fila) => fila.dealId)).toEqual([saldoMenor.id, saldoMayor.id]);
    expect(idsSegunStudents).toEqual([saldoMayor.id, saldoMenor.id]);
    expect(filas.map((fila) => fila.id_del_deal)).toEqual(idsSegunStudents);
    expect(filas).toEqual(idsSegunStudents.map((id) => {
      const directa = vencidosPorId.get(id)!;
      return expect.objectContaining({
        id_del_deal: id,
        saldo: directa.moneda === null ? null : { valor: directa.saldo, moneda: directa.moneda, legible: expect.any(String) },
        fecha_limite: directa.fechaLimite,
        dias_de_atraso: directa.diasDeAtraso,
      });
    }));
    expect(filas.map((fila) => fila.id_del_deal)).not.toContain(excluido.id);
  });

  it("un closer no puede forjar un programa sin membresía y un rol sin capacidad ve el mismo 404", async () => {
    await expect(ejecutarHerramienta(carteraVencidaMcp, contexto(closerId, "closer"), { programa: "decision-b", tamano_de_pagina: 50 }))
      .rejects.toMatchObject({ status: 404, message: expect.stringMatching(/^No existe ese programa/) });
    await expect(ejecutarHerramienta(carteraVencidaMcp, contexto(paidId, "paid_trafficker"), { programa: "decision-a", tamano_de_pagina: 50 }))
      .rejects.toMatchObject({ status: 404, message: "No existe ese programa" });
  });
});

describe("students", () => {
  it("devuelve las mismas líneas que la pantalla con su deal_id, filtra por onboarding y no convierte un ciclo inexistente en «todos»", async () => {
    const hecho = await dealVencido({ correo: "hecho@retia.test" });
    const pendiente = await dealVencido({ correo: "pendiente@retia.test" });
    await dealVencido({ programId: programaB, correo: "otro-programa@retia.test" });
    await db.update(deals).set({ onboardedAt: new Date("2026-11-02T12:00:00-05:00") }).where(eq(deals.id, hecho.id));

    const pantalla = await cargarDatosDeStudents(db, { programId: programaA, busqueda: {} });
    const esperadas = lineasDeStudents(pantalla.filas, pantalla.pagos, pantalla.filtro).map((fila) => fila.student.dealId);
    const todos = await ejecutarHerramienta(studentsMcp, contexto(gerenteId, "gerente"), { programa: "decision-a", tamano_de_pagina: 50, pagina: 1 });
    const filas = todos.estructurado.filas as Array<{ id_del_deal: string; onboarding: { hecho: boolean; fecha: string | null } }>;
    expect(filas.map((fila) => fila.id_del_deal)).toEqual(esperadas);
    expect(filas.find((fila) => fila.id_del_deal === hecho.id)?.onboarding).toEqual({ hecho: true, fecha: "2026-11-02" });
    expect(studentsMcp.salida.safeParse(todos.estructurado).success).toBe(true);

    const soloPendientes = await ejecutarHerramienta(studentsMcp, contexto(gerenteId, "gerente"), { programa: "decision-a", tamano_de_pagina: 50, onboarding: "no", pagina: 1 });
    expect((soloPendientes.estructurado.filas as Array<{ id_del_deal: string }>).map((fila) => fila.id_del_deal)).toEqual([pendiente.id]);

    await expect(ejecutarHerramienta(studentsMcp, contexto(gerenteId, "gerente"), { programa: "decision-a", tamano_de_pagina: 50, cohorte: crypto.randomUUID(), pagina: 1 }))
      .rejects.toMatchObject({ status: 422 });
  });

  // Falla si students vuelve a no traer la fecha de pago, a no ordenar por ella, o a no decir si la fecha límite es la del deal.
  it("trae el primer y el último pago, ordena por el primer pago y dice si la fecha límite es la del deal", async () => {
    const reciente = await dealVencido({ correo: "pago-reciente@retia.test" });
    const antiguo = await dealVencido({ correo: "pago-antiguo@retia.test" });
    await abonoDePrueba(db, { programId: programaA, dealId: antiguo.id, fecha: "2026-09-01", monto: "100", moneda: "USD" });
    const salida = await ejecutarHerramienta(studentsMcp, contexto(gerenteId, "gerente"), { programa: "decision-a", tamano_de_pagina: 50, pagina: 1, orden: "primer_pago:asc" });
    const filas = salida.estructurado.filas as Array<{ id_del_deal: string; primer_pago: string | null; ultimo_pago: string | null; vencida: { fecha_definida_en_el_deal: boolean } | null }>;
    expect([...new Set(filas.map((fila) => fila.id_del_deal))]).toEqual([antiguo.id, reciente.id]);
    expect(filas.find((fila) => fila.id_del_deal === antiguo.id)).toMatchObject({ primer_pago: "2026-09-01", ultimo_pago: "2026-10-20" });
    expect(filas.find((fila) => fila.id_del_deal === reciente.id)).toMatchObject({ primer_pago: "2026-10-20", vencida: { fecha_definida_en_el_deal: true } });
  });

  it("acepta cohorte y SKU por nombre, como dicen las instrucciones; un SKU que no existe falla con sus opciones", async () => {
    const vencido = await dealVencido({ correo: "students-por-nombre@retia.test" });
    const ids = async (filtro: Record<string, string>) => ((await ejecutarHerramienta(studentsMcp, contexto(gerenteId, "gerente"), { programa: "decision-a", tamano_de_pagina: 50, pagina: 1, ...filtro }))
      .estructurado.filas as Array<{ id_del_deal: string }>).map((fila) => fila.id_del_deal);
    expect(await ids({ cohorte: "A1" })).toEqual([vencido.id]);
    expect(await ids({ nombre_sku: "programa virtual" })).toEqual([vencido.id]);
    await expect(ejecutarHerramienta(studentsMcp, contexto(gerenteId, "gerente"), { programa: "decision-a", tamano_de_pagina: 50, nombre_sku: "zzz", pagina: 1 }))
      .rejects.toMatchObject({ status: 422, message: expect.stringContaining("Programa virtual") });
  });

  it("Customer Success con membresía la ve sin el enlace al deal; paid trafficker y un programa ajeno responden el mismo 404", async () => {
    await dealVencido({ correo: "alcance-students@retia.test" });
    const [cs] = await db.insert(users).values({ email: "cs-decision@retia.test", rol: "customer_success" }).returning();
    await db.insert(miembrosPrograma).values({ userId: cs.id, programId: programaA });

    const salida = await ejecutarHerramienta(studentsMcp, contexto(cs.id, "customer_success"), { programa: "decision-a", tamano_de_pagina: 50, pagina: 1 });
    const filas = salida.estructurado.filas as Array<{ enlace_del_deal: string | null; enlace_de_la_persona: string }>;
    expect(filas).toHaveLength(1);
    expect(filas[0].enlace_del_deal).toBeNull();

    // Con «Opera como closer» suma el enlace solo de lo que puede abrir: el deal es de otro dueño (ADR 0154).
    const conMarca = contexto(cs.id, "customer_success");
    conMarca.session.user.operaComoCloser = true;
    const enlaces = async () => ((await ejecutarHerramienta(studentsMcp, conMarca, { programa: "decision-a", tamano_de_pagina: 50, pagina: 1 }))
      .estructurado.filas as typeof filas).map((fila) => fila.enlace_del_deal !== null);
    expect(await enlaces()).toEqual([false]);
    await db.update(deals).set({ ownerUserId: cs.id }).where(eq(deals.programId, programaA));
    expect(await enlaces()).toEqual([true]);
    expect(studentsMcp.puede(contexto(paidId, "paid_trafficker"))).toBe(false);
    await expect(ejecutarHerramienta(studentsMcp, contexto(paidId, "paid_trafficker"), { programa: "decision-a", tamano_de_pagina: 50, pagina: 1 }))
      .rejects.toMatchObject({ status: 404, message: "No existe ese programa" });
    await expect(ejecutarHerramienta(studentsMcp, contexto(closerId, "closer"), { programa: "decision-b", tamano_de_pagina: 50, pagina: 1 }))
      .rejects.toMatchObject({ status: 404, message: expect.stringMatching(/^No existe ese programa/) });
  });
});

describe("pauta_roas", () => {
  it("coincide con la fila del Hub y declara cobertura incompleta, moneda, anulados y frontera", async () => {
    const pagado = await envio(programaA, fuenteA, "pagado@retia.test", "ad-a");
    const [venta] = await db.insert(deals).values({
      programId: programaA,
      leadId: pagado.persona.id,
      submissionOrigenId: pagado.fila.id,
      ownerUserId: closerId,
      etapa: "ganado_completo",
      valorVendidoUsd: "300",
    }).returning();
    // ADR 0137 punto 8: el contratado de ROAS sale de la línea vendida.
    await lineaConCupoDePrueba(db, venta.id);
    await db.insert(dealEtapaHistorial).values({ dealId: venta.id, a: "ganado_completo", fecha: new Date("2026-11-03T12:00:00-05:00") });
    const anulado = await envio(programaA, fuenteA, "anulado-roas@retia.test", "ad-a");
    await db.insert(deals).values({
      programId: programaA,
      leadId: anulado.persona.id,
      submissionOrigenId: anulado.fila.id,
      ownerUserId: closerId,
      etapa: "ganado_completo",
      valorVendidoUsd: "900",
      anuladoEn: new Date("2026-11-03T12:00:00-05:00"),
      anuladoPor: actorId,
      motivoAnulacion: "Duplicado",
    });
    await envio(programaB, fuenteB, "otro-roas@retia.test", null);

    const directa = await cargarRoasDePauta(db, programaA, RANGO, HOY);
    const salida = await ejecutarHerramienta(pautaRoasMcp, contexto(paidId, "paid_trafficker"), {
      programa: "decision-a", tamano_de_pagina: 50,
      periodo: "custom",
      desde: RANGO.desde,
      hasta: RANGO.hasta,
      nivel: "total",
    });
    const roas = salida.estructurado.roas as { valor: number | null; estado: string; faltan: number };

    expect(salida.estructurado.envios).toBe(directa.total.registros);
    expect(salida.estructurado.ventas).toBe(directa.total.ventas);
    // Falla si pauta_roas no devuelve la conciliación con las ventas del Hub que ya calcula la vista (557, H-HEC-6).
    expect(salida.estructurado.conciliacion).toEqual({
      ventas_del_periodo_por_fecha: directa.reconciliacion.ventasDelPeriodoPorFecha,
      atribuidas_por_cohorte_en_el_periodo: directa.reconciliacion.atribuidasPorCohorteEnPeriodo,
      sin_envio_de_pauta_o_de_otro_periodo: directa.reconciliacion.sinEnvioDePautaODeOtroPeriodo,
      de_la_cohorte_vendidas_despues_del_periodo: directa.reconciliacion.deLaCohorteVendidasDespuesDelPeriodo,
    });
    // Falla si las atribuidas en el periodo más las vendidas después no suman las ventas de la cohorte (557, conciliación).
    const conciliacion = salida.estructurado.conciliacion as { atribuidas_por_cohorte_en_el_periodo: number; de_la_cohorte_vendidas_despues_del_periodo: number };
    expect(conciliacion.atribuidas_por_cohorte_en_el_periodo + conciliacion.de_la_cohorte_vendidas_despues_del_periodo).toBe(salida.estructurado.ventas);
    expect(roas).toMatchObject({ valor: null, estado: "no_calculable", faltan: 1 });
    expect(pautaRoasMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    expect(JSON.stringify(salida.estructurado)).not.toMatch(/"(?:registros|agendas|shows|noShows|contratadoUsd|gastoUsd|cobertura)"\s*:/);
    expect(salida.texto).toContain("ROAS: —");
    expect(salida.texto).toContain("USD 300,00");
  });

  // Falla también si una fila de anuncio no dice su campaña: dos copias del mismo anuncio en dos campañas se ven iguales.
  it("un nivel sin id lista sus filas con el id que abre cada una (9-dic: pedía un id que nada entregaba)", async () => {
    await envio(programaA, fuenteA, "desglose-roas@retia.test", "ad-a");
    const pedir = (extra: object) => ejecutarHerramienta(pautaRoasMcp, contexto(paidId, "paid_trafficker"), {
      programa: "decision-a", tamano_de_pagina: 50, periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, nivel: "anuncio", ...extra,
    });
    const directa = await cargarRoasDePauta(db, programaA, RANGO, HOY);
    const lista = await pedir({});
    expect(pautaRoasMcp.salida.safeParse(lista.estructurado).success).toBe(true);
    expect(lista.estructurado).toMatchObject({ nivel: "total", envios: directa.total.registros, desglose: {
      nivel: "anuncio", total: 1, hay_otra_pagina: false,
      filas: [{ identificador: "ad-a", nombre: "Anuncio A", campana: "Campaña A", conjunto: "Conjunto A", envios: 1, gasto_usd: directa.anuncios[0]!.gastoUsd }],
    } });
    const detalle = await pedir({ id: "ad-a" });
    expect(detalle.estructurado).toMatchObject({ nivel: "anuncio", identificador: "ad-a", nombre: "Anuncio A", desglose: null });
    await expect(pedir({ id: "no-existe" })).rejects.toMatchObject({ status: 404 });
  });

  it("nivel proposito: las mismas filas del Hub, y el lanzamiento sin registros llega sin ROAS y con su motivo", async () => {
    // Falla si el MCP da otro reparto que Hub › Pauta o si entrega como 0 el retorno del lanzamiento.
    await envio(programaA, fuenteA, "proposito-roas@retia.test", "ad-a");
    const [cuenta] = await db.select().from(cuentasPublicitarias);
    const comun = { cuentaId: cuenta.id, programId: programaA, estado: "ACTIVE" };
    const reto = await db.insert(pautaObjetos).values([
      { ...comun, idMeta: "camp-reto", nivel: "campana", nombre: "Reto", proposito: "lanzamiento" },
      { ...comun, idMeta: "set-reto", nivel: "conjunto", padreIdMeta: "camp-reto", nombre: "Conjunto reto" },
      { ...comun, idMeta: "ad-reto", nivel: "anuncio", padreIdMeta: "set-reto", nombre: "Anuncio reto" },
    ]).returning();
    await db.insert(gastoPauta).values({ programId: programaA, fecha: "2026-11-02", monto: "200000", moneda: "COP", origen: "meta_api",
      pautaObjetoId: reto.find((objeto) => objeto.idMeta === "ad-reto")!.id });
    const directa = await cargarRoasDePauta(db, programaA, RANGO, HOY);
    const salida = await ejecutarHerramienta(pautaRoasMcp, contexto(paidId, "paid_trafficker"), {
      programa: "decision-a", tamano_de_pagina: 50, periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, nivel: "proposito",
    });
    expect(pautaRoasMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    const { filas } = salida.estructurado.desglose as { filas: Array<Record<string, unknown>> };
    expect(filas).toHaveLength(directa.propositos.length);
    for (const r of directa.propositos) {
      expect(filas.find((f) => f.identificador === r.id)).toMatchObject({ envios: r.registros, ventas: r.ventas,
        vendido_usd: r.valorVendidoUsd, gasto_usd: r.gastoUsd, roas: r.roas.valor, motivo: r.roas.motivo });
    }
    expect(filas.find((f) => f.identificador === "lanzamiento")).toMatchObject({ roas: null, motivo: MOTIVO_LANZAMIENTO_SIN_REGISTROS });
  });

  it("nivel canal: gasto y ROAS no disponibles (null con motivo) aunque haya gasto real; nunca 0", async () => {
    await envio(programaA, fuenteA, "canal-roas@retia.test", "ad-a");
    const directa = await cargarRoasDePauta(db, programaA, RANGO, HOY);
    expect(directa.total.gastoUsd).toBeGreaterThan(0);
    const canal = directa.canales[0]!;
    const salida = await ejecutarHerramienta(pautaRoasMcp, contexto(paidId, "paid_trafficker"), {
      programa: "decision-a", tamano_de_pagina: 50, periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, nivel: "canal", id: canal.id!,
    });
    const roas = salida.estructurado.roas as { valor: number | null; motivo: string | null; estado: string };
    expect(salida.estructurado.gasto).toBeNull();
    expect(roas).toMatchObject({ valor: null, estado: "no_calculable", motivo: MOTIVO_GASTO_POR_CANAL });
    expect(pautaRoasMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    expect(salida.texto).toContain("gasto: —");
    expect(salida.texto).not.toContain("Sin pauta");
  });

  it("madurez: una cita pendiente válida da el MISMO estado parcial en la tarjeta y en el MCP", async () => {
    // El gasto cubre el día del envío (1-nov): sin esto el ROAS sería no calculable por gasto, no por madurez.
    await db.insert(tasasCambio).values({ vigenteDesde: "2026-11-01", vigenteHasta: "2026-11-01", pesosPorDolar: "4000", fuente: "prueba" });
    await db.insert(gastoPauta).values({ programId: programaA, fecha: "2026-11-01", monto: "400000", moneda: "COP", origen: "meta_api", pautaObjetoId: anuncioDbId });
    const e = await envio(programaA, fuenteA, "madurez@retia.test", "ad-a");
    const [venta] = await db.insert(deals).values({ programId: programaA, leadId: e.persona.id, submissionOrigenId: e.fila.id,
      ownerUserId: closerId, etapa: "ganado_completo", valorVendidoUsd: "300" }).returning();
    await lineaConCupoDePrueba(db, venta.id);
    await db.insert(dealEtapaHistorial).values({ dealId: venta.id, a: "ganado_completo", fecha: new Date("2026-11-03T12:00:00-05:00") });
    const abierto = await envio(programaA, fuenteA, "madurez-abierto@retia.test", "ad-a");
    const [dealAbierto] = await db.insert(deals).values({ programId: programaA, leadId: abierto.persona.id, submissionOrigenId: abierto.fila.id,
      ownerUserId: closerId, etapa: "agendado" }).returning();
    await db.insert(calls).values({ programId: programaA, dealId: dealAbierto.id, resultado: "agendada",
      fechaAgenda: new Date(Date.now() + 5 * 86_400_000), createdAt: new Date("2026-11-03T09:00:00-05:00") });
    const directa = await cargarRoasDePauta(db, programaA, RANGO, HOY);
    const salida = await ejecutarHerramienta(pautaRoasMcp, contexto(paidId, "paid_trafficker"), {
      programa: "decision-a", tamano_de_pagina: 50, periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, nivel: "total",
    });
    const roas = salida.estructurado.roas as { valor: number | null; estado: string; agendas_pendientes: number };
    expect(directa.agendasPendientes).toBe(1);
    expect(estadoDeCobertura(directa.total.roas)).toBe("parcial");
    expect(roas).toMatchObject({ estado: "parcial", agendas_pendientes: 1 });
    expect(roas.valor).toBe(directa.total.roas.valor);
    // 403 F0 (10-nov): con una agenda pendiente la salida copiaba `agendasPendientes` y el `.strict()` la rechazaba
    // en producción ("Error interno"); el contrato tiene que aceptar la misma salida que el handler devuelve.
    expect(pautaRoasMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    expect(salida.texto).toContain("parcial: 1 agenda pendiente");
  });

  it("falla si pauta_roas cuenta pendiente una cita de hoy que la tabla de Pauta ya da por ocurrida (557, H-HEC-5)", async () => {
    const abierto = await envio(programaA, fuenteA, "reloj-roas@retia.test", "ad-a");
    const [dealAbierto] = await db.insert(deals).values({ programId: programaA, leadId: abierto.persona.id, submissionOrigenId: abierto.fila.id,
      ownerUserId: closerId, etapa: "agendado" }).returning();
    // Hoy a las 23:59:58: con la hora real sigue por venir; con el reloj del Hub (cierre del día) ya pasó.
    const hoy = hoyEnBogota();
    await db.insert(calls).values({ programId: programaA, dealId: dealAbierto.id, resultado: "agendada",
      fechaAgenda: new Date(cierreDelDiaDeBogota(hoy).getTime() - 1_000), createdAt: new Date("2026-11-03T09:00:00-05:00") });
    const conHoraReal = await cargarRoasDePauta(db, programaA, RANGO, hoy);
    const conCierreDelDia = await cargarRoasDePauta(db, programaA, RANGO, hoy, cierreDelDiaDeBogota(hoy));
    const salida = await ejecutarHerramienta(pautaRoasMcp, contexto(paidId, "paid_trafficker"), {
      programa: "decision-a", tamano_de_pagina: 50, periodo: "custom", desde: RANGO.desde, hasta: RANGO.hasta, nivel: "total",
    });
    expect(conHoraReal.agendasPendientes).toBe(1);
    expect((salida.estructurado.roas as { agendas_pendientes: number }).agendas_pendientes).toBe(conCierreDelDia.agendasPendientes);
    expect(conCierreDelDia.agendasPendientes).toBe(0);
  });

  it("una llamada forjada por un closer falla como programa desconocido", async () => {
    await expect(ejecutarHerramienta(pautaRoasMcp, contexto(closerId, "closer"), {
      programa: "decision-a", tamano_de_pagina: 50,
      periodo: "hoy",
      nivel: "total",
    })).rejects.toMatchObject({ status: 404, message: "No existe ese programa" });
  });
});

describe("origen_del_programa", () => {
  it("coincide con la proyección del Hub y siempre muestra Sin UTM con conteo y porcentaje", async () => {
    await envio(programaA, fuenteA, "sin-utm@retia.test", null);
    await envio(programaA, fuenteA, "paid@retia.test", "ad-a");
    await envio(programaB, fuenteB, "otro-origen@retia.test", null);
    const directa = await origenDelPrograma(db, { programId: programaA, rango: RANGO, hoy: HOY });
    const salida = await ejecutarHerramienta(origenDelProgramaMcp, contexto(gerenteId, "gerente"), {
      programa: "decision-a",
      periodo: "custom",
      desde: RANGO.desde,
      hasta: RANGO.hasta,
    });
    const canales = salida.estructurado.canales as Array<{ nombre: string; envios: number; porcentaje_del_total: number | null }>;
    const sinUtm = canales.find((fila) => fila.nombre === "Sin UTM");

    expect(canales).toEqual(resumenDeOrigen(directa).map((fila) => ({
      nombre: fila.nombre,
      envios: fila.registros,
      agendadas: fila.agendas,
      porcentaje_del_total: fila.porcentajeDelTotal,
      porcentaje_de_agendadas: fila.porcentajeAgenda,
    })));
    expect(sinUtm).toMatchObject({ envios: 1, porcentaje_del_total: 0.5 });
    // Falla si un canal con origen real (aquí el de pauta) deja su parte del total en null (557, H-HEC-4).
    expect(canales.length).toBeGreaterThan(1);
    expect(canales.filter((fila) => fila.envios > 0 && fila.porcentaje_del_total === null)).toEqual([]);
    expect(origenDelProgramaMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    expect(JSON.stringify(salida.estructurado)).not.toMatch(/"(?:clave|registros|agendas|porcentajeDelTotal|porcentajeAgenda|totalRegistros|contenidoNoReconocido|precision)"\s*:/);
    expect(salida.texto).toContain("Sin UTM: 1 (50,0%)");
    expect(salida.texto).not.toContain("utm_");
  });

  it("un rol sin la capacidad del Hub recibe programa desconocido", async () => {
    await expect(ejecutarHerramienta(origenDelProgramaMcp, contexto(closerId, "closer"), {
      programa: "decision-a",
      periodo: "hoy",
    })).rejects.toMatchObject({ status: 404, message: "No existe ese programa" });
  });
});
