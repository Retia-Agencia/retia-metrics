import { and, asc, desc, eq, getTableColumns, inArray } from "drizzle-orm";
import {
  abonos,
  calls,
  cohorts,
  dealActividades,
  dealEtapaHistorial,
  deals,
  leadContactos,
  leads,
  motivos,
  plataformasPago,
  programs,
  sources,
  submissions,
  users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorElemento } from "@/lib/db/por-solicitud";
import { destinosDeCorreccion, ETAPAS_EN_ORDEN, NOMBRE_DE_ETAPA, NOMBRE_DE_PENDIENTE_HISTORICO, siguientesDe, transicion, type EtapaDeal, type PendienteDeal, type PendienteHistorico } from "@/lib/deals/etapas";
import type { ActorDeDeal } from "@/lib/deals/permiso";
import { avisosDeAlcance } from "@/lib/deshacer/anulacion";
import { eventosDeshacibles, type EventoDeshacible } from "@/lib/deshacer/deshacer";
import { esAlta, esAnulacion, esRecuperacion, idDelGrupo } from "@/lib/deshacer/grupos";
import { NOMBRE_DE_REGISTRO, type TablaDeshacible } from "@/lib/deshacer/registro";
import { leerHechos } from "@/lib/deals/mover-etapa";
import { propiedadesQueLeFaltan, queLeFalta, type RequisitoFaltante } from "@/lib/deals/requisitos";
import { fechaEfectivaDePago } from "@/lib/deals/pago";
import { inicioClasesDelDealSql } from "@/lib/cohortes/del-sku";
import { fecha, fechaHoraEnBogota, hoyEnBogota, monto } from "@/lib/format";
import { disponibilidadParaMarcarAtendida } from "@/lib/queries/disponibilidad-de-llamada";
import { duenosPosibles } from "@/lib/deals/duenos";
import { esAtendidaSinGrain } from "@/lib/queries/sin-grain";
import { descuentosDeDeals, saldosDeDeals, type DescuentoDeDeal, type SaldoDeDeal } from "@/lib/queries/saldo";
import { columnasCohorteConEstado } from "@/lib/cohortes/estado";
import { esEtapaVendida } from "@/lib/deals/etapas";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { pendientesDelDeal, type MotivoAtencion } from "@/lib/queries/inbox";
import { columnasDelEnvioConRespuestas, utmsDelEnvio, type UtmsDelEnvio } from "@/lib/atribucion/utm-del-envio";
import { enlacesDePagoVigentes, type EnlaceDeLaPantalla } from "@/lib/queries/recursos";
import { plataformasDelPrograma } from "@/lib/catalogo/plataformas";
import { linkDeAgenda } from "@/lib/calendly/link-de-agenda";
import { telefonosEnComun } from "@/lib/queries/leads";
import { cambiosDeDeals } from "@/lib/queries/cambios-de-dueno";
import { precioDeReferenciaDelCiclo } from "@/lib/cohortes/precio-de-referencia";
import { tiposDeCitasDelDeal, type TipoDeCita } from "@/lib/deals/tipo-de-cita";

/**
 * Todo lo de UN deal para su ficha (ticket 074): cabecera, llamadas, abonos, actividades e
 * historial de etapas, en una sola lectura para que el closer trabaje sin navegar.
 *
 * - **El programa es frontera** (ADR 0043): recibe `programId` Y `dealId`, y un deal que no
 *   es de ese programa devuelve `null`, igual que uno inexistente. La ruta lo traduce a 404
 *   sin decir cual de los dos era (no se filtra que el deal existe).
 * - **Lo anulado SE MUESTRA, marcado** (`incluyendoAnulados`, ADR 0026 punto 4): "aqui hubo
 *   un abono que se anulo por tal motivo" es informacion. Pero **ningun total sale de aqui**:
 *   abonado y saldo salen de `saldosDeDeals` (ADR 0024), que solo suma lo vigente.
 * - **Nada de subconsultas correlacionadas** en plantillas `sql` (AGENTS.md): cada cosa se
 *   consulta aparte y se une en memoria; a esta escala (un deal) es gratis.
 */

export interface FichaDeLlamada {
  id: string;
  tipo: TipoDeCita | null;
  resultado: (typeof calls.$inferSelect)["resultado"];
  confirmacion: (typeof calls.$inferSelect)["confirmacion"];
  confirmacionEn: Date | null;
  fechaAgenda: Date | null;
  fechaLlamada: Date | null;
  linkCalendly: string | null;
  linkGrain: string | null;
  closerNombre: string | null;
  notas: string | null;
  origen: string;
  anuladoEn: Date | null;
  motivoAnulacion: string | null;
  anuladoPorNombre: string | null;
  /** Atendida sin Grain (ADR 0066): derivada al leer con `esAtendidaSinGrain`, nunca guardada. */
  sinGrain: boolean;
  puedeMarcarAtendida: boolean;
  mensajeNoPuedeMarcarAtendida: string | null;
}

export interface FichaDeAbono {
  id: string;
  fecha: string;
  monto: string;
  moneda: string;
  nota: string | null;
  /** La línea (SKU) del deal que paga este abono. */
  lineaId: string;
  plataformaId: string | null;
  plataformaNombre: string | null;
  enlacePagoId: string | null;
  enlacePagoNombre: string | null;
  comprobanteUrl: string | null;
  comprobanteArchivoId: string | null;
  closerId: string | null;
  anuladoEn: Date | null;
  motivoAnulacion: string | null;
  anuladoPorNombre: string | null;
  eventoCreacion: { id: string; cambios: { etiqueta: string; ahora: string | null; quedaria: string | null }[] } | null;
}

export interface FichaDeActividad {
  id: string;
  tipo: "contacto" | "intento" | "nota";
  canal: string | null;
  fecha: Date;
  nota: string | null;
  proximoContacto: string | null;
  pendientePuesto: PendienteDeal | null;
  /** `null` = la escribio el sistema. */
  autorNombre: string | null;
  anuladoEn: Date | null;
  motivoAnulacion: string | null;
  anuladoPorNombre: string | null;
}

interface FichaDeMovimiento {
  id: string;
  de: EtapaDeal | null;
  a: EtapaDeal;
  fecha: Date;
  /** `null` = lo movio el sistema. */
  porNombre: string | null;
  motivoNombre: string | null;
  origen: "app" | "mcp" | null;
}

