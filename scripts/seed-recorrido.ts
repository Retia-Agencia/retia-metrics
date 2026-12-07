import { and, count, eq, inArray, isNotNull, isNull, like, ne } from "drizzle-orm";
import { db } from "../lib/db";
import {
  abonos,
  calls,
  comprasPasarela,
  cohorts,
  cuentasPublicitarias,
  deals,
  enlacesPago,
  gastoPauta,
  integraciones,
  leadContactos,
  leads,
  notificacionesCalendly,
  pautaObjetos,
  plataformasPago,
  programs,
  skus,
  sources,
  submissions,
  users,
} from "../lib/db/schema";
import { actorDelScript } from "./actor";
import { LOCAL_DB_URL, validarUrlLocal } from "./db-local-url";
import { moldeDeCatalogo } from "../lib/catalogo/molde";
import { crearEnlacePago } from "../lib/catalogo/enlaces-pago";
import { ingerirEntradas } from "../lib/ingesta/ingerir";
import type { EntradaEnvio } from "../lib/ingesta/envio";
import { abrirDeal } from "../lib/deals/mover-etapa";
import { agregarLlamada, marcarConfirmacion, marcarFallidaSinCalendly, marcarShow } from "../lib/deals/llamadas";
import {
  abrirDealesHistoricos,
  registrarAbonosHistoricos,
  registrarLlamadasHistoricas,
  type AbonoHistorico,
  type AltaHistorica,
  type LlamadaHistorica,
} from "../lib/deals/historico";
import { editarAcuerdoDePago } from "../lib/deals/pago";
import { marcarLinkEnviado } from "../lib/deals/handoff";
import { registrarLlamadaDeCalendly } from "../lib/calendly/colgar-llamada";
import { registrarNovedadCalendly } from "../lib/notificaciones-calendly/notificaciones";
import { procesarCompra } from "../lib/pagos/procesar";
import { registrarGasto, type EntradaGastoPauta } from "../lib/pauta/gasto";
import { editarConRastro } from "../lib/crm/rastro";
import { sumarDias } from "../lib/dias-habiles";
import { vigente } from "../lib/queries/vigente";
import { z } from "zod";

/**
 * Datos extra para RECORRER lo construido el 7-dic sobre la base LOCAL ya sembrada por
 * `seed-local.ts` (`npm run seed:recorrido`). No borra ni cambia nada de lo anterior: solo suma.
 *
 *  - Solo corre contra la URL local (`validarUrlLocal`, igual que seed-local).
 *  - Escribe con las funciones de `lib/` que usa la app. Lo unico escrito sin funcion de lib
 *    (porque no existe una que no llame a Meta) son las filas de `pauta_objetos` de la cuenta 2.
 *  - Idempotente: todo lo que crea lleva el marcador `@recorrido.local` (correos), la huella
 *    `recorrido:` (deals, llamadas, abonos, citas, compras) o un id de Meta fijo, y cada seccion
 *    revisa su marca antes de escribir. Correrlo dos veces no duplica nada.
 *  - Fechas dentro del rango de la semilla (septiembre a noviembre de 2026).
 */

const MARCADOR = "@recorrido.local";
const HUELLA = "recorrido";

const CAMPOS_MAPEO = {
  token: "Token",
  correo: "Correo",
  telefono: "WhatsApp",
  nombre: "Nombre completo",
  fechaEnvio: "Submitted At",
  estadoHoja: "Estado",
  utmSource: "utm_source",
  utmMedium: "utm_medium",
  utmCampaign: "utm_campaign",
  utmContent: "utm_content",
  utmTerm: "utm_term",
  utmId: "utm_id",
} as const;

interface Utm {
  source: string;
  medium: string;
  campaign: string;
  content?: string;
  term?: string;
  id?: string;
}

function entradaDe(
  fuenteId: string,
  o: { token: string; correo: string; nombre: string; telefono: string; fecha: string; estado: string; utm: Utm },
): EntradaEnvio {
  return {
    sourceId: fuenteId,
    zona: "America/Bogota",
    posicion: null,
    columnas: {
      Token: o.token,
      Correo: o.correo,
      WhatsApp: o.telefono,
      "Nombre completo": o.nombre,
      "Submitted At": `${o.fecha}T10:00:00-05:00`,
      Estado: o.estado,
      utm_source: o.utm.source,
      utm_medium: o.utm.medium,
      utm_campaign: o.utm.campaign,
      utm_content: o.utm.content ?? "",
      utm_term: o.utm.term ?? "",
      utm_id: o.utm.id ?? "",
    },
    campos: { ...CAMPOS_MAPEO },
  };
}

/** Un instante de Bogota a una hora en punto (la misma de seed-local). */
function instanteDeBogota(fecha: string, hora: number): Date {
  return new Date(`${fecha}T${String(hora).padStart(2, "0")}:00:00-05:00`);
}

