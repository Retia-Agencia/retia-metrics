import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { changeLog, leadContactos, miembrosPrograma, leads, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { ParecidosSinConfirmar } from "@/lib/leads/parecidos";
import { crearPersonaManual } from "@/lib/mutations/personas";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * Ticket 026 — alta manual de un lead (ADR 0021, 0011, 0005, 0003). La asignacion
 * de responsable se fue con `responsableCloserId` (ADR 0035): la atribucion pasa a
 * ser el dueno del deal (`deals.owner_user_id`, ADR 0037) y su reclamo nace en la
 * etapa 4.
 *
 * La base recibe por inyeccion PGlite. beforeEach siembra un gerente, dos closers
 * con su `closerId` cargado, dos programas y las membresias: Ana vende en A, Beto
 * en B. Cada caso mira `leads` y `change_log`.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let gerenteId: string;
let anaUserId: string;
let betoUserId: string;
let programaA: string;
let programaB: string;

const actorGerente = () => ({ id: gerenteId, rol: "gerente" as const, operaComoCloser: false, closerId: null });
const actorAna = () => ({ id: anaUserId, rol: "closer" as const, operaComoCloser: false, closerId: "Ana" });

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();

  const [g] = await db
    .insert(users)
    .values({ email: "gerente@retiagrowth.com", rol: "gerente", nombre: "Gerencia" })
    .returning();
  gerenteId = g.id;

  const [ana] = await db
    .insert(users)
    .values({ email: "ana@retiagrowth.com", rol: "closer", nombre: "Ana", closerId: "Ana" })
    .returning();
  anaUserId = ana.id;

  const [beto] = await db
    .insert(users)
    .values({ email: "beto@retiagrowth.com", rol: "closer", nombre: "Beto", closerId: "Beto" })
    .returning();
  betoUserId = beto.id;

  const [a] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "programa-a", nombre: "Programa A" })
    .returning();
  programaA = a.id;

  const [b] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "programa-b", nombre: "Programa B" })
    .returning();
  programaB = b.id;

  // Ana vende en A; Beto vende en B.
  await db.insert(miembrosPrograma).values([
    { userId: anaUserId, programId: programaA, activo: true },
    { userId: betoUserId, programId: programaB, activo: true },
  ]);
});

afterAll(async () => {
  await cerrar();
});

async function logDe(registroId: string) {
  return db.select().from(changeLog).where(eq(changeLog.registroId, registroId));
}