interface FichaDeEventoBase {
  id: string;
  fecha: Date;
  porNombre: string | null;
  /** `avisos`: qué más vuelve y qué no. `razon`: por qué una anulación no se ofrece deshacer. */
  deshacer: { puede: boolean; cambios: { etiqueta: string; ahora: string | null; quedaria: string | null }[]; avisos: string[]; razon: string | null } | null;
  deshecho: { porNombre: string | null; fecha: Date; motivo: string | null } | null;
  esDeshacer: boolean;
}

export type FichaDeEvento =
  | (FichaDeEventoBase & {
      tipo: "etapa";
      de: EtapaDeal | null;
      a: EtapaDeal;
      motivoNombre: string | null;
      origen: "app" | "mcp" | null;
    })
  | (FichaDeEventoBase & {
      tipo: "cambio";
      tabla: string;
      accion: "creado" | "editado";
      titulo?: string;
      /** La fila anuló el registro o lo recuperó: `titulo` ya lo dice completo. */
      gesto?: "anulacion" | "recuperacion";
      campos: { campo: string; etiqueta?: string; valorAnterior: string | null; valorNuevo: string | null }[];
    });

const ETIQUETA_CAMPO: Readonly<Record<string, string>> = {
  etapa: "Etapa", pendiente: "Pendiente", ownerUserId: "Dueño", owner_user_id: "Dueño",
  setterUserId: "Setter", setter_user_id: "Setter", cohortId: "Cohorte", cohort_id: "Cohorte",
  monto: "Monto", moneda: "Moneda", fecha: "Fecha", origen: "Origen",
  fechaAgenda: "Fecha de la cita", fecha_agenda: "Fecha de la cita",
  fechaLlamada: "Fecha de la llamada", fecha_llamada: "Fecha de la llamada", resultado: "Resultado",
  linkGrain: "Link de Grain", link_grain: "Link de Grain", linkCalendly: "Link de Calendly",
  link_calendly: "Link de Calendly", comprobanteUrl: "Comprobante", comprobante_url: "Comprobante",
  descuentoUsd: "Descuento (USD)", descuento_usd: "Descuento (USD)", fechaLimitePago: "Fecha límite de pago",
  fecha_limite_pago: "Fecha límite de pago", fechaSeguimiento: "Fecha de seguimiento",
  fecha_seguimiento: "Fecha de seguimiento", motivoId: "Motivo", motivo_id: "Motivo", nota: "Nota",
  notas: "Notas", acuerdoPago: "Acuerdo de pago", acuerdo_pago: "Acuerdo de pago", tipo: "Tipo",
  canal: "Canal", proximoContacto: "Próximo contacto", proximo_contacto: "Próximo contacto",
  pendientePuesto: "Pendiente", pendiente_puesto: "Pendiente", valorVendidoUsd: "Valor vendido (USD)",
  valor_vendido_usd: "Valor vendido (USD)", cortesia: "Cortesía",
  parecidos: "Aviso al crear", motivoAnulacion: "Motivo",
};

const CAMPOS_USUARIO = new Set(["ownerUserId", "owner_user_id", "setterUserId", "setter_user_id"]);
const CAMPOS_COHORTE = new Set(["cohortId", "cohort_id"]);
const CAMPOS_MOTIVO = new Set(["motivoId", "motivo_id"]);
const CAMPOS_FECHA = new Set([
  "fecha", "fechaAgenda", "fecha_agenda", "fechaLlamada", "fecha_llamada", "fechaLimitePago", "fecha_limite_pago",
  "fechaSeguimiento", "fecha_seguimiento", "proximoContacto", "proximo_contacto",
]);
const UUID_DE_BITACORA = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function respuestaLegible(valor: unknown): string | null {
  if (valor === null || valor === "") return null;
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" || typeof valor === "boolean") return String(valor);
  if (Array.isArray(valor)) {
    const partes = valor.map(respuestaLegible).filter((x): x is string => x !== null);
    return partes.length > 0 ? partes.join(", ") : null;
  }
  if (typeof valor === "object") return JSON.stringify(valor);
  return String(valor);
}

/** Convierte las respuestas crudas del formulario sin alterar sus llaves ni su orden. */
export function respuestasLegibles(respuestas: unknown): { pregunta: string; respuesta: string }[] {
  if (respuestas === null || typeof respuestas !== "object" || Array.isArray(respuestas)) return [];
  return Object.entries(respuestas)
    .filter(([pregunta]) => !pregunta.trim().toLowerCase().startsWith("utm_"))
    .map(([pregunta, valor]) => ({ pregunta, respuesta: respuestaLegible(valor) }))
    .filter((x): x is { pregunta: string; respuesta: string } => x.respuesta !== null);
}

export interface FichaDeDeal {
  dealId: string;
  programId: string;
  cortesia: boolean;
  etapa: EtapaDeal;
  pendiente: PendienteDeal | null;
  lead: {
    id: string;
    envios: number;
    nombre: string | null;
    email: string;
    telefono: string | null;
    /** Documento de identidad normalizado (ticket 517), o `null`. */
    cedula: string | null;
  };
  /**
   * El origen del deal: los UTM del envio que lo abrio, completos (ADR 0060). `null` = el
   * deal no tiene envio de origen, y la pantalla lo dice en vez de inventar un canal.
   */
  origen: { envioId: string; fecha: Date; calificacion: string | null; utm: UtmsDelEnvio } | null;
  perfil: {
    leadQuality: string | null;
    leadValue: string | null;
    respuestas: { pregunta: string; respuesta: string }[];
  };
  contactos: {
    id: string;
    tipo: "correo" | "telefono";
    valor: string;
    esPrincipal: boolean;
    confirmado: boolean;
  }[];
  owner: { id: string; nombre: string | null } | null;
  setter: { id: string; nombre: string | null } | null;
  handoffEn: Date | null;
  linkAgenda: string | null;
  tieneCitaVigente: boolean;
  valorVendidoUsd: number | null;
  ticket: { cohorteId: string; codigo: string; precioUsd: number | null } | null;
  descuento: DescuentoDeDeal | null;
  vendido: boolean;
  /** `inicioClases`: nulo si la cohorte futura esta "por definir" (ticket 227). */
  cohorte: { id: string; codigo: string; inicioClases: string | null } | null;
  acuerdoPago: string | null;
  fechaLimitePago: string | null;
  /**
   * El inicio de clases del deal (el mas temprano de los SKUs de sus lineas vigentes, ADR 0151): el
   * TOPE de la fecha limite y la sugerencia con la que se prellena Compromiso Verbal
   * (`fechaLimiteMaxima`, ticket 061). `null` si no hay ninguna fecha de referencia.
   */
  fechaLimiteSugerida: string | null;
  fechaSeguimiento: string | null;
  motivo: { id: string; nombre: string } | null;
  onboardedAt: Date | null;
  creadoEn: Date;
  anulado: { en: Date; porNombre: string | null; motivo: string } | null;
  /** Abonado y saldo, TAL COMO los da el modulo de saldo (ADR 0024). */
  saldo: SaldoDeDeal;
  llamadas: FichaDeLlamada[];
  abonos: FichaDeAbono[];
  actividades: FichaDeActividad[];
  historial: FichaDeMovimiento[];
  log: FichaDeEvento[];
  destinosDeCorreccion: { etapa: EtapaDeal; nombre: string }[];
  enlacesDePago: EnlaceDeLaPantalla[];
}

