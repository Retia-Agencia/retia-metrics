import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import {
  calls,
  cierresDeVentasWhatsapp,
  dealEtapaHistorial,
  deals,
  leads,
  programs,
  users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { guardarCierreDeVentas } from "@/lib/catalogo/cierres-de-ventas-whatsapp";
import { cifrasDelDia } from "@/lib/hub/cifras-de-comercial";
import { explicacionesDeComercial } from "@/lib/hub/explicaciones-de-comercial";
import { showPorCitaDelRango } from "@/lib/queries/tasa-show-por-cita";
import { armarVistaDelDashboard } from "@/lib/queries/vista-dashboard";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";

/**
 * `POST /api/cierre-de-ventas` (ticket 509) por su puerta pública. Base y no puro: la paridad es contra la tarjeta
 * «El día» de Comercial leída de la base, y lo que se prueba es que el endpoint no tenga una definición propia.
 */

const holder: { db: Db | null } = { db: null };
vi.mock("@/lib/db", () => ({ get db() { return holder.db; } }));
vi.mock("@/lib/auth/guards", () => ({
  respuestaDeError(error: { status?: number; message?: string }) {
    return Response.json({ error: error.message ?? "Error interno." }, { status: error.status ?? 500 });
  },
}));

import { POST } from "@/app/api/cierre-de-ventas/route";

const SECRETO = "secreto-509";
const anterior = process.env.SEMAFORO_SECRETO;
const GRUPO = "120363407067394622@g.us";
const LUNES = "2026-12-07";
const bogota = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-05:00`);

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let silencioso: string;
let ana: string;
let bea: string;
let gerente: string;
let secuencia = 0;

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));

beforeEach(async () => {
  await vaciar();
  holder.db = db;
  process.env.SEMAFORO_SECRETO = SECRETO;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(bogota(LUNES, "07:30"));
  const [programa, otro] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, nombre: "Tactical Investor", slug: "tactical" },
    { ...PROGRAMA_DE_PRUEBA, nombre: "Comunicarte", slug: "comunicarte" },
  ]).returning();
  programId = programa.id;
  silencioso = otro.id;
  const cuentas = await db.insert(users).values([
    { email: "ana@retia.test", nombre: "Ana Pérez", rol: "closer", closerId: "Ana" },
    { email: "bea@retia.test", nombre: "Bea Gómez", rol: "closer", closerId: "Bea" },
    { email: "gerente@retia.test", rol: "gerente" },
  ]).returning();
  [ana, bea, gerente] = cuentas.map((cuenta) => cuenta.id);
  await db.insert(cierresDeVentasWhatsapp).values([
    { programId, activo: true, destino: GRUPO },
    { programId: silencioso, activo: true, destino: "120363428389134125@g.us" },
  ]);
});

afterEach(() => {
  holder.db = null;
  vi.useRealTimers();
  if (anterior === undefined) delete process.env.SEMAFORO_SECRETO;
  else process.env.SEMAFORO_SECRETO = anterior;
});

afterAll(async () => cerrar());

async function deal(owner: string, opciones: { vendidoEn?: Date } = {}): Promise<string> {
  const [lead] = await db.insert(leads).values({
    fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId, emailNormalizado: `lead-${++secuencia}@retia.test`,
  }).returning();
  const [d] = await db.insert(deals).values({
    programId, leadId: lead.id, ownerUserId: owner, etapa: opciones.vendidoEn ? "ganado_parcial" : "agendado",
  }).returning();
  if (opciones.vendidoEn) await db.insert(dealEtapaHistorial).values({ dealId: d.id, a: "ganado_parcial", fecha: opciones.vendidoEn });
  return d.id;
}

async function cita(closer: string, cuando: Date, resultado: "show" | "no_show" | "agendada" | "cancelada") {
  await db.insert(calls).values({ programId, dealId: await deal(closer), closerUserId: closer, fechaAgenda: cuando, resultado });
}

function pedir(body: unknown, conSecreto = true): Promise<Response> {
  return POST(new Request("https://crm.retia.test/api/cierre-de-ventas", {
    method: "POST",
    headers: { ...(conSecreto ? { "x-semaforo-secreto": SECRETO } : {}), "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
}

/** Las cifras de Comercial › El día para ese closer y ese día, por el mismo camino que la página del Hub. */
async function delHub(dia: string, claveCloser: string) {
  const ahora = new Date();
  const [vista, showPorCita] = await Promise.all([
    armarVistaDelDashboard({ programId, hoy: dia, periodo: { preset: "hoy" }, preset: "hoy", claveCloser, ahora }, db),
    showPorCitaDelRango({ programId, rango: { desde: dia, hasta: dia }, claveCloser }, ahora, db),
  ]);
  const cifras = cifrasDelDia({
    embudo: vista.embudo, showPorCita, explicaciones: explicacionesDeComercial(),
    contexto: { programa: "Tactical Investor", cohorte: null, rango: { desde: dia, hasta: dia }, hoy: dia, closer: null },
  });
  return { citas: cifras.citas.valor, realizadas: cifras.realizadas.valor, sinResultado: showPorCita.sinMarcar, ventas: cifras.ventas.valor };
}

/** Lee del texto las cifras de cada closer bajo cada fecha. */
function lineasDelTexto(texto: string) {
  const bloques = new Map<string, Map<string, { citas: number; realizadas: number; sinResultado: number; ventas: number }>>();
  let actual: Map<string, { citas: number; realizadas: number; sinResultado: number; ventas: number }> | null = null;
  for (const renglon of texto.split("\n")) {
    const fecha = /^\*\S+ (\d+) dic 2026\*$/.exec(renglon);
    if (fecha) bloques.set(fecha[1], (actual = new Map()));
    const linea = /^• (.+?): (\d+) citas? · (\d+) realizadas?(?: \(parcial: (\d+) citas? sin resultado\))? · (\d+) ventas?$/.exec(renglon);
    if (linea && actual) {
      actual.set(linea[1], { citas: Number(linea[2]), realizadas: Number(linea[3]), sinResultado: Number(linea[4] ?? 0), ventas: Number(linea[5]) });
    }
  }
  return bloques;
}

describe("cierre de ventas por WhatsApp", () => {
  it("sin el secreto responde 401 sin cuerpo (falla si el endpoint queda abierto: cifras del negocio sin sesión)", async () => {
    const respuesta = await pedir({}, false);
    expect(respuesta.status).toBe(401);
    expect(await respuesta.text()).toBe("");
  });

  it("el lunes revisa viernes, sábado y domingo y cada línea cuadra con Comercial › El día por closer y día (falla si el cierre recalcula aparte, se salta el viernes o el fin de semana, o calla que Realizadas es parcial)", async () => {
    await cita(ana, bogota("2026-12-04", "10:00"), "show"); // viernes
    await cita(ana, bogota("2026-12-05", "09:00"), "show");
    await cita(ana, bogota("2026-12-05", "10:00"), "agendada"); // pasó sin resultado: Realizadas es parcial
    await cita(ana, bogota("2026-12-05", "11:00"), "cancelada");
    await cita(bea, bogota("2026-12-05", "15:00"), "no_show");
    await deal(ana, { vendidoEn: bogota("2026-12-06", "12:00") }); // domingo: solo una venta

    const respuesta = await pedir({});
    expect(respuesta.status).toBe(200);
    const { envios } = await respuesta.json();
    const tactical = envios.find((envio: { slug: string }) => envio.slug === "tactical");
    expect(tactical).toMatchObject({ programa: "Tactical Investor", destino: GRUPO, dias: ["2026-12-04", "2026-12-05", "2026-12-06"] });
    expect(tactical.texto).toContain("_Días revisados: viernes 4 dic 2026, sábado 5 dic 2026 y domingo 6 dic 2026_");

    const bloques = lineasDelTexto(tactical.texto);
    expect([...bloques.keys()]).toEqual(["4", "5", "6"]);
    expect([...bloques.get("5")!.keys()]).toEqual(["Ana", "Bea"]);
    expect([...bloques.get("6")!.keys()]).toEqual(["Ana"]);
    for (const [dia, closers] of [["2026-12-04", { Ana: ana }], ["2026-12-05", { Ana: ana, Bea: bea }], ["2026-12-06", { Ana: ana }]] as const) {
      for (const [nombre, id] of Object.entries(closers)) {
        expect(bloques.get(dia.slice(-1))!.get(nombre), `${nombre} el ${dia}`).toEqual(await delHub(dia, id));
      }
    }
    expect(bloques.get("5")!.get("Ana")!.sinResultado).toBeGreaterThan(0);
    expect(tactical.texto).not.toContain("@retia.test");
  });

  it("sin actividad manda «Sin actividad» con los días revisados, omite el fin de semana vacío y no manda nada sábado ni domingo (falla si el grupo se queda sin mensaje un día hábil o recibe uno el fin de semana)", async () => {
    await cita(ana, bogota("2026-12-05", "09:00"), "show"); // el sábado no es del martes
    vi.setSystemTime(bogota("2026-12-08", "07:30"));
    const { envios } = await (await pedir(undefined)).json();
    expect(envios.map((envio: { slug: string }) => envio.slug)).toEqual(["comunicarte", "tactical"]);
    expect(envios[1]).toMatchObject({ dias: ["2026-12-07"] });
    expect(envios[1].texto).toBe("*Cierre de ventas · Tactical Investor*\n_Día revisado: lunes 7 dic 2026_\n\n*Lunes 7 dic 2026*\nSin actividad");

    // Lunes 7 en Comunicarte, que no tuvo nada: el viernes sale vacío y el fin de semana sin actividad no aparece.
    const lunes = (await (await pedir({ hoy: "2026-12-07" })).json()).envios[0];
    expect(lunes).toMatchObject({ slug: "comunicarte", dias: ["2026-12-04", "2026-12-05", "2026-12-06"] });
    expect(lunes.texto).toContain("*Viernes 4 dic 2026*\nSin actividad");
    expect(lunes.texto).not.toContain("*Sábado");

    expect(await (await pedir({ hoy: "2026-12-05" })).json()).toEqual({ envios: [] });
    expect(await (await pedir({ hoy: "2026-12-06" })).json()).toEqual({ envios: [] });
  });

  it("solo quien administra guarda la configuración, y guardar dos veces edita la misma fila (falla si un closer cambia el grupo o se duplica el programa)", async () => {
    await expect(guardarCierreDeVentas(db, { id: ana, rol: "closer" }, silencioso, { activo: false, destino: GRUPO }))
      .rejects.toMatchObject({ status: 403 });
    await guardarCierreDeVentas(db, { id: gerente, rol: "gerente" }, silencioso, { activo: false, destino: GRUPO });
    const filas = await db.select().from(cierresDeVentasWhatsapp).where(eq(cierresDeVentasWhatsapp.programId, silencioso));
    expect(filas).toMatchObject([{ activo: false, destino: GRUPO }]);
  });
});
