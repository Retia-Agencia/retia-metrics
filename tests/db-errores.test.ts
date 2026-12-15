import { describe, expect, it } from "vitest";
import { esDesbordeNumerico, esViolacionCheck, esViolacionForanea, esViolacionUnica, nombreDeConstraint } from "@/lib/db/errores";

/**
 * Los detectores de codigo SQLSTATE (`lib/db/errores.ts`) caminan la cadena de `cause`
 * porque Drizzle envuelve el error del driver. El ticket 030 agrega `esViolacionForanea`
 * (23503), la RED del caso de carrera del borrado del catalogo: sin el, un `DELETE` que
 * choca contra una FK `restrict` sale como 500 en vez del 400 legible.
 *
 * Se prueba en los dos sentidos: caza el codigo aunque venga anidado en `cause`, y NO
 * confunde un codigo con otro.
 */
describe("esViolacionForanea (SQLSTATE 23503)", () => {
  it("reconoce el 23503 en el error de arriba", () => {
    expect(esViolacionForanea({ code: "23503" })).toBe(true);
  });

  it("reconoce tambien el 23001 (restrict_violation), que es como PGlite reporta el RESTRICT", () => {
    expect(esViolacionForanea({ code: "23001" })).toBe(true);
    expect(esViolacionForanea({ cause: { code: "23001" } })).toBe(true);
  });

  it("reconoce el 23503 anidado en la cadena de cause (como lo envuelve Drizzle)", () => {
    const error = new Error("update or delete violates foreign key");
    (error as { cause?: unknown }).cause = { cause: { code: "23503" } };
    expect(esViolacionForanea(error)).toBe(true);
  });

  it("NO confunde el 23503 con la violacion unica (23505) ni el check (23514)", () => {
    expect(esViolacionForanea({ code: "23505" })).toBe(false);
    expect(esViolacionForanea({ code: "23514" })).toBe(false);
    // Y al reves: los otros detectores tampoco se disparan con el 23503.
    expect(esViolacionUnica({ code: "23503" })).toBe(false);
    expect(esViolacionCheck({ code: "23503" })).toBe(false);
  });

  it("un error sin codigo no es una violacion foranea", () => {
    expect(esViolacionForanea(new Error("timeout"))).toBe(false);
    expect(esViolacionForanea(null)).toBe(false);
  });
});

describe("nombreDeConstraint", () => {
  it("lee constraint de node-postgres aun cuando Drizzle lo envuelve", () => {
    expect(nombreDeConstraint({ cause: { constraint: "deals_programa_fk" } })).toBe("deals_programa_fk");
  });

  it("conserva constraint_name para errores historicos", () => {
    expect(nombreDeConstraint({ constraint_name: "cohorts_definida_si_no_es_futura" })).toBe(
      "cohorts_definida_si_no_es_futura",
    );
  });
});

// Falla si un número que no cabe en su columna (22003) vuelve a salir como falla interna: el MCP lo traduce solo si este detector lo reconoce.
describe("esDesbordeNumerico (SQLSTATE 22003)", () => {
  it("lo reconoce anidado en cause y no lo confunde con otro código", () => {
    expect(esDesbordeNumerico({ cause: { code: "22003" } })).toBe(true);
    expect(esDesbordeNumerico({ code: "23505" })).toBe(false);
  });
});
