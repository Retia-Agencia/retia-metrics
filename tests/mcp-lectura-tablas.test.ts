import type { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { alcanceDeDealsDeRol, dealVisiblePara } from "@/lib/auth/alcance-deals";
import { CAPACIDADES_DE_LECTURA } from "@/lib/auth/lectura";
import type { Rol } from "@/lib/auth/roles";
import { listarUsuarios } from "@/lib/catalogo/usuarios";
import { TABLAS_CLASIFICADAS } from "@/lib/crm/columnas";
import {
  calls, changeLog, creadores, deals, leads, miembrosPrograma, plataformasPago, plataformasPrograma, programs, recursos, users,
  usuariosProgramasAlcance,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { creadoresVisibles } from "@/lib/media/piezas";
import { estudiantesDe } from "@/lib/queries/estudiantes";
import { llamadasSueltasDelPrograma } from "@/lib/queries/inbox";
import { llamadasDelPrograma } from "@/lib/queries/llamadas";
import { consultarDatos } from "@/lib/queries/mcp-lectura/consultar";
import { sqlDeLasVistasDeTablas } from "@/lib/queries/mcp-lectura/tablas";
import { recursosVigentes } from "@/lib/queries/recursos";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { conexionDeLecturaPglite } from "./helpers/conexion-de-lectura-pglite";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { lectorDePrueba } from "./helpers/lector-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
const id: Record<string, string> = {};

// El archivo solo lee después de sembrar: una siembra para todos los tests.
beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  await vaciar();
  const [a, b] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "tablas-a", nombre: "Tablas A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "tablas-b", nombre: "Tablas B" },
  ]).returning();
  Object.assign(id, { A: a.id, B: b.id });
  const personas: Array<[string, Rol, string | null]> = [
    ["dev", "developer", null], ["gerente", "gerente", null], ["gerenteLim", "gerente", null], ["closerX", "closer", "Closer X"],
    ["closerY", "closer", "Closer Y"], ["closerB", "closer", "Closer B"], ["cs", "customer_success", null],
    ["paid", "paid_trafficker", null], ["media", "media", null], ["mediaLim", "media", null],
  ];
  const insertados = await db.insert(users).values(personas.map(([clave, rol, closerId]) => ({
    email: `${clave.toLowerCase()}@tablas.test`, nombre: clave, rol, closerId,
  }))).returning();
  personas.forEach(([clave], i) => { id[clave] = insertados[i].id; });
  await db.insert(miembrosPrograma).values([
    { userId: id.closerX, programId: id.A }, { userId: id.closerY, programId: id.A }, { userId: id.closerB, programId: id.B },
    { userId: id.cs, programId: id.A },
  ]);
  await db.insert(usuariosProgramasAlcance).values([{ userId: id.gerenteLim, programId: id.A }, { userId: id.mediaLim, programId: id.A }]);

  const [lX, lY, lSin, lV, lB] = await db.insert(leads).values([
    { programId: id.A, emailNormalizado: "x@tablas.test", nombre: "Persona X", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA },
    { programId: id.A, emailNormalizado: "y@tablas.test", nombre: "Persona Y", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA },
    { programId: id.A, emailNormalizado: "sin@tablas.test", nombre: "Persona sin dueño", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA },
    { programId: id.A, emailNormalizado: "v@tablas.test", nombre: "Persona vendida", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA },
    { programId: id.B, emailNormalizado: "b@tablas.test", nombre: "Persona B", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA },
  ]).returning();
  Object.assign(id, { lX: lX.id, lY: lY.id, lSin: lSin.id, lV: lV.id, lB: lB.id });
  const [dX, dY, dSin, dV, dB] = await db.insert(deals).values([
    { programId: id.A, leadId: lX.id, ownerUserId: id.closerX, etapa: "ganado_parcial", valorVendidoUsd: "100" },
    { programId: id.A, leadId: lY.id, ownerUserId: id.closerY, etapa: "agendado" },
    { programId: id.A, leadId: lSin.id, etapa: "agendado" },
    { programId: id.A, leadId: lV.id, ownerUserId: id.closerY, etapa: "ganado_parcial", valorVendidoUsd: "100" },
    { programId: id.B, leadId: lB.id, ownerUserId: id.closerB, etapa: "agendado" },
  ]).returning();
  Object.assign(id, { dX: dX.id, dY: dY.id, dSin: dSin.id, dV: dV.id, dB: dB.id });

  const semana = (dia: string) => new Date(`2026-11-${dia}T10:00:00-05:00`);
  const llamada = (extra: Partial<typeof calls.$inferInsert>) => ({ programId: id.A, origen: "app", resultado: "agendada" as const, ...extra });
  const [cX, cYconX, cY, cSin, cSuelta, cHoja, cB] = await db.insert(calls).values([
    llamada({ dealId: dX.id, closerUserId: id.closerX, fechaAgenda: semana("10") }),
    llamada({ dealId: dY.id, closerUserId: id.closerX, fechaAgenda: semana("11"), confirmacion: "confirmada", confirmacionEn: semana("09") }),
    llamada({ dealId: dY.id, closerUserId: id.closerY, fechaAgenda: semana("12") }),
    llamada({ dealId: dSin.id, fechaAgenda: semana("12") }),
    llamada({ origen: "calendly", fechaAgenda: semana("13") }),
    llamada({ origen: "sheets" }),
    llamada({ programId: id.B, dealId: dB.id, closerUserId: id.closerB }),
  ]).returning();
  Object.assign(id, { cX: cX.id, cYconX: cYconX.id, cY: cY.id, cSin: cSin.id, cSuelta: cSuelta.id, cHoja: cHoja.id, cB: cB.id });
  const [aX, aV] = await abonoDePrueba(db, [
    { programId: id.A, dealId: dX.id, fecha: "2026-11-08", monto: "10", moneda: "USD", registradoPorUserId: id.closerX },
    { programId: id.A, dealId: dV.id, fecha: "2026-11-08", monto: "10", moneda: "USD", registradoPorUserId: id.closerY },
  ]);
  Object.assign(id, { aX: aX.id, aV: aV.id });
  const [logX, logY, logUsuario] = await db.insert(changeLog).values([
    { tabla: "deals", registroId: dX.id, campo: "prueba" },
    { tabla: "deals", registroId: dY.id, campo: "prueba" },
    { tabla: "users", registroId: id.closerX, campo: "prueba" },
  ]).returning();
  Object.assign(id, { logX: logX.id, logY: logY.id, logUsuario: logUsuario.id });
  const [crA, crSin, crB] = await db.insert(creadores).values([
    { nombre: "Creador A", slug: "creador-a", programId: id.A },
    { nombre: "Creador sin programa", slug: "creador-sin" },
    { nombre: "Creador B", slug: "creador-b", programId: id.B },
  ]).returning();
  Object.assign(id, { crA: crA.id, crSin: crSin.id, crB: crB.id });
  const [rA, rSin, rB] = await db.insert(recursos).values([
    { programId: id.A, titulo: "Recurso A", url: "https://tablas.test/a" },
    { titulo: "Recurso global", url: "https://tablas.test/global" },
    { programId: id.B, titulo: "Recurso B", url: "https://tablas.test/b" },
  ]).returning();
  Object.assign(id, { rA: rA.id, rSin: rSin.id, rB: rB.id });
  const [pA, pB] = await db.insert(plataformasPago).values([{ nombre: "Pasarela A de prueba" }, { nombre: "Pasarela B de prueba" }]).returning();
  await db.insert(plataformasPrograma).values([{ plataformaId: pA.id, programId: id.A }, { plataformaId: pB.id, programId: id.B }]);
  Object.assign(id, { pA: pA.id, pB: pB.id });
});
afterAll(async () => cerrar());

