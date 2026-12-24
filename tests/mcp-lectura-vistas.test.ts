import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Session } from "next-auth";
import {
  calls, cuentasPublicitarias, dealEtapaHistorial, deals, gastoPauta, leads, pautaObjetos, programs, sources,
  submissions, users, usuariosProgramasAlcance,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ROLES } from "@/lib/auth/roles";
import { areaSql, canalSql, cuentaSql } from "@/lib/atribucion/canal-sql";
import { codigoDeFallaDeApp } from "@/lib/mcp/bitacora";
import type { ContextoMcp } from "@/lib/mcp/herramientas";
import { consultarDatosMcp, definicionesDeMetricasMcp } from "@/lib/mcp/herramientas/datos";
import { CATALOGO_DE_VISTAS, VISTAS_DE_LECTURA, type VistaDeLectura } from "@/lib/queries/mcp-lectura/catalogo";
import { BYTES_MAXIMOS, consultarDatos, ejecutarAcotado } from "@/lib/queries/mcp-lectura/consultar";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { conexionDeLecturaPglite } from "./helpers/conexion-de-lectura-pglite";
import { lectorDePrueba } from "./helpers/lector-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { ejecutarHerramienta, HERRAMIENTAS } from "@/lib/mcp/herramientas";
import { comoLoPide, comoSePide } from "@/lib/mcp/cobertura";
import { consultarMetricaMcp } from "@/lib/mcp/herramientas/metricas";
import { REGISTRO, type ClaveRegistrada } from "@/lib/metricas/registro";
import { combinacionDeFiltrosValida, type FiltrosDeLista } from "@/lib/queries/filtros-de-lista";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programaA: string;
let programaB: string;
let gerenteId: string;
let paidId: string;
let closerId: string;
const ids: Record<string, string> = {};


