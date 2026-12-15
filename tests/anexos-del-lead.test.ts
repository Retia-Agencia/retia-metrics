import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { archivoDelPrograma } from "@/lib/archivos";
import { archivos, changeLog, deals, leadAnexos, leads, miembrosPrograma, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { agregarArchivo, agregarNota, nombreDeAnexo, pedirSubidaDeAnexo, quitarAnexo } from "@/lib/leads/anexos";
import { anexosDelLead } from "@/lib/queries/anexos-del-lead";
import { AlmacenEnMemoria } from "./helpers/almacen-en-memoria";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * Ticket 569: las notas y los archivos de la persona. Un test por comportamiento, cada uno con el bug que atrapa.
 */

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);

type Rol = "closer" | "customer_success" | "gerente";

describe("anexos de la persona", () => {
  let db: Db;
  let cerrar: () => Promise<void>;
  let vaciar: () => Promise<void>;
  let almacen: AlmacenEnMemoria;
  let programId: string;
  let leadId: string;
  let closerDueno: string;
  let closerAjeno: string;
  let csConMembresia: string;
  let csSinMembresia: string;

  beforeAll(async () => {
    ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  });
  afterAll(async () => {
    await cerrar();
  });

  beforeEach(async () => {
    await vaciar();
    almacen = new AlmacenEnMemoria();
    const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "p", nombre: "P" }).returning();
    programId = p.id;
    const crear = async (email: string, rol: Rol, conMembresia: boolean) => {
      const [u] = await db.insert(users).values({ email, rol }).returning();
      if (conMembresia) await db.insert(miembrosPrograma).values({ userId: u.id, programId });
      return u.id;
    };
    closerDueno = await crear("dueno@retiagrowth.com", "closer", true);
    closerAjeno = await crear("ajeno@retiagrowth.com", "closer", true);
    csConMembresia = await crear("cs@retiagrowth.com", "customer_success", true);
    csSinMembresia = await crear("cs-fuera@retiagrowth.com", "customer_success", false);
    const [l] = await db
      .insert(leads)
      .values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: "ana@correo.co", nombre: "Ana" })
      .returning();
    leadId = l.id;
    await db.insert(deals).values({ leadId, programId, etapa: "ganado_parcial", ownerUserId: closerDueno });
  });

  const como = (userId: string, rol: Rol) => ({ userId, rol, operaComoCloser: false });

  /** Pide la subida como lo haría la pantalla y deja el archivo en el almacén, listo para confirmarse. */
  async function subir(userId: string, rol: Rol) {
    const { archivoId, subida } = await pedirSubidaDeAnexo(db, almacen, como(userId, rol), { leadId, tipoMime: "image/png", bytes: PNG.byteLength });
    await almacen.escribir(subida.url.replace("memoria://subida/", ""), PNG);
    return archivoId;
  }

  it("quien trabaja a la persona o es su customer success con membresía agrega y quita; el closer ajeno y el customer success sin membresía, no", async () => {
    // Bug: abrir la escritura a cualquier rol que ve la ficha, o dejar que alguien sin permiso suba el archivo antes de que se rechace.
    const { anexoId: nota } = await agregarNota(db, como(closerDueno, "closer"), { leadId, nota: "Falta el RUT" });
    const archivoId = await subir(csConMembresia, "customer_success");
    const { anexoId: archivo } = await agregarArchivo(db, almacen, como(csConMembresia, "customer_success"), { leadId, archivoId, nombre: "RUT.pdf" });

    await expect(agregarNota(db, como(closerAjeno, "closer"), { leadId, nota: "x" })).rejects.toMatchObject({ status: 403 });
    await expect(pedirSubidaDeAnexo(db, almacen, como(closerAjeno, "closer"), { leadId, tipoMime: "image/png", bytes: 10 })).rejects.toMatchObject({ status: 403 });
    await expect(quitarAnexo(db, como(closerAjeno, "closer"), { anexoId: nota })).rejects.toMatchObject({ status: 403 });
    // Fuera de su alcance la persona no existe (ADR 0048): 404, no 403.
    await expect(agregarNota(db, como(csSinMembresia, "customer_success"), { leadId, nota: "x" })).rejects.toMatchObject({ status: 404 });
    await expect(quitarAnexo(db, como(csSinMembresia, "customer_success"), { anexoId: archivo })).rejects.toMatchObject({ status: 404 });
    expect(await anexosDelLead(db, leadId)).toHaveLength(2);

    await quitarAnexo(db, como(closerDueno, "closer"), { anexoId: archivo });
    await quitarAnexo(db, como(csConMembresia, "customer_success"), { anexoId: nota });
    expect(await anexosDelLead(db, leadId)).toHaveLength(0);
  });

  it("no se adjunta un archivo de otro programa, subido por otra persona, ni el mismo dos veces", async () => {
    // Bug: abrir en la ficha de una persona un archivo ajeno (de otro programa o de lo que subió otra persona) o repetirlo,
    // lo que además reventaba con el índice único como un error 500.
    const [otro] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "q", nombre: "Q" }).returning();
    const deOtroPrograma = "a1a1a1a1-1111-4111-8111-111111111111";
    await db.insert(archivos).values({ id: deOtroPrograma, programId: otro.id, ruta: "q/archivo.png", tipoMime: "image/png", bytes: PNG.byteLength, subidoPorUserId: closerDueno });
    await almacen.escribir("q/archivo.png", PNG);
    await expect(agregarArchivo(db, almacen, como(closerDueno, "closer"), { leadId, archivoId: deOtroPrograma, nombre: "ajeno.png" })).rejects.toMatchObject({ status: 404 });

    const deOtraPersona = await subir(csConMembresia, "customer_success");
    await expect(agregarArchivo(db, almacen, como(closerDueno, "closer"), { leadId, archivoId: deOtraPersona, nombre: "x.png" })).rejects.toMatchObject({ status: 403 });
    expect(await anexosDelLead(db, leadId)).toHaveLength(0);

    const propio = await subir(closerDueno, "closer");
    await agregarArchivo(db, almacen, como(closerDueno, "closer"), { leadId, archivoId: propio, nombre: "RUT.png" });
    await expect(agregarArchivo(db, almacen, como(closerDueno, "closer"), { leadId, archivoId: propio, nombre: "RUT.png" })).rejects.toMatchObject({ status: 409 });
    expect(await anexosDelLead(db, leadId)).toHaveLength(1);
  });

  it("un anexo quitado no sale en la lista ni abre su archivo, y quitarlo otra vez es 404; lo demás sigue y todo deja rastro", async () => {
    // Bug: quitar solo escondía el botón: la lista lo seguía mostrando o el enlace del archivo seguía abriendo.
    const { anexoId: nota } = await agregarNota(db, como(closerDueno, "closer"), { leadId, nota: "  Línea 1\nLínea 2  " });
    const archivoId = await subir(closerDueno, "closer");
    const { anexoId: archivo } = await agregarArchivo(db, almacen, como(closerDueno, "closer"), { leadId, archivoId, nombre: "RUT.pdf" });
    const conservado = await subir(closerDueno, "closer");
    const { anexoId: otro } = await agregarArchivo(db, almacen, como(closerDueno, "closer"), { leadId, archivoId: conservado, nombre: "Cédula.png" });

    const antes = await anexosDelLead(db, leadId);
    expect(antes.map((a) => a.id)).toEqual([otro, archivo, nota]);
    expect(antes[2]).toMatchObject({ nota: "Línea 1\nLínea 2", autor: "dueno@retiagrowth.com" });
    expect(await archivoDelPrograma(db, archivoId, programId)).toBe(true);

    await quitarAnexo(db, como(closerDueno, "closer"), { anexoId: archivo });
    await quitarAnexo(db, como(closerDueno, "closer"), { anexoId: nota });
    expect((await anexosDelLead(db, leadId)).map((a) => a.id)).toEqual([otro]);
    expect(await archivoDelPrograma(db, archivoId, programId)).toBe(false);
    expect(await archivoDelPrograma(db, conservado, programId)).toBe(true);
    await expect(quitarAnexo(db, como(closerDueno, "closer"), { anexoId: archivo })).rejects.toMatchObject({ status: 404 });
    // Bug: si ese mismo archivo es el comprobante de un abono, quitar el anexo dejaba el comprobante sin abrir.
    const [deal] = await db.select({ id: deals.id }).from(deals).where(eq(deals.leadId, leadId));
    await abonoDePrueba(db, { dealId: deal.id, programId, fecha: "2026-11-03", monto: "50", moneda: "USD", comprobanteArchivoId: archivoId });
    expect(await archivoDelPrograma(db, archivoId, programId)).toBe(true);

    const quitado = await db.select().from(leadAnexos).where(eq(leadAnexos.id, archivo));
    expect(quitado[0]).toMatchObject({ anuladoPor: closerDueno });
    const rastro = await db.select().from(changeLog).where(and(eq(changeLog.tabla, "lead_anexos"), eq(changeLog.registroId, archivo), eq(changeLog.campo, "anuladoPor")));
    expect(rastro.map((r) => r.userId)).toEqual([closerDueno]);
  });

  it("el nombre del archivo sale sin caracteres de control, recortado a 200 y nunca vacío", () => {
    // Bug: un nombre con saltos de línea o sin nada rompe la lista y el nombre de la copia en Drive.
    expect(nombreDeAnexo("  RUT\n2026\u0000.pdf ")).toBe("RUT2026.pdf");
    expect(nombreDeAnexo("a".repeat(300))).toHaveLength(200);
    expect(nombreDeAnexo(" \n\t ")).toBe("Archivo");
  });
});
