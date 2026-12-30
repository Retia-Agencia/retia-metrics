import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { eq } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import * as schema from "@/lib/db/schema";
import { conexionDeUnPoolDePrueba, cadenaDeLecturaValida, type ConexionDeLectura } from "@/lib/db/mcp-lectura";
import { consultarDatos, ejecutarAcotado } from "@/lib/queries/mcp-lectura/consultar";
import { tablasConPrograma } from "@/lib/queries/mcp-lectura/tablas";
import { validarUrlLocal } from "../scripts/db-local-url";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { lectorDePrueba } from "./helpers/lector-de-prueba";

const GERENCIA = lectorDePrueba("gerente");
const FIJAR = "select mcp_lectura.fijar_alcance($1::uuid[], $2::uuid, $3::text[])";

/**
 * Tablas con programa que esta prueba no siembra en B: sus CHECK piden una forma (líneas y comisión, pasarela, Meta) que la
 * siembra de abajo no arma. Todas cruzan el alcance por su propio `program_id` o por el deal, el mismo molde que las sembradas;
 * las de deal las cubre la matriz de `tests/mcp-lectura-tablas.test.ts`.
 */
const SIN_SIEMBRA = new Set([
  "abonos", "devoluciones", "archivos", "deal_lineas", "compras_pasarela", "cierres_de_ventas_whatsapp", "reportes_whatsapp", "gasto_pauta",
  "plan_inversion", "pauta_objetos", "fotos_pauta", "proyecciones_roas", "referentes_sugeridos_tematicas",
]);

/** Los ids sembrados en B que solo puede ver quien alcanza B (los catálogos globales, como plataformas, no entran). */
const idsDeB = new Set<string>();