type MotivoAlertaDeal = MotivoAtencion | "llamada_sin_resultado" | "atendida_sin_grain";
type AlertaDeal = { motivo: MotivoAlertaDeal; mensaje: string };

export interface AlertasDelDeal {
  posiblesDuplicados: {
    contactoId: string;
    correoPrincipal: string;
    correoSinConfirmar: string;
    telefonoEnComun: string | null;
    envio: { id: string; fecha: Date; fuente: string | null } | null;
  }[];
  propiedades: RequisitoFaltante[];
  urgentes: AlertaDeal[];
  alertas: AlertaDeal[];
  paraAvanzar: {
    destino: EtapaDeal;
    nombreDestino: string;
    caminoFeliz: boolean;
    faltan: RequisitoFaltante[];
  }[];
  aviso: string | null;
}

const MENSAJE_ALERTA: Record<MotivoAlertaDeal, string> = {
  abono_sin_comprobante: "Hay un abono sin comprobante.",
  reagenda_sin_fecha: "La re-agenda no tiene fecha.",
  compromiso_vencido: "El compromiso verbal se venció.",
  pago_vencido: "La fecha de pago se venció y queda saldo.",
  reenvio_sin_atender: "El lead volvió a llenar el formulario.",
  link_sin_cita: "Mandaste el link de agenda y el lead no ha agendado.",
  estancado: "El deal lleva días sin actividad.",
  llamada_sin_resultado: "La llamada ya pasó y no tiene resultado.",
  atendida_sin_grain: "La llamada no tiene el link de Grain.",
  proximo_contacto_vencido: "El próximo contacto se venció.",
};

const NIVEL_DE_ALERTA: Record<MotivoAlertaDeal, "urgente" | "alerta"> = {
  llamada_sin_resultado: "urgente",
  abono_sin_comprobante: "urgente",
  link_sin_cita: "urgente",
  compromiso_vencido: "urgente",
  pago_vencido: "urgente",
  reagenda_sin_fecha: "urgente",
  estancado: "alerta",
  reenvio_sin_atender: "alerta",
  atendida_sin_grain: "alerta",
  proximo_contacto_vencido: "alerta",
};

/** Lo urgente y lo que falta para mover este deal, calculado por los módulos que deciden ambas cosas. */
export async function alertasDelDeal(db: Db, programId: string, dealId: string): Promise<AlertasDelDeal | null> {
  const filasDeal = await db
    .select({
      deal: deals,
      contactoId: leadContactos.id,
      correoPrincipal: leads.emailNormalizado,
      correoSinConfirmar: leadContactos.valor,
      envioId: submissions.id,
      envioFechaEnvio: submissions.fechaEnvio,
      envioCreadoEn: submissions.createdAt,
      fuente: sources.nombre,
    })
    .from(deals)
    .leftJoin(leadContactos, and(
      eq(leadContactos.leadId, deals.leadId),
      eq(leadContactos.programId, deals.programId),
      eq(leadContactos.tipo, "correo"),
      eq(leadContactos.confirmado, false),
    ))
    .leftJoin(leads, eq(leads.id, deals.leadId))
    .leftJoin(submissions, eq(submissions.id, leadContactos.submissionId))
    .leftJoin(sources, eq(sources.id, submissions.sourceId))
    .where(and(eq(deals.id, dealId), eq(deals.programId, programId), vigente(deals)));
  const deal = filasDeal[0]?.deal;
  if (!deal) return null;

  const hechos = await leerHechos(db, deal, deal.motivoId, null);
  const duplicadosFilas = filasDeal.filter((fila): fila is typeof fila & {
    contactoId: string;
    correoPrincipal: string;
    correoSinConfirmar: string;
  } => fila.contactoId != null && fila.correoPrincipal != null && fila.correoSinConfirmar != null);
  const telefonos = duplicadosFilas.length > 0 ? await telefonosEnComun(db, programId, [deal.leadId]) : new Map<string, string>();
  const posiblesDuplicados = duplicadosFilas.map((fila) => ({
    contactoId: fila.contactoId,
    correoPrincipal: fila.correoPrincipal,
    correoSinConfirmar: fila.correoSinConfirmar,
    telefonoEnComun: telefonos.get(deal.leadId) ?? null,
    envio: fila.envioId && fila.envioCreadoEn
      ? { id: fila.envioId, fecha: fila.envioFechaEnvio ?? fila.envioCreadoEn, fuente: fila.fuente }
      : null,
  }));
  let propiedades = propiedadesQueLeFaltan(deal.etapa, {
    ...hechos,
    cortesia: deal.cortesia,
    tieneCohorte: deal.cohortId != null,
  });
  if (deal.etapa === "cierre_perdido") {
    return { posiblesDuplicados, propiedades, urgentes: [], alertas: [], paraAvanzar: [], aviso: null };
  }

  const [pendientes, llamadasVigentes] = await Promise.all([
    pendientesDelDeal(db, programId, dealId),
    db.select().from(calls).where(and(eq(calls.dealId, dealId), vigente(calls))),
  ]);

  const encontradas = new Map<MotivoAlertaDeal, string>();
  for (const fila of pendientes.atencion) {
    if (encontradas.has(fila.motivo)) continue;
    const mensaje = fila.motivo === "pago_vencido" && fila.fecha
      ? `La fecha de pago (${fecha(fila.fecha)}) se venció y queda saldo.`
      : fila.motivo === "estancado" && fila.diasSinActividad != null
        ? `El deal lleva ${fila.diasSinActividad} días hábiles sin actividad.`
        : MENSAJE_ALERTA[fila.motivo];
    encontradas.set(fila.motivo, mensaje);
  }
  if (pendientes.llamadasDeHoy.length > 0) {
    encontradas.set("llamada_sin_resultado", MENSAJE_ALERTA.llamada_sin_resultado);
  }
  if (llamadasVigentes.some(esAtendidaSinGrain)) {
    encontradas.set("atendida_sin_grain", MENSAJE_ALERTA.atendida_sin_grain);
    // Hay una llamada que sucedió (un show) sin Grain: la falta del link es una alerta
    // amarilla, nunca un requisito (ticket 177). Si por una cita posterior la ÚLTIMA
    // llamada no cuenta como ocurrida, `llamada_sucedio` saldría como propiedad faltante
    // ("Falta marcar la llamada como show") al lado de la alerta de Grain, repitiendo lo
    // mismo; se quita de propiedades y queda solo la alerta amarilla.
    propiedades = propiedades.filter((falta) => falta.codigo !== "llamada_sucedio");
  }

  const destinos = siguientesDe(deal.etapa);
  const indiceActual = ETAPAS_EN_ORDEN.indexOf(deal.etapa);
  const caminoFeliz = ETAPAS_EN_ORDEN.find(
    (destino, indice) => indice > indiceActual && destinos.includes(destino),
  );
  const paraAvanzar = destinos
    .filter((destino) => destino !== deal.etapa && transicion(deal.etapa, destino)?.quien !== "sistema")
    .map((destino) => ({
      destino,
      nombreDestino: NOMBRE_DE_ETAPA[destino],
      caminoFeliz: destino === caminoFeliz,
      faltan: queLeFalta(deal.etapa, destino, hechos).filter((falta) => falta.codigo !== "motivo"),
    }))
    .sort((a, b) => Number(b.caminoFeliz) - Number(a.caminoFeliz));

  return {
    posiblesDuplicados,
    propiedades,
    urgentes: [...encontradas]
      .filter(([motivo]) => NIVEL_DE_ALERTA[motivo] === "urgente")
      .map(([motivo, mensaje]) => ({ motivo, mensaje })),
    alertas: [...encontradas]
      .filter(([motivo]) => NIVEL_DE_ALERTA[motivo] === "alerta")
      .map(([motivo, mensaje]) => ({ motivo, mensaje })),
    paraAvanzar,
    aviso: deal.etapa === "en_gestion"
      ? "Para registrar un pago, primero marca el contacto como logrado."
      : null,
  };
}

