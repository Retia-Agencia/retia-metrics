import { describe, expect, it, vi } from "vitest";
import { probarIntegracion } from "@/lib/integraciones/registro";
import { estadoDelNumero } from "@/lib/kapso/numero";

const LLAVE = "llave-que-no-debe-aparecer";
const ID = "100000000000001";

const detalle = {
  phone_number_id: ID, business_account_id: "200000000000002", business_portfolio_id: "300000000000003",
  display_phone_number: "+57 300 000 0000", verified_name: "Negocio de prueba", quality_rating: "GREEN", name_status: "APPROVED",
  whatsapp_business_manager_messaging_limit: "TIER_2K",
};

function salud(envio: string, entidad: object = {}, conexion = "CONNECTED") {
  return {
    status: "healthy",
    checks: {
      phone_number_access: { passed: true },
      phone_number_connection: { passed: true, details: { status: conexion } },
      messaging_health: { passed: true, overall_status: envio, details: { entities: [{ entity_type: "WABA", ...entidad }] } },
    },
  };
}

function kapso(cuerpoDeSalud: unknown, cambioDeDetalle: object = {}) {
  return vi.fn(async (url: string | URL | Request) => Response.json(
    String(url).endsWith("/health") ? cuerpoDeSalud : { data: { ...detalle, ...cambioDeDetalle } },
  )) as unknown as typeof globalThis.fetch;
}

const leer = (f: typeof globalThis.fetch) => estadoDelNumero({ llaveApi: LLAVE, phoneNumberId: ID }, f);

describe("estado del número en Kapso", () => {
  it("dice en palabras a qué Meta pertenece, su calidad y su límite", async () => {
    const f = kapso(salud("AVAILABLE"));
    expect(await leer(f)).toMatchObject({
      situacion: "conectado", metaId: "300000000000003", calidad: "Alta", limite: expect.stringContaining("2.000 personas"), problemas: [],
    });
    expect(f).toHaveBeenCalledTimes(2);
  });

  // Falla si un número que no puede enviar se ve conectado, o si el motivo sale en inglés como lo manda Meta.
  it.each<[string, unknown, object, string, RegExp]>([
    ["pago por código", salud("BLOCKED", { errors: [{ error_code: "141006", error_description: "raw error" }] }), {}, "bloqueado", /pago/],
    ["pago por texto", salud("LIMITED", { additional_info: ["Missing valid payment method"] }), {}, "con_limites", /pago/],
    ["nombre sin aprobar", salud("LIMITED", { additional_info: ["Your display name has not been approved yet."] }), {}, "con_limites", /no ha aprobado el nombre/],
    ["nombre rechazado", salud("AVAILABLE"), { name_status: "DECLINED" }, "conectado", /rechazó el nombre/],
    ["motivo desconocido", salud("BLOCKED", { errors: [{ error_code: 1, error_description: "raw error" }] }), {}, "bloqueado", /bloqueó los envíos/],
    ["desconectado", salud("AVAILABLE", {}, "DISCONNECTED"), {}, "desconectado", /^$/],
  ])("%s", async (_, cuerpo, cambio, situacion, problema) => {
    const estado = await leer(kapso(cuerpo, cambio));
    expect(estado.situacion).toBe(situacion);
    expect(estado.problemas.join(" ")).toMatch(problema);
    expect(JSON.stringify(estado)).not.toMatch(/raw error|payment|display name/);
  });

  // Falla si una caída o una respuesta rara de Kapso lanza algo que la tarjeta no sabe decir, o si el error arrastra la llave.
  it.each<[string, () => Promise<Response>, RegExp]>([
    ["llave inválida", async () => Response.json({ error: LLAVE }, { status: 401 }), /rechazó la llave/],
    ["demasiadas consultas", async () => new Response(null, { status: 429 }), /Espera un minuto/],
    ["Kapso caído", async () => new Response(LLAVE, { status: 503 }), /tuvo un problema/],
    ["sin respuesta", async () => { throw new TypeError(`invalid header value: ${LLAVE}`); }, /no respondió/],
    ["una página en vez de datos", async () => new Response("<html>", { status: 200 }), /no reconocemos/],
    ["otra forma", async () => Response.json({ data: [] }), /no reconocemos/],
  ])("%s", async (_, respuesta, mensaje) => {
    const error = await leer(vi.fn(respuesta) as unknown as typeof globalThis.fetch).then(() => null, (e: unknown) => e);
    expect(error).toMatchObject({ status: 422, message: expect.stringMatching(mensaje) });
    expect(`${JSON.stringify(error)}${String(error)}${(error as Error).stack}`).not.toContain(LLAVE);
  });

  it("una revisión que falló con respuesta 200 no pasa por número sano", async () => {
    await expect(leer(kapso({ status: "error", error: "raw error" }))).rejects.toMatchObject({ message: expect.stringContaining("no pudo revisar") });
  });
});

describe("conectar un número", () => {
  const probar = (cambio: object, phoneNumberId = ID) => probarIntegracion("kapso", LLAVE, kapso(null, cambio), { phoneNumberId });

  it("la cuenta de WhatsApp sale de Kapso, no de quien lo conecta", async () => {
    expect(await probar({})).toEqual({ phoneNumberId: ID, wabaId: "200000000000002" });
  });

  // Falla si se guarda un número sin cuenta (sus plantillas no tendrían dónde vivir) o si un id con barras cambia la ruta consultada.
  it.each([
    ["sin cuenta de WhatsApp", { business_account_id: null }, ID, /cuenta de WhatsApp Business/],
    ["con un id que no es un número", {}, "../projects", /solo dígitos/],
  ])("rechaza un número %s", async (_, cambio, id, mensaje) => {
    await expect(probar(cambio, id)).rejects.toMatchObject({ status: 422, message: expect.stringMatching(mensaje) });
  });
});
