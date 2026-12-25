import { describe, expect, it } from "vitest";
import { idDeInstagram, leerLinks } from "@/lib/media/links-de-video";
import { repartirLinks } from "@/lib/media/tandas-de-links";

describe("leer links de video", () => {
  // Falla si el id deja de coincidir con el que ya está guardado (por ejemplo, al pasar por `Number`): cada video se pagaría otra vez.
  it.each([
    ["DZkEokwy4jN", "3919277956157638861"],
    ["DakyC2Tx5_B", "3937492072307072961"],
    ["DaLDv0TvX1w", "3930251579931590000"],
    ["Da57syZm7_N", "3943445511257440205"],
  ])("el código %s es el video %s", (codigo, id) => {
    expect(idDeInstagram(codigo)).toBe(id);
  });

  // Falla si el mismo video pegado de dos formas entra dos veces, o si un link que no se puede leer desaparece sin decirlo.
  it("junta las formas del mismo video y explica lo que no puede leer", () => {
    const { validos, rechazados } = leerLinks(`
      Mira este: https://www.instagram.com/reel/DZkEokwy4jN/?igsh=abc123, y este (instagram.com/ana.prueba/p/DZkEokwy4jN).
      https://www.tiktok.com/@ana.prueba/video/7300000000000000001?lang=es
      https://vm.tiktok.com/ZMabc123/
    `);
    expect(validos).toEqual([
      { red: "instagram", externalId: "3919277956157638861", url: "https://www.instagram.com/p/DZkEokwy4jN/" },
      { red: "tiktok", externalId: "7300000000000000001", url: "https://www.tiktok.com/@ana.prueba/video/7300000000000000001" },
    ]);
    expect(rechazados).toEqual([{ texto: "https://vm.tiktok.com/ZMabc123/", razon: expect.stringContaining("link corto") }]);
  });

  // Falla si un video grabado o fallido se ofrece como nuevo o como «ya transcrito»: se paga de más o se espera un guion que no viene.
  it("cada link cae en un solo grupo, y grabado gana", () => {
    const link = (externalId: string) => ({ red: "tiktok" as const, externalId, url: `https://www.tiktok.com/@a/video/${externalId}` });
    const fila = (externalId: string, estado: "listo" | "pendiente" | "sin_transcript") => ({ id: `fila-${externalId}`, red: "tiktok", externalId, estado });
    const revision = repartirLinks(
      { validos: ["1", "2", "3", "4", "5"].map(link), rechazados: [] },
      [{ red: "tiktok", externalId: "1" }, { red: "instagram", externalId: "5" }],
      [fila("1", "listo"), fila("2", "sin_transcript"), fila("3", "listo"), fila("4", "pendiente")],
    );
    const ids = (grupo: { externalId: string }[]) => grupo.map((uno) => uno.externalId);
    expect([revision.grabados, revision.fallaron, revision.transcritos, revision.enCola, revision.nuevos].map(ids)).toEqual([["1"], ["2"], ["3"], ["4"], ["5"]]);
  });
});
