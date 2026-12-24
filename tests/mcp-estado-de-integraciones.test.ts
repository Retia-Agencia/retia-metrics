import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { changeLog, cuentasPublicitarias, integraciones, mcpVistasPrevias, miembrosPrograma, pautaSincronizaciones, programs, sources, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { Rol } from "@/lib/auth/roles";
import { eventosDeMembresia } from "@/lib/calendly/eventos-de-membresia";
import { ejecutarHerramienta, type ContextoMcp } from "@/lib/mcp/herramientas";
import { confirmarCambioMcp, prepararAccionMcp } from "@/lib/mcp/herramientas/acciones";
import { estadoDeIntegracionesMcp } from "@/lib/mcp/herramientas/integraciones";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { sembrarIntegracion } from "./helpers/integracion-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

const SECRETOS = {
  dapta: "dapta-7Kq2Xv9LmZ4t", typeform: "tfp-3Rw8Yb6NcJ1s", calendly: "cal-5Hd0Qe7PgU2x", firma: "firma-9Va4Tk1WfB6m",
  meta: "EAAG8Zn3Cj5RyL0o", meta_capi: "EAAC2Mx7Sp4DuI9h", hotmart: "hottok-6Gb1Of8AqE3w", kapso: "kapso-4Zs9Lp3VhM7c", fuente: "fuente-0Lr5Jt2KzN7y",
};
const PEDAZOS = Object.values(SECRETOS).flatMap((secreto) =>
  Array.from({ length: secreto.length - 7 }, (_, i) => secreto.slice(i, i + 8)));

let db: Db;
let cerrar: () => Promise<void>;
let gerenteId: string;
let closerId: string;
let cuentaPropia: string;
let cuentaAjena: string;

beforeAll(async () => {
  let vaciar: () => Promise<void>;
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  estado.db = db;
  await vaciar();
  vi.stubEnv("AUTH_URL", "http://localhost:3000");
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "conexiones", nombre: "Conexiones" }).returning();
  const [gerente, closer, otro] = await db.insert(users).values([
    { email: "gerente@retia.test", rol: "gerente" },
    { email: "closer@retia.test", rol: "closer" },
    { email: "otro-closer@retia.test", rol: "closer" },
  ]).returning();
  [gerenteId, closerId] = [gerente.id, closer.id];
  const [propia, ajena] = await db.insert(miembrosPrograma).values([
    { userId: closer.id, programId: programa.id, calendlyEmail: "closer@calendly.test", calendlyEventType: "https://api.calendly.com/event_types/MIO" },
    { userId: otro.id, programId: programa.id, calendlyEmail: "otro@calendly.test" },
  ]).returning();
  [cuentaPropia, cuentaAjena] = [propia.id, ajena.id];
  await sembrarIntegracion(db, programa.id, "dapta", { llaveApi: SECRETOS.dapta });
  await sembrarIntegracion(db, programa.id, "typeform", { token: SECRETOS.typeform });
  await sembrarIntegracion(db, programa.id, "calendly", { token: SECRETOS.calendly, claveFirma: SECRETOS.firma });
  await sembrarIntegracion(db, programa.id, "meta", { token: SECRETOS.meta });
  await sembrarIntegracion(db, programa.id, "meta_capi", { token: SECRETOS.meta_capi }, { datasetId: "123" });
  await sembrarIntegracion(db, programa.id, "hotmart", { hottok: SECRETOS.hotmart });
  await sembrarIntegracion(db, programa.id, "kapso", { llaveApi: SECRETOS.kapso }, { phoneNumberId: "123", wabaId: "456" });
  await db.insert(sources).values({ programId: programa.id, nombre: "Formulario", tipo: "webhook", proveedor: "typeform", secretoWebhook: SECRETOS.fuente });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
afterAll(async () => { estado.db = null; vi.unstubAllEnvs(); await cerrar(); });

function consultar(id: string, rol: Rol, entrada: { probar?: boolean; eventos_de?: string } = {}) {
  const contexto = {
    db, tokenId: "test", escritura: false, rol,
    session: { expires: "2099-01-01T00:00:00Z", user: { id, rol, operaComoCloser: false, closerId: null, alcanceLimitado: false } },
  } as unknown as ContextoMcp;
  return ejecutarHerramienta(estadoDeIntegracionesMcp, contexto, { programa: "conexiones", probar: false, ...entrada });
}

describe("estado_de_integraciones", () => {
  // Falla si un secreto, o un pedazo, llega a la respuesta por el error de un proveedor; o si una lectura cambia lo que la pantalla da por probado.
  it("probar dice por qué falla cada conexión, sin ningún secreto y sin escribir", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL, init?: { headers?: Record<string, string> }) => {
      const token = init?.headers?.Authorization?.replace("Bearer ", "") ?? "";
      if (String(url).includes("calendly")) throw new TypeError(`"Bearer ${token}" is an invalid header value`);
      return Response.json({ error: { message: `Malformed access token ${token}, starts with ${token.slice(0, 10)}` } }, { status: 400 });
    }));
    const antes = await db.select().from(integraciones);
    const respuesta = await consultar(gerenteId, "gerente", { probar: true });

    const completa = JSON.stringify(respuesta);
    expect(PEDAZOS.filter((pedazo) => completa.includes(pedazo))).toEqual([]);
    const { integraciones: filas } = estadoDeIntegracionesMcp.salida.parse(respuesta.estructurado) as { integraciones: { nombre: string; prueba: { resultado: string; detalle: string } }[] };
    expect(Object.fromEntries(filas.map((fila) => [fila.nombre, fila.prueba.resultado]))).toMatchObject({
      Dapta: "falla", Typeform: "falla", Calendly: "falla", Meta: "falla", "Meta CAPI": "sin_prueba", Hotmart: "sin_prueba", Kapso: "falla",
    });
    for (const nombre of ["Calendly", "Meta"]) expect(filas.find((fila) => fila.nombre === nombre)?.prueba.detalle).toContain("(oculto)");
    expect(await db.select().from(integraciones)).toEqual(antes);
  });

  // Falla si un proveedor que nunca contesta deja sin respuesta a las demás conexiones.
  it("un proveedor colgado vence en su fila y las demás responden", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const proveedor = vi.fn(async (url: string | URL) =>
      String(url).includes("calendly") ? new Promise<Response>(() => {}) : Response.json({}, { status: 401 }));
    vi.stubGlobal("fetch", proveedor);
    const consulta = consultar(gerenteId, "gerente", { probar: true });
    await vi.waitFor(() => expect(proveedor.mock.calls.some(([url]) => String(url).includes("calendly"))).toBe(true), { interval: 10 });
    await vi.advanceTimersByTimeAsync(20_000);

    const { integraciones: filas } = (await consulta).estructurado as { integraciones: { nombre: string; prueba: { resultado: string; detalle: string } }[] };
    expect(filas.find((fila) => fila.nombre === "Dapta")?.prueba.resultado).toBe("falla");
    expect(filas.filter((fila) => fila.prueba.detalle.includes("no respondió a tiempo")).map((fila) => fila.nombre)).toEqual(["Calendly"]);
  });

  // Falla si un closer lee la configuración del programa o los eventos de Calendly de otro, también forjando la acción de la pantalla.
  it("el closer solo ve su propia cuenta de Calendly y sus eventos", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
      const ruta = new URL(url).pathname;
      if (ruta === "/users/me") return Response.json({ resource: { current_organization: "https://api.calendly.com/organizations/O" } });
      if (ruta === "/organization_memberships") return Response.json({ collection: [{ user: { uri: "https://api.calendly.com/users/U" } }] });
      return Response.json({ collection: [{ uri: "https://api.calendly.com/event_types/MIO", name: "Llamada", active: true }] });
    }));
    const { estructurado } = await consultar(closerId, "closer", { eventos_de: cuentaPropia });
    expect(estructurado).toMatchObject({
      integraciones: null, fuentes: null,
      cuentas_de_calendly: [{ id: cuentaPropia, tiene_evento: true }],
      eventos: [{ nombre: "Llamada", asignado: true }],
    });
    await expect(consultar(closerId, "closer", { eventos_de: cuentaAjena })).rejects.toMatchObject({ status: 404 });
    await expect(consultar(closerId, "closer", { probar: true })).rejects.toMatchObject({ status: 403 });
    await expect(eventosDeMembresia(db, { userId: closerId, rol: "closer", operaComoCloser: false }, cuentaAjena)).rejects.toMatchObject({ status: 404 });
  });
});