describe("crearPersonaManual", () => {
  it("un closer crea una persona manual: entrada 'crm', con change_log de su userId", async () => {
    const { persona, creada } = await crearPersonaManual(db, actorAna(), {
      programId: programaA,
      correo: "Nuevo@Correo.CO",
      nombre: "Nuevo Lead",
      telefono: "3001112233",
    });

    expect(creada).toBe(true);
    expect(persona.entrada).toBe("crm");
    expect(persona.emailNormalizado).toBe("nuevo@correo.co");
    expect(persona.nombre).toBe("Nuevo Lead");
    expect(persona.numAplicaciones).toBe(0);

    const log = await logDe(persona.id);
    expect(log.length).toBeGreaterThan(0);
    expect(log.every((l) => l.origen === "app")).toBe(true);
    expect(log.every((l) => l.userId === anaUserId)).toBe(true);
    expect(log.every((l) => l.tabla === "leads")).toBe(true);
  });

  it("el alta escribe su contacto de correo y de telefono; ningun lead queda sin contacto (ticket 389)", async () => {
    const { persona } = await crearPersonaManual(db, actorAna(), {
      programId: programaA,
      correo: "Con.Contacto@Correo.CO",
      telefono: "300 111 2233",
    });
    const sinTelefono = await crearPersonaManual(db, actorAna(), { programId: programaA, correo: "solo@correo.co" });

    const filas = await db.select().from(leadContactos).where(eq(leadContactos.leadId, persona.id));
    expect(filas.map((c) => [c.tipo, c.valor, c.esPrincipal, c.confirmado, c.submissionId]).sort()).toEqual([
      ["correo", "con.contacto@correo.co", true, true, null],
      ["telefono", "3001112233", true, true, null],
    ]);
    const soloCorreo = await db.select().from(leadContactos).where(eq(leadContactos.leadId, sinTelefono.persona.id));
    expect(soloCorreo.map((c) => c.tipo)).toEqual(["correo"]);

    const todos = await db.select({ id: leads.id }).from(leads);
    const conContacto = new Set((await db.select({ id: leadContactos.leadId }).from(leadContactos)).map((c) => c.id));
    expect(todos.filter((l) => !conContacto.has(l.id))).toEqual([]);
  });

  // Falla si el alta a mano (pantalla y MCP) guarda un teléfono que la ingesta descartaría («abc»), o si guarda el
  // texto tal cual en vez de los dígitos con que la ingesta guarda y compara (ticket 554, hallazgo 14).
  it("el teléfono sigue la regla de la ingesta: sin 7 dígitos no se crea y uno extranjero se guarda en dígitos", async () => {
    await expect(crearPersonaManual(db, actorAna(), { programId: programaA, correo: "abc@correo.co", telefono: "abc" }))
      .rejects.toThrow(ErrorDeApp);
    expect(await db.select().from(leads).where(eq(leads.emailNormalizado, "abc@correo.co"))).toEqual([]);

    const { persona } = await crearPersonaManual(db, actorAna(), { programId: programaA, correo: "extranjero@correo.co", telefono: "+1 (415) 555-0123" });
    expect(persona.telefono).toBe("14155550123");
  });

  it("repetir el mismo correo (con mayusculas y espacios) no duplica: devuelve la existente y no agrega change_log", async () => {
    const { persona: primera, creada: primeraCreada } = await crearPersonaManual(
      db,
      actorAna(),
      { programId: programaA, correo: "dup@correo.co", nombre: "Uno" },
    );
    expect(primeraCreada).toBe(true);
    const logInicial = await logDe(primera.id);

    const { persona: segunda, creada: segundaCreada } = await crearPersonaManual(
      db,
      actorAna(),
      { programId: programaA, correo: "  DUP@Correo.CO ", nombre: "Dos" },
    );

    // `creada: false` es lo que deja a la pantalla decir "ya existia" en vez de
    // confirmar un alta que no ocurrio (hallazgo del recorrido visual, 18-sep).
    expect(segundaCreada).toBe(false);
    expect(segunda.id).toBe(primera.id);
    expect(segunda.nombre).toBe("Uno"); // no se modifico

    const filas = await db.select().from(leads).where(eq(leads.emailNormalizado, "dup@correo.co"));
    expect(filas).toHaveLength(1);

    const logFinal = await logDe(primera.id);
    expect(logFinal).toHaveLength(logInicial.length);
  });

  // Falla si crear una persona vuelve a exigir membresía al gerente que opera como closer (el
  // 403 de Alejo, ADR 0148) o deja de preguntar a `esDuenoPosible`. El detalle del alcance es de
  // `duenosPosibles` (tests/ficha-deal-mutaciones.test.ts).
  it("un gerente sin la capacidad no crea (403); con `operaComoCloser` crea sin membresía", async () => {
    const error = await crearPersonaManual(db, actorGerente(), {
      programId: programaA,
      correo: "x@correo.co",
    }).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(403);

    await db.update(users).set({ operaComoCloser: true }).where(eq(users.id, gerenteId));
    const resultado = await crearPersonaManual(
      db,
      { ...actorGerente(), operaComoCloser: true },
      { programId: programaB, correo: "x@correo.co" },
    );
    expect(resultado).toMatchObject({ creada: true, persona: { programId: programaB } });
  });

  it("un closer creando en un programa donde no vende (403)", async () => {
    const error = await crearPersonaManual(db, actorAna(), {
      programId: programaB,
      correo: "x@correo.co",
    }).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(403);
  });

  it("un correo invalido es un 400", async () => {
    const error = await crearPersonaManual(db, actorAna(), {
      programId: programaA,
      correo: "no-es-correo",
    }).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(400);
  });

  it("un closer con membresia crea aunque su closerId este vacio", async () => {
    const resultado = await crearPersonaManual(
      db,
      { id: anaUserId, rol: "closer", operaComoCloser: false, closerId: null },
      { programId: programaA, correo: "x@correo.co" },
    );
    expect(resultado).toMatchObject({ creada: true, persona: { emailNormalizado: "x@correo.co" } });
  });
});