// Todo el archivo solo LEE (consultas del MCP; los intentos de escritura de los tests de rechazo fallan y
// terminan en ROLLBACK), así que se siembra una sola vez para el archivo entero.
beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  await vaciar();
  const [a, b] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "lectura-a", nombre: "Lectura A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "lectura-b", nombre: "Lectura B" },
  ]).returning();
  programaA = a.id;
  programaB = b.id;
  const [gerente, paid, closer] = await db.insert(users).values([
    { email: "gerente-lectura@retia.test", nombre: "Gerente", rol: "gerente" },
    { email: "paid-lectura@retia.test", nombre: "Paid", rol: "paid_trafficker" },
    { email: "closer-lectura@retia.test", nombre: "Nicolás", rol: "closer", closerId: "Nicolás" },
  ]).returning();
  gerenteId = gerente.id;
  paidId = paid.id;
  closerId = closer.id;
  await db.insert(usuariosProgramasAlcance).values({ userId: paidId, programId: programaA });
  const [cohorte] = await insertarCiclosDePrueba(db, { programId: programaA, codigo: "L-1", metaCupos: 10, fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01" });
  const [fuente, fuenteB] = await db.insert(sources).values([
    { programId: programaA, nombre: "Formulario A" },
    { programId: programaB, nombre: "Formulario B" },
  ]).returning();
  const [cuenta] = await db.insert(cuentasPublicitarias).values({ idMeta: "111", programId: programaA, nombre: "Cuenta 1", moneda: "USD", zonaHoraria: "America/Bogota" }).returning();
  const [campana] = await db.insert(pautaObjetos).values({ cuentaId: cuenta.id, programId: programaA, idMeta: "900", nivel: "campana", nombre: "Campaña", estado: "ACTIVE" }).returning();
  const [anuncio] = await db.insert(pautaObjetos).values({ cuentaId: cuenta.id, programId: programaA, idMeta: "999", nivel: "anuncio", padreIdMeta: campana.idMeta, nombre: "Anuncio", estado: "ACTIVE" }).returning();
  const fecha = (iso: string) => new Date(iso);
  const [l1, l2, l3, l4, l5, lb] = await db.insert(leads).values([
    { programId: programaA, emailNormalizado: "ana@retia.test", nombre: "Ana", fechaPrimeraAplicacion: fecha("2026-11-05T23:30:00-05:00") },
    { programId: programaA, emailNormalizado: "beto@retia.test", nombre: "Beto", fechaPrimeraAplicacion: fecha("2026-11-06T00:30:00-05:00") },
    { programId: programaA, emailNormalizado: "cami@retia.test", nombre: "Cami", fechaPrimeraAplicacion: fecha("2026-11-09T10:00:00-05:00") },
    { programId: programaA, emailNormalizado: "dani@retia.test", nombre: "Dani", fechaPrimeraAplicacion: fecha("2026-11-09T10:00:00-05:00") },
    { programId: programaA, emailNormalizado: "eli@retia.test", nombre: "Eli", fechaPrimeraAplicacion: fecha("2026-11-09T10:00:00-05:00") },
    { programId: programaB, emailNormalizado: "otro@retia.test", nombre: "Ajeno", fechaPrimeraAplicacion: fecha("2026-11-05T10:00:00-05:00") },
  ]).returning();
  const [s1, s2, s3, s4, s5, , sb] = await db.insert(submissions).values([
    // 23:30 de Bogotá del 5 es ya el 6 en UTC: el día de negocio sigue siendo el 5.
    { leadId: l1.id, sourceId: fuente.id, token: "s1", fechaEnvio: fecha("2026-11-05T23:30:00-05:00"), utmSource: "instagram", utmMedium: "paid_social" },
    // La misma persona otra vez: dos envíos, un solo correo.
    { leadId: l1.id, sourceId: fuente.id, token: "s2", fechaEnvio: fecha("2026-11-08T10:00:00-05:00"), utmSource: "instagram", utmMedium: "paid_social" },
    { leadId: l2.id, sourceId: fuente.id, token: "s3", fechaEnvio: fecha("2026-11-06T00:30:00-05:00"), utmSource: "IG  Cuenta Uno", utmMedium: "CPC" },
    // Origen orgánico por su UTM, pero su utm_id está en el árbol de pauta: es paid.
    { leadId: l3.id, sourceId: fuente.id, token: "s4", fechaEnvio: fecha("2026-11-09T10:00:00-05:00"), utmSource: "newsletter", utmMedium: "email", utmId: anuncio.idMeta },
    { leadId: l5.id, sourceId: fuente.id, token: "s5", esParcial: true, fechaEnvio: fecha("2026-11-09T11:00:00-05:00"), utmSource: "instagram", utmMedium: "cpc" },
    // Un parcial de s1 que después se completó (mismo formulario y token): no cuenta aparte.
    { leadId: l1.id, sourceId: fuente.id, token: "s1", esParcial: true, utmSource: "instagram", utmMedium: "paid_social" },
    { leadId: lb.id, sourceId: fuenteB.id, token: "sb", fechaEnvio: fecha("2026-11-05T10:00:00-05:00"), utmSource: "instagram", utmMedium: "cpc" },
  ]).returning();
  const [d1, d2, d3, d4, d5, db1] = await db.insert(deals).values([
    { programId: programaA, leadId: l1.id, submissionOrigenId: s1.id, cohortId: cohorte.id, ownerUserId: closerId, etapa: "ganado_parcial", valorVendidoUsd: "797" },
    { programId: programaA, leadId: l2.id, submissionOrigenId: s3.id, cohortId: cohorte.id, ownerUserId: closerId, etapa: "ganado_completo", cortesia: true, valorVendidoUsd: "0" },
    { programId: programaA, leadId: l3.id, submissionOrigenId: s4.id, cohortId: cohorte.id, ownerUserId: closerId, etapa: "cierre_perdido" },
    { programId: programaA, leadId: l4.id, ownerUserId: closerId, etapa: "ganado_parcial", valorVendidoUsd: "797", anuladoEn: new Date(), anuladoPor: gerenteId, motivoAnulacion: "prueba" },
    { programId: programaA, leadId: l5.id, etapa: "agendado" },
    { programId: programaB, leadId: lb.id, submissionOrigenId: sb.id, ownerUserId: closerId, etapa: "ganado_parcial", valorVendidoUsd: "1500" },
  ]).returning();
  Object.assign(ids, { d1: d1.id, d2: d2.id, d3: d3.id, d4: d4.id, d5: d5.id, db1: db1.id, s5: s5.id, s1: s1.id, s2: s2.id, s3: s3.id, s4: s4.id, l1: l1.id, anuncio: anuncio.id });
  // d1: vendido el 6, reversado el 7 (se anuló su abono) y vendido otra vez el 8: la venta cuenta el 8.
  await db.insert(dealEtapaHistorial).values([
    { dealId: d1.id, de: "agendado", a: "ganado_parcial", userId: closerId, fecha: fecha("2026-11-06T12:00:00-05:00") },
    { dealId: d1.id, de: "ganado_parcial", a: "agendado", userId: closerId, fecha: fecha("2026-11-07T12:00:00-05:00") },
    { dealId: d1.id, de: "agendado", a: "ganado_parcial", userId: closerId, fecha: fecha("2026-11-08T23:45:00-05:00") },
    { dealId: d2.id, de: "agendado", a: "ganado_completo", userId: closerId, fecha: fecha("2026-11-06T12:00:00-05:00") },
    { dealId: d4.id, de: "agendado", a: "ganado_parcial", userId: closerId, fecha: fecha("2026-11-06T12:00:00-05:00") },
    { dealId: db1.id, de: "agendado", a: "ganado_parcial", userId: closerId, fecha: fecha("2026-11-06T12:00:00-05:00") },
  ]);
  const llamada = (extra: Partial<typeof calls.$inferInsert>) => ({ programId: programaA, origen: "app", resultado: "agendada" as const, ...extra });
  const [c1, c2, c3, c4, c5] = await db.insert(calls).values([
    llamada({ dealId: d1.id, closerUserId: closerId, resultado: "show", fechaAgenda: fecha("2026-11-06T09:00:00-05:00"), fechaLlamada: fecha("2026-11-06T09:00:00-05:00"), createdAt: fecha("2026-11-05T23:50:00-05:00") }),
    llamada({ dealId: d1.id, closerUserId: closerId, anuladoEn: new Date(), anuladoPor: gerenteId, motivoAnulacion: "prueba", fechaAgenda: fecha("2026-11-06T10:00:00-05:00") }),
    llamada({ dealId: d4.id, closerUserId: closerId, fechaAgenda: fecha("2026-11-07T10:00:00-05:00") }),
    llamada({ dealId: d5.id, fechaAgenda: fecha("2026-11-10T10:00:00-05:00"), createdAt: fecha("2026-11-09T12:00:00-05:00") }),
    llamada({ fechaAgenda: fecha("2026-11-11T10:00:00-05:00"), createdAt: fecha("2026-11-10T12:00:00-05:00") }),
  ]).returning();
  Object.assign(ids, { c1: c1.id, c2: c2.id, c3: c3.id, c4: c4.id, c5: c5.id });
  const [a1, a2, a3, a4] = await abonoDePrueba(db, [
    { programId: programaA, dealId: d1.id, fecha: "2026-11-08", monto: "100.50", moneda: "USD", registradoPorUserId: closerId },
    { programId: programaA, dealId: d1.id, fecha: "2026-11-08", monto: "200000", moneda: "COP", registradoPorUserId: closerId },
    { programId: programaA, dealId: d1.id, fecha: "2026-11-08", monto: "50", moneda: "USD", registradoPorUserId: closerId, anuladoEn: new Date(), anuladoPor: gerenteId, motivoAnulacion: "prueba" },
    { programId: programaA, dealId: d4.id, fecha: "2026-11-08", monto: "30", moneda: "USD", registradoPorUserId: closerId },
    // El primer pago de d1 (2 de nov) es anterior a su entrada a Abonado: la venta se fecha por el pago.
    { programId: programaA, dealId: d1.id, fecha: "2026-11-02", monto: "10", moneda: "USD", registradoPorUserId: closerId },
    // Un pago anulado todavía más viejo no fecha nada.
    { programId: programaA, dealId: d1.id, fecha: "2026-10-01", monto: "5", moneda: "USD", registradoPorUserId: closerId, anuladoEn: new Date(), anuladoPor: gerenteId, motivoAnulacion: "prueba" },
  ]);
  Object.assign(ids, { a1: a1.id, a2: a2.id, a3: a3.id, a4: a4.id });
  const [g1, g2, g3] = await db.insert(gastoPauta).values([
    { programId: programaA, fecha: "2026-11-05", monto: "300000", moneda: "COP", origen: "manual", area: "paid" },
    { programId: programaA, fecha: "2026-11-05", monto: "999", moneda: "COP", origen: "manual", area: "organico" },
    { programId: programaA, fecha: "2026-11-06", monto: "12.5", moneda: "USD", origen: "manual", pautaObjetoId: anuncio.id },
    { programId: programaB, fecha: "2026-11-05", monto: "7", moneda: "USD", origen: "manual", area: "paid" },
  ]).returning();
  Object.assign(ids, { g1: g1.id, g2: g2.id, g3: g3.id });
});
afterAll(async () => cerrar());

