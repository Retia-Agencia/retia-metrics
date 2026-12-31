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
  // o si la capacidad le abre la operación a media (ADR 0107), al editor o a audiovisual (ADR 0164) o a consulta (ADR 0167), que nunca trabajan leads.
  it("abre la operación por rol o por «Opera como closer», nunca a media, al editor, a audiovisual ni a consulta", () => {
    for (const rol of ROLES) {
      expect(abreOperacion({ rol, operaComoCloser: false }), rol).toBe(puedeVerOperacion(rol));
      expect(abreOperacion({ rol, operaComoCloser: true }), `${rol} con la capacidad`).toBe(!["media", "editor", "audiovisual", "consulta"].includes(rol));
    }
  });

  it.each(ROLES)("%s gestiona sus conexiones de IA, menos el editor y audiovisual", (rol) => {
    expect(puedeConectarIa(rol)).toBe(!["editor", "audiovisual"].includes(rol));
    expect(puedeCrearTokenPersonal(rol)).toBe(rol === "developer");
  });
});
