import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { changeLog, dealEtapaHistorial, dealLineas, deals, leads, miembrosPrograma, programs, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { congelarComisionDeLineas } from "@/lib/deals/comision-de-linea";
import { deshacerEvento } from "@/lib/deshacer/deshacer";
import { comisionesDeDeals } from "@/lib/queries/comision";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let skuId: string;
let gerenteId: string;
let closerId: string;
let tokenGerente: string;
let tokenCloser: string;
let secuencia = 0;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  estado.db = db;
});
afterAll(async () => {
  estado.db = null;
  await cerrar();
});

beforeEach(async () => {
  await vaciar();
  const [programa] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "corregir-comision", nombre: "Corregir comisión" }).returning();
  programId = programa.id;
  const [gerente, closer] = await db.insert(users).values([
    { email: "gerente-comision@retia.test", nombre: "Gerente", rol: "gerente" },
    { email: "closer-comision@retia.test", nombre: "Closer de la venta", rol: "closer", closerId: "closer-comision" },
  ]).returning();
  gerenteId = gerente.id;
  closerId = closer.id;
  await db.insert(miembrosPrograma).values({ userId: closerId, programId });
  const [ciclo] = await insertarCiclosDePrueba(db, { programId, codigo: "C3", metaCupos: 10, fechaInicioVentas: "2026-11-01", fechaCierreVentas: "2026-11-30", fechaInicioClases: "2026-12-01" });
  [{ id: skuId }] = await db.insert(skus).values({
    programId, nombre: "Virtual C3", slug: "virtual-c3", cohortId: ciclo.id, codigo: "VIRTUAL-C3", precioListaUsd: "1000", cuentaComoCupo: true, comisionPorcentaje: "10",
  }).returning();
  const [tg, tc] = await Promise.all([
    emitirTokenPersonal(db, { userId: gerenteId, actorId: gerenteId, nombre: "Gerente", scope: "escritura" }),
    emitirTokenPersonal(db, { userId: closerId, actorId: closerId, nombre: "Closer", scope: "escritura" }),
  ]);
  tokenGerente = tg.valor;
  tokenCloser = tc.valor;
}, 60_000);

/** Un deal vendido con una línea de USD 1000: con el 10 % del SKU congelado por el primer abono, su comisión es USD 100. */
async function dealVendido(opciones: { abonar?: boolean } = {}) {
  const [lead] = await db.insert(leads).values({ programId, emailNormalizado: `comision-${++secuencia}@retia.test`, entrada: "crm" }).returning();
  const [deal] = await db.insert(deals).values({ programId, leadId: lead.id, ownerUserId: closerId, etapa: "ganado_parcial" }).returning();
  await db.insert(dealEtapaHistorial).values({ dealId: deal.id, a: "ganado_parcial" });
  const [linea] = await db.insert(dealLineas).values({ dealId: deal.id, programId, skuId, precioListaUsd: "1000", valorVendidoUsd: "1000" }).returning();
  if (opciones.abonar !== false) {
    await abonoDePrueba(db, { dealId: deal.id, lineaId: linea.id, programId, fecha: "2026-11-05", monto: "50", comprobanteUrl: "https://drive.google.com/abono" });
  }
  return { dealId: deal.id, lineaId: linea.id };
}

async function post(metodo: string, params: Record<string, unknown>, token: string) {
  const { POST } = await import("@/app/api/mcp/route");
  const respuesta = await POST(new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: metodo, params }),
  }));
  const bruto = await respuesta.text();
  const linea = bruto.startsWith("event:") ? bruto.split("\n").find((parte) => parte.startsWith("data: "))?.slice(6) ?? "{}" : bruto;
  return JSON.parse(linea) as Record<string, unknown>;
}
const contenido = (r: Record<string, unknown>) => (r.result as { structuredContent?: Record<string, unknown> } | undefined)?.structuredContent;
const texto = (r: Record<string, unknown>) => ((r.result as { content?: { text: string }[] } | undefined)?.content?.[0]?.text) ?? JSON.stringify(r);

const preparar = (dealId: string, lineaId: string, porcentaje: number, token = tokenGerente) => post("tools/call", {
  name: "preparar_accion",
  arguments: { programa: "corregir-comision", accion: "corregir_comision", argumentos: { deal_id: dealId, linea_id: lineaId, porcentaje } },
}, token);
const confirmar = (id: string, token = tokenGerente) => post("tools/call", { name: "confirmar_cambio", arguments: { id } }, token);

const porcentajeDe = async (lineaId: string) => (await db.select({ pct: dealLineas.comisionPorcentaje }).from(dealLineas).where(eq(dealLineas.id, lineaId)))[0].pct;