const conexion = () => conexionDeLecturaPglite(db);

async function leer(consulta: string, opciones: { programas?: string[]; veEquipo?: boolean; limite?: number } = {}) {
  return (await consultarDatos(conexion(), {
    sql: consulta,
    programaIds: opciones.programas ?? [programaA],
    ...lectorDePrueba(opciones.veEquipo === false ? "paid_trafficker" : "gerente"),
    limite: opciones.limite ?? 1000,
  })).filas;
}

const dia = (valor: unknown) => (valor instanceof Date ? valor.toISOString() : String(valor)).slice(0, 10);

describe("el catálogo coincide con la base", () => {
  it.each(VISTAS_DE_LECTURA)("%s: mismas columnas en el catálogo y en la vista", async (vista) => {
    const filas = (await db.execute(sql`select column_name from information_schema.columns where table_schema = 'mcp_lectura' and table_name = ${vista}`)).rows as Array<{ column_name: string }>;
    expect(filas.map((f) => f.column_name).sort()).toEqual(Object.keys(CATALOGO_DE_VISTAS[vista as VistaDeLectura].columnas).sort());
  });

  it("no hay vistas ni tablas sueltas en el esquema fuera del catálogo y la tabla de alcance", async () => {
    const filas = (await db.execute(sql`select table_name from information_schema.tables where table_schema = 'mcp_lectura'`)).rows as Array<{ table_name: string }>;
    expect(filas.map((f) => f.table_name).sort()).toEqual([...VISTAS_DE_LECTURA, "alcance"].sort());
  });

  // 472: sin search_path fijo la función resuelve nombres según quien la llame (Security Advisor, lint 0011). Una función
  // nueva de la frontera del MCP sin él devolvería el aviso. Las 6 IMMUTABLE de abajo son la excepción aceptada: se expanden
  // en línea dentro de las vistas de crm_definicion y con SET dejan de hacerlo (las vistas del MCP tardan 2,3 veces más,
  // medido en producción el 7-dic); sus cuerpos solo usan nombres calificados y pg_catalog, que se resuelve primero.
  const SIN_SEARCH_PATH_ACEPTADAS = [
    "mcp_lectura.id_meta_limpio(t text)",
    "mcp_lectura.utm_normalizado(t text)",
    "mcp_lectura.utm_fuente(t text)",
    "mcp_lectura.utm_cuenta(source text)",
    "mcp_lectura.utm_canal(source text)",
    "mcp_lectura.utm_categoria(s text, m text, c text, ct text, tm text, i text)",
  ];
  const funcionesSinSearchPath = async (soloLasConConfig: boolean) => (await db.execute(sql`
    select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as firma
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('mcp_lectura', 'crm_definicion') and p.prokind = 'f'
      and (exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) c where c like 'search_path=%')) = ${soloLasConConfig}`)).rows as Array<{ firma: string }>;

  it("toda función de mcp_lectura y crm_definicion lleva search_path, salvo las aceptadas", async () => {
    const sin = (await funcionesSinSearchPath(false)).map((f) => f.firma).sort();
    expect(sin).toEqual([...SIN_SEARCH_PATH_ACEPTADAS].sort());
  });

  it("la lista de aceptadas no tiene funciones muertas (si una ya lleva search_path, sale de la lista)", async () => {
    const con = new Set((await funcionesSinSearchPath(true)).map((f) => f.firma));
    expect(SIN_SEARCH_PATH_ACEPTADAS.filter((f) => con.has(f))).toEqual([]);
  });
});

