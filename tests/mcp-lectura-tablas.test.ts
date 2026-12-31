import type { PGlite } from "@electric-sql/pglite";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { alcanceDeDealsDeRol, dealVisiblePara } from "@/lib/auth/alcance-deals";
import { CAPACIDADES_DE_LECTURA } from "@/lib/auth/lectura";
import type { Rol } from "@/lib/auth/roles";
import { listarUsuarios } from "@/lib/catalogo/usuarios";
import { TABLAS_CLASIFICADAS } from "@/lib/crm/columnas";
import {
  abonos, archivos, calls, changeLog, creadores, dealActividades, deals, entregasWebhook, leadContactos, leads, miembrosPrograma, plataformasPago,
  plataformasPrograma, programs, recursos, reglasComision, sobresCrudos, sources, submissions, tiposPieza, transcripcionesLlamada, users, usuariosProgramasAlcance,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { creadoresVisibles } from "@/lib/media/piezas";
import { estudiantesDe } from "@/lib/queries/estudiantes";
import { llamadasSueltasDelPrograma } from "@/lib/queries/inbox";
import { llamadasDelPrograma } from "@/lib/queries/llamadas";
import { consultarDatos } from "@/lib/queries/mcp-lectura/consultar";
import { describirTabla, sqlDeLasVistasDeTablas } from "@/lib/queries/mcp-lectura/tablas";
import { sqlDeLasVistasDeHechos } from "@/lib/queries/mcp-lectura/vistas-de-hechos";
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
    ["paidCloser", "paid_trafficker", null],
  ];
  const insertados = await db.insert(users).values(personas.map(([clave, rol, closerId]) => ({
    email: `${clave.toLowerCase()}@tablas.test`, nombre: clave, rol, closerId,
  }))).returning();
  personas.forEach(([clave], i) => { id[clave] = insertados[i].id; });
  await db.insert(miembrosPrograma).values([
    { userId: id.closerX, programId: id.A }, { userId: id.closerY, programId: id.A }, { userId: id.closerB, programId: id.B },
    { userId: id.cs, programId: id.A },
  ]);
  const [rcX, rcY, rcB] = await db.insert(reglasComision).values([[id.A, id.closerX, "10"], [id.A, id.closerY, "20"], [id.B, id.closerB, "30"]].map(
    ([programId, userId, porcentaje]) => ({ programId, userId, porcentaje, vigenteDesde: "2026-01-01" }),
  )).returning();
  Object.assign(id, { rcX: rcX.id, rcY: rcY.id, rcB: rcB.id });
  await db.insert(usuariosProgramasAlcance).values([{ userId: id.gerenteLim, programId: id.A }, { userId: id.mediaLim, programId: id.A }]);

  const [lX, lY, lSin, lV, lB] = await db.insert(leads).values([
    { programId: id.A, emailNormalizado: "x@tablas.test", nombre: "Persona X", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, cedula: "DOC-PRUEBA-X" },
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
    llamada({ dealId: dSin.id, fechaAgenda: semana("12"), notas: "Nota del closer" }),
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
  const [arX, arV, arSuelto] = await db.insert(archivos).values([
    { programId: id.A, ruta: "tablas/x.pdf", tipoMime: "application/pdf", bytes: 1, subidoPorUserId: id.closerX },
    { programId: id.A, ruta: "tablas/v.pdf", tipoMime: "application/pdf", bytes: 1, subidoPorUserId: id.closerY },
    { programId: id.A, ruta: "tablas/suelto.pdf", tipoMime: "application/pdf", bytes: 1, subidoPorUserId: id.closerX },
  ]).returning();
  Object.assign(id, { arX: arX.id, arV: arV.id, arSuelto: arSuelto.id });
  await db.update(abonos).set({ comprobanteArchivoId: arX.id }).where(eq(abonos.id, aX.id));
  await db.update(abonos).set({ comprobanteArchivoId: arV.id }).where(eq(abonos.id, aV.id));
  const [tX, tY, tSuelta] = await db.insert(transcripcionesLlamada).values([cX, cY, cSuelta].map((c) => ({
    callId: c.id, linkLeido: "https://tablas.test/grabacion", crudo: "Transcripción de prueba", leidoEn: semana("14"),
  }))).returning();
  Object.assign(id, { tX: tX.id, tY: tY.id, tSuelta: tSuelta.id });
  const [lSinB] = await db.insert(leads).values(
    { programId: id.B, emailNormalizado: "sin-b@tablas.test", nombre: "Persona B sin dueño", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA },
  ).returning();
  const [dSinB] = await db.insert(deals).values({ programId: id.B, leadId: lSinB.id, etapa: "agendado" }).returning();
  // Un deal y su cita de quien opera como closer sin ver al equipo comercial (paid trafficker con la capacidad).
  const [lP] = await db.insert(leads).values(
    { programId: id.A, emailNormalizado: "p@tablas.test", nombre: "Persona de pauta", fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA },
  ).returning();
  const [dP] = await db.insert(deals).values({ programId: id.A, leadId: lP.id, ownerUserId: id.paidCloser, etapa: "agendado" }).returning();
  const [cP] = await db.insert(calls).values(llamada({ dealId: dP.id, closerUserId: id.paidCloser, notas: "Nota propia" })).returning();
  Object.assign(id, { dP: dP.id, cP: cP.id });
  const [acX, acY, acSin, acSinB] = await db.insert(dealActividades).values([
    { dealId: dX.id, tipo: "nota", userId: id.closerX, nota: "Actividad de X" },
    { dealId: dY.id, tipo: "nota", userId: id.closerY, nota: "Actividad de Y" },
    { dealId: dSin.id, tipo: "nota", userId: id.gerente, nota: "Actividad sin dueño" },
    { dealId: dSinB.id, tipo: "nota", userId: id.gerente, nota: "Actividad sin dueño en B" },
  ]).returning();
  Object.assign(id, { acX: acX.id, acY: acY.id, acSin: acSin.id, acSinB: acSinB.id });
  const [fuenteA, fuenteB] = await db.insert(sources).values([
    { programId: id.A, nombre: "Formulario A" }, { programId: id.B, nombre: "Formulario B" },
  ]).returning();
  const [sX, sB] = await db.insert(submissions).values([
    { sourceId: fuenteA.id, leadId: lX.id, token: "envio-x", respuestas: { pregunta: "respuesta de la persona" } },
    { sourceId: fuenteB.id, leadId: lB.id, token: "envio-b" },
  ]).returning();
  Object.assign(id, { sX: sX.id, sB: sB.id });
  const [soA, soB, soSin] = await db.insert(sobresCrudos).values([
    { programId: id.A, sourceId: fuenteA.id, cuerpo: "Cuerpo de prueba", error: "Error de prueba" },
    { programId: id.B, sourceId: fuenteB.id, cuerpo: "Cuerpo de prueba" },
    { origen: "fluxi", cuerpo: "Cuerpo de prueba" },
  ]).returning();
  const [enA, enB, enSin] = await db.insert(entregasWebhook).values([
    { programId: id.A, sourceId: fuenteA.id, sobreId: soA.id, codigoHttp: 200, motivo: "fallo_ingesta" },
    { programId: id.B, sourceId: fuenteB.id, sobreId: soB.id, codigoHttp: 200, motivo: "procesado" },
    { codigoHttp: 404, motivo: "fuente_no_encontrada" },
  ]).returning();
  Object.assign(id, { soA: soA.id, soB: soB.id, soSin: soSin.id, enA: enA.id, enB: enB.id, enSin: enSin.id });
  const [ctX, ctB] = await db.insert(leadContactos).values([
    { leadId: lX.id, programId: id.A, tipo: "telefono", valor: "+570000000001" },
    { leadId: lB.id, programId: id.B, tipo: "telefono", valor: "+570000000002" },
  ]).returning();
  Object.assign(id, { ctX: ctX.id, ctB: ctB.id });
  const [tp] = await db.insert(tiposPieza).values({ nombre: "Tipo de prueba", parteUtm: "tipo_de_prueba", clase: "se_edita" }).returning();
  id.tp = tp.id;
  const [logX, logY, logUsuario, logNota, logResultado, logNotaPropia, logLegado] = await db.insert(changeLog).values([
    { tabla: "deals", registroId: dX.id, campo: "prueba" },
    { tabla: "deals", registroId: dY.id, campo: "prueba" },
    { tabla: "users", registroId: id.closerX, campo: "prueba" },
    { tabla: "calls", registroId: cSin.id, campo: "notas", valorNuevo: "Nota del closer" },
    { tabla: "calls", registroId: cSin.id, campo: "resultado", valorNuevo: "realizada" },
    { tabla: "calls", registroId: id.cP, campo: "notas", valorNuevo: "Nota propia" },
    { tabla: "calls", registroId: cSin.id, campo: "closer_user_id", valorNuevo: "closer-de-antes" },
  ]).returning();
  Object.assign(id, { logX: logX.id, logY: logY.id, logUsuario: logUsuario.id, logNota: logNota.id, logResultado: logResultado.id, logNotaPropia: logNotaPropia.id, logLegado: logLegado.id });
  const [crA, crSin, crB] = await db.insert(creadores).values([
    { nombre: "Creador A", slug: "creador-a", programId: id.A },
    { nombre: "Creador sin programa", slug: "creador-sin" },
    { nombre: "Creador B", slug: "creador-b", programId: id.B },
  ]).returning();
  Object.assign(id, { crA: crA.id, crSin: crSin.id, crB: crB.id });
  const [rA, rSin, rB, rViejo] = await db.insert(recursos).values([
    { programId: id.A, titulo: "Recurso A", url: "https://tablas.test/a" },
    { titulo: "Recurso global", url: "https://tablas.test/global" },
    { programId: id.B, titulo: "Recurso B", url: "https://tablas.test/b" },
    { programId: id.A, titulo: "Recurso reemplazado", url: "https://tablas.test/viejo", vigente: false },
  ]).returning();
  Object.assign(id, { rA: rA.id, rSin: rSin.id, rB: rB.id, rViejo: rViejo.id });
  const [pA, pB] = await db.insert(plataformasPago).values([{ nombre: "Pasarela A de prueba" }, { nombre: "Pasarela B de prueba" }]).returning();
  await db.insert(plataformasPrograma).values([{ plataformaId: pA.id, programId: id.A }, { plataformaId: pB.id, programId: id.B }]);
  Object.assign(id, { pA: pA.id, pB: pB.id });
});
afterAll(async () => cerrar());