function mulberry32(semilla: number): () => number {
  let estado = semilla;
  return () => {
    estado += 0x6d2b79f5;
    let n = estado;
    n = Math.imul(n ^ (n >>> 15), n | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

type Destino = "sin_agenda" | "agendada" | "show" | "venta_parcial" | "venta_completa";

interface Closer { id: string; closerId: string | null }

interface ProgramaCtx {
  slug: string;
  id: string;
  nombre: string;
  fuenteId: string;
  cohorteId: string;
  precioUsd: number;
  closers: Closer[];
  plataformaId: string | null;
  /** Dígito de programa para armar teléfonos únicos. */
  digito: number;
}

interface Ctx {
  actorId: string;
  programas: Record<"comunicarte-local" | "tactical-local", ProgramaCtx>;
  usuarios: Map<string, { id: string; closerId: string | null }>;
}

const ACTOR_ADMIN = (actorId: string) => ({ userId: actorId, rol: "developer" as const, operaComoCloser: false });
const ACTOR_CLOSER = (userId: string) => ({ userId, rol: "closer" as const, operaComoCloser: false });

// ───────────────────────────────────────────────────────────── contexto

async function cargarContexto(actorId: string): Promise<Ctx> {
  const usuariosFilas = await db.select({ id: users.id, email: users.email, closerId: users.closerId }).from(users);
  const usuarios = new Map(usuariosFilas.map((u) => [u.email, { id: u.id, closerId: u.closerId }]));
  const closer = (email: string): Closer => {
    const u = usuarios.get(email);
    if (!u) throw new Error(`Falta el usuario ${email}: corre primero npm run seed:local.`);
    return u;
  };
  const [plataformaPaypal] = await db.select({ id: plataformasPago.id }).from(plataformasPago).where(eq(plataformasPago.nombre, "PayPal"));

  async function programa(slug: ProgramaCtx["slug"], digito: number, closers: Closer[]): Promise<ProgramaCtx> {
    const [p] = await db.select().from(programs).where(eq(programs.slug, slug));
    if (!p) throw new Error(`Falta el programa ${slug}: corre primero npm run seed:local.`);
    const [fuente] = await db.select({ id: sources.id }).from(sources)
      .where(and(eq(sources.programId, p.id), eq(sources.tipo, "webhook"), eq(sources.activo, true), eq(sources.principal, true)));
    const [cohorte] = await db.select({ id: cohorts.id }).from(cohorts).where(and(eq(cohorts.programId, p.id), eq(cohorts.codigo, "C1")));
    if (!fuente || !cohorte) throw new Error(`Al programa ${slug} le falta su fuente principal o su cohorte C1.`);
    const [sku] = await db.select({ precio: skus.precioListaUsd }).from(skus)
      .where(and(eq(skus.programId, p.id), eq(skus.cohortId, cohorte.id), eq(skus.cuentaComoCupo, true), eq(skus.activo, true)));
    return {
      slug, id: p.id, nombre: p.nombre, fuenteId: fuente.id, cohorteId: cohorte.id,
      precioUsd: Number(sku?.precio ?? (slug === "comunicarte-local" ? 797 : 1500)),
      closers, plataformaId: plataformaPaypal?.id ?? null, digito,
    };
  }

  const carlos = closer("carlos.closer@retia.local");
  const maria = closer("maria.closer@retia.local");
  const mani = closer("mani.closer@retia.local");
  return {
    actorId,
    usuarios,
    programas: {
      "comunicarte-local": await programa("comunicarte-local", 1, [carlos, maria, mani]),
      "tactical-local": await programa("tactical-local", 2, [carlos, maria]),
    },
  };
}

// ───────────────────────────────────────────────────────────── embudo histórico

interface LeadSpec {
  clave: string;
  nombre: string;
  /** Teléfono único; ver `telefono()`. */
  telefono: string;
  fecha: string;
  utm: Utm;
  destino: Destino;
}

interface DealSembrado { clave: string; dealId: string; destino: Destino; ownerUserId: string; correo: string }

function correoDe(clave: string): string {
  return `${clave}${MARCADOR}`;
}

function telefono(p: ProgramaCtx, grupo: number, n: number): string {
  return `+57311${p.digito}${grupo}${String(n).padStart(4, "0")}`;
}

const ETAPA_DE_DESTINO = {
  sin_agenda: "registrado",
  agendada: "agendado",
  show: "atendido",
  venta_parcial: "ganado_parcial",
  venta_completa: "ganado_completo",
} as const;

/**
 * Lleva un grupo de personas por el embudo con los escritores historicos que ya usa el volumen de
 * `seed-local` (fechas controladas, huella contra la segunda corrida). Devuelve los deals.
 */
async function sembrarEmbudo(ctx: Ctx, p: ProgramaCtx, specs: readonly LeadSpec[]): Promise<DealSembrado[]> {
  await ingerirEntradas(
    db,
    p.id,
    specs.map((s) => entradaDe(p.fuenteId, {
      token: `tok-${s.clave}`,
      correo: correoDe(s.clave),
      nombre: s.nombre,
      telefono: s.telefono,
      fecha: s.fecha,
      estado: s.destino === "sin_agenda" ? "setteo_no_calificado" : "con_calendly",
      utm: s.utm,
    })),
    { aplicarReglaDeDeals: false },
  );

  const correos = specs.map((s) => correoDe(s.clave));
  const leadsFilas = await db.select({ id: leads.id, correo: leads.emailNormalizado }).from(leads)
    .where(and(eq(leads.programId, p.id), inArray(leads.emailNormalizado, correos)));
  const leadPorCorreo = new Map(leadsFilas.map((l) => [l.correo, l.id]));
  const envios = await db.select({ id: submissions.id, leadId: submissions.leadId }).from(submissions)
    .where(inArray(submissions.leadId, leadsFilas.map((l) => l.id)));
  const envioPorLead = new Map(envios.map((e) => [e.leadId, e.id]));

  const altas: AltaHistorica[] = specs.map((s, i) => {
    const leadId = leadPorCorreo.get(correoDe(s.clave))!;
    return {
      leadId,
      programId: p.id,
      etapa: ETAPA_DE_DESTINO[s.destino],
      huella: `${HUELLA}:${p.slug}:deal:${s.clave}`,
      actorId: ctx.actorId,
      fechaEtapa: instanteDeBogota(sumarDias(s.fecha, s.destino === "sin_agenda" ? 0 : 2), 10 + (i % 7)),
      ownerUserId: p.closers[i % p.closers.length].id,
      cohortId: p.cohorteId,
      submissionOrigenId: envioPorLead.get(leadId) ?? null,
    };
  });
  const resultados = await abrirDealesHistoricos(db, altas);
  const sembrados: DealSembrado[] = [];
  resultados.forEach((r, i) => {
    if (r.estado === "lead_con_deal_vivo") {
      throw new Error(`${specs[i].clave} ya tenia un deal vivo que no es de recorrido.`);
    }
    sembrados.push({
      clave: specs[i].clave, dealId: r.dealId, destino: specs[i].destino,
      ownerUserId: altas[i].ownerUserId!, correo: correoDe(specs[i].clave),
    });
  });

  const closerDe = (userId: string) => p.closers.find((c) => c.id === userId)?.closerId ?? "";
  const llamadas: LlamadaHistorica[] = [];
  const pagos: AbonoHistorico[] = [];
  specs.forEach((s, i) => {
    const d = sembrados[i];
    if (s.destino === "sin_agenda") return;
    const dia = sumarDias(s.fecha, 2);
    const hayShow = s.destino !== "agendada";
    llamadas.push({
      programId: p.id,
      dealId: d.dealId,
      huella: `${HUELLA}:${p.slug}:llamada:${s.clave}`,
      actorId: ctx.actorId,
      resultado: hayShow ? "show" : "agendada",
      fechaAgenda: instanteDeBogota(dia, 14),
      fechaLlamada: hayShow ? instanteDeBogota(dia, 15) : null,
      closer: closerDe(d.ownerUserId),
      emailLead: d.correo,
      notas: hayShow ? "Llamada de recorrido con asistencia." : "Llamada de recorrido agendada.",
    });
    if (s.destino === "venta_parcial" || s.destino === "venta_completa") {
      const montos = s.destino === "venta_completa" ? [p.precioUsd] : [p.precioUsd * 0.3];
      montos.forEach((monto, n) => pagos.push({
        dealId: d.dealId,
        huella: `${HUELLA}:${p.slug}:abono:${s.clave}:${n + 1}`,
        actorId: ctx.actorId,
        fecha: sumarDias(s.fecha, 4),
        monto: monto.toFixed(2),
        plataformaId: p.plataformaId,
        closer: closerDe(d.ownerUserId),
      }));
    }
  });
  await registrarLlamadasHistoricas(db, llamadas);
  await registrarAbonosHistoricos(db, pagos);
  return sembrados;
}

/** Reparte una lista de destinos (cuantos de cada uno) en el orden dado. */
function destinos(c: Partial<Record<Destino, number>>): Destino[] {
  return (Object.entries(c) as [Destino, number][]).flatMap(([d, n]) => Array.from({ length: n }, () => d));
}

// ───────────────────────────────────────────────────────────── 1. citas confirmadas

async function sembrarCitasConfirmadas(ctx: Ctx, p: ProgramaCtx): Promise<DealSembrado[]> {
  const total = 10;
  const claves = Array.from({ length: total }, (_, i) => `conf-${p.digito}-${String(i + 1).padStart(2, "0")}`);
  await ingerirEntradas(
    db,
    p.id,
    claves.map((clave, i) => entradaDe(p.fuenteId, {
      token: `tok-${clave}`,
      correo: correoDe(clave),
      nombre: `Cita confirmada P${p.digito} ${String(i + 1).padStart(2, "0")}`,
      telefono: telefono(p, 1, i + 1),
      fecha: sumarDias("2026-09-10", i * 2),
      estado: "con_calendly",
      utm: { source: "instagram", medium: "paid_social", campaign: "CA Evergreen", content: "Video caso real", term: "instagram_reels" },
    })),
    { aplicarReglaDeDeals: false },
  );
  const leadsFilas = await db.select({ id: leads.id, correo: leads.emailNormalizado }).from(leads)
    .where(and(eq(leads.programId, p.id), inArray(leads.emailNormalizado, claves.map(correoDe))));
  const leadPorCorreo = new Map(leadsFilas.map((l) => [l.correo, l.id]));
  const envios = await db.select({ id: submissions.id, leadId: submissions.leadId }).from(submissions)
    .where(inArray(submissions.leadId, leadsFilas.map((l) => l.id)));
  const envioPorLead = new Map(envios.map((e) => [e.leadId, e.id]));

  // 0-4 terminan en show, 5-7 en no show, 8-9 siguen agendadas (todas confirmadas por su closer).
  const sembrados: DealSembrado[] = [];
  for (const [i, clave] of claves.entries()) {
    const leadId = leadPorCorreo.get(correoDe(clave))!;
    const [yaTiene] = await db.select({ id: deals.id }).from(deals).where(and(eq(deals.leadId, leadId), eq(deals.programId, p.id), vigente(deals)));
    const owner = p.closers[i % p.closers.length];
    if (yaTiene) {
      sembrados.push({ clave, dealId: yaTiene.id, destino: "agendada", ownerUserId: owner.id, correo: correoDe(clave) });
      continue;
    }
    const dealId = await abrirDeal(db, {
      leadId,
      programId: p.id,
      etapa: "registrado",
      actor: { tipo: "sistema" },
      ownerUserId: owner.id,
      cohortId: p.cohorteId,
      submissionOrigenId: envioPorLead.get(leadId) ?? null,
    });
    const actor = ACTOR_CLOSER(owner.id);
    const dia = sumarDias("2026-09-14", i * 2 + (i >= 8 ? 40 : 0));
    const { callId } = await agregarLlamada(db, actor, {
      dealId,
      fechaAgenda: instanteDeBogota(dia, 11 + (i % 5)),
      linkCalendly: `https://calendly.com/retia-demo/recorrido-${clave}`,
    });
    await marcarConfirmacion(db, actor, { callId, confirmacion: "confirmada" });
    // La mitad se confirmo un dia antes de la cita: `marcarConfirmacion` pone "ahora" y el pasado
    // solo se escribe por el escritor de rastro (queda en change_log).
    if (i % 2 === 0) {
      await editarConRastro(
        { db, tabla: calls, nombreTabla: "calls", actorId: ctx.actorId, etiqueta: correoDe(clave), origen: "app" },
        callId,
        { confirmacionEn: instanteDeBogota(sumarDias(dia, -1), 10) },
      );
    }
    if (i < 5) await marcarShow(db, actor, { callId });
    else if (i < 8) await marcarFallidaSinCalendly(db, actor, { callId, resultado: "no_show" });
    sembrados.push({ clave, dealId, destino: i < 5 ? "show" : "agendada", ownerUserId: owner.id, correo: correoDe(clave) });
  }
  return sembrados;
}

// ───────────────────────────────────────────────────────────── 2. segunda cuenta de Meta

const ID_META_CUENTA_2 = "990000000000002";
const MONEDA_CUENTA_2 = "USD";

const esquemaCuenta = z.object({
  idMeta: z.string().trim().min(1),
  programId: z.string().uuid(),
  nombre: z.string().trim().min(1),
  moneda: z.string().trim().min(1),
  zonaHoraria: z.string().trim().min(1),
});

interface ObjetoMeta {
  idMeta: string;
  nivel: "campana" | "conjunto" | "anuncio";
  padre: string | null;
  nombre: string;
  extra?: Partial<typeof pautaObjetos.$inferInsert>;
}

const CAMPANA_A = "990000000100001";
const CAMPANA_B = "990000000100002";
const CONJUNTO_A1 = "990000000200001";
const CONJUNTO_A2 = "990000000200002";
const CONJUNTO_B1 = "990000000200003";

const OBJETOS_CUENTA_2: readonly ObjetoMeta[] = [
  { idMeta: CAMPANA_A, nivel: "campana", padre: null, nombre: "AS | CBO | Registros | Recorrido | Oct 2026", extra: { objetivo: "OUTCOME_LEADS", proposito: "agenda" } },
  { idMeta: CAMPANA_B, nivel: "campana", padre: null, nombre: "AS | ABO | Compras | RMKT Recorrido", extra: { objetivo: "OUTCOME_SALES", proposito: "lanzamiento" } },
  { idMeta: CONJUNTO_A1, nivel: "conjunto", padre: CAMPANA_A, nombre: "Lookalike 1% Compradores", extra: { eventoOptimizacion: "LEAD" } },
  { idMeta: CONJUNTO_A2, nivel: "conjunto", padre: CAMPANA_A, nombre: "Intereses Comunicación", extra: { eventoOptimizacion: "LEAD" } },
  { idMeta: CONJUNTO_B1, nivel: "conjunto", padre: CAMPANA_B, nombre: "Remarketing 30 días", extra: { eventoOptimizacion: "PURCHASE" } },
  { idMeta: "990000000300001", nivel: "anuncio", padre: CONJUNTO_A1, nombre: "Recorrido Video caso real", extra: { formato: "video" } },
  { idMeta: "990000000300002", nivel: "anuncio", padre: CONJUNTO_A1, nombre: "Recorrido Carrusel beneficios", extra: { formato: "carrusel" } },
  { idMeta: "990000000300003", nivel: "anuncio", padre: CONJUNTO_A2, nombre: "Recorrido Reel objeciones", extra: { formato: "video" } },
  { idMeta: "990000000300004", nivel: "anuncio", padre: CONJUNTO_A2, nombre: "Recorrido Imagen testimonio", extra: { formato: "imagen" } },
  { idMeta: "990000000300005", nivel: "anuncio", padre: CONJUNTO_B1, nombre: "Recorrido RMKT oferta", extra: { formato: "imagen" } },
];

const ANUNCIOS_CUENTA_2 = OBJETOS_CUENTA_2.filter((o) => o.nivel === "anuncio");

async function sembrarCuentaMeta2(ctx: Ctx, p: ProgramaCtx): Promise<void> {
  const [existente] = await db.select({ id: cuentasPublicitarias.id }).from(cuentasPublicitarias).where(eq(cuentasPublicitarias.idMeta, ID_META_CUENTA_2));
  let cuentaId = existente?.id;
  if (!cuentaId) {
    // Misma entidad y esquema que `lib/catalogo/meta.ts`; ahi la unica puerta (`vincularCuenta`)
    // exige hablar con Meta, que en local no existe. El molde deja el rastro con actor.
    const molde = moldeDeCatalogo(
      {
        tabla: cuentasPublicitarias,
        nombreTabla: "cuentas_publicitarias",
        esquema: esquemaCuenta,
        etiqueta: (fila) => String(fila.nombre),
        nombreEntidad: "una cuenta de Meta",
      },
      db,
    );
    const creada = await molde.crear(ctx.actorId, {
      idMeta: ID_META_CUENTA_2,
      programId: p.id,
      nombre: "Cuenta Recorrido 2 (USD)",
      moneda: MONEDA_CUENTA_2,
      zonaHoraria: "America/Bogota",
    });
    cuentaId = creada.id;
  }

  // ponytail: no hay escritor de lib que arme el arbol sin llamar a Meta (`guardarObjetosDePauta`
  // es privado de `sincronizar.ts`), asi que el arbol de recorrido se inserta directo. Si algun dia
  // ese escritor se exporta, esto pasa a llamarlo.
  await db.insert(pautaObjetos).values(OBJETOS_CUENTA_2.map((o) => ({
    cuentaId: cuentaId!,
    programId: p.id,
    idMeta: o.idMeta,
    nivel: o.nivel,
    padreIdMeta: o.padre,
    nombre: o.nombre,
    estado: "ACTIVE",
    ...o.extra,
  }))).onConflictDoNothing({ target: pautaObjetos.idMeta });

  const objetos = await db.select({ id: pautaObjetos.id, idMeta: pautaObjetos.idMeta }).from(pautaObjetos)
    .where(inArray(pautaObjetos.idMeta, ANUNCIOS_CUENTA_2.map((a) => a.idMeta)));
  const idDe = new Map(objetos.map((o) => [o.idMeta, o.id]));

  // Gasto diario de tres semanas (5 al 25 de octubre) por anuncio, determinista; el upsert de
  // `registrarGasto` hace que repetirlo no duplique.
  const azar = mulberry32(semillaDeTexto(ID_META_CUENTA_2));
  const filas: EntradaGastoPauta[] = [];
  for (let dia = 0; dia < 21; dia += 1) {
    for (const anuncio of ANUNCIOS_CUENTA_2) {
      const gasto = 8 + azar() * 17;
      const impresiones = Math.round(gasto * (120 + azar() * 60));
      const clics = Math.round(impresiones * (0.012 + azar() * 0.01));
      filas.push({
        programId: p.id,
        fecha: sumarDias("2026-10-05", dia),
        monto: gasto.toFixed(2),
        moneda: MONEDA_CUENTA_2,
        origen: "meta_api",
        pautaObjetoId: idDe.get(anuncio.idMeta)!,
        impresiones,
        alcance: Math.round(impresiones * 0.8),
        clicsEnlace: clics,
        vistasLanding: Math.round(clics * 0.85),
        registrosMeta: Math.round(clics * 0.08),
        agendasMeta: Math.round(clics * 0.02),
      });
    }
  }
  await registrarGasto(db, filas);
}

/** Una semilla numerica estable a partir de un texto (el generador pide un numero). */
function semillaDeTexto(texto: string): number {
  return [...texto].reduce((acc, c) => (Math.imul(acc, 31) + c.charCodeAt(0)) >>> 0, 7);
}

/** Anuncios de la cuenta que YA existia (cualquier otra de comunicarte), de preferencia con gasto. */
async function anunciosDeLaCuentaUno(p: ProgramaCtx): Promise<{ idMeta: string; nombre: string }[]> {
  const conGasto = await db
    .selectDistinct({ idMeta: pautaObjetos.idMeta, nombre: pautaObjetos.nombre })
    .from(pautaObjetos)
    .innerJoin(gastoPauta, eq(gastoPauta.pautaObjetoId, pautaObjetos.id))
    .innerJoin(cuentasPublicitarias, eq(cuentasPublicitarias.id, pautaObjetos.cuentaId))
    .where(and(eq(pautaObjetos.programId, p.id), eq(pautaObjetos.nivel, "anuncio"), ne(cuentasPublicitarias.idMeta, ID_META_CUENTA_2)))
    .orderBy(pautaObjetos.idMeta)
    .limit(3);
  if (conGasto.length > 0) return conGasto;
  return db
    .select({ idMeta: pautaObjetos.idMeta, nombre: pautaObjetos.nombre })
    .from(pautaObjetos)
    .innerJoin(cuentasPublicitarias, eq(cuentasPublicitarias.id, pautaObjetos.cuentaId))
    .where(and(eq(pautaObjetos.programId, p.id), eq(pautaObjetos.nivel, "anuncio"), ne(cuentasPublicitarias.idMeta, ID_META_CUENTA_2)))
    .orderBy(pautaObjetos.idMeta)
    .limit(3);
}

// ───────────────────────────────────────────────────────────── 3. compras, llamadas sueltas, novedades

const PLANTILLA_COMPRA = (n: number, correo: string, aprobada: string) => JSON.stringify({
  id: `evt-recorrido-${n}`,
  event: "PURCHASE_APPROVED",
  version: "2.0.0",
  data: {
    buyer: { email: correo, name: `Comprador sin emparejar ${n}`, checkout_phone_code: "57", checkout_phone: `31055500${String(n).padStart(2, "0")}` },
    purchase: {
      transaction: `HP-RECORRIDO-${n}`,
      approved_date: new Date(`${aprobada}T12:00:00-05:00`).getTime(),
      full_price: { value: 797, currency_value: "USD" },
      price: { value: 797, currency_value: "USD" },
      offer: { code: "recorrido797" },
      status: "APPROVED",
    },
    product: { id: 1, name: "ComunicArte" },
  },
});

async function sembrarComprasSinEmparejar(ctx: Ctx, p: ProgramaCtx): Promise<void> {
  const [integracion] = await db.select({ id: integraciones.id }).from(integraciones)
    .where(and(eq(integraciones.programId, p.id), eq(integraciones.tipo, "hotmart")));
  if (!integracion) {
    console.log("[seed:recorrido] Sin integracion de Hotmart en comunicarte-local: omito las compras de la pasarela.");
    return;
  }
  const [hotmart] = await db.select({ id: plataformasPago.id }).from(plataformasPago).where(eq(plataformasPago.nombre, "Hotmart"));
  if (!hotmart) {
    console.log("[seed:recorrido] Sin plataforma Hotmart: omito las compras de la pasarela.");
    return;
  }
  const [enlace] = await db.select({ id: enlacesPago.id }).from(enlacesPago)
    .where(and(eq(enlacesPago.programId, p.id), eq(enlacesPago.nombre, "Recorrido Hotmart 797")));
  if (!enlace) {
    await crearEnlacePago(db, { id: ctx.actorId, rol: "developer" }, {
      programId: p.id,
      plataformaId: hotmart.id,
      nombre: "Recorrido Hotmart 797",
      monto: "797.00",
      moneda: "USD",
      url: "https://pay.hotmart.com/RECORRIDO797?off=recorrido797",
    });
  }
  await procesarCompra(db, { id: integracion.id, programId: p.id }, PLANTILLA_COMPRA(1, `comprador.sinpar.1${MARCADOR}`, "2026-10-14"), null);
  await procesarCompra(db, { id: integracion.id, programId: p.id }, PLANTILLA_COMPRA(2, `comprador.sinpar.2${MARCADOR}`, "2026-10-21"), null);
}

async function sembrarLlamadasSueltas(ctx: Ctx): Promise<void> {
  const cop = ctx.programas["comunicarte-local"];
  const tac = ctx.programas["tactical-local"];

  // Un correo que YA existe como persona del programa pero sin deal abierto: la cita queda suelta
  // con ese correo (motivo "sin deal abierto").
  await ingerirEntradas(db, cop.id, [entradaDe(cop.fuenteId, {
    token: "tok-suelta-existente",
    correo: `suelta.existente${MARCADOR}`,
    nombre: "Persona con cita suelta",
    telefono: telefono(cop, 9, 1),
    fecha: "2026-10-02",
    estado: "setteo_no_calificado",
    utm: { source: "instagram", medium: "organic", campaign: "contenido_octubre" },
  })], { aplicarReglaDeDeals: false });

  const citas: { p: ProgramaCtx; n: number; inicio: Date; correo: string; host: string | null }[] = [
    { p: cop, n: 1, inicio: instanteDeBogota("2026-10-28", 10), correo: `suelta.existente${MARCADOR}`, host: null },
    { p: cop, n: 2, inicio: instanteDeBogota("2026-10-29", 11), correo: `suelta.nuevo.1${MARCADOR}`, host: "maria.closer@retia.local" },
    { p: tac, n: 3, inicio: instanteDeBogota("2026-10-30", 15), correo: `suelta.nuevo.2${MARCADOR}`, host: null },
  ];
  for (const c of citas) {
    const r = await registrarLlamadaDeCalendly(db, c.p.id, {
      uuidInvitado: `${HUELLA}-suelta-${c.n}`,
      inicio: c.inicio,
      correoInvitado: c.correo,
      correoHost: c.host,
      linkCalendly: `https://calendly.com/retia-demo/${HUELLA}-suelta-${c.n}`,
    });
    if (r.tipo !== "suelta" && r.tipo !== "repetida") {
      throw new Error(`La cita suelta ${c.n} debia quedar suelta y quedo ${r.tipo}.`);
    }
  }
}

async function sembrarNovedadesDeCalendly(ctx: Ctx, citas: readonly DealSembrado[]): Promise<void> {
  const p = ctx.programas["comunicarte-local"];
  const maria = ctx.usuarios.get("maria.closer@retia.local")!;
  const deMaria = citas.filter((c) => c.ownerUserId === maria.id).slice(0, 2);
  if (deMaria.length < 2) throw new Error("No hay dos citas de Maria en comunicarte-local para sus novedades.");
  const tipos = ["cita_nueva", "cita_reagendada"] as const;
  for (const [i, c] of deMaria.entries()) {
    const [llamada] = await db.select({ id: calls.id }).from(calls).where(and(eq(calls.dealId, c.dealId), vigente(calls)));
    await registrarNovedadCalendly(db, {
      programId: p.id,
      dealId: c.dealId,
      callId: llamada.id,
      tipo: tipos[i],
      claveEvento: `${HUELLA}:novedad:${i + 1}`,
    });
  }
}

// ───────────────────────────────────────────────────────────── 4. deals sin dueño, contacto alterno, cobro

async function sembrarPorSettear(ctx: Ctx, p: ProgramaCtx): Promise<void> {
  const claves = [1, 2, 3].map((n) => `settear-${n}`);
  await ingerirEntradas(
    db,
    p.id,
    claves.map((clave, i) => entradaDe(p.fuenteId, {
      token: `tok-${clave}`,
      correo: correoDe(clave),
      nombre: `Por settear ${i + 1}`,
      telefono: telefono(p, 8, i + 1),
      fecha: sumarDias("2026-10-12", i),
      estado: "setteo_no_calificado",
      utm: { source: "facebook", medium: "paid_social", campaign: "CA Testimonios", content: "Reel objeciones", term: "facebook_feed" },
    })),
    { aplicarReglaDeDeals: false },
  );
  const filas = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.programId, p.id), inArray(leads.emailNormalizado, claves.map(correoDe))));
  for (const lead of filas) {
    const [existe] = await db.select({ id: deals.id }).from(deals).where(and(eq(deals.leadId, lead.id), eq(deals.programId, p.id), vigente(deals)));
    if (existe) continue;
    await abrirDeal(db, {
      leadId: lead.id,
      programId: p.id,
      etapa: "registrado",
      actor: { tipo: "sistema" },
      ownerUserId: null,
      cohortId: p.cohorteId,
    });
  }
  void ctx;
}