describe("la vista aplica las reglas de negocio (la paridad con lib/queries la prueba mcp-definicion-unica)", () => {
  it("envios: día de Bogotá (23:30 sigue siendo el 5) y área por árbol de pauta", async () => {
    const filas = await leer("select id_del_envio, dia, area, canal, cuenta, categoria from mcp_lectura.envios");
    const porId = Object.fromEntries(filas.map((f) => [f.id_del_envio, f]));
    expect(dia(porId[ids.s1].dia)).toBe("2026-11-05");
    expect(porId[ids.s4].area).toBe("paid");
    expect(porId[ids.s3].canal).toBe("instagram cuenta uno");
  });

  it("envios: expone `tipo`; un parcial que luego se completó no cuenta aparte y el parcial suelto lleva su día", async () => {
    const filas = await leer("select id_del_envio, tipo, dia from mcp_lectura.envios order by tipo, id_del_envio");
    expect(filas.filter((f) => f.tipo === "parcial").map((f) => f.id_del_envio)).toEqual([ids.s5]);
    expect(filas.filter((f) => f.tipo === "completo")).toHaveLength(4);
    expect(dia(filas.find((f) => f.id_del_envio === ids.s5)!.dia)).toBe("2026-11-09");
  });

  // Falla si envios pierde el utm_id (el anuncio que se cruza con gasto) o la hora del envío, o si agendas y ventas no dicen
  // de qué campaña, conjunto y anuncio vino el lead: sin ellas una venta no se ata a su anuncio por SQL.
  it("envios, agendas y ventas llevan el anuncio de origen", async () => {
    const [envio] = await leer(`select utm_id, enviado_en from mcp_lectura.envios where id_del_envio = '${ids.s4}'`);
    expect(envio.utm_id).toBe("999");
    expect(new Date(envio.enviado_en as string).toISOString()).toBe("2026-11-09T15:00:00.000Z");
    await db.update(submissions).set({ utmCampaign: "Campaña X", utmContent: "Conjunto X", utmTerm: "Anuncio X" }).where(sql`id = ${ids.s1}`);
    const origen = { campana: "Campaña X", utm_content: "Conjunto X", utm_term: "Anuncio X" };
    expect(await leer(`select campana, utm_content, utm_term from mcp_lectura.ventas where id_del_deal = '${ids.d1}'`)).toEqual([origen]);
    expect(await leer(`select campana, utm_content, utm_term from mcp_lectura.agendas where id_de_la_llamada = '${ids.c1}'`)).toEqual([origen]);
    await db.update(submissions).set({ utmCampaign: null, utmContent: null, utmTerm: null }).where(sql`id = ${ids.s1}`);
  });

  it("envios: dos envíos de un mismo correo cuentan una sola persona", async () => {
    const filas = await leer("select correo, count(*) as envios, count(*) filter (where es_primer_envio_del_correo) as personas from mcp_lectura.envios group by correo order by correo");
    expect(filas.find((f) => f.correo === "ana@retia.test")).toMatchObject({ envios: 2, personas: 1 });
  });

  it("agendas: sin llamada anulada ni de deal anulado, con origen y dueño", async () => {
    const filas = await leer("select id_de_la_llamada, dia, hora_minuto, area, canal, cuenta, dueno, cohorte_id, etapa, tiene_envio from mcp_lectura.agendas");
    expect(filas.map((f) => f.id_de_la_llamada)).not.toContain(ids.c2);
    expect(filas.map((f) => f.id_de_la_llamada)).not.toContain(ids.c3);
    const c1 = filas.find((f) => f.id_de_la_llamada === ids.c1)!;
    expect(dia(c1.dia)).toBe("2026-11-05");
    expect(filas.find((f) => f.id_de_la_llamada === ids.c4)).toMatchObject({ area: "sin_envio_origen", tiene_envio: "si".replace("si", "no") });
  });

  it("agendas y citas llevan su universo: Paid o todas las áreas", async () => {
    for (const vista of ["agendas", "citas"]) {
      const filas = await leer(`select id_de_la_llamada, universo_paid, area from mcp_lectura.${vista}`);
      for (const fila of filas) expect(fila.universo_paid).toBe(fila.area === "paid" ? "si" : "no");
      expect(filas.find((f) => f.id_de_la_llamada === ids.c1)).toMatchObject({ universo_paid: "si" });
      expect(filas.find((f) => f.id_de_la_llamada === ids.c4)).toMatchObject({ universo_paid: "no" });
    }
  });

  it("ventas: Abonado o Completo, sin cortesía, sin anulado; día de venta = primer pago vigente y día de etapa tras la reversa", async () => {
    const filas = await leer("select id_del_deal, dia, area, canal, cuenta, dueno, cohorte_id from mcp_lectura.ventas");
    expect(filas.map((f) => f.id_del_deal)).toEqual([ids.d1]);
    // ADR 0136: la venta se fecha por el primer pago vigente del concepto ticket; la etapa queda aparte.
    const [fecha] = await leer("select dia, dia_de_venta, dia_de_etapa from mcp_lectura.ventas");
    expect(dia(fecha.dia_de_etapa)).toBe("2026-11-08");
    expect(dia(fecha.dia_de_venta)).toBe("2026-11-02");
    expect(dia(fecha.dia)).toBe(dia(fecha.dia_de_venta));
  });

  it("abonos: sin anulados, moneda aparte y el abono de un deal anulado se ve marcado", async () => {
    const filas = await leer("select id_del_abono, dia, moneda, monto, dueno, cohorte_id, deal_vigente from mcp_lectura.abonos");
    expect(filas.map((f) => f.id_del_abono)).not.toContain(ids.a3);
    expect(filas.find((f) => f.id_del_abono === ids.a4)).toMatchObject({ deal_vigente: false });
  });

  it("gasto: solo Paid o colgado de un objeto, en su moneda y con su cuenta", async () => {
    const filas = await leer("select id_del_gasto, dia, moneda, monto, objeto_de_pauta, cuenta_meta from mcp_lectura.gasto");
    expect(new Set(filas.map((f) => f.id_del_gasto))).toEqual(new Set([ids.g1, ids.g3]));
  });

  it("leads y deals: únicos por correo, y el deal anulado no aparece", async () => {
    const personas = await leer("select correo, cuenta_como_lead, dia_primera_aplicacion from mcp_lectura.leads order by correo");
    expect(personas.map((p) => p.correo)).toEqual(["ana@retia.test", "beto@retia.test", "cami@retia.test", "dani@retia.test", "eli@retia.test"]);
    expect(dia(personas[0].dia_primera_aplicacion)).toBe("2026-11-05");
    const tratos = await leer("select id_del_deal from mcp_lectura.deals");
    expect(tratos.map((t) => t.id_del_deal)).not.toContain(ids.d4);
    expect(tratos).toHaveLength(4);
  });

  it("las gemelas SQL de canal y área dan lo mismo que lib/atribucion/canal-sql", async () => {
    const fuentes = [null, "", "  ", "IG Cuenta Uno", "fb", "ig   x  y", "{{campaign}}", "Instagram", "an Foo", "msg", "th mi cuenta", "google", " TikTok  Ads "];
    const medios = [null, "cpc", "paid_social", "Paid", "referido", "email", "{{x}}", ""];
    for (const s of fuentes) for (const m of medios) {
      const fuente = sql`${s}::text`;
      const medio = sql`${m}::text`;
      const [esperado] = (await db.execute(sql`select ${canalSql({ source: fuente, medium: medio })} as canal, ${cuentaSql({ source: fuente, medium: medio })} as cuenta, ${areaSql({ source: fuente, medium: medio })} as area`)).rows as Array<Record<string, string | null>>;
      const [vista] = (await db.execute(sql`select mcp_lectura.utm_canal(${s}::text) as canal, mcp_lectura.utm_cuenta(${s}::text) as cuenta, mcp_lectura.utm_area(${s}::text, ${m}::text, ${programaA}::uuid, null, null) as area`)).rows as Array<Record<string, string | null>>;
      expect(vista, `fuente=${s} medio=${m}`).toEqual(esperado);
    }
  });
});

describe("alcance", () => {
  it("un programa ajeno es invisible aunque el agente lo pida por nombre", async () => {
    const filas = await leer("select programa, count(*) as n from mcp_lectura.envios group by programa");
    expect(filas).toEqual([{ programa: "lectura-a", n: 5 }]);
    expect(await leer("select * from mcp_lectura.deals where programa = 'lectura-b'")).toEqual([]);
    expect(await leer("select * from mcp_lectura.gasto where programa = 'lectura-b'")).toEqual([]);
  });

  it("dos programas visibles se ven juntos, cada fila con su programa", async () => {
    const filas = await leer("select programa, count(*) as n from mcp_lectura.deals group by programa order by programa", { programas: [programaA, programaB] });
    expect(filas.map((f) => f.programa)).toEqual(["lectura-a", "lectura-b"]);
  });

  it("sin programas visibles no se ve nada", async () => {
    expect(await leer("select * from mcp_lectura.leads", { programas: [] })).toEqual([]);
  });

  it("quien no ve al equipo comercial recibe dueño y registrador nulos, y el resto igual", async () => {
    const [ventas] = await leer("select dueno, dueno_nombre, valor_vendido_usd from mcp_lectura.ventas", { veEquipo: false });
    expect(ventas).toEqual({ dueno: null, dueno_nombre: null, valor_vendido_usd: 797 });
    const abonosPauta = await leer("select registrado_por, registrado_por_nombre, dueno from mcp_lectura.abonos", { veEquipo: false });
    expect(abonosPauta.every((a) => a.registrado_por === null && a.registrado_por_nombre === null && a.dueno === null)).toBe(true);
    const [conEquipo] = await leer("select dueno_nombre from mcp_lectura.ventas", { veEquipo: true });
    expect(conEquipo.dueno_nombre).toBe("Nicolás");
  });

  it("un predicado del agente no se evalúa antes del alcance (security_barrier)", async () => {
    // Si la división se evaluara sobre las filas del otro programa antes de cruzar el alcance, fallaría con división por cero.
    const filas = await leer("select count(*) as n from mcp_lectura.gasto where 1 / (case when programa = 'lectura-b' then 0 else 1 end) = 1");
    expect(filas).toEqual([{ n: 2 }]);
  });
});

