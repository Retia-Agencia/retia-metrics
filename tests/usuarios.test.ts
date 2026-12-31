import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { changeLog, miembrosPrograma, miembrosProgramaCalendlyExtra, programs, users, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import {
  agregarMembresia,
  crearUsuario,
  desactivarUsuario,
  editarUsuario,
  esquemaUsuario,
  exigirUsuarioDentroDelAlcance,
  listarUsuarios,
  quitarMembresia,
  reactivarUsuario,
} from "@/lib/catalogo/usuarios";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { sembrarIntegracion } from "./helpers/integracion-de-prueba";

/**
 * Ticket 015 — administrar usuarios y closers desde /ajustes.
 *
 * Es la logica pura detras de la pantalla: valida con UN esquema zod, delega los
 * campos del usuario al molde de catalogo (ADR 0012), y sincroniza las membresias
 * de programa (`miembros_programa`) — nunca borra, siempre `change_log`. Dos reglas
 * de negocio propias que el molde no expresa: `closerId` es historico y opcional;
 * un gerente no puede quitarse su propio rol ni desactivarse
 * (evita quedar sin administradores).
 *
 * Base PGlite nueva por test. Cada caso mira `change_log` y las membresias, asi que
 * compartir base filtraria filas entre tests.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let gerenteId: string;
let programaAId: string;
let programaBId: string;

const actorGerente = () => ({ id: gerenteId, rol: "gerente" as const });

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
  const insertados = await db
    .insert(programs)
    .values([
      { ...PROGRAMA_DE_PRUEBA, slug: "programa-a", nombre: "Programa A" },
      { ...PROGRAMA_DE_PRUEBA, slug: "programa-b", nombre: "Programa B" },
    ])
    .returning();
  programaAId = insertados.find((p) => p.slug === "programa-a")!.id;
  programaBId = insertados.find((p) => p.slug === "programa-b")!.id;
});

afterAll(async () => {
  await cerrar();
});

/** Filas de change_log de un registro concreto. */
async function logDe(registroId: string) {
  return db.select().from(changeLog).where(eq(changeLog.registroId, registroId));
}

/** Membresias (activas o no) de un usuario. */
async function membresiasDe(userId: string) {
  return db.select().from(miembrosPrograma).where(eq(miembrosPrograma.userId, userId));
}

const closerValido = {
  email: "Andrea@Retiagrowth.com",
  nombre: "Andrea",
  rol: "closer" as const,
  closerId: "Andrea",
  programas: [] as string[],
};

describe("esquema de usuario", () => {
  it("normaliza el correo a minusculas y sin espacios", () => {
    const datos = esquemaUsuario.parse({ ...closerValido, programas: [programaAId] });
    expect(datos.email).toBe("andrea@retiagrowth.com");
  });

});

describe("crear usuario", () => {
  it("un gerente crea un closer con closerId y un programa; membresia activa y change_log", async () => {
    const creado = await crearUsuario(db, actorGerente(), {
      ...closerValido,
      programas: [programaAId],
    });

    expect(creado.email).toBe("andrea@retiagrowth.com");
    expect(creado.rol).toBe("closer");
    expect(creado.closerId).toBe("Andrea");
    expect(creado.activo).toBe(true);

    const membresias = await membresiasDe(creado.id);
    expect(membresias).toHaveLength(1);
    expect(membresias[0].programId).toBe(programaAId);
    expect(membresias[0].activo).toBe(true);

    // change_log del alta del usuario (una fila por campo) mas la membresia.
    const log = await logDe(creado.id);
    expect(log.length).toBeGreaterThan(0);
    expect(log.every((l) => l.origen === "app")).toBe(true);
    expect(log.every((l) => l.userId === gerenteId)).toBe(true);
    // El cambio de rol quedo registrado.
    expect(log.some((l) => l.campo === "rol" && l.valorNuevo === "closer")).toBe(true);
    // La membresia dejo su propia huella en change_log.
    const logMembresia = await logDe(membresias[0].id);
    expect(logMembresia.length).toBeGreaterThan(0);
    expect(logMembresia[0].tabla).toBe("miembros_programa");
  });

  it("un gerente crea otro gerente sin closerId ni programas", async () => {
    const creado = await crearUsuario(db, actorGerente(), {
      email: "mani@retiagrowth.com",
      nombre: "Mani",
      rol: "gerente",
      closerId: "",
      programas: [],
    });
    expect(creado.rol).toBe("gerente");
    expect(await membresiasDe(creado.id)).toHaveLength(0);
  });

  it("un closer sin closerId se crea: la identidad es users.id (167)", async () => {
    const creado = await crearUsuario(db, actorGerente(), {
      ...closerValido,
      email: "sin-codigo@retiagrowth.com",
      closerId: "",
      programas: [programaAId],
    });
    expect(creado.rol).toBe("closer");
    expect(creado.closerId).toBeNull();
    expect(await membresiasDe(creado.id)).toHaveLength(1);
  });

  it("revierte el usuario si falla la escritura de alcance", async () => {
    const inexistente = "00000000-0000-4000-8000-000000000099";
    await expect(crearUsuario(db, actorGerente(), {
      email: "atomico@retiagrowth.com",
      rol: "gerente",
      programas: [inexistente],
    })).rejects.toMatchObject({ status: 404 });
    expect(await db.select().from(users).where(eq(users.email, "atomico@retiagrowth.com"))).toHaveLength(0);
    expect(await db.select().from(usuariosProgramasAlcance)).toHaveLength(0);
    expect((await db.select().from(changeLog)).some((fila) => fila.etiqueta === "atomico@retiagrowth.com"))
      .toBe(false);
  });
});

describe("editar usuario", () => {
  it("sin programas conserva las membresias actuales", async () => {
    const creado = await crearUsuario(db, actorGerente(), { ...closerValido, programas: [programaAId] });
    await editarUsuario(db, actorGerente(), creado.id, {
      email: closerValido.email,
      nombre: "Andrea editada",
      rol: "closer",
      closerId: "Andrea",
    });
    expect((await membresiasDe(creado.id)).filter((m) => m.activo).map((m) => m.programId)).toEqual([
      programaAId,
    ]);
  });

  it("sincroniza membresias: agrega la nueva, desactiva la removida, nunca borra", async () => {
    const creado = await crearUsuario(db, actorGerente(), {
      ...closerValido,
      programas: [programaAId],
    });

    // Cambia de programa A a programa B.
    await editarUsuario(db, actorGerente(), creado.id, {
      ...closerValido,
      programas: [programaBId],
    });

    const membresias = await membresiasDe(creado.id);
    // Sigue existiendo la fila de A (no DELETE), pero inactiva; B activa.
    expect(membresias).toHaveLength(2);
    const a = membresias.find((m) => m.programId === programaAId)!;
    const b = membresias.find((m) => m.programId === programaBId)!;
    expect(a.activo).toBe(false);
    expect(b.activo).toBe(true);
  });

  it("sacar a alguien del programa suelta sus cuentas de Calendly y su evento, con rastro", async () => {
    const creado = await crearUsuario(db, actorGerente(), { ...closerValido, programas: [programaAId] });
    const [{ id: membresiaId }] = await membresiasDe(creado.id);
    const EVENTO = "https://api.calendly.com/event_types/PERSONAL";
    await db.update(miembrosPrograma)
      .set({ calendlyEmail: "equipo@calendly.co", calendlyEventType: EVENTO })
      .where(eq(miembrosPrograma.id, membresiaId));
    await db.insert(miembrosProgramaCalendlyExtra).values({ membresiaId, programId: programaAId, email: "extra@calendly.co" });

    await editarUsuario(db, actorGerente(), creado.id, { ...closerValido, programas: [programaBId] });

    const salida = (await membresiasDe(creado.id)).find((m) => m.id === membresiaId)!;
    expect(salida).toMatchObject({ activo: false, calendlyEmail: null, calendlyEventType: null });
    expect(await db.select().from(miembrosProgramaCalendlyExtra)).toHaveLength(0);
    const rastros = await db.select().from(changeLog).where(eq(changeLog.registroId, membresiaId));
    expect(Object.fromEntries(rastros.filter((r) => r.valorNuevo === null).map((r) => [r.campo, r.valorAnterior]))).toEqual({
      calendlyEmail: "equipo@calendly.co",
      calendlyEventType: EVENTO,
      calendlyEmailAdicional: "extra@calendly.co",
    });
  });

  it("reactiva una membresia existente en vez de duplicarla", async () => {
    const creado = await crearUsuario(db, actorGerente(), {
      ...closerValido,
      programas: [programaAId],
    });
    await editarUsuario(db, actorGerente(), creado.id, { ...closerValido, programas: [programaBId] });
    await editarUsuario(db, actorGerente(), creado.id, { ...closerValido, programas: [programaAId] });

    const membresias = await membresiasDe(creado.id);
    // Sigue habiendo solo dos filas (A y B); A vuelve a activa.
    expect(membresias).toHaveLength(2);
    expect(membresias.find((m) => m.programId === programaAId)!.activo).toBe(true);
    expect(membresias.find((m) => m.programId === programaBId)!.activo).toBe(false);
  });

  it("un cambio de rol queda en change_log", async () => {
    const creado = await crearUsuario(db, actorGerente(), {
      email: "sube@retiagrowth.com",
      nombre: "Sube",
      rol: "gerente",
      closerId: "",
      programas: [],
    });
    await editarUsuario(db, actorGerente(), creado.id, {
      email: "sube@retiagrowth.com",
      nombre: "Sube",
      rol: "closer",
      closerId: "Sube",
      programas: [programaAId],
    });
    const log = await logDe(creado.id);
    const cambioRol = log.filter((l) => l.campo === "rol");
    expect(cambioRol.some((l) => l.valorAnterior === "gerente" && l.valorNuevo === "closer")).toBe(true);
  });

  it("activar Opera como closer queda en change_log", async () => {
    const creado = await crearUsuario(db, actorGerente(), {
      email: "opera@retiagrowth.com",
      nombre: "Opera",
      rol: "gerente",
      operaComoCloser: false,
      closerId: "",
      programas: [],
    });

    await editarUsuario(db, actorGerente(), creado.id, {
      email: creado.email,
      nombre: creado.nombre ?? "",
      rol: creado.rol,
      operaComoCloser: true,
      closerId: "",
      programas: [],
    });

    expect(await logDe(creado.id)).toContainEqual(
      expect.objectContaining({
        campo: "operaComoCloser",
        valorAnterior: "false",
        valorNuevo: "true",
        userId: gerenteId,
      }),
    );
  });

});

describe("solo lectura (589, ADR 0167)", () => {
  const datos = { email: "consulta@retiagrowth.com", nombre: "Consulta", closerId: "", programas: [] };

  // Falla si la marca se enciende sin rastro, o si queda guardada donde no cambia nada y revive al cambiar de rol.
  it("queda en change_log y no se guarda en un rol que no la admite", async () => {
    const creado = await crearUsuario(db, actorGerente(), { ...datos, rol: "paid_trafficker" });
    const marcado = await editarUsuario(db, actorGerente(), creado.id, { ...datos, rol: "paid_trafficker", soloLectura: true });
    expect(marcado.soloLectura).toBe(true);
    expect(await logDe(creado.id)).toContainEqual(expect.objectContaining({ campo: "soloLectura", valorNuevo: "true", userId: gerenteId }));
    expect((await editarUsuario(db, actorGerente(), creado.id, { ...datos, rol: "consulta", soloLectura: true })).soloLectura).toBe(false);
  });

  // Falla si un administrador se encierra: con la marca puesta ya no podría quitársela.
  it("un administrador no puede ponérsela a sí mismo", async () => {
    await expect(editarUsuario(db, actorGerente(), gerenteId, { ...datos, email: "gerente@retiagrowth.com", rol: "gerente", soloLectura: true }))
      .rejects.toMatchObject({ status: 400 });
  });
});

describe("membresias desde la ficha del programa", () => {
  it("agrega y quita con change_log, sin borrar la fila", async () => {
    const creado = await crearUsuario(db, actorGerente(), closerValido);
    await agregarMembresia(db, gerenteId, creado.id, programaAId);
    let membresias = await membresiasDe(creado.id);
    expect(membresias).toHaveLength(1);
    expect(membresias[0].activo).toBe(true);
    expect(await logDe(membresias[0].id)).not.toHaveLength(0);

    await quitarMembresia(db, gerenteId, creado.id, programaAId);
    membresias = await membresiasDe(creado.id);
    expect(membresias).toHaveLength(1);
    expect(membresias[0].activo).toBe(false);
    expect((await logDe(membresias[0].id)).some((fila) => fila.valorNuevo === "false")).toBe(true);
  });

  it("acepta un programa inactivo", async () => {
    const creado = await crearUsuario(db, actorGerente(), closerValido);
    await db.update(programs).set({ activo: false }).where(eq(programs.id, programaBId));
    await expect(agregarMembresia(db, gerenteId, creado.id, programaBId)).resolves.toBeUndefined();
  });

  it("rechaza gerente e usuario inactivo", async () => {
    await expect(agregarMembresia(db, gerenteId, gerenteId, programaAId)).rejects.toMatchObject({
      status: 400,
    });
    const creado = await crearUsuario(db, actorGerente(), closerValido);
    await db.update(users).set({ activo: false }).where(eq(users.id, creado.id));
    await expect(agregarMembresia(db, gerenteId, creado.id, programaAId)).rejects.toMatchObject({
      status: 400,
    });
  });

  it("acepta un customer success (puedeSerMiembro, ticket 145)", async () => {
    const [cs] = await db
      .insert(users)
      .values({ email: "cs@retiagrowth.com", rol: "customer_success" })
      .returning();
    await expect(agregarMembresia(db, gerenteId, cs.id, programaAId)).resolves.toBeUndefined();
    const membresias = await membresiasDe(cs.id);
    expect(membresias).toHaveLength(1);
    expect(membresias[0].activo).toBe(true);
  });
});

describe("agregar un usuario existente desde el equipo (alcance, ADR 0118)", () => {
  it("un gerente limitado no puede tomar a quien tiene un programa ajeno, y si a quien esta dentro", async () => {
    const [limitado, ajeno, propio] = await db.insert(users).values([
      { email: "limitado@retia.co", rol: "gerente" },
      { email: "ajeno@retia.co", rol: "closer" },
      { email: "propio@retia.co", rol: "closer" },
    ]).returning();
    await db.insert(usuariosProgramasAlcance).values({ userId: limitado.id, programId: programaAId });
    await db.insert(miembrosPrograma).values([
      { userId: ajeno.id, programId: programaBId },
      { userId: propio.id, programId: programaAId },
    ]);
    const actor = { id: limitado.id, rol: "gerente" as const };
    await expect(exigirUsuarioDentroDelAlcance(db, actor, ajeno.id)).rejects.toThrow();
    await expect(exigirUsuarioDentroDelAlcance(db, actor, propio.id)).resolves.toBeUndefined();
    await expect(exigirUsuarioDentroDelAlcance(db, actorGerente(), ajeno.id)).resolves.toBeUndefined();
  });
});

describe("proteccion del ultimo administrador", () => {
  it("un gerente no puede quitarse a si mismo el rol de gerente", async () => {
    const error = await editarUsuario(db, actorGerente(), gerenteId, {
      email: "gerente@retiagrowth.com",
      nombre: "Gerencia",
      rol: "closer",
      closerId: "Gerencia",
      programas: [programaAId],
    }).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(400);
    // Sigue siendo gerente.
    const [u] = await db.select().from(users).where(eq(users.id, gerenteId));
    expect(u.rol).toBe("gerente");
  });

  it("un gerente no puede desactivarse a si mismo", async () => {
    const error = await desactivarUsuario(db, actorGerente(), gerenteId).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(400);
    const [u] = await db.select().from(users).where(eq(users.id, gerenteId));
    expect(u.activo).toBe(true);
  });

  it("un gerente SI puede pasarse a si mismo a developer (ADR 0025)", async () => {
    // No es una degradacion: developer tambien administra, asi que no se pierde
    // administracion y la salvaguarda no tiene por que bloquearlo.
    const editado = await editarUsuario(db, actorGerente(), gerenteId, {
      email: "gerente@retiagrowth.com",
      nombre: "Gerencia",
      rol: "developer",
      closerId: "",
      programas: [programaAId],
    });
    expect(editado.rol).toBe("developer");
  });

  it("un developer no puede bajarse a si mismo a closer (ADR 0025)", async () => {
    await editarUsuario(db, actorGerente(), gerenteId, {
      email: "gerente@retiagrowth.com",
      nombre: "Gerencia",
      rol: "developer",
      closerId: "",
      programas: [programaAId],
    });
    const error = await editarUsuario(db, actorGerente(), gerenteId, {
      email: "gerente@retiagrowth.com",
      nombre: "Gerencia",
      rol: "closer",
      closerId: "Gerencia",
      programas: [programaAId],
    }).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(400);
    const [u] = await db.select().from(users).where(eq(users.id, gerenteId));
    expect(u.rol).toBe("developer");
  });

  it("un developer tampoco puede desactivarse a si mismo (ADR 0025)", async () => {
    await editarUsuario(db, actorGerente(), gerenteId, {
      email: "gerente@retiagrowth.com",
      nombre: "Gerencia",
      rol: "developer",
      closerId: "",
      programas: [programaAId],
    });
    const error = await desactivarUsuario(db, actorGerente(), gerenteId).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(400);
    const [u] = await db.select().from(users).where(eq(users.id, gerenteId));
    expect(u.activo).toBe(true);
  });

  it("un gerente si puede degradar a OTRO gerente si no es el mismo", async () => {
    const otro = await crearUsuario(db, actorGerente(), {
      email: "otro@retiagrowth.com",
      nombre: "Otro",
      rol: "gerente",
      closerId: "",
      programas: [],
    });
    const editado = await editarUsuario(db, actorGerente(), otro.id, {
      email: "otro@retiagrowth.com",
      nombre: "Otro",
      rol: "closer",
      closerId: "Otro",
      programas: [programaAId],
    });
    expect(editado.rol).toBe("closer");
  });
});

describe("desactivar y reactivar", () => {
  it("desactivar no borra la fila, la marca inactiva y registra el cambio", async () => {
    const creado = await crearUsuario(db, actorGerente(), {
      ...closerValido,
      programas: [programaAId],
    });
    const desactivado = await desactivarUsuario(db, actorGerente(), creado.id);
    expect(desactivado.activo).toBe(false);

    // La fila sigue existiendo.
    const [enBase] = await db.select().from(users).where(eq(users.id, creado.id));
    expect(enBase).toBeDefined();

    const cambiosActivo = (await logDe(creado.id)).filter((l) => l.campo === "activo");
    expect(cambiosActivo.some((l) => l.valorAnterior === "true" && l.valorNuevo === "false")).toBe(true);

    expect((await reactivarUsuario(db, actorGerente(), creado.id)).activo).toBe(true);
  });
});

describe("alta de un correo que ya existe", () => {
  it("si el usuario esta desactivado, el error dice que lo reactive", async () => {
    const creado = await crearUsuario(db, actorGerente(), { ...closerValido, programas: [programaAId] });
    await desactivarUsuario(db, actorGerente(), creado.id);
    const error = await crearUsuario(db, actorGerente(), { ...closerValido, programas: [programaAId] }).catch((e) => e);
    expect(error.status).toBe(409);
    expect(error.message).toContain("desactivado");
  });

  it("si esta activo, solo dice que ya existe", async () => {
    await crearUsuario(db, actorGerente(), { ...closerValido, programas: [programaAId] });
    const error = await crearUsuario(db, actorGerente(), { ...closerValido, programas: [programaAId] }).catch((e) => e);
    expect(error.status).toBe(409);
    expect(error.message).not.toContain("desactivado");
  });
});

describe("alta con Calendly por programa, en una sola transaccion (382, ADR 0118)", () => {
  const ORG = "https://api.calendly.com/organizations/o";
  function calendly(miembros: string[]) {
    return vi.fn(async (url: string) => {
      const json = (cuerpo: unknown) => ({ ok: true, status: 200, json: async () => cuerpo });
      if (url.endsWith("/users/me")) return json({ resource: { current_organization: ORG } });
      if (url.includes("/organization_memberships?")) {
        return json({ collection: miembros.map((email) => ({ user: { email } })), pagination: {} });
      }
      throw new Error(`URL inesperada ${url}`);
    });
  }

  it("escribe usuario, membresia y cuenta de Calendly de cada programa con su rastro", async () => {
    await sembrarIntegracion(db, programaAId, "calendly", { token: "pat" });
    await sembrarIntegracion(db, programaBId, "calendly", { token: "pat" });
    const creado = await crearUsuario(
      db,
      actorGerente(),
      {
        ...closerValido,
        programas: [programaAId, programaBId],
        calendlyPorPrograma: { [programaAId]: "a@calendly.co", [programaBId]: "b@calendly.co" },
      },
      { fetch: calendly(["a@calendly.co", "b@calendly.co"]) },
    );
    const membresias = await membresiasDe(creado.id);
    expect(Object.fromEntries(membresias.map((m) => [m.programId, m.calendlyEmail]))).toEqual({
      [programaAId]: "a@calendly.co",
      [programaBId]: "b@calendly.co",
    });
    const rastros = (await db.select().from(changeLog)).filter((fila) => fila.tabla === "miembros_programa" && fila.campo === "calendlyEmail");
    expect(rastros).toHaveLength(2);
    expect(rastros.every((fila) => fila.userId === gerenteId)).toBe(true);
  });

  it("si una cuenta de Calendly no es de la organizacion, no queda ni el usuario ni las membresias", async () => {
    await sembrarIntegracion(db, programaAId, "calendly", { token: "pat" });
    await expect(
      crearUsuario(
        db,
        actorGerente(),
        { ...closerValido, programas: [programaAId], calendlyPorPrograma: { [programaAId]: "intrusa@calendly.co" } },
        { fetch: calendly(["otra@calendly.co"]) },
      ),
    ).rejects.toMatchObject({ status: 422 });
    expect(await db.select().from(users).where(eq(users.email, "andrea@retiagrowth.com"))).toHaveLength(0);
    expect(await db.select().from(miembrosPrograma)).toHaveLength(0);
    expect((await db.select().from(changeLog)).some((fila) => fila.etiqueta === "andrea@retiagrowth.com")).toBe(false);
  });
});

describe("lista de usuarios filtrada por alcance (382, ADR 0118)", () => {
  it("un gerente limitado solo ve a quien esta del todo dentro de su alcance; el global y el developer ven todo", async () => {
    const [limitado, propio, ajeno, mixto, sinProgramas, dev] = await db.insert(users).values([
      { email: "limitado@retia.co", rol: "gerente" },
      { email: "propio@retia.co", rol: "closer" },
      { email: "ajeno@retia.co", rol: "closer" },
      { email: "mixto@retia.co", rol: "closer" },
      { email: "sin@retia.co", rol: "closer" },
      { email: "dev@retia.co", rol: "developer" },
    ]).returning();
    await db.insert(usuariosProgramasAlcance).values({ userId: limitado.id, programId: programaAId });
    await db.insert(miembrosPrograma).values([
      { userId: propio.id, programId: programaAId },
      { userId: ajeno.id, programId: programaBId },
      { userId: mixto.id, programId: programaAId },
      { userId: mixto.id, programId: programaBId },
    ]);
    const vistos = (await listarUsuarios(db, { id: limitado.id, rol: "gerente" })).map((u) => u.email);
    expect([...vistos].sort()).toEqual(["limitado@retia.co", "propio@retia.co"]);
    expect(vistos).not.toContain(dev.email);
    expect(vistos).not.toContain(sinProgramas.email);
    const global = await listarUsuarios(db, actorGerente());
    expect(global.map((u) => u.email)).toEqual(expect.arrayContaining([ajeno.email, mixto.email, dev.email]));
    const comoDeveloper = await listarUsuarios(db, { id: dev.id, rol: "developer" });
    expect(comoDeveloper).toHaveLength(global.length);
  });
});