/** Un correo alterno sin confirmar: el mismo telefono de una persona con deal abierto, con otro correo. */
async function sembrarContactoAlterno(p: ProgramaCtx, base: DealSembrado): Promise<void> {
  const [lead] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.programId, p.id), eq(leads.emailNormalizado, base.correo)));
  const tel = telefono(p, 1, 1);
  await ingerirEntradas(db, p.id, [entradaDe(p.fuenteId, {
    token: "tok-alterno-1",
    correo: `alterno.${base.clave}${MARCADOR}`,
    nombre: "Cita confirmada P1 01",
    telefono: tel,
    fecha: "2026-10-05",
    estado: "con_calendly",
    utm: { source: "instagram", medium: "paid_social", campaign: "CA Evergreen" },
  })], { aplicarReglaDeDeals: false });
  const [pendiente] = await db.select({ id: leadContactos.id }).from(leadContactos)
    .where(and(eq(leadContactos.leadId, lead.id), eq(leadContactos.tipo, "correo"), eq(leadContactos.confirmado, false)));
  if (!pendiente) throw new Error("El correo alterno no quedo sin confirmar: revisa la regla de identidad.");
}

/** Dos estudiantes con acuerdo de pago y link enviado (deals en Ganado Pago Parcial). */
async function sembrarCobro(ctx: Ctx, parciales: readonly DealSembrado[]): Promise<void> {
  const dos = parciales.slice(0, 2);
  if (dos.length < 2) throw new Error("No hay dos deals en Ganado Pago Parcial para el cobro.");
  const actor = ACTOR_ADMIN(ctx.actorId);
  for (const [i, d] of dos.entries()) {
    await editarAcuerdoDePago(db, actor, {
      dealId: d.dealId,
      acuerdoPago: i === 0
        ? "El saldo (70%) en dos cuotas: la mitad el 20 de octubre y el resto el 28."
        : "El saldo (70%) en un solo pago antes del inicio de clases.",
      fechaLimitePago: i === 0 ? "2026-10-28" : "2026-10-30",
    });
    await marcarLinkEnviado(db, actor, d.dealId);
  }
}

