import { describe, expect, it } from "vitest";
import { estaAtrasada, estadoPorHechos, type HechosDePieza } from "@/lib/media/estado-de-pieza";

const AHORA = new Date("2026-01-15T12:00:00Z");
const SIN_HECHOS: HechosDePieza = { crudoUrl: null, enviadaEn: null, editadaEn: null, aprobadaEn: null, publicadaEn: null };

describe("el estado de la pieza sale de sus hechos", () => {
  it("cada hecho nuevo la hace avanzar, aunque los anteriores sigan", () => {
    const grabada = { ...SIN_HECHOS, crudoUrl: "https://example.com/crudo" };
    const enviada = { ...grabada, enviadaEn: AHORA };
    const editada = { ...enviada, editadaEn: AHORA };
    const aprobada = { ...editada, aprobadaEn: AHORA };
    const publicada = { ...aprobada, publicadaEn: AHORA };
    expect([grabada, enviada, editada, aprobada, publicada].map(estadoPorHechos)).toEqual(["grabado", "enviado", "editado", "aprobado", "publicado"]);
  });

  it("pedir corrección (borra editado y aprobado) la devuelve a enviado", () => {
    expect(estadoPorHechos({ ...SIN_HECHOS, crudoUrl: "https://example.com/crudo", enviadaEn: AHORA })).toBe("enviado");
  });

  it("una pieza publicada sin pasar por edición está publicada", () => {
    expect(estadoPorHechos({ ...SIN_HECHOS, publicadaEn: AHORA })).toBe("publicado");
  });

  it("sin ningún hecho no tiene estado", () => {
    expect(estadoPorHechos(SIN_HECHOS)).toBeNull();
  });
});

describe("la alerta de atrasada", () => {
  // `estadoDePieza` descarta lo publicado antes de preguntar, así que solo quien llame la alerta directo ve este caso.
  it("con la fecha vencida, lo publicado no alerta", () => {
    expect(estaAtrasada({ publicadaEn: AHORA, permanente: false, fechaPublicacion: "2026-01-01" }, "2026-01-15")).toBe(false);
  });
});