describe("acción MCP corregir_comision", () => {
  it("gerencia corrige el % congelado: la vista previa dice el antes y el después, la comisión de todas las lecturas cambia y el rastro dice mcp", async () => {
    const { dealId, lineaId } = await dealVendido();
    const previa = contenido(await preparar(dealId, lineaId, 15))!;
    const fila = (previa.filas as { se_puede_aplicar: boolean; dinero: { concepto: string; antes: { valor: number }; despues: { valor: number } }[]; antes: { porcentaje: number; closer: { nombre: string } }; despues: { porcentaje: number } }[])[0];
    expect(fila.se_puede_aplicar).toBe(true);
    expect([fila.antes.porcentaje, fila.despues.porcentaje, fila.antes.closer.nombre]).toEqual([10, 15, "Closer de la venta"]);
    const comision = fila.dinero.find((cambio) => cambio.concepto === "comision")!;
    expect([comision.antes.valor, comision.despues.valor]).toEqual([100, 150]);
    expect(await porcentajeDe(lineaId)).toBe("10.00");

    expect(contenido(await confirmar(previa.id as string))!.filas).toEqual([expect.objectContaining({ estado: "aplicada", evento_id: expect.any(String) })]);
    expect(await porcentajeDe(lineaId)).toBe("15.00");
    // Mi espacio, el Hub y comision_por_linea leen `saldosDeLineas`: la misma cadena que `comisionesDeDeals`.
    expect((await comisionesDeDeals(db, [dealId])).get(dealId)).toBe(150);
    const [rastro] = await db.select().from(changeLog).where(and(eq(changeLog.registroId, lineaId), eq(changeLog.campo, "comisionPorcentaje"), eq(changeLog.origen, "mcp")));
    expect(rastro).toMatchObject({ tabla: "deal_lineas", userId: gerenteId, valorAnterior: "10.00", valorNuevo: "15.00" });
  });

  it("un closer no la descubre, aunque la comisión sea suya, y una preparación forjada se rechaza", async () => {
    const { dealId, lineaId } = await dealVendido();
    const capacidades = contenido(await post("tools/call", { name: "capacidades", arguments: {} }, tokenCloser))!;
    expect((capacidades.acciones as { clave: string }[]).map((accion) => accion.clave)).not.toContain("corregir_comision");
    expect(texto(await preparar(dealId, lineaId, 50, tokenCloser))).toContain("No puedes usar esa acción");
    expect(await porcentajeDe(lineaId)).toBe("10.00");
  });

  it("una línea sin % congelado se rechaza: la fija el sistema con el primer pago", async () => {
    const { dealId, lineaId } = await dealVendido({ abonar: false });
    const fila = (contenido(await preparar(dealId, lineaId, 15))!.filas as { se_puede_aplicar: boolean; razon: string }[])[0];
    expect(fila).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("no tiene comisión congelada") });
  });

  it("se deshace la corrección y vuelve el % anterior; congelar el % no se deshace", async () => {
    const { dealId, lineaId } = await dealVendido();
    const previa = contenido(await preparar(dealId, lineaId, 15))!;
    await confirmar(previa.id as string);
    const [corregida] = await db.select({ id: changeLog.id }).from(changeLog).where(and(eq(changeLog.registroId, lineaId), eq(changeLog.origen, "mcp")));
    // Bug que atrapa: el closer dueño del deal deshacía por la bitácora la corrección de gerencia y se saltaba `auditaComision`.
    await expect(deshacerEvento(db, { userId: closerId, rol: "closer", operaComoCloser: true }, { dealId, evento: { tipo: "cambio", changeLogId: corregida.id } }, { origen: "app" }))
      .rejects.toThrow(/Solo gerencia/);
    expect(await porcentajeDe(lineaId)).toBe("15.00");
    const gerente = { userId: gerenteId, rol: "gerente" as const, operaComoCloser: false };
    await deshacerEvento(db, gerente, { dealId, evento: { tipo: "cambio", changeLogId: corregida.id } }, { origen: "mcp" });
    expect(await porcentajeDe(lineaId)).toBe("10.00");

    // Bug que atrapa: el % que congela el sistema (de nada a un valor) se ofrecía como deshacible y soltarlo dejaba la venta sin comisión.
    const otro = await dealVendido({ abonar: false });
    await congelarComisionDeLineas(db, otro.dealId, { actorId: gerenteId, etiqueta: "Prueba", origen: "app" });
    const [congelada] = await db.select({ id: changeLog.id }).from(changeLog).where(and(eq(changeLog.registroId, otro.lineaId), eq(changeLog.campo, "comisionPorcentaje")));
    await expect(deshacerEvento(db, gerente, { dealId: otro.dealId, evento: { tipo: "cambio", changeLogId: congelada.id } }, { origen: "app" }))
      .rejects.toThrow(/congela el sistema/);
    expect(await porcentajeDe(otro.lineaId)).toBe("10.00");
  });
});
