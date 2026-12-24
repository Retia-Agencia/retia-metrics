import { describe, expect, it } from "vitest";
import { estaAtrasada, estadoDePieza, pasosCumplidos, type HechosDePieza } from "@/lib/media/estado-de-pieza";

const AHORA = new Date("2026-01-15T12:00:00Z");
const SIN_HECHOS: HechosDePieza = { crudoUrl: null, enviadaEn: null, editadaEn: null, aprobadaEn: null, publicadaEn: null };

describe("el estado de la pieza sale de sus hechos", () => {
  it("cada hecho nuevo la hace avanzar, aunque los anteriores sigan", () => {
    const grabada = { ...SIN_HECHOS, crudoUrl: "https://example.com/crudo" };
    const enviada = { ...grabada, enviadaEn: AHORA };
    const editada = { ...enviada, editadaEn: AHORA };
    const aprobada = { ...editada, aprobadaEn: AHORA };
    const publicada = { ...aprobada, publicadaEn: AHORA };
    expect([grabada, enviada, editada, aprobada, publicada].map(estadoDePieza)).toEqual(["grabado", "enviado", "editado", "aprobado", "publicado"]);
  });

  it("pedir corrección (borra editado y aprobado) la devuelve a enviado", () => {
    expect(estadoDePieza({ ...SIN_HECHOS, crudoUrl: "https://example.com/crudo", enviadaEn: AHORA })).toBe("enviado");
  });

  it("una pieza publicada sin pasar por edición está publicada", () => {
    const publicada = { ...SIN_HECHOS, publicadaEn: AHORA };
    expect(estadoDePieza(publicada)).toBe("publicado");
    expect(pasosCumplidos(publicada)).toEqual(["publicado"]); // no se le inventan los pasos que no pasaron
  });

  it("sin ningún hecho no tiene estado", () => {
    expect(estadoDePieza(SIN_HECHOS)).toBeNull();
  });
});

describe("la alerta de atrasada", () => {
  // La alerta se pregunta aparte del estado, así que descarta lo publicado por su cuenta.
  it("con la fecha vencida, lo publicado no alerta", () => {
    expect(estaAtrasada({ publicadaEn: AHORA, permanente: false, fechaPublicacion: "2026-01-01" }, "2026-01-15")).toBe(false);
  });
});