function fechaDeLlamada(c: { fechaAgenda: Date | null; fechaLlamada: Date | null }): Date | null {
  return c.fechaAgenda ?? c.fechaLlamada;
}

function origenOperativo(origen: string | null): "app" | "mcp" | null {
  return origen === "app" || origen === "mcp" ? origen : null;
}

export interface HistoriaDeDeal {
  llamadas: Array<(typeof calls.$inferSelect) & { closerNombre: string | null; anuladoPorNombre: string | null }>;
  abonos: Array<(typeof abonos.$inferSelect) & { anuladoPorNombre: string | null }>;
  historial: Array<(typeof dealEtapaHistorial.$inferSelect) & { porNombre: string | null; motivoNombre: string | null }>;
}

/** Lee en lotes la historia trazable de varios deals del mismo programa. */
export async function historiaDeDeals(
  db: Db,
  programId: string,
  dealIds: readonly string[],
): Promise<Map<string, HistoriaDeDeal>> {
  const ids = [...new Set(dealIds)];
  if (ids.length === 0) return new Map();
  const validos = await db.select({ id: deals.id }).from(deals)
    .where(and(inArray(deals.id, ids), eq(deals.programId, programId), incluyendoAnulados(deals)));
  const idsValidos = validos.map((deal) => deal.id);
  if (idsValidos.length === 0) return new Map();

  const [llamadasFilas, abonosFilas, historialFilas] = await Promise.all([
    db.select().from(calls).where(and(inArray(calls.dealId, idsValidos), eq(calls.programId, programId), incluyendoAnulados(calls))),
    db.select().from(abonos).where(and(inArray(abonos.dealId, idsValidos), eq(abonos.programId, programId), incluyendoAnulados(abonos))).orderBy(desc(abonos.fecha), desc(abonos.createdAt)),
    // origen explícito: la ficha y ficha_de_deal dicen por qué puerta entró el movimiento
    db.select({
      ...getTableColumns(dealEtapaHistorial),
      origen: dealEtapaHistorial.origen,
    }).from(dealEtapaHistorial).where(inArray(dealEtapaHistorial.dealId, idsValidos)).orderBy(asc(dealEtapaHistorial.fecha)),
  ]);
  const idsUsuarios = [...new Set([
    ...llamadasFilas.flatMap((fila) => [fila.closerUserId, fila.anuladoPor]),
    ...abonosFilas.map((fila) => fila.anuladoPor),
    ...historialFilas.map((fila) => fila.userId),
  ].filter((id): id is string => id !== null))];
  const idsMotivos = [...new Set(historialFilas.map((fila) => fila.motivoId).filter((id): id is string => id !== null))];
  const usuariosFilas = await nombresDeUsuarios(db, idsUsuarios);
  const motivosFilas = idsMotivos.length > 0
    ? await db.select({ id: motivos.id, nombre: motivos.nombre }).from(motivos).where(inArray(motivos.id, idsMotivos))
    : [];
  const nombreDe = new Map(usuariosFilas.map((usuario) => [usuario.id, usuario.nombre] as const));
  const motivoDe = new Map(motivosFilas.map((motivo) => [motivo.id, motivo.nombre] as const));
  return new Map(idsValidos.map((dealId) => [dealId, {
    llamadas: llamadasFilas.filter((fila) => fila.dealId === dealId).map((fila) => ({
      ...fila,
      closerNombre: fila.closerUserId ? nombreDe.get(fila.closerUserId) ?? null : null,
      anuladoPorNombre: fila.anuladoPor ? nombreDe.get(fila.anuladoPor) ?? null : null,
    })),
    abonos: abonosFilas.filter((fila) => fila.dealId === dealId).map((fila) => ({
      ...fila,
      anuladoPorNombre: fila.anuladoPor ? nombreDe.get(fila.anuladoPor) ?? null : null,
    })),
    historial: historialFilas.filter((fila) => fila.dealId === dealId).map((fila) => ({
      ...fila,
      porNombre: fila.userId ? nombreDe.get(fila.userId) ?? null : null,
      motivoNombre: fila.motivoId ? motivoDe.get(fila.motivoId) ?? null : null,
    })),
  }]));
}

