import { getTableName, type Column } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import * as esquema from "@/lib/db/schema";
import { REGISTRO as REGLAS_DE_DESHACER, type ReglaDeCampo, type TablaDeshacible } from "@/lib/deshacer/registro";

/**
 * Qué es cada columna de cada tabla del schema (ADR 0119 punto 11). Una sola responsabilidad: un registro exhaustivo por
 * tipo; pasa de 600 líneas porque lleva una entrada por columna. Las claves son las de Drizzle; `nombre` es el de la base.
 */

/**
 * De quién es cada fila de la tabla. Dice a quién pertenece, no qué ve cada rol: ese filtro es la función de la pantalla.
 * `equipo` es una persona del Hub, que puede estar en varios programas o en ninguno; la ve quien alcanza todos los suyos.
 */
export const FILAS_DE_TABLA = ["programa", "equipo", "dueno", "propia", "global", "developer"] as const;
type FilasDeTabla = (typeof FILAS_DE_TABLA)[number];

/**
 * Qué filas de la tabla lee cada persona por SQL (`mcp_tablas`, ADR 0135). Cada regla copia la función de su pantalla y
 * la vista la genera `lib/queries/mcp-lectura/tablas.ts`; `nadie` no tiene vista.
 */
export const LECTURAS_DE_TABLA = [
  "deal", "deal_operativo", "llamada", "llamada_operativa", "propia", "persona", "comprobante", "catalogo", "recurso", "plataforma",
  "change_log", "salud", "gerencia", "equipo", "pauta", "contenido", "developer", "nadie",
] as const;
export type LecturaDeTabla = (typeof LECTURAS_DE_TABLA)[number];

/**
 * Las reglas que lee alguien sin ver al equipo comercial (pauta, customer success) o sin leer la ficha del programa
 * (closer, customer success, media), y `salud`, que la gerencia lee sin el cuerpo de los envíos. Sus tablas declaran en
 * `AUDIENCIA` quién lee cada columna.
 */
export const LECTURAS_COMPARTIDAS = [
  "deal", "deal_operativo", "llamada", "llamada_operativa", "propia", "persona", "comprobante", "catalogo", "recurso", "plataforma",
  "change_log", "salud",
] as const satisfies readonly LecturaDeTabla[];
type LecturaCompartida = (typeof LECTURAS_COMPARTIDAS)[number];

/**
 * Quién lee una columna de una tabla compartida. `equipo`: quién la escribió o qué dijo alguien del equipo comercial (dueño,
 * closer, notas, transcripciones, comprobantes); nula si no `veEquipoComercial`, salvo en las filas propias (su deal, su
 * cita). `programa`: solo la muestra la ficha del programa; nula si no `leePrograma`. `comision`: la ficha del programa la
 * muestra solo a quien ve al equipo comercial (`muestraComision`); nula si no tiene las dos. `ficha`: solo la muestra la
 * ficha del lead o del deal (el documento de identidad, sus notas y archivos); nula si no `abreFichaDeLead` en ese
 * programa o no `veCedula`. `comprobante`: como `cartera`, y nula también si no `abreArchivosDelLead`. `cartera`: como
 * `equipo`, pero Students también la muestra a customer success en sus students (el dueño del deal y el comprobante).
 * `operacion`: lo que ninguna pantalla muestra (la transcripción, el envío crudo de la cita); como `equipo`, menos para quien
 * solo consulta lo comercial (ADR 0167). `developer`: solo quien tiene acceso total; ninguna pantalla la muestra. `todos`: la ve todo el que lee la fila.
 */
export const AUDIENCIAS = ["todos", "equipo", "programa", "comision", "ficha", "comprobante", "cartera", "operacion", "developer"] as const;
export type Audiencia = (typeof AUDIENCIAS)[number];

/** Tickets abiertos que construyen la acción que todavía no existe; el guardián comprueba que su archivo siga en `docs/tasks/`. */
type TicketDeAccion = 547 | 548;

type Directa = { clase: "directa" };
type PorAccion = { clase: "accion"; acciones: readonly [string, ...string[]] };
type PorHacer = { clase: "accion"; ticket: TicketDeAccion };
type Fija = { clase: "fija"; razon: string };
type Secreta = { clase: "secreta" };
type SinUso = { clase: "sin_uso" };

type ColumnaClasificada = Directa | PorAccion | PorHacer | Fija | Secreta | SinUso;

type TablasDelEsquema = {
  [K in keyof typeof esquema as (typeof esquema)[K] extends PgTable ? K : never]: (typeof esquema)[K];
};

type Clasificacion = {
  [T in keyof TablasDelEsquema]: {
    filas: FilasDeTabla;
    lectura: LecturaDeTabla;
    columnas: {
      [C in keyof TablasDelEsquema[T]["$inferSelect"] & string]: ColumnaClasificada;
    };
  };
};

const DIRECTA: Directa = { clase: "directa" };
const SECRETA: Secreta = { clase: "secreta" };
const SIN_USO: SinUso = { clase: "sin_uso" };
const accion = (...acciones: [string, ...string[]]): PorAccion => ({ clase: "accion", acciones });
const porHacer = (ticket: TicketDeAccion): PorHacer => ({ clase: "accion", ticket });
const fija = (razon: string): Fija => ({ clase: "fija", razon });

/** La razón de una columna fija de las cinco tablas con deshacer sale de ahí, para no escribirla dos veces. */
function deshacer<T extends TablaDeshacible>(tabla: T, columna: keyof (typeof REGLAS_DE_DESHACER)[T] & string): Fija {
  const regla = (REGLAS_DE_DESHACER[tabla] as Record<string, ReglaDeCampo>)[columna];
  if (!regla || !("no" in regla)) throw new Error(`${tabla}.${columna} no es una columna fija en lib/deshacer/registro.ts.`);
  return fija(regla.no);
}

const RAZON = {
  registro: "Es el registro de lo que pasó",
  deAfuera: "Llega de afuera",
  identidad: "Identifica la fila o de dónde salió",
  une: "Une la fila con otra",
  calculada: "La calcula el CRM",
  credencial: "Es una credencial",
  automatica: "Fecha automática",
  autoria: "Dice quién lo hizo",
  alSubir: "Se llena al subir el archivo en la app",
  acceso: "Un acceso se cambia solo en la app",
} as const;