describe("la base rechaza lo que la validación previa no vio", () => {
  const acotado = (texto: string, limite = 10) => ejecutarAcotado(conexion(), { sql: texto, programaIds: [programaA], ...lectorDePrueba("gerente"), limite });

  it("sin acceso a las tablas de la app ni a la de alcance", async () => {
    await expect(acotado("select * from public.deals")).rejects.toMatchObject({ code: "42501" });
    await expect(acotado("select * from mcp_lectura.alcance")).rejects.toMatchObject({ code: "42501" });
    await expect(acotado("select * from public.users")).rejects.toMatchObject({ code: "42501" });
  });

  it("escrituras, DDL y ajustes de solo lectura fallan", async () => {
    await expect(acotado("with x as (insert into mcp_lectura.alcance values (1, gen_random_uuid(), true) returning 1) select * from x")).rejects.toBeTruthy();
    await expect(acotado("with x as (update public.deals set etapa = 'registrado' returning 1) select * from x")).rejects.toBeTruthy();
    await expect(acotado("select set_config('transaction_read_only', 'off', true)")).rejects.toMatchObject({ code: expect.stringMatching(/^2500[16]$/) });
  });

  it("el alcance no se puede fijar dos veces ni forjar desde el SQL del agente", async () => {
    await expect(acotado(`select mcp_lectura.fijar_alcance(array['${programaB}']::uuid[], null, array['acceso_total'])`)).rejects.toMatchObject({ code: "42501" });
    const pedido = acotado(`select count(*) from mcp_lectura.deals where programa = 'lectura-b'`);
    expect((await pedido).filas).toEqual([[0]]);
  });

  // Falla si un «)» de más saca la consulta del envoltorio y escapa del tope de filas o del de bytes.
  it("un paréntesis de más no saca la consulta de los topes", async () => {
    const escapes = [
      "select * from mcp_tablas.calls) as q) as c window w as (partition by c.id)), basura as (select * from (select * from (select 1",
      "select g from generate_series(1, 50) g) as q) as c window w as (partition by c.g)), basura as (select * from (select * from (select 1",
      "select g from generate_series(1, 50) g), otra as (select 1",
      "select g from generate_series(1, 50) g) select g from generate_series(1, 50) g --",
    ];
    for (const texto of escapes) {
      const resultado = await acotado(texto, 1).catch((error: unknown) => error);
      if (!(resultado instanceof Error)) expect((resultado as { filas: unknown[] }).filas.length, texto).toBeLessThanOrEqual(2);
    }
  });
});

describe("la causa de un rechazo de consultar_datos", () => {
  it("es la regla que falló o el SQLSTATE, y el código de la bitácora no copia el SQL de la persona", async () => {
    const casos: [string, string][] = [
      ["", "sql_vacio"],
      ["select 'MARCA-SQL-ana@ejemplo.com' as marca_sql; select 1", "sql_varias_consultas"],
      ["delete from mcp_lectura.deals where x = 'MARCA-SQL-ana@ejemplo.com'", "sql_escritura"],
      ["select 'MARCA-SQL-ana@ejemplo.com' from public.deals", "sql_esquema_ajeno"],
      ["select marca_sql_ana_ejemplo from mcp_lectura.ventas", "sql_42703"],
      ["select (select unnest(array[1, 2])) as marca_sql", "sql_21000"],
    ];
    for (const [consulta, causa] of casos) {
      const error = await consultarDatos(conexion(), { sql: consulta, programaIds: [programaA], ...lectorDePrueba("gerente") }).catch((e: unknown) => e);
      expect(error).toMatchObject({ causa });
      const { status, causa: guardada } = error as { status: number; causa?: string };
      expect(codigoDeFallaDeApp(status, guardada)).toBe(`APP_${status}:${causa}`);
      expect(codigoDeFallaDeApp(status, guardada)).not.toMatch(/marca|ana|ejemplo/i);
    }
  });
});

describe("el error de una columna o un valor inválido de consultar_datos", () => {
  // Falla si vuelve el texto crudo de Postgres en inglés, si el mensaje pierde la columna o el camino a definiciones_de_metricas,
  // o si deja de nombrar lo que sí existe (las vistas legibles, la columna parecida que sugiere la base).
  it.each([
    ["select marca_columna from mcp_lectura.ventas", "sql_42703", /«marca_columna»/],
    ["select 'abc'::int as marca", "sql_22P02", /no admite/],
    ["select 1 from nada", "sql_42P01", /«nada».*mcp_lectura\.ventas/],
    // Ticket 541: las dos causas que más repetían una vuelta traen lo que hace acertar al segundo intento.
    ["select etapas from mcp_lectura.ventas", "sql_42703", /¿Quisiste decir «ventas\.etapa»\?/],
    ["select lower(1) as marca", "sql_42883", /::text/],
  ])("sale en español para %s", async (consulta, causa, esperado) => {
    const error = await consultarDatos(conexion(), { sql: consulta, programaIds: [programaA], ...lectorDePrueba("gerente") }).catch((e: unknown) => e) as { message: string; causa?: string };
    expect(error.causa).toBe(causa);
    expect(error.message).toMatch(esperado);
    expect(error.message).toContain("definiciones_de_metricas");
    expect(error.message).not.toMatch(/does not exist|invalid input|La consulta no es válida/);
  });
});

