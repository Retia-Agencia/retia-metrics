import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ZodError } from "zod";
import { calls, changeLog, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { Catalogo } from "@/lib/catalogo/molde";
import { ErrorDeApp } from "@/lib/errors";
import { plataformasDePago } from "@/lib/catalogo/plataformas";
import { motivos } from "@/lib/catalogo/motivos";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * Ticket 011 estreno el molde con plataformas de pago; el ticket 012 agrega el
 * catalogo `motivos`. Ambos cumplen el mismo contrato (ADR 0012),
 * asi que las conductas se prueban una sola vez, parametrizadas por catalogo. Si
 * un catalogo nuevo entra al molde, se agrega una fila a `CATALOGOS` y hereda toda
 * la bateria, sin copiar tests.
 *
 * Base PGlite NUEVA por test (beforeEach/afterEach): cada caso mira `change_log` y
 * conteos sembrados, asi que compartir base filtraria filas entre tests y volveria
 * las aserciones dependientes del orden. Una base en memoria por test es hermetica
 * y barata.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let userId: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  // userId es FK de change_log.userId: insertamos un usuario de prueba directo.
  const [u] = await db
    .insert(users)
    .values({ email: "tester@retiagrowth.com", rol: "gerente" })
    .returning();
  userId = u.id;
});

afterAll(async () => {
  await cerrar();
});

/** Filas de change_log de un registro concreto. */
async function logDe(registroId: string) {
  return db.select().from(changeLog).where(eq(changeLog.registroId, registroId));
}

/** Cada catalogo del molde, con lo minimo que cambia entre uno y otro. */
interface CasoCatalogo {
  /** Titulo legible del bloque describe. */
  titulo: string;
  /** Fabrica del catalogo; recibe la base de prueba. */
  fabrica: (db: Db) => Catalogo<{ nombre: string }>;
  /** Nombre real de la tabla, como llega a change_log.tabla. */
  nombreTabla: string;
  /** Semillas que la migracion deja activas. */
  semillas: string[];
  /** Fragmento del mensaje de error 409 ("una plataforma de pago"). */
  entidad: string;
  /** Una semilla existente, para probar el choque de nombre sin distinguir case. */
  semillaExistente: string;
  /** La misma semilla en otra caja, que debe chocar por el indice lower(nombre). */
  semillaEnOtraCaja: string;
  /** Nombres nuevos que no chocan con ninguna semilla, para crear/editar. */
  nuevos: { crear: string; duplicable: string; editarA: string; desactivar: string };
}

const CATALOGOS: CasoCatalogo[] = [
  {
    titulo: "plataformas de pago",
    fabrica: plataformasDePago,
    nombreTabla: "plataformas_pago",
    semillas: [
      "PayPal",
      "MercadoPago",
      "Zelle",
      "DollarApp",
      "Bancolombia",
      "Global66",
      "Hotmart",
    ],
    entidad: "una plataforma de pago",
    semillaExistente: "PayPal",
    semillaEnOtraCaja: "paypal",
    nuevos: {
      crear: "Wise",
      duplicable: "Payoneer",
      editarA: "Payoneer Global",
      desactivar: "Skrill",
    },
  },
  {
    titulo: "motivos",
    fabrica: motivos,
    nombreTabla: "motivos",
    semillas: [
      "Dinero",
      "Horario",
      "Sin fit",
      "Viaje",
      "Otro programa",
      "Decisión de un tercero",
      "Sin respuesta",
      "Sin motivo",
    ],
    entidad: "un motivo",
    semillaExistente: "Dinero",
    semillaEnOtraCaja: "dinero",
    nuevos: {
      crear: "Miedo",
      duplicable: "Indeciso",
      editarA: "Muy indeciso",
      desactivar: "Distancia",
    },
  },
];