const COLUMNAS = {
  comprasPasarela: {
    filas: "programa",
    lectura: "gerencia",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.deAfuera), integracionId: fija(RAZON.deAfuera), sobreId: fija(RAZON.deAfuera),
      proveedor: fija(RAZON.deAfuera), transaccion: fija(RAZON.deAfuera), evento: fija(RAZON.deAfuera), estado: fija(RAZON.deAfuera),
      motivoRevision: fija(RAZON.deAfuera), codigoOferta: fija(RAZON.deAfuera), enlacePagoId: fija(RAZON.deAfuera),
      skuId: fija(RAZON.deAfuera), cohortId: fija(RAZON.deAfuera), monto: fija(RAZON.deAfuera), moneda: fija(RAZON.deAfuera),
      correo: fija(RAZON.deAfuera), telefono: fija(RAZON.deAfuera), nombre: fija(RAZON.deAfuera), leadId: accion("asignar_compra"),
      emparejadaPor: fija(RAZON.autoria), notaSistema: fija(RAZON.deAfuera), asignadaPorUserId: accion("asignar_compra"),
      aprobadaEn: fija(RAZON.deAfuera), createdAt: fija(RAZON.deAfuera), updatedAt: fija(RAZON.deAfuera),
    },
  },
  deals: {
    filas: "dueno",
    lectura: "deal",
    columnas: {
      id: deshacer("deals", "id"), leadId: deshacer("deals", "leadId"), programId: deshacer("deals", "programId"),
      cohortId: deshacer("deals", "cohortId"),
      ownerUserId: accion(
        "reasignar_deal", "reclamar_deal", "reclamar_todos_por_settear", "registrar_actividad", "anotar", "mover_etapa",
        "asignar_llamada_suelta", "deshacer_evento",
      ),
      ventaDirectaEn: deshacer("deals", "ventaDirectaEn"), ownerNovedadEn: deshacer("deals", "ownerNovedadEn"),
      handoffEn: accion("marcar_link_enviado"),
      etapa: accion(
        "mover_etapa", "registrar_actividad", "agendar_llamada", "reagendar_llamada", "completar_agendada", "asignar_llamada_suelta",
        "marcar_show", "pegar_grain", "corregir_resultado", "registrar_abono", "anular_abono", "marcar_cortesia", "editar_deal",
        "editar_valor_linea", "asignar_sku", "cambiar_sku", "quitar_linea", "anular_linea", "deshacer_evento",
      ),
      pendiente: accion(
        "mover_etapa", "anotar", "marcar_fallida", "agendar_llamada", "reagendar_llamada", "completar_agendada",
        "asignar_llamada_suelta", "marcar_show", "pegar_grain", "corregir_resultado", "registrar_abono", "marcar_cortesia",
        "deshacer_evento",
      ),
      acuerdoPago: DIRECTA,
      fechaLimitePago: DIRECTA, fechaSeguimiento: DIRECTA, motivoId: DIRECTA, submissionOrigenId: deshacer("deals", "submissionOrigenId"),
      onboardedAt: DIRECTA, valorVendidoUsd: deshacer("deals", "valorVendidoUsd"), cortesia: accion("marcar_cortesia"),
      creadoPor: deshacer("deals", "creadoPor"), anuladoEn: accion("anular_deal", "deshacer_evento"),
      anuladoPor: accion("anular_deal", "deshacer_evento"), motivoAnulacion: accion("anular_deal", "deshacer_evento"),
      // eslint-disable-next-line no-restricted-syntax -- clasifica la columna, no la escribe
      huellaMigracion: deshacer("deals", "huellaMigracion"),
      createdAt: deshacer("deals", "createdAt"), updatedAt: deshacer("deals", "updatedAt"),
    },
  },
  calls: {
    filas: "dueno",
    lectura: "llamada",
    columnas: {
      id: deshacer("calls", "id"),
      dealId: accion("asignar_llamada_suelta", "crear_deal_desde_suelta", "agendar_llamada", "reagendar_llamada", "deshacer_evento"),
      programId: deshacer("calls", "programId"), setterUserId: fija("Lo pone Calendly al colgar la cita en el deal"),
      closerUserId: accion(
        "completar_agendada", "reasignar_deal", "agendar_llamada", "reagendar_llamada", "asignar_llamada_suelta",
        "crear_deal_desde_suelta", "deshacer_evento",
      ),
      linkCalendly: accion("completar_agendada", "agendar_llamada", "reagendar_llamada"), linkGrain: DIRECTA,
      calendlyHostEmail: deshacer("calls", "calendlyHostEmail"), emailLead: deshacer("calls", "emailLead"),
      fechaAgenda: accion("completar_agendada", "agendar_llamada", "reagendar_llamada"),
      fechaLlamada: accion("marcar_show", "pegar_grain", "corregir_resultado", "mover_etapa"),
      resultado: accion(
        "marcar_show", "pegar_grain", "marcar_fallida", "corregir_resultado", "agendar_llamada", "reagendar_llamada",
        "asignar_llamada_suelta", "mover_etapa", "deshacer_evento",
      ),
      confirmacion: accion("marcar_confirmacion"), confirmacionEn: accion("marcar_confirmacion"),
      fechaSeguimiento: DIRECTA, motivoId: DIRECTA, notas: DIRECTA,
      origen: deshacer("calls", "origen"), huellaFila: deshacer("calls", "huellaFila"), raw: deshacer("calls", "raw"),
      anuladoEn: accion("anular_llamada", "anular_deal", "descartar_llamada_suelta", "deshacer_evento"),
      anuladoPor: accion("anular_llamada", "anular_deal", "descartar_llamada_suelta", "deshacer_evento"),
      motivoAnulacion: accion("anular_llamada", "anular_deal", "descartar_llamada_suelta", "deshacer_evento"), createdAt: deshacer("calls", "createdAt"),
    },
  },
  abonos: {
    filas: "dueno",
    lectura: "deal",
    columnas: {
      id: deshacer("abonos", "id"), dealId: deshacer("abonos", "dealId"), lineaId: accion("registrar_abono", "cambiar_sku"),
      programId: deshacer("abonos", "programId"), fecha: accion("anular_abono", "registrar_abono"),
      monto: accion("anular_abono", "registrar_abono"), moneda: accion("anular_abono", "registrar_abono"), montoCop: accion("anular_abono", "registrar_abono"), plataformaId: DIRECTA,
      enlacePagoId: fija("Ningún pago nuevo lo guarda: solo lo traen los importados"), comprobanteUrl: DIRECTA, comprobanteArchivoId: fija(RAZON.alSubir),
      registradoPorUserId: deshacer("abonos", "registradoPorUserId"), closerId: deshacer("abonos", "closerId"),
      origen: deshacer("abonos", "origen"), referenciaExterna: deshacer("abonos", "referenciaExterna"), nota: DIRECTA,
      anuladoEn: accion("anular_abono", "cambiar_sku", "anular_linea", "deshacer_evento"),
      anuladoPor: accion("anular_abono", "cambiar_sku", "anular_linea", "deshacer_evento"),
      motivoAnulacion: accion("anular_abono", "cambiar_sku", "anular_linea", "deshacer_evento"),
      // eslint-disable-next-line no-restricted-syntax -- clasifica la columna, no la escribe
      huellaMigracion: deshacer("abonos", "huellaMigracion"), createdAt: deshacer("abonos", "createdAt"),
    },
  },
  // Como `abonos`: se lee con las reglas de filas del deal y se escribe por `registrar_devolucion` y `anular_devolucion` (ticket 242).
  devoluciones: {
    filas: "dueno",
    lectura: "deal",
    columnas: {
      id: fija(RAZON.identidad), dealId: fija(RAZON.une), lineaId: accion("registrar_devolucion"), programId: fija(RAZON.une),
      fecha: accion("registrar_devolucion"), monto: accion("registrar_devolucion"), moneda: accion("registrar_devolucion"),
      montoCop: accion("registrar_devolucion"), motivo: accion("registrar_devolucion"), comprobanteUrl: accion("registrar_devolucion"),
      comprobanteArchivoId: fija(RAZON.alSubir), registradoPorUserId: fija(RAZON.autoria),
      anuladoEn: accion("anular_devolucion"), anuladoPor: accion("anular_devolucion"), motivoAnulacion: accion("anular_devolucion"),
      createdAt: fija(RAZON.automatica),
    },
  },
  submissions: {
    filas: "dueno",
    lectura: "persona",
    columnas: {
      id: fija(RAZON.identidad), leadId: accion("separar_contacto"), sourceId: fija(RAZON.deAfuera), token: fija(RAZON.identidad),
      esParcial: fija(RAZON.deAfuera), fechaEnvio: fija(RAZON.deAfuera), utmSource: fija(RAZON.deAfuera), utmMedium: fija(RAZON.deAfuera),
      utmCampaign: fija(RAZON.deAfuera), nombre: fija(RAZON.deAfuera), utmId: fija(RAZON.deAfuera), utmTerm: fija(RAZON.deAfuera),
      utmContent: fija(RAZON.deAfuera), calificacion: fija(RAZON.deAfuera), puntaje: fija(RAZON.deAfuera),
      leadQuality: fija(RAZON.deAfuera), leadValue: fija(RAZON.deAfuera), respuestas: fija(RAZON.deAfuera),
      calendlyInvitadoUuid: fija(RAZON.deAfuera), respuestasUtm: fija(RAZON.deAfuera), createdAt: fija(RAZON.deAfuera),
    },
  },
  leads: {
    filas: "dueno",
    lectura: "persona",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), emailNormalizado: accion("corregir_persona"), nombre: accion("corregir_persona"), telefono: accion("corregir_persona"),
      cedula: DIRECTA, fechaPrimeraAplicacion: fija(RAZON.calculada), fechaUltimaAplicacion: fija(RAZON.calculada),
      numAplicaciones: fija(RAZON.calculada), entrada: fija(RAZON.calculada), calificacion: fija(RAZON.calculada),
      puntaje: fija(RAZON.calculada), leadQuality: fija(RAZON.calculada), leadValue: fija(RAZON.calculada),
      // eslint-disable-next-line no-restricted-syntax -- clasifica la columna, no la escribe
      traidoPorUserId: fija(RAZON.deAfuera),
      createdAt: fija(RAZON.automatica), updatedAt: fija(RAZON.automatica),
    },
  },
  archivos: {
    filas: "programa",
    lectura: "comprobante",
    columnas: {
      id: fija(RAZON.registro), programId: fija(RAZON.registro), ruta: fija(RAZON.registro), tipoMime: fija(RAZON.registro),
      bytes: fija(RAZON.registro), sha256: fija(RAZON.registro), estado: fija(RAZON.registro), subidoPorUserId: fija(RAZON.registro),
      createdAt: fija(RAZON.registro), confirmadoEn: fija(RAZON.registro), driveFileId: fija(RAZON.registro),
      respaldadoEn: fija(RAZON.registro),
    },
  },
  leadAnexos: {
    filas: "programa",
    lectura: "persona",
    columnas: {
      id: fija(RAZON.registro), leadId: fija(RAZON.registro), programId: fija(RAZON.registro), nota: fija(RAZON.registro),
      archivoId: fija(RAZON.alSubir), nombreArchivo: fija(RAZON.alSubir), creadoPor: fija(RAZON.autoria),
      createdAt: fija(RAZON.automatica), anuladoEn: fija(RAZON.registro), anuladoPor: fija(RAZON.autoria),
    },
  },
  dealActividades: {
    filas: "dueno",
    lectura: "deal_operativo",
    columnas: {
      id: deshacer("deal_actividades", "id"), dealId: deshacer("deal_actividades", "dealId"), tipo: DIRECTA, canal: DIRECTA,
      userId: deshacer("deal_actividades", "userId"), fecha: DIRECTA, nota: DIRECTA, proximoContacto: DIRECTA,
      pendientePuesto: deshacer("deal_actividades", "pendientePuesto"), anuladoEn: accion("deshacer_evento"),
      anuladoPor: accion("deshacer_evento"), motivoAnulacion: accion("deshacer_evento"),
    },
  },
  dealEtapaHistorial: {
    filas: "dueno",
    lectura: "deal_operativo",
    columnas: {
      id: fija(RAZON.registro), dealId: fija(RAZON.registro), de: fija(RAZON.registro), a: fija(RAZON.registro),
      pendienteDe: fija(RAZON.registro), pendienteA: fija(RAZON.registro), userId: fija(RAZON.registro), motivoId: fija(RAZON.registro),
      reversionId: fija(RAZON.registro), origen: fija(RAZON.registro), fecha: fija(RAZON.registro),
    },
  },
  dealLineas: {
    filas: "dueno",
    lectura: "deal",
    columnas: {
      id: deshacer("deal_lineas", "id"), dealId: deshacer("deal_lineas", "dealId"), programId: deshacer("deal_lineas", "programId"),
      skuId: accion("cambiar_sku", "asignar_sku", "asignar_llamada_suelta", "registrar_abono"), precioListaUsd: deshacer("deal_lineas", "precioListaUsd"),
      valorVendidoUsd: accion("editar_valor_linea", "asignar_sku", "editar_deal", "mover_etapa", "asignar_llamada_suelta", "registrar_abono"),
      asignadaPor: deshacer("deal_lineas", "asignadaPor"), asignadaEn: deshacer("deal_lineas", "asignadaEn"),
      anuladaEn: accion("anular_linea", "quitar_linea", "cambiar_sku", "deshacer_evento"),
      anuladaPor: accion("anular_linea", "quitar_linea", "cambiar_sku", "deshacer_evento"),
    },
  },
  leadContactos: {
    filas: "dueno",
    lectura: "persona",
    columnas: {
      id: fija(RAZON.identidad), leadId: accion("separar_contacto"), programId: fija(RAZON.une), tipo: fija(RAZON.identidad),
      valor: fija(RAZON.identidad), submissionId: fija(RAZON.une), esPrincipal: accion("separar_contacto", "corregir_persona"),
      confirmado: accion("confirmar_contacto", "separar_contacto", "corregir_persona"), createdAt: fija(RAZON.automatica),
    },
  },
  notificacionesCalendly: {
    filas: "propia",
    lectura: "propia",
    columnas: {
      id: fija(RAZON.registro), userId: fija(RAZON.registro), programId: fija(RAZON.registro), dealId: fija(RAZON.registro),
      callId: fija(RAZON.registro), tipo: fija(RAZON.registro), claveEvento: fija(RAZON.registro), leidaEn: DIRECTA,
      createdAt: fija(RAZON.registro),
    },
  },
  transcripcionesLlamada: {
    filas: "dueno",
    lectura: "llamada_operativa",
    columnas: {
      id: fija(RAZON.identidad), callId: fija(RAZON.deAfuera), linkLeido: fija(RAZON.deAfuera), crudo: fija(RAZON.deAfuera),
      leidoEn: fija(RAZON.deAfuera), error: fija(RAZON.deAfuera), intentos: fija(RAZON.deAfuera), ultimoIntentoEn: fija(RAZON.deAfuera),
      createdAt: fija(RAZON.deAfuera),
    },
  },
  cuotasPactadas: {
    filas: "dueno",
    lectura: "deal",
    columnas: {
      id: SIN_USO, dealId: SIN_USO, numero: SIN_USO, monto: SIN_USO, moneda: SIN_USO, fechaPactada: SIN_USO, abonoId: SIN_USO,
      createdAt: SIN_USO,
    },
  },
  sources: {
    filas: "programa",
    lectura: "gerencia",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), nombre: DIRECTA, tipo: fija(RAZON.identidad), sheetId: accion("editar_fuente"),
      tab: accion("editar_fuente"), rango: accion("editar_fuente"), mapeoColumnas: accion("editar_fuente"),
      tzFechas: fija("Queda fija al crear la fuente: ninguna pantalla la cambia"),
      estado: fija("La marcaba el sync de hojas, ya retirado: nada la cambia"), proveedor: accion("editar_fuente"), secretoWebhook: SECRETA, umbralSinRespuestaHoras: DIRECTA,
      umbralMuertaHoras: DIRECTA, urlPublica: DIRECTA, principal: accion("marcar_fuente_principal"), ultimaSync: fija(RAZON.automatica),
      activo: accion("activar_fuente", "desactivar_fuente"), orden: DIRECTA,
    },
  },
  skus: {
    filas: "programa",
    lectura: "catalogo",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), nombre: DIRECTA, slug: fija(RAZON.identidad), cohortId: fija(RAZON.une),
      codigo: fija(RAZON.identidad), precioListaUsd: DIRECTA, cuentaComoCupo: accion("editar_sku"), predeterminado: accion("editar_sku"),
      pagaComision: accion("editar_sku"), fechaInicioVentas: accion("editar_sku"), fechaCierreVentas: accion("editar_sku"),
      fechaInicioClases: DIRECTA, metaCupos: DIRECTA, activo: accion("desactivar_sku", "reactivar_sku"),
      createdAt: fija(RAZON.automatica), updatedAt: fija(RAZON.automatica),
    },
  },
  programs: {
    filas: "programa",
    lectura: "catalogo",
    columnas: {
      id: fija(RAZON.identidad), slug: fija(RAZON.identidad), nombre: DIRECTA, cortePagoRapidoDias: DIRECTA, webUrl: DIRECTA,
      calendlyUrl: accion("configurar_reparto_de_turnos"), calendlyEventType: accion("configurar_reparto_de_turnos"), calendlyOrgCompartida: accion("configurar_reparto_de_turnos"), muestraMinimaConversion: DIRECTA, exigeCedula: DIRECTA, fluxiRuleKey: DIRECTA,
      diasParaMadurar: DIRECTA, plantillaLead: accion("editar_plantilla_del_lead"), diasSinActividad: DIRECTA,
      activo: accion("activar_programa", "desactivar_programa"), metaLeadsDia: DIRECTA,
    },
  },
  enlacesPago: {
    filas: "programa",
    lectura: "catalogo",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), plataformaId: accion("crear_enlace_de_pago"), nombre: DIRECTA,
      monto: accion("crear_enlace_de_pago"), moneda: accion("crear_enlace_de_pago"),
      url: accion("crear_enlace_de_pago", "reemplazar_enlace_de_pago"), vigente: accion("reemplazar_enlace_de_pago"),
      reemplazaA: fija(RAZON.identidad), skuId: accion("asignar_sku_de_enlace_de_pago"), activo: accion("desactivar_enlace_de_pago"),
      createdAt: fija(RAZON.automatica),
    },
  },
  integraciones: {
    filas: "programa",
    lectura: "gerencia",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), tipo: fija(RAZON.identidad), secretos: SECRETA,
      config: fija("La escriben conectar una integración y configurar la API de conversiones: llevan secretos y se quedan en la app"),
      probadaEn: fija(RAZON.automatica), actualizadaPorUserId: fija(RAZON.autoria), createdAt: fija(RAZON.automatica),
      updatedAt: fija(RAZON.automatica),
    },
  },
  pushes: {
    filas: "programa",
    lectura: "gerencia",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), nombre: porHacer(547), activo: porHacer(547), momento: porHacer(547),
      minutos: porHacer(547), dias: porHacer(547), hora: porHacer(547), diasSemanaCita: porHacer(547), confirmacion: porHacer(547),
      resultados: porHacer(547), frenoHoras: porHacer(547), createdAt: fija(RAZON.automatica),
    },
  },
  pushPlantillas: {
    filas: "programa",
    lectura: "gerencia",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), pushId: fija(RAZON.une), version: fija(RAZON.identidad),
      cuerpo: porHacer(547), archivoId: porHacer(547), botones: porHacer(547), wabaId: fija(RAZON.deAfuera),
      nombreMeta: fija(RAZON.identidad), plantillaMetaId: fija(RAZON.deAfuera), estado: fija(RAZON.deAfuera),
      motivo: fija(RAZON.deAfuera), categoria: fija(RAZON.deAfuera), consultadaEn: fija(RAZON.automatica),
      vigente: fija(RAZON.calculada), aprobadaEn: fija(RAZON.automatica), createdAt: fija(RAZON.automatica),
    },
  },
  objetivos: {
    filas: "programa",
    lectura: "pauta",
    columnas: {
      id: fija(RAZON.identidad), cohortId: fija(RAZON.une), area: accion("guardar_objetivo"), metrica: accion("guardar_objetivo"),
      meta: DIRECTA, aceptable: DIRECTA, moneda: accion("guardar_objetivo"),
      activo: fija("Siempre está activo: quitar_objetivo borra la fila"), createdAt: fija(RAZON.automatica),
    },
  },
  planInversion: {
    filas: "programa",
    lectura: "pauta",
    columnas: {
      id: fija(RAZON.identidad), cuentaId: accion("guardar_tramo_de_plan"), programId: fija(RAZON.une),
      desde: accion("guardar_tramo_de_plan"), hasta: accion("guardar_tramo_de_plan"), montoDiario: accion("guardar_tramo_de_plan"),
      moneda: accion("guardar_tramo_de_plan"), activo: accion("desactivar_tramo_de_plan"), createdAt: fija(RAZON.automatica),
    },
  },
  recursos: {
    filas: "programa",
    lectura: "recurso",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), titulo: accion("crear_recurso"), url: accion("reemplazar_recurso"),
      vigente: accion("reemplazar_recurso"), reemplazaA: fija(RAZON.identidad), activo: accion("desactivar_recurso", "borrar_recurso"), createdAt: fija(RAZON.automatica),
    },
  },
  reportesWhatsapp: {
    filas: "programa",
    lectura: "gerencia",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), activo: DIRECTA, horas: DIRECTA, horaCierre: DIRECTA, metricas: DIRECTA,
      destino: accion("guardar_reporte"), createdAt: fija(RAZON.automatica),
    },
  },
  // Cada closer lee solo sus reglas y quien administra, todas: pauta no ve ninguna (ADR 0165).
  reglasComision: {
    filas: "propia",
    lectura: "propia",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), userId: fija(RAZON.une), vigenteDesde: accion("fijar_comision_de_closer"),
      porcentaje: accion("fijar_comision_de_closer"), fijoMensual: accion("fijar_comision_de_closer"), fijoMoneda: accion("fijar_comision_de_closer"),
      creadoPor: fija(RAZON.autoria), createdAt: fija(RAZON.automatica),
    },
  },
  umbralesAlerta: {
    filas: "programa",
    lectura: "pauta",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), metrica: accion("guardar_umbral"), aceptable: DIRECTA, diasSeguidos: DIRECTA,
      activo: DIRECTA, createdAt: fija(RAZON.automatica),
    },
  },
  cohorts: {
    filas: "programa",
    lectura: "catalogo",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), codigo: accion("crear_sku"), fechaInicioVentas: accion("editar_sku"),
      fechaCierreVentas: accion("editar_sku"), notas: DIRECTA,
    },
  },
  motivos: {
    filas: "global",
    lectura: "catalogo",
    columnas: {
      id: fija(RAZON.identidad), nombre: DIRECTA, tipo: accion("agregar_valor_de_catalogo"), pideTexto: DIRECTA, activo: DIRECTA,
      createdAt: fija(RAZON.automatica),
    },
  },
  cierresDeVentasWhatsapp: {
    filas: "programa",
    lectura: "gerencia",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.une), activo: DIRECTA, destino: accion("guardar_cierre_de_ventas"), createdAt: fija(RAZON.automatica),
    },
  },
  plataformasPago: {
    filas: "global",
    lectura: "plataforma",
    columnas: {
      id: fija(RAZON.identidad), nombre: DIRECTA, activo: DIRECTA, createdAt: fija(RAZON.automatica),
    },
  },
  plataformasPrograma: {
    filas: "programa",
    lectura: "catalogo",
    columnas: {
      id: fija(RAZON.identidad), plataformaId: accion("vincular_plataforma", "desvincular_plataforma"),
      programId: accion("vincular_plataforma", "desvincular_plataforma"), createdAt: fija(RAZON.automatica),
    },
  },
  tiposPieza: {
    filas: "global",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), nombre: DIRECTA, parteUtm: porHacer(548), clase: porHacer(548), activo: DIRECTA,
      createdAt: fija(RAZON.automatica),
    },
  },
  eventosMeta: {
    filas: "developer",
    lectura: "developer",
    columnas: {
      id: fija(RAZON.registro), programId: fija(RAZON.registro), dealId: fija(RAZON.registro), evento: fija(RAZON.registro),
      estado: fija(RAZON.registro), razon: fija(RAZON.registro), eventId: fija(RAZON.registro), eventTime: fija(RAZON.registro),
      valor: fija(RAZON.registro), moneda: fija(RAZON.registro), intentos: fija(RAZON.registro), proximoIntentoEn: fija(RAZON.registro),
      ultimoError: fija(RAZON.registro), enviadoEn: fija(RAZON.registro), llevoFbc: fija(RAZON.registro), createdAt: fija(RAZON.registro),
      updatedAt: fija(RAZON.registro),
    },
  },
  gastoPauta: {
    filas: "programa",
    lectura: "pauta",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.deAfuera), fecha: fija(RAZON.deAfuera), monto: fija(RAZON.deAfuera),
      moneda: fija(RAZON.deAfuera), agendasMeta: fija(RAZON.deAfuera), registrosMeta: fija(RAZON.deAfuera),
      impresiones: fija(RAZON.deAfuera), alcance: fija(RAZON.deAfuera), clicsEnlace: fija(RAZON.deAfuera),
      vistasLanding: fija(RAZON.deAfuera), origen: fija(RAZON.identidad), pautaObjetoId: fija(RAZON.deAfuera), area: fija(RAZON.deAfuera),
      createdAt: fija(RAZON.deAfuera), actualizadoEn: fija(RAZON.deAfuera),
    },
  },
  pautaObjetos: {
    filas: "programa",
    lectura: "pauta",
    columnas: {
      id: fija(RAZON.identidad), cuentaId: fija(RAZON.deAfuera), programId: fija(RAZON.deAfuera), idMeta: fija(RAZON.identidad),
      nivel: fija(RAZON.deAfuera), padreIdMeta: fija(RAZON.deAfuera), nombre: fija(RAZON.deAfuera), estado: fija(RAZON.deAfuera),
      objetivo: fija(RAZON.deAfuera), proposito: DIRECTA, eventoOptimizacion: fija(RAZON.deAfuera), formato: fija(RAZON.deAfuera),
      urlTags: fija(RAZON.deAfuera), actualizadoEn: fija(RAZON.deAfuera),
    },
  },
  proyeccionesRoas: {
    filas: "programa",
    lectura: "pauta",
    columnas: {
      id: fija(RAZON.identidad), programId: fija(RAZON.calculada), dia: fija(RAZON.calculada), desde: fija(RAZON.calculada),
      hasta: fija(RAZON.calculada), gastoUsd: fija(RAZON.calculada), vendidoUsd: fija(RAZON.calculada), roasAHoy: fija(RAZON.calculada),
      roasProyectado: fija(RAZON.calculada), motivo: fija(RAZON.calculada), citasPendientes: fija(RAZON.calculada),
      ultimaCitaEn: fija(RAZON.calculada), supuestos: fija(RAZON.calculada), creadaEn: fija(RAZON.calculada),
    },
  },
  cuentasPublicitarias: {
    filas: "programa",
    lectura: "pauta",
    columnas: {
      id: fija(RAZON.identidad), idMeta: fija(RAZON.identidad), programId: accion("vincular_cuenta_meta"), nombre: fija(RAZON.deAfuera),
      moneda: fija(RAZON.deAfuera), zonaHoraria: fija(RAZON.deAfuera), activo: accion("activar_cuenta_meta", "desactivar_cuenta_meta"), sincronizadaOkEn: fija(RAZON.deAfuera),
      errorDeSincronizacionEn: fija(RAZON.deAfuera), errorDeSincronizacion: fija(RAZON.deAfuera), createdAt: fija(RAZON.deAfuera),
    },
  },
  fotosPauta: {
    filas: "programa",
    lectura: "pauta",
    columnas: {
      id: fija(RAZON.identidad), tomadaEn: fija(RAZON.deAfuera), fecha: fija(RAZON.deAfuera), programId: fija(RAZON.deAfuera),
      campanaId: fija(RAZON.deAfuera), gasto: fija(RAZON.deAfuera), moneda: fija(RAZON.deAfuera), agendasMeta: fija(RAZON.deAfuera),
      registrosMeta: fija(RAZON.deAfuera),
    },
  },
  pautaSincronizaciones: {
    filas: "developer",
    lectura: "developer",
    columnas: {
      id: fija(RAZON.registro), inicio: fija(RAZON.registro), fin: fija(RAZON.registro), estado: fija(RAZON.registro),
      disparadaPor: fija(RAZON.registro), desde: fija(RAZON.registro), hasta: fija(RAZON.registro), filas: fija(RAZON.registro),
      error: fija(RAZON.registro),
    },
  },
  cuadresPauta: {
    filas: "programa",
    lectura: "pauta",
    columnas: {
      id: fija(RAZON.identidad), cuentaId: fija(RAZON.calculada), fecha: fija(RAZON.calculada), gastoMeta: fija(RAZON.calculada),
      gastoCrm: fija(RAZON.calculada), revisadoEn: fija(RAZON.calculada),
    },
  },
  tasasCambio: {
    filas: "global",
    lectura: "pauta",
    columnas: {
      id: fija(RAZON.identidad), vigenteDesde: fija(RAZON.deAfuera), vigenteHasta: fija(RAZON.deAfuera),
      pesosPorDolar: fija(RAZON.deAfuera), fuente: fija(RAZON.deAfuera), leidaEn: fija(RAZON.deAfuera),
    },
  },
  // eslint-disable-next-line no-restricted-syntax -- clasifica la columna, no la escribe
  miembrosPrograma: {
    filas: "programa",
    lectura: "gerencia",
    columnas: {
      id: fija(RAZON.identidad), userId: fija(RAZON.une), programId: fija(RAZON.une), activo: fija(RAZON.acceso),
      calendlyEmail: accion("asignar_cuenta_de_calendly"),
      calendlyEventType: accion("asignar_evento_de_calendly", "asignar_cuenta_de_calendly"), setterPorDefecto: accion("marcar_setter_por_defecto"),
      createdAt: fija(RAZON.automatica),
    },
  },
  users: {
    filas: "equipo",
    lectura: "equipo",
    columnas: {
      id: fija(RAZON.identidad), email: fija(RAZON.acceso), nombre: fija(RAZON.acceso), rol: fija(RAZON.acceso),
      closerId: fija(RAZON.une), operaComoCloser: fija(RAZON.acceso), soloLectura: fija(RAZON.acceso), activo: fija(RAZON.acceso), createdAt: fija(RAZON.automatica),
    },
  },
  miembrosProgramaCalendlyExtra: {
    filas: "programa",
    lectura: "gerencia",
    columnas: {
      id: fija(RAZON.identidad), membresiaId: fija(RAZON.une), programId: fija(RAZON.une), email: accion("cambiar_cuenta_adicional_de_calendly"),
      createdAt: fija(RAZON.automatica),
    },
  },
  usuariosWhatsapp: {
    filas: "equipo",
    lectura: "equipo",
    columnas: {
      id: fija(RAZON.identidad), userId: fija(RAZON.une), telefono: fija(RAZON.acceso), createdAt: fija(RAZON.automatica),
    },
  },
  usuariosProgramasAlcance: {
    filas: "equipo",
    lectura: "equipo",
    columnas: {
      userId: fija(RAZON.acceso), programId: fija(RAZON.acceso), createdAt: fija(RAZON.automatica),
    },
  },
  piezas: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), programId: porHacer(548), creadorId: porHacer(548), tipoId: porHacer(548), nombre: DIRECTA,
      red: porHacer(548), cta: DIRECTA, fechaPublicacion: DIRECTA, espacioId: porHacer(548), permanente: porHacer(548), codigo: fija(RAZON.identidad),
      publicadaEn: porHacer(548), creadaPor: fija(RAZON.autoria), anuladoEn: porHacer(548), anuladoPor: porHacer(548),
      motivoAnulacion: porHacer(548), createdAt: fija(RAZON.automatica),
      guionId: porHacer(548), crudoUrl: DIRECTA, crudoVideoId: DIRECTA, crudoVideoNombre: DIRECTA, crudoDesdeSeg: DIRECTA, crudoHastaSeg: DIRECTA,
      editorId: porHacer(548), enviadaEn: porHacer(548), enviadaPor: fija(RAZON.autoria), editadoUrl: porHacer(548), editadaEn: porHacer(548),
      editadaPor: fija(RAZON.autoria), aprobadaEn: porHacer(548), aprobadaPor: fija(RAZON.autoria), copy: DIRECTA,
      ordenEnCola: porHacer(548), notaDeCorreccion: porHacer(548),
    },
  },
  piezaRedes: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), piezaId: fija(RAZON.une), red: DIRECTA, publicadaUrl: DIRECTA, createdAt: fija(RAZON.automatica),
    },
  },
  creadores: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), nombre: DIRECTA, slug: fija(RAZON.identidad), cuentas: DIRECTA, programId: porHacer(548),
      encargadoId: porHacer(548), activo: DIRECTA, createdAt: fija(RAZON.automatica),
    },
  },
  changeLog: {
    filas: "dueno",
    lectura: "change_log",
    columnas: {
      id: fija(RAZON.registro), tabla: fija(RAZON.registro), registroId: fija(RAZON.registro), etiqueta: fija(RAZON.registro),
      campo: fija(RAZON.registro), valorAnterior: fija(RAZON.registro), valorNuevo: fija(RAZON.registro),
      detectadoEn: fija(RAZON.registro), origen: fija(RAZON.registro), userId: fija(RAZON.registro), reversionId: fija(RAZON.registro),
      operacionId: fija(RAZON.registro),
    },
  },
  reversiones: {
    filas: "dueno",
    lectura: "deal_operativo",
    columnas: {
      id: fija(RAZON.registro), dealId: fija(RAZON.registro), eventoTipo: fija(RAZON.registro), eventoId: fija(RAZON.registro),
      motivo: fija(RAZON.registro), userId: fija(RAZON.registro), fecha: fija(RAZON.registro),
    },
  },
  mcpLlamadas: {
    filas: "developer",
    lectura: "developer",
    columnas: {
      id: fija(RAZON.registro), tokenId: fija(RAZON.registro), userId: fija(RAZON.registro), userIdVista: fija(RAZON.registro),
      herramienta: fija(RAZON.registro), programId: fija(RAZON.registro), resultado: fija(RAZON.registro),
      codigoError: fija(RAZON.registro), duracionMs: fija(RAZON.registro), bytesRespuesta: fija(RAZON.registro),
      consultas: fija(RAZON.registro), cliente: fija(RAZON.registro), creadoEn: fija(RAZON.registro),
    },
  },
  mcpVistasPrevias: {
    filas: "developer",
    lectura: "developer",
    columnas: {
      id: fija(RAZON.registro), tokenId: fija(RAZON.registro), userId: fija(RAZON.registro), programId: fija(RAZON.registro),
      accion: fija(RAZON.registro), argumentos: fija(RAZON.registro), huellas: fija(RAZON.registro), vistaPrevia: fija(RAZON.registro),
      creadoEn: fija(RAZON.registro), venceEn: fija(RAZON.registro), confirmadaEn: fija(RAZON.registro), resultado: fija(RAZON.registro),
    },
  },
  rarezasMigracion: {
    filas: "developer",
    lectura: "developer",
    columnas: {
      id: fija(RAZON.registro), programId: fija(RAZON.registro), huella: fija(RAZON.registro), tipo: fija(RAZON.registro),
      detalle: fija(RAZON.registro), leadId: fija(RAZON.registro), dealId: fija(RAZON.registro), abonoId: fija(RAZON.registro),
      callId: fija(RAZON.registro), createdAt: fija(RAZON.registro),
    },
  },
  entregasWebhook: {
    filas: "programa",
    lectura: "salud",
    columnas: {
      id: fija(RAZON.registro), programId: fija(RAZON.registro), sourceId: fija(RAZON.registro), sobreId: fija(RAZON.registro),
      leadId: fija(RAZON.registro), codigoHttp: fija(RAZON.registro), motivo: fija(RAZON.registro), recibidoEn: fija(RAZON.registro),
    },
  },
  sobresCrudos: {
    filas: "programa",
    lectura: "salud",
    columnas: {
      id: fija(RAZON.identidad), sourceId: fija(RAZON.deAfuera), programId: fija(RAZON.deAfuera), origen: fija(RAZON.identidad),
      cuerpo: fija(RAZON.deAfuera), eventoId: fija(RAZON.deAfuera), prueba: fija(RAZON.deAfuera), resumenPendienteDe: fija(RAZON.deAfuera), error: fija(RAZON.deAfuera), recibidoEn: fija(RAZON.deAfuera), reprocesadoEn: accion("reprocesar_envio"),
    },
  },
  avisosPendientesCloserEnvios: {
    filas: "developer",
    lectura: "developer",
    columnas: {
      id: fija(RAZON.registro), userId: fija(RAZON.registro), dia: fija(RAZON.registro), ventana: fija(RAZON.registro),
      telefono: fija(RAZON.registro), enviadoEn: fija(RAZON.registro),
    },
  },
  trasladoCockpit: {
    filas: "developer",
    lectura: "developer",
    columnas: {
      id: fija(RAZON.identidad), tabla: fija(RAZON.identidad), filaId: fija(RAZON.une), refCockpit: fija(RAZON.identidad),
      createdAt: fija(RAZON.identidad),
    },
  },
  avisosEstudianteNuevo: {
    filas: "developer",
    lectura: "developer",
    columnas: {
      id: fija(RAZON.registro), programId: fija(RAZON.registro), dealId: fija(RAZON.registro), creadoEn: fija(RAZON.registro),
    },
  },
  avisosEstudianteNuevoEnvios: {
    filas: "developer",
    lectura: "developer",
    columnas: {
      id: fija(RAZON.registro), avisoId: fija(RAZON.registro), telefono: fija(RAZON.registro), enviadoEn: fija(RAZON.registro),
    },
  },
  mcpTokens: {
    filas: "developer",
    lectura: "nadie",
    columnas: {
      id: fija(RAZON.credencial), userId: fija(RAZON.credencial), nombre: fija(RAZON.credencial), hash: SECRETA,
      scope: fija(RAZON.credencial), tipo: fija(RAZON.credencial), creadoEn: fija(RAZON.credencial), ultimoUsoEn: fija(RAZON.credencial),
      revocadoEn: fija(RAZON.credencial), revocadoPorUserId: fija(RAZON.credencial), venceEn: fija(RAZON.credencial),
      clientId: fija(RAZON.credencial), resource: fija(RAZON.credencial), refreshHash: SECRETA, refreshVenceEn: fija(RAZON.credencial),
      rotadoEn: fija(RAZON.credencial), codigoId: fija(RAZON.credencial),
    },
  },
  oauthCodigos: {
    filas: "developer",
    lectura: "nadie",
    columnas: {
      id: fija(RAZON.credencial), hash: SECRETA, userId: fija(RAZON.credencial), clientId: fija(RAZON.credencial),
      redirectUri: fija(RAZON.credencial), codeChallenge: SECRETA, scope: fija(RAZON.credencial), resource: fija(RAZON.credencial),
      venceEn: fija(RAZON.credencial), usadoEn: fija(RAZON.credencial), creadoEn: fija(RAZON.credencial),
    },
  },
  oauthClientes: {
    filas: "developer",
    lectura: "nadie",
    columnas: {
      id: fija(RAZON.credencial), clientId: fija(RAZON.credencial), nombre: fija(RAZON.credencial), redirectUris: fija(RAZON.credencial),
      obtenidoEn: fija(RAZON.credencial), bloqueadoEn: fija(RAZON.credencial),
    },
  },
  oauthRefrescosRotados: {
    filas: "developer",
    lectura: "nadie",
    columnas: {
      hash: SECRETA, tokenId: fija(RAZON.credencial), rotadoEn: fija(RAZON.credencial), venceEn: fija(RAZON.credencial),
    },
  },
  candidatos: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: SIN_USO, creadorId: SIN_USO, tematicaId: SIN_USO, externalId: SIN_USO, titulo: SIN_USO, guion: SIN_USO, idioma: SIN_USO,
      miniaturaUrl: SIN_USO, referente: SIN_USO, urlReferente: SIN_USO, vistas: SIN_USO, meGusta: SIN_USO, seguidores: SIN_USO,
      engagement: SIN_USO, heatScore: SIN_USO, prescoreMetrico: SIN_USO, relevanciaScore: SIN_USO, relevanciaRazon: SIN_USO,
      viralPorTamano: SIN_USO, calificacion: SIN_USO, estado: SIN_USO, calificadoEn: SIN_USO, notasEquipo: SIN_USO, huellaGuion: SIN_USO,
      duracionSeg: SIN_USO, coberturaSeg: SIN_USO, origen: SIN_USO, fuenteTranscript: SIN_USO, publicadoEn: SIN_USO,
      corridaExterna: SIN_USO, createdAt: SIN_USO,
    },
  },
  calificaciones: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: SIN_USO, creadorId: SIN_USO, tematicaId: SIN_USO, externalId: SIN_USO, titulo: SIN_USO, guion: SIN_USO, resultado: SIN_USO,
      calificacion: SIN_USO, referente: SIN_USO, urlReferente: SIN_USO, idioma: SIN_USO, vistas: SIN_USO, meGusta: SIN_USO,
      seguidores: SIN_USO, engagement: SIN_USO, heatScore: SIN_USO, relevanciaScore: SIN_USO, relevanciaRazon: SIN_USO,
      viralPorTamano: SIN_USO, notasEquipo: SIN_USO, calificadaEn: SIN_USO, createdAt: SIN_USO,
    },
  },
  transcripciones: {
    filas: "global",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), red: fija(RAZON.identidad), externalId: fija(RAZON.identidad), url: fija(RAZON.identidad),
      estado: porHacer(548), guion: fija(RAZON.deAfuera), idioma: fija(RAZON.deAfuera), sinTraducir: fija(RAZON.registro),
      error: fija(RAZON.registro),
      origen: fija(RAZON.identidad), modo: fija(RAZON.registro), coberturaSeg: fija(RAZON.deAfuera), duracionSeg: SIN_USO,
      tandaId: fija(RAZON.une), createdAt: fija(RAZON.automatica), reclamadaEn: fija(RAZON.automatica), intentos: fija(RAZON.registro),
      trabajoExterno: fija(RAZON.deAfuera), procesadaEn: fija(RAZON.automatica),
    },
  },
  descartes: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: SIN_USO, tematicaId: SIN_USO, externalId: SIN_USO, titulo: SIN_USO, guion: SIN_USO, referente: SIN_USO, urlReferente: SIN_USO,
      relevanciaScore: SIN_USO, relevanciaRazon: SIN_USO, miniaturaUrl: SIN_USO, veredicto: SIN_USO, origen: SIN_USO, createdAt: SIN_USO,
    },
  },
  tematicas: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: SIN_USO, creadorId: SIN_USO, nombre: SIN_USO, descripcion: SIN_USO, criteriosRelevancia: SIN_USO, criteriosAprendidos: SIN_USO,
      advertenciaCriterios: SIN_USO, redes: SIN_USO, metaEntrega: SIN_USO, perfilLimpieza: SIN_USO, activo: SIN_USO, createdAt: SIN_USO,
      updatedAt: SIN_USO,
    },
  },
  videosReferentes: {
    filas: "global",
    lectura: "contenido",
    columnas: {
      id: SIN_USO, red: SIN_USO, externalId: SIN_USO, titulo: SIN_USO, referente: SIN_USO, miniaturaUrl: SIN_USO, vistas: SIN_USO,
      meGusta: SIN_USO, seguidores: SIN_USO, duracionSeg: SIN_USO, fuente: SIN_USO, traidoEn: SIN_USO,
    },
  },
  // Solo le sirve a la cola que las compra.
  comprasDeFicha: {
    filas: "global",
    lectura: "nadie",
    columnas: {
      id: fija(RAZON.identidad), red: fija(RAZON.identidad), externalId: fija(RAZON.identidad), reclamadaEn: fija(RAZON.automatica), intentos: fija(RAZON.registro),
    },
  },
  referentesSugeridos: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: SIN_USO, handle: SIN_USO, red: SIN_USO, afinidad: SIN_USO, razon: SIN_USO, seguidores: SIN_USO, bio: SIN_USO, url: SIN_USO,
      semillas: SIN_USO, estado: SIN_USO, createdAt: SIN_USO,
    },
  },
  parrillaEspacios: {
    filas: "programa",
    lectura: "contenido",
    columnas: { id: fija(RAZON.identidad), creadorId: fija(RAZON.une), createdAt: fija(RAZON.automatica) },
  },
  parrillaNormas: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), creadorId: porHacer(548), desde: porHacer(548), hasta: porHacer(548), creadaPor: fija(RAZON.autoria),
      createdAt: fija(RAZON.automatica),
    },
  },
  parrillaNormaEspacios: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), creadorId: fija(RAZON.une), normaId: fija(RAZON.une), espacioId: fija(RAZON.une), nombre: porHacer(548),
      hora: porHacer(548),
    },
  },
  parrillaNormaTipos: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), creadorId: fija(RAZON.une), normaId: fija(RAZON.une), espacioId: fija(RAZON.une),
      diaSemana: porHacer(548), tipoId: porHacer(548),
    },
  },
  parrillaCambiosDeUnDia: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), creadorId: fija(RAZON.une), espacioId: fija(RAZON.une), fecha: porHacer(548), nombre: porHacer(548),
      hora: porHacer(548), tipoId: porHacer(548), creadoPor: fija(RAZON.autoria), createdAt: fija(RAZON.automatica),
    },
  },
  parrillaReglas: {
    filas: "global",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), diasParaElCrudo: porHacer(548), diasParaPublicar: porHacer(548), siFaltaTipo: porHacer(548),
    },
  },
  grabaciones: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), creadorId: porHacer(548), fecha: porHacer(548), audiovisualId: porHacer(548), creadaPor: fija(RAZON.autoria),
      anuladoEn: porHacer(548), anuladoPor: fija(RAZON.autoria), motivoAnulacion: porHacer(548), createdAt: fija(RAZON.automatica),
    },
  },
  crudos: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), grabacionId: porHacer(548), url: porHacer(548), subidoPor: fija(RAZON.autoria), createdAt: fija(RAZON.automatica),
    },
  },
  // Las dos traen lo que se habló con la cámara prendida, también lo que no era para grabar: nadie las lee por SQL.
  crucesDeCrudo: {
    filas: "programa",
    lectura: "nadie",
    columnas: {
      id: fija(RAZON.identidad), crudoId: fija(RAZON.une), url: fija(RAZON.identidad), pedidoPor: fija(RAZON.autoria), pedidoEn: fija(RAZON.automatica),
      estado: fija(RAZON.calculada), motivo: fija(RAZON.calculada), reclamadoEn: fija(RAZON.automatica), intentos: fija(RAZON.registro),
      archivos: fija(RAZON.deAfuera), propuesta: fija(RAZON.calculada), terminadoEn: fija(RAZON.automatica),
    },
  },
  tramosOidos: {
    filas: "global",
    lectura: "nadie",
    columnas: {
      id: fija(RAZON.identidad), huella: fija(RAZON.identidad), desdeSeg: fija(RAZON.identidad), palabras: fija(RAZON.deAfuera), huecosPorOir: fija(RAZON.calculada),
      huecos: fija(RAZON.calculada),
      servicio: fija(RAZON.registro), costoUsd: fija(RAZON.deAfuera), createdAt: fija(RAZON.automatica),
    },
  },
  guiones: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), creadorId: fija(RAZON.une), titulo: porHacer(548), texto: porHacer(548), origen: porHacer(548),
      videoRed: fija(RAZON.identidad), videoExternalId: fija(RAZON.identidad), videoUrl: fija(RAZON.identidad), grabacionId: porHacer(548), motivoNoGrabado: SIN_USO,
      volverAProponer: SIN_USO, clase: porHacer(548), puesto: porHacer(548), notasDelCrudo: porHacer(548),
      creadoPor: fija(RAZON.autoria), createdAt: fija(RAZON.automatica),
    },
  },
  capacidadesDeEdicion: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), editorId: porHacer(548), creadorId: porHacer(548), videosPorDia: porHacer(548), diasQueEdita: porHacer(548),
      rigeDesde: porHacer(548), creadaPor: fija(RAZON.autoria), createdAt: fija(RAZON.automatica),
    },
  },
  guionesLimpios: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: SIN_USO, red: SIN_USO, externalId: SIN_USO, creadorId: SIN_USO, texto: SIN_USO, modelo: SIN_USO,
      criteriosHash: SIN_USO,
      updatedAt: SIN_USO,
    },
  },
  referentes: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: SIN_USO, handle: SIN_USO, red: SIN_USO, notas: SIN_USO, activo: SIN_USO, createdAt: SIN_USO, updatedAt: SIN_USO,
    },
  },
  colecciones: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), creadorId: porHacer(548), nombre: porHacer(548), activo: porHacer(548), createdAt: fija(RAZON.automatica), updatedAt: fija(RAZON.automatica),
    },
  },
  coleccionesVideos: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      coleccionId: fija(RAZON.une), red: fija(RAZON.identidad), externalId: fija(RAZON.identidad), url: porHacer(548), agregadoEn: fija(RAZON.automatica),
    },
  },
  videosGrabados: {
    filas: "global",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), red: fija(RAZON.identidad), externalId: fija(RAZON.identidad), url: SIN_USO, grabadoEn: SIN_USO,
    },
  },
  tandas: {
    filas: "global",
    lectura: "contenido",
    columnas: {
      id: fija(RAZON.identidad), titulo: porHacer(548), creadaPor: fija(RAZON.autoria), createdAt: fija(RAZON.automatica),
    },
  },
  referentesSugeridosTematicas: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      sugeridoId: SIN_USO, tematicaId: SIN_USO,
    },
  },
  referentesTematicas: {
    filas: "programa",
    lectura: "contenido",
    columnas: {
      referenteId: SIN_USO, tematicaId: SIN_USO,
    },
  },
} satisfies Clasificacion;

