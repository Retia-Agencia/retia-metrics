import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { oauthClientes } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { ErrorCimd, crearFetchAnclado, esDireccionPrivada, obtenerClienteCimd } from "@/lib/oauth/cimd";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
beforeEach(async () => vaciar());
afterAll(async () => cerrar());

const CLIENTE = "https://cliente.example/oauth.json";
const lookupPublico = vi.fn(async () => [{ address: "93.184.216.34", family: 4 }]);
function documento(cambios: Record<string, unknown> = {}) {
  return { client_id: CLIENTE, client_name: "Cliente", redirect_uris: ["http://localhost/callback"], ...cambios };
}
function respuesta(cuerpo: unknown, init: ResponseInit = {}) {
  return new Response(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), {
    status: 200, headers: { "content-type": "application/json" }, ...init,
  });
}

describe("CIMD", () => {
  it.each(["http://cliente.example/c", "https://localhost/c", "https://127.0.0.1/c", "https://[::1]/c", "https://10.1.2.3/c", "https://0.0.0.0/c"])("rechaza client_id no público: %s", async (clientId) => {
    await expect(obtenerClienteCimd(db, clientId, { lookup: lookupPublico, fetch: vi.fn() })).rejects.toBeInstanceOf(ErrorCimd);
  });

  it.each(["127.0.0.1", "10.0.0.1", "172.16.0.1", "192.168.0.1", "169.254.169.254", "100.64.0.1", "198.18.0.1", "224.0.0.1", "0.0.0.0", "::1", "0:0:0:0:0:0:0:1", "fc00::1", "fe80::1", "::ffff:127.0.0.1"])("rechaza DNS que incluya %s", async (address) => {
    const fetchFalso = vi.fn();
    await expect(obtenerClienteCimd(db, CLIENTE, {
      lookup: async () => [{ address, family: address.includes(":") ? 6 : 4 }], fetch: fetchFalso,
    })).rejects.toBeInstanceOf(ErrorCimd);
    expect(fetchFalso).not.toHaveBeenCalled();
    expect(esDireccionPrivada(address)).toBe(true);
  });

  it("rechaza si cualquiera de las direcciones DNS es privada", async () => {
    await expect(obtenerClienteCimd(db, CLIENTE, { lookup: async () => [
      { address: "93.184.216.34", family: 4 }, { address: "10.0.0.1", family: 4 },
    ], fetch: vi.fn() })).rejects.toBeInstanceOf(ErrorCimd);
  });

  it("usa timeout, redirect manual y exige JSON", async () => {
    const fetchFalso = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(init?.redirect).toBe("manual");
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return respuesta("texto", { headers: { "content-type": "text/plain" } });
    });
    await expect(obtenerClienteCimd(db, CLIENTE, { lookup: lookupPublico, fetch: fetchFalso })).rejects.toThrow("JSON");
  });

  it("rechaza redirecciones HTTP", async () => {
    await expect(obtenerClienteCimd(db, CLIENTE, { lookup: lookupPublico,
      fetch: vi.fn(async () => respuesta("", { status: 302, headers: { location: "https://otro.test" } })) })).rejects.toThrow("redirigir");
  });

  it("corta el stream al superar 64 KB", async () => {
    await expect(obtenerClienteCimd(db, CLIENTE, { lookup: lookupPublico,
      fetch: vi.fn(async () => respuesta("x".repeat(64 * 1024 + 1))) })).rejects.toThrow("64 KB");
  });

  it.each([
    { client_id: "https://otro.example", client_name: "Cliente", redirect_uris: ["https://cliente.example/c"] },
    { client_id: CLIENTE, client_name: "", redirect_uris: ["https://cliente.example/c"] },
    { client_id: CLIENTE, client_name: "Cliente", redirect_uris: [] },
    { client_id: CLIENTE, client_name: "Cliente", redirect_uris: Array.from({ length: 21 }, (_, i) => `https://cliente.example/${i}`) },
    { client_id: CLIENTE, client_name: "Cliente", redirect_uris: ["http://cliente.example/c"] },
  ])("valida los campos obligatorios del documento", async (cuerpo) => {
    await expect(obtenerClienteCimd(db, CLIENTE, { lookup: lookupPublico,
      fetch: vi.fn(async () => respuesta(cuerpo)) })).rejects.toBeInstanceOf(ErrorCimd);
  });

  it("cachea una hora y un bloqueo prevalece siempre", async () => {
    const fetchFalso = vi.fn(async () => respuesta(documento()));
    await obtenerClienteCimd(db, CLIENTE, { lookup: lookupPublico, fetch: fetchFalso });
    await obtenerClienteCimd(db, CLIENTE, { lookup: lookupPublico, fetch: fetchFalso });
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    await db.update(oauthClientes).set({ bloqueadoEn: new Date() });
    await expect(obtenerClienteCimd(db, CLIENTE, { lookup: lookupPublico, fetch: fetchFalso })).rejects.toThrow("bloqueado");
  });
});

describe("CIMD: anclaje de la conexión (anti DNS rebinding)", () => {
  it("el fetch usa la dirección verificada aunque un segundo DNS conteste otra cosa", async () => {
    let llamadas = 0;
    // Primera respuesta pública, segunda privada: el atacante cambia el DNS entre la verificación y la conexión.
    const lookupCambiante = vi.fn(async () => [{ address: ++llamadas === 1 ? "93.184.216.34" : "10.0.0.1", family: 4 }]);
    const fetchAnclado = vi.fn(async () => respuesta(documento())) as unknown as typeof fetch;
    const anclar = vi.fn(() => fetchAnclado);
    await obtenerClienteCimd(db, CLIENTE, { lookup: lookupCambiante, anclar });
    expect(lookupCambiante).toHaveBeenCalledTimes(1);
    expect(anclar).toHaveBeenCalledWith({ address: "93.184.216.34", family: 4 });
  });

  it("conecta a la dirección fijada y conserva el nombre del host en Host, sin resolver el nombre", async () => {
    let hostRecibido = "";
    const servidor = createServer((req, res) => {
      hostRecibido = req.headers.host ?? "";
      res.setHeader("content-type", "application/json");
      res.end("{\"ok\":true}");
    });
    await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
    try {
      const { port } = servidor.address() as AddressInfo;
      // `no-resuelve.invalid` jamás resuelve por DNS: si conectara por nombre, fallaría.
      const respuestaAnclada = await crearFetchAnclado({ address: "127.0.0.1", family: 4 })(
        `http://no-resuelve.invalid:${port}/c`, { redirect: "manual", signal: AbortSignal.timeout(5_000) });
      expect(await respuestaAnclada.json()).toEqual({ ok: true });
      expect(hostRecibido).toBe(`no-resuelve.invalid:${port}`);
    } finally {
      await new Promise((listo) => servidor.close(listo));
    }
  });
});
