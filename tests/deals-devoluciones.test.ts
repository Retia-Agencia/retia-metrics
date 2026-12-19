import { skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { deals, leads, motivos, plataformasPago, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { anularAbono, registrarAbono } from "@/lib/deals/abonos";
import { anularDevolucion, registrarDevolucion } from "@/lib/deals/devoluciones";
import { saldosDeLineas } from "@/lib/queries/saldo";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

/**
 * Ticket 242: una devolución es plata que entró y salió, no un abono anulado. Base y no puro: el tope y lo neto salen
 * de `saldosDeLineas` sobre abonos y devoluciones reales, y el cierre por devolución total pasa por `moverEtapa`.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let dealId: string;
let closer: string;
let otroCloser: string;
let gerente: string;
let soporte: string;
let motivoPerdida: string;
let abonoId: string;

const comoCloser = (userId: string) => ({ userId, rol: "closer" as const, operaComoCloser: false });
const comprobante = "https://drive.google.com/c";
const devolucion = (monto: string) => ({ dealId, fecha: "2026-10-05", monto, motivo: "El cliente desistió", comprobanteUrl: comprobante });
const devolucionTotal = (monto: string) => ({ ...devolucion(monto), motivoPerdidaId: motivoPerdida });
const etapaDelDeal = async () => (await db.select().from(deals).where(eq(deals.id, dealId)))[0];
const lineaUnica = async () => [...(await saldosDeLineas(db, [dealId])).values()][0];

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();
  const [p] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "p", nombre: "P" }).returning();
  const [c] = await insertarCiclosDePrueba(db, { programId: p.id, codigo: "C1", metaCupos: 10, fechaInicioClases: "2026-10-01", fechaCierreVentas: "2026-09-30" });
  await skuVirtualDePrueba(db, c.id);
  const [u, o, g, s] = await db.insert(users).values([
    { email: "maru@retiagrowth.com", rol: "closer", closerId: "Maru" },
    { email: "otro@retiagrowth.com", rol: "closer", closerId: "Otro" },
    { email: "gerente@retiagrowth.com", rol: "gerente" },
    { email: "soporte@retiagrowth.com", rol: "customer_success" },
  ]).returning();
  closer = u.id; otroCloser = o.id; gerente = g.id; soporte = s.id;
  const [l] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: p.id, emailNormalizado: "ana@correo.co" }).returning();
  const [d] = await db.insert(deals)
    .values({ leadId: l.id, programId: p.id, cohortId: c.id, etapa: "atendido", ownerUserId: closer, valorVendidoUsd: "797" })
    .returning();
  dealId = d.id;
  const [plataforma] = await db.insert(plataformasPago).values({ nombre: "Plataforma devoluciones" }).returning();
  // El nombre no importa: el motivo lo elige quien registra, el código no busca uno por nombre.
  motivoPerdida = (await db.insert(motivos).values({ nombre: "Pidió la plata", tipo: "perdida" }).returning())[0].id;
  // Un abono parcial de 500 deja el deal en Ganado Pago Parcial con una sola línea.
  ({ abonoId } = await registrarAbono(db, comoCloser(closer), { dealId, fecha: "2026-09-28", monto: "500", plataformaId: plataforma.id, comprobanteUrl: comprobante }));
});

afterAll(async () => {
  await cerrar();
});

describe("registrarDevolucion", () => {
  // Falla si la reja del tope deja de leer lo abonado NETO: se devolvería dos veces la misma plata (D-8).
  it("no devuelve más de lo abonado neto de la línea: exacto pasa, un centavo más se rechaza", async () => {
    await expect(registrarDevolucion(db, comoCloser(closer), devolucion("500.01"))).rejects.toMatchObject({ status: 422 });
    // Una fecha futura cerraría el deal hoy y restaría de la caja después (hallazgo de la revisión del 19-dic).
    await expect(registrarDevolucion(db, comoCloser(closer), { ...devolucionTotal("500"), fecha: "2999-01-01" }))
      .rejects.toMatchObject({ status: 422 });
    await registrarDevolucion(db, comoCloser(closer), devolucion("200"));
    await expect(registrarDevolucion(db, comoCloser(closer), devolucion("300.01"))).rejects.toMatchObject({ status: 422 });
    await expect(registrarDevolucion(db, comoCloser(closer), devolucionTotal("300"))).resolves.toMatchObject({ total: true });
  });

  // Falla si una parcial mueve el deal (dejaría de contar como venta, D-5), si la total cierra sin el motivo de pérdida
  // que eligió la persona o si no lo cierra con él (D-3).
  it("la parcial deja el deal donde está; la total exige el motivo de pérdida y cierra el deal con él", async () => {
    await expect(registrarDevolucion(db, comoCloser(closer), devolucion("200"))).resolves.toMatchObject({ total: false, movioElDeal: false });
    expect((await etapaDelDeal()).etapa).toBe("ganado_parcial");

    await expect(registrarDevolucion(db, comoCloser(closer), devolucion("300"))).rejects.toMatchObject({ status: 422 });
    expect(await lineaUnica()).toMatchObject({ abonado: 300 });

    await expect(registrarDevolucion(db, comoCloser(closer), devolucionTotal("300"))).resolves.toMatchObject({ total: true, etapa: "cierre_perdido" });
    expect(await etapaDelDeal()).toMatchObject({ etapa: "cierre_perdido", motivoId: motivoPerdida });
  });

  // Falla si la acción deja de preguntar el permiso en el servidor (la petición forjada registraría plata ajena) o si
  // vuelve a pedir «Opera como closer» al gerente, que D-6 deja registrar por administrar.
  it("registra quien administra; no un closer en un deal ajeno ni un rol que no trabaja leads", async () => {
    await expect(registrarDevolucion(db, comoCloser(otroCloser), devolucion("100"))).rejects.toMatchObject({ status: 403 });
    await expect(registrarDevolucion(db, { userId: soporte, rol: "customer_success", operaComoCloser: false }, devolucion("100")))
      .rejects.toMatchObject({ status: 403 });
    await expect(registrarDevolucion(db, { userId: gerente, rol: "gerente", operaComoCloser: false }, devolucion("100")))
      .resolves.toMatchObject({ total: false });
  });
});

describe("anularAbono con devoluciones", () => {
  // Falla si anular el abono deja lo neto de la línea negativo: una devolución de plata que, para el CRM, nunca entró.
  it("se rechaza mientras la devolución esté vigente; anulada la devolución, el abono se anula", async () => {
    const { devolucionId } = await registrarDevolucion(db, comoCloser(closer), devolucion("200"));
    await expect(anularAbono(db, comoCloser(closer), { abonoId, motivo: "Mal tecleado" })).rejects.toMatchObject({ status: 409 });
    expect(await lineaUnica()).toMatchObject({ abonosVigentes: 1, devuelto: 200 });

    await anularDevolucion(db, comoCloser(closer), { devolucionId });
    await expect(anularAbono(db, comoCloser(closer), { abonoId, motivo: "Mal tecleado" })).resolves.toBeDefined();
  });
});

describe("saldosDeLineas con devoluciones", () => {
  // Falla si el saldo ignora las devoluciones (la ficha diría «pagado» con plata devuelta) o si cuenta las anuladas.
  it("una devolución vigente sube el saldo y baja lo abonado neto; anulada deja de contar", async () => {
    const { devolucionId } = await registrarDevolucion(db, comoCloser(closer), devolucion("200"));
    const conDevolucion = await lineaUnica();
    expect(conDevolucion).toMatchObject({ abonado: 300, devuelto: 200, abonosVigentes: 1 });
    expect(conDevolucion.saldo).toBe(conDevolucion.precio - 300);

    await anularDevolucion(db, comoCloser(closer), { devolucionId, motivo: "Mal tecleada" });
    const anulada = await lineaUnica();
    expect(anulada).toMatchObject({ abonado: 500, devuelto: 0, abonosVigentes: 1 });
    expect(anulada.saldo).toBe(anulada.precio - 500);
  });
});