// ───────────────────────────────────────────────────────────── conteos

async function n(consulta: PromiseLike<{ n: number }[]>): Promise<number> {
  const [fila] = await consulta;
  return Number(fila.n);
}

async function conteos(): Promise<Record<string, number>> {
  return {
    "Citas marcadas confirmadas": await n(db.select({ n: count() }).from(calls).where(and(eq(calls.confirmacion, "confirmada"), vigente(calls)))),
    "Cuentas de Meta": await n(db.select({ n: count() }).from(cuentasPublicitarias)),
    "Anuncios de Meta": await n(db.select({ n: count() }).from(pautaObjetos).where(eq(pautaObjetos.nivel, "anuncio"))),
    "Filas de gasto de pauta": await n(db.select({ n: count() }).from(gastoPauta)),
    "Compras de pasarela sin emparejar": await n(db.select({ n: count() }).from(comprasPasarela).where(eq(comprasPasarela.estado, "sin_emparejar"))),
    "Novedades de Calendly": await n(db.select({ n: count() }).from(notificacionesCalendly)),
    "Llamadas (todas)": await n(db.select({ n: count() }).from(calls).where(vigente(calls))),
    "Llamadas sueltas (sin deal)": await n(db.select({ n: count() }).from(calls).where(and(isNull(calls.dealId), eq(calls.origen, "calendly"), vigente(calls)))),
    "Deals sin dueño en etapas de setteo": await n(db.select({ n: count() }).from(deals).where(and(isNull(deals.ownerUserId), inArray(deals.etapa, ["potencial", "registrado", "en_gestion", "contactado", "calificado"]), vigente(deals)))),
    "Correos alternos sin confirmar": await n(db.select({ n: count() }).from(leadContactos).where(and(eq(leadContactos.tipo, "correo"), eq(leadContactos.confirmado, false)))),
    "Deals con link de pago enviado": await n(db.select({ n: count() }).from(deals).where(and(isNotNull(deals.handoffEn), vigente(deals)))),
    "Deals con acuerdo de pago": await n(db.select({ n: count() }).from(deals).where(and(isNotNull(deals.acuerdoPago), vigente(deals)))),
    "Personas": await n(db.select({ n: count() }).from(leads)),
    "Envíos": await n(db.select({ n: count() }).from(submissions)),
    "Deals": await n(db.select({ n: count() }).from(deals).where(vigente(deals))),
    "Abonos": await n(db.select({ n: count() }).from(abonos).where(vigente(abonos))),
    "Personas de recorrido": await n(db.select({ n: count() }).from(leads).where(like(leads.emailNormalizado, `%${MARCADOR}`))),
  };
}

