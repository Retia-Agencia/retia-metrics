import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { abonos, changeLog, deals, devoluciones, leads, miembrosPrograma, motivos, plataformasPago, plataformasPrograma, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { registrarAbono } from "@/lib/deals/abonos";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { vigente } from "@/lib/queries/vigente";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

/**
 * Ticket 242, acciones del MCP: `registrar_devolucion` y `anular_devolucion` llaman las mismas funciones que la ficha. La regla de
 * dinero (tope, neto, total) la prueba `tests/deals-devoluciones.test.ts`; aquí, que la vista previa la diga y que el efecto quede.
 */

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let closerId: string;
let token: string;
let dealId: string;
let motivoDePerdida: string;

beforeAll(async () => { ({ db, cerrar, vaciar } = await crearBaseReutilizable()); estado.db = db; });
afterAll(async () => { estado.db = null; await cerrar(); });

beforeEach(async () => {
  await vaciar();
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "devs", nombre: "Devs" }).returning();
  const [closer] = await db.insert(users).values({ email: "devs@retia.co", nombre: "Closer devs", rol: "closer", closerId: "Closer devs" }).returning();
  closerId = closer.id;
  await db.insert(miembrosPrograma).values({ userId: closerId, programId: programa.id, calendlyEmail: "devs@calendly.co" });
  token = (await emitirTokenPersonal(db, { userId: closerId, actorId: closerId, nombre: "Devs", scope: "escritura" })).valor;
  const [plataforma] = await db.insert(plataformasPago).values({ nombre: "Plataforma devs" }).returning();
  await db.insert(plataformasPrograma).values({ programId: programa.id, plataformaId: plataforma.id });
  const [ciclo] = await insertarCiclosDePrueba(db, { programId: programa.id, codigo: "D1", metaCupos: 10, fechaInicioClases: "2027-01-01", fechaInicioVentas: "2026-01-01", fechaCierreVentas: "2026-12-31" });
  await skuVirtualDePrueba(db, ciclo.id);
  const [lead] = await db.insert(leads).values({ programId: programa.id, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, emailNormalizado: "devs@correo.co" }).returning();
  const [deal] = await db.insert(deals).values({ leadId: lead.id, programId: programa.id, cohortId: ciclo.id, etapa: "atendido", ownerUserId: closerId, valorVendidoUsd: "797" }).returning();
  dealId = deal.id;
  motivoDePerdida = (await db.insert(motivos).values({ nombre: "Reembolso devs", tipo: "perdida" }).returning())[0].id;
  // Un abono de 500 deja el deal en Ganado con una sola línea.
  await registrarAbono(db, { userId: closerId, rol: "closer", operaComoCloser: false }, {
    dealId, fecha: "2026-09-28", monto: "500", plataformaId: plataforma.id, comprobanteUrl: "https://example.com/abono",
  });
});

async function post(metodo: string, params: Record<string, unknown>) {
  const { POST } = await import("@/app/api/mcp/route");
  const respuesta = await POST(new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: metodo, params }),
  }));
  const bruto = await respuesta.text();
  const linea = bruto.startsWith("event:") ? bruto.split("\n").find((x) => x.startsWith("data: "))?.slice(6) ?? "{}" : bruto;
  return JSON.parse(linea) as { result?: { structuredContent?: Record<string, unknown> } };
}
const contenido = (r: Awaited<ReturnType<typeof post>>) => r.result!.structuredContent!;
const preparar = async (accion: string, argumentos: Record<string, unknown>) =>
  contenido(await post("tools/call", { name: "preparar_accion", arguments: { programa: "devs", accion, argumentos } }));
const confirmar = async (id: string) => contenido(await post("tools/call", { name: "confirmar_cambio", arguments: { id } }));
const fila = (previa: Record<string, unknown>) => (previa.filas as { se_puede_aplicar: boolean; razon: string | null }[])[0];
const base = () => ({ deal_id: dealId, fecha: "2026-10-05", motivo: "El cliente desistió", comprobante_url: "https://example.com/devolucion" });
const etapaDelDeal = async () => (await db.select().from(deals).where(eq(deals.id, dealId)))[0].etapa;