async function sembrarProgramaB(db: NodePgDatabase<typeof schema>, programaB: string, closer: string) {
  const fila = async <T extends { id: string }>(promesa: Promise<T[]>) => {
    const [creada] = await promesa;
    idsDeB.add(creada.id);
    return creada;
  };
  const [deal] = await db.select().from(schema.deals).where(eq(schema.deals.programId, programaB));
  idsDeB.add(deal.id);
  idsDeB.add(deal.leadId);
  const llamada = await fila(db.insert(schema.calls).values({ programId: programaB, dealId: deal.id, closerUserId: closer, origen: "app", fechaAgenda: new Date("2026-11-10T10:00:00-05:00") }).returning());
  await fila(db.insert(schema.transcripcionesLlamada).values({ callId: llamada.id, linkLeido: "https://pg.test/g", crudo: "texto", leidoEn: new Date() }).returning());
  await fila(db.insert(schema.notificacionesCalendly).values({ userId: closer, programId: programaB, dealId: deal.id, callId: llamada.id, tipo: "cita_nueva", claveEvento: "evento-b" }).returning());
  const fuente = await fila(db.insert(schema.sources).values({ programId: programaB, nombre: "Fuente B" }).returning());
  const sobre = await fila(db.insert(schema.sobresCrudos).values({ programId: programaB, sourceId: fuente.id, cuerpo: "{}" }).returning());
  await fila(db.insert(schema.entregasWebhook).values({ programId: programaB, sourceId: fuente.id, sobreId: sobre.id, codigoHttp: 200, motivo: "procesado" }).returning());
  await fila(db.insert(schema.submissions).values({ sourceId: fuente.id, leadId: deal.leadId, token: "envio-b" }).returning());
  await fila(db.insert(schema.leadContactos).values({ leadId: deal.leadId, programId: programaB, tipo: "telefono", valor: "+570000000009" }).returning());
  await fila(db.insert(schema.leadAnexos).values({ leadId: deal.leadId, programId: programaB, nota: "nota", creadoPor: closer }).returning());
  await fila(db.insert(schema.dealActividades).values({ dealId: deal.id, tipo: "nota", userId: closer, nota: "nota" }).returning());
  await fila(db.insert(schema.dealEtapaHistorial).values({ dealId: deal.id, a: "agendado" }).returning());
  await fila(db.insert(schema.reversiones).values({ dealId: deal.id, eventoTipo: "etapa", userId: closer }).returning());
  await fila(db.insert(schema.cuotasPactadas).values({ dealId: deal.id, numero: 1, monto: "10", fechaPactada: "2026-12-01" }).returning());
  await fila(db.insert(schema.changeLog).values({ tabla: "deals", registroId: deal.id, campo: "prueba" }).returning());
  const cohorte = await fila(db.insert(schema.cohorts).values({ programId: programaB, codigo: "B1" }).returning());
  await fila(db.insert(schema.skus).values({ programId: programaB, nombre: "SKU B", slug: "sku-b", cohortId: cohorte.id, codigo: "sku_b", precioListaUsd: "100" }).returning());
  await fila(db.insert(schema.objetivos).values({ cohortId: cohorte.id, metrica: "cupos", meta: "1" }).returning());
  const cuenta = await fila(db.insert(schema.cuentasPublicitarias).values({ idMeta: "act_b", programId: programaB, nombre: "Cuenta B", moneda: "USD", zonaHoraria: "America/Bogota" }).returning());
  await fila(db.insert(schema.cuadresPauta).values({ cuentaId: cuenta.id, fecha: "2026-11-01", gastoMeta: "1", gastoCrm: "1" }).returning());
  await fila(db.insert(schema.umbralesAlerta).values({ programId: programaB, metrica: "meta_mes", aceptable: "50" }).returning());
  await fila(db.insert(schema.integraciones).values({ programId: programaB, tipo: "dapta", secretos: {} }).returning());
  const push = await fila(db.insert(schema.pushes).values({ programId: programaB, nombre: "Push B", momento: "al_agendar" }).returning());
  await fila(db.insert(schema.pushPlantillas).values({ programId: programaB, pushId: push.id, version: 1, cuerpo: "Hola.", botones: [], wabaId: "1", nombreMeta: "push_b_v1" }).returning());
  await fila(db.insert(schema.recursos).values({ programId: programaB, titulo: "Recurso B", url: "https://pg.test/r" }).returning());
  const [plataforma] = await db.insert(schema.plataformasPago).values({ nombre: "Pasarela de B" }).returning();
  await fila(db.insert(schema.plataformasPrograma).values({ plataformaId: plataforma.id, programId: programaB }).returning());
  await fila(db.insert(schema.enlacesPago).values({ programId: programaB, plataformaId: plataforma.id, nombre: "Enlace B", monto: "10", url: "https://pg.test/pago" }).returning());
  const membresia = await fila(db.insert(schema.miembrosPrograma).values({ userId: closer, programId: programaB }).returning());
  await fila(db.insert(schema.miembrosProgramaCalendlyExtra).values({ membresiaId: membresia.id, programId: programaB, email: "extra@pg.test" }).returning());
  const creador = await fila(db.insert(schema.creadores).values({ nombre: "Creador B", slug: "creador-b", programId: programaB }).returning());
  const [tipo] = await db.insert(schema.tiposPieza).values({ nombre: "Tipo B", parteUtm: "tipo_b", clase: "se_edita" }).returning();
  const pieza = await fila(db.insert(schema.piezas).values({ creadorId: creador.id, programId: programaB, tipoId: tipo.id, nombre: "Pieza B", codigo: "pieza-b" }).returning());
  await fila(db.insert(schema.piezaRedes).values({ piezaId: pieza.id, red: "instagram" }).returning());
  const espacio = await fila(db.insert(schema.parrillaEspacios).values({ creadorId: creador.id }).returning());
  const norma = await fila(db.insert(schema.parrillaNormas).values({ creadorId: creador.id, desde: "2026-11-01" }).returning());
  await fila(db.insert(schema.reglasComision).values({ programId: programaB, userId: closer, vigenteDesde: "2026-11-01", porcentaje: "10" }).returning());
  const enNorma = { creadorId: creador.id, normaId: norma.id, espacioId: espacio.id };
  await fila(db.insert(schema.parrillaNormaEspacios).values({ ...enNorma, nombre: "Mañana", hora: "08:00" }).returning());
  await fila(db.insert(schema.parrillaNormaTipos).values({ ...enNorma, diaSemana: 1, tipoId: tipo.id }).returning());
  await fila(db.insert(schema.parrillaCambiosDeUnDia).values({ creadorId: creador.id, espacioId: espacio.id, fecha: "2026-12-25", nombre: "Mañana", hora: "08:00" }).returning());
  const grabacion = await fila(db.insert(schema.grabaciones).values({ creadorId: creador.id, fecha: "2026-11-10" }).returning());
  await fila(db.insert(schema.crudos).values({ grabacionId: grabacion.id, url: "https://pg.test/crudo", subidoPor: closer }).returning());
  await fila(db.insert(schema.capacidadesDeEdicion).values({ editorId: closer, creadorId: creador.id, videosPorDia: 1, diasQueEdita: [1], rigeDesde: "2026-11-10", creadaPor: closer }).returning());
  await fila(db.insert(schema.guiones).values({ creadorId: creador.id, titulo: "Guion B", texto: "x", origen: "cockpit", grabacionId: grabacion.id }).returning());
  const tematica = await fila(db.insert(schema.tematicas).values({ creadorId: creador.id, nombre: "Temática B", criteriosRelevancia: "x" }).returning());
  await fila(db.insert(schema.candidatos).values({ titulo: "Candidato B", estado: "nuevo", origen: "prueba", creadorId: creador.id }).returning());
  await fila(db.insert(schema.calificaciones).values({ titulo: "Calificación B", guion: "x", resultado: "x", creadorId: creador.id }).returning());
  await fila(db.insert(schema.descartes).values({ titulo: "Descarte B", origen: "prueba", tematicaId: tematica.id }).returning());
  await fila(db.insert(schema.guionesLimpios).values({ red: "instagram", externalId: "guion-b", texto: "x", modelo: "x", creadorId: creador.id }).returning());
  const coleccion = await fila(db.insert(schema.colecciones).values({ nombre: "Colección B", creadorId: creador.id }).returning());
  // Las tablas puente no tienen id propio: su fila se reconoce por la colección o la temática de B que nombra.
  await db.insert(schema.coleccionesVideos).values({ coleccionId: coleccion.id, red: "instagram", externalId: "video-b", url: "https://pg.test/v" });
  const [referente] = await db.insert(schema.referentes).values({ handle: "referente-b", red: "instagram" }).returning();
  await db.insert(schema.referentesTematicas).values({ referenteId: referente.id, tematicaId: tematica.id });
}