const conexion = () => conexionDeLecturaPglite(db);
const cliente = () => (db as Db & { $client: PGlite }).$client;

type Perfil = ReturnType<typeof lectorDePrueba> & { programas: string[] };
const perfil = (
  clave: string,
  rol: Rol,
  opciones: { alcanceLimitado?: boolean; operaComoCloser?: boolean; operaEn?: string[]; programas?: string[] } = {},
): Perfil => ({ programas: opciones.programas ?? [id.A], ...lectorDePrueba(rol, { persona: id[clave], ...opciones }) });

async function leer(quien: Perfil, consulta: string) {
  const { programas, ...lector } = quien;
  return (await consultarDatos(conexion(), { ...lector, sql: consulta, programaIds: programas, limite: 1000 })).filas;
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
const EQUIPO = ["dev", "gerente", "gerenteLim", "closerX", "closerY", "closerB", "cs", "paid", "media", "mediaLim", "paidCloser"];
const CREADORES = ["crA", "crSin", "crB"];
const RECURSOS = ["rA", "rSin", "rB", "rViejo"];
const COMPROBANTES = ["arX", "arV", "arSuelto"];
const TRANSCRIPCIONES = ["tX", "tY", "tSuelta"];
const ACTIVIDADES = ["acX", "acY"];
const ENVIOS = ["sX", "sB"];
const CONTACTOS = ["ctX", "ctB"];
const TIPOS = ["tp"];
const PLATAFORMAS = ["pA", "pB"];
const SOBRES = ["soA", "soB", "soSin"];
const ENTREGAS = ["enA", "enB", "enSin"];
const ordenadas = (claves: string[]) => [...claves].sort();

describe("las vistas de mcp_tablas", () => {
  // Falla si la migración no es lo que generan el registro y las funciones de filtro: una tabla o columna nueva sin
  // regenerar, o un filtro (de tabla o de hecho) editado a mano.
  it.each([
    ["mcp_tablas", () => sqlDeLasVistasDeTablas("esperado")],
    ["mcp_lectura", () => sqlDeLasVistasDeHechos("esperado")],
  ] as const)("%s es exactamente lo que se genera", async (esquema, generar) => {
    const definiciones = async (nombre: string) => (await db.execute(sql`
      select c.relname as vista, pg_get_viewdef(c.oid) as cuerpo, c.reloptions::text as opciones
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = ${nombre} and c.relkind = 'v' order by c.relname`)).rows;
    await cliente().exec(`create schema esperado;\n${generar().join("\n")}`);
    try {
      expect(await definiciones(esquema)).toEqual(await definiciones("esperado"));
    } finally {
      await cliente().exec("drop schema esperado cascade");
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
      "mcp_tablas.recursos": ["rA", "rSin", "rViejo"], "mcp_tablas.plataformas_pago": ["pA"], "mcp_tablas.archivos": ["arX"],
      "mcp_tablas.transcripciones_llamada": ["tX"], "mcp_tablas.deal_actividades": ["acX"], "mcp_tablas.submissions": ["sX"],
      "mcp_tablas.lead_contactos": ["ctX"], "mcp_tablas.tipos_pieza": [],
    }],
    ["otro closer", () => perfil("closerY", "closer"), {
      "mcp_tablas.archivos": ["arV"], "mcp_tablas.transcripciones_llamada": ["tY"], "mcp_tablas.deal_actividades": ["acY"],
    }],
    ["gerente", () => perfil("gerente", "gerente"), {
      "mcp_tablas.deals": ["dSin", "dV", "dX", "dY"], "mcp_tablas.calls": ["cHoja", "cSin", "cSuelta", "cX", "cY", "cYconX"],
      "mcp_tablas.abonos": ["aV", "aX"], "mcp_tablas.change_log": ["logX", "logY"], "mcp_tablas.users": ordenadas(EQUIPO),
      "mcp_tablas.creadores": ["crA", "crSin"], "mcp_tablas.plataformas_pago": ["pA", "pB"], "mcp_tablas.archivos": ["arV", "arX"],
      "mcp_tablas.transcripciones_llamada": ["tSuelta", "tX", "tY"], "mcp_tablas.deal_actividades": ["acX", "acY"],
      "mcp_tablas.submissions": ["sX"], "mcp_tablas.lead_contactos": ["ctX"], "mcp_tablas.tipos_pieza": ["tp"],
      "mcp_tablas.entregas_webhook": ["enA", "enSin"], "mcp_tablas.sobres_crudos": ["soA", "soSin"],
    }],
    ["gerente con alcance limitado", () => perfil("gerenteLim", "gerente", { alcanceLimitado: true }), {
      "mcp_tablas.entregas_webhook": [], "mcp_tablas.sobres_crudos": [],
    }],
    ["developer", () => perfil("dev", "developer"), {
      "mcp_tablas.change_log": ["logUsuario", "logX", "logY"], "mcp_tablas.users": ordenadas(EQUIPO),
      "mcp_tablas.entregas_webhook": ["enA", "enSin"], "mcp_tablas.sobres_crudos": ["soA", "soSin"],
    }],
    ["customer success", () => perfil("cs", "customer_success"), {
      "mcp_tablas.deals": ["dV", "dX"], "mcp_tablas.calls": [], "mcp_tablas.abonos": ["aV", "aX"], "mcp_tablas.change_log": [],
      "mcp_tablas.leads": ["lSin", "lV", "lX", "lY"], "mcp_tablas.users": [], "mcp_tablas.plataformas_pago": ["pA"],
      "mcp_tablas.archivos": ["arV", "arX"], "mcp_tablas.transcripciones_llamada": [], "mcp_tablas.deal_actividades": [],
      "mcp_tablas.submissions": ["sX"], "mcp_tablas.lead_contactos": ["ctX"],
    }],
    ["pauta", () => perfil("paid", "paid_trafficker"), {
      "mcp_tablas.deals": ["dSin", "dV", "dX", "dY"], "mcp_tablas.calls": ["cHoja", "cSin", "cSuelta", "cX", "cY", "cYconX"],
      "mcp_tablas.change_log": [], "mcp_tablas.users": [], "mcp_tablas.creadores": [], "mcp_tablas.plataformas_pago": ["pA"],
      "mcp_tablas.archivos": [], "mcp_tablas.transcripciones_llamada": [], "mcp_tablas.deal_actividades": [],
      "mcp_tablas.submissions": ["sX"], "mcp_tablas.lead_contactos": ["ctX"], "mcp_tablas.tipos_pieza": [],
      "mcp_tablas.entregas_webhook": [], "mcp_tablas.sobres_crudos": [],
    }],
    // Los deals y citas de todos, como sus pantallas, y nada de equipo, comisiones, recursos ni pauta (ADR 0167).
    ["consulta", () => perfil("paid", "consulta"), {
      "mcp_tablas.deals": ["dSin", "dV", "dX", "dY"], "mcp_tablas.calls": ["cHoja", "cSin", "cSuelta", "cX", "cY", "cYconX"],
      "mcp_tablas.abonos": ["aV", "aX"], "mcp_tablas.leads": ["lSin", "lV", "lX", "lY"], "mcp_tablas.submissions": ["sX"],
      "mcp_tablas.archivos": [], "mcp_tablas.users": [], "mcp_tablas.creadores": [], "mcp_tablas.recursos": [], "mcp_tablas.tipos_pieza": [],
      "mcp_tablas.entregas_webhook": [], "mcp_tablas.sobres_crudos": [],
    }],
    ["media", () => perfil("media", "media"), {
      "mcp_tablas.deals": [], "mcp_tablas.calls": [], "mcp_tablas.leads": [], "mcp_tablas.creadores": ["crA", "crSin"],
      "mcp_tablas.archivos": [], "mcp_tablas.submissions": [], "mcp_tablas.tipos_pieza": ["tp"],
    }],
    ["media con alcance limitado", () => perfil("mediaLim", "media", { alcanceLimitado: true }), {
      "mcp_tablas.creadores": ["crA"], "mcp_tablas.tipos_pieza": ["tp"],
    }],
  ] as const)("%s", async (_rol, quien, esperado) => {
    const claves: Record<string, string[]> = {
      "mcp_tablas.deals": DEALS, "mcp_tablas.calls": LLAMADAS, "mcp_tablas.abonos": ABONOS, "mcp_tablas.change_log": BITACORA,
      "mcp_tablas.leads": PERSONAS, "mcp_tablas.users": EQUIPO, "mcp_tablas.creadores": CREADORES, "mcp_tablas.recursos": RECURSOS,
      "mcp_tablas.plataformas_pago": PLATAFORMAS, "mcp_tablas.archivos": COMPROBANTES, "mcp_tablas.transcripciones_llamada": TRANSCRIPCIONES,
      "mcp_tablas.deal_actividades": ACTIVIDADES, "mcp_tablas.submissions": ENVIOS, "mcp_tablas.lead_contactos": CONTACTOS,
      "mcp_tablas.tipos_pieza": TIPOS, "mcp_tablas.sobres_crudos": SOBRES, "mcp_tablas.entregas_webhook": ENTREGAS,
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

  // Falla si pauta o customer success leen lo que escribió el equipo comercial (notas, transcripciones), si pierden lo que la
  // persona respondió en el formulario, o si un closer lee lo que solo muestra la ficha del programa (comisión, plantilla).
  it("cada columna llega a quien la muestra su pantalla", async () => {
    const pauta = perfil("paid", "paid_trafficker");
    const gerente = perfil("gerente", "gerente");
    const closer = perfil("closerX", "closer");
    const nota = `select notas from mcp_tablas.calls where id = '${id.cSin}'`;
    expect(await leer(pauta, nota)).toEqual([{ notas: null }]);
    expect(await leer(gerente, nota)).toEqual([{ notas: "Nota del closer" }]);
    const [envio] = await leer(pauta, `select respuestas from mcp_tablas.submissions where id = '${id.sX}'`);
    expect(envio.respuestas).not.toBeNull();
    const [transcripcion] = await leer(gerente, `select crudo from mcp_tablas.transcripciones_llamada where id = '${id.tX}'`);
    expect(transcripcion.crudo).toBe("Transcripción de prueba");
    const sku = "select nombre, precio_lista_usd, paga_comision from mcp_tablas.skus";
    const deCloser = await leer(closer, sku);
    expect(deCloser.length).toBeGreaterThan(0);
    expect(deCloser.every((f) => f.nombre !== null && f.precio_lista_usd !== null && f.paga_comision === null)).toBe(true);
    expect((await leer(gerente, sku)).some((f) => f.paga_comision !== null)).toBe(true);
    const plantilla = `select plantilla_lead is not null as tiene from mcp_tablas.programs where id = '${id.A}'`;
    expect(await leer(closer, plantilla)).toEqual([{ tiene: false }]);
    expect(await leer(gerente, plantilla)).toEqual([{ tiene: true }]);
    expect(await leer(pauta, plantilla)).toEqual([{ tiene: true }]);
  });

  // Falla si una tabla nombrada entre comillas dobles no cuenta como usada (la respuesta no diría su vigencia).
  it("una tabla entre comillas cuenta como usada", async () => {
    const r = await consultarDatos(conexion(), { sql: 'select count(*) from "mcp_tablas"."deals"', programaIds: [id.A], ...lectorDePrueba("gerente") });
    expect(r.tablas).toEqual(["deals"]);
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

  // Falla si quien opera solo por «Opera como closer» lee la operación de un programa de su alcance donde no opera.
  it("«Opera como closer» abre la operación solo donde opera", async () => {
    const claves = [...ACTIVIDADES, "acSin", "acSinB"];
    const operaEnA = perfil("paid", "paid_trafficker", { operaComoCloser: true, operaEn: [id.A], programas: [id.A, id.B] });
    expect(await visibles(operaEnA, "mcp_tablas.deal_actividades", claves)).toEqual(["acSin"]);
    const operaEnAmbos = perfil("paid", "paid_trafficker", { operaComoCloser: true, operaEn: [id.A, id.B], programas: [id.A, id.B] });
    expect(await visibles(operaEnAmbos, "mcp_tablas.deal_actividades", claves)).toEqual(["acSin", "acSinB"]);
  });

  // Falla si pauta lee la comisión, que la ficha del programa solo muestra a quien ve al equipo comercial.
  it("la comisión llega solo a quien ve al equipo en la ficha del programa", async () => {
    const sku = "select paga_comision from mcp_tablas.skus";
    const dePauta = await leer(perfil("paid", "paid_trafficker"), sku);
    expect(dePauta.length).toBeGreaterThan(0);
    expect(dePauta.every((f) => f.paga_comision === null)).toBe(true);
    expect((await leer(perfil("gerente", "gerente"), sku)).some((f) => f.paga_comision !== null)).toBe(true);
  });

  // Falla si un closer lee lo que gana otro, o si pauta, media, customer success o consulta leen lo que gana el equipo comercial.
  it("cada closer lee solo su regla de comisión, y gerencia las del programa", async () => {
    const reglas = (quien: Perfil) => visibles(quien, "mcp_tablas.reglas_comision", ["rcX", "rcY", "rcB"]);
    expect(await reglas(perfil("gerente", "gerente"))).toEqual(["rcX", "rcY"]);
    expect(await reglas(perfil("closerX", "closer"))).toEqual(["rcX"]);
    expect(await leer(perfil("closerX", "closer"), "select porcentaje from mcp_tablas.reglas_comision")).toEqual([{ porcentaje: 10 }]);
    for (const [clave, rol] of [["paid", "paid_trafficker"], ["media", "media"], ["cs", "customer_success"], ["paid", "consulta"]] as const) {
      expect(await reglas(perfil(clave, rol)), rol).toEqual([]);
    }
  });

  // Falla si alguien que no abre la ficha del lead en ese programa, o el rol `consulta`, lee su documento de identidad o lo
  // confirma filtrando por él.
  it("la cédula llega solo a quien abre la ficha del lead y no solo consulta", async () => {
    const cedula = `select cedula from mcp_tablas.leads where id = '${id.lX}'`;
    expect(await leer(perfil("paid", "paid_trafficker"), cedula)).toEqual([{ cedula: null }]);
    expect(await leer(perfil("paidCloser", "paid_trafficker", { operaComoCloser: true, operaEn: [id.B] }), cedula)).toEqual([{ cedula: null }]);
    expect(await leer(perfil("paid", "consulta"), cedula)).toEqual([{ cedula: null }]);
    expect(await leer(perfil("paid", "consulta"), "select id from mcp_tablas.leads where cedula = 'DOC-PRUEBA-X'")).toEqual([]);
    for (const quien of [perfil("gerente", "gerente"), perfil("closerX", "closer"), perfil("cs", "customer_success"),
      perfil("paidCloser", "paid_trafficker", { operaComoCloser: true, operaEn: [id.A] })]) {
      expect(await leer(quien, cedula)).toEqual([{ cedula: "DOC-PRUEBA-X" }]);
    }
  });

  // Falla si la gerencia lee lo que la persona respondió en un envío crudo, que Salud no muestra, o pierde el error que sí muestra.
  it("de un envío crudo la gerencia lee el error y nunca el cuerpo", async () => {
    const sobre = `select error, cuerpo from mcp_tablas.sobres_crudos where id = '${id.soA}'`;
    expect(await leer(perfil("gerente", "gerente"), sobre)).toEqual([{ error: "Error de prueba", cuerpo: null }]);
    expect(await leer(perfil("dev", "developer"), sobre)).toEqual([{ error: "Error de prueba", cuerpo: "Cuerpo de prueba" }]);
  });

  // Falla si quien opera como closer sin ver al equipo no distingue sus deals y citas de los sin dueño, o si ve el dueño ajeno.
  it("quien opera como closer sin ver al equipo ve el dueño y el closer de lo suyo", async () => {
    const paidCloser = perfil("paidCloser", "paid_trafficker", { operaComoCloser: true, operaEn: [id.A] });
    const duenos = await leer(paidCloser, `select id, owner_user_id from mcp_tablas.deals where id in ('${id.dP}', '${id.dX}') order by owner_user_id`);
    expect(duenos).toEqual(expect.arrayContaining([{ id: id.dP, owner_user_id: id.paidCloser }, { id: id.dX, owner_user_id: null }]));
    expect(await leer(paidCloser, `select closer_user_id, notas from mcp_tablas.calls where id = '${id.cP}'`))
      .toEqual([{ closer_user_id: id.paidCloser, notas: "Nota propia" }]);
    expect(await leer(paidCloser, `select dueno from mcp_lectura.deals where id_del_deal = '${id.dP}'`)).toEqual([{ dueno: id.paidCloser }]);
    expect(await leer(paidCloser, `select dueno from mcp_lectura.deals where id_del_deal = '${id.dX}'`)).toEqual([{ dueno: null }]);
  });

  // Falla si la bitácora repite el valor de una columna que quien lee no ve en su tabla, o esconde uno que sí ve.
  it("la bitácora esconde el valor de un campo que quien lee no ve", async () => {
    const valores = `select id, valor_nuevo from mcp_tablas.change_log
      where id in ('${id.logNota}', '${id.logResultado}', '${id.logNotaPropia}', '${id.logLegado}')`;
    const porId = (filas: Awaited<ReturnType<typeof leer>>) => Object.fromEntries(filas.map((f) => [String(f.id), f.valor_nuevo]));
    const dePauta = porId(await leer(perfil("paidCloser", "paid_trafficker", { operaComoCloser: true, operaEn: [id.A] }), valores));
    // `logLegado` nombra el campo en snake_case, como las filas viejas de la bitácora.
    expect(dePauta).toEqual({ [id.logNota]: null, [id.logResultado]: "realizada", [id.logNotaPropia]: "Nota propia", [id.logLegado]: null });
    const deGerencia = porId(await leer(perfil("gerente", "gerente"), valores));
    expect(deGerencia).toEqual({
      [id.logNota]: "Nota del closer", [id.logResultado]: "realizada", [id.logNotaPropia]: "Nota propia", [id.logLegado]: "closer-de-antes",
    });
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

  // Falla si customer success no ve por SQL el dueño de un student ni su comprobante (Students se los muestra), o si los ve
  // pauta, que no ve al equipo comercial.
  it("customer success ve el dueño y el comprobante de sus students, como en Students", async () => {
    const cs = perfil("cs", "customer_success");
    expect(await leer(cs, `select owner_user_id from mcp_tablas.deals where id = '${id.dX}'`)).toEqual([{ owner_user_id: id.closerX }]);
    const comprobante = `select comprobante_archivo_id from mcp_tablas.abonos where id = '${id.aX}'`;
    expect(await leer(cs, comprobante)).toEqual([{ comprobante_archivo_id: id.arX }]);
    expect(await leer(perfil("paid", "consulta"), comprobante)).toEqual([{ comprobante_archivo_id: null }]);
    expect(await leer(cs, `select dueno from mcp_lectura.deals where id_del_deal = '${id.dX}'`)).toEqual([{ dueno: id.closerX }]);
    expect(await leer(cs, `select dueno from mcp_lectura.abonos where id_del_abono = '${id.aX}'`)).toEqual([{ dueno: id.closerX }]);
    const pauta = perfil("paid", "paid_trafficker");
    expect(await leer(pauta, `select owner_user_id from mcp_tablas.deals where id = '${id.dX}'`)).toEqual([{ owner_user_id: null }]);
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
    // La vista trae también lo que ya no está vigente (y lo declara); lo vigente es lo que muestra Recursos.
    const enRecursos = (await recursosVigentes({ programIds: [id.A] }, db)).map((r) => RECURSOS.find((k) => id[k] === r.id)).filter(Boolean);
    expect(await visibles(perfil("closerX", "closer"), "mcp_tablas.recursos", RECURSOS, "id", "where vigente and activo"))
      .toEqual(ordenadas(enRecursos as string[]));
    expect(describirTabla("recursos").vigencia).toMatch(/`vigente` y `activo`/);
  });
});
