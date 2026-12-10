import { NOMBRE_DE_ETAPA, NOMBRE_DE_PENDIENTE_HISTORICO, type EtapaDeal, type PendienteHistorico } from "@/lib/deals/etapas";
import { fechaHoraEnBogota } from "@/lib/format";
import type { EventoDeshacible } from "./deshacer";
import type { TablaDeshacible } from "./registro";

/** Cómo se lee un evento del deal, para quien lo mira y para quien lo va a deshacer: nunca ids ni nombres de columna (ADR 0115, N5). */

/** Cómo se le dice a cada registro, con la concordancia de «anulado» y «recuperado». */
export const NOMBRE_DE_REGISTRO: Readonly<Record<TablaDeshacible, { nombre: string; genero: "o" | "a" }>> = {
  deals: { nombre: "Deal", genero: "o" },
  deal_lineas: { nombre: "Línea", genero: "a" },
  calls: { nombre: "Llamada", genero: "a" },
  abonos: { nombre: "Abono", genero: "o" },
  deal_actividades: { nombre: "Actividad", genero: "a" },
};

export const ETIQUETA_CAMPO: Readonly<Record<string, string>> = {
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

/** Los ids que traen unos cambios y que se dicen con el nombre que tienen en su catálogo. */
export function idsPorNombrar(cambios: readonly { campo: string; valores: readonly (string | null)[] }[]) {
  const de = (campos: ReadonlySet<string>) => cambios.flatMap(({ campo, valores }) => campos.has(campo) ? valores : [])
    .filter((valor): valor is string => valor != null && UUID_DE_BITACORA.test(valor));
  return { usuarios: de(CAMPOS_USUARIO), cohortes: de(CAMPOS_COHORTE), motivos: de(CAMPOS_MOTIVO) };
}

type Nombrar = (id: string) => string | null | undefined;
export interface NombresDeLosIds {
  usuario: Nombrar;
  cohorte: Nombrar;
  motivo: Nombrar;
}

export function valorLegible(nombres: NombresDeLosIds, campo: string, valor: string | null): string | null {
  if (valor === null) return null;
  if (CAMPOS_USUARIO.has(campo)) return nombres.usuario(valor) ?? "—";
  if (CAMPOS_COHORTE.has(campo)) return nombres.cohorte(valor) ?? "—";
  if (CAMPOS_MOTIVO.has(campo)) return nombres.motivo(valor) ?? "—";
  if (campo === "etapa" && valor in NOMBRE_DE_ETAPA) return NOMBRE_DE_ETAPA[valor as EtapaDeal];
  if ((campo === "pendiente" || campo === "pendientePuesto" || campo === "pendiente_puesto") && valor in NOMBRE_DE_PENDIENTE_HISTORICO) {
    // Historia: una fila vieja del `change_log` conserva «Próxima cohorte» y se sigue leyendo con su nombre.
    return NOMBRE_DE_PENDIENTE_HISTORICO[valor as PendienteHistorico];
  }
  if (CAMPOS_FECHA.has(campo) && !Number.isNaN(new Date(valor).getTime())) return fechaHoraEnBogota(valor);
  return valor;
}

/** Qué cambia al deshacer: un alta se dice en una línea; una edición, solo con los campos que tienen nombre para una persona. */
export function cambiosLegibles(
  evento: EventoDeshacible,
  { etapaDeHoy, sena, nombres }: { etapaDeHoy: EtapaDeal; sena: string | null; nombres: NombresDeLosIds },
): { etiqueta: string; ahora: string | null; quedaria: string | null }[] {
  const objeto = NOMBRE_DE_REGISTRO[evento.tabla as TablaDeshacible];
  if (evento.anulacion) {
    const mueveDinero = evento.tabla === "abonos" || evento.tabla === "deal_lineas";
    return [{
      etiqueta: [objeto.nombre, sena].filter(Boolean).join(" · "),
      ahora: `Anulad${objeto.genero}`,
      quedaria: mueveDinero ? "Vigente otra vez, con la etapa y el saldo recalculados" : "Vigente otra vez",
    }];
  }
  if (evento.esCreacion) {
    return [{ etiqueta: objeto.nombre, ahora: "Registrado", quedaria: "Anulado: deja de contar en las cifras" }];
  }
  // Corregir una etapa parte de donde está el deal HOY, no de donde lo dejó ese movimiento.
  if (evento.tabla === "deal_etapa_historial") {
    return [{ etiqueta: "Etapa", ahora: NOMBRE_DE_ETAPA[etapaDeHoy], quedaria: valorLegible(nombres, "etapa", evento.resumen[0]?.quedaria ?? null) }];
  }
  const legibles = evento.resumen.flatMap((cambio) => {
    if (evento.tabla === "calls" && (cambio.campo === "dealId" || cambio.campo === "deal_id")) {
      return [{ etiqueta: "Llamada", ahora: "En este deal", quedaria: cambio.quedaria === null ? "Vuelve a las llamadas sin asignar" : "Otro deal" }];
    }
    // La cohorte es del deal: soltar su cita no se la quita.
    if (evento.tabla === "calls" && cambio.campo === "cohortId") return [];
    const etiqueta = ETIQUETA_CAMPO[cambio.campo];
    return etiqueta
      ? [{ etiqueta, ahora: valorLegible(nombres, cambio.campo, cambio.ahora), quedaria: valorLegible(nombres, cambio.campo, cambio.quedaria) }]
      : [];
  });
  return legibles.length > 0 ? legibles : [{ etiqueta: "Cambio", ahora: null, quedaria: "Vuelve al valor anterior" }];
}