describe("acciones sobre una fuente", () => {
  // Falla si una acción devuelve el secreto del formulario en su vista previa, su respuesta o un rechazo, o lo deja en el rastro.
  it("ninguna muestra ni guarda el secreto", async () => {
    const token = await emitirTokenPersonal(db, { userId: gerenteId, actorId: gerenteId, nombre: "Prueba", scope: "escritura" });
    const contexto = {
      db, tokenId: token.id, escritura: true, rol: "gerente",
      session: { expires: "2099-01-01T00:00:00Z", user: { id: gerenteId, rol: "gerente", operaComoCloser: false, closerId: null, alcanceLimitado: false } },
    } as unknown as ContextoMcp;
    const respuestas: unknown[] = [];
    for (const [accion, cambio] of [
      ["editar_fuente", { url_publica: "https://ejemplo.com/f" }], ["desactivar_fuente", {}], ["activar_fuente", {}],
      ["marcar_fuente_principal", {}], ["desactivar_fuente", {}],
    ] as const) {
      const previa = await ejecutarHerramienta(prepararAccionMcp, contexto, { programa: "conexiones", accion, argumentos: { fuente: "Formulario", ...cambio } });
      respuestas.push(previa, await ejecutarHerramienta(confirmarCambioMcp, contexto, { id: (previa.estructurado as { id: string }).id }));
    }
    const [fuente] = await db.select().from(sources);
    expect(fuente).toMatchObject({ principal: true, activo: true, secretoWebhook: SECRETOS.fuente });
    const todo = JSON.stringify([respuestas, await db.select().from(changeLog), await db.select().from(mcpVistasPrevias)]);
    expect(PEDAZOS.filter((pedazo) => todo.includes(pedazo))).toEqual([]);
  });
});