describe.each(CATALOGOS)("molde de catalogo — $titulo", (caso) => {
  it("a. la migracion deja sembradas las semillas activas", async () => {
    const cat = caso.fabrica(db);
    const filas = await cat.listar();
    expect(filas).toHaveLength(caso.semillas.length);
    expect(filas.every((f) => f.activo)).toBe(true);
    expect(filas.map((f) => f.nombre).sort()).toEqual([...caso.semillas].sort());
  });

  it("b. crear agrega una fila y deja change_log con origen app, userId y etiqueta", async () => {
    const cat = caso.fabrica(db);
    const creada = await cat.crear(userId, { nombre: caso.nuevos.crear });

    expect(creada.nombre).toBe(caso.nuevos.crear);
    expect(creada.activo).toBe(true);
    expect(await cat.listar()).toHaveLength(caso.semillas.length + 1);

    const log = await logDe(creada.id);
    // Una fila de change_log por campo parseado no nulo. `motivos` escribe ademas `tipo`
    // (default `perdida`, ticket 103), asi que aqui se mira la fila de `nombre` en vez de
    // exigir que sea la unica; el resto de catalogos solo tienen `nombre`.
    const filaNombre = log.find((l) => l.campo === "nombre");
    expect(filaNombre).toBeDefined();
    expect(filaNombre!.valorAnterior).toBeNull();
    expect(filaNombre!.valorNuevo).toBe(caso.nuevos.crear);
    expect(filaNombre!.origen).toBe("app");
    expect(filaNombre!.userId).toBe(userId);
    expect(filaNombre!.etiqueta).toBe(caso.nuevos.crear);
    expect(filaNombre!.tabla).toBe(caso.nombreTabla);
    expect(log.every((l) => l.userId === userId && l.origen === "app")).toBe(true);
  });

  it("c. crear rechaza input invalido (solo espacios) con ZodError y no escribe nada", async () => {
    const cat = caso.fabrica(db);
    const antes = await cat.listar();

    await expect(cat.crear(userId, { nombre: "   " })).rejects.toBeInstanceOf(ZodError);

    expect(await cat.listar()).toHaveLength(antes.length);
    // Ninguna fila nueva en change_log (solo el usuario, que no toca change_log).
    expect(await db.select().from(changeLog)).toHaveLength(0);
  });

  it("d. crear rechaza un nombre duplicado sin distinguir mayusculas con ErrorDeApp 409", async () => {
    const cat = caso.fabrica(db);
    // La semilla en otra caja choca con la existente por el indice lower(nombre).
    const error = await cat.crear(userId, { nombre: caso.semillaEnOtraCaja }).catch((e) => e);

    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(409);
    expect((error as ErrorDeApp).message).toBe(`Ya existe ${caso.entidad} con ese nombre.`);
    // No se agrego nada.
    expect(await cat.listar()).toHaveLength(caso.semillas.length);
  });

  it("e. editar registra solo los campos que cambiaron; sin cambios no escribe", async () => {
    const cat = caso.fabrica(db);
    const creada = await cat.crear(userId, { nombre: caso.nuevos.duplicable });
    const logTrasCrear = (await logDe(creada.id)).length;

    // Editar con el MISMO nombre: no cambia nada, no escribe en change_log.
    await cat.editar(userId, creada.id, { nombre: caso.nuevos.duplicable });
    expect(await logDe(creada.id)).toHaveLength(logTrasCrear);

    // Editar con un nombre distinto: registra solo el campo 'nombre'.
    const editada = await cat.editar(userId, creada.id, { nombre: caso.nuevos.editarA });
    expect(editada.nombre).toBe(caso.nuevos.editarA);

    const log = await logDe(creada.id);
    const cambioNombre = log.filter(
      (l) => l.campo === "nombre" && l.valorAnterior === caso.nuevos.duplicable,
    );
    expect(cambioNombre).toHaveLength(1);
    expect(cambioNombre[0].valorNuevo).toBe(caso.nuevos.editarA);
    expect(cambioNombre[0].userId).toBe(userId);
  });

  it("f. editar un id inexistente lanza ErrorDeApp 404", async () => {
    const cat = caso.fabrica(db);
    const error = await cat
      .editar(userId, "00000000-0000-0000-0000-000000000000", { nombre: "X" })
      .catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(404);
  });

  it("g. desactivar no borra la fila, la marca inactiva y registra activo true->false; dos veces no duplica", async () => {
    const cat = caso.fabrica(db);
    const creada = await cat.crear(userId, { nombre: caso.nuevos.desactivar });

    await cat.desactivar(userId, creada.id);

    // Sigue existiendo en la base (no DELETE), pero inactiva.
    const todas = await cat.listar();
    const enTodas = todas.find((f) => f.id === creada.id);
    expect(enTodas).toBeDefined();
    expect(enTodas!.activo).toBe(false);

    // Desaparece de los activos.
    const activas = await cat.listar({ soloActivos: true });
    expect(activas.find((f) => f.id === creada.id)).toBeUndefined();

    // Registro del cambio de activo.
    const cambiosActivo = (await logDe(creada.id)).filter((l) => l.campo === "activo");
    expect(cambiosActivo).toHaveLength(1);
    expect(cambiosActivo[0].valorAnterior).toBe("true");
    expect(cambiosActivo[0].valorNuevo).toBe("false");

    // Desactivar de nuevo no escribe otro registro.
    await cat.desactivar(userId, creada.id);
    expect((await logDe(creada.id)).filter((l) => l.campo === "activo")).toHaveLength(1);
  });

  it("h. borrarSiNoSeUso borra de verdad una fila sin referencias y lo deja en change_log", async () => {
    const cat = caso.fabrica(db);
    const creada = await cat.crear(userId, { nombre: caso.nuevos.duplicable });
    const idCreada = creada.id;

    const resultado = await cat.borrarSiNoSeUso(userId, idCreada);
    expect(resultado).toEqual({ borrado: true });

    // Desaparecio de verdad: ya no esta en el listado (a diferencia de desactivar).
    const todas = await cat.listar();
    expect(todas.find((f) => f.id === idCreada)).toBeUndefined();

    // La unica huella que queda es la fila de change_log del borrado.
    const log = await logDe(idCreada);
    const borrado = log.filter((l) => l.campo === "borrado");
    expect(borrado).toHaveLength(1);
    expect(borrado[0].valorAnterior).toBe(caso.nuevos.duplicable);
    expect(borrado[0].valorNuevo).toBeNull();
    expect(borrado[0].etiqueta).toBe(caso.nuevos.duplicable);
    expect(borrado[0].userId).toBe(userId);
    expect(borrado[0].tabla).toBe(caso.nombreTabla);
  });
});