type ClaveCompartida = {
  [K in keyof typeof COLUMNAS]: (typeof COLUMNAS)[K]["lectura"] extends LecturaCompartida ? K : never;
}[keyof typeof COLUMNAS];

const TODOS = "todos" satisfies Audiencia;
const EQUIPO = "equipo" satisfies Audiencia;
const PROGRAMA = "programa" satisfies Audiencia;
const COMISION = "comision" satisfies Audiencia;
const FICHA = "ficha" satisfies Audiencia;
const COMPROBANTE = "comprobante" satisfies Audiencia;
const CARTERA = "cartera" satisfies Audiencia;
const OPERACION = "operacion" satisfies Audiencia;
const DEVELOPER = "developer" satisfies Audiencia;

/**
 * Quién lee cada columna de las tablas compartidas, por tipo: una columna o una tabla compartida nueva no compila sin su
 * audiencia. Lo que pauta no ve sigue su proyección de listas (ADR 0138: persona y etapa, sin closer ni lo que escribió el
 * equipo); lo que solo muestra la ficha del programa (cupos, Calendly, plantillas, umbrales) no lo ven closer, customer
 * success ni media, y la comisión tampoco pauta. La cédula solo la ven quienes abren la ficha del lead y `veCedula`. Lo que el closer usa al trabajar queda a la vista: el selector de SKU (nombre, código, precio),
 * los enlaces de pago que envía, Recursos y los motivos que elige.
 */