describe("acciones sobre las cuentas de Meta", () => {
  // Falla si preparar sincroniza, si repetir la confirmación vuelve a llamar a Meta, o si el token llega a una respuesta o a la
  // base por el error de Meta o de `fetch`.
  it("preparar no sincroniza, repetir no repite y ninguna muestra el token", async () => {
    const [programa] = await db.select().from(programs);
    await db.insert(cuentasPublicitarias).values({ programId: programa.id, idMeta: "101", nombre: "Cuenta", moneda: "COP", zonaHoraria: "America/Bogota" });
    const meta = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const token = new Headers(init?.headers).get("Authorization")?.replace("Bearer ", "") ?? "";
      if (String(url).includes("/me/adaccounts")) throw new TypeError(`"Bearer ${token}" is an invalid header value`);
      return Response.json({ error: { message: `Malformed access token ${token}, starts with ${token.slice(0, 10)}` } }, { status: 400 });
    });
    vi.stubGlobal("fetch", meta);
    const token = await emitirTokenPersonal(db, { userId: gerenteId, actorId: gerenteId, nombre: "Meta", scope: "escritura" });
    const contexto = {
      db, tokenId: token.id, escritura: true, rol: "gerente",
      session: { expires: "2099-01-01T00:00:00Z", user: { id: gerenteId, rol: "gerente", operaComoCloser: false, closerId: null, alcanceLimitado: false } },
    } as unknown as ContextoMcp;
    const preparar = (accion: string, argumentos: Record<string, unknown>) =>
      ejecutarHerramienta(prepararAccionMcp, contexto, { programa: "conexiones", accion, argumentos });
    const confirmar = (previa: { estructurado: unknown }) =>
      ejecutarHerramienta(confirmarCambioMcp, contexto, { id: (previa.estructurado as { id: string }).id });

    const sinVer = await preparar("vincular_cuenta_meta", { cuenta_meta: "202" });
    expect(sinVer.texto).toContain("(oculto)");
    meta.mockClear();
    const previa = await preparar("sincronizar_meta", {});
    expect(meta).not.toHaveBeenCalled();
    const primera = await confirmar(previa);
    const llamadas = meta.mock.calls.length;
    expect(llamadas).toBeGreaterThan(0);
    const repetida = await confirmar(previa);
    expect(meta).toHaveBeenCalledTimes(llamadas);
    const apagada = await confirmar(await preparar("desactivar_cuenta_meta", { cuenta: "Cuenta" }));

    const todo = JSON.stringify([sinVer, previa, primera, repetida, apagada, ...await Promise.all(
      [changeLog, mcpVistasPrevias, pautaSincronizaciones, cuentasPublicitarias].map((tabla) => db.select().from(tabla)),
    )]);
    expect(todo).toContain("(oculto)");
    expect(PEDAZOS.filter((pedazo) => todo.includes(pedazo))).toEqual([]);
  });
});