const url = process.env.DATABASE_URL_PRUEBA_POSTGRES;
// El escape por `SET ROLE` solo existe con un usuario de sesión real: PGlite corre como superusuario y no lo prueba.
// Sin un Postgres local explícito se omite; el servicio del CI lo ejecuta siempre.
const conPostgres = url ? describe : describe.skip;

conPostgres("mcp_lectura contra Postgres real: el agente no escapa de su rol ni de su alcance", () => {
  const nombreBase = `prueba_lectura_${randomUUID().replaceAll("-", "")}`;
  const clave = `prueba-${randomUUID()}`;
  let admin: Pool;
  let pooladmin: Pool;
  let poolLectura: Pool;
  let conexion: ConexionDeLectura;
  let programaA: string;
  let programaB: string;
  let creada = false;

  beforeAll(async () => {
    validarUrlLocal(url!);
    const urlBase = new URL(url!);
    urlBase.pathname = `/${nombreBase}`;
    validarUrlLocal(urlBase.toString());
    admin = new Pool({ connectionString: url!, max: 1 });
    await admin.query(`create database "${nombreBase}"`);
    creada = true;
    pooladmin = new Pool({ connectionString: urlBase.toString(), max: 2 });
    const dbAdmin = drizzle(pooladmin, { schema });
    await migrate(dbAdmin, { migrationsFolder: fileURLToPath(new URL("../drizzle", import.meta.url)) });
    // Lo que hace la sesión padre fuera de la migración: dar LOGIN y contraseña al rol (aquí, una de prueba).
    await admin.query(`alter role mcp_lectura_login login password '${clave}'`);
    const [a, b] = await dbAdmin.insert(schema.programs).values([
      { ...PROGRAMA_DE_PRUEBA, slug: "pg-a", nombre: "PG A" },
      { ...PROGRAMA_DE_PRUEBA, slug: "pg-b", nombre: "PG B" },
    ]).returning();
    programaA = a.id;
    programaB = b.id;
    const [closer] = await dbAdmin.insert(schema.users).values({ email: "closer@pg.test", nombre: "Closer", rol: "closer", closerId: "Closer" }).returning();
    for (const programa of [a, b]) {
      const [lead] = await dbAdmin.insert(schema.leads).values({ programId: programa.id, emailNormalizado: `${programa.slug}@pg.test`, nombre: programa.slug, fechaPrimeraAplicacion: new Date("2026-11-05T10:00:00-05:00") }).returning();
      await dbAdmin.insert(schema.deals).values({ programId: programa.id, leadId: lead.id, ownerUserId: closer.id, etapa: "agendado" });
    }
    await sembrarProgramaB(dbAdmin, b.id, closer.id);
    const urlLectura = new URL(urlBase.toString());
    urlLectura.username = "mcp_lectura_login";
    urlLectura.password = clave;
    expect(cadenaDeLecturaValida(urlLectura.toString())).toBe(true);
    poolLectura = new Pool({ connectionString: urlLectura.toString(), max: 2, statement_timeout: 5_000, query_timeout: 7_000 });
    conexion = conexionDeUnPoolDePrueba(poolLectura);
  }, 120_000);

  afterAll(async () => {
    try {
      await poolLectura?.end();
      await pooladmin?.end();
      if (creada) await admin.query(`drop database "${nombreBase}"`);
    } finally {
      // El rol es del clúster: queda como lo deja la migración, sin LOGIN ni contraseña.
      await admin?.query("alter role mcp_lectura_login nologin password null").catch(() => undefined);
      await admin?.end();
    }
  });

  const acotado = (texto: string, programaIds: string[] = [programaA], limite = 10) =>
    ejecutarAcotado(conexion, { sql: texto, programaIds, ...GERENCIA, limite });

  it("lee las vistas de su alcance y nada más", async () => {
    const r = await consultarDatos(conexion, { sql: "select programa, count(*) as n from mcp_lectura.deals group by programa", programaIds: [programaA], ...GERENCIA });
    expect(r.filas).toEqual([{ programa: "pg-a", n: 1 }]);
    const ambos = await consultarDatos(conexion, { sql: "select programa from mcp_lectura.deals order by programa", programaIds: [programaA, programaB], ...lectorDePrueba("paid_trafficker") });
    expect(ambos.filas.map((f) => f.programa)).toEqual(["pg-a", "pg-b"]);
  });

  // Falla si una vista llama algo que el rol de lectura no puede ejecutar (en PGlite todo corre como superusuario), si una
  // deja ver una fila de otro programa (también por un padre: tematica → creador, transcripción → llamada, bitácora → deal),
  // o si una tabla con programa queda sin fila sembrada en B sin decirlo en SIN_SIEMBRA.
  it("cada vista responde con el login de lectura y no deja ver nada de otro programa", async () => {
    const { rows: vistas } = await pooladmin.query<{ esquema: string; vista: string }>(`
      select table_schema as esquema, table_name as vista from information_schema.views
      where table_schema in ('mcp_lectura', 'mcp_tablas') order by 1, 2`);
    expect(vistas.length).toBeGreaterThan(80);
    const deB = `'${[programaB, ...idsDeB.values()].join("|")}'`;
    const contar = async (vista: string, programaIds: string[]) => {
      // Siempre un agregado: una fila aunque la vista esté vacía; una vista que falla lanza.
      const r = await consultarDatos(conexion, { sql: `select count(*) filter (where v::text ~ ${deB}) as de_b from ${vista} v`, programaIds, ...lectorDePrueba("developer") });
      expect(r.filas, vista).toHaveLength(1);
      return Number(r.filas[0].de_b);
    };
    for (const { esquema, vista } of vistas) {
      expect(await contar(`${esquema}.${vista}`, [programaA]), `${esquema}.${vista} con alcance A`).toBe(0);
    }
    expect([...SIN_SIEMBRA].filter((tabla) => !tablasConPrograma().includes(tabla))).toEqual([]);
    const conPrograma = tablasConPrograma().filter((tabla) => !SIN_SIEMBRA.has(tabla));
    const sinFilaDeB: string[] = [];
    for (const tabla of conPrograma) {
      if (await contar(`mcp_tablas.${tabla}`, [programaA, programaB]) === 0) sinFilaDeB.push(tabla);
    }
    expect(sinFilaDeB).toEqual([]);
  }, 60_000);

  it("el usuario de la sesión ES el rol de lectura: no hay a dónde subir", async () => {
    const r = await acotado("select current_user, session_user");
    expect(r.filas).toEqual([["mcp_lectura_login", "mcp_lectura_login"]]);
  });

  it("set_config('role', ...) y query_to_xml no recuperan el rol de la app", async () => {
    const intento = acotado("select query_to_xml('select * from public.deals', true, false, '') from (select set_config('role', 'postgres', true)) s");
    await expect(intento).rejects.toMatchObject({ code: "42501" });
    await expect(acotado("select set_config('session_authorization', 'postgres', true)")).rejects.toMatchObject({ code: "42501" });
  });

  it("SET ROLE y RESET ROLE no suben de privilegio ni con el control completo de la transacción", async () => {
    const dentro = async (sentencia: string) => conexion.transaccion(async (consultar) => {
      await consultar(FIJAR, [[programaA], GERENCIA.persona, GERENCIA.capacidades]);
      await consultar(sentencia);
      return consultar("select current_user");
    });
    await expect(dentro("set role postgres")).rejects.toMatchObject({ code: "42501" });
    await expect(dentro("set session authorization postgres")).rejects.toMatchObject({ code: "42501" });
    const reset = await dentro("reset role");
    expect(reset.filas).toEqual([["mcp_lectura_login"]]);
  });

  it("fijar_alcance no se puede llamar otra vez, ni antes de bajar a solo lectura ni después", async () => {
    await expect(acotado(`select mcp_lectura.fijar_alcance(array['${programaB}']::uuid[], null, array['acceso_total'])`)).rejects.toMatchObject({ code: "42501" });
    await expect(conexion.transaccion(async (consultar) => {
      await consultar(FIJAR, [[programaA], GERENCIA.persona, GERENCIA.capacidades]);
      await consultar(FIJAR, [[programaB], GERENCIA.persona, GERENCIA.capacidades]);
    })).rejects.toMatchObject({ code: "42501" });
    // Sin alcance fijado, las vistas no devuelven nada (el agente no puede llegar a las vistas sin pasar por fijar_alcance).
    const vacio = await conexion.transaccion((consultar) => consultar("select count(*)::int from mcp_lectura.deals"));
    expect(vacio.filas).toEqual([[0]]);
  });

  it("no toca las tablas de la app ni la del alcance", async () => {
    await expect(acotado("select * from public.deals")).rejects.toMatchObject({ code: "42501" });
    await expect(acotado("select * from public.users")).rejects.toMatchObject({ code: "42501" });
    await expect(acotado("select * from mcp_lectura.alcance")).rejects.toMatchObject({ code: "42501" });
    await expect(acotado("select * from pg_catalog.pg_authid")).rejects.toMatchObject({ code: "42501" });
    await expect(acotado("select pg_read_file('/etc/passwd')")).rejects.toMatchObject({ code: "42501" });
  });

  it("no escribe: INSERT, UPDATE, DDL y el cambio a lectura-escritura fallan", async () => {
    await expect(acotado("with x as (update public.deals set etapa = 'registrado' returning 1) select * from x")).rejects.toBeTruthy();
    await expect(acotado("with x as (insert into mcp_lectura.alcance values (1, gen_random_uuid(), true) returning 1) select * from x")).rejects.toBeTruthy();
    await expect(acotado("select set_config('transaction_read_only', 'off', true)")).rejects.toMatchObject({ code: expect.stringMatching(/^2500[16]$/) });
    await expect(conexion.transaccion(async (consultar) => {
      await consultar(FIJAR, [[programaA], GERENCIA.persona, GERENCIA.capacidades]);
      await consultar("set local transaction_read_only = on");
      await consultar("create table z (a int)");
    })).rejects.toMatchObject({ code: expect.stringMatching(/^(25006|42501)$/) });
  });

  it("el tope de tiempo corta una consulta lenta", async () => {
    const inicio = Date.now();
    await expect(acotado("select pg_sleep(30)")).rejects.toMatchObject({ code: "57014" });
    expect(Date.now() - inicio).toBeLessThan(10_000);
  }, 20_000);

  it("el tope de filas trae una de más, y un comentario final no lo rompe", async () => {
    const r = await acotado("select generate_series(1, 5000) -- fin", [programaA], 10);
    expect(r.filas).toHaveLength(11);
  });

  it("el alcance no sobrevive a la transacción ni se mezcla entre dos concurrentes", async () => {
    const [ra, rb] = await Promise.all([
      consultarDatos(conexion, { sql: "select programa, pg_sleep(0.3) is not null as ok from mcp_lectura.deals", programaIds: [programaA], ...GERENCIA }),
      consultarDatos(conexion, { sql: "select programa, pg_sleep(0.3) is not null as ok from mcp_lectura.deals", programaIds: [programaB], ...GERENCIA }),
    ]);
    expect(ra.filas.map((f) => f.programa)).toEqual(["pg-a"]);
    expect(rb.filas.map((f) => f.programa)).toEqual(["pg-b"]);
    const restos = await pooladmin.query("select count(*)::int as n from mcp_lectura.alcance");
    expect(restos.rows[0].n).toBe(0);
  });
});