describe("consultar_datos (herramienta)", () => {
  const sesion = (userId: string, rol: ContextoMcp["rol"]) => ({ user: { id: userId, email: `${rol}@retia.test`, name: rol, rol, operaComoCloser: false, closerId: null, alcanceLimitado: false } } as Session);
  const contexto = (userId: string, rol: ContextoMcp["rol"], conLectura = true): ContextoMcp => ({
    db, session: sesion(userId, rol), rol, tokenId: crypto.randomUUID(), escritura: false, conexionDeLectura: conLectura ? conexion() : null,
  });

  it("todo rol que conecta su IA la ve, y solo con conexión de lectura", () => {
    for (const rol of ROLES) expect(consultarDatosMcp.puede(contexto(closerId, rol)), rol).toBe(!["editor", "audiovisual"].includes(rol));
    expect(consultarDatosMcp.puede(contexto(gerenteId, "gerente", false))).toBe(false);
    expect(definicionesDeMetricasMcp.puede(contexto(gerenteId, "gerente", false))).toBe(true);
    expect(consultarDatosMcp.puede(contexto(closerId, null))).toBe(false);
  });

  it("devuelve filas, columnas, la fórmula en palabras y dice que no es una cifra del Hub", async () => {
    const pedido = consultarDatosMcp.entrada.parse({ sql: "select programa, count(*) as ventas from mcp_lectura.ventas group by programa", programa: "lectura-a" });
    const { estructurado, texto } = await ejecutarHerramienta(consultarDatosMcp, contexto(gerenteId, "gerente"), pedido);
    expect(estructurado.filas).toEqual([{ programa: "lectura-a", ventas: 1 }]);
    expect(estructurado.columnas).toEqual([{ nombre: "programa", tipo: "texto" }, { nombre: "ventas", tipo: "numero" }]);
    expect(estructurado.es_cifra_del_hub).toBe(false);
    expect(estructurado.como_se_calculo).toContain("Abonado o Completo");
    expect((estructurado.metricas_del_hub_relacionadas as Array<{ clave: string }>).map((m) => m.clave)).toContain("ventas");
    expect(texto).toContain("No es una cifra del Hub");
    expect(consultarDatosMcp.salida.safeParse(estructurado).success).toBe(true);
  });

  it("un paid trafficker solo ve su programa y no ve al equipo comercial", async () => {
    const todos = await ejecutarHerramienta(consultarDatosMcp, contexto(paidId, "paid_trafficker"), consultarDatosMcp.entrada.parse({ sql: "select programa, dueno from mcp_lectura.deals" }));
    expect(new Set((todos.estructurado.filas as Array<{ programa: string }>).map((f) => f.programa))).toEqual(new Set(["lectura-a"]));
    expect((todos.estructurado.filas as Array<{ dueno: string | null }>).every((f) => f.dueno === null)).toBe(true);
    await expect(ejecutarHerramienta(consultarDatosMcp, contexto(paidId, "paid_trafficker"), consultarDatosMcp.entrada.parse({ sql: "select 1", programa: "lectura-b" }))).rejects.toThrow("No existe ese programa");
  });

  it("el tope de filas marca truncado", async () => {
    const r = await ejecutarHerramienta(consultarDatosMcp, contexto(gerenteId, "gerente"), consultarDatosMcp.entrada.parse({ sql: "select id_del_envio from mcp_lectura.envios", limite: 2 }));
    expect(r.estructurado).toMatchObject({ truncado: true, truncado_por: "filas", limite: 2 });
    expect(r.estructurado.filas).toHaveLength(2);
  });

  // Falla si una fila enorme (raw, respuestas, repeat) llega entera a Node, o si el tope de bytes corta lo que cabe.
  it("el tope de bytes lo pone la base: lo que no cabe no llega y la respuesta dice por qué", async () => {
    const pedir = (consulta: string) => consultarDatos(conexion(), { sql: consulta, programaIds: [programaA], ...lectorDePrueba("gerente") });
    const grande = await pedir(`select repeat('x', ${BYTES_MAXIMOS + 1}) as grande`);
    expect(grande).toMatchObject({ filas: [], truncado: true, truncadoPor: "bytes" });
    expect(grande.columnas.map((c) => c.nombre)).toEqual(["grande"]);
    const parcial = await pedir(`select g, repeat('x', ${Math.floor(BYTES_MAXIMOS * 0.3)}) as relleno from generate_series(1, 10) g order by g`);
    expect(parcial.filas.map((f) => f.g)).toEqual([1, 2, 3]);
    expect(parcial.truncadoPor).toBe("bytes");
    const chica = await pedir("select 'x' as chica");
    expect(chica).toMatchObject({ filas: [{ chica: "x" }], truncado: false, truncadoPor: null });
    const vacia = await pedir("select 1 as n where false");
    expect(vacia).toMatchObject({ filas: [], truncado: false, truncadoPor: null });
  });

  // Falla si la respuesta que recibe el cliente (nombres de columna repetidos en cada fila, más el sobre JSON-RPC) pasa del tope que lee.
  it("el tope de bytes se mide sobre la respuesta final, no solo sobre el texto de las filas", async () => {
    const columna = "una_columna_con_un_nombre_largo_que_se_repite_en_cada_fila";
    const pedido = consultarDatosMcp.entrada.parse({ sql: `select g as ${columna}, repeat('x', 140) as ${columna}_relleno from generate_series(1, 1000) g order by g`, limite: 1000 });
    const { texto, estructurado } = await ejecutarHerramienta(consultarDatosMcp, contexto(gerenteId, "gerente"), pedido);
    const filas = estructurado.filas as unknown[];
    expect(filas.length).toBeGreaterThan(0);
    expect(filas.length).toBeLessThan(1000);
    expect(estructurado).toMatchObject({ truncado: true, truncado_por: "bytes" });
    const enviada = { jsonrpc: "2.0", id: crypto.randomUUID(), result: { content: [{ type: "text", text: texto }], structuredContent: estructurado } };
    expect(Buffer.byteLength(JSON.stringify(enviada), "utf8")).toBeLessThanOrEqual(BYTES_MAXIMOS);
  });

  it.each([
    ["INSERT", "insert into mcp_lectura.deals select 1", /INSERT/],
    ["set_config", "select set_config('role', 'postgres', true)", /set_config/],
    ["varias sentencias", "select 1; select 2", /una consulta por llamada/],
    ["tablas de la app", "select * from public.deals", /public/],
    ["una orden que no empieza leyendo", "show server_version", /SHOW/],
    ["una escritura dentro de un WITH", "with x as (insert into mcp_lectura.deals select 1 returning 1) select * from x", /INSERT/],
    ["una escritura en un WITH materializado", "with x as materialized (delete from mcp_lectura.deals returning 1) select * from x", /DELETE/],
    ["SELECT INTO tras un alias", "select 1 as show into copia", /INTO/],
    ["SELECT INTO tras un alias llamado as", "select 1. as as into copia", /INTO/],
    ["SELECT INTO tras una columna llamada as", "select d . as into copia from mcp_lectura.deals d", /INTO/],
    ["SELECT INTO tras un alias de espacio duro", "select 1 as \u00a0 into copia", /INTO/],
    ["FOR UPDATE", "select 1 as set from mcp_lectura.deals for update", /UPDATE/],
    ["otra sentencia tras un alias", "select 1 as set; set role postgres", /una consulta por llamada/],
    ["una función prohibida como alias", "select 1 as set_config", /set_config/],
    ["un paréntesis de más que escapa del envoltorio",
      "select * from mcp_tablas.calls) as q) as c window w as (partition by c.id)), basura as (select * from (select * from (select 1", /paréntesis/],
    ["un paréntesis de más", "select 1)", /paréntesis que no abrió/],
    ["un paréntesis sin cerrar", "select (1", /paréntesis que no cierra/],
  ])("rechaza %s con un mensaje útil", async (_nombre, consulta, mensaje) => {
    await expect(ejecutarHerramienta(consultarDatosMcp, contexto(gerenteId, "gerente"), consultarDatosMcp.entrada.parse({ sql: consulta }))).rejects.toThrow(mensaje);
  });

  it("una orden puede ser el nombre de una columna, después de AS o entre comillas", async () => {
    expect(await leer('select count(*) as show, 1 as call, 2 as /* aparte */ set, 3 as "comment" from mcp_lectura.citas where false order by "show"'))
      .toEqual([{ show: 0, call: 1, set: 2, comment: 3 }]);
  });

  it("un comentario al final no rompe el tope de filas ni deja pasar una segunda sentencia", async () => {
    const ok = await leer("select 1 as a -- comentario final");
    expect(ok).toEqual([{ a: 1 }]);
    await expect(leer("select 1 /* ; */ ; select 2")).rejects.toThrow(/una consulta por llamada/);
    expect(await leer("select ';' as texto")).toEqual([{ texto: ";" }]);
  });

  it("un paréntesis en una cadena, entre comillas, en un comentario o en un bloque $$ no cuenta", async () => {
    expect(await leer('select \')\' as a, 1 as ")", $$($$ as b /* ) */ -- )\n')).toEqual([{ a: ")", ")": 1, b: "(" }]);
  });

  // Falla si una columna de la persona con el nombre de la fila o de una columna del envoltorio cambia lo que mide el tope de bytes.
  it("ningún nombre de columna de la persona cambia el tope de bytes", async () => {
    const pedir = (alias: string) => consultarDatos(conexion(), {
      sql: `select repeat('x', ${BYTES_MAXIMOS + 1}) as grande, 1 as "${alias}"`, programaIds: [programaA], ...lectorDePrueba("gerente"),
    });
    expect(await pedir("c")).toMatchObject({ filas: [], truncadoPor: "bytes" });
    for (const alias of ["_mcp_bytes", "_mcp_cortado", "_mcp_fila"]) {
      const resultado = await pedir(alias).catch((error: unknown) => error);
      if (!(resultado instanceof Error)) expect(resultado, alias).toMatchObject({ filas: [], truncadoPor: "bytes" });
    }
  });

  it("un bloque $etiqueta$ con dígitos es una cadena", async () => {
    expect(await leer("select $q1$)$q1$ as a, $q1$($q1$ as b")).toEqual([{ a: ")", b: "(" }]);
  });

  // Falla si la respuesta dice «bytes» cuando las `limite` filas cupieron y solo la de sobra pasó del tope.
  it("la fila de sobra que no cabe es un corte por filas", async () => {
    const r = await consultarDatos(conexion(), {
      sql: `select g, case when g = 3 then repeat('x', ${BYTES_MAXIMOS}) else '' end as r from generate_series(1, 3) g order by g`,
      programaIds: [programaA], ...lectorDePrueba("gerente"), limite: 2,
    });
    expect(r.filas.map((f) => f.g)).toEqual([1, 2]);
    expect(r).toMatchObject({ truncado: true, truncadoPor: "filas" });
  });
});