const conexion = () => conexionDeLecturaPglite(db);
const cliente = () => (db as Db & { $client: PGlite }).$client;

interface Perfil { programas: string[]; persona: string; capacidades: ReturnType<typeof lectorDePrueba>["capacidades"] }
const perfil = (clave: string, rol: Rol, opciones: { alcanceLimitado?: boolean } = {}): Perfil =>
  ({ programas: [id.A], ...lectorDePrueba(rol, { persona: id[clave], ...opciones }) });

async function leer(quien: Perfil, consulta: string) {
  return (await consultarDatos(conexion(), { sql: consulta, programaIds: quien.programas, persona: quien.persona, capacidades: quien.capacidades, limite: 1000 })).filas;
}

/** Los ids de la siembra que `quien` ve en `vista`; lo que las migraciones o los helpers siembran aparte no cuenta. */
async function visibles(quien: Perfil, vista: string, claves: string[], columna = "id", donde = "") {
  const mias = new Map(claves.map((clave) => [id[clave], clave]));
  const filas = await leer(quien, `select ${columna} as id from ${vista} ${donde}`);
  return filas.map((fila) => mias.get(String(fila.id))).filter((clave): clave is string => clave !== undefined).sort();
}

const DEALS = ["dX", "dY", "dSin", "dV", "dB"];
const LLAMADAS = ["cX", "cYconX", "cY", "cSin", "cSuelta", "cHoja", "cB"];
const ABONOS = ["aX", "aV"];
const BITACORA = ["logX", "logY", "logUsuario"];
const PERSONAS = ["lX", "lY", "lSin", "lV", "lB"];
const EQUIPO = ["dev", "gerente", "gerenteLim", "closerX", "closerY", "closerB", "cs", "paid", "media", "mediaLim"];
const CREADORES = ["crA", "crSin", "crB"];
const RECURSOS = ["rA", "rSin", "rB"];
const PLATAFORMAS = ["pA", "pB"];
const ordenadas = (claves: string[]) => [...claves].sort();

