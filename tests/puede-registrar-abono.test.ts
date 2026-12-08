import { describe, expect, it } from "vitest";
import { puedeRegistrarAbono } from "@/lib/deals/permiso";

// Bug (recorrido 8-dic): la ficha ofrecía «Ganado · registrar pago» al gerente, que llenaba todo y
// recibía 403 al confirmar. La pantalla y `registrarAbono` responden con ESTA función.
describe("puedeRegistrarAbono", () => {
  const deal = { ownerUserId: "dueno" };

  it("un gerente sin «Opera como closer» no registra abonos, ni siquiera de un deal sin dueño", () => {
    expect(puedeRegistrarAbono({ userId: "g", rol: "gerente", operaComoCloser: false }, deal)).toBe(false);
    expect(puedeRegistrarAbono({ userId: "g", rol: "gerente", operaComoCloser: false }, { ownerUserId: null })).toBe(false);
  });

  it("un gerente que opera como closer sí, y el closer solo en sus deals", () => {
    expect(puedeRegistrarAbono({ userId: "g", rol: "gerente", operaComoCloser: true }, deal)).toBe(true);
    expect(puedeRegistrarAbono({ userId: "dueno", rol: "closer", operaComoCloser: false }, deal)).toBe(true);
    expect(puedeRegistrarAbono({ userId: "otro", rol: "closer", operaComoCloser: false }, deal)).toBe(false);
  });

  it("el developer conserva todo", () => {
    expect(puedeRegistrarAbono({ userId: "d", rol: "developer", operaComoCloser: false }, deal)).toBe(true);
  });
});
