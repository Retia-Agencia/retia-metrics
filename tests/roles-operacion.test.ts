import { describe, expect, it } from "vitest";
import { ROLES, abreOperacion, puedeConectarIa, puedeCrearTokenPersonal, puedeVerFichaDeLead, puedeVerOperacion } from "@/lib/auth/roles";

describe("capacidades de operación", () => {
  it.each(ROLES)("resuelve las capacidades de %s y deja pasar siempre al developer", (rol) => {
    const operacion = rol === "gerente" || rol === "closer" || rol === "developer";
    const fichaLead = operacion || rol === "customer_success";
    expect(puedeVerOperacion(rol)).toBe(operacion);
    expect(puedeVerFichaDeLead(rol)).toBe(fichaLead);
  });

  // Falla si la guarda de operación vuelve a ser una lista de roles (el customer success con «Opera como
  // closer» rebotaba en Inbox y Deals, ADR 0149), si se abre a cualquier customer success sin la capacidad,
  // o si la capacidad le abre la operación a media, que nunca trabaja leads (ADR 0107).
  it("abre la operación por rol o por «Opera como closer», nunca a media", () => {
    for (const rol of ROLES) {
      expect(abreOperacion({ rol, operaComoCloser: false }), rol).toBe(puedeVerOperacion(rol));
      expect(abreOperacion({ rol, operaComoCloser: true }), `${rol} con la capacidad`).toBe(rol !== "media");
    }
  });

  it.each(ROLES)("permite a %s gestionar sus conexiones", (rol) => {
    expect(puedeConectarIa(rol)).toBe(true);
    expect(puedeCrearTokenPersonal(rol)).toBe(rol === "developer");
  });
});
