import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { calls, deals, leads, programs, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { embudoDelRango } from "@/lib/queries/dashboard";
import { listaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

/**
 * 421 fase 2: Confirmadas es un subconjunto de Citas, no una segunda consulta. Falla si la cifra y su lista dejan de
 * coincidir, si cuenta una cita anulada, una cancelada o una de otro programa, o si deja de ser parte de Citas.
 */
const RANGO = { desde: "2026-11-01", hasta: "2026-11-30" };
const fecha = (dia: number) => new Date(`2026-11-${String(dia).padStart(2, "0")}T10:00:00-05:00`);
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  await vaciar();
  const [programa, otro] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "confirmadas", nombre: "Confirmadas" },
    { ...PROGRAMA_DE_PRUEBA, slug: "confirmadas-otro", nombre: "Otro programa" },
  ]).returning();
  programId = programa.id;
  const [closer] = await db.insert(users).values({ email: "closer-confirmadas@retia.test", rol: "closer" }).returning();
  const dealDe = async (programaId: string, numero: number) => {
    const [lead] = await db.insert(leads).values({
      programId: programaId, emailNormalizado: `confirmada-${numero}@retia.test`, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    }).returning();
    return db.insert(deals).values({ programId: programaId, leadId: lead.id, etapa: "en_gestion" }).returning().then(([deal]) => deal);
  };
  const a = await dealDe(programId, 1);
  const b = await dealDe(programId, 2);
  const c = await dealDe(programId, 3);
  const d = await dealDe(programId, 4);
  const e = await dealDe(programId, 5);
  const ajeno = await dealDe(otro.id, 6);
  await db.insert(calls).values([
    { id: id(1), programId, dealId: a.id, fechaAgenda: fecha(3), resultado: "show", confirmacion: "confirmada" },
    { id: id(2), programId, dealId: b.id, fechaAgenda: fecha(4), resultado: "agendada", confirmacion: "confirmada" },
    // Citas que sí cuentan, pero sin la marca de confirmada.
    { id: id(3), programId, dealId: c.id, fechaAgenda: fecha(5), resultado: "show", confirmacion: "no_confirmada" },
    { id: id(4), programId, dealId: d.id, fechaAgenda: fecha(6), resultado: "no_show" },
    // Confirmadas pero anulada, cancelada y de otro programa: ninguna cuenta.
    { id: id(5), programId, dealId: e.id, fechaAgenda: fecha(7), resultado: "show", confirmacion: "confirmada", anuladoEn: fecha(20), anuladoPor: closer.id, motivoAnulacion: "captura duplicada" },
    { id: id(6), programId, dealId: e.id, fechaAgenda: fecha(8), resultado: "cancelada", confirmacion: "confirmada" },
    { id: id(7), programId: otro.id, dealId: ajeno.id, fechaAgenda: fecha(9), resultado: "show", confirmacion: "confirmada" },
  ]);
});

afterAll(async () => cerrar());

describe("Confirmadas", () => {
  it("la cifra es el total de su lista y es parte de Citas", async () => {
    const alcance = { programId, rango: RANGO };
    const hoy = RANGO.hasta;
    const embudo = await embudoDelRango(alcance, db, new Date(`${hoy}T12:00:00-05:00`));
    const [lista] = await listaDeMetrica("agendas", { ...alcance, hoy, confirmacion: "confirmada" }, 1, db);
    const [citas] = await listaDeMetrica("agendas", { ...alcance, hoy }, 1, db);
    expect(embudo.confirmadas).toBe(2);
    expect(lista.subtotal.cantidad).toBe(embudo.confirmadas);
    expect(citas.subtotal.cantidad).toBe(embudo.agendas);
    expect(embudo.confirmadas).toBeLessThanOrEqual(embudo.agendas);
  });
});