/**
 * El guardian estatico del ticket 011 exigia que el molde NUNCA borrara. El ticket 030
 * lo enmienda (ADR 0026 punto 6): el molde SI borra, pero SOLO por `borrarSiNoSeUso` y
 * SOLO cuando no hay referencias. La garantia que protege el historial se conserva
 * afinada, no aflojada: (1) el único archivo de `lib/catalogo/` que contiene un DELETE
 * es `molde.ts` —ningún catálogo concreto borra a mano—, y (2) ese DELETE vive dentro
 * de `borrarSiNoSeUso`, que cuenta referencias antes.
 */
/**
 * Las tablas PUENTE cuyo borrado se permite fuera del molde, en minusculas (el
 * guardian lee el archivo en minusculas). Una puente no es una fila de catalogo: no
 * la referencia nadie y su unico contenido es "estos dos estan vinculados", asi que
 * quitar el vinculo es la operacion, no una perdida de historial. Agregar una tabla
 * a esta lista es una decision consciente, no un descuido que pasa en silencio.
 */
const TABLAS_PUENTE_BORRABLES = [
  "plataformasprograma",
  "usuariosprogramasalcance",
  // Los correos de Calendly adicionales de una membresia: solo vinculan membresia y correo, y
  // `usuarios.ts` deja el rastro en change_log al quitarlos.
  "miembrosprogramacalendlyextra",
  // Los WhatsApp de una persona (ticket 408): nadie los referencia y `usuarios.ts` deja el rastro en
  // change_log al quitarlos; los avisos ya enviados guardan el numero como texto, no una FK.
  "usuarioswhatsapp",
];