describe("crearPersonaManual avisa a quién se parece (ADR 0158)", () => {
  let n = 0;
  async function yaEsta(datos: { nombre?: string; telefono?: string; programId?: string }) {
    const [lead] = await db.insert(leads).values({
      programId: programaA, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, emailNormalizado: `ya-esta-${++n}@correo.co`, ...datos,
    }).returning();
    return lead.id;
  }
  const avisoDe = (error: unknown) => {
    expect(error).toBeInstanceOf(ParecidosSinConfirmar);
    return Object.fromEntries((error as ParecidosSinConfirmar).parecidos.map((p) => [p.leadId, p.motivos]));
  };

  // Falla si el celular se compara con el indicativo puesto o solo contra una de sus dos fuentes, si el nombre distingue
  // tildes, mayúsculas o espacios, si un nombre de una palabra avisa, si sale un lead de otro programa, o si la lista se recorta y esconde parecidos.
  it("compara el celular sin indicativo, el correo de contacto y las palabras del nombre, solo en su programa", async () => {
    const porTelefono = await yaEsta({ telefono: "300 111 2233" });
    const porContacto = await yaEsta({});
    const porCorreo = await yaEsta({});
    await db.insert(leadContactos).values([
      { leadId: porContacto, programId: programaA, tipo: "telefono", valor: "573001112233" },
      { leadId: porCorreo, programId: programaA, tipo: "correo", valor: "nueva@correo.co" },
    ]);
    const porNombre = await yaEsta({ nombre: " JOSE   NUNEZ Prueba " });
    const familia = [await yaEsta({ telefono: "3001112233" }), await yaEsta({ telefono: "3001112233" })];
    await yaEsta({ nombre: "José" });
    await yaEsta({ nombre: "José Prueba" });
    await yaEsta({ nombre: "José Núñez", telefono: "3001112233", programId: programaB });

    const error = await crearPersonaManual(db, actorAna(), {
      programId: programaA, correo: "nueva@correo.co", nombre: "José Núñez", telefono: "+57 300 111 2233",
    }).catch((e) => e);

    expect(avisoDe(error)).toEqual({
      [porTelefono]: ["telefono"],
      [porContacto]: ["telefono"],
      [porCorreo]: ["correo"],
      [porNombre]: ["nombre"],
      ...Object.fromEntries(familia.map((id) => [id, ["telefono"]])),
    });
  });

  // Falla si el aviso deja el lead escrito, o si confirmar un parecido sirve para otro que apareció después del aviso.
  it("sin confirmar no escribe nada, y un parecido nuevo vuelve a avisar", async () => {
    const entrada = { programId: programaA, correo: "nueva@correo.co", nombre: "Lucía Ejemplo" };
    const primera = await yaEsta({ nombre: "Lucía Ejemplo Uno" });
    expect(avisoDe(await crearPersonaManual(db, actorAna(), entrada).catch((e) => e))).toEqual({ [primera]: ["nombre"] });

    const segunda = await yaEsta({ nombre: "Lucía Ejemplo Dos" });
    const otraVez = await crearPersonaManual(db, actorAna(), { ...entrada, parecidosVistos: [primera] }).catch((e) => e);
    expect(Object.keys(avisoDe(otraVez)).sort()).toEqual([primera, segunda].sort());
    expect(await db.select().from(leads)).toHaveLength(2);
    expect(await db.select().from(changeLog)).toEqual([]);

    const { persona, creada } = await crearPersonaManual(db, actorAna(), { ...entrada, parecidosVistos: [primera, segunda] });
    expect(creada).toBe(true);
    expect((await logDe(persona.id)).filter((l) => l.campo === "parecidos")).toEqual([
      expect.objectContaining({ tabla: "leads", userId: anaUserId, origen: "app" }),
    ]);
  });
});

// ────────────────────────────── vista `todo` ⊇ vista `closer` (ticket 032)

/**
 * Ticket 032 — LA propiedad que el bug violaba: **lo que se puede hacer en vista
 * `closer` se tiene que poder hacer en vista `todo`.** La vista `todo` es la
 * proyeccion mas ANCHA del developer; si fuera menos capaz que una estrecha,
 * "estrechar" (ADR 0028) dejaria de significar algo.
 *
 * En la capa de mutaciones eso se ve asi: el MISMO developer, con los MISMOS datos,
 * proyectado como `developer` (vista `todo`) y como `closer` (vista `closer`), obtiene
 * el MISMO resultado en `crearPersonaManual`. El bug era que
 * `crearPersonaManual` comparaba `actor.rol !== "closer"` a mano y rechazaba al
 * developer en vista `todo` con un 403, mientras la vista `closer` lo dejaba pasar.
 *
 * Sembramos un developer con su `closerId` y una membresia activa en A (que es lo que
 * `/ajustes/usuarios` le carga, ticket 028). `actorDev` es su actor en vista `todo`;
 * `actorDevComoCloser` el mismo en vista `closer` (mismo id y closerId, solo cambia el
 * rol proyectado por `rolDeVista`).
 */
describe("vista `todo` es un superconjunto de vista `closer` (ticket 032)", () => {
  let devUserId: string;
  const actorDev = () => ({ id: devUserId, rol: "developer" as const, operaComoCloser: false, closerId: "Dev" });
  const actorDevComoCloser = () => ({ id: devUserId, rol: "closer" as const, operaComoCloser: false, closerId: "Dev" });

  beforeEach(async () => {
    const [dev] = await db
      .insert(users)
      .values({ email: "dev@retiagrowth.com", rol: "developer", nombre: "Dev", closerId: "Dev" })
      .returning();
    devUserId = dev.id;
    await db
      .insert(miembrosPrograma)
      .values({ userId: devUserId, programId: programaA, activo: true });
  });

  it("crear persona funciona en vista `todo`, igual que en vista `closer` (el bug del 032)", async () => {
    // Vista `todo`: es justo lo que antes fallaba con 403 "es del closer".
    const enTodo = await crearPersonaManual(db, actorDev(), {
      programId: programaA,
      correo: "dev-todo@correo.co",
      nombre: "Creada en todo",
    });
    expect(enTodo.creada).toBe(true);
    expect(enTodo.persona.entrada).toBe("crm");

    // Vista `closer`: el mismo developer, misma operacion, otro correo. Mismo desenlace.
    const enCloser = await crearPersonaManual(db, actorDevComoCloser(), {
      programId: programaA,
      correo: "dev-closer@correo.co",
      nombre: "Creada en closer",
    });
    expect(enCloser.creada).toBe(true);
    expect(enCloser.persona.entrada).toBe("crm");
  });
});
