import { beforeEach, describe, expect, it, vi } from "vitest";

const paginaDeLecturaDeOperacion = vi.fn();
const rolDeVista = vi.fn();
const programaVisiblePorSlug = vi.fn();
const fichaDeDeal = vi.fn();
const opcionesDeFicha = vi.fn();
const alertasDelDeal = vi.fn();
const requireSesionReal = vi.fn();
const marcarDealVisto = vi.fn();
const marcarNovedadesCalendlyDelDealVistas = vi.fn();
const notFound = vi.fn(() => { throw new Error("notFound"); });

vi.mock("@/lib/auth/page-guards", () => ({
  paginaDeLecturaDeOperacion,
  // La guarda real (431) usa programaVisiblePorSlug; un inactivo no entra en estos casos, y un
  // closer opera todo programa que ve (ADR 0149), así que no hay segunda lectura.
  programaDeOperacion: async (session: { user: { id: string } }, rol: unknown, slug: string) =>
    (await programaVisiblePorSlug(session.user.id, rol, slug)) ?? notFound(),
}));
vi.mock("@/lib/auth/guards", () => ({ requireSesionReal }));
vi.mock("@/lib/deals/cambiar-dueno", () => ({ marcarDealVisto }));
vi.mock("@/lib/notificaciones-calendly/notificaciones", () => ({ marcarNovedadesCalendlyDelDealVistas }));
vi.mock("@/lib/auth/vista", () => ({ rolDeVista }));
vi.mock("@/lib/auth/alcance", () => ({ programaVisiblePorSlug }));
vi.mock("@/lib/db", () => ({ db: {} }));
vi.mock("next/navigation", () => ({ notFound }));
vi.mock("@/lib/queries/ficha-deal", () => ({ fichaDeDeal, opcionesDeFicha, alertasDelDeal }));
vi.mock("@/lib/queries/anexos-del-lead", () => ({ anexosDelLead: async () => [] }));
vi.mock("@/lib/deals/ficha/devoluciones-de-ficha", () => ({ devolucionesDeLaFicha: async () => [] }));
vi.mock("@/lib/queries/lineas-de-deal", () => ({ lineasVisiblesDelDeal: vi.fn(async () => []), skusActivosDelPrograma: vi.fn(async () => []) }));
vi.mock("@/lib/queries/escalera", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/escalera")>(),
  cargarHechosDeEscaleraDeDeal: vi.fn(async () => ({
    hechos: { vendido: false, primerAbono: null, citasAtendidas: [], citaVencidaSinAtender: false },
    corteDias: null,
  })),
}));
vi.mock("@/components/page-shell", () => ({ PageShell: () => null }));
vi.mock("@/components/deals/ficha/ficha-acciones", () => ({ FichaAcciones: () => null }));
vi.mock("@/components/deals/ficha/ficha-transicion", () => ({ FichaTransicion: () => null }));
vi.mock("@/components/deals/ficha/ficha-actividades", () => ({ FichaActividades: () => null }));
vi.mock("@/components/deals/ficha/ficha-cabecera", () => ({ FichaCabecera: () => null }));
vi.mock("@/components/deals/ficha/ficha-historial", () => ({ FichaHistorial: () => null }));
vi.mock("@/components/deals/ficha/ficha-llamadas", () => ({ FichaLlamadas: () => null }));
vi.mock("@/components/deals/ficha/ficha-pago", () => ({ FichaPago: () => null }));
vi.mock("@/components/deals/ficha/ficha-origen", () => ({ FichaOrigen: () => null }));
vi.mock("@/components/deals/ficha/ficha-perfil", () => ({ FichaPerfil: () => null }));
vi.mock("@/components/deals/ficha/ficha-lead", () => ({ FichaLead: () => null }));
vi.mock("@/components/deals/ficha/ficha-alertas", () => ({ FichaAlertas: () => null }));

const ID = "3f8a1c2e-0000-4000-8000-000000000001";
const SESSION = { user: { id: "u-closer", email: "closer@retia.co", rol: "closer", closerId: "closer" } };

const FICHA = {
  dealId: ID,
  etapa: "contactado",
  pendiente: null,
  owner: { id: "u-closer", nombre: "Closer" },
  lead: { id: "lead-1", nombre: "Lead", email: "lead@correo.co" },
  cohorte: null,
  anulado: null,
  fechaLimiteSugerida: null,
  llamadas: [],
  actividades: [],
  abonos: [],
  log: [],
  saldo: { abonado: 0, saldo: null, moneda: null },
};

async function abrir() {
  const { default: pagina } = await import("@/app/(app)/p/[programa]/deals/[id]/page");
  return pagina({ params: Promise.resolve({ programa: "programa-a", id: ID }) });
}

beforeEach(() => {
  paginaDeLecturaDeOperacion.mockReset().mockResolvedValue(SESSION);
  requireSesionReal.mockReset().mockResolvedValue(SESSION);
  marcarDealVisto.mockReset();
  marcarNovedadesCalendlyDelDealVistas.mockReset().mockResolvedValue(0);
  rolDeVista.mockReset().mockResolvedValue("closer");
  programaVisiblePorSlug.mockReset().mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
  fichaDeDeal.mockReset().mockResolvedValue(FICHA);
  opcionesDeFicha.mockReset().mockResolvedValue({ areas: [], cohortes: [], motivos: [], owners: [], plataformas: [] });
  alertasDelDeal.mockReset().mockResolvedValue(null);
  notFound.mockClear();
});