// ───────────────────────────────────────────────────────────── principal

export async function sembrarRecorrido(): Promise<void> {
  const urlDestino = process.env.DATABASE_URL ?? LOCAL_DB_URL;
  validarUrlLocal(urlDestino);
  process.env.DATABASE_URL = urlDestino;
  console.log(`[seed:recorrido] Iniciando contra: ${urlDestino}`);

  const correoActor = (process.env.SCRIPT_ACTOR_EMAIL ?? "dev@retia.local").trim().toLowerCase();
  process.env.SCRIPT_ACTOR_EMAIL = correoActor;
  const actorId = await actorDelScript(db);
  const ctx = await cargarContexto(actorId);
  const cop = ctx.programas["comunicarte-local"];
  const tac = ctx.programas["tactical-local"];

  const antes = await conteos();

  console.log("[seed:recorrido] 1. Citas confirmadas (con show, sin show y pendientes)...");
  const citasCop = await sembrarCitasConfirmadas(ctx, cop);
  await sembrarCitasConfirmadas(ctx, tac);

  console.log("[seed:recorrido] 2. Segunda cuenta de Meta con su arbol y gasto...");
  await sembrarCuentaMeta2(ctx, cop);

  console.log("[seed:recorrido] 3. Envios de anuncios de las dos cuentas, organicos y referidos...");
  const anunciosUno = await anunciosDeLaCuentaUno(cop);
  const utmAnuncio = (a: { idMeta: string; nombre: string }, campana: string): Utm => ({
    source: "facebook", medium: "paid_social", campaign: campana, content: a.nombre, term: "instagram_reels", id: a.idMeta,
  });
  const utmCuenta2 = (i: number): Utm => {
    const a = ANUNCIOS_CUENTA_2[i % ANUNCIOS_CUENTA_2.length];
    const conjunto = OBJETOS_CUENTA_2.find((o) => o.idMeta === a.padre)!;
    const campana = OBJETOS_CUENTA_2.find((o) => o.idMeta === conjunto.padre)!;
    return utmAnuncio(a, campana.nombre);
  };
  const dealsCuenta2 = await sembrarEmbudo(ctx, cop, destinos({
    venta_completa: 2, venta_parcial: 3, show: 4, agendada: 5, sin_agenda: 10,
  }).map((destino, i) => ({
    clave: `cuenta2-${String(i + 1).padStart(2, "0")}`,
    nombre: `Anuncio cuenta 2 ${String(i + 1).padStart(2, "0")}`,
    telefono: telefono(cop, 2, i + 1),
    fecha: sumarDias("2026-10-05", i % 21),
    utm: utmCuenta2(i),
    destino,
  })));
  if (anunciosUno.length > 0) {
    await sembrarEmbudo(ctx, cop, destinos({
      venta_completa: 1, venta_parcial: 1, show: 2, agendada: 2, sin_agenda: 2,
    }).map((destino, i) => ({
      clave: `cuenta1-${String(i + 1).padStart(2, "0")}`,
      nombre: `Anuncio cuenta 1 ${String(i + 1).padStart(2, "0")}`,
      telefono: telefono(cop, 3, i + 1),
      fecha: sumarDias("2026-09-08", i * 3),
      utm: utmAnuncio(anunciosUno[i % anunciosUno.length], "CA Cuenta Uno"),
      destino,
    })));
  } else {
    console.log("[seed:recorrido] La cuenta de Meta existente no tiene anuncios: omito los envios de la cuenta 1.");
  }

  const fuentesOrganicas = ["instagram", "youtube", "tiktok"];
  const codigosCloser = ["ref-7f3a-carlos", "ref-91bd-maria"];
  for (const [p, organicos, referidos] of [
    [cop, destinos({ venta_completa: 1, venta_parcial: 1, show: 2, agendada: 2, sin_agenda: 4 }),
      destinos({ venta_completa: 1, venta_parcial: 1, show: 1, agendada: 2, sin_agenda: 3 })],
    [tac, destinos({ venta_completa: 1, venta_parcial: 1, show: 1, agendada: 1, sin_agenda: 2 }),
      destinos({ venta_completa: 1, show: 1, agendada: 1, sin_agenda: 2 })],
  ] as const) {
    await sembrarEmbudo(ctx, p, organicos.map((destino, i) => ({
      clave: `organico-${p.digito}-${String(i + 1).padStart(2, "0")}`,
      nombre: `Orgánico P${p.digito} ${String(i + 1).padStart(2, "0")}`,
      telefono: telefono(p, 4, i + 1),
      fecha: sumarDias("2026-09-10", i * 4),
      utm: { source: fuentesOrganicas[i % fuentesOrganicas.length], medium: "organic", campaign: "contenido_recorrido" },
      destino,
    })));
    await sembrarEmbudo(ctx, p, referidos.map((destino, i) => ({
      clave: `referido-${p.digito}-${String(i + 1).padStart(2, "0")}`,
      nombre: `Referido P${p.digito} ${String(i + 1).padStart(2, "0")}`,
      telefono: telefono(p, 5, i + 1),
      fecha: sumarDias("2026-09-12", i * 4),
      utm: { source: "closer", medium: "referido", campaign: "referidos_recorrido", content: codigosCloser[i % 2] },
      destino,
    })));
  }

  console.log("[seed:recorrido] 4. Compras sin emparejar, llamadas sueltas, novedades, por settear, contacto alterno y cobro...");
  await sembrarComprasSinEmparejar(ctx, cop);
  await sembrarLlamadasSueltas(ctx);
  await sembrarNovedadesDeCalendly(ctx, citasCop);
  await sembrarPorSettear(ctx, cop);
  await sembrarContactoAlterno(cop, citasCop[0]);
  await sembrarCobro(ctx, dealsCuenta2.filter((d) => d.destino === "venta_parcial"));

  const despues = await conteos();
  console.log("\n[seed:recorrido] Conteos antes y despues:");
  console.table(Object.keys(despues).map((k) => ({ dato: k, antes: antes[k], despues: despues[k], diferencia: despues[k] - antes[k] })));
  console.log("[seed:recorrido] Listo. Se puede volver a correr: no duplica.");
}

if (process.argv[1]?.endsWith("seed-recorrido.ts")) {
  sembrarRecorrido()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("\n[seed:recorrido] Falló la siembra:", error);
      process.exit(1);
    });
}
