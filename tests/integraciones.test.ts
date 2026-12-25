import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { changeLog, cuentasPublicitarias, integraciones, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { configurarMetaCapi, credencialesKapso, estadoDeIntegraciones, guardarIntegracion, probarIntegracionGuardada, registrarPruebaMetaCapi } from "@/lib/integraciones";
import { sincronizarPauta } from "@/lib/pauta/sincronizar";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { sembrarIntegracion } from "./helpers/integracion-de-prueba";

let db: Db;
let vaciar: () => Promise<void>;
let cerrar: () => Promise<void>;
let actorId: string;
let programId: string;

beforeAll(async () => {
  ({ db, vaciar, cerrar } = await crearBaseReutilizable());
});
beforeEach(async () => {
  await vaciar();
  const [actor] = await db.insert(users).values({ email: "integraciones@retia.test", rol: "gerente" }).returning();
  actorId = actor.id;
  const [programa] = await db.insert(programs).values({
    ...PROGRAMA_DE_PRUEBA, slug: "integraciones", nombre: "Integraciones",
  }).returning();
  programId = programa.id;
});
afterAll(async () => cerrar());

function fetchTypeform(alias = "retia") {
  return vi.fn(async () => Response.json({ alias })) as typeof globalThis.fetch;
}

describe("integraciones por programa", () => {
  it("prueba antes de guardar, conserva config segura y oculta el valor en change_log", async () => {
    const secreto = "token-que-no-debe-aparecer";
    await guardarIntegracion(db, actorId, programId, "typeform", secreto, fetchTypeform("equipo-retia"));
    const [fila] = await db.select().from(integraciones);
    expect(fila).toMatchObject({ tipo: "typeform", config: { alias: "equipo-retia" } });
    expect(fila.probadaEn).toBeInstanceOf(Date);
    const rastro = await db.select().from(changeLog);
    expect(JSON.stringify(rastro)).not.toContain(secreto);
    expect(rastro[0]).toMatchObject({ campo: "secretos.token", valorNuevo: "(oculto)" });
  });

  it("un probe fallido no escribe nada", async () => {
    const f = vi.fn(async () => new Response("no", { status: 401 })) as typeof globalThis.fetch;
    await expect(guardarIntegracion(db, actorId, programId, "typeform", "invalido", f)).rejects.toMatchObject({ status: 422 });
    expect(await db.select().from(integraciones)).toHaveLength(0);
    expect(await db.select().from(changeLog)).toHaveLength(0);
  });

  it("Meta CAPI valida el dataset y no se enciende antes del evento de prueba", async () => {
    const f = vi.fn(async () => Response.json({ id: "123", name: "Dataset Retia" })) as typeof globalThis.fetch;
    await guardarIntegracion(db, actorId, programId, "meta_capi", "token-capi", f, {
      datasetId: "123", encendido: false,
    });
    expect(f).toHaveBeenCalledWith("https://graph.facebook.com/v26.0/123?fields=id,name", {
      headers: { Authorization: "Bearer token-capi" },
    });
    await expect(configurarMetaCapi(db, actorId, programId, { encendido: true }))
      .rejects.toMatchObject({ status: 422 });
    await registrarPruebaMetaCapi(db, actorId, programId, new Date("2026-10-20T15:00:00Z"));
    await configurarMetaCapi(db, actorId, programId, { encendido: true });
    const [fila] = await db.select().from(integraciones);
    expect(fila.config).toMatchObject({ datasetId: "123", dataset: "Dataset Retia", encendido: true });
  });

  it("Meta CAPI conecta con un token que no puede leer el dataset y sigue exigiendo la prueba", async () => {
    const f = vi.fn(async () => Response.json({ error: { code: 100 } }, { status: 400 })) as typeof globalThis.fetch;
    await guardarIntegracion(db, actorId, programId, "meta_capi", "token-solo-envio", f, { datasetId: "123" });
    const [fila] = await db.select().from(integraciones);
    expect(fila.config).toMatchObject({ datasetId: "123", dataset: "Dataset", encendido: false });
    await expect(configurarMetaCapi(db, actorId, programId, { encendido: true }))
      .rejects.toMatchObject({ status: 422 });
  });

  it("reconectar Meta CAPI apaga el envío y borra la prueba anterior", async () => {
    const f = vi.fn(async (url: string | URL | Request) => {
      const id = String(url).includes("/456?") ? "456" : "123";
      return Response.json({ id, name: `Dataset ${id}` });
    }) as typeof globalThis.fetch;
    await guardarIntegracion(db, actorId, programId, "meta_capi", "token-uno", f, { datasetId: "123" });
    await registrarPruebaMetaCapi(db, actorId, programId, new Date("2026-10-20T15:00:00Z"));
    await configurarMetaCapi(db, actorId, programId, { encendido: true });

    await guardarIntegracion(db, actorId, programId, "meta_capi", "token-dos", f, { datasetId: "456" });
    const [fila] = await db.select().from(integraciones);
    expect(fila.config).toMatchObject({ datasetId: "456", dataset: "Dataset 456", encendido: false, ultimaPruebaEn: null });
    await expect(configurarMetaCapi(db, actorId, programId, { encendido: true }))
      .rejects.toMatchObject({ status: 422 });
  });

  it("encender Meta CAPI después de la prueba registra solo el cambio de encendido", async () => {
    const f = vi.fn(async () => Response.json({ id: "123", name: "Dataset Retia" })) as typeof globalThis.fetch;
    await guardarIntegracion(db, actorId, programId, "meta_capi", "token-capi", f, { datasetId: "123" });
    await registrarPruebaMetaCapi(db, actorId, programId, new Date("2026-10-20T15:00:00Z"));
    const antes = await db.select().from(changeLog);

    await configurarMetaCapi(db, actorId, programId, { encendido: true });

    const despues = await db.select().from(changeLog);
    expect(despues).toHaveLength(antes.length + 1);
    expect(despues.at(-1)).toMatchObject({ campo: "encendido", valorAnterior: "false", valorNuevo: "true" });
  });

  it("reemplazar el token de Calendly conserva la clave de firma", async () => {
    await sembrarIntegracion(db, programId, "calendly", { token: "anterior", claveFirma: "firma" });
    const f = vi.fn(async () => Response.json({ resource: { current_organization: "https://api.calendly.com/organizations/1" } })) as typeof globalThis.fetch;
    await guardarIntegracion(db, actorId, programId, "calendly", "nuevo", f);
    const [fila] = await db.select().from(integraciones);
    expect(fila.secretos).toEqual({ token: "nuevo", claveFirma: "firma" });
  });

  it("el estado no contiene el secreto y conserva el orden del registro", async () => {
    await sembrarIntegracion(db, programId, "dapta", { llaveApi: "ultrasecreta" }, { cuenta: "Retia" });
    const estado = await estadoDeIntegraciones(db, programId);
    expect(estado.map((fila) => fila.tipo)).toEqual(["dapta", "typeform", "calendly", "meta", "meta_capi", "hotmart", "kapso"]);
    expect(JSON.stringify(estado)).not.toContain("ultrasecreta");
  });

  it("probar un secreto guardado marca probada_en, actualiza config y no toca secretos ni change_log", async () => {
    await sembrarIntegracion(db, programId, "typeform", { token: "secreto-vivo" }, { alias: "viejo" });
    const config = await probarIntegracionGuardada(db, actorId, programId, "typeform", fetchTypeform("al-dia"));
    expect(config).toEqual({ alias: "al-dia" });
    const [fila] = await db.select().from(integraciones);
    expect(fila.probadaEn).toBeInstanceOf(Date);
    expect(fila.config).toEqual({ alias: "al-dia" });
    expect(fila.secretos).toEqual({ token: "secreto-vivo" });
    expect(await db.select().from(changeLog)).toHaveLength(0);
  });

  it("si la prueba del secreto guardado falla, borra probada_en y no cambia secretos ni config", async () => {
    await sembrarIntegracion(db, programId, "typeform", { token: "secreto-muerto" }, { alias: "viejo" });
    await db.update(integraciones).set({ probadaEn: new Date() });
    const f = vi.fn(async () => new Response("no", { status: 401 })) as typeof globalThis.fetch;
    await expect(probarIntegracionGuardada(db, actorId, programId, "typeform", f)).rejects.toMatchObject({ status: 422 });
    const [fila] = await db.select().from(integraciones);
    expect(fila.probadaEn).toBeNull();
    expect(fila.secretos).toEqual({ token: "secreto-muerto" });
    expect(fila.config).toEqual({ alias: "viejo" });
    expect(await db.select().from(changeLog)).toHaveLength(0);
  });

  it("probar sin integración guardada responde 422 y no escribe nada", async () => {
    await expect(probarIntegracionGuardada(db, actorId, programId, "typeform", fetchTypeform()))
      .rejects.toMatchObject({ status: 422 });
    expect(await db.select().from(integraciones)).toHaveLength(0);
    expect(await db.select().from(changeLog)).toHaveLength(0);
  });

  // Falla si dos programas quedan con el mismo número (uno les escribiría a los leads del otro) o si la llave sale en el estado o el rastro.
  it("un número de WhatsApp es de un solo programa y su llave no sale en ninguna parte", async () => {
    const [otro] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "otro-numero", nombre: "Otro" }).returning();
    const llave = "llave-de-kapso-oculta";
    const f = vi.fn(async () => Response.json({ data: { phone_number_id: "123", business_account_id: "456" } })) as unknown as typeof globalThis.fetch;
    await guardarIntegracion(db, actorId, programId, "kapso", llave, f, { phoneNumberId: "123" });
    expect(await credencialesKapso(db, programId)).toEqual({ llaveApi: llave, phoneNumberId: "123", wabaId: "456" });

    const choque = await guardarIntegracion(db, actorId, otro.id, "kapso", llave, f, { phoneNumberId: "123" }).then(() => null, (e: unknown) => e);
    expect(choque).toMatchObject({ status: 409, message: "Ese número ya está conectado en otro programa." });
    expect(await credencialesKapso(db, otro.id)).toBeNull();
    const visible = [await estadoDeIntegraciones(db, programId), await db.select().from(changeLog), String(choque)];
    expect(JSON.stringify(visible)).not.toContain(llave);
  });

  it("una cuenta sin token reporta error y las demás se siguen procesando", async () => {
    const [otro] = await db.insert(programs).values({
      ...PROGRAMA_DE_PRUEBA, slug: "otro", nombre: "Otro",
    }).returning();
    await db.insert(cuentasPublicitarias).values([
      { idMeta: "sin-token", programId, nombre: "Cuenta A", moneda: "COP", zonaHoraria: "America/Bogota" },
      { idMeta: "con-token", programId: otro.id, nombre: "Cuenta B", moneda: "COP", zonaHoraria: "America/Bogota" },
    ]);
    const token = "meta-secreto";
    const f = vi.fn(async (entrada: string | URL | Request) => {
      const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
      if (url.pathname.endsWith("/campaigns") || url.pathname.endsWith("/adsets") || url.pathname.endsWith("/ads") || url.pathname.endsWith("/insights")) {
        return Response.json({ data: [] });
      }
      return Response.json({ error: { message: "inesperada" } }, { status: 404 });
    }) as typeof globalThis.fetch;
    const resultado = await sincronizarPauta(db, {
      tokens: new Map([[otro.id, token]]), hoy: "2026-10-19", disparadaPor: "manual", f,
    });
    expect(resultado).toMatchObject({ estado: "error" });
    expect(resultado.error).toContain("Cuenta A: el programa no tiene Meta conectado en Integraciones.");
    expect(f).toHaveBeenCalled();
  });
});