/**
 * El nombre visible (nombre o, sin él, correo) de cada usuario, una vez por usuario y por solicitud: `historiaDeDeals` y
 * la bitácora de `fichaDeDeal` piden casi siempre las mismas personas (medido el 8-dic: la misma consulta dos veces por
 * ficha). Un id sin fila no aparece en la salida.
 */
async function nombresDeUsuarios(db: Db, ids: readonly string[]): Promise<{ id: string; nombre: string }[]> {
  const filas = await unaVezPorElemento(db, ids, (id) => claveDe("nombreDeUsuario", id), async (faltantes) => {
    const leidas = await db.select({ id: users.id, nombre: users.nombre, email: users.email }).from(users).where(inArray(users.id, faltantes));
    const porId = new Map(leidas.map((u) => [u.id, u.nombre ?? u.email] as const));
    return faltantes.map((id) => (porId.has(id) ? { id, nombre: porId.get(id)! } : null));
  });
  return filas.filter((fila): fila is { id: string; nombre: string } => fila !== null);
}

/** La ficha de un deal de ESTE programa, o `null` si no existe o es de otro. */
export async function fichaDeDeal(
  db: Db,
  programId: string,
  dealId: string,
  detalleTecnico = true,
  actor?: ActorDeDeal,
): Promise<FichaDeDeal | null> {
  // El deal + su lead: joins directos. `incluyendoAnulados`: la ficha de un deal anulado se
  // abre (dice que esta anulado); es una fila por su id, no una metrica.
  const [fila] = await db
    .select({
      deal: deals,
      lead: leads,
      envioId: submissions.id,
      // La fecha del ENVIO (cuando la persona lo lleno), no la de ingesta (A-31). Sin ella,
      // la de llegada, igual que la ficha del lead.
      envioFechaEnvio: submissions.fechaEnvio,
      envioFecha: submissions.createdAt,
      envioCalificacion: submissions.calificacion,
      ...columnasDelEnvioConRespuestas,
      calendlyUrl: programs.calendlyUrl,
      // El tope de su fecha límite de pago (`fechaLimiteMaxima`): el inicio de clases del deal, en la misma lectura.
      inicioClasesDelDeal: inicioClasesDelDealSql(),
    })
    .from(deals)
    .innerJoin(leads, eq(leads.id, deals.leadId))
    .innerJoin(programs, eq(programs.id, deals.programId))
    .leftJoin(submissions, eq(submissions.id, deals.submissionOrigenId))
    .where(and(eq(deals.id, dealId), eq(deals.programId, programId), incluyendoAnulados(deals)));
  if (!fila) return null;
  const { deal, lead } = fila;

  const saldo = (await saldosDeDeals(db, [deal.id])).get(deal.id)!;
  // La misma fecha de `fechaLimiteMaxima` (el inicio de clases del deal, ADR 0151 punto 1), leída en la consulta del deal.
  const fechaLimiteSugerida = fechaEfectivaDePago(null, fila.inicioClasesDelDeal, null);

  // Las tablas de apoyo, cada una aparte y unidas en memoria.
  const historia = (await historiaDeDeals(db, programId, [deal.id])).get(deal.id)!;
  const llamadasFilas = historia.llamadas;
  const tiposDeLlamadas = tiposDeCitasDelDeal(llamadasFilas);
  const setterUserId = llamadasFilas.find((llamada) => llamada.anuladoEn === null && llamada.setterUserId !== null)?.setterUserId ?? null;
  const abonosFilas = historia.abonos;
  const actividadesFilas = await db
    .select()
    .from(dealActividades)
    .where(and(eq(dealActividades.dealId, deal.id), incluyendoAnulados(dealActividades)))
    .orderBy(desc(dealActividades.fecha));
  const historialFilas = historia.historial;
  const contactosFilas = await db
    .select()
    .from(leadContactos)
    .where(and(eq(leadContactos.leadId, lead.id), eq(leadContactos.programId, deal.programId)))
    .orderBy(desc(leadContactos.esPrincipal), asc(leadContactos.createdAt));
  const eventosConDeshacer = actor ? await eventosDeshacibles(db, actor, deal.id) : [];
  const idsDeLineas = new Set(eventosConDeshacer.flatMap((evento) => evento.tabla === "deal_lineas" && evento.registroId ? [evento.registroId] : []));
  const idsRelacionados = [...[...llamadasFilas, ...abonosFilas, ...actividadesFilas].map((x) => x.id), ...idsDeLineas];
  const cambiosFilas = await cambiosDeDeals(db, [deal.id], idsRelacionados);
  const deshacerPorId = new Map(eventosConDeshacer.map((evento) => [evento.id, evento]));
  const enlacesDePago = await enlacesDePagoVigentes({ programId: deal.programId }, db);

  // Nombres de personas: una sola consulta con todos los ids que aparecen.
  const idsDeUsuarios = new Set<string>();
  const sumar = (id: string | null | undefined) => {
    if (id) idsDeUsuarios.add(id);
  };
  sumar(deal.ownerUserId);
  sumar(setterUserId);
  sumar(deal.anuladoPor);
  llamadasFilas.forEach((c) => (sumar(c.closerUserId), sumar(c.anuladoPor)));
  abonosFilas.forEach((a) => sumar(a.anuladoPor));
  actividadesFilas.forEach((a) => sumar(a.userId));
  actividadesFilas.forEach((a) => sumar(a.anuladoPor));
  historialFilas.forEach((h) => sumar(h.userId));
  cambiosFilas.forEach((c) => sumar(c.userId));
  eventosConDeshacer.forEach((evento) => sumar(evento.deshecho?.userId));
  cambiosFilas.forEach((c) => {
    if (!CAMPOS_USUARIO.has(c.campo)) return;
    if (c.valorAnterior && UUID_DE_BITACORA.test(c.valorAnterior)) sumar(c.valorAnterior);
    if (c.valorNuevo && UUID_DE_BITACORA.test(c.valorNuevo)) sumar(c.valorNuevo);
  });
  const nombres = new Map<string, string | null>();
  for (const u of await nombresDeUsuarios(db, [...idsDeUsuarios])) nombres.set(u.id, u.nombre);
  const nombreDe = (id: string | null | undefined) => (id ? (nombres.get(id) ?? null) : null);

  const cambiosAgrupados = new Map<string, Extract<FichaDeEvento, { tipo: "cambio" }>>();
  for (const cambio of cambiosFilas) {
    const clave = [cambio.tabla, cambio.registroId, cambio.detectadoEn.toISOString(), cambio.userId ?? ""].join("\u0000");
    const existente = cambiosAgrupados.get(clave);
    const campo = {
      campo: cambio.campo,
      valorAnterior: cambio.valorAnterior,
      valorNuevo: cambio.valorNuevo,
    };
    if (existente) {
      existente.campos.push(campo);
    } else {
      cambiosAgrupados.set(clave, {
        id: cambio.id,
        fecha: cambio.detectadoEn,
        tipo: "cambio",
        tabla: cambio.tabla,
        accion: "editado",
        campos: [campo],
        porNombre: nombreDe(cambio.userId),
        deshacer: null,
        deshecho: null,
        esDeshacer: cambio.reversionId != null,
      });
    }
  }
  /** Cuál de los abonos o las llamadas es, en un log donde puede haber varios. */
  const senaDelRegistro = (id: string | null): string | null => {
    const abono = abonosFilas.find((fila) => fila.id === id);
    if (abono) return `${monto(Number(abono.monto), abono.moneda)} del ${fecha(abono.fecha)}`;
    const llamada = llamadasFilas.find((fila) => fila.id === id);
    return llamada?.fechaAgenda ? fechaHoraEnBogota(llamada.fechaAgenda) : null;
  };
  const cambiosPorRegistro = new Map<string, Extract<FichaDeEvento, { tipo: "cambio" }>[]>();
  for (const [claveDeGrupo, cambio] of cambiosAgrupados) {
    const [, registroId] = claveDeGrupo.split("\u0000");
    const claveDeRegistro = `${cambio.tabla}\u0000${registroId}`;
    const grupos = cambiosPorRegistro.get(claveDeRegistro) ?? [];
    grupos.push(cambio);
    cambiosPorRegistro.set(claveDeRegistro, grupos);
  }

  for (const [claveDeGrupo, evento] of cambiosAgrupados) {
    const filas = cambiosFilas.filter((fila) =>
      [fila.tabla, fila.registroId, fila.detectadoEn.toISOString(), fila.userId ?? ""].join("\u0000") === claveDeGrupo,
    );
    evento.id = idDelGrupo(filas);
    if (esAlta(filas)) evento.accion = "creado";
    evento.esDeshacer = filas.some((fila) => fila.reversionId != null);
    evento.gesto = esAnulacion(filas) ? "anulacion" : esRecuperacion(filas) ? "recuperacion" : undefined;
    if (evento.gesto) {
      const objeto = NOMBRE_DE_REGISTRO[evento.tabla as TablaDeshacible];
      const hecho = `${objeto.nombre} ${evento.gesto === "anulacion" ? "anulad" : "recuperad"}${objeto.genero}`;
      evento.titulo = [hecho, senaDelRegistro(filas[0].registroId)].filter(Boolean).join(" · ");
    } else if (evento.tabla === "deal_lineas") {
      // De una línea, el log cuenta solo que se anuló o se recuperó; lo demás lo dicen sus SKUs.
      cambiosAgrupados.delete(claveDeGrupo);
    }
  }

  const idsDeCohortes = [
    deal.cohortId,
    ...cambiosFilas.flatMap((c) => CAMPOS_COHORTE.has(c.campo) ? [c.valorAnterior, c.valorNuevo] : []),
  ].filter((x): x is string => x != null && UUID_DE_BITACORA.test(x));
  // Con la seleccion de lectores: el inicio de clases de cada ciclo sale de sus SKUs (ADR 0151).
  const cohortesFilas = idsDeCohortes.length > 0
    ? await db.select(columnasCohorteConEstado(hoyEnBogota())).from(cohorts).where(inArray(cohorts.id, idsDeCohortes))
    : [];
  const cohorteDeId = (id: string | null) => cohortesFilas.find((c) => c.id === id) ?? null;

  const idsDeMotivos = [
    deal.motivoId,
    ...historialFilas.map((h) => h.motivoId),
    ...cambiosFilas.flatMap((c) => CAMPOS_MOTIVO.has(c.campo) ? [c.valorAnterior, c.valorNuevo] : []),
  ].filter((x): x is string => x != null && UUID_DE_BITACORA.test(x));
  const motivosFilas = idsDeMotivos.length > 0 ? await db.select().from(motivos).where(inArray(motivos.id, idsDeMotivos)) : [];
  const nombreDeMotivo = (id: string | null) => motivosFilas.find((m) => m.id === id)?.nombre ?? null;

  const valorLegible = (campo: string, valor: string | null): string | null => {
    if (valor === null) return null;
    if (CAMPOS_USUARIO.has(campo)) return nombreDe(valor) ?? "—";
    if (CAMPOS_COHORTE.has(campo)) return cohorteDeId(valor)?.codigo ?? "—";
    if (CAMPOS_MOTIVO.has(campo)) return nombreDeMotivo(valor) ?? "—";
    if (campo === "etapa" && valor in NOMBRE_DE_ETAPA) return NOMBRE_DE_ETAPA[valor as EtapaDeal];
    if ((campo === "pendiente" || campo === "pendientePuesto" || campo === "pendiente_puesto") && valor in NOMBRE_DE_PENDIENTE_HISTORICO) {
      // Historia: una fila vieja del `change_log` conserva «Próxima cohorte» (ADR 0153) y se sigue leyendo con su nombre.
      return NOMBRE_DE_PENDIENTE_HISTORICO[valor as PendienteHistorico];
    }
    if (CAMPOS_FECHA.has(campo) && !Number.isNaN(new Date(valor).getTime())) return fechaHoraEnBogota(valor);
    return valor;
  };

  // Lo que ve quien deshace: nunca ids ni nombres de columna (ADR 0115, N5). Un alta se dice en
  // una línea; una edición, solo con los campos que tienen nombre para una persona.
  const cambiosLegibles = (evento: EventoDeshacible) => {
    const objeto = NOMBRE_DE_REGISTRO[evento.tabla as TablaDeshacible];
    if (evento.anulacion) {
      const mueveDinero = evento.tabla === "abonos" || evento.tabla === "deal_lineas";
      return [{
        etiqueta: [objeto.nombre, senaDelRegistro(evento.registroId)].filter(Boolean).join(" · "),
        ahora: `Anulad${objeto.genero}`,
        quedaria: mueveDinero ? "Vigente otra vez, con la etapa y el saldo recalculados" : "Vigente otra vez",
      }];
    }
    if (evento.esCreacion) {
      return [{ etiqueta: objeto.nombre, ahora: "Registrado", quedaria: "Anulado: deja de contar en las cifras" }];
    }
    // Corregir una etapa parte de donde está el deal HOY, no de donde lo dejó ese movimiento.
    if (evento.tabla === "deal_etapa_historial") {
      return [{ etiqueta: "Etapa", ahora: NOMBRE_DE_ETAPA[deal.etapa], quedaria: valorLegible("etapa", evento.resumen[0]?.quedaria ?? null) }];
    }
    const legibles = evento.resumen.flatMap((cambio) => {
      if (evento.tabla === "calls" && (cambio.campo === "dealId" || cambio.campo === "deal_id")) {
        return [{ etiqueta: "Llamada", ahora: "En este deal", quedaria: cambio.quedaria === null ? "Vuelve a las llamadas sin asignar" : "Otro deal" }];
      }
      // La cohorte es del deal: soltar su cita no se la quita.
      if (evento.tabla === "calls" && cambio.campo === "cohortId") return [];
      const etiqueta = ETIQUETA_CAMPO[cambio.campo];
      return etiqueta
        ? [{ etiqueta, ahora: valorLegible(cambio.campo, cambio.ahora), quedaria: valorLegible(cambio.campo, cambio.quedaria) }]
        : [];
    });
    return legibles.length > 0 ? legibles : [{ etiqueta: "Cambio", ahora: null, quedaria: "Vuelve al valor anterior" }];
  };

  const datosDeDeshacer = (id: string) => {
    const evento = deshacerPorId.get(id);
    if (!evento) return { deshacer: null, deshecho: null };
    return {
      deshacer: {
        puede: evento.puedeDeshacer,
        cambios: cambiosLegibles(evento),
        avisos: evento.anulacion ? avisosDeAlcance(evento.anulacion) : [],
        razon: evento.deshecho ? null : evento.anulacion?.razon ?? null,
      },
      deshecho: evento.deshecho ? {
        porNombre: nombreDe(evento.deshecho.userId),
        fecha: evento.deshecho.fecha,
        motivo: evento.deshecho.motivo,
      } : null,
    };
  };

  const cambiosConDeshacer = [...cambiosAgrupados.values()].map((evento) => ({
    ...evento,
    ...datosDeDeshacer(evento.id),
  }));
  const cambiosParaVista = detalleTecnico
    ? cambiosConDeshacer
    : cambiosConDeshacer.flatMap((evento) => {
        const campos = evento.campos.flatMap((campo) => {
          const etiqueta = ETIQUETA_CAMPO[campo.campo];
          return etiqueta
            ? [{ ...campo, etiqueta, valorAnterior: valorLegible(campo.campo, campo.valorAnterior), valorNuevo: valorLegible(campo.campo, campo.valorNuevo) }]
            : [];
        });
        if (campos.length === 0 && !evento.titulo) return [];
        const cambioDeDueno = evento.accion === "editado" && campos.some((campo) => campo.campo === "ownerUserId" || campo.campo === "owner_user_id");
        return [{ ...evento, campos, titulo: evento.titulo ?? (cambioDeDueno ? "Cambio de dueño" : undefined) }];
      });

  const idsDePlataformas = abonosFilas.map((a) => a.plataformaId).filter((x): x is string => x != null);
  const plataformasFilas =
    idsDePlataformas.length > 0 ? await db.select().from(plataformasPago).where(inArray(plataformasPago.id, idsDePlataformas)) : [];

  const cohorte = cohorteDeId(deal.cohortId);
  const cohorteDelTicket = cohorte;
  const valorVendidoUsd = deal.valorVendidoUsd == null ? null : Number(deal.valorVendidoUsd);
  const [precioDelTicket, descuentos] = await Promise.all([
    cohorteDelTicket ? precioDeReferenciaDelCiclo(db, cohorteDelTicket.id) : Promise.resolve(null),
    descuentosDeDeals(db, [deal.id]),
  ]);

  return {
    dealId: deal.id,
    programId: deal.programId,
    cortesia: deal.cortesia,
    etapa: deal.etapa,
    pendiente: deal.pendiente,
    lead: {
      id: lead.id,
      envios: lead.numAplicaciones,
      nombre: lead.nombre,
      email: lead.emailNormalizado,
      telefono: lead.telefono,
      cedula: lead.cedula,
    },
    origen: deal.submissionOrigenId && fila.envioId && fila.envioFecha
      ? {
          envioId: fila.envioId,
          fecha: fila.envioFechaEnvio ?? fila.envioFecha,
          calificacion: fila.envioCalificacion,
          utm: utmsDelEnvio(fila),
        }
      : null,
    perfil: {
      leadQuality: lead.leadQuality,
      leadValue: lead.leadValue,
      respuestas: respuestasLegibles(fila.respuestas),
    },
    contactos: contactosFilas.map((c) => ({
      id: c.id,
      tipo: c.tipo,
      valor: c.valor,
      esPrincipal: c.esPrincipal,
      confirmado: c.confirmado,
    })),
    owner: deal.ownerUserId ? { id: deal.ownerUserId, nombre: nombreDe(deal.ownerUserId) } : null,
    setter: setterUserId ? { id: setterUserId, nombre: nombreDe(setterUserId) } : null,
    handoffEn: deal.handoffEn,
    linkAgenda: fila.calendlyUrl ? linkDeAgenda(fila.calendlyUrl, deal.id) : null,
    tieneCitaVigente: llamadasFilas.some((c) => c.anuladoEn === null && c.resultado === "agendada"),
    valorVendidoUsd,
    ticket: cohorteDelTicket
      ? {
          cohorteId: cohorteDelTicket.id,
          codigo: cohorteDelTicket.codigo,
          precioUsd: precioDelTicket,
        }
      : null,
    descuento: descuentos.get(deal.id) ?? null,
    // 392: el mismo predicado de venta que Students y el Hub (`etapaVendida`, DA-1). Antes tambien contaba un
    // deal con abonos en cualquier etapa: un perdido con abono seguia "vendido" solo en esta ficha.
    vendido: esEtapaVendida(deal.etapa),
    cohorte: cohorte ? { id: cohorte.id, codigo: cohorte.codigo, inicioClases: cohorte.fechaInicioClases } : null,
    acuerdoPago: deal.acuerdoPago,
    fechaLimitePago: deal.fechaLimitePago,
    fechaLimiteSugerida,
    fechaSeguimiento: deal.fechaSeguimiento,
    motivo: deal.motivoId ? { id: deal.motivoId, nombre: nombreDeMotivo(deal.motivoId) ?? "Motivo" } : null,
    onboardedAt: deal.onboardedAt,
    creadoEn: deal.createdAt,
    anulado: deal.anuladoEn
      ? { en: deal.anuladoEn, porNombre: nombreDe(deal.anuladoPor), motivo: deal.motivoAnulacion ?? "" }
      : null,
    saldo,
    llamadas: llamadasFilas
      .map((c) => ({
        id: c.id,
        tipo: tiposDeLlamadas.get(c.id) ?? null,
        resultado: c.resultado,
        fechaAgenda: c.fechaAgenda,
        fechaLlamada: c.fechaLlamada,
        linkCalendly: c.linkCalendly,
        linkGrain: c.linkGrain,
        closerNombre: nombreDe(c.closerUserId),
        notas: c.notas,
        origen: c.origen,
        confirmacion: c.confirmacion,
        confirmacionEn: c.confirmacionEn,
        anuladoEn: c.anuladoEn,
        motivoAnulacion: c.motivoAnulacion,
        anuladoPorNombre: nombreDe(c.anuladoPor),
        sinGrain: esAtendidaSinGrain(c),
        ...disponibilidadParaMarcarAtendida(c.fechaAgenda, new Date()),
      }))
      // Lo mas reciente primero, por la fecha de la cita (o de la llamada); sin fecha, al final.
      .sort((a, b) => (fechaDeLlamada(b)?.getTime() ?? 0) - (fechaDeLlamada(a)?.getTime() ?? 0)),
    abonos: abonosFilas.map((a) => ({
      id: a.id,
      fecha: a.fecha,
      monto: a.monto,
      moneda: a.moneda,
      nota: a.nota,
      lineaId: a.lineaId,
      plataformaId: a.plataformaId,
      plataformaNombre: plataformasFilas.find((p) => p.id === a.plataformaId)?.nombre ?? null,
      enlacePagoId: a.enlacePagoId,
      enlacePagoNombre: enlacesDePago.find((e) => e.id === a.enlacePagoId)?.nombre ?? null,
      comprobanteUrl: a.comprobanteUrl,
      comprobanteArchivoId: a.comprobanteArchivoId,
      closerId: a.closerId,
      anuladoEn: a.anuladoEn,
      motivoAnulacion: a.motivoAnulacion,
      anuladoPorNombre: nombreDe(a.anuladoPor),
      eventoCreacion: (() => {
        const evento = cambiosPorRegistro.get(`abonos\u0000${a.id}`)?.find((grupo) => grupo.accion === "creado");
        const datos = evento ? datosDeDeshacer(evento.id).deshacer : null;
        return evento && datos?.puede ? { id: evento.id, cambios: datos.cambios } : null;
      })(),
    })),
    actividades: actividadesFilas.map((a) => ({
      id: a.id,
      tipo: a.tipo,
      canal: a.canal,
      fecha: a.fecha,
      nota: a.nota,
      proximoContacto: a.proximoContacto,
      pendientePuesto: a.pendientePuesto,
      autorNombre: nombreDe(a.userId),
      anuladoEn: a.anuladoEn,
      motivoAnulacion: a.motivoAnulacion,
      anuladoPorNombre: nombreDe(a.anuladoPor),
    })),
    historial: historialFilas.map((h) => ({
      id: h.id,
      de: h.de,
      a: h.a,
      fecha: h.fecha,
      porNombre: nombreDe(h.userId),
      motivoNombre: nombreDeMotivo(h.motivoId),
      origen: origenOperativo(h.origen),
    })),
    log: [
      ...historialFilas.map((h): FichaDeEvento => ({
        id: h.id,
        fecha: h.fecha,
        tipo: "etapa",
        de: h.de,
        a: h.a,
        porNombre: nombreDe(h.userId),
        motivoNombre: nombreDeMotivo(h.motivoId),
        origen: origenOperativo(h.origen),
        ...datosDeDeshacer(h.id),
        esDeshacer: h.reversionId != null,
      })),
      ...cambiosParaVista,
    ].sort((a, b) => b.fecha.getTime() - a.fecha.getTime()),
    destinosDeCorreccion: destinosDeCorreccion(deal.etapa).map((etapa) => ({ etapa, nombre: NOMBRE_DE_ETAPA[etapa] })),
    enlacesDePago,
  };
}

