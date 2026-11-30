import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/tipos";

const cache = vi.hoisted(() => ({
  revalidateTag: vi.fn(),
  unstableCache: vi.fn((leer: () => Promise<unknown>) => leer),
}));
const appDb = vi.hoisted(() => ({ select: vi.fn() }));

vi.mock("next/cache", () => ({
  revalidateTag: cache.revalidateTag,
  unstable_cache: cache.unstableCache,
}));
vi.mock("@/lib/db", () => ({ db: appDb }));

import {
  invalidarObjetosDePauta,
  objetosDePautaDelPrograma,
  objetosDePautaDeProgramas,
  type ObjetoDePautaCacheado,
} from "@/lib/pauta/objetos-del-programa";

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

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

  it("fuera de Next no usa unstable_cache aunque reciba la base de la app", async () => {
    vi.stubEnv("NEXT_RUNTIME", "");
    const where = vi.fn().mockResolvedValue([]);
    appDb.select.mockReturnValue({ from: vi.fn(() => ({ where })) });

    await expect(objetosDePautaDelPrograma(appDb as unknown as Db, "programa-app"))
      .resolves.toEqual([]);
    expect(cache.unstableCache).not.toHaveBeenCalled();
  });

  it("lee varios programas sin caché en una sola consulta", async () => {
    const filas = [
      {
        programId: "programa-a",
        id: "objeto-a",
        idMeta: "meta-a",
        nivel: "campana" as const,
        padreIdMeta: null,
        nombre: "Campaña A",
        estado: "ACTIVE",
        proposito: "agenda" as const,
        cuentaId: "cuenta-a",
        urlTags: null,
        eventoOptimizacion: null,
      },
    ];
    const where = vi.fn().mockResolvedValue(filas);
    const from = vi.fn(() => ({ where }));
    const select = vi.fn(() => ({ from }));
    const db = { select } as unknown as Db;

    const resultado = await objetosDePautaDeProgramas(db, ["programa-a", "programa-b"]);

    expect(select).toHaveBeenCalledTimes(1);
    expect(resultado.get("programa-a")).toEqual([
      expect.objectContaining({ id: "objeto-a", idMeta: "meta-a" }),
    ]);
    expect(resultado.get("programa-b")).toEqual([]);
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