const AUDIENCIA: {
  [T in ClaveCompartida]: { [C in keyof TablasDelEsquema[T]["$inferSelect"] & string]: Audiencia };
} = {
  deals: {
    id: TODOS, leadId: TODOS, programId: TODOS, cohortId: TODOS, ownerUserId: CARTERA, ventaDirectaEn: TODOS,
    ownerNovedadEn: TODOS, handoffEn: TODOS, etapa: TODOS, pendiente: TODOS, acuerdoPago: EQUIPO, fechaLimitePago: TODOS,
    fechaSeguimiento: TODOS, motivoId: TODOS, submissionOrigenId: TODOS, onboardedAt: TODOS, valorVendidoUsd: TODOS,
    cortesia: TODOS, creadoPor: EQUIPO, anuladoEn: TODOS, anuladoPor: EQUIPO, motivoAnulacion: EQUIPO,
    // eslint-disable-next-line no-restricted-syntax -- clasifica la columna, no la escribe
    huellaMigracion: TODOS,
    createdAt: TODOS, updatedAt: TODOS,
  },
  calls: {
    id: TODOS, dealId: TODOS, programId: TODOS, closerUserId: EQUIPO, setterUserId: EQUIPO, linkCalendly: EQUIPO,
    linkGrain: EQUIPO, calendlyHostEmail: EQUIPO, emailLead: TODOS, fechaAgenda: TODOS, fechaLlamada: TODOS, resultado: TODOS,
    confirmacion: TODOS, confirmacionEn: TODOS, fechaSeguimiento: TODOS, motivoId: TODOS, notas: EQUIPO, origen: TODOS,
    huellaFila: TODOS, raw: OPERACION, anuladoEn: TODOS, anuladoPor: EQUIPO, motivoAnulacion: EQUIPO, createdAt: TODOS,
  },
  abonos: {
    id: TODOS, dealId: TODOS, lineaId: TODOS, programId: TODOS, fecha: TODOS, monto: TODOS, moneda: TODOS, montoCop: TODOS, plataformaId: TODOS,
    enlacePagoId: TODOS, comprobanteUrl: COMPROBANTE, comprobanteArchivoId: COMPROBANTE, registradoPorUserId: EQUIPO, closerId: EQUIPO,
    origen: TODOS, referenciaExterna: TODOS, nota: CARTERA, anuladoEn: TODOS, anuladoPor: EQUIPO, motivoAnulacion: EQUIPO,
    // eslint-disable-next-line no-restricted-syntax -- clasifica la columna, no la escribe
    huellaMigracion: TODOS,
    createdAt: TODOS,
  },
  devoluciones: {
    id: TODOS, dealId: TODOS, lineaId: TODOS, programId: TODOS, fecha: TODOS, monto: TODOS, moneda: TODOS, montoCop: TODOS,
    motivo: EQUIPO, comprobanteUrl: COMPROBANTE, comprobanteArchivoId: COMPROBANTE, registradoPorUserId: EQUIPO,
    anuladoEn: TODOS, anuladoPor: EQUIPO, motivoAnulacion: EQUIPO, createdAt: TODOS,
  },
  submissions: {
    id: TODOS, leadId: TODOS, sourceId: TODOS, token: TODOS, esParcial: TODOS, fechaEnvio: TODOS, utmSource: TODOS,
    utmMedium: TODOS, utmCampaign: TODOS, nombre: TODOS, utmId: TODOS, utmTerm: TODOS, utmContent: TODOS, calificacion: TODOS,
    puntaje: TODOS, leadQuality: TODOS, leadValue: TODOS, respuestas: TODOS, calendlyInvitadoUuid: TODOS, respuestasUtm: TODOS,
    createdAt: TODOS,
  },
  leads: {
    id: TODOS, programId: TODOS, emailNormalizado: TODOS, nombre: TODOS, telefono: TODOS, cedula: FICHA,
    fechaPrimeraAplicacion: TODOS, fechaUltimaAplicacion: TODOS, numAplicaciones: TODOS, entrada: TODOS, calificacion: TODOS,
    puntaje: TODOS, leadQuality: TODOS, leadValue: TODOS,
    // eslint-disable-next-line no-restricted-syntax -- clasifica la columna, no la escribe
    traidoPorUserId: EQUIPO,
    createdAt: TODOS, updatedAt: TODOS,
  },
  archivos: {
    id: TODOS, programId: TODOS, ruta: TODOS, tipoMime: TODOS, bytes: TODOS, sha256: TODOS, estado: TODOS,
    subidoPorUserId: EQUIPO, createdAt: TODOS, confirmadoEn: TODOS, driveFileId: TODOS, respaldadoEn: TODOS,
  },
  leadAnexos: {
    id: TODOS, leadId: TODOS, programId: TODOS, nota: FICHA, archivoId: FICHA, nombreArchivo: FICHA, creadoPor: FICHA,
    createdAt: TODOS, anuladoEn: TODOS, anuladoPor: FICHA,
  },
  dealActividades: {
    id: TODOS, dealId: TODOS, tipo: TODOS, canal: TODOS, userId: EQUIPO, fecha: TODOS, nota: EQUIPO, proximoContacto: TODOS,
    pendientePuesto: TODOS, anuladoEn: TODOS, anuladoPor: EQUIPO, motivoAnulacion: EQUIPO,
  },
  dealEtapaHistorial: {
    id: TODOS, dealId: TODOS, de: TODOS, a: TODOS, pendienteDe: TODOS, pendienteA: TODOS, userId: EQUIPO, motivoId: TODOS,
    reversionId: TODOS, origen: TODOS, fecha: TODOS,
  },
  dealLineas: {
    id: TODOS, dealId: TODOS, programId: TODOS, skuId: TODOS, precioListaUsd: TODOS, valorVendidoUsd: TODOS,
    asignadaPor: EQUIPO, asignadaEn: TODOS, anuladaEn: TODOS, anuladaPor: EQUIPO,
  },
  leadContactos: {
    id: TODOS, leadId: TODOS, programId: TODOS, tipo: TODOS, valor: TODOS, submissionId: TODOS, esPrincipal: TODOS,
    confirmado: TODOS, createdAt: TODOS,
  },
  notificacionesCalendly: {
    id: TODOS, userId: EQUIPO, programId: TODOS, dealId: TODOS, callId: TODOS, tipo: TODOS, claveEvento: TODOS, leidaEn: TODOS,
    createdAt: TODOS,
  },
  reglasComision: {
    id: TODOS, programId: TODOS, userId: EQUIPO, vigenteDesde: TODOS, porcentaje: TODOS, fijoMensual: TODOS, fijoMoneda: TODOS,
    creadoPor: EQUIPO, createdAt: TODOS,
  },
  transcripcionesLlamada: {
    id: TODOS, callId: TODOS, linkLeido: EQUIPO, crudo: OPERACION, leidoEn: TODOS, error: EQUIPO, intentos: TODOS,
    ultimoIntentoEn: TODOS, createdAt: TODOS,
  },
  cuotasPactadas: {
    id: TODOS, dealId: TODOS, numero: TODOS, monto: TODOS, moneda: TODOS, fechaPactada: TODOS, abonoId: TODOS, createdAt: TODOS,
  },
  skus: {
    id: TODOS, programId: TODOS, nombre: TODOS, slug: TODOS, cohortId: TODOS, codigo: TODOS, precioListaUsd: TODOS,
    cuentaComoCupo: PROGRAMA, predeterminado: TODOS, pagaComision: COMISION, fechaInicioVentas: PROGRAMA,
    fechaCierreVentas: PROGRAMA, fechaInicioClases: PROGRAMA, metaCupos: PROGRAMA, activo: TODOS, createdAt: TODOS,
    updatedAt: TODOS,
  },
  programs: {
    id: TODOS, slug: TODOS, nombre: TODOS, cortePagoRapidoDias: PROGRAMA, webUrl: PROGRAMA, calendlyUrl: PROGRAMA,
    calendlyEventType: PROGRAMA, calendlyOrgCompartida: PROGRAMA, muestraMinimaConversion: PROGRAMA, exigeCedula: PROGRAMA, fluxiRuleKey: PROGRAMA, diasParaMadurar: PROGRAMA,
    plantillaLead: PROGRAMA, diasSinActividad: PROGRAMA, activo: TODOS, metaLeadsDia: PROGRAMA,
  },
  enlacesPago: {
    id: TODOS, programId: TODOS, plataformaId: TODOS, nombre: TODOS, monto: TODOS, moneda: TODOS, url: TODOS, vigente: TODOS,
    reemplazaA: TODOS, skuId: TODOS, activo: TODOS, createdAt: TODOS,
  },
  recursos: {
    id: TODOS, programId: TODOS, titulo: TODOS, url: TODOS, vigente: TODOS, reemplazaA: TODOS, activo: TODOS, createdAt: TODOS,
  },
  cohorts: {
    id: TODOS, programId: TODOS, codigo: TODOS, fechaInicioVentas: PROGRAMA, fechaCierreVentas: PROGRAMA, notas: PROGRAMA,
  },
  motivos: {
    id: TODOS, nombre: TODOS, tipo: TODOS, pideTexto: TODOS, activo: TODOS, createdAt: TODOS,
  },
  plataformasPago: {
    id: TODOS, nombre: TODOS, activo: TODOS, createdAt: TODOS,
  },
  plataformasPrograma: {
    id: TODOS, plataformaId: TODOS, programId: TODOS, createdAt: TODOS,
  },
  changeLog: {
    id: TODOS, tabla: TODOS, registroId: TODOS, etiqueta: TODOS, campo: TODOS, valorAnterior: TODOS, valorNuevo: TODOS,
    detectadoEn: TODOS, origen: TODOS, userId: EQUIPO, reversionId: TODOS, operacionId: TODOS,
  },
  reversiones: {
    id: TODOS, dealId: TODOS, eventoTipo: TODOS, eventoId: TODOS, motivo: EQUIPO, userId: EQUIPO, fecha: TODOS,
  },
  entregasWebhook: {
    id: TODOS, programId: TODOS, sourceId: TODOS, sobreId: TODOS, leadId: TODOS, codigoHttp: TODOS, motivo: TODOS, recibidoEn: TODOS,
  },
  sobresCrudos: {
    id: TODOS, sourceId: TODOS, programId: TODOS, origen: TODOS, cuerpo: DEVELOPER, eventoId: TODOS, prueba: TODOS, resumenPendienteDe: TODOS, error: TODOS,
    recibidoEn: TODOS, reprocesadoEn: TODOS,
  },
};