/** Lo que los formularios de la ficha ofrecen, todo acotado al programa del deal. */
export interface OpcionesDeFicha {
  motivos: { id: string; nombre: string; tipo: string; pideTexto: boolean }[];
  plataformas: { id: string; nombre: string }[];
  enlacesDePago: EnlaceDeLaPantalla[];
  /** Closers con membresia activa en el programa, mas el dueño actual: para reasignar. */
  owners: { id: string; nombre: string }[];
}

export async function opcionesDeFicha(
  db: Db,
  programId: string,
  ownerActualId: string | null,
  yaLeido?: { enlacesDePago?: EnlaceDeLaPantalla[] },
): Promise<OpcionesDeFicha> {
  const motivosFilas = await db.select().from(motivos).where(eq(motivos.activo, true));
  const plataformas = (await plataformasDelPrograma(db, programId)).map((p) => ({ id: p.id, nombre: String(p.nombre) }));
  const enlacesDePago = yaLeido?.enlacesDePago ?? await enlacesDePagoVigentes({ programId }, db);

  const owners = new Map((await duenosPosibles(db, programId)).map((d) => [d.id, d.nombre] as const));
  // El dueño actual se muestra aunque ya no sea dueño posible (se fue del programa): la
  // pantalla no puede fingir que el deal no tiene el dueño que tiene.
  if (ownerActualId && !owners.has(ownerActualId)) {
    const [o] = await db.select({ id: users.id, nombre: users.nombre, email: users.email }).from(users).where(eq(users.id, ownerActualId));
    if (o) owners.set(o.id, o.nombre ?? o.email);
  }

  return {
    motivos: motivosFilas.map((m) => ({ id: m.id, nombre: m.nombre, tipo: m.tipo, pideTexto: m.pideTexto })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    plataformas,
    enlacesDePago,
    owners: [...owners].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
  };
}