describe("las vistas de mcp_tablas", () => {
  // Falla si la migración no es lo que genera el registro: una tabla o columna nueva sin regenerar, o un filtro editado a mano.
  it("son exactamente las que genera el registro", async () => {
    const definiciones = async (esquema: string) => (await db.execute(sql`
      select c.relname as vista, pg_get_viewdef(c.oid) as cuerpo, c.reloptions::text as opciones
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = ${esquema} and c.relkind = 'v' order by c.relname`)).rows;
    await cliente().exec(`create schema mcp_tablas_esperado;\n${sqlDeLasVistasDeTablas("mcp_tablas_esperado").join("\n")}`);
    try {
      expect(await definiciones("mcp_tablas")).toEqual(await definiciones("mcp_tablas_esperado"));
    } finally {
      await cliente().exec("drop schema mcp_tablas_esperado cascade");
    }
  });

  // Falla si una vista de lectura deja ver una columna secreta del registro, también al developer.
  it("ninguna vista de lectura expone una columna secreta", async () => {
    const secretas = new Set(TABLAS_CLASIFICADAS.flatMap((tabla) => tabla.columnas.filter((c) => c.clase === "secreta").map((c) => c.nombre)));
    const columnas = (await db.execute(sql`
      select table_schema || '.' || table_name || '.' || column_name as columna, column_name as nombre
      from information_schema.columns where table_schema in ('mcp_lectura', 'mcp_tablas')`)).rows as Array<{ columna: string; nombre: string }>;
    expect(columnas.filter((c) => secretas.has(c.nombre)).map((c) => c.columna)).toEqual([]);
  });

  // Falla si la app manda una capacidad que la base no guarda (la fila filtraría como si no la tuviera) o si la base acepta una inventada.
  it("el alcance guarda cada capacidad de la app y rechaza una desconocida", async () => {
    const columnas = (await db.execute(sql`
      select column_name from information_schema.columns
      where table_schema = 'mcp_lectura' and table_name = 'alcance' and data_type = 'boolean'`)).rows as Array<{ column_name: string }>;
    expect(columnas.map((c) => c.column_name).sort()).toEqual([...CAPACIDADES_DE_LECTURA].sort());
    await expect(conexion().transaccion((consultar) =>
      consultar("select mcp_lectura.fijar_alcance($1::uuid[], $2::uuid, $3::text[])", [[id.A], id.dev, ["acceso_total", "inventada"]])))
      .rejects.toMatchObject({ code: "22023" });
  });
});

