import { describe, expect, it } from "vitest";
import { esquemaAbono } from "@/lib/abonos/esquema";

/**
 * Ticket 018 — esquema zod del abono (solo validacion; las funciones de escritura
 * son del 019).
 *
 * Decision de Michael (16-sep): hoy la moneda de un abono solo puede ser USD. La
 * columna existe para que la moneda siga visible al lado del numero (nunca se
 * convierte en silencio, restriccion dura de AGENTS.md), pero el esquema la
 * restringe a USD por ahora. El monto es un adelanto positivo.
 */
describe("esquema del abono", () => {
  const base = {
    dealId: "11111111-1111-4111-8111-111111111111",
    programId: "22222222-2222-4222-8222-222222222222",
    fecha: "2026-09-15",
    monto: "750",
    plataformaId: "33333333-3333-4333-8333-333333333333",
  };

  it("acepta un abono en USD", () => {
    const r = esquemaAbono.parse({ ...base, moneda: "USD" });
    expect(r.moneda).toBe("USD");
    expect(r.monto).toBe("750");
  });

  it("exige una plataforma válida", () => {
    const sinPlataforma: Record<string, unknown> = { ...base };
    delete sinPlataforma.plataformaId;
    expect(() => esquemaAbono.parse(sinPlataforma)).toThrow("Elige la plataforma por la que entró el pago.");
    expect(() => esquemaAbono.parse({ ...base, plataformaId: "no-es-uuid" })).toThrow("Plataforma inválida.");
  });

  it("usa USD por defecto si no se pasa moneda", () => {
    const r = esquemaAbono.parse(base);
    expect(r.moneda).toBe("USD");
  });

  it("rechaza COP", () => {
    expect(() => esquemaAbono.parse({ ...base, moneda: "COP" })).toThrow();
  });

  it("rechaza un monto de cero o negativo", () => {
    expect(() => esquemaAbono.parse({ ...base, monto: "0" })).toThrow();
    expect(() => esquemaAbono.parse({ ...base, monto: "-10" })).toThrow();
  });

  it("rechaza un monto que no es un numero", () => {
    expect(() => esquemaAbono.parse({ ...base, monto: "abc" })).toThrow();
  });

  // Falla si un enlace firmado que vence se guarda como comprobante: a la hora el soporte del pago ya no existe.
  it("rechaza el enlace temporal de cada almacén", () => {
    for (const comprobanteUrl of [
      "https://cubo.example.test/pago.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=3600",
      "https://cubo.example.test/pago.png?x-amz-signature=abc",
      "https://almacen.example.test/pago.png?X-Goog-Expires=900",
      "https://almacen.example.test/pago.png?X-Goog-Signature=abc",
      "https://cdn.example.test/pago.png?Expires=1790000000&Signature=abc&Key-Pair-Id=K1",
      "https://cuenta.example.test/pago.png?sv=2024-01-01&se=2026-12-10T10%3A00Z&sig=abc",
      "https://medios.example.test/v/pago.jpg?oh=abc&oe=6790ABCD",
      "https://base.example.test/storage/v1/object/sign/comprobantes/pago.png?token=abc",
    ]) {
      expect(esquemaAbono.safeParse({ ...base, comprobanteUrl }).error?.issues[0].message, comprobanteUrl).toContain("vence");
    }
  });

  // Falla si el detector se pasa de estricto y deja sin registrar ventas con un enlace de Drive o Dropbox, que no vence.
  it("acepta un enlace permanente aunque traiga parámetros parecidos a los de una firma", () => {
    for (const comprobanteUrl of [
      "https://drive.google.com/file/d/abc/view?usp=sharing",
      "https://www.dropbox.com/scl/fi/abc/pago.png?rlkey=abc&st=def&dl=0",
      "https://archivos.example.test/pago.png?expires=nunca",
      "https://archivos.example.test/pago.png?token=abc",
    ]) {
      expect(esquemaAbono.safeParse({ ...base, comprobanteUrl }).success, comprobanteUrl).toBe(true);
    }
  });

  it("rechaza un dealId que no es uuid", () => {
    expect(() => esquemaAbono.parse({ ...base, dealId: "no-es-uuid" })).toThrow();
  });
});
