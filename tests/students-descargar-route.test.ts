import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cohorts, dealEtapaHistorial, dealLineas, deals, leads, programs, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { cargarDatosDeStudents } from "@/lib/students/cargar-datos";
import { lineasDeStudents } from "@/lib/students/lineas-de-students";
import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

const { auth, programaVisiblePorSlug } = vi.hoisted(() => ({ auth: vi.fn(), programaVisiblePorSlug: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/auth/alcance", () => ({ programaVisiblePorSlug }));

let db: Db;
vi.mock("@/lib/db", () => ({ get db() { return db; } }));

const ID_GERENTE = "00000000-0000-4000-8000-000000000001";
const sesion = (rol: string) => ({ user: { id: ID_GERENTE, email: "g@example.test", rol, closerId: null } });

let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let ownerUserId: string;
let skuVirtual: string;
let skuUnoAUno: string;
let n = 0;

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));
afterAll(async () => cerrar());

beforeEach(async () => {
  await vaciar();
  auth.mockReset();
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "visible", nombre: "Visible" }).returning();
  programId = programa.id;
  const [, closer] = await db.insert(users).values([
    { id: ID_GERENTE, email: "g@example.test", rol: "gerente", nombre: "Gerencia" },
    { email: "closer@example.test", rol: "closer", closerId: "Closer Dueño", nombre: "Closer Dueño" },
  ]).returning();
  ownerUserId = closer!.id;
  const [cohorte] = await insertarCiclosDePrueba(db, {
    programId, codigo: "C3", metaCupos: 10, fechaInicioVentas: "2026-11-01",
    fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01",
  });
  [skuVirtual, skuUnoAUno] = (await db.insert(skus).values([
    { programId, nombre: "Virtual", slug: "virtual", cohortId: cohorte.id, codigo: "VIRTUAL-C3", precioListaUsd: "1000", cuentaComoCupo: true, comisionPorcentaje: "10" },
    { programId, nombre: "Uno a uno", slug: "uno-a-uno", cohortId: cohorte.id, codigo: "UNO-C3", precioListaUsd: "200", comisionPorcentaje: "5" },
  ]).returning()).map((s) => s.id);
  programaVisiblePorSlug.mockImplementation(async (_u: string, _r: string, slug: string) =>
    slug === "visible" ? { id: programId, slug: "visible", nombre: "Visible" } : null);
}, 60_000);

async function studentConLinea(nombre: string, skuId: string, monto: string) {
  const [lead] = await db.insert(leads).values({ programId, emailNormalizado: `s${++n}@retia.test`, nombre, entrada: "crm" }).returning();
  const [cohorte] = await db.select().from(cohorts);
  const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, cohortId: cohorte.id, ownerUserId, etapa: "ganado_parcial" }).returning();
  await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_parcial" });
  const [linea] = await db.insert(dealLineas).values({ dealId: deal.id, programId, skuId, precioListaUsd: monto, valorVendidoUsd: monto }).returning();
  await abonoDePrueba(db, { dealId: deal.id, lineaId: linea.id, programId, fecha: "2026-11-05", monto: "100", comprobanteUrl: "https://drive.google.com/abono" });
}

async function pedir(rol: string | null, query = "") {
  auth.mockResolvedValue(rol ? sesion(rol) : null);
  const { GET } = await import("@/app/(app)/p/[programa]/students/descargar.csv/route");
  return GET(new Request(`https://crm.example/p/visible/students/descargar.csv${query}`), {
    params: Promise.resolve({ programa: "visible" }),
  });
}

describe("GET /p/[programa]/students/descargar.csv", () => {
  it("con filtro de SKU trae exactamente las filas que la tabla pinta, no las de otro SKU", async () => {
    await studentConLinea("Ana Virtual", skuVirtual, "1000");
    await studentConLinea("Beto Virtual", skuVirtual, "1000");
    await studentConLinea("Cata Uno", skuUnoAUno, "200");
    const query = `?sku=${skuVirtual}&moneda=cop`;

    const { filas, pagos, filtro } = await cargarDatosDeStudents(db, { programId, busqueda: { sku: skuVirtual } });
    const enLaTabla = lineasDeStudents(filas, pagos, filtro).map(({ student }) => student.email);
    const respuesta = await pedir("gerente", query);
    const lineasCsv = (await respuesta.text()).split("\r\n");

    expect(respuesta.status).toBe(200);
    expect(enLaTabla).toHaveLength(2);
    expect(lineasCsv.slice(1).map((l) => l.split(",")[1]!.replaceAll('"', ""))).toEqual(enLaTabla);
    expect(lineasCsv.join("\n")).not.toContain("Cata Uno");
    expect(respuesta.headers.get("content-disposition")).toMatch(/^attachment; filename="students-visible-\d{4}-\d{2}-\d{2}\.csv"$/);
  });

  it("un rol que no ve Students recibe 403 y sin sesión 401", async () => {
    await studentConLinea("Ana Virtual", skuVirtual, "1000");
    expect((await pedir("paid_trafficker")).status).toBe(403);
    expect((await pedir(null)).status).toBe(401);
  });
});