interface TablaClasificada {
  /** Nombre de la tabla en la base. */
  nombre: string;
  filas: FilasDeTabla;
  lectura: LecturaDeTabla;
  columnas: readonly {
    /** Nombre de la columna en la base. */
    nombre: string;
    /** Nombre en el schema de Drizzle: el que guarda `change_log.campo`. */
    campo: string;
    clase: ColumnaClasificada["clase"];
    acciones?: readonly string[];
    ticket?: TicketDeAccion;
    razon?: string;
    audiencia: Audiencia;
  }[];
}

/** La entrada del guardián (`tests/columnas-clasificadas.test.ts`): el registro con los nombres de la base. */
export const TABLAS_CLASIFICADAS: readonly TablaClasificada[] = Object.entries(COLUMNAS).map(([clave, tabla]) => {
  const columnasDeDrizzle = (esquema as unknown as Record<string, Record<string, Column>>)[clave];
  const nombre = getTableName(columnasDeDrizzle as unknown as PgTable);
  return {
    nombre,
    filas: tabla.filas,
    lectura: tabla.lectura,
    columnas: Object.entries(tabla.columnas as Record<string, ColumnaClasificada>).map(([columna, valor]) => ({
      nombre: columnasDeDrizzle[columna].name,
      campo: columna,
      clase: valor.clase,
      ...("acciones" in valor ? { acciones: valor.acciones } : {}),
      ...("ticket" in valor ? { ticket: valor.ticket } : {}),
      ...("razon" in valor && valor.razon ? { razon: valor.razon } : {}),
      audiencia: (AUDIENCIA as Partial<Record<string, Record<string, Audiencia>>>)[clave]?.[columna] ?? TODOS,
    })),
  };
});

export function tablaClasificada(nombre: string): TablaClasificada | undefined {
  return TABLAS_CLASIFICADAS.find((tabla) => tabla.nombre === nombre);
}