describe("alcance de deals desde la sesión (ADR 0075)", () => {
  it("closer ve lo suyo; gerente y developer ven todo", async () => {
    const { alcanceDeDeals } = await import("@/lib/auth/alcance-deals");
    expect(await alcanceDeDeals(SESSION as never)).toEqual({ tipo: "dueno", userId: "u-closer" });
    rolDeVista.mockResolvedValueOnce("gerente");
    expect(await alcanceDeDeals(SESSION as never)).toEqual({ tipo: "todos" });
    rolDeVista.mockResolvedValueOnce("developer");
    expect(await alcanceDeDeals(SESSION as never)).toEqual({ tipo: "todos" });
  });

  it("developer viendo como closer queda acotado a su usuario", async () => {
    const { alcanceDeDeals } = await import("@/lib/auth/alcance-deals");
    const developer = { user: { ...SESSION.user, id: "u-dev", rol: "developer" } };
    rolDeVista.mockResolvedValueOnce("closer");
    expect(await alcanceDeDeals(developer as never)).toEqual({ tipo: "dueno", userId: "u-dev" });
  });
});

describe("abreFichaDeDeal: rol, marca y dueño (ADR 0154)", () => {
  // Bug (9-dic): Students enlazaba todos los deals a quien opera como closer y los ajenos daban 404.
  it.each([
    // rol, marca, [propio, sin dueño, ajeno]
    ["developer", false, [true, true, true]],
    ["gerente", false, [true, true, true]],
    ["gerente", true, [true, true, true]],
    ["closer", false, [true, true, false]],
    ["customer_success", false, [false, false, false]],
    ["customer_success", true, [true, true, false]],
    ["paid_trafficker", false, [false, false, false]],
    ["paid_trafficker", true, [true, true, false]],
    ["media", false, [false, false, false]],
    ["media", true, [false, false, false]],
    ["editor", true, [false, false, false]],
    ["audiovisual", true, [false, false, false]],
    ["consulta", false, [true, true, true]],
  ] as const)("%s con marca %s", async (rol, operaComoCloser, esperado) => {
    const { abreFichaDeDeal } = await import("@/lib/auth/alcance-deals");
    const actor = { userId: "yo", rol, operaComoCloser };
    expect(["yo", null, "otro"].map((ownerUserId) => abreFichaDeDeal(actor, { ownerUserId }))).toEqual(esperado);
  });
});

describe("ficha de deal", () => {
  // Falla si abrir la ficha marca como vista una novedad del equipo desde una cuenta que no escribe (ADR 0167).
  it("una cuenta de solo lectura abre el deal ajeno sin dejar rastro", async () => {
    paginaDeLecturaDeOperacion.mockResolvedValueOnce({ user: { ...SESSION.user, id: "u-consulta", rol: "consulta" } });
    rolDeVista.mockResolvedValue("consulta");
    await abrir();
    expect(marcarDealVisto).not.toHaveBeenCalled();
    expect(marcarNovedadesCalendlyDelDealVistas).not.toHaveBeenCalled();
  });

  it("un closer recibe 404 al forjar la ficha de otro dueño", async () => {
    fichaDeDeal.mockResolvedValueOnce({ ...FICHA, owner: { id: "u-ajeno", nombre: "Ajeno" } });
    await expect(abrir()).rejects.toThrow("notFound");
  });

  it.each([
    ["propio", FICHA.owner],
    ["sin dueño", null],
  ])("un closer abre un deal %s", async (_caso, owner) => {
    fichaDeDeal.mockResolvedValueOnce({ ...FICHA, owner });
    await expect(abrir()).resolves.toBeTruthy();
  });

  it("537: abrir la ficha marca vistas las novedades de Calendly del usuario, aunque no sea el dueño, y «Ver como» no las consume", async () => {
    fichaDeDeal.mockResolvedValueOnce({ ...FICHA, owner: null });
    await abrir();
    expect(marcarNovedadesCalendlyDelDealVistas).toHaveBeenCalledWith({}, { dealId: ID, programId: "p-1", userId: "u-closer" });

    marcarNovedadesCalendlyDelDealVistas.mockClear();
    requireSesionReal.mockResolvedValueOnce({ user: { ...SESSION.user, id: "u-dev" } });
    await abrir();
    expect(marcarNovedadesCalendlyDelDealVistas).not.toHaveBeenCalled();
    expect(marcarDealVisto).not.toHaveBeenCalled();
  });

  it.each(["gerente", "developer"] as const)("%s abre el deal de cualquier dueño", async (rol) => {
    rolDeVista.mockResolvedValue(rol);
    fichaDeDeal.mockResolvedValueOnce({ ...FICHA, owner: { id: "u-ajeno", nombre: "Ajeno" } });
    await expect(abrir()).resolves.toBeTruthy();
  });
});