describe("cada rol lee las filas de su pantalla", () => {
  // Falla si una regla deja ver una fila ajena (de otro closer, de otro programa, de un rol que no la abre) o esconde una propia.
  it.each([
    ["closer", () => perfil("closerX", "closer"), {
      "mcp_tablas.deals": ["dSin", "dX"], "mcp_tablas.calls": ["cSin", "cSuelta", "cX", "cYconX"], "mcp_tablas.abonos": ["aX"],
      "mcp_tablas.change_log": ["logX"], "mcp_tablas.leads": ["lSin", "lV", "lX", "lY"], "mcp_tablas.users": [], "mcp_tablas.creadores": [],
      "mcp_tablas.recursos": ["rA", "rSin"], "mcp_tablas.plataformas_pago": ["pA"],
    }],
    ["gerente", () => perfil("gerente", "gerente"), {
      "mcp_tablas.deals": ["dSin", "dV", "dX", "dY"], "mcp_tablas.calls": ["cHoja", "cSin", "cSuelta", "cX", "cY", "cYconX"],
      "mcp_tablas.abonos": ["aV", "aX"], "mcp_tablas.change_log": ["logX", "logY"], "mcp_tablas.users": ordenadas(EQUIPO),
      "mcp_tablas.creadores": ["crA", "crSin"], "mcp_tablas.plataformas_pago": ["pA", "pB"],
    }],
    ["developer", () => perfil("dev", "developer"), {
      "mcp_tablas.change_log": ["logUsuario", "logX", "logY"], "mcp_tablas.users": ordenadas(EQUIPO),
    }],
    ["customer success", () => perfil("cs", "customer_success"), {
      "mcp_tablas.deals": ["dV", "dX"], "mcp_tablas.calls": [], "mcp_tablas.abonos": ["aV", "aX"], "mcp_tablas.change_log": [],
      "mcp_tablas.leads": ["lSin", "lV", "lX", "lY"], "mcp_tablas.users": [], "mcp_tablas.plataformas_pago": ["pA"],
    }],
    ["pauta", () => perfil("paid", "paid_trafficker"), {
      "mcp_tablas.deals": ["dSin", "dV", "dX", "dY"], "mcp_tablas.calls": ["cHoja", "cSin", "cSuelta", "cX", "cY", "cYconX"],
      "mcp_tablas.change_log": [], "mcp_tablas.users": [], "mcp_tablas.creadores": [], "mcp_tablas.plataformas_pago": ["pA"],
    }],
    ["media", () => perfil("media", "media"), {
      "mcp_tablas.deals": [], "mcp_tablas.calls": [], "mcp_tablas.leads": [], "mcp_tablas.creadores": ["crA", "crSin"],
    }],
    ["media con alcance limitado", () => perfil("mediaLim", "media", { alcanceLimitado: true }), { "mcp_tablas.creadores": ["crA"] }],
  ] as const)("%s", async (_rol, quien, esperado) => {
    const claves: Record<string, string[]> = {
      "mcp_tablas.deals": DEALS, "mcp_tablas.calls": LLAMADAS, "mcp_tablas.abonos": ABONOS, "mcp_tablas.change_log": BITACORA,
      "mcp_tablas.leads": PERSONAS, "mcp_tablas.users": EQUIPO, "mcp_tablas.creadores": CREADORES, "mcp_tablas.recursos": RECURSOS,
      "mcp_tablas.plataformas_pago": PLATAFORMAS,
    };
    for (const [vista, ids] of Object.entries(esperado)) {
      expect(await visibles(quien(), vista, claves[vista]), vista).toEqual(ids);
    }
  });

  // Falla si las vistas de hechos dejan a un closer o a customer success leer una fila ajena, o si pauta pierde lo que leía.
  it("las vistas de hechos siguen las mismas reglas", async () => {
    const gerente = perfil("gerente", "gerente");
    const casos: Array<[string, string, string[], Record<string, string[] | "igual">]> = [
      ["mcp_lectura.deals", "id_del_deal", DEALS, { closerX: ["dSin", "dX"], cs: ["dV", "dX"], paid: "igual" }],
      ["mcp_lectura.agendas", "id_de_la_llamada", LLAMADAS, { closerX: ["cSin", "cSuelta", "cX", "cYconX"], cs: [], paid: "igual" }],
      ["mcp_lectura.citas", "id_de_la_llamada", LLAMADAS, { closerX: ["cSin", "cSuelta", "cX", "cYconX"], cs: [], paid: "igual" }],
      ["mcp_lectura.abonos", "id_del_abono", ABONOS, { closerX: ["aX"], cs: ["aV", "aX"], paid: "igual" }],
      ["mcp_lectura.leads", "id_del_lead", PERSONAS, { media: [], paid: "igual" }],
    ];
    const roles: Record<string, Rol> = { closerX: "closer", cs: "customer_success", paid: "paid_trafficker", media: "media" };
    for (const [vista, columna, claves, esperado] of casos) {
      const deGerencia = await visibles(gerente, vista, claves, columna);
      for (const [clave, permitidas] of Object.entries(esperado)) {
        const lee = await visibles(perfil(clave, roles[clave]), vista, claves, columna);
        expect(lee, `${clave} en ${vista}`).toEqual(permitidas === "igual" ? deGerencia : deGerencia.filter((c) => permitidas.includes(c)));
      }
    }
  });

  // Falla si pauta ve quién del equipo comercial es dueño, closer o registró algo en una tabla.
  it("pauta lee las tablas comerciales sin el equipo", async () => {
    const filas = await leer(perfil("paid", "paid_trafficker"), `
      select (select count(*) from mcp_tablas.deals where owner_user_id is not null)::int as duenos,
        (select count(*) from mcp_tablas.calls where closer_user_id is not null or calendly_host_email is not null)::int as closers,
        (select count(*) from mcp_tablas.abonos where registrado_por_user_id is not null or closer_id is not null)::int as registradores`);
    expect(filas).toEqual([{ duenos: 0, closers: 0, registradores: 0 }]);
    const [gerencia] = await leer(perfil("gerente", "gerente"), `select owner_user_id from mcp_tablas.deals where id = '${id.dX}'`);
    expect(gerencia.owner_user_id).toBe(id.closerX);
  });

  // Falla si el código vivo, que todavía llama a la firma de dos argumentos, deja de leer lo de antes o pasa a leer más.
  it("la firma vieja de fijar_alcance lee lo de pauta con el equipo y nada de gerencia", async () => {
    const r = await conexion().transaccion(async (consultar) => {
      await consultar("select mcp_lectura.fijar_alcance($1::uuid[], $2::boolean)", [[id.A], true]);
      return consultar(`select array(select id_del_deal::text from mcp_lectura.deals order by 1),
        (select count(*) from mcp_tablas.users)::int, (select count(*) from mcp_tablas.change_log)::int,
        (select count(*) from mcp_tablas.deals where owner_user_id is not null)::int`);
    });
    const dePauta = await leer(perfil("paid", "paid_trafficker"), "select id_del_deal::text as id from mcp_lectura.deals order by 1");
    expect(r.filas).toEqual([[dePauta.map((f) => f.id), 0, 0, 3]]);
  });
});

