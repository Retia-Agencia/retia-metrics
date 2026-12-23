import { and, asc, count, eq, gte, inArray } from "drizzle-orm";
import { recibeAvisosDeEstudianteNuevo } from "@/lib/auth/roles";
import {
  abonos,
  avisosEstudianteNuevo,
  avisosEstudianteNuevoEnvios,
  cohorts,
  dealEtapaHistorial,
  deals,
  leads,
  miembrosPrograma,
  programs,
  users,
  usuariosWhatsapp,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { rutaDePrograma } from "@/lib/nav";
import { etapaVendida } from "@/lib/queries/metricas-filtros";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { vigente } from "@/lib/queries/vigente";
import { copDeAbono } from "@/lib/students/moneda";
import { tasasDelRango } from "@/lib/trm/consultar";
import type { RespuestaEstudiantesNuevos } from "./contrato";
import { textoDeAvisoEstudianteNuevo } from "./texto";

const VENTANA_MS = 48 * 60 * 60 * 1000;

export async function resumenDelDia(db: Db, desde: Date): Promise<{ avisos: number; entregados: number }> {
  const [[avisos], [envios]] = await Promise.all([
    db.select({ n: count() }).from(avisosEstudianteNuevo).where(gte(avisosEstudianteNuevo.creadoEn, desde)),
    db.select({ n: count() }).from(avisosEstudianteNuevoEnvios).where(gte(avisosEstudianteNuevoEnvios.enviadoEn, desde)),
  ]);
  return { avisos: Number(avisos?.n ?? 0), entregados: Number(envios?.n ?? 0) };
}

interface DestinatarioElegible {
  programId: string;
  telefono: string;
}

async function destinatariosElegibles(db: Db): Promise<DestinatarioElegible[]> {
  const filas = await db
    .select({
      programId: miembrosPrograma.programId,
      telefono: usuariosWhatsapp.telefono,
      rol: users.rol,
    })
    .from(usuariosWhatsapp)
    .innerJoin(users, eq(users.id, usuariosWhatsapp.userId))
    .innerJoin(miembrosPrograma, eq(miembrosPrograma.userId, users.id))
    .where(and(eq(users.activo, true), eq(miembrosPrograma.activo, true)));
  return filas
    .filter((fila) => recibeAvisosDeEstudianteNuevo(fila.rol))
    .map(({ programId, telefono }) => ({ programId, telefono }));
}

export async function estudiantesNuevosPendientes(
  db: Db,
  input: { origen: string; ahora?: Date },
): Promise<RespuestaEstudiantesNuevos> {
  const ahora = input.ahora ?? new Date();
  const desde = new Date(ahora.getTime() - VENTANA_MS);
  const [avisos, destinatarios] = await Promise.all([
    db
      .select({
        avisoId: avisosEstudianteNuevo.id,
        creadoEn: avisosEstudianteNuevo.creadoEn,
        programId: avisosEstudianteNuevo.programId,
        dealId: deals.id,
        etapa: deals.etapa,
        programa: programs.nombre,
        slug: programs.slug,
        exigeCedula: programs.exigeCedula,
        nombre: leads.nombre,
        telefono: leads.telefono,
        correo: leads.emailNormalizado,
        cedula: leads.cedula,
        cohorte: cohorts.codigo,
      })
      .from(avisosEstudianteNuevo)
      .innerJoin(deals, eq(deals.id, avisosEstudianteNuevo.dealId))
      .innerJoin(leads, eq(leads.id, deals.leadId))
      .innerJoin(programs, eq(programs.id, avisosEstudianteNuevo.programId))
      .leftJoin(cohorts, and(eq(cohorts.id, deals.cohortId), eq(cohorts.programId, deals.programId)))
      // Una venta deshecha deja su aviso escrito (uno por deal, para siempre): mientras no sea venta, no se entrega.
      .where(and(gte(avisosEstudianteNuevo.creadoEn, desde), vigente(deals), etapaVendida()))
      .orderBy(asc(avisosEstudianteNuevo.creadoEn), asc(avisosEstudianteNuevo.id)),
    destinatariosElegibles(db),
  ]);

  const telefonosCs = [...new Set(destinatarios.map((fila) => fila.telefono))].sort();
  const porPrograma = new Map<string, string[]>();
  for (const destinatario of destinatarios) {
    const lista = porPrograma.get(destinatario.programId) ?? [];
    if (!lista.includes(destinatario.telefono)) lista.push(destinatario.telefono);
    porPrograma.set(destinatario.programId, lista);
  }
  for (const lista of porPrograma.values()) lista.sort();

  const ids = avisos.map((aviso) => aviso.avisoId);
  const dealIds = avisos.map((aviso) => aviso.dealId);
  const [confirmadas, saldos, historiales, abonosVigentes] = await Promise.all([
    ids.length === 0
      ? Promise.resolve([])
      : db.select({ avisoId: avisosEstudianteNuevoEnvios.avisoId, telefono: avisosEstudianteNuevoEnvios.telefono })
        .from(avisosEstudianteNuevoEnvios)
        .where(inArray(avisosEstudianteNuevoEnvios.avisoId, ids)),
    saldosDeDeals(db, dealIds),
    dealIds.length === 0
      ? Promise.resolve([])
      : db.select({ dealId: dealEtapaHistorial.dealId, a: dealEtapaHistorial.a, fecha: dealEtapaHistorial.fecha, id: dealEtapaHistorial.id })
        .from(dealEtapaHistorial)
        .where(inArray(dealEtapaHistorial.dealId, dealIds))
        .orderBy(asc(dealEtapaHistorial.fecha), asc(dealEtapaHistorial.id)),
    dealIds.length === 0
      ? Promise.resolve([])
      : db.select({ dealId: abonos.dealId, fecha: abonos.fecha, monto: abonos.monto, moneda: abonos.moneda, montoCop: abonos.montoCop, anuladoEn: abonos.anuladoEn })
        .from(abonos)
        .where(and(inArray(abonos.dealId, dealIds), vigente(abonos))),
  ]);
  const pesosPorDeal = await pesosDeLosAbonos(db, abonosVigentes);
  const yaConfirmadas = new Set(confirmadas.map((fila) => `${fila.avisoId}:${fila.telefono}`));
  const primeraVenta = new Map<string, "ganado_parcial" | "ganado_completo">();
  for (const fila of historiales) {
    if (!primeraVenta.has(fila.dealId) && (fila.a === "ganado_parcial" || fila.a === "ganado_completo")) {
      primeraVenta.set(fila.dealId, fila.a);
    }
  }

  let sinDestinatario = 0;
  const entregas: RespuestaEstudiantesNuevos["entregas"] = [];
  for (const aviso of avisos) {
    const telefonos = porPrograma.get(aviso.programId) ?? [];
    if (telefonos.length === 0) sinDestinatario += 1;
    const saldo = saldos.get(aviso.dealId);
    const etapa = primeraVenta.get(aviso.dealId)
      ?? (aviso.etapa === "ganado_completo" ? "ganado_completo" : "ganado_parcial");
    const texto = textoDeAvisoEstudianteNuevo({
      programa: aviso.programa,
      nombre: aviso.nombre,
      telefono: aviso.telefono,
      correo: aviso.correo,
      cedula: aviso.cedula,
      exigeCedula: aviso.exigeCedula,
      cohorte: aviso.cohorte,
      etapa,
      abonado: saldo?.sinSaldoPorque === "moneda_distinta" ? null : saldo?.abonado ?? 0,
      moneda: saldo?.moneda ?? "USD",
      pesos: saldo?.sinSaldoPorque === "moneda_distinta" ? null : pesosPorDeal.get(aviso.dealId) ?? null,
      enlace: `${input.origen}${rutaDePrograma(encodeURIComponent(aviso.slug), "deals")}/${aviso.dealId}`,
    });
    for (const telefono of telefonos) {
      if (!yaConfirmadas.has(`${aviso.avisoId}:${telefono}`)) {
        entregas.push({ avisoId: aviso.avisoId, telefono, texto });
      }
    }
  }
  return { entregas, sinDestinatario, telefonosCs };
}

/**
 * Los pesos que el aviso muestra por deal: los del comprobante donde existen y, donde no, el USD a la TRM del día del pago
 * (`copDeAbono`, la misma cuenta de Students). Sin TRM para algún pago, el deal no lleva pesos.
 */
async function pesosDeLosAbonos(
  db: Db,
  filas: readonly { dealId: string; fecha: string; monto: string; moneda: string; montoCop: string | null; anuladoEn: Date | null }[],
): Promise<Map<string, { valor: number; aproximado: boolean }>> {
  if (filas.length === 0) return new Map();
  const dias = filas.map((fila) => fila.fecha).sort();
  const tasas = await tasasDelRango(db, dias[0], dias[dias.length - 1]);
  const vista = { moneda: "cop" as const, trm: "pago" as const, trmHoy: null, tasasPorDia: Object.fromEntries(tasas.porDia) };
  const porDeal = new Map<string, { valor: number; aproximado: boolean } | null>();
  for (const fila of filas) {
    const cifra = copDeAbono(fila, vista);
    const acumulado = porDeal.get(fila.dealId);
    if (acumulado === null || cifra.valor == null) {
      porDeal.set(fila.dealId, null);
    } else {
      porDeal.set(fila.dealId, { valor: (acumulado?.valor ?? 0) + cifra.valor, aproximado: (acumulado?.aproximado ?? false) || !cifra.real });
    }
  }
  return new Map([...porDeal].flatMap(([dealId, pesos]) => (pesos ? [[dealId, pesos] as const] : [])));
}

export async function confirmarEstudiantesNuevos(
  db: Db,
  entregas: readonly { avisoId: string; telefono: string }[],
  ahora = new Date(),
): Promise<number> {
  if (entregas.length === 0) return 0;
  const elegibles = await estudiantesNuevosPendientes(db, { origen: "", ahora });
  const permitidas = new Set(elegibles.entregas.map((fila) => `${fila.avisoId}:${fila.telefono}`));
  const unicas = [...new Map(
    entregas
      .filter((fila) => permitidas.has(`${fila.avisoId}:${fila.telefono}`))
      .map((fila) => [`${fila.avisoId}:${fila.telefono}`, fila]),
  ).values()];
  if (unicas.length === 0) return 0;
  const insertadas = await db
    .insert(avisosEstudianteNuevoEnvios)
    .values(unicas)
    .onConflictDoNothing({
      target: [avisosEstudianteNuevoEnvios.avisoId, avisosEstudianteNuevoEnvios.telefono],
    })
    .returning();
  return insertadas.length;
}
