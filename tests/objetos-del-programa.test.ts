import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/tipos";

const cache = vi.hoisted(() => ({
  revalidateTag: vi.fn(),
  unstableCache: vi.fn((leer: () => Promise<unknown>) => leer),
}));

vi.mock("next/cache", () => ({
  revalidateTag: cache.revalidateTag,
  unstable_cache: cache.unstableCache,
}));

import {
  invalidarObjetosDePauta,
  objetosDePautaDelPrograma,
  type ObjetoDePautaCacheado,
} from "@/lib/pauta/objetos-del-programa";

beforeEach(() => vi.clearAllMocks());

describe("la caché compartida del árbol de pauta", () => {
  it("no mezcla la base de pruebas con la caché de la base de la app", async () => {
    const filas: ObjetoDePautaCacheado[] = [{
      id: "objeto-prueba",
      idMeta: "meta-prueba",
      nivel: "campana",
      padreIdMeta: null,
      nombre: "Campaña de la base pasada",
      estado: "ACTIVE",
      proposito: "agenda",
      cuentaId: "cuenta-prueba",
      urlTags: null,
      eventoOptimizacion: null,
    }];
    const where = vi.fn().mockResolvedValue(filas);
    const from = vi.fn(() => ({ where }));
    const db = { select: vi.fn(() => ({ from })) } as unknown as Db;

    await expect(objetosDePautaDelPrograma(db, "programa-prueba")).resolves.toEqual(filas);
    expect(cache.unstableCache).not.toHaveBeenCalled();
  });

  it("no tumba scripts ni tests cuando Next rechaza invalidar fuera de una solicitud", () => {
    const error = new Error("fuera de Next");
    cache.revalidateTag.mockImplementation(() => { throw error; });
    const advertencia = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    expect(() => invalidarObjetosDePauta()).not.toThrow();
    expect(advertencia).toHaveBeenCalledWith(
      "[pauta] no se pudo invalidar la caché del árbol",
      error,
    );
    advertencia.mockRestore();
  });
});