describe("paridad con las pantallas", () => {
  // Falla si las citas que un closer lee por SQL no son las de su pantalla Calls, más las sueltas del Inbox y las de deals sin dueño.
  it("un closer lista sus citas de la semana sin confirmar como en Calls", async () => {
    const closer = perfil("closerX", "closer");
    const enCalls = await llamadasDelPrograma(db, id.A, alcanceDeDealsDeRol("closer", id.closerX));
    const sueltas = await llamadasSueltasDelPrograma(db, id.A);
    const clave = new Map(LLAMADAS.map((c) => [id[c], c]));
    const deLaPantalla = new Set([...enCalls.map((f) => f.callId), ...sueltas.map((f) => f.callId), id.cSin].map((c) => clave.get(c)!));
    expect(await visibles(closer, "mcp_tablas.calls", LLAMADAS, "id", "where anulado_en is null")).toEqual(ordenadas([...deLaPantalla]));

    const semana = { desde: new Date("2026-11-09T00:00:00-05:00"), hasta: new Date("2026-11-16T00:00:00-05:00") };
    const sinConfirmar = enCalls.filter((f) => f.fechaAgenda && f.fechaAgenda >= semana.desde && f.fechaAgenda < semana.hasta && f.confirmacion !== "confirmada");
    const porSql = await visibles(closer, "mcp_tablas.calls", LLAMADAS, "id", `where anulado_en is null and deal_id is not null
      and fecha_agenda >= '${semana.desde.toISOString()}' and fecha_agenda < '${semana.hasta.toISOString()}'
      and confirmacion is distinct from 'confirmada' and (closer_user_id = '${id.closerX}' or deal_id in (select id from mcp_tablas.deals where owner_user_id = '${id.closerX}'))`);
    expect(porSql).toEqual(sinConfirmar.map((f) => clave.get(f.callId)!).sort());
    expect(porSql).toEqual(["cX"]);
  });

  // Falla si un closer lee por SQL un deal que Deals no le abre, o pierde uno que sí.
  it("los deals de un closer son los que Deals le abre", async () => {
    const alcance = alcanceDeDealsDeRol("closer", id.closerX);
    const todos = await db.select({ id: deals.id, owner: deals.ownerUserId, programa: deals.programId }).from(deals);
    const abre = todos.filter((d) => d.programa === id.A && dealVisiblePara(alcance, d.owner)).map((d) => DEALS.find((c) => id[c] === d.id)!);
    expect(await visibles(perfil("closerX", "closer"), "mcp_tablas.deals", DEALS)).toEqual(ordenadas(abre));
  });

  // Falla si customer success lee un deal que no es un student de su programa, o pierde uno.
  it("customer success lee los students de Students", async () => {
    const students = (await estudiantesDe(db, id.A)).map((e) => DEALS.find((c) => id[c] === e.dealId)!);
    expect(await visibles(perfil("cs", "customer_success"), "mcp_tablas.deals", DEALS, "id", "where anulado_en is null")).toEqual(ordenadas(students));
  });

  // Falla si un gerente limitado ve por SQL a alguien que Usuarios le esconde (un developer, alguien de otro programa) o al revés.
  it("un gerente con alcance limitado ve a quien le muestra Usuarios", async () => {
    const pantalla = (await listarUsuarios(db, { id: id.gerenteLim, rol: "gerente" })).map((u) => EQUIPO.find((c) => id[c] === u.id)!);
    expect(await visibles(perfil("gerenteLim", "gerente", { alcanceLimitado: true }), "mcp_tablas.users", EQUIPO)).toEqual(ordenadas(pantalla));
    expect(pantalla).not.toContain("dev");
  });

  // Falla si media con alcance limitado lee un creador que su pantalla no muestra, o un recurso global deja de verse.
  it("creadores y recursos como en Media y Recursos", async () => {
    const media = (await creadoresVisibles({ id: id.mediaLim, rol: "media" }, db)).map((c) => CREADORES.find((k) => id[k] === c.id)).filter(Boolean);
    expect(await visibles(perfil("mediaLim", "media", { alcanceLimitado: true }), "mcp_tablas.creadores", CREADORES)).toEqual(ordenadas(media as string[]));
    const enRecursos = (await recursosVigentes({ programIds: [id.A] }, db)).map((r) => RECURSOS.find((k) => id[k] === r.id)).filter(Boolean);
    expect(await visibles(perfil("closerX", "closer"), "mcp_tablas.recursos", RECURSOS)).toEqual(ordenadas(enRecursos as string[]));
  });
});