describe("acciones MCP de devoluciones (ticket 242)", () => {
  // Falla si una devolución parcial por el MCP toca el abono, mueve el deal o no deja origen mcp en el rastro.
  it("registrar_devolucion parcial: dice que es parcial, no mueve el deal ni toca el abono, y el rastro es mcp", async () => {
    const etapa = await etapaDelDeal();
    const previa = await preparar("registrar_devolucion", { ...base(), monto: "100" });
    expect(fila(previa).se_puede_aplicar).toBe(true);
    expect(previa.texto_para_la_persona).toContain("devolución parcial");
    expect((await confirmar(previa.id as string)).filas).toEqual([expect.objectContaining({ estado: "aplicada" })]);
    const [devuelta] = await db.select().from(devoluciones).where(eq(devoluciones.dealId, dealId));
    expect(devuelta.monto).toBe("100.00");
    expect(await etapaDelDeal()).toBe(etapa);
    expect(await db.select().from(abonos).where(and(eq(abonos.dealId, dealId), vigente(abonos)))).toHaveLength(1);
    expect((await db.select().from(changeLog).where(eq(changeLog.registroId, devuelta.id))).every((x) => x.origen === "mcp")).toBe(true);
  });

  // Falla si una devolución total se confirma sin que quien confirma elija el motivo de pérdida, o si no cierra el deal.
  it("registrar_devolucion total: dice que es total, pide el motivo de pérdida y con él cierra el deal", async () => {
    const sinMotivo = await preparar("registrar_devolucion", { ...base(), monto: "500" });
    expect(fila(sinMotivo).se_puede_aplicar).toBe(false);
    expect(fila(sinMotivo).razon).toContain("motivo_de_perdida_id");
    expect(sinMotivo.texto_para_la_persona).toContain("devolución total");

    const previa = await preparar("registrar_devolucion", { ...base(), monto: "500", motivo_de_perdida_id: motivoDePerdida });
    expect(fila(previa).se_puede_aplicar).toBe(true);
    expect(previa.texto_para_la_persona).toContain("Cierre perdido");
    await confirmar(previa.id as string);
    expect(await etapaDelDeal()).toBe("cierre_perdido");
  });

  // Falla si se acepta una devolución sin comprobante o por encima de lo abonado.
  it("registrar_devolucion rechaza sin comprobante y por encima de lo abonado", async () => {
    const sinComprobante = { ...base(), comprobante_url: undefined };
    const respuesta = await post("tools/call", { name: "preparar_accion", arguments: { programa: "devs", accion: "registrar_devolucion", argumentos: { ...sinComprobante, monto: "10" } } });
    expect(JSON.stringify(respuesta)).toContain("Sin el enlace del comprobante, la devolución se registra a mano en la app");
    expect(fila(await preparar("registrar_devolucion", { ...base(), monto: "500.01" })).se_puede_aplicar).toBe(false);
  });

  // Falla si anular una devolución la borra, no guarda el motivo o reabre el deal que una total cerró.
  it("anular_devolucion la anula con motivo y origen mcp, y no reabre el deal cerrado", async () => {
    const registrada = await preparar("registrar_devolucion", { ...base(), monto: "500", motivo_de_perdida_id: motivoDePerdida });
    await confirmar(registrada.id as string);
    const [devuelta] = await db.select().from(devoluciones).where(eq(devoluciones.dealId, dealId));

    const previa = await preparar("anular_devolucion", { deal_id: dealId, devolucion_id: devuelta.id, motivo: "Se tecleó mal" });
    expect(fila(previa).se_puede_aplicar).toBe(true);
    expect(previa.texto_para_la_persona).toContain("Se tecleó mal");
    expect(previa.texto_para_la_persona).toContain("no lo reabre");
    await confirmar(previa.id as string);
    const [anulada] = await db.select().from(devoluciones).where(eq(devoluciones.id, devuelta.id));
    expect(anulada.anuladoEn).not.toBeNull();
    expect(anulada.motivoAnulacion).toBe("Se tecleó mal");
    expect(await etapaDelDeal()).toBe("cierre_perdido");
    expect((await db.select().from(changeLog).where(eq(changeLog.registroId, devuelta.id))).every((x) => x.origen === "mcp")).toBe(true);
  });
});