describe("guardian estatico — el molde solo borra por borrarSiNoSeUso", () => {
  it("h2. el unico archivo de lib/catalogo/ con un DELETE es molde.ts", () => {
    const dir = fileURLToPath(new URL("../lib/catalogo", import.meta.url));
    const archivos = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith(".ts"))
      .map((e) => path.join(dir, e.name));

    expect(archivos.length).toBeGreaterThan(0);

    for (const archivo of archivos) {
      const base = path.basename(archivo);
      const contenido = fs.readFileSync(archivo, "utf8").toLowerCase();
      const borra = contenido.includes(".delete(") || contenido.includes("delete from");
      if (base === "molde.ts") {
        // El molde SI borra, pero ese DELETE tiene que estar dentro de borrarSiNoSeUso.
        //
        // 🩸 La primera version de esta rama solo pedia que el archivo CONTUVIERA la
        // cadena "borrarsinoseuso", y eso no probaba nada: el archivo la contiene
        // siempre, porque ahi se define la funcion. Se comprobo inyectando un
        // `db.delete()` clandestino en otro metodo del molde y el guardian paso en
        // verde. Un guardian que no se puede hacer fallar es decoracion.
        //
        // Ahora se exige lo que de verdad importa: UN solo DELETE en todo el archivo,
        // y que caiga DESPUES del comienzo de `borrarSiNoSeUso`. Cualquier borrado
        // nuevo en otro metodo rompe una de las dos.
        const cuantosDelete = contenido.split(".delete(").length - 1;
        expect(cuantosDelete, "el molde debe tener exactamente UN .delete(").toBe(1);
        expect(contenido, "el molde no usa SQL crudo para borrar").not.toContain("delete from");

        const inicioDeLaFuncion = contenido.indexOf("async borrarsinoseuso");
        expect(inicioDeLaFuncion, "borrarSiNoSeUso debe existir en el molde").toBeGreaterThan(-1);
        expect(
          contenido.indexOf(".delete("),
          "el DELETE del molde esta FUERA de borrarSiNoSeUso",
        ).toBeGreaterThan(inicioDeLaFuncion);
      } else if (borra) {
        // La UNICA excepcion, nombrada: una TABLA PUENTE (ADR 0034). Desasociar una
        // plataforma de un programa borra la fila puente, y eso es honesto: nadie la
        // referencia —ninguna venta ni abono apunta a un vinculo—, asi que no hay
        // historial que proteger, que es lo que el "nunca se borra" del ADR 0012
        // cuida. El rastro queda en change_log.
        //
        // La regla NO se afloja a "plataformas.ts puede borrar": se exige que CADA
        // DELETE del archivo caiga sobre una tabla puente de la lista. Un
        // `.delete(plataformasPago)` clandestino en el mismo archivo sigue cayendo,
        // que es el bug que este guardian existe para atajar.
        expect(contenido, `${base} no usa SQL crudo para borrar`).not.toContain("delete from");
        const objetivos = [...contenido.matchAll(/\.delete\(\s*([a-z0-9_]+)/g)].map((m) => m[1]);
        expect(objetivos.length, `${base}: no se pudo leer el objetivo del DELETE`).toBeGreaterThan(
          0,
        );
        for (const objetivo of objetivos) {
          expect(
            TABLAS_PUENTE_BORRABLES,
            `${base} borra ${objetivo}, que no es una tabla puente; el borrado de un catalogo vive en el molde`,
          ).toContain(objetivo);
        }
      }
    }
  });
});

describe("motivos declara quien lo usa (ADR 0026 punto 6)", () => {
  it("un motivo usado por una llamada no se borra: devuelve el conteo", async () => {
    const cat = motivos(db);
    const m = await cat.crear(userId, { nombre: "Motivo usado", tipo: "perdida" });
    const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "prog-motivo", nombre: "P" }).returning();
    await db.insert(calls).values({ programId: p.id, motivoId: m.id });
    expect(await cat.borrarSiNoSeUso(userId, m.id)).toEqual({ borrado: false, referencias: 1 });
  });

  it("fails if deactivating or deleting the last active motivo of a list a stage arrow requires succeeds (a_futuro unreachable)", async () => {
    const cat = motivos(db);
    const unico = await cat.crear(userId, { nombre: "Solo de la lista", tipo: "a_futuro" });
    const rechazo = await cat.desactivar(userId, unico.id).catch((e) => e);
    expect(rechazo).toBeInstanceOf(ErrorDeApp);
    expect((rechazo as ErrorDeApp).status).toBe(409);
    expect((rechazo as ErrorDeApp).message).toContain("A futuro");
    expect(await cat.borrarSiNoSeUso(userId, unico.id).catch((e) => e)).toBeInstanceOf(ErrorDeApp);

    await cat.crear(userId, { nombre: "Segundo de la lista", tipo: "a_futuro" });
    expect((await cat.desactivar(userId, unico.id)).activo).toBe(false);
  });

  it("uno sin usar si se borra", async () => {
    const cat = motivos(db);
    await cat.crear(userId, { nombre: "Otro de su lista", tipo: "reagenda" });
    const m = await cat.crear(userId, { nombre: "Motivo libre", tipo: "reagenda" });
    expect(await cat.borrarSiNoSeUso(userId, m.id)).toEqual({ borrado: true });
  });
});
