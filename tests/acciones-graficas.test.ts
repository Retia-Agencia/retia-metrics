import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireSessionDeLectura: vi.fn(),
  rolDeVista: vi.fn(),
  programaVisiblePorSlug: vi.fn(),
  detalleDeCifra: vi.fn(),
}));

vi.mock("@/lib/auth/guards", () => ({ requireSessionDeLectura: mocks.requireSessionDeLectura }));
vi.mock("@/lib/auth/vista", () => ({ rolDeVista: mocks.rolDeVista }));
vi.mock("@/lib/auth/alcance", () => ({ programaVisiblePorSlug: mocks.programaVisiblePorSlug }));
vi.mock("@/lib/queries/vista-metrica", () => ({ detalleDeCifra: mocks.detalleDeCifra }));

import { detalleDePuntoAccion } from "@/app/(app)/p/[programa]/hub/acciones-graficas";
import { AuthorizationError } from "@/lib/auth/roles";

const input = {
  slug: "programa-a",
  metrica: "skus_vendidos" as const,
  soloCupo: true,
  moneda: null,
  desde: "2026-11-01",
  hasta: "2026-11-04",
  cohorteId: null, nombreDeSku: null,
  claveCloser: null,
  origen: "/p/programa-a/hub?seccion=dinero",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSessionDeLectura.mockResolvedValue({ user: { id: "u-1" } });
});

// La capacidad es la de la lista que abre (hub/lista/page.tsx) y la de ver al equipo comercial. Falla si pauta abre las
// agendas de un punto: su lista sí es del tablero, pero la pestaña no le da registros.
it.each([
  ["closer", "skus_vendidos"], ["paid_trafficker", "skus_vendidos"], ["closer", "agendas_creadas"], ["paid_trafficker", "agendas_creadas"],
  // «¿Quién?» (577): pauta no recibe la lista de un closer aunque forje el punto.
  ["paid_trafficker", "deals_por_dueno"], ["paid_trafficker", "cierres"],
] as const)("rechaza a %s en %s y no consulta datos", async (rol, metrica) => {
  mocks.rolDeVista.mockResolvedValue(rol);
  await expect(detalleDePuntoAccion({ ...input, metrica, soloCupo: false, claveCloser: "historico:" })).rejects.toBeInstanceOf(AuthorizationError);
  expect(mocks.programaVisiblePorSlug).not.toHaveBeenCalled();
  expect(mocks.detalleDeCifra).not.toHaveBeenCalled();
});

it("rechaza un programa fuera del alcance y no consulta datos", async () => {
  mocks.rolDeVista.mockResolvedValue("gerente");
  mocks.programaVisiblePorSlug.mockResolvedValue(null);
  await expect(detalleDePuntoAccion(input)).rejects.toBeInstanceOf(AuthorizationError);
  expect(mocks.detalleDeCifra).not.toHaveBeenCalled();
});

it.each(["gerente", "developer"])("%s recibe el resumen del tramo, con el programa de la sesión", async (rol) => {
  mocks.rolDeVista.mockResolvedValue(rol);
  mocks.programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a" });
  mocks.detalleDeCifra.mockResolvedValue({ ok: true });
  await expect(detalleDePuntoAccion(input)).resolves.toEqual({ ok: true });
  expect(mocks.detalleDeCifra).toHaveBeenCalledWith("skus_vendidos", expect.objectContaining({
    programId: "p-1",
    soloCupo: true,
    periodo: { preset: "custom", a: { desde: "2026-11-01", hasta: "2026-11-04" }, b: null },
  }));
});

// Falla si Vendido abre la lista filtrada por cupo, si Entró a caja mezcla monedas o si un grupo de cierre o un tramo de
// una foto (577) se pierde en el camino: la lista no daría lo que dice el punto.
it.each([
  { metrica: "contratado" as const, soloCupo: false, moneda: null },
  { metrica: "caja" as const, soloCupo: false, moneda: "COP" },
  { metrica: "escalera" as const, soloCupo: false, moneda: null, grupo: "ventas_sin_llamada" as const },
  { metrica: "por_cobrar_hoy" as const, soloCupo: false, moneda: null, tramo: "vencido_1_a_7" },
])("el punto dice qué registros abre: $metrica", async (registros) => {
  mocks.rolDeVista.mockResolvedValue("gerente");
  mocks.programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a" });
  await detalleDePuntoAccion({ ...input, ...registros });
  expect(mocks.detalleDeCifra).toHaveBeenCalledWith(registros.metrica, expect.objectContaining({
    soloCupo: false, moneda: registros.moneda ?? undefined,
    grupo: "grupo" in registros ? registros.grupo : undefined, tramo: "tramo" in registros ? registros.tramo : undefined,
  }));
});

// Falla si el punto abre la escalera entera o un tramo de la otra foto: el resumen contaría otro conjunto que la barra.
it.each([
  { metrica: "escalera" as const },
  { metrica: "skus_vendidos" as const, grupo: "perdido" as const },
  { metrica: "por_cobrar_hoy" as const, tramo: "vencidos" },
])("rechaza $metrica con un grupo o tramo que no le corresponde", async (registros) => {
  await expect(detalleDePuntoAccion({ ...input, soloCupo: false, ...registros })).rejects.toThrow();
  expect(mocks.detalleDeCifra).not.toHaveBeenCalled();
});

it("rechaza un periodo al revés antes de leer la sesión", async () => {
  await expect(detalleDePuntoAccion({ ...input, desde: "2026-11-05" })).rejects.toThrow();
  expect(mocks.requireSessionDeLectura).not.toHaveBeenCalled();
});