describe("definiciones_de_metricas", () => {
  const contexto = (): ContextoMcp => ({ db, session: { user: { id: gerenteId, rol: "gerente" } } as Session, rol: "gerente", tokenId: "t", escritura: false, conexionDeLectura: conexion() });

  interface Metrica { clave: string; consultar_con: string | null; argumentos?: Record<string, unknown>[]; campo?: string }
  interface Vista { nombre: string; columnas?: unknown[]; metricas_del_hub: Metrica[] }
  const describir = async (pedido: Record<string, unknown>) => {
    const { estructurado } = await ejecutarHerramienta(definicionesDeMetricasMcp, contexto(), definicionesDeMetricasMcp.entrada.parse(pedido));
    expect(definicionesDeMetricasMcp.salida.safeParse(estructurado).success).toBe(true);
    return estructurado.vistas as Vista[];
  };

  it("sin vista entrega el índice, y con una vista sus columnas", async () => {
    const indice = await describir({});
    expect(indice.map((v) => v.nombre)).toEqual([...VISTAS_DE_LECTURA]);
    expect(indice.every((v) => v.columnas === undefined)).toBe(true);
    expect(indice.find((v) => v.nombre === "ventas")!.metricas_del_hub.map((m) => m.clave)).toContain("ventas");
    const [ventas] = await describir({ vista: "ventas" });
    expect(ventas.columnas).toHaveLength(Object.keys(CATALOGO_DE_VISTAS.ventas.columnas).length);
    // Falla si pedir una vista junto con una tabla deja de entregar las dos.
    const ambas = await ejecutarHerramienta(definicionesDeMetricasMcp, contexto(), definicionesDeMetricasMcp.entrada.parse({ vista: "abonos", tabla: "deals" }));
    expect((ambas.estructurado.vistas as Vista[]).map((vista) => vista.nombre)).toEqual(["abonos"]);
    expect((ambas.estructurado.tablas as Array<{ nombre: string }>).map((tabla) => tabla.nombre)).toEqual(["deals"]);
  });

  // Falla si definiciones explica Ventas «de pauta» cuando la cifra del Hub cuenta todas las áreas (capacidades ya no lo hace).
  it("explica cada métrica con el mismo universo que capacidades", async () => {
    const [ventas] = await describir({ vista: "ventas" });
    const metrica = ventas.metricas_del_hub.find((m) => m.clave === "ventas") as unknown as { que: string };
    expect(metrica.que).not.toMatch(/de personas de pauta/i);
  });

  // Falla si una métrica manda a una herramienta que no la responde, con argumentos que esa herramienta rechaza o que no abren
  // lista, o a una cifra distinta de la del Hub: el total de la lista de citas no es Confirmadas.
  it("cada métrica dice la herramienta que da su cifra del Hub, con argumentos que esa herramienta acepta", async () => {
    for (const clave of Object.keys(REGISTRO) as ClaveRegistrada[]) {
      const { herramienta: nombre, argumentos, nota } = comoSePide(clave);
      if (nombre === null) {
        expect(nota, clave).toBeTruthy();
        continue;
      }
      const herramienta = HERRAMIENTAS.find((candidata) => candidata.nombre === nombre);
      expect(herramienta, clave).toBeDefined();
      for (const juego of argumentos.length > 0 ? argumentos : [{}]) {
        const pedido = herramienta!.entrada.safeParse({ programa: "programa", periodo: "hoy", ...juego });
        expect(pedido.success, `${clave}: ${JSON.stringify(juego)}`).toBe(true);
        if (nombre === consultarMetricaMcp.nombre) {
          expect(combinacionDeFiltrosValida(pedido.data as FiltrosDeLista, { esAdmin: true }), `${clave}: ${JSON.stringify(juego)}`).toBe(true);
        }
      }
    }
    const metricas = (await Promise.all(VISTAS_DE_LECTURA.map((vista) => describir({ vista })))).flatMap((vistas) => vistas[0].metricas_del_hub);
    expect(metricas.find((m) => m.clave === "citas_confirmadas"))
      .toMatchObject({ consultar_con: "resumen_del_hub", argumentos: [], campo: "cifras.citas_confirmadas.valor" });
    expect(metricas.find((m) => m.clave === "recaudado")).toMatchObject({ consultar_con: "resumen_del_hub", campo: "cifras.recaudado.valor" });
  });

  // Falla si la ruta manda a alguien a una herramienta o lista que su rol no abre: el closer no tiene resumen_del_hub y pauta no
  // abre la lista de no asistió.
  it("la ruta de una métrica solo nombra lo que el rol de quien pregunta puede pedir", () => {
    const quien = (rol: ContextoMcp["rol"]) => {
      const contextoDelRol = { ...contexto(), rol, session: { user: { id: closerId, rol, operaComoCloser: false } } as Session };
      return { rol, herramientas: new Set(HERRAMIENTAS.filter((herramienta) => herramienta.puede(contextoDelRol)).map((herramienta) => herramienta.nombre)) };
    };
    expect(comoLoPide("ventas", quien("closer"))).toMatchObject({ herramienta: "mis_cifras", campo: "cifras.ventas.valor" });
    expect(comoLoPide("no_asistio", quien("paid_trafficker")).herramienta).toBeNull();
  });

  // Falla si el índice ofrece a alguien una tabla de la que su rol nunca lee una fila.
  it("el índice lista solo las tablas que el rol lee", async () => {
    const tablasDe = async (userId: string, rol: ContextoMcp["rol"]) => {
      const delRol = { ...contexto(), rol, session: { user: { id: userId, rol, operaComoCloser: false, alcanceLimitado: false } } as Session };
      const { estructurado } = await ejecutarHerramienta(definicionesDeMetricasMcp, delRol, definicionesDeMetricasMcp.entrada.parse({}));
      return (estructurado.tablas as Array<{ nombre: string }>).map((tabla) => tabla.nombre);
    };
    expect(await tablasDe(gerenteId, "gerente")).toEqual(expect.arrayContaining(["users", "deals", "deal_actividades"]));
    const dePauta = await tablasDe(paidId, "paid_trafficker");
    expect(dePauta).toEqual(expect.arrayContaining(["deals", "leads"]));
    expect(dePauta).not.toContain("users");
    expect(dePauta).not.toContain("deal_actividades");
  });

  // Falla si el índice ofrece a un rol una vista de la que nunca lee una fila (gasto al closer), o si pedir una vista que el
  // índice le ofrece le responde que no la lee.
  it("el índice lista solo las vistas que el rol lee, y cada una se puede pedir", async () => {
    const delRol = (userId: string, rol: ContextoMcp["rol"]) =>
      ({ ...contexto(), rol, session: { user: { id: userId, rol, operaComoCloser: false, alcanceLimitado: false } } as Session });
    const pedir = (ctx: ContextoMcp, pedido: Record<string, unknown>) =>
      ejecutarHerramienta(definicionesDeMetricasMcp, ctx, definicionesDeMetricasMcp.entrada.parse(pedido));
    for (const [userId, rol] of [[gerenteId, "gerente"], [closerId, "closer"], [paidId, "paid_trafficker"], [closerId, "customer_success"]] as const) {
      const ctx = delRol(userId, rol);
      const indice = ((await pedir(ctx, {})).estructurado.vistas as Vista[]).map((vista) => vista.nombre);
      for (const vista of indice) await expect(pedir(ctx, { vista }), `${rol}: ${vista}`).resolves.toBeTruthy();
      if (rol === "gerente") expect(indice).toEqual([...VISTAS_DE_LECTURA]);
      if (rol === "closer") expect(indice).not.toContain("gasto");
    }
    await expect(pedir(delRol(closerId, "closer"), { vista: "gasto" }))
      .rejects.toMatchObject({ status: 403, causa: "vista_por_rol", message: expect.stringContaining("Vistas que lees:") });
  });

  // Falla si el índice vuelve a ofrecer a un rol métricas que ninguna de sus herramientas responde (customer success no pide ninguna).
  it("el índice lista solo las métricas que el rol puede pedir", async () => {
    const metricasDe = async (userId: string, rol: ContextoMcp["rol"]) => {
      const delRol = { ...contexto(), rol, session: { user: { id: userId, rol, operaComoCloser: false, alcanceLimitado: false } } as Session };
      const { estructurado } = await ejecutarHerramienta(definicionesDeMetricasMcp, delRol, definicionesDeMetricasMcp.entrada.parse({}));
      return (estructurado.vistas as Vista[]).flatMap((vista) => vista.metricas_del_hub);
    };
    expect((await metricasDe(gerenteId, "gerente")).map((m) => m.clave)).toContain("ventas");
    expect((await metricasDe(closerId, "customer_success")).map((m) => m.clave)).not.toContain("ventas");
  });

  it("filtra por vista y dice si consultar_datos no está habilitada", async () => {
    const sinLectura = { ...contexto(), conexionDeLectura: null };
    const r = await ejecutarHerramienta(definicionesDeMetricasMcp, sinLectura, definicionesDeMetricasMcp.entrada.parse({ vista: "abonos" }));
    expect((r.estructurado.vistas as unknown[]).length).toBe(1);
    expect(r.estructurado.consultar_datos_disponible).toBe(false);
    expect(r.texto).toContain("no está habilitada");
  });
});
