import { sql } from "drizzle-orm";
import type { Rol } from "../auth/roles";
import { META_LEADS_DIA_POR_DEFECTO } from "../cohortes-por-defecto";
import type { ArchivoDelCrudo } from "../media/carpeta-del-crudo";
import type { Propuesta, Palabra } from "../media/cruzar-guiones";
import {
  pgEnum,
  pgTable,
  text,
  boolean,
  timestamp,
  uuid,
  integer,
  bigint,
  numeric,
  date,
  jsonb,
  index,
  uniqueIndex,
  unique,
  check,
  foreignKey,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

/**
 * Modelo de datos de Retia Metrics.
 *
 * Regla que atraviesa todo el esquema: **toda tasa se calcula sobre personas,
 * nunca sobre filas**. Por eso `leads` tiene un unico registro por correo
 * normalizado y guarda `numAplicaciones` como senal, no como filas separadas.
 */

// ─────────────────────────────────────────────────────────── enums

export const rolEnum = pgEnum("rol", [
  "gerente",
  "closer",
  "developer",
  "paid_trafficker",
  "customer_success",
  "media",
  "editor",
  "audiovisual",
  "consulta",
]);

/**
 * Las once etapas del Deal: las de 30X desde el ticket 142 (ADR 0037, ADR 0070 a 0072).
 * Son un `pgEnum` —o sea TIPOS— y no un catalogo editable, y eso NO contradice al ADR
 * 0012: la regla de ese ADR es "si el codigo decide segun el valor, es tipo", y aqui
 * **todo** decide segun la etapa (el embudo, quien es Student, la cartera vencida, los
 * movimientos automaticos).
 *
 * Es la direccion contraria a `leads.estado`, que paso a texto por el ADR 0032
 * porque nadie decide con el. Las dos decisiones contestan la misma pregunta sobre
 * datos distintos.
 *
 * ⚠️ El orden de este arreglo **no es el orden de un embudo**: `cierre_perdido` es
 * alcanzable desde casi cualquier etapa y Potencial, Registrado y Calificado son tres
 * puertas de entrada, no tres pasos. Ninguna consulta debe comparar etapas por su
 * posicion (ADR 0037).
 *
 * Re-agenda y Seguimiento ya NO son etapas: son el Pendiente del deal
 * (`pendienteDealEnum`, ADR 0070). Proxima Cohorte se retiro (ADR 0153).
 *
 * Que movimiento entre ellas es legal NO vive aca: vive en `lib/deals/etapas.ts`
 * (ticket 043), como dato.
 */
export const etapaDealEnum = pgEnum("etapa_deal", [
  "potencial",
  "registrado",
  "en_gestion",
  "contactado",
  "calificado",
  "agendado",
  "atendido",
  "compromiso_verbal",
  "ganado_parcial",
  "ganado_completo",
  "cierre_perdido",
  "a_futuro",
]);

/**
 * Lo que el closer tiene que hacer con un deal que no avanzo (ADR 0070): re-agendar o
 * hacer el seguimiento. Enum y no catalogo porque el codigo decide con el (Inbox, Kanban,
 * la cita que mueve a Agendado). Un deal tiene a lo sumo uno (`deals.pendiente`, nullable)
 * y poner uno NO mueve la etapa. Solo `moverEtapa()` lo escribe.
 *
 * `proxima_cohorte` es SOLO historia (ADR 0153): el flujo se retiro y una fila de
 * `deal_etapa_historial` aun lo tiene. Quitar un valor de un enum exige recrear el tipo y las
 * vistas `crm_definicion.deals` y `mcp_lectura.deals`, asi que se queda en el tipo de la base y un
 * CHECK lo prohibe en `deals.pendiente` y `deal_actividades.pendiente_puesto`. El codigo vivo
 * usa `PendienteVigente`.
 */
export const pendienteDealEnum = pgEnum("pendiente_deal", ["reagenda", "seguimiento", "proxima_cohorte"]);
/** Los pendientes que existen hoy (ADR 0153); `pendienteDealEnum` conserva ademas el historico. */
export type PendienteVigente = "reagenda" | "seguimiento";

export const tipoContactoEnum = pgEnum("tipo_contacto", ["correo", "telefono"]);
export const estadoArchivoEnum = pgEnum("estado_archivo", ["pendiente", "listo"]);
export const estadoCompraPasarelaEnum = pgEnum("estado_compra_pasarela", ["sin_emparejar", "emparejada", "en_revision"]);

/**
 * Que clase de actividad quedo registrada sobre un deal (ADR 0037, ADR 0071). Es tipo
 * porque el codigo decide con el: un `contacto` (logrado) con fecha mueve a Contactado
 * y una `nota` no mueve nada. Las filas `intento` anteriores al ticket 215 son solo
 * historia: nadie escribe ese valor desde entonces. El valor permanece porque Postgres
 * no permite quitarlo del enum sin reescribirlo.
 */
export const tipoActividadEnum = pgEnum("tipo_actividad", ["contacto", "nota", "intento"]);
/** Que clase de fila del log se deshizo (ADR 0117): un movimiento de etapa o un grupo de `change_log`. */
export const tipoEventoReversionEnum = pgEnum("tipo_evento_reversion", ["etapa", "cambio"]);

/**
 * A que lista pertenece un motivo (Mani, 27-sep, ticket 103). Es TIPO y no catalogo
 * porque el motor decide con el: cada flecha que exige motivo acepta solo los de su
 * lista (P perdida, T29 reagenda, T15 retroceso, R recuperacion). Sin listas separadas,
 * el reporte de "por que perdemos" se mezcla con los de re-agenda sin lanzar un error.
 * Los motivos en si siguen siendo filas editables (ADR 0012).
 */
export const tipoMotivoEnum = pgEnum("tipo_motivo", [
  "perdida",
  "reagenda",
  "retroceso",
  "recuperacion",
  "a_futuro",
  "correccion",
]);

export const resultadoLlamadaEnum = pgEnum("resultado_llamada", [
  "agendada",
  "show",
  "no_show",
  "cancelada",
  "reagendada",
  "compromiso_pago",
  "cerrada",
  "perdida",
]);

export const confirmacionCitaEnum = pgEnum("confirmacion_cita", [
  "confirmada",
  "no_confirmada",
  "cancelada_segun_closer",
]);

/** Cambios de Calendly que el closer consume en Mi espacio (ticket 201). */
export const tipoNotificacionCalendlyEnum = pgEnum("tipo_notificacion_calendly", [
  "cita_nueva",
  "cita_reagendada",
  "cita_cancelada",
  "cita_no_show",
  "cita_no_show_corregida",
]);

/** Por donde entro una persona al CRM (ADR 0021). */
export const entradaPersonaEnum = pgEnum("entrada_persona", ["formulario", "crm"]);
export const tipoFuenteEnum = pgEnum("tipo_fuente", ["google_sheet", "upload", "webhook"]);
/**
 * Que paso con una entrega del webhook (ticket 110). Es TIPO: la pantalla de salud
 * decide con el (etiqueta, tono, si se puede reprocesar). Los 200 con firma buena
 * (`procesado`, `sin_correo`, `contenido_invalido`, `fallo_ingesta`) tienen sobre crudo;
 * los rechazos (404, 401) no, porque un cuerpo sin firma valida es de cualquiera.
 */
export const motivoEntregaEnum = pgEnum("motivo_entrega", [
  "procesado",
  "sin_correo",
  "contenido_invalido",
  "fallo_ingesta",
  "fuente_no_encontrada",
  "sin_secreto",
  "firma_ausente",
  "firma_invalida",
  // Una cita de Calendly de un evento que no es del programa (ADR 0098): el sobre se guarda y nada se escribe.
  "evento_de_otro_programa",
  // Un aviso que el CRM guarda y todavía no aplica a nada (Fluxi). El repetido apunta al sobre del primero.
  "recibido_sin_aplicar",
  "repetido",
]);
/**
 * De que proveedor viene el payload de una fuente webhook (ADR 0055 punto 2). Es TIPO
 * porque el codigo elige el adaptador con el: un proveedor nuevo es un valor mas y un
 * adaptador, nunca un endpoint nuevo.
 */
export const proveedorFormularioEnum = pgEnum("proveedor_formulario", ["typeform", "dapta"]);
export const nivelPautaEnum = pgEnum("nivel_pauta", ["campana", "conjunto", "anuncio"]);

/** Para qué es una campaña (ticket 314): nulo = sin clasificar, y no entra al costo por agenda hasta que alguien la clasifique. */
export const propositoCampanaEnum = pgEnum("proposito_campana", ["agenda", "lanzamiento", "otro"]);
export const origenGastoEnum = pgEnum("origen_gasto", ["meta_api", "manual"]);
export const estadoSincronizacionPautaEnum = pgEnum("estado_sincronizacion_pauta", [
  "corriendo",
  "ok",
  "error",
]);
/**
 * Salud de una fuente (ADR 0039, lo usa el ticket 055). **No es lo mismo que
 * `activo`**: una fuente ROTA sigue activa. Es la diferencia entre "esta hoja
 * cambio y hay que mirarla" y "esta hoja ya no se lee", y fundirlas haria que un
 * encabezado renombrado apagara el intake del programa en silencio.
 */
export const estadoFuenteEnum = pgEnum("estado_fuente", ["activa", "rota"]);
export const origenCambioEnum = pgEnum("origen_cambio", ["sync", "app", "upload", "whatsapp", "mcp", "hotmart"]);

// ─────────────────────────────────────────────────────────── usuarios

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull().unique(),
    nombre: text("nombre"),
    /** La app solo asigna los de `ROLES`. */
    rol: rolEnum("rol").$type<Rol>().notNull().default("closer"),
    /** Identificador con el que este closer aparece en la BBDD de Google Sheets. */
    closerId: text("closer_id"),
    /**
     * Capacidad de trabajar leads como closer sin dejar de ser lo que es (ticket 236, ADR 0084): un
     * gerente que también cierra. No es un rol: las rutas se siguen decidiendo por `rol`; solo amplía
     * `trabajaLeads`.
     */
    operaComoCloser: boolean("opera_como_closer").notNull().default(false),
    /** La cuenta ve lo de su rol y no escribe nada (ADR 0167). Se pregunta con `esDeSoloLectura`. */
    soloLectura: boolean("solo_lectura").notNull().default(false),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    /**
     * Dos cuentas no pueden reclamar el mismo closer (ADR 0030). La comparacion de
     * `closerId` ignora mayusculas y espacios, asi que la UNICIDAD tiene que
     * ignorarlos igual: si no, `Mani` y `mani` conviven como dos filas y las dos
     * "son" el mismo closer, que es peor que el problema original.
     *
     * Va en la base y no solo en zod por la razon del ADR 0005: una garantia que
     * vive solo en el codigo se rompe el dia que alguien escribe por otro camino
     * (el CLI de emergencia, un script, una migracion). La expresion es la misma de
     * `claveDeCloserSql` en `lib/closers/identidad.ts`.
     *
     * Parcial: `closer_id` nulo es un estado valido y frecuente (un gerente no
     * tiene), y varios nulos no chocan entre si.
     */
    uniqueIndex("users_closer_id_normalizado_idx")
      .on(sql`regexp_replace(btrim(lower(${t.closerId})), '[[:space:]]+', ' ', 'g')`)
      .where(sql`${t.closerId} is not null`),
  ],
);

/**
 * En que programas vende cada usuario (ticket 015). Un closer cuenta en las
 * metricas de un programa solo si tiene una membresia activa ahi.
 *
 * Como todo lo del molde de catalogo (ADR 0012): nunca se borra una fila, se
 * desactiva (`activo = false`), y cada cambio va a `change_log`. El indice unico
 * por par `(userId, programId)` deja reactivar la misma membresia en vez de
 * duplicarla.
 */
export const miembrosPrograma = pgTable(
  "miembros_programa",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "cascade" }),
    activo: boolean("activo").notNull().default(true),
    /**
     * La cuenta de Calendly de esta closer EN ESTE programa (ticket 096, ADR 0049): tiene un
     * correo distinto por programa, asi que vive en la membresia y no en `users`
     * (`users.calendly_email` es global y queda sin lector). Es como el webhook sabe quien es
     * la host de una cita. Guardar en minusculas y sin espacios: el indice compara `lower()`.
     */
    calendlyEmail: text("calendly_email"),
    /**
     * El evento personal de esta closer en el Calendly de ESTE programa (URI de la API), donde el
     * CRM reserva las citas fuera de setteo (ADR 0096, ticket 280). Nulo: no se puede agendar
     * desde el CRM para un deal suyo fuera de setteo, y la pantalla lo dice.
     */
    calendlyEventType: text("calendly_event_type"),
    /**
     * El setter por defecto del programa (ticket 210): los deals que nacen sin agenda le
     * llegan con el de dueño. A lo sumo UNO por programa entre las membresias activas, y lo
     * garantiza el indice `miembros_programa_setter_idx`, no el codigo (ADR 0005).
     */
    setterPorDefecto: boolean("setter_por_defecto").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("miembros_programa_par_idx").on(t.userId, t.programId),
    uniqueIndex("miembros_programa_setter_idx")
      .on(t.programId)
      .where(sql`${t.setterPorDefecto} AND ${t.activo}`),
    // Dos closers no pueden reclamar la misma cuenta de Calendly en un programa: la garantia
    // vive en la base (ADR 0005), no solo en el emparejador, que ya lo trata como duda.
    uniqueIndex("miembros_programa_calendly_idx")
      .on(t.programId, sql`lower(${t.calendlyEmail})`)
      .where(sql`${t.calendlyEmail} IS NOT NULL`),
    // Un evento personal es de una sola membresia, y por eso de un solo programa (ADR 0098).
    uniqueIndex("miembros_programa_calendly_evento_idx")
      .on(t.calendlyEventType)
      .where(sql`${t.calendlyEventType} IS NOT NULL`),
  ],
);

/**
 * Cuentas de Calendly ADICIONALES de una membresia (Mani, 6-nov): una persona puede tomar llamadas
 * con mas de un correo en el mismo programa, por un tiempo. La principal sigue en
 * `miembros_programa.calendly_email` (de ella cuelgan el evento personal y la pantalla); aqui van
 * las otras. `program_id` va denormalizado a proposito (como `lead_contactos`) para que la base
 * garantice que ningun correo sea de dos membresias del mismo programa. Que un extra no choque con
 * la principal de otra membresia lo comprueba `asignarCalendlyDeMembresia` en la misma transaccion.
 * Tabla puente: se borra de verdad.
 */
export const miembrosProgramaCalendlyExtra = pgTable(
  "miembros_programa_calendly_extra",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    membresiaId: uuid("membresia_id").notNull().references(() => miembrosPrograma.id, { onDelete: "cascade" }),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "cascade" }),
    /** Minusculas y sin espacios: el indice compara `lower()`. */
    email: text("email").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("miembros_programa_calendly_extra_idx").on(t.programId, sql`lower(${t.email})`),
    uniqueIndex("miembros_programa_calendly_extra_par_idx").on(t.membresiaId, sql`lower(${t.email})`),
  ],
);

/**
 * Los programas que ve un gerente o un paid trafficker LIMITADO (ADR 0094, ticket 273). Sin
 * filas, ve todos; con filas, solo esos. Es ALCANCE, no membresia: una fila aqui no hace a nadie
 * dueño, setter ni closer (eso es `miembros_programa`). Tabla puente: se borra de verdad.
 */
export const usuariosProgramasAlcance = pgTable(
  "usuarios_programas_alcance",
  {
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("usuarios_programas_alcance_par_idx").on(t.userId, t.programId)],
);

// ─────────────────────────────────────────────────────────── programas y cohortes

export const programs = pgTable(
  "programs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    nombre: text("nombre").notNull(),
    /** Corte de la escalera de conversion (ticket 319, ADR 0109): dias habiles de la cita al primer abono. Nulo = sin corte. */
    cortePagoRapidoDias: integer("corte_pago_rapido_dias"),
    /** Pagina de venta del programa. Editable desde la tab Programa (ticket 014). */
    webUrl: text("web_url"),
    /** Calendly del programa, para cruzar agendamientos. Editable desde la tab Programa (ticket 014). */
    calendlyUrl: text("calendly_url"),
    /**
     * La URI del event type del round robin de `calendly_url`, resuelta por la API al configurarla
     * (ADR 0098). Un event type es de UN solo programa: indice unico aqui y en
     * `miembros_programa.calendly_event_type`, y el escritor valida que no choquen entre tablas.
     */
    calendlyEventType: text("calendly_event_type"),
    /** `data.rule_key` de los avisos de Fluxi que son de este programa (ticket 592). Nulo = sin conectar; no se adivina. */
    fluxiRuleKey: text("fluxi_rule_key"),
    /**
     * La organizacion de Calendly del programa la comparten otros programas (ADR 0098, EstadoX).
     * `false` (Retia: una org por programa): toda cita de la org es del programa. `true`: solo
     * cuentan el round robin y los eventos personales de sus miembros activos.
     */
    calendlyOrgCompartida: boolean("calendly_org_compartida").notNull().default(false),
    /**
     * Con menos personas con cita que esto, una conversion medida no se usa en la Proyeccion (352, C-17).
     * Dato del programa, no constante del codigo (ADR 0012). Por defecto 20.
     */
    muestraMinimaConversion: integer("muestra_minima_conversion").notNull().default(20),
    /** Dias que tarda en madurar una cohorte de citas: antes de eso su % de cierre todavia puede subir (352, C-17). Por defecto 30. */
    diasParaMadurar: integer("dias_para_madurar").notNull().default(30),
    /** Si el programa pide la cédula de sus students: el aviso a Customer Success y Students la marcan como faltante. No bloquea nada. */
    exigeCedula: boolean("exige_cedula").notNull().default(false),
    /**
     * Plantilla de lead del programa (ADR 0019, ticket 016): en que encabezado de SU
     * hoja esta cada campo. Misma forma que `sources.mapeoColumnas`.
     *
     * Existe porque un programa puede tener varias hojas que preguntan lo mismo con
     * otra redaccion: la plantilla se escribe UNA vez en el programa y cada fuente
     * solo ajusta los campos que su hoja redacta distinto. El mapeo efectivo se
     * combina campo por campo —fuente gana sobre programa, programa sobre el defecto
     * del codigo— en `lib/ingesta/mapeo-de-columnas.ts`.
     *
     * Nula = el programa no ajusta nada y sus fuentes heredan el defecto. No inventa
     * campos: los campos son fijos en el codigo y lo demas va a `leads.raw`.
     */
    plantillaLead: jsonb("plantilla_lead"),
    /**
     * Dias HABILES sin actividad tras los cuales un deal abierto con dueno esta estancado
     * (ticket 071). Por programa (ADR 0012); defecto 3.
     */
    diasSinActividad: integer("dias_sin_actividad").notNull().default(3),
    /**
     * Nace INACTIVO (ADR 0057): un programa se activa solo con su integracion de Calendly y
     * su fuente principal (ADR 0068). Las dos son entre tablas desde el ADR 0095 y las
     * verifica `reactivarPrograma`.
     */
    activo: boolean("activo").notNull().default(false),
    /**
     * Meta de leads por dia habil del programa (ADR 0151 punto 5): una sola, porque un lead entra al
     * programa antes de tener SKU. La migracion 0174 la copio de la cohorte que vendia ese dia.
     * Puede faltar desde la 0175: un programa pausado no tiene meta y la pantalla dice «—».
     */
    metaLeadsDia: integer("meta_leads_dia").default(META_LEADS_DIA_POR_DEFECTO),
  },
  (t) => [
    uniqueIndex("programs_calendly_evento_idx")
      .on(t.calendlyEventType)
      .where(sql`${t.calendlyEventType} IS NOT NULL`),
    uniqueIndex("programs_fluxi_rule_key_idx").on(t.fluxiRuleKey),
    check("programs_dias_sin_actividad_positivo", sql`${t.diasSinActividad} > 0`),
    check("programs_corte_pago_rapido_positivo", sql`${t.cortePagoRapidoDias} IS NULL OR ${t.cortePagoRapidoDias} > 0`),
  ],
);

export const cohorts = pgTable(
  "cohorts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    codigo: text("codigo").notNull(),
    /**
     * Periodo del ciclo (ADR 0151 punto 2): del primer inicio al ultimo cierre de ventas de sus SKUs, inclusive.
     * Derivado: lo escribe solo `sincronizarCiclo` (lib/catalogo/ciclo.ts) y lo protege el `EXCLUDE`
     * `cohorts_sin_solape_de_ventas` (ADR 0123). La meta de cupos y el inicio de clases son de cada SKU y la meta de
     * leads por dia es del programa (525 fase 5 borro sus copias de esta fila). Nulo en un ciclo sin ventana.
     */
    fechaInicioVentas: date("fecha_inicio_ventas"),
    fechaCierreVentas: date("fecha_cierre_ventas"),
    notas: text("notas"),
  },
  (t) => [
    uniqueIndex("cohorts_programa_codigo_idx").on(t.programId, t.codigo),
    // ADR 0125: destino de las FK compuestas (cohort_id, program_id) de `deals`.
    unique("cohorts_id_programa_uq").on(t.id, t.programId),
  ],
);

export const skus = pgTable(
  "skus",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    nombre: text("nombre").notNull(),
    slug: text("slug").notNull(),
    cohortId: uuid("cohort_id").notNull(),
    codigo: text("codigo").notNull(),
    precioListaUsd: numeric("precio_lista_usd", { precision: 10, scale: 2 }).notNull(),
    /** El SKU decide si ocupa un cupo de la meta; nace apagado (ADR 0137, enmienda del 20-nov). */
    cuentaComoCupo: boolean("cuenta_como_cupo").notNull().default(false),
    /** Todo deal nuevo recibe una propuesta de cada SKU activo marcado (ADR 0140). */
    predeterminado: boolean("predeterminado").notNull().default(false),
    /** Si sus pagos le dan comisión al closer; cuánto lo dice la regla del closer (`reglas_comision`, ADR 0165). */
    pagaComision: boolean("paga_comision").notNull().default(true),
    /**
     * Ventana de ventas del SKU, inclusive (ADR 0151 punto 1). Obligatoria al escribir un SKU con cupo;
     * opcional sin cupo (sin ventana se vende mientras este activo). El periodo del ciclo se deriva de
     * estas fechas en `sincronizarCiclo` (lib/catalogo/ciclo.ts).
     */
    fechaInicioVentas: date("fecha_inicio_ventas"),
    fechaCierreVentas: date("fecha_cierre_ventas"),
    fechaInicioClases: date("fecha_inicio_clases"),
    /** Meta de cupos del SKU (ADR 0151 punto 1): solo la lleva un SKU que cuenta como cupo. */
    metaCupos: integer("meta_cupos"),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "skus_cierre_no_antes_del_inicio",
      sql`${t.fechaInicioVentas} IS NULL OR ${t.fechaCierreVentas} IS NULL OR ${t.fechaCierreVentas} >= ${t.fechaInicioVentas}`,
    ),
    check("skus_meta_cupos_no_negativa", sql`${t.metaCupos} IS NULL OR ${t.metaCupos} >= 0`),
    check("skus_meta_solo_con_cupo", sql`${t.cuentaComoCupo} OR ${t.metaCupos} IS NULL`),
    uniqueIndex("skus_codigo_idx").on(t.codigo),
    uniqueIndex("skus_programa_slug_cohorte_idx").on(t.programId, t.slug, t.cohortId),
    unique("skus_id_programa_uq").on(t.id, t.programId),
    foreignKey({
      name: "skus_cohorte_programa_fk",
      columns: [t.cohortId, t.programId],
      foreignColumns: [cohorts.id, cohorts.programId],
    }).onDelete("restrict"),
  ],
);

/**
 * Lo que se le paga a cada closer en un programa desde un mes (ADR 0165): un % de lo que recaudan sus deals, un monto fijo
 * mensual, o los dos. Rige hasta que otra fila de la misma persona empiece; cambiarla no toca los meses anteriores. Una
 * regla mal puesta se corrige sobre la misma fila, con su rastro en `change_log`. El cálculo vive en `lib/comision/regla.ts`.
 */
export const reglasComision = pgTable(
  "reglas_comision",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    /** El primer día del primer mes que rige. */
    vigenteDesde: date("vigente_desde").notNull(),
    /** En puntos: 10 es 10 %. Nulo: la regla es solo fija. */
    porcentaje: numeric("porcentaje", { precision: 5, scale: 2 }),
    fijoMensual: numeric("fijo_mensual", { precision: 12, scale: 2 }),
    fijoMoneda: text("fijo_moneda"),
    /** Nulo solo en las reglas que sembró la migración. */
    creadoPor: uuid("creado_por").references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("reglas_comision_persona_mes_uq").on(t.programId, t.userId, t.vigenteDesde),
    check("reglas_comision_primer_dia", sql`extract(day from ${t.vigenteDesde}) = 1`),
    check("reglas_comision_porcentaje_rango", sql`${t.porcentaje} IS NULL OR (${t.porcentaje} >= 0 AND ${t.porcentaje} <= 100)`),
    check("reglas_comision_fijo_positivo", sql`${t.fijoMensual} IS NULL OR ${t.fijoMensual} > 0`),
    check("reglas_comision_fijo_con_moneda", sql`(${t.fijoMensual} IS NULL) = (${t.fijoMoneda} IS NULL)`),
    check("reglas_comision_moneda_chk", sql`${t.fijoMoneda} IS NULL OR ${t.fijoMoneda} IN ('COP', 'USD')`),
    check("reglas_comision_con_algo", sql`${t.porcentaje} IS NOT NULL OR ${t.fijoMensual} IS NOT NULL`),
  ],
);

// ─────────────────────────────────────────────────────────── fuentes de datos

/**
 * El INTAKE DE LEADS CRUDOS de un programa, y nada mas (ADR 0039).
 *
 * Hasta el ticket 039 esta tabla significaba "pestana que el CRM lee, con un
 * destino", y por eso guardaba cuatro clases de cosas mezcladas: formularios,
 * estudiantes, pauta y registros de llamadas. Eso tenia sentido en la epoca en que
 * todo se gestionaba a mano en Sheets. En el modelo v2 las llamadas, las ventas y
 * los abonos NACEN en el CRM (ADR 0037), asi que lo unico que entra de afuera son
 * leads crudos que llenan un formulario.
 *
 * Por eso la columna `destino` desaparece con las 7 filas que la usaban: cuando
 * todas las filas valen lo mismo, la columna no informa, y una columna que no
 * informa es una invitacion a volver a meter otra clase de cosa aqui.
 */
export const sources = pgTable(
  "sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    nombre: text("nombre").notNull(),
    tipo: tipoFuenteEnum("tipo").notNull().default("google_sheet"),
    sheetId: text("sheet_id"),
    tab: text("tab"),
    rango: text("rango").notNull().default("A1:BZ"),
    /**
     * Que columna de la hoja alimenta que campo. Configurable a proposito:
     * si el mapeo no cuadra con los encabezados reales, el sync falla ruidosamente
     * en vez de adivinar.
     */
    mapeoColumnas: jsonb("mapeo_columnas").notNull().default({}),
    /**
     * En que zona horaria escribe las fechas ESTA fuente (ticket 053). Bogota por
     * defecto, que es la regla dura del proyecto.
     *
     * 🩸 Es configurable porque no es cierto para las hojas de hoy: las dos vienen
     * de Typeform y escriben en **UTC**. Interpretar una fecha de la hoja como si
     * fuera de Bogota corre el dia de 7pm a medianoche, y eso no lanza ningun
     * error: manda un lead al dia equivocado del embudo.
     */
    tzFechas: text("tz_fechas").notNull().default("America/Bogota"),
    /**
     * Salud de la fuente (ticket 055). Una fuente rota SIGUE ACTIVA y sigue siendo
     * el intake del programa: lo que cambia es que la app avisa. Apagarla por un
     * encabezado renombrado dejaria al programa sin entrada de leads sin que nadie
     * lo pidiera.
     */
    estado: estadoFuenteEnum("estado").notNull().default("activa"),
    /** Solo en una fuente `webhook`: que adaptador lee su payload (ADR 0055). */
    proveedor: proveedorFormularioEnum("proveedor"),
    /**
     * El secreto HMAC con el que el proveedor firma cada envio (ADR 0055 punto 5,
     * ticket 105). Se guarda en claro porque verificar una firma exige el secreto, no
     * un hash. Por eso **nunca pasa por el molde**: el molde escribe cada campo en
     * `change_log`, y el secreto quedaria en la bitacora. Lo escribe solo
     * `rotarSecretoDeFuente`, que deja el rastro sin el valor.
     *
     * Nulo en una fuente webhook = todavia no puede recibir: activarla lo exige.
     */
    secretoWebhook: text("secreto_webhook"),
    /**
     * Cuanto silencio aguanta ESTA fuente antes de que la app la marque (ticket 107).
     * Por fuente y no fijo (ADR 0012): un programa con pauta prendida recibe varios
     * envios al dia y uno sin pauta puede pasar dias sin ninguno. Los defectos son de
     * Mani (28-sep): 48 h "sin respuestas" y 5 dias (120 h) "muerta". En horas los dos,
     * para que se comparen sin convertir unidades. Se marca, nunca se apaga (ADR 0055).
     */
    umbralSinRespuestaHoras: integer("umbral_sin_respuesta_horas").notNull().default(48),
    umbralMuertaHoras: integer("umbral_muerta_horas").notNull().default(120),
    /**
     * Donde la gente LLENA este formulario (ADR 0068, ticket 092). No es donde caen las
     * respuestas (la hoja o la URL del webhook): es el destino de un link de captacion.
     * Nula = esta fuente no se reparte.
     */
    urlPublica: text("url_publica"),
    /**
     * La fuente que el generador de links usa por defecto (ADR 0068 punto 2). A lo sumo
     * una por programa, por indice; y una principal siempre es repartible, por CHECK.
     * La escribe solo `marcarFuentePrincipal`, nunca la edicion de datos.
     */
    principal: boolean("principal").notNull().default(false),
    ultimaSync: timestamp("ultima_sync", { withTimezone: true }),
    activo: boolean("activo").notNull().default(true),
    orden: integer("orden").notNull().default(0),
  },
  (t) => [
    /**
     * **Varios intakes ACTIVOS por programa** (ADR 0064, ticket 131; enmienda el ADR 0039
     * punto 2). Hasta el 30-sep un indice unico parcial (`sources_una_activa_por_programa_idx`)
     * dejaba uno solo. Se quito porque pasar de Typeform a Dapta exige que los dos reciban a
     * la vez, y Mani lo quiere como realidad permanente, no solo de migracion. El dedup no se
     * afloja: la identidad es `(program_id, email_normalizado)` del lead, no la fuente.
     */
    /**
     * Una fuente webhook sin proveedor no tiene adaptador que la lea (ADR 0055). El
     * `::text` no es adorno: la migracion agrega `webhook` al enum en la misma
     * transaccion, y Postgres no deja usar un valor de enum recien agregado antes del
     * commit; comparando como texto no lo usa.
     */
    check("sources_webhook_con_proveedor", sql`${t.tipo}::text <> 'webhook' OR ${t.proveedor} IS NOT NULL`),
    /** "Muerta" viene despues de "sin respuestas", o la marca intermedia nunca se veria (ticket 107). */
    check(
      "sources_umbrales_en_orden",
      sql`${t.umbralSinRespuestaHoras} > 0 AND ${t.umbralMuertaHoras} > ${t.umbralSinRespuestaHoras}`,
    ),
    /** A lo sumo una fuente principal por programa (ADR 0068 punto 2, ADR 0005). */
    uniqueIndex("sources_una_principal_por_programa_idx").on(t.programId).where(sql`${t.principal}`),
    /** Una principal siempre se puede repartir: activa y con URL publica (ADR 0068 punto 2). */
    check(
      "sources_principal_repartible",
      sql`NOT ${t.principal} OR (${t.activo} AND ${t.urlPublica} IS NOT NULL)`,
    ),
  ],
);

// ─────────────────────────────────────────────────────────── personas

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    /** Correo en minusculas y sin espacios. Es la llave del dedup. */
    emailNormalizado: text("email_normalizado").notNull(),
    nombre: text("nombre"),
    telefono: text("telefono"),
    /**
     * Documento de identidad (cédula, CE o pasaporte), un solo campo sin tipo (ticket 517).
     * Normalizado: sin espacios, puntos ni guiones, letras en mayúscula. No es única ni
     * llave de nada: el dedup sigue siendo el correo. Se escribe solo por `fijarCedula`.
     */
    cedula: text("cedula"),
    // Sin UTM a proposito (ADR 0060, ticket 115): el origen es de cada envio
    // (`submissions`) y el de un deal es el envio que lo abrio. Un resumen por lead
    // mezclaba campos de clics distintos en una combinacion que nadie hizo.
    fechaPrimeraAplicacion: timestamp("fecha_primera_aplicacion", { withTimezone: true }),
    fechaUltimaAplicacion: timestamp("fecha_ultima_aplicacion", { withTimezone: true }),
    /** Cuantas veces aplico la misma persona. Senal de intensidad, no personas distintas. */
    numAplicaciones: integer("num_aplicaciones").notNull().default(1),
    /**
     * Por donde entro la persona: por el formulario o creada a mano en el CRM (alta
     * manual, ADR 0044 punto 3). Es un tipo, no una fila: el conteo de leads contra la
     * meta de leads por dia (`leadsDelRango`) cuenta solo las del formulario.
     * **No es la llave de ningun costo** (ADR 0044 punto 5, ticket 087): con el link del
     * closer, un lead de Comercial tambien entra por el formulario. El denominador de un
     * costo por X es el area que resuelve `emparejar` (`lib/atribucion/`), por token
     * (DP-11); lo construye el 123.
     */
    entrada: entradaPersonaEnum("entrada").notNull().default("formulario"),
    /**
     * Resumen, igual que las fechas: la calificacion y el puntaje del envio que decide
     * (el completo mas reciente; si solo hay parciales, el ultimo). Los recalcula la
     * ingesta desde `submissions`, nunca se teclean. La calificacion es texto (ticket
     * 117) y desde el ADR 0069 no decide nada: la etapa de entrada sale de la agenda y la
     * calidad del envio que dispara la regla (`lib/ingesta/etapa-de-entrada.ts`).
     */
    calificacion: text("calificacion"),
    puntaje: integer("puntaje"),
    leadQuality: text("lead_quality"),
    leadValue: text("lead_value"),
    /**
     * Quien TRAJO al lead (ADR 0044 punto 2, ticket 086): FK real a `users`, nunca texto
     * (ADR 0030). La escribe la ingesta desde el codigo del closer en `utm_content` de su
     * link de captacion, y el alta manual con quien la crea. **El primero gana**: nadie la
     * reescribe una vez puesta. Traerlo no lo hace dueño (punto 4).
     */
    traidoPorUserId: uuid("traido_por_user_id").references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // ADR 0125: destino de las FK compuestas (lead_id, program_id) de `deals` y `lead_contactos`.
    unique("leads_id_programa_uq").on(t.id, t.programId),
    uniqueIndex("leads_programa_email_idx").on(t.programId, t.emailNormalizado),
    // ADR 0121 (389, N6): un lead de formulario nace con su fecha de primera aplicacion; la base lo exige.
    check("leads_formulario_con_fecha", sql`${t.entrada} <> 'formulario' OR ${t.fechaPrimeraAplicacion} IS NOT NULL`),
  ],
);

// ─────────────────────────────────────────────────────────── contactos del lead

/**
 * Los correos y telefonos de un Lead (ADR 0035 punto 3). Hoy un lead tenia UN
 * correo y UN telefono, los de su ultima fila del formulario; las hojas dicen que
 * eso no alcanza.
 *
 * Cada contacto sabe **de que envio llego**, asi que "¿desde cuando tenemos este
 * numero?" es una consulta y no arqueologia sobre `raw`.
 *
 * `programId` esta DENORMALIZADO desde el lead a proposito: el unico de ADR 0035
 * es `(program_id, tipo, valor)` y un indice unico necesita columnas, no un join.
 * Es la misma redundancia declarada que ya tiene `leads.emailNormalizado`, y la
 * escribe solo el sistema.
 *
 * 🩸 Por que el unico va por programa y no global: la misma persona en dos
 * programas son DOS leads y no se deduplican entre si (ADR 0035 punto 2). Un unico
 * global sobre el telefono haria imposible que existiera en los dos.
 *
 * ⚠️ `confirmado` es la marca de "unido por telefono" del ADR 0035 punto 4: un
 * telefono que aparecio con un correo distinto entra sin confirmar y un gerente
 * resuelve. **Queda abierto donde se registra QUIEN confirmo**: el ADR lo exige y
 * este ticket solo crea el esquema. Lo decide E3-3, que es quien escribe la union;
 * inventar aqui una columna para un flujo que todavia no existe seria abstraccion
 * especulativa (ADR 0006).
 */
export const leadContactos = pgTable(
  "lead_contactos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id").notNull(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "cascade" }),
    tipo: tipoContactoEnum("tipo").notNull(),
    /** El valor ya normalizado: correo en minusculas, telefono en digitos. */
    valor: text("valor").notNull(),
    /**
     * De que envio llego este contacto. `restrict` porque borrar el envio perderia
     * la unica respuesta a "¿desde cuando lo tenemos?" (criterio del ADR 0026).
     * Nulo para los contactos de un lead creado a mano, que no vino de un envio.
     */
    submissionId: uuid("submission_id").references((): AnyPgColumn => submissions.id, {
      onDelete: "restrict",
    }),
    esPrincipal: boolean("es_principal").notNull().default(false),
    confirmado: boolean("confirmado").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("lead_contactos_valor_idx").on(t.programId, t.tipo, t.valor),
    // ADR 0125: un contacto es del programa de su lead; la base lo impide.
    foreignKey({
      name: "lead_contactos_lead_programa_fk",
      columns: [t.leadId, t.programId],
      foreignColumns: [leads.id, leads.programId],
    }).onDelete("cascade"),
    index("lead_contactos_lead_idx").on(t.leadId),
  ],
);

// ─────────────────────────────────────────────────────────── envios

/**
 * El Envio: una fila por cada vez que alguien lleno el formulario, parcial o
 * completo (ADR 0036). Es el HECHO; el Lead es la persona que lo produjo.
 *
 * Medido el 21-sep: hoy el CRM guarda 4.791 filas donde hubo **6.233 hechos**.
 * 1.146 personas aplicaron mas de una vez y de todas ellas solo sobrevive la
 * ultima. Esta tabla es la que recupera ese historial.
 *
 * **Las ~10 columnas promovidas NO se repiten dentro de `respuestas`** (opcion A'
 * del ADR 0036, correccion de Mani sobre la propuesta original): la union de las
 * dos piezas es la fila completa, nada dos veces. Una copia que nadie declara es
 * una copia que se desincroniza, y este repo ya tiene un ADR entero sobre eso
 * (0024).
 *
 * Un campo se promueve solo si el codigo decide, filtra, indexa o cruza con el. Lo
 * demas entra a `respuestas` con el texto del encabezado como llave, asi que una
 * columna nueva en la hoja **aparece sola** y los envios viejos la tienen ausente.
 */
export const submissions = pgTable(
  "submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /**
     * 🎯 NULLABLE, y no es un descuido. Typeform escribe una fila cuando alguien
     * EMPIEZA el formulario, y un parcial abandonado antes de la pregunta del
     * correo no tiene a que lead colgarse. Ese envio es un hecho real ("alguien
     * abrio el formulario y se fue"), y con `notNull` el sync tendria que tirarlo
     * en silencio, que es justo la clase de perdida invisible de la que este repo
     * ya sangro con el centinela del ano 1.
     *
     * `restrict`: un lead con envios no se borra, o se pierde su historial.
     */
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "restrict" }),
    /**
     * De que intake salio. `restrict` por el ADR 0039: `Forms viejo` se queda como
     * fuente INACTIVA justo para que los envios que la etapa 7 recupere apunten a
     * algo que diga la verdad sobre de donde salieron.
     */
    sourceId: uuid("source_id").notNull().references(() => sources.id, { onDelete: "restrict" }),
    /** El Token de Typeform, o el id del webhook cuando entre Dapta (ADR 0036). */
    token: text("token").notNull(),
    esParcial: boolean("es_parcial").notNull().default(false),
    fechaEnvio: timestamp("fecha_envio", { withTimezone: true }),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    /**
     * El nombre que la persona escribio en ESTE envio. Promovido porque el resumen del
     * lead (`leads.nombre`, lo que busca Personas) se recalcula desde los envios
     * guardados, y `respuestas` no dice cual pregunta es la del nombre (migracion 0033).
     */
    nombre: text("nombre"),
    /**
     * Las otras tres UTM de la plantilla de Pauta (ADR 0062, ticket 116), promovidas por la ingesta
     * y guardadas **como llegaron**, macro sin expandir incluida (`{{ad.name}}`, ADR 0004).
     *
     * - `utmId`: el id del anuncio de Meta, la llave hacia el arbol y el gasto (120).
     * - `utmTerm` y `utmContent` los interpreta SOLO `lib/atribucion/` (ADR 0062, ticket 085): su
     *   significado lo declara el formato del Canal (en `paid_social`, anuncio y placement; en el
     *   `facebook / cpc` historico, conjunto y anuncio; en `closer / referido`, el codigo del
     *   closer). El guardian de `tests/atribucion-emparejador.test.ts` falla si alguien las lee
     *   por fuera.
     *
     * Hasta el 116 (30-sep) el webhook las dejaba en `respuestas`; la migracion 0048 relleno las
     * columnas desde ahi. `utmsDelEnvio` sigue leyendo la llave de `respuestas` si la columna falta.
     */
    utmId: text("utm_id"),
    utmTerm: text("utm_term"),
    utmContent: text("utm_content"),
    /**
     * La variable `estado` que mando el formulario, ya con el hecho de agendar aplicado
     * (`con_calendly` si la pregunta de agenda trae link). Es TEXTO (ticket 117) y se guarda
     * como llego (ADR 0004). Desde el ADR 0069 solo se lee el hecho de agendar
     * (`agendoElEnvio`); el resto del valor ya no decide nada. Nulo si llego vacio: nunca se
     * rellena con un supuesto.
     */
    calificacion: text("calificacion"),
    /** El puntaje (T4); nulo mientras no haya pesos. */
    puntaje: integer("puntaje"),
    /** Etiquetas calculadas por Typeform; el CRM las recibe y muestra sin interpretarlas. */
    leadQuality: text("lead_quality"),
    leadValue: text("lead_value"),
    /** Todas las columnas NO promovidas, con el texto del encabezado como llave. */
    respuestas: jsonb("respuestas"),
    /**
     * Evita recorrer todo el JSON en cada cruce de Calendly (1-dic: minimo 160 ms).
     * Coincidio con la regex anterior por string en las 8.978 filas de produccion.
     */
    calendlyInvitadoUuid: text("calendly_invitado_uuid")
      .generatedAlwaysAs(sql`(regexp_match(respuestas::text, '/invitees/([^/?#[:space:]"''\\\\]+)'))[1]`),
    /**
     * Las llaves de atribucion que quedaron en `respuestas`, con su texto literal: solo las lee `lib/atribucion/`.
     * Guardada porque recorrer el JSON al leer costaba 105 de los 110 ms de leer los envios de un programa (9-dic, ticket 528).
     * `silent` (el ultimo `true`): un JSON que no sea objeto da `[]` y no tumba la ingesta.
     */
    respuestasUtm: jsonb("respuestas_utm")
      .generatedAlwaysAs(sql`jsonb_path_query_array(respuestas, '$.keyvalue() ? (@.key like_regex "^ *(fbclid|utm_content|utm_term|utm_id|ad_id|adset_id|campaign_id) *$" flag "i")', '{}', true)`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    /**
     * Un envio por fuente, token y parcialidad. La fuente va adentro porque quien
     * garantiza la unicidad del token es **la fuente que lo emite**: dos formularios
     * distintos podrian repetir una cadena y un unico global rechazaria un envio
     * legitimo.
     *
     * 🩸 `es_parcial` va adentro desde la 0022. Typeform escribe la parcial y la
     * completa con el MISMO token (880 tokens en uno de los programas, medido el 20-sep), y el
     * ADR 0036 punto 4 manda guardar las dos. Con `(source_id, token)` la segunda
     * chocaba con la primera: el traslado desde la hoja habria reventado o, con un
     * upsert, la completa habria pisado a la parcial y el evento "inicio el form"
     * desaparecia sin un error. Dos parciales del mismo token son VERSIONES del
     * mismo envio: la ingesta las funde (gana la ultima), no son dos hechos.
     */
    uniqueIndex("submissions_fuente_token_idx").on(t.sourceId, t.token, t.esParcial),
    index("submissions_lead_idx").on(t.leadId),
    index("submissions_calendly_invitado_idx")
      .on(t.calendlyInvitadoUuid)
      .where(sql`${t.calendlyInvitadoUuid} is not null`),
    index("submissions_creado_idx").on(t.createdAt),
  ],
);

/**
 * El cuerpo de CADA envio de webhook que llego con la firma buena, tal como llego
 * (Mani, 28-sep; migracion 0034). Es la caja negra: pase lo que pase con el adaptador
 * (una variable nueva, un tipo de pregunta desconocido), el payload original queda y se
 * puede reprocesar. `error` nulo = se proceso bien; con texto = NO se pudo procesar
 * (contenido malo, sin correo, o la ingesta fallo; ticket 106, Mani 27-sep) y la ruta
 * respondio 200 igual, para que el proveedor no reintente en bucle y el lead no se pierda.
 *
 * `cuerpo` es texto y no jsonb a proposito: lo que no se pudo leer puede no ser JSON, y
 * la firma se calcula sobre los bytes exactos.
 *
 * `restrict`: una fuente con sobres no se borra, se desactiva (ADR 0026).
 *
 * Desde la 0039 (ticket 096) guarda tambien los eventos del webhook de CALENDLY, que no
 * son de una fuente sino del programa: `origen = 'calendly'` y `source_id` nulo, y el
 * CHECK ata las dos cosas. `program_id` va en todos (denormalizado, como en
 * `entregas_webhook`): el programa es frontera. La unica excepcion son los avisos de FLUXI
 * (ticket 591), que llegan todos a una direccion de la cuenta: se guardan sin programa, no se
 * adivina, y el mismo CHECK exige que ningun otro origen lo omita.
 */
export const sobresCrudos = pgTable(
  "sobres_crudos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceId: uuid("source_id").references(() => sources.id, { onDelete: "restrict" }),
    programId: uuid("program_id").references(() => programs.id, { onDelete: "restrict" }),
    /** `formulario` (de una fuente), `calendly` y `pago` (del programa, sin fuente) o `fluxi` (de la cuenta, sin programa). */
    origen: text("origen").notNull().default("formulario"),
    cuerpo: text("cuerpo").notNull(),
    /** El id que el proveedor le da al aviso: es lo que para un repetido. Nulo en los orígenes que deduplican lo que producen. */
    eventoId: text("evento_id"),
    /** El proveedor lo mandó como prueba: no habla de una persona real. */
    prueba: boolean("prueba").notNull().default(false),
    /** La conversación de Fluxi cuyo resumen trae este aviso y aún no está en un deal (592). Nulo cuando su nota ya quedó. */
    resumenPendienteDe: text("resumen_pendiente_de"),
    /** Nulo = se proceso bien. Con texto = por que no se pudo procesar. */
    error: text("error"),
    recibidoEn: timestamp("recibido_en", { withTimezone: true }).notNull().defaultNow(),
    /** Nulo mientras nadie lo haya reprocesado. Lo cuenta el aviso de la fuente (107). */
    reprocesadoEn: timestamp("reprocesado_en", { withTimezone: true }),
  },
  (t) => [
    // Pendiente = fallo y nadie lo reproceso. Los que entraron bien no son pendientes.
    index("sobres_crudos_pendientes_idx")
      .on(t.sourceId)
      .where(sql`${t.error} is not null and ${t.reprocesadoEn} is null`),
    uniqueIndex("sobres_crudos_evento_idx")
      .on(t.origen, t.eventoId)
      .where(sql`${t.eventoId} is not null`),
    index("sobres_crudos_resumen_pendiente_idx")
      .on(t.resumenPendienteDe)
      .where(sql`${t.resumenPendienteDe} is not null`),
    check(
      "sobres_crudos_origen_chk",
      sql`(${t.origen} = 'formulario' AND ${t.sourceId} IS NOT NULL AND ${t.programId} IS NOT NULL) OR (${t.origen} in ('calendly', 'pago') AND ${t.sourceId} IS NULL AND ${t.programId} IS NOT NULL) OR (${t.origen} = 'fluxi' AND ${t.sourceId} IS NULL AND ${t.programId} IS NULL)`,
    ),
  ],
);

/**
 * Cada entrega que toca la ruta del webhook, aceptada o rechazada (ticket 110, pedido
 * de Mani del 28-sep): la hora, el codigo HTTP que se respondio, el motivo y, si hubo,
 * el lead. Es lo que antes solo vivia en los logs de Vercel.
 *
 * - Un rechazo (404, 401) se registra **sin cuerpo**: `sobre_id` nulo. `source_id` y
 *   `program_id` quedan nulos si el id de la URL no es una fuente; esas entregas no son
 *   de ningun programa.
 * - `program_id` va denormalizado a proposito (como `lead_contactos`): la pantalla es
 *   por programa y el programa es frontera.
 * - Registrar la entrega NUNCA tumba la ingesta (mismo principio que la caja negra,
 *   ADR 0058). Los rechazos se purgan a los 90 dias; las aceptadas quedan con su sobre.
 */
export const entregasWebhook = pgTable(
  "entregas_webhook",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").references(() => programs.id, { onDelete: "restrict" }),
    sourceId: uuid("source_id").references(() => sources.id, { onDelete: "restrict" }),
    sobreId: uuid("sobre_id").references(() => sobresCrudos.id, { onDelete: "restrict" }),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
    codigoHttp: integer("codigo_http").notNull(),
    motivo: motivoEntregaEnum("motivo").notNull(),
    recibidoEn: timestamp("recibido_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("entregas_webhook_programa_idx").on(t.programId, t.recibidoEn),
    index("entregas_webhook_recibido_idx").on(t.recibidoEn),
    index("entregas_webhook_sobre_idx").on(t.sobreId),
    check("entregas_webhook_codigo_chk", sql`${t.codigoHttp} in (200, 401, 404)`),
  ],
);

// ─────────────────────────────────────────────────────────── deals

/**
 * El Deal: la oportunidad de venderle un programa a un Lead (ADR 0037). Es el
 * objeto central del CRM y **es tambien la venta**: cohorte, owner y
 * fechas viven aqui, y por eso `sales` se disuelve (ticket 038).
 *
 * El ticket lo da el SKU (`precioListaUsd`). Al vender se congela el total como ticket menos
 * descuento en `valorVendidoUsd`; cambiar después el precio del SKU no mueve
 * lo que ya se vendió.
 *
 * Derivados, nunca almacenados (ADR 0037 punto 6, ADR 0024): `abonado`, `saldo`,
 * `es_student` (`etapa in (ganado_parcial, ganado_completo)`) y la comision.
 *
 * ⚠️ `etapa` **no se escribe a mano desde ninguna parte**: el unico camino es
 * `moverEtapa()` de la etapa 2, que valida y escribe `dealEtapaHistorial`. Es la
 * redundancia declarada del modelo (la etapa frente a la suma de abonos) y solo no
 * diverge porque la escribe el sistema.
 */
export const deals = pgTable(
  "deals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id").notNull(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    cohortId: uuid("cohort_id"),
    /**
     * El dueno de la OPORTUNIDAD (ADR 0037, enmienda al ADR 0021). Es FK real a
     * `users` y no el texto copiado del ADR 0011: quien trabaja un deal es siempre
     * una cuenta de la app.
     *
     * Nulo = **Unclaimed**, un estado de primera clase: los deals nacen sin dueno y
     * el closer reclama. El reparto ciego del script desaparece.
     */
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "restrict" }),
    /**
     * ADR 0133 puntos 5 y D5: momento en que S4 convirtió el deal en venta directa
     * de pasarela sin dueño. Solo S4 la escribe y nunca se limpia.
     */
    ventaDirectaEn: timestamp("venta_directa_en", { withTimezone: true }),
    /**
     * Desde cuándo la asignación actual es nueva para su dueño (ticket 201). Nulo = ya la
     * vio, no tiene dueño o es historia anterior al ticket. Cambiar el dueño y esta marca
     * es una sola operación en `lib/deals/cambiar-dueno.ts`.
     */
    ownerNovedadEn: timestamp("owner_novedad_en", { withTimezone: true }),
    /**
     * Cuando el setter marco "Link enviado" (ADR 0076 punto 1). El deal sigue siendo suyo;
     * con esta marca y sin llamada vigente, a 1 dia habil sale la alerta.
     */
    handoffEn: timestamp("handoff_en", { withTimezone: true }),
    etapa: etapaDealEnum("etapa").notNull().default("registrado"),
    /**
     * El Pendiente del deal (ADR 0070): nulo = ninguno. Poner uno no mueve la etapa y todo
     * cambio de etapa lo limpia. Sus datos viven en `fechaSeguimiento` y el motivo de la fila
     * del historial que lo puso. Como `etapa`, solo lo escribe `moverEtapa()`. Nunca vale
     * `proxima_cohorte` (CHECK `deals_pendiente_vigente`, ADR 0153).
     */
    pendiente: pendienteDealEnum("pendiente").$type<PendienteVigente>(),
    /**
     * El acuerdo de pago, como lo conversaron (ADR 0053): *"el otro 30% en tal fecha y
     * el 20% en tal otra"*. Texto libre y opcional: no hay cuotas en v1.
     */
    acuerdoPago: text("acuerdo_pago"),
    /**
     * La fecha limite de pago (ADR 0053). Es la "fecha prometida" que exige Compromiso
     * Verbal, y la cartera vencida es saldo > 0 con esta fecha pasada.
     * Fecha de negocio de Bogota: `date`, sin hora.
     */
    fechaLimitePago: date("fecha_limite_pago"),
    /** Cuando hay que volver a contactarlo: lo exige el pendiente Seguimiento (ADR 0070). */
    fechaSeguimiento: date("fecha_seguimiento"),
    /** Motivo del Cierre Perdido (catalogo, ADR 0015). Obligatorio al cerrar, no aqui. */
    motivoId: uuid("motivo_id").references(() => motivos.id, { onDelete: "restrict" }),
    /** El envio que origino el deal, para atribuir su UTM sin adivinar. */
    submissionOrigenId: uuid("submission_origen_id").references(
      (): AnyPgColumn => submissions.id,
      { onDelete: "restrict" },
    ),
    onboardedAt: timestamp("onboarded_at", { withTimezone: true }),
    /**
     * Lo que de verdad se vendió, en USD: ticket de la cohorte menos el descuento
     * escrito por el closer. Se congela al vender; de aquí salen saldo y Completo.
     */
    valorVendidoUsd: numeric("valor_vendido_usd", { precision: 10, scale: 2 }),
    /**
     * Cortesia (ADR 0071 punto 10): un deal con 100% de descuento. Es Student como
     * cualquiera, pero no cuenta en ventas, ni en la tasa de cierre, ni en la comision, y
     * se ve aparte. El motor acepta valor vendido 0 SOLO con esta marca.
     */
    cortesia: boolean("cortesia").notNull().default(false),
    /**
     * Quien lo creo. **Nulo significa el sync**, igual que `changeLog.userId`: en
     * un movimiento del sistema no hay usuario, y un id inventado ahi seria peor
     * que la ausencia.
     */
    creadoPor: uuid("creado_por").references(() => users.id, { onDelete: "restrict" }),
    /**
     * Anulacion (ADR 0026, extendido a `deals` por el ADR 0038). **Anular NO es
     * Cierre Perdido y por eso no es una etapa numero 11.**
     *
     * Son dos hechos distintos: Cierre Perdido es un resultado del negocio (el lead
     * dijo que no) y CUENTA en el embudo; anulado es una correccion de tecleo (el
     * registro nunca debio existir) y no cuenta en NINGUNA metrica.
     *
     * 🩸 Si se fundieran, un error de dedo se convertiria en una venta perdida y la
     * tasa de conversion mentiria. Y como es una marca ORTOGONAL y no una etapa, al
     * anular no se pierde el dato de en que etapa estaba el deal cuando se descubrio
     * el error.
     */
    anuladoEn: timestamp("anulado_en", { withTimezone: true }),
    anuladoPor: uuid("anulado_por").references(() => users.id, { onDelete: "restrict" }),
    motivoAnulacion: text("motivo_anulacion"),
    /**
     * La fila de la hoja de la que salio un deal historico (ADR 0059 punto 2):
     * `sheets:<programa>:<pestaña>:<llave>`. Nulo para todo deal nativo del CRM.
     *
     * 🩸 Un deal en Completo **no ocupa el cupo** del lead, asi que sin esta huella una
     * segunda corrida de la migracion lo duplicaria sin un solo error. La garantia es
     * el indice unico de abajo, no un `select` previo (ADR 0005).
     */
    huellaMigracion: text("huella_migracion"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // ADR 0125: lead y cohorte son del programa del deal; la base lo impide. Con `cohort_id` nulo
    // la FK no se evalua (MATCH SIMPLE), que es lo correcto: un deal puede no tener cohorte.
    unique("deals_id_programa_uq").on(t.id, t.programId),
    foreignKey({
      name: "deals_lead_programa_fk",
      columns: [t.leadId, t.programId],
      foreignColumns: [leads.id, leads.programId],
    }).onDelete("restrict"),
    foreignKey({
      name: "deals_cohorte_programa_fk",
      columns: [t.cohortId, t.programId],
      foreignColumns: [cohorts.id, cohorts.programId],
    }).onDelete("restrict"),
    check("deals_valor_vendido_no_negativo", sql`${t.valorVendidoUsd} IS NULL OR ${t.valorVendidoUsd} >= 0`),
    // ADR 0153: `proxima_cohorte` es historia; ningun deal vivo lo lleva.
    check("deals_pendiente_vigente", sql`${t.pendiente} IS NULL OR ${t.pendiente} <> 'proxima_cohorte'`),
    uniqueIndex("deals_huella_migracion_idx")
      .on(t.huellaMigracion)
      .where(sql`${t.huellaMigracion} is not null`),
    /**
     * **Maximo un deal ABIERTO por lead y programa** (ADR 0037 punto 1). Indice
     * unico PARCIAL, mismo molde que `cohorts_una_activa_por_programa_idx`: la
     * garantia vive en la base y no en el codigo (ADR 0005).
     *
     * Los cerrados no compiten, y eso es el punto: reaplicar despues de un Cierre
     * Perdido **abre un deal nuevo** y la ficha muestra los anteriores. "Volvio a
     * intentarlo en la cohorte siguiente" pasa a ser un hecho contable en vez de
     * una sobreescritura.
     *
     * 🎯 Y lleva `AND anulado_en IS NULL`, que NO es un detalle: un deal anulado es
     * un registro que nunca debio existir (ADR 0038), asi que no puede seguir
     * ocupando el cupo del lead. Sin esa mitad, un closer que se equivoca de lead y
     * anula el deal **no puede crear el correcto**: la base se lo rechaza por un
     * registro que la app ya declaro inexistente.
     */
    uniqueIndex("deals_uno_abierto_por_lead_y_programa_idx")
      .on(t.leadId, t.programId)
      .where(sql`${t.etapa} not in ('ganado_completo', 'cierre_perdido') and ${t.anuladoEn} is null`),
    index("deals_programa_etapa_idx").on(t.programId, t.etapa),
    index("deals_owner_idx").on(t.ownerUserId),
    index("deals_cohorte_idx").on(t.cohortId),
    // Quien y cuando van juntos, y la garantia vive en la base y no solo en zod (ADR 0005).
    // El motivo es opcional desde el ADR 0117 (Mani, 3-nov), pero nunca texto en blanco:
    // vacio se guarda nulo, no un motivo inventado.
    check(
      "deals_anulacion_completa",
      sql`(${t.anuladoEn} IS NULL AND ${t.anuladoPor} IS NULL AND ${t.motivoAnulacion} IS NULL)
          OR (${t.anuladoEn} IS NOT NULL AND ${t.anuladoPor} IS NOT NULL
              AND (${t.motivoAnulacion} IS NULL OR length(trim(${t.motivoAnulacion})) > 0))`,
    ),
    // Una venta tiene dueno (ticket 391, ADR 0122, auditoria 385 F3-07): un deal vigente en
    // Abonado o Completo sin `owner_user_id` deja la comision sin a quien atribuirla y a
    // "Sin closer" crecer sin error. Un deal ANULADO es un registro que no existio (ADR 0038):
    // puede quedar sin dueno. Las dos etapas de venta son `etapaVendida` (metricas-filtros.ts). Excepcion nombrada (ADR 0122, decision de Mani 8-nov): un deal historico migrado de la hoja (`huella_migracion`) puede quedar sin dueno cuando su closer ya no existe como usuario del programa. Excepción nombrada (ADR 0133 D5): una venta directa de la pasarela (`venta_directa_en`) queda sin dueño para siempre.
    check(
      "deals_venta_con_dueno",
      sql`${t.anuladoEn} IS NOT NULL OR ${t.etapa} NOT IN ('ganado_parcial', 'ganado_completo') OR ${t.ownerUserId} IS NOT NULL OR ${t.huellaMigracion} IS NOT NULL OR ${t.ventaDirectaEn} IS NOT NULL`,
    ),
    // ADR 0133 D5: una venta directa nunca recibe dueño.
    check(
      "deals_venta_directa_sin_dueno",
      sql`${t.ventaDirectaEn} IS NULL OR ${t.ownerUserId} IS NULL`,
    ),
  ],
);

export const dealLineas = pgTable(
  "deal_lineas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id").notNull(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    skuId: uuid("sku_id").notNull(),
    precioListaUsd: numeric("precio_lista_usd", { precision: 10, scale: 2 }).notNull(),
    valorVendidoUsd: numeric("valor_vendido_usd", { precision: 10, scale: 2 }).notNull(),
    asignadaPor: uuid("asignada_por").references(() => users.id, { onDelete: "restrict" }),
    asignadaEn: timestamp("asignada_en", { withTimezone: true }).notNull().defaultNow(),
    anuladaEn: timestamp("anulada_en", { withTimezone: true }),
    anuladaPor: uuid("anulada_por").references(() => users.id, { onDelete: "restrict" }),
  },
  (t) => [
    unique("deal_lineas_id_programa_uq").on(t.id, t.programId),
    foreignKey({
      name: "deal_lineas_deal_programa_fk",
      columns: [t.dealId, t.programId],
      foreignColumns: [deals.id, deals.programId],
    }).onDelete("restrict"),
    foreignKey({
      name: "deal_lineas_sku_programa_fk",
      columns: [t.skuId, t.programId],
      foreignColumns: [skus.id, skus.programId],
    }).onDelete("restrict"),
    check("deal_lineas_valor_vendido_no_negativo", sql`${t.valorVendidoUsd} >= 0`),
    check(
      "deal_lineas_anulacion_completa",
      sql`(${t.anuladaEn} IS NULL AND ${t.anuladaPor} IS NULL)
          OR (${t.anuladaEn} IS NOT NULL AND ${t.anuladaPor} IS NOT NULL)`,
    ),
    index("deal_lineas_deal_idx").on(t.dealId),
    index("deal_lineas_sku_idx").on(t.skuId),
  ],
);

/**
 * Todo movimiento de etapa de un deal (ADR 0037 punto 4, ADR 0042).
 *
 * 🎯 **Se crea AHORA aunque la pantalla no exista.** El dato es el INSTANTE del
 * cambio y no se guarda en ninguna otra parte: sin esta tabla no hay conversion
 * etapa a etapa ni tiempo en etapa, y **no se pueden reconstruir despues**. Es el
 * mismo argumento del ADR 0029 con los 5 enlaces de PayPal que entraron sin rastro
 * el 18-sep y siguen sin el a proposito.
 *
 * Esto NO va a `change_log` (ADR 0042): no es "un campo cambio de X a Y" sino el
 * hecho central del que salen las dos metricas de arriba. Duplicarlo en los dos
 * rastros crearia la divergencia que el invariante 1 del plan prohibe.
 */
export const dealEtapaHistorial = pgTable(
  "deal_etapa_historial",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id").notNull().references(() => deals.id, { onDelete: "restrict" }),
    /** Nulo solo en la primera fila: el deal no venia de ninguna etapa. */
    de: etapaDealEnum("de"),
    a: etapaDealEnum("a").notNull(),
    /**
     * El Pendiente antes y despues del movimiento (ADR 0070 punto 5). Poner, cambiar o
     * quitar un pendiente es un movimiento aunque la etapa no cambie: de aqui sale
     * "cuantos deals pasaron por Re-agenda" y cuanto tardaron.
     */
    pendienteDe: pendienteDealEnum("pendiente_de"),
    pendienteA: pendienteDealEnum("pendiente_a"),
    /** Nulo = lo movio el sistema (el sync, o un abono registrado). */
    userId: uuid("user_id").references(() => users.id, { onDelete: "restrict" }),
    /** Obligatorio para un retroceso y para el Cierre Perdido; lo exige el motor. */
    motivoId: uuid("motivo_id").references(() => motivos.id, { onDelete: "restrict" }),
    /** La reversion que escribio este movimiento (ADR 0117). Con valor, la fila no se deshace. */
    reversionId: uuid("reversion_id").references((): AnyPgColumn => reversiones.id, { onDelete: "restrict" }),
    /**
     * Por que puerta entro el movimiento (411 F2): `app` o `mcp`. Nulo = fila anterior al 13-nov-2026,
     * cuando no se guardaba: no se rellena, porque un rastro inventado se ve igual que el de verdad
     * (ADR 0029). Toda fila nueva la escribe `moverEtapa` con `mov.origen`.
     */
    origen: origenCambioEnum("origen"),
    fecha: timestamp("fecha", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("deal_etapa_historial_deal_idx").on(t.dealId, t.fecha)],
);

/**
 * Contactos y notas sobre un deal (ADR 0037). Un `contacto` con fecha es lo que
 * habilita la entrada a En Contacto; una `nota` humana cuenta como gestión.
 *
 * ⚠️ `canal` es texto por ahora y **esa es una pregunta abierta**: si el equipo
 * tiene que elegirlo de una lista, pasa a ser catalogo del molde (ADR 0012). Se
 * decide en la etapa 4, con la pantalla delante; hoy no hay pantalla que lo llene.
 */
export const dealActividades = pgTable(
  "deal_actividades",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id").notNull().references(() => deals.id, { onDelete: "restrict" }),
    tipo: tipoActividadEnum("tipo").notNull(),
    canal: text("canal"),
    /**
     * Quien la registro. Nulo = el SISTEMA (migracion 0032), como en
     * `deal_etapa_historial.user_id` y `deals.creado_por`: la regla de deals (052) deja
     * una nota cuando la cita de Calendly no esta vigente. El sistema solo deja NOTAS:
     * un contacto siempre es de una persona, y el CHECK de abajo lo garantiza.
     */
    userId: uuid("user_id").references(() => users.id, { onDelete: "restrict" }),
    fecha: timestamp("fecha", { withTimezone: true }).notNull().defaultNow(),
    nota: text("nota"),
    proximoContacto: date("proximo_contacto"),
    pendientePuesto: pendienteDealEnum("pendiente_puesto").$type<PendienteVigente>(),
    /**
     * Una nota o un contacto mal puesto se ANULA (ADR 0117, enmienda al ADR 0026): un contacto
     * habilita En Contacto y cuenta como gestion, asi que lo anulado sale de toda lectura por
     * `vigente(dealActividades)`, igual que `calls`, `deals` y `abonos`.
     */
    anuladoEn: timestamp("anulado_en", { withTimezone: true }),
    anuladoPor: uuid("anulado_por").references(() => users.id, { onDelete: "restrict" }),
    motivoAnulacion: text("motivo_anulacion"),
  },
  (t) => [
    index("deal_actividades_deal_idx").on(t.dealId, t.fecha),
    check("deal_actividades_contacto_con_usuario", sql`${t.tipo} <> 'contacto' OR ${t.userId} IS NOT NULL`),
    // ADR 0153: `proxima_cohorte` es historia; una actividad nueva no lo pone.
    check("deal_actividades_pendiente_vigente", sql`${t.pendientePuesto} IS NULL OR ${t.pendientePuesto} <> 'proxima_cohorte'`),
    check(
      "deal_actividades_anulacion_completa",
      sql`(${t.anuladoEn} IS NULL AND ${t.anuladoPor} IS NULL AND ${t.motivoAnulacion} IS NULL)
          OR (${t.anuladoEn} IS NOT NULL AND ${t.anuladoPor} IS NOT NULL
              AND (${t.motivoAnulacion} IS NULL OR length(trim(${t.motivoAnulacion})) > 0))`,
    ),
  ],
);

/**
 * Las cuotas PACTADAS de un deal (ADR 0041). Cada una con SU monto y SU fecha.
 *
 * 🩸 Por que filas y no `num_cuotas` + una division: la division asume que las
 * cuotas son iguales, y en el momento en que un plan real no lo sea el numero **es
 * falso y no lanza ningun error**. El closer ve "faltan 2 de USD 350" cuando lo
 * pactado fue una de 500 y una de 200, y persigue la plata equivocada.
 *
 * Una cuota es lo **prometido**; un abono es lo **recibido**. No se derivan uno del
 * otro, igual que caja recaudada y ventas cerradas (ADR 0013). Lo abonado y el
 * saldo viven en UN modulo (ADR 0024), `lib/queries/saldo.ts`, que salio con el corte
 * de la migracion 0020 y lo recrea el ticket 060 sobre el deal.
 *
 * El deal NO lleva `num_cuotas`: es `count()` sobre esta tabla.
 *
 * `moneda` vive al lado del monto y nunca se convierte en silencio (restriccion
 * dura de AGENTS.md), igual que en `abonos`.
 */
export const cuotasPactadas = pgTable(
  "cuotas_pactadas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id").notNull().references(() => deals.id, { onDelete: "restrict" }),
    numero: integer("numero").notNull(),
    monto: numeric("monto", { precision: 12, scale: 2 }).notNull(),
    moneda: text("moneda").notNull().default("USD"),
    fechaPactada: date("fecha_pactada").notNull(),
    /**
     * El abono que cumplio esta cuota. `set null` y no `restrict`: cuando un abono
     * se anula (ADR 0026) la cuota vuelve a estar PENDIENTE, que es exactamente lo
     * que dice el ADR 0041. Aqui la referencia si es opcional de verdad.
     */
    abonoId: uuid("abono_id").references((): AnyPgColumn => abonos.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cuotas_pactadas_numero_idx").on(t.dealId, t.numero),
    // La cartera vencida pregunta por esto: cuotas con fecha pasada y sin abono.
    index("cuotas_pactadas_vencimiento_idx").on(t.fechaPactada),
    // Moneda cerrada en la base (ADR 0124): el ticket es en USD y nada se convierte en silencio.
    check("cuotas_pactadas_moneda_chk", sql`${t.moneda} = 'USD'`),
  ],
);

// ─────────────────────────────────────────────────────────── llamadas

export const calls = pgTable(
  "calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /**
     * La llamada cuelga del DEAL, no de la persona (ADR 0037, enmienda al ADR 0010).
     * Una llamada es trabajo sobre una oportunidad concreta, y colgarla de la
     * persona hacia imposible saber a cual de sus deals pertenecia.
     *
     * Nullable mientras la etapa 4 no reescriba el registro y la etapa 7 no migre
     * lo historico: las llamadas de la hoja vieja pueden no tener deal al que
     * apuntar. `restrict` porque borrar un deal con llamadas perderia historia.
     */
    dealId: uuid("deal_id"),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    /**
     * Quien tomo la llamada, como FK real a `users` (ticket 057). Nulo mientras la llamada
     * este sin reclamar (la agendada que crea el sistema).
     */
    closerUserId: uuid("closer_user_id").references(() => users.id, { onDelete: "restrict" }),
    /**
     * El crédito del setter pertenece a la cita que consiguió (ADR 0076, ticket 503).
     * Solo `darDealAlHost` lo escribe y una cita anulada deja de ser la cita de setteo vigente.
     */
    setterUserId: uuid("setter_user_id").references(() => users.id, { onDelete: "restrict" }),
    /** Link de la cita: el de la reunión (Calendly, Meet, Zoom) o, en una de Fluxi, el que la abre allá (592). */
    linkCalendly: text("link_calendly"),
    /** Link de la grabacion. Pegarlo ES decir que la llamada sucedio (ticket 058). */
    linkGrain: text("link_grain"),
    /**
     * El correo de la cuenta de Calendly que hospeda la cita (ticket 096): decide el dueño del
     * deal (la closer host) y se muestra en la llamada suelta. En una cita de Fluxi es el correo de su
     * vendedor (592). Nulo para lo demás.
     */
    calendlyHostEmail: text("calendly_host_email"),
    emailLead: text("email_lead"),
    fechaAgenda: timestamp("fecha_agenda", { withTimezone: true }),
    fechaLlamada: timestamp("fecha_llamada", { withTimezone: true }),
    resultado: resultadoLlamadaEnum("resultado").notNull().default("agendada"),
    /**
     * La confirmación es ortogonal a `resultado`: marcar show o no_show nunca la limpia.
     * Nulo significa que nadie preguntó todavía.
     */
    confirmacion: confirmacionCitaEnum("confirmacion"),
    confirmacionEn: timestamp("confirmacion_en", { withTimezone: true }),
    /** Fecha prometida de un compromiso de pago o nueva cita de una reagendada (ADR 0015). */
    fechaSeguimiento: timestamp("fecha_seguimiento", { withTimezone: true }),
    /** Motivo de perdida como catalogo (ADR 0015). */
    motivoId: uuid("motivo_id").references(() => motivos.id, { onDelete: "restrict" }),
    notas: text("notas"),
    origen: text("origen").notNull().default("sheets"),
    /** Huella de la fila de origen, para no duplicar en cada sync. */
    huellaFila: text("huella_fila"),
    raw: jsonb("raw"),
    /**
     * Anulacion (ADR 0026). **No es un booleano a proposito:** cuando el dinero no
     * cuadra, la pregunta no es "¿esto esta anulado?" sino "¿quien lo anulo, cuando
     * y por que?". Un booleano tira esa respuesta a la basura.
     *
     * `anuladoPor` es una FK a `users` con `restrict`, no texto copiado como
     * `closerId` (ADR 0011): quien anula es siempre una cuenta de la app, nunca una
     * fila importada de la hoja, y perder la atribucion vaciaria la mitad del valor
     * de conservar el registro. El `restrict` es la misma regla del ADR 0026 punto 6:
     * no se borra lo que ya se uso.
     *
     * Lo anulado desaparece de toda metrica por UN predicado (`lib/queries/vigente.ts`),
     * nunca escribiendo `is null` a mano, y sigue viendose tachado en el historial de
     * la persona.
     */
    anuladoEn: timestamp("anulado_en", { withTimezone: true }),
    anuladoPor: uuid("anulado_por").references(() => users.id, { onDelete: "restrict" }),
    motivoAnulacion: text("motivo_anulacion"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // ADR 0125: la llamada es del programa de su deal. Con `deal_id` nulo no se evalua.
    foreignKey({
      name: "calls_deal_programa_fk",
      columns: [t.dealId, t.programId],
      foreignColumns: [deals.id, deals.programId],
    }).onDelete("restrict"),
    index("calls_deal_idx").on(t.dealId),
    index("calls_closer_user_idx").on(t.closerUserId),
    uniqueIndex("calls_una_cita_setteo_vigente_idx")
      .on(t.dealId)
      .where(sql`${t.setterUserId} IS NOT NULL AND ${t.anuladoEn} IS NULL`),
    uniqueIndex("calls_huella_idx").on(t.programId, t.huellaFila),
    // Quien y cuando van juntos, y la garantia vive en la base y no solo en zod (ADR 0005).
    // El motivo es opcional desde el ADR 0117 (Mani, 3-nov), pero nunca texto en blanco:
    // vacio se guarda nulo, no un motivo inventado.
    // Una llamada NATIVA del CRM siempre cuelga de un deal (ticket 057): la garantia vive en la
    // base y no solo en `agregarLlamada` (ADR 0005). Lo que viene de fuera puede no tenerlo: la
    // SUELTA de Calendly o de Fluxi (ADR 0049 punto 6, hasta que un closer la asigna) y la historia de la hoja
    // (origen `sheets`, hasta que la migracion E7 la cuelgue o la deje como rareza).
    // ponytail: el techo es que ADR 0049 pide que la suelta sea la UNICA Call sin deal; cuando
    // termine E7 (ticket 082) y toda llamada de la hoja tenga deal, se aprieta a
    // `deal_id IS NOT NULL OR origen IN ('calendly', 'fluxi')` con una migracion (los datos ya lo cumplirian).
    check("calls_crm_con_deal", sql`${t.dealId} IS NOT NULL OR ${t.origen} <> 'crm'`),
    check(
      "calls_anulacion_completa",
      sql`(${t.anuladoEn} IS NULL AND ${t.anuladoPor} IS NULL AND ${t.motivoAnulacion} IS NULL)
          OR (${t.anuladoEn} IS NOT NULL AND ${t.anuladoPor} IS NOT NULL
              AND (${t.motivoAnulacion} IS NULL OR length(trim(${t.motivoAnulacion})) > 0))`,
    ),
  ],
);

// ─────────────────────────────────────────────────────────── transcripciones de Grain

/**
 * El transcript de una llamada, leido de la pagina publica de su link de Grain (ADR 0112,
 * ticket 328). UNA fila por llamada. Es dato sensible (palabras de un lead): ninguna
 * proyeccion de media la lee, y solo `lib/grain/` y `lib/insights/` la tocan.
 *
 * `crudo` es el objeto `transcript.data` tal como lo sirvio Grain (palabras con tiempos,
 * hablantes y rangos), en texto: se guarda como llego (ADR 0004) y el parser lo interpreta
 * al leer, asi que un arreglo del parser no obliga a releer Grain. Nulo mientras no haya
 * una lectura buena. `error` lleva el codigo tipado de la ultima lectura fallida
 * (`lib/grain/errores.ts`); una lectura buena lo deja nulo. `link_leido` es el link con el
 * que se leyo: si la closer cambia `calls.link_grain`, la fila ya no corresponde y se relee.
 * Se escribe sin `change_log` a proposito (como `submissions` y `sobres_crudos`): es lectura
 * automatica de una fuente externa, no una edicion de alguien, y el crudo pesa cientos de KB.
 */
export const transcripcionesLlamada = pgTable(
  "transcripciones_llamada",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    callId: uuid("call_id").notNull().references(() => calls.id, { onDelete: "restrict" }),
    linkLeido: text("link_leido").notNull(),
    crudo: text("crudo"),
    leidoEn: timestamp("leido_en", { withTimezone: true }),
    error: text("error"),
    /** Lecturas fallidas seguidas con este link; vuelve a 0 con una lectura buena. */
    intentos: integer("intentos").notNull().default(0),
    ultimoIntentoEn: timestamp("ultimo_intento_en", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("transcripciones_llamada_idx").on(t.callId),
    // Una fila es una lectura buena (crudo + leido_en) o un fallo (error), nunca las dos ni ninguna.
    check(
      "transcripciones_llamada_estado_chk",
      sql`(${t.crudo} IS NOT NULL AND ${t.leidoEn} IS NOT NULL AND ${t.error} IS NULL)
          OR (${t.crudo} IS NULL AND ${t.leidoEn} IS NULL AND ${t.error} IS NOT NULL)`,
    ),
    index("transcripciones_llamada_fallidas_idx").on(t.callId).where(sql`${t.error} is not null`),
  ],
);

// ─────────────────────────────────────────────────────────── novedades de Calendly

/**
 * Cola personal de cambios de Calendly (ticket 201). Es un hecho dirigido al dueño que
 * tenía el Deal cuando ocurrió; por eso conserva `user_id` aunque el Deal se reasigne.
 * La app siempre la consulta por usuario + programa: el programa sigue siendo frontera.
 */
export const notificacionesCalendly = pgTable(
  "notificaciones_calendly",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    dealId: uuid("deal_id").notNull().references(() => deals.id, { onDelete: "restrict" }),
    callId: uuid("call_id").notNull().references(() => calls.id, { onDelete: "restrict" }),
    tipo: tipoNotificacionCalendlyEnum("tipo").notNull(),
    /**
     * Identidad durable de la entrega: tipo de Calendly + `created_at` de la entrega +
     * UUID del invitado. Un retry conserva la clave; un ciclo legítimo posterior trae
     * otro `created_at`, incluso si vuelve al mismo estado sobre la misma llamada.
     */
    claveEvento: text("clave_evento").notNull(),
    leidaEn: timestamp("leida_en", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("notificaciones_calendly_evento_idx").on(t.programId, t.tipo, t.claveEvento),
    index("notificaciones_calendly_no_leidas_idx")
      .on(t.userId, t.programId, t.createdAt)
      .where(sql`${t.leidaEn} is null`),
    index("notificaciones_calendly_usuario_programa_idx").on(t.userId, t.programId, t.createdAt),
    index("notificaciones_calendly_deal_idx").on(t.dealId),
    index("notificaciones_calendly_call_idx").on(t.callId),
    check("notificaciones_calendly_clave_no_vacia", sql`length(trim(${t.claveEvento})) > 0`),
  ],
);

// ─────────────────────────────────────────────────────────── archivos y abonos

/**
 * Metadatos de los comprobantes guardados fuera de Postgres (ADR 0085). La fila nace
 * `pendiente` antes de que el navegador suba el objeto y solo pasa a `listo` despues
 * de verificar sus bytes. La ruta no contiene datos personales y es unica en el bucket.
 *
 * `onDelete: "restrict"` en programa y usuario conserva el contexto y la autoria del
 * archivo; un comprobante usado tampoco se puede borrar a traves de su abono.
 */
export const archivos = pgTable(
  "archivos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    ruta: text("ruta").notNull(),
    tipoMime: text("tipo_mime").notNull(),
    bytes: integer("bytes").notNull(),
    sha256: text("sha256"),
    estado: estadoArchivoEnum("estado").notNull().default("pendiente"),
    subidoPorUserId: uuid("subido_por_user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    confirmadoEn: timestamp("confirmado_en", { withTimezone: true }),
    driveFileId: text("drive_file_id"),
    respaldadoEn: timestamp("respaldado_en", { withTimezone: true }),
  },
  (t) => [
    // ADR 0125: destino de la FK compuesta (archivo_id, program_id) de `lead_anexos`.
    unique("archivos_id_programa_uq").on(t.id, t.programId),
    uniqueIndex("archivos_ruta_idx").on(t.ruta),
    index("archivos_estado_created_at_idx").on(t.estado, t.createdAt),
  ],
);

/**
 * Lo que el equipo guarda en una persona: cada fila es UNA nota o UN archivo (el RUT, por ejemplo),
 * sin tope de cantidad. No se edita ni se borra: se quita (`anulado_en`) y se agrega de nuevo.
 */
export const leadAnexos = pgTable(
  "lead_anexos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leadId: uuid("lead_id").notNull(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    nota: text("nota"),
    archivoId: uuid("archivo_id"),
    /** El nombre con que la persona lo subió; en el almacén el archivo solo lleva su id opaco. */
    nombreArchivo: text("nombre_archivo"),
    creadoPor: uuid("creado_por").notNull().references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    anuladoEn: timestamp("anulado_en", { withTimezone: true }),
    anuladoPor: uuid("anulado_por").references(() => users.id, { onDelete: "restrict" }),
  },
  (t) => [
    foreignKey({
      name: "lead_anexos_lead_programa_fk",
      columns: [t.leadId, t.programId],
      foreignColumns: [leads.id, leads.programId],
    }).onDelete("restrict"),
    foreignKey({
      name: "lead_anexos_archivo_programa_fk",
      columns: [t.archivoId, t.programId],
      foreignColumns: [archivos.id, archivos.programId],
    }).onDelete("restrict"),
    uniqueIndex("lead_anexos_archivo_idx").on(t.archivoId).where(sql`${t.archivoId} is not null`),
    index("lead_anexos_lead_idx").on(t.leadId, t.createdAt),
    check("lead_anexos_nota_o_archivo_chk", sql`num_nonnulls(${t.nota}, ${t.archivoId}) = 1`),
    check("lead_anexos_nota_chk", sql`${t.nota} is null or length(trim(${t.nota})) > 0`),
    check("lead_anexos_nombre_chk", sql`(${t.archivoId} is null) = (${t.nombreArchivo} is null)`),
    check("lead_anexos_anulacion_chk", sql`(${t.anuladoEn} is null) = (${t.anuladoPor} is null)`),
  ],
);

/**
 * Un pago recibido sobre un deal (ADR 0013, ADR 0037). Un deal puede tener varios abonos;
 * la **caja recaudada** es la suma de `monto` por fecha del abono, y es una metrica
 * distinta de las ventas cerradas (nunca se deriva una de la otra).
 *
 * `onDelete: "restrict"` en `dealId`: no se puede borrar un deal que ya tiene
 * abonos registrados, para no perder caja huerfana.
 *
 * `moneda` vive al lado del monto para que nunca se convierta en silencio
 * (restriccion dura de AGENTS.md). Por decision de Michael (16-sep) hoy solo entra
 * `USD`; la columna se mantiene para que la moneda siga visible y el esquema zod
 * (`lib/abonos/esquema.ts`) la restringe.
 *
 * `registradoPorUserId` es la identidad de quien cobro (ticket 167). `closerId`
 * queda solo para reconocer la historia importada hasta que el ticket 159 lo retire.
 * `origen` distingue los abonos migrados de Sheets ('sheets') de los
 * nativos de la app ('app', ADR 0010).
 */
export const abonos = pgTable(
  "abonos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /**
     * El abono cuelga del DEAL: el deal ES la venta (ADR 0037 punto 5), asi que el
     * vinculo dejo de necesitar una tabla intermedia. `restrict` por la misma razon
     * de siempre: no se borra un deal que ya recibio plata.
     */
    dealId: uuid("deal_id").notNull(),
    lineaId: uuid("linea_id").notNull().$defaultFn(() => {
      throw new Error("Todo abono nuevo necesita linea_id.");
    }),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    fecha: date("fecha").notNull(),
    monto: numeric("monto", { precision: 12, scale: 2 }).notNull(),
    moneda: text("moneda").notNull().default("USD"),
    /**
     * Los pesos que dice el comprobante cuando el cobro fue en COP (ADR 0161). `monto` sigue siendo lo que el abono
     * vale en USD y es lo único que suman ventas, saldos y caja. Nulo: se cobró en USD, o no se sabe (historia).
     */
    montoCop: numeric("monto_cop", { precision: 14, scale: 2 }),
    plataformaId: uuid("plataforma_id").references(() => plataformasPago.id, { onDelete: "restrict" }),
    /** El link de pago con el que se cobro; la plataforma se deriva de el al escribir. Nulo en abonos viejos. */
    enlacePagoId: uuid("enlace_pago_id").references((): AnyPgColumn => enlacesPago.id, { onDelete: "restrict" }),
    comprobanteUrl: text("comprobante_url"),
    comprobanteArchivoId: uuid("comprobante_archivo_id").references(() => archivos.id, { onDelete: "restrict" }),
    /** Identidad de quien registro el abono. Nula solo para la historia pendiente de relleno. */
    registradoPorUserId: uuid("registrado_por_user_id").references(() => users.id, { onDelete: "restrict" }),
    /** Texto historico para el corte de datos; no identifica abonos nuevos. */
    closerId: text("closer_id"),
    origen: text("origen").notNull().default("app"),
    /** Referencia idempotente asignada por la pasarela; nula para abonos que no nacen allí. */
    referenciaExterna: text("referencia_externa"),
    /** Texto libre del closer; ninguna metrica lo lee (ADR 0113 punto 4). */
    nota: text("nota"),
    /** Anulacion (ADR 0026). Ver la nota completa en `calls`. */
    anuladoEn: timestamp("anulado_en", { withTimezone: true }),
    anuladoPor: uuid("anulado_por").references(() => users.id, { onDelete: "restrict" }),
    motivoAnulacion: text("motivo_anulacion"),
    /** La fila de la hoja de la que salio un abono historico (ADR 0059). Ver `deals.huellaMigracion`. */
    huellaMigracion: text("huella_migracion"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // ADR 0125: el abono es del programa de su deal.
    foreignKey({
      name: "abonos_deal_programa_fk",
      columns: [t.dealId, t.programId],
      foreignColumns: [deals.id, deals.programId],
    }).onDelete("restrict"),
    foreignKey({
      name: "abonos_linea_programa_fk",
      columns: [t.lineaId, t.programId],
      foreignColumns: [dealLineas.id, dealLineas.programId],
    }).onDelete("restrict"),
    uniqueIndex("abonos_huella_migracion_idx")
      .on(t.huellaMigracion)
      .where(sql`${t.huellaMigracion} is not null`),
    uniqueIndex("abonos_origen_referencia_externa_idx")
      .on(t.origen, t.referenciaExterna)
      .where(sql`${t.referenciaExterna} is not null`),
    index("abonos_programa_fecha_idx").on(t.programId, t.fecha),
    index("abonos_deal_idx").on(t.dealId),
    // Moneda cerrada en la base (ADR 0124): COP o USD. La app solo acepta USD hoy (zod); la base deja la puerta
    // abierta a la conversion pendiente y veta el tecleo ("usd", "US$"), que sumaria como otra moneda.
    check("abonos_moneda_chk", sql`${t.moneda} in ('COP', 'USD')`),
    check("abonos_monto_cop_chk", sql`${t.montoCop} is null or (${t.montoCop} > 0 and ${t.moneda} = 'USD')`),
    uniqueIndex("abonos_comprobante_archivo_idx")
      .on(t.comprobanteArchivoId)
      .where(sql`${t.comprobanteArchivoId} is not null`),
    // Quien y cuando van juntos, y la garantia vive en la base y no solo en zod (ADR 0005).
    // El motivo es opcional desde el ADR 0117 (Mani, 3-nov), pero nunca texto en blanco:
    // vacio se guarda nulo, no un motivo inventado.
    check(
      "abonos_anulacion_completa",
      sql`(${t.anuladoEn} IS NULL AND ${t.anuladoPor} IS NULL AND ${t.motivoAnulacion} IS NULL)
          OR (${t.anuladoEn} IS NOT NULL AND ${t.anuladoPor} IS NOT NULL
              AND (${t.motivoAnulacion} IS NULL OR length(trim(${t.motivoAnulacion})) > 0))`,
    ),
  ],
);

/**
 * Plata que entró y después se le devolvió al cliente (ticket 242). NO es un abono negativo: un negativo se sumaría sin
 * querer en cualquier `sum(abonos.monto)` (D-1). Tampoco es anular: anular dice «este pago nunca pasó» y lo saca de toda
 * métrica; la devolución conserva el abono y resta en su propia fecha (D-2). Lo neto lo calcula `lib/queries/saldo.ts`.
 *
 * Sale de una LÍNEA, como el abono, para que los filtros de cohorte y SKU cuenten el dinero por línea; el programa
 * va en las dos FK compuestas (ADR 0125). Una devolución mal tecleada se anula, nunca se borra (ADR 0026).
 */
export const devoluciones = pgTable(
  "devoluciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id").notNull(),
    lineaId: uuid("linea_id").notNull(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    /** Día de Bogotá en que salió la plata: ahí resta de la caja (D-2). */
    fecha: date("fecha").notNull(),
    monto: numeric("monto", { precision: 12, scale: 2 }).notNull(),
    moneda: text("moneda").notNull().default("USD"),
    /** Los pesos que dice el comprobante si se devolvió en COP; igual que en `abonos`, nunca se suman al USD (ADR 0161). */
    montoCop: numeric("monto_cop", { precision: 14, scale: 2 }),
    motivo: text("motivo").notNull(),
    comprobanteUrl: text("comprobante_url"),
    comprobanteArchivoId: uuid("comprobante_archivo_id").references(() => archivos.id, { onDelete: "restrict" }),
    registradoPorUserId: uuid("registrado_por_user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    /** Anulacion (ADR 0026). Ver la nota completa en `calls`. */
    anuladoEn: timestamp("anulado_en", { withTimezone: true }),
    anuladoPor: uuid("anulado_por").references(() => users.id, { onDelete: "restrict" }),
    motivoAnulacion: text("motivo_anulacion"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "devoluciones_deal_programa_fk",
      columns: [t.dealId, t.programId],
      foreignColumns: [deals.id, deals.programId],
    }).onDelete("restrict"),
    foreignKey({
      name: "devoluciones_linea_programa_fk",
      columns: [t.lineaId, t.programId],
      foreignColumns: [dealLineas.id, dealLineas.programId],
    }).onDelete("restrict"),
    index("devoluciones_deal_idx").on(t.dealId),
    index("devoluciones_programa_fecha_idx").on(t.programId, t.fecha),
    uniqueIndex("devoluciones_comprobante_archivo_idx")
      .on(t.comprobanteArchivoId)
      .where(sql`${t.comprobanteArchivoId} is not null`),
    check("devoluciones_monto_chk", sql`${t.monto} > 0`),
    check("devoluciones_moneda_chk", sql`${t.moneda} in ('COP', 'USD')`),
    check("devoluciones_monto_cop_chk", sql`${t.montoCop} is null or (${t.montoCop} > 0 and ${t.moneda} = 'USD')`),
    check("devoluciones_motivo_chk", sql`length(trim(${t.motivo})) > 0`),
    check("devoluciones_comprobante_chk", sql`${t.comprobanteUrl} is not null or ${t.comprobanteArchivoId} is not null`),
    check(
      "devoluciones_anulacion_completa",
      sql`(${t.anuladoEn} IS NULL AND ${t.anuladoPor} IS NULL AND ${t.motivoAnulacion} IS NULL)
          OR (${t.anuladoEn} IS NOT NULL AND ${t.anuladoPor} IS NOT NULL
              AND (${t.motivoAnulacion} IS NULL OR length(trim(${t.motivoAnulacion})) > 0))`,
    ),
  ],
);

// ─────────────────────────────────────────────────────────── migracion

/**
 * Lo que la migracion de las pestañas de gestion no pudo clasificar (ticket 080, ADR
 * 0059): la lista visible en la app. **Una rareza no se anula** (de la hoja si paso,
 * ADR 0038) **y no se adivina** (ADR 0027): queda aqui, con su fila de origen, para
 * que alguien la corrija.
 *
 * - `huella` es la de la fila de la hoja (`sheets:<programa>:<pestaña>:<llave>`), la
 *   misma que llevan `deals`, `abonos` y `calls`: con ella se vuelve a la hoja.
 * - `tipo` es texto y no un `pgEnum`: la lista de casos la sigue cerrando el 080, y la
 *   pantalla solo agrupa y rotula por el. Los valores los fija el tipo del importador.
 * - Los enlaces a lo que SI entro son opcionales: una fila sin correo no tiene lead, y
 *   una con deal vivo no creo deal (ADR 0059 punto 3).
 * - Correr la migracion dos veces no duplica rarezas: indice unico `(huella, tipo)`.
 * - `program_id` va aparte de la huella porque la pantalla es por programa y el
 *   programa es frontera.
 */
export const rarezasMigracion = pgTable(
  "rarezas_migracion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    huella: text("huella").notNull(),
    tipo: text("tipo").notNull(),
    /** Que tiene de raro, en palabras, con el valor de la hoja que lo causo. */
    detalle: text("detalle").notNull(),
    leadId: uuid("lead_id").references(() => leads.id, { onDelete: "restrict" }),
    dealId: uuid("deal_id").references(() => deals.id, { onDelete: "restrict" }),
    abonoId: uuid("abono_id").references(() => abonos.id, { onDelete: "restrict" }),
    callId: uuid("call_id").references(() => calls.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("rarezas_migracion_huella_tipo_idx").on(t.huella, t.tipo),
    index("rarezas_migracion_programa_idx").on(t.programId, t.tipo),
    check("rarezas_migracion_detalle_chk", sql`length(trim(${t.detalle})) > 0`),
  ],
);

// ─────────────────────────────────────────────────────────── sincronizacion

/**
 * Bitacora de cambios. Es el corazon del requisito de "registrar cambios":
 * cada campo que cambia respecto a lo guardado deja una fila aca.
 */
export const changeLog = pgTable(
  "change_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tabla: text("tabla").notNull(),
    registroId: uuid("registro_id"),
    /** Etiqueta legible del registro, para no tener que hacer join al mostrar. */
    etiqueta: text("etiqueta"),
    campo: text("campo").notNull(),
    valorAnterior: text("valor_anterior"),
    valorNuevo: text("valor_nuevo"),
    detectadoEn: timestamp("detectado_en", { withTimezone: true }).notNull().defaultNow(),
    origen: origenCambioEnum("origen").notNull().default("sync"),
    /**
     * Quien hizo el cambio desde la app. Nullable a proposito: en los cambios del
     * sync no hay usuario (`null`). El molde de catalogo (ADR 0012) lo llena, y
     * los cambios de catálogo necesitan auditar quién creó cada fila. `set null`
     * para no perder la bitácora si algún
     * dia se desactiva/borra al usuario.
     */
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    /** La reversion que escribio esta fila (ADR 0117). Con valor, la fila no se deshace. */
    reversionId: uuid("reversion_id").references((): AnyPgColumn => reversiones.id, { onDelete: "restrict" }),
    /** Igual en todas las filas que escribio una misma anulacion, para deshacerla entera. Nulo en las anteriores a la columna. */
    operacionId: uuid("operacion_id"),
  },
  (t) => [
    index("change_log_detectado_idx").on(t.detectadoEn),
    index("change_log_registro_idx").on(t.registroId),
  ],
);

/**
 * Cada "Deshacer" del log de un deal (ADR 0117): quien, cuando, que evento y el motivo, que
 * es OPCIONAL y texto libre (Mani, 3-nov). Las filas que escribe el deshacer en `change_log` y
 * `deal_etapa_historial` llevan este id, y por eso no se deshacen a su vez.
 *
 * `eventoId` es el id de la fila de `deal_etapa_historial` (tipo `etapa`) o el de la PRIMERA
 * fila de `change_log` del grupo (tipo `cambio`). Nulo solo en una correccion de etapa pedida
 * desde la ficha sin escoger fila. El indice unico parcial garantiza que un evento se deshace
 * una sola vez (ADR 0005): la reja vive en la base, no en el codigo.
 */
export const reversiones = pgTable(
  "reversiones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    dealId: uuid("deal_id").notNull().references(() => deals.id, { onDelete: "restrict" }),
    eventoTipo: tipoEventoReversionEnum("evento_tipo").notNull(),
    eventoId: uuid("evento_id"),
    motivo: text("motivo"),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    fecha: timestamp("fecha", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("reversiones_deal_idx").on(t.dealId, t.fecha),
    uniqueIndex("reversiones_evento_idx").on(t.eventoTipo, t.eventoId).where(sql`${t.eventoId} IS NOT NULL`),
    check("reversiones_motivo_no_vacio", sql`${t.motivo} IS NULL OR length(trim(${t.motivo})) > 0`),
    check("reversiones_cambio_con_evento", sql`${t.eventoTipo} <> 'cambio' OR ${t.eventoId} IS NOT NULL`),
  ],
);

// ─────────────────────────────────────────────────────────── catalogos

/**
 * Plataformas de pago (PayPal, MercadoPago, ...). Primera entidad del molde de
 * catalogo (ADR 0012): instancia editable desde la app, nunca un enum. El codigo
 * no decide nada segun su valor, asi que vive como fila.
 */
export const plataformasPago = pgTable(
  "plataformas_pago",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nombre: text("nombre").notNull(),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // Unicidad del nombre SIN distinguir mayusculas: 'Paypal' y 'PayPal' no pueden
  // partir las metricas en dos plataformas distintas.
  (t) => [uniqueIndex("plataformas_pago_nombre_idx").on(sql`lower(${t.nombre})`)],
);

/**
 * Que programas sirve cada plataforma de pago (ADR 0034). Tabla puente, no una
 * columna `program_id` en `plataformas_pago`, y la razon no es de estilo:
 *
 * `plataformas_pago` tiene un indice unico sobre `lower(nombre)` para que 'Paypal'
 * y 'PayPal' no partan las metricas en dos plataformas distintas. Una columna
 * `program_id` obligaria a aflojar ese indice a unico POR programa, y PayPal pasaria
 * a ser dos filas con dos ids: el dia que una consulta agrupe caja por plataforma
 * mostraria dos medios de pago donde hay uno, **sin lanzar ningun error**. Con la
 * tabla puente el indice queda intacto y PayPal sirviendo a los dos programas son
 * dos vinculos.
 *
 * Sin columna `activo`, a diferencia de `miembros_programa`: alli existe porque una
 * membresia se suspende sin perder el historial y `exigirAccesoAlPrograma` la
 * consulta. Aqui no hay nada que preguntar: una plataforma que deja de servir a un
 * programa simplemente no tiene el vinculo, y la fila no la referencia nadie.
 *
 * ⚠️ Lo que esta tabla NO puede garantizar: que toda plataforma tenga al menos un
 * vinculo (ADR 0034 punto 2). Al insertar la plataforma todavia no hay vinculo, asi que
 * esa cardinalidad minima vive en `lib/catalogo/plataformas.ts` y su esquema zod,
 * igual que `parsearEntradaUsuario` ya exige que un closer traiga al menos un
 * programa. La UNICIDAD si la garantiza la base, que es lo que manda el ADR 0005.
 */
export const plataformasPrograma = pgTable(
  "plataformas_programa",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    plataformaId: uuid("plataforma_id")
      .notNull()
      .references(() => plataformasPago.id, { onDelete: "cascade" }),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("plataformas_programa_par_idx").on(t.plataformaId, t.programId)],
);

/**
 * Motivos de perdida de una llamada (dinero, horario, sin fit, ...). Catalogo del
 * molde (ADR 0012, ADR 0015): el equipo los descubre sobre la marcha y el reporte
 * los agrupa, asi que son instancia editable, no un enum.
 */
export const motivos = pgTable(
  "motivos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nombre: text("nombre").notNull(),
    /** Todos los motivos que existian antes del 27-sep eran de perdida (ADR 0015). */
    tipo: tipoMotivoEnum("tipo").notNull().default("perdida"),
    pideTexto: boolean("pide_texto").notNull().default(false),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // El mismo nombre puede vivir en dos listas ("Sin dinero" se pierde o se echa atras).
  (t) => [uniqueIndex("motivos_tipo_nombre_idx").on(t.tipo, sql`lower(${t.nombre})`)],
);

/** Quién produce un tipo de contenido (ADR 0164 punto 5). Es lo único del tipo con lo que decide el código. */
export const claseDeContenidoEnum = pgEnum("clase_de_contenido", ["se_edita", "se_disena", "la_sube_el_creador"]);

/**
 * Tipos de pieza de contenido (ADR 0110, ADR 0164): catálogo editable por media. `parte_utm` va aparte del nombre para
 * que renombrar un tipo no cambie links ya publicados (`link-de-pieza.ts` arma el link con ella).
 */
export const tiposPieza = pgTable(
  "tipos_pieza",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nombre: text("nombre").notNull(),
    parteUtm: text("parte_utm").notNull(),
    clase: claseDeContenidoEnum("clase").notNull(),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("tipos_pieza_nombre_idx").on(sql`lower(${t.nombre})`),
    uniqueIndex("tipos_pieza_parte_utm_idx").on(t.parteUtm),
    // La forma que devuelve `sanearUtm`: el link la lleva tal cual.
    check("tipos_pieza_parte_utm_forma", sql`${t.parteUtm} ~ '^[a-z0-9]+(_[a-z0-9]+)*$'`),
  ],
);

/**
 * El creador (ticket 316, ADR 0110): catalogo de quien publica contenido. `program_id` es
 * OPCIONAL: un creador sin programa tiene pipeline pero no link, escalera ni insights.
 * `cuentas` = `{ "<red>": "<handle>" }`, solo informativo.
 */
export const creadores = pgTable(
  "creadores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    nombre: text("nombre").notNull(),
    slug: text("slug").notNull(),
    cuentas: jsonb("cuentas").notNull().default({}),
    programId: uuid("program_id").references(() => programs.id, { onDelete: "restrict" }),
    /** Quién de media lo lleva. */
    encargadoId: uuid("encargado_id").references(() => users.id, { onDelete: "restrict" }),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("creadores_slug_idx").on(sql`lower(${t.slug})`),
    index("creadores_programa_idx").on(t.programId),
  ],
);

/**
 * Un espacio de publicación de un creador (ticket 334, ADR 0164 punto 5). Es solo identidad: su nombre, su hora y sus tipos los
 * dice cada norma. Así, un cambio de un solo día sigue apuntando al mismo espacio aunque otra norma releve a la que lo creó.
 */
export const parrillaEspacios = pgTable(
  "parrilla_espacios",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creadorId: uuid("creador_id").notNull().references(() => creadores.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("parrilla_espacios_id_creador_uq").on(t.id, t.creadorId)],
);

/**
 * La semana tipo de un creador, desde una fecha. Una norma nueva no edita la anterior: la releva. `hasta` es inclusive; nula, rige
 * hasta que otra la releve. Cuál rige cada día no se guarda.
 */
export const parrillaNormas = pgTable(
  "parrilla_normas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creadorId: uuid("creador_id").notNull().references(() => creadores.id, { onDelete: "restrict" }),
    desde: date("desde").notNull(),
    hasta: date("hasta"),
    creadaPor: uuid("creada_por").references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("parrilla_normas_id_creador_uq").on(t.id, t.creadorId),
    // Dos normas pueden empezar el mismo día (la abierta y una temporada), pero no con el mismo fin: no se sabría cuál rige.
    unique("parrilla_normas_periodo_uq").on(t.creadorId, t.desde, t.hasta).nullsNotDistinct(),
    check("parrilla_normas_fechas", sql`${t.hasta} IS NULL OR ${t.hasta} >= ${t.desde}`),
  ],
);

/** Cómo se llama y a qué hora va un espacio mientras rige esa norma. `hora` es 'HH:MM' en 24 horas, hora de Bogotá. */
export const parrillaNormaEspacios = pgTable(
  "parrilla_norma_espacios",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creadorId: uuid("creador_id").notNull().references(() => creadores.id, { onDelete: "restrict" }),
    normaId: uuid("norma_id").notNull(),
    espacioId: uuid("espacio_id").notNull(),
    nombre: text("nombre").notNull(),
    hora: text("hora").notNull(),
  },
  (t) => [
    unique("parrilla_norma_espacios_uq").on(t.normaId, t.espacioId, t.creadorId),
    foreignKey({
      name: "parrilla_norma_espacios_norma_fk",
      columns: [t.normaId, t.creadorId],
      foreignColumns: [parrillaNormas.id, parrillaNormas.creadorId],
    }).onDelete("cascade"),
    foreignKey({
      name: "parrilla_norma_espacios_espacio_fk",
      columns: [t.espacioId, t.creadorId],
      foreignColumns: [parrillaEspacios.id, parrillaEspacios.creadorId],
    }).onDelete("restrict"),
    check("parrilla_norma_espacios_nombre", sql`length(trim(${t.nombre})) > 0`),
    check("parrilla_norma_espacios_hora", sql`${t.hora} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
  ],
);

/** Qué tipo va en un espacio cada día de la semana (0=domingo..6=sábado, como `diaDeLaSemana`). Sin fila, ese día no hay espacio. */
export const parrillaNormaTipos = pgTable(
  "parrilla_norma_tipos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creadorId: uuid("creador_id").notNull().references(() => creadores.id, { onDelete: "restrict" }),
    normaId: uuid("norma_id").notNull(),
    espacioId: uuid("espacio_id").notNull(),
    diaSemana: integer("dia_semana").notNull(),
    tipoId: uuid("tipo_id").notNull().references(() => tiposPieza.id, { onDelete: "restrict" }),
  },
  (t) => [
    unique("parrilla_norma_tipos_dia_uq").on(t.normaId, t.espacioId, t.diaSemana),
    foreignKey({
      name: "parrilla_norma_tipos_espacio_fk",
      columns: [t.normaId, t.espacioId, t.creadorId],
      foreignColumns: [parrillaNormaEspacios.normaId, parrillaNormaEspacios.espacioId, parrillaNormaEspacios.creadorId],
    }).onDelete("cascade"),
    check("parrilla_norma_tipos_dia_semana", sql`${t.diaSemana} BETWEEN 0 AND 6`),
  ],
);

/** Cómo queda un espacio en UNA fecha, diga lo que diga la norma: lo abre, lo cambia o, con `tipo_id` nulo, lo cierra. */
export const parrillaCambiosDeUnDia = pgTable(
  "parrilla_cambios_de_un_dia",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creadorId: uuid("creador_id").notNull().references(() => creadores.id, { onDelete: "restrict" }),
    espacioId: uuid("espacio_id").notNull(),
    fecha: date("fecha").notNull(),
    nombre: text("nombre").notNull(),
    hora: text("hora").notNull(),
    tipoId: uuid("tipo_id").references(() => tiposPieza.id, { onDelete: "restrict" }),
    creadoPor: uuid("creado_por").references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("parrilla_cambios_de_un_dia_uq").on(t.espacioId, t.fecha),
    index("parrilla_cambios_de_un_dia_creador_fecha_idx").on(t.creadorId, t.fecha),
    foreignKey({
      name: "parrilla_cambios_de_un_dia_espacio_fk",
      columns: [t.espacioId, t.creadorId],
      foreignColumns: [parrillaEspacios.id, parrillaEspacios.creadorId],
    }).onDelete("restrict"),
    check("parrilla_cambios_de_un_dia_nombre", sql`length(trim(${t.nombre})) > 0`),
    check("parrilla_cambios_de_un_dia_hora", sql`${t.hora} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
  ],
);

/** Qué hace la agenda cuando a un espacio le falta una pieza de su tipo: usar otra de la misma clase o dejarlo vacío. */
export const siFaltaTipoEnum = pgEnum("si_falta_tipo", ["usar_otro", "dejar_vacio"]);

/** Las reglas con que se agenda la parrilla de todos los creadores. Una sola fila, que nace con la migración: se edita, no se crea. */
export const parrillaReglas = pgTable(
  "parrilla_reglas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Días hábiles entre la grabación y que el crudo le llegue al editor. */
    diasParaElCrudo: integer("dias_para_el_crudo").notNull(),
    /** Días entre que se entrega el editado y se puede publicar. */
    diasParaPublicar: integer("dias_para_publicar").notNull(),
    siFaltaTipo: siFaltaTipoEnum("si_falta_tipo").notNull(),
  },
  (t) => [
    uniqueIndex("parrilla_reglas_una_fila_idx").on(sql`(true)`),
    check("parrilla_reglas_dias_para_el_crudo", sql`${t.diasParaElCrudo} BETWEEN 0 AND 30`),
    check("parrilla_reglas_dias_para_publicar", sql`${t.diasParaPublicar} BETWEEN 0 AND 30`),
  ],
);

/**
 * La sesión en que un creador graba varios guiones de corrido (ADR 0164 punto 3). Si ya se confirmó no se guarda: lo está
 * cuando cada guion suyo tiene su pieza o su motivo. Se anula, no se borra (ADR 0026).
 */
export const grabaciones = pgTable(
  "grabaciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creadorId: uuid("creador_id").notNull().references(() => creadores.id, { onDelete: "restrict" }),
    fecha: date("fecha").notNull(),
    /** Quién graba y sube la carpeta: audiovisual solo ve las suyas. */
    audiovisualId: uuid("audiovisual_id").references(() => users.id, { onDelete: "restrict" }),
    creadaPor: uuid("creada_por").references(() => users.id, { onDelete: "restrict" }),
    anuladoEn: timestamp("anulado_en", { withTimezone: true }),
    anuladoPor: uuid("anulado_por").references(() => users.id, { onDelete: "restrict" }),
    motivoAnulacion: text("motivo_anulacion"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("grabaciones_id_creador_uq").on(t.id, t.creadorId),
    index("grabaciones_creador_idx").on(t.creadorId),
    index("grabaciones_audiovisual_idx").on(t.audiovisualId),
  ],
);

/**
 * Un crudo de la grabación: el link a la carpeta de Drive con sus cámaras y su audio (ADR 0164 puntos 3 y 4). La pieza copia el link
 * con sus minutos.
 */
export const crudos = pgTable(
  "crudos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    grabacionId: uuid("grabacion_id").notNull().references(() => grabaciones.id, { onDelete: "restrict" }),
    url: text("url").notNull(),
    subidoPor: uuid("subido_por").notNull().references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("crudos_grabacion_url_uq").on(t.grabacionId, t.url)],
);

export const ESTADOS_DE_CRUCE = ["en_cola", "oyendo", "cruzando", "listo", "fallo"] as const;

/**
 * El cruce de un crudo con los guiones de su grabación (ticket 582): el trabajo en segundo plano y su propuesta. Es solo una propuesta:
 * lo que se grabó lo dicen las piezas, y eso lo confirma media. Se puede repetir sin costo mientras los videos sean los mismos: lo
 * pagado vive en `tramos_oidos`.
 */
export const crucesDeCrudo = pgTable(
  "cruces_de_crudo",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    crudoId: uuid("crudo_id").notNull().references(() => crudos.id, { onDelete: "cascade" }),
    /** El link con que se pidió: si después lo corrigen, este cruce ya no es de ese crudo. */
    url: text("url").notNull(),
    pedidoPor: uuid("pedido_por").notNull().references(() => users.id, { onDelete: "restrict" }),
    pedidoEn: timestamp("pedido_en", { withTimezone: true }).notNull().defaultNow(),
    estado: text("estado", { enum: ESTADOS_DE_CRUCE }).notNull().default("en_cola"),
    /** Por qué falló o qué está esperando, en palabras para media. */
    motivo: text("motivo"),
    /** Cuando un trabajador lo tomó. Solo quien conserva este mismo valor puede escribir. */
    reclamadoEn: timestamp("reclamado_en", { withTimezone: true }),
    intentos: integer("intentos").notNull().default(0),
    archivos: jsonb("archivos").$type<ArchivoDelCrudo[]>(),
    /** Al repetir la búsqueda, la anterior sigue aquí hasta tener la nueva. */
    propuesta: jsonb("propuesta").$type<Propuesta>(),
    terminadoEn: timestamp("terminado_en", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("cruces_de_crudo_crudo_idx").on(t.crudoId),
    index("cruces_de_crudo_cola_idx").on(t.pedidoEn).where(sql`${t.estado} IN ('en_cola', 'oyendo', 'cruzando')`),
    check("cruces_de_crudo_estado_chk", sql`${t.estado} IN ('en_cola', 'oyendo', 'cruzando', 'listo', 'fallo')`),
    check("cruces_de_crudo_listo_con_propuesta", sql`${t.estado} <> 'listo' OR ${t.propuesta} IS NOT NULL`),
    check("cruces_de_crudo_fallo_con_motivo", sql`${t.estado} <> 'fallo' OR ${t.motivo} IS NOT NULL`),
  ],
);

/**
 * Lo que se dijo en un tramo de un video, con la hora de cada palabra. Es lo que se paga: se guarda apenas llega y no se vuelve a pedir.
 * La llave es la huella del contenido, así que copiar el video a otra carpeta no lo vuelve a cobrar. El audio no se guarda.
 */
export const tramosOidos = pgTable(
  "tramos_oidos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    huella: text("huella").notNull(),
    desdeSeg: integer("desde_seg").notNull(),
    palabras: jsonb("palabras").$type<Palabra[]>().notNull(),
    /** Donde suena alguien y no hubo texto: falta volver a oírlo. */
    huecosPorOir: jsonb("huecos_por_oir").$type<[desde: number, hasta: number][]>().notNull(),
    /** Los que se volvieron a oír y tampoco dieron texto. */
    huecos: jsonb("huecos").$type<[desde: number, hasta: number][]>().notNull(),
    servicio: text("servicio").notNull(),
    costoUsd: numeric("costo_usd").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("tramos_oidos_tramo_idx").on(t.huella, t.desdeSeg)],
);

export const origenDeGuionEnum = pgEnum("origen_de_guion", ["cockpit", "instagram", "idea_del_creador"]);
export const claseDeGuionEnum = pgEnum("clase_de_guion", ["guion", "pregunta", "anuncio"]);

/**
 * El guion que se lleva a grabar, uno por video (ADR 0164). Aparte de `guiones_limpios`, que se reescribe al rehacerlo:
 * lo que ya se grabó no puede cambiar solo. El video de referencia usa la llave de los demás videos, `(red, external_id)`.
 */
export const guiones = pgTable(
  "guiones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creadorId: uuid("creador_id").notNull().references(() => creadores.id, { onDelete: "restrict" }),
    titulo: text("titulo").notNull(),
    texto: text("texto").notNull(),
    origen: origenDeGuionEnum("origen").notNull(),
    videoRed: text("video_red"),
    videoExternalId: text("video_external_id"),
    videoUrl: text("video_url"),
    grabacionId: uuid("grabacion_id"),
    /** Por qué no se grabó, con las palabras de media. Solo se lee: si se vuelve a ofrecer lo dice `volver_a_proponer` (ADR 0166). */
    motivoNoGrabado: text("motivo_no_grabado"),
    volverAProponer: boolean("volver_a_proponer").notNull().default(true),
    /** En una pregunta, `texto` es solo la pregunta: la respuesta no está escrita. */
    clase: claseDeGuionEnum("clase").notNull().default("guion"),
    /** Su lugar en ESTA grabación, no el número que se muestra. Vacío en los de antes de la columna: van primero, por hora de creación. */
    puesto: integer("puesto"),
    /** Lo que el equipo anotó de ESTA grabación («C0093 - 0:31»). Pista para leer: no decide nada, puede estar mal. */
    notasDelCrudo: text("notas_del_crudo"),
    creadoPor: uuid("creado_por").references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("guiones_id_creador_uq").on(t.id, t.creadorId),
    index("guiones_creador_idx").on(t.creadorId),
    // Un guion solo va a una grabación de su mismo creador.
    foreignKey({
      name: "guiones_grabacion_creador_fk",
      columns: [t.grabacionId, t.creadorId],
      foreignColumns: [grabaciones.id, grabaciones.creadorId],
    }).onDelete("restrict"),
    check("guiones_con_texto", sql`length(trim(${t.titulo})) > 0 AND length(trim(${t.texto})) > 0`),
    check("guiones_video_completo", sql`(${t.videoRed} IS NULL) = (${t.videoExternalId} IS NULL)`),
    check("guiones_motivo_con_grabacion", sql`${t.motivoNoGrabado} IS NULL OR ${t.grabacionId} IS NOT NULL`),
    check("guiones_motivo_con_texto", sql`length(trim(${t.motivoNoGrabado})) > 0`),
    unique("guiones_grabacion_puesto_uq").on(t.grabacionId, t.puesto),
    check("guiones_puesto_con_grabacion", sql`${t.puesto} IS NULL OR (${t.grabacionId} IS NOT NULL AND ${t.puesto} > 0)`),
    check("guiones_notas_con_grabacion", sql`${t.notasDelCrudo} IS NULL OR (${t.grabacionId} IS NOT NULL AND length(trim(${t.notasDelCrudo})) > 0)`),
  ],
);

/**
 * La pieza de contenido (ticket 316, ADR 0110): lo que se publica y vuelve con sus leads.
 * `program_id` es el del creador (o nulo) y NO cambia. `permanente` es el link fijo del creador (una por
 * creador y red) y nunca lleva fecha; las demás la reciben al agendarse. `codigo` es opaco y lo genera el
 * servidor: viaja en `utm_content` (ADR 0108). Se anula, no se borra (ADR 0026).
 *
 * El estado no se guarda: sale de los hechos (ADR 0164 punto 1), y cada hecho exige aquí su prueba. Pedir una
 * corrección vacía juntos fecha y autor de editada y de aprobada (quién la había entregado queda en `change_log`); el
 * link del editado puede quedarse.
 */
export const piezas = pgTable(
  "piezas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").references(() => programs.id, { onDelete: "restrict" }),
    creadorId: uuid("creador_id").notNull().references(() => creadores.id, { onDelete: "restrict" }),
    tipoId: uuid("tipo_id").notNull().references(() => tiposPieza.id, { onDelete: "restrict" }),
    /** El nombre que le pone media para reconocerla ("Reel de la objeción del precio"). Solo se muestra: no viaja en el UTM. */
    nombre: text("nombre").notNull(),
    /**
     * SOLO del link fijo: su red, o nula si sirve para cualquiera. Las demás tienen las suyas en `pieza_redes` (ADR 0166).
     * Nadie la lee directo: las redes de una pieza las responde `lib/media/redes-de-pieza.ts`.
     */
    red: text("red"),
    cta: text("cta"),
    fechaPublicacion: date("fecha_publicacion"),
    /** El espacio de ese día, si una persona la puso ahí o si ya se publicó en él. Nulo: la agenda la acomoda sola. */
    espacioId: uuid("espacio_id"),
    permanente: boolean("permanente").notNull().default(false),
    codigo: text("codigo").notNull(),
    guionId: uuid("guion_id"),
    /** La carpeta del crudo en el Drive de audiovisual, y desde qué segundo hasta cuál está esta pieza. */
    crudoUrl: text("crudo_url"),
    /** En qué video de esa carpeta quedó, si lo dijo el cruce. */
    crudoVideoId: text("crudo_video_id"),
    crudoVideoNombre: text("crudo_video_nombre"),
    crudoDesdeSeg: integer("crudo_desde_seg"),
    crudoHastaSeg: integer("crudo_hasta_seg"),
    editorId: uuid("editor_id").references(() => users.id, { onDelete: "restrict" }),
    enviadaEn: timestamp("enviada_en", { withTimezone: true }),
    enviadaPor: uuid("enviada_por").references(() => users.id, { onDelete: "restrict" }),
    /** Su puesto en la cola de su editor, que decide media (580). Dos iguales se desempatan por fecha de envío. */
    ordenEnCola: integer("orden_en_cola"),
    /** El video editado, en Frame. */
    editadoUrl: text("editado_url"),
    editadaEn: timestamp("editada_en", { withTimezone: true }),
    /** Quién registró la entrega: el editor, o media por él. Nulo si la registró el sistema. */
    editadaPor: uuid("editada_por").references(() => users.id, { onDelete: "restrict" }),
    aprobadaEn: timestamp("aprobada_en", { withTimezone: true }),
    aprobadaPor: uuid("aprobada_por").references(() => users.id, { onDelete: "restrict" }),
    /** Lo que pidió la última corrección. Se queda al volver a entregar, para comparar. */
    notaDeCorreccion: text("nota_de_correccion"),
    copy: text("copy"),
    publicadaEn: timestamp("publicada_en", { withTimezone: true }),
    creadaPor: uuid("creada_por").references(() => users.id, { onDelete: "restrict" }),
    anuladoEn: timestamp("anulado_en", { withTimezone: true }),
    anuladoPor: uuid("anulado_por").references(() => users.id, { onDelete: "restrict" }),
    motivoAnulacion: text("motivo_anulacion"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("piezas_codigo_idx").on(t.codigo),
    // Una permanente activa por creador y red, y una "sin red" (red nula) por creador (ADR 0110 punto 4, enmendado).
    uniqueIndex("piezas_permanente_idx")
      .on(t.creadorId, sql`coalesce(${t.red}, '')`)
      .where(sql`${t.permanente} AND ${t.anuladoEn} IS NULL`),
    index("piezas_programa_idx").on(t.programId),
    index("piezas_creador_idx").on(t.creadorId),
    index("piezas_guion_idx").on(t.guionId),
    index("piezas_editor_idx").on(t.editorId),
    // Una pieza solo lleva un guion de su mismo creador. Dos piezas pueden compartirlo (final orgánico y final de venta).
    foreignKey({
      name: "piezas_guion_creador_fk",
      columns: [t.guionId, t.creadorId],
      foreignColumns: [guiones.id, guiones.creadorId],
    }).onDelete("restrict"),
    foreignKey({
      name: "piezas_espacio_creador_fk",
      columns: [t.espacioId, t.creadorId],
      foreignColumns: [parrillaEspacios.id, parrillaEspacios.creadorId],
    }).onDelete("restrict"),
    uniqueIndex("piezas_espacio_fecha_idx")
      .on(t.espacioId, t.fechaPublicacion)
      .where(sql`${t.espacioId} IS NOT NULL AND ${t.anuladoEn} IS NULL`),
    check("piezas_espacio_con_fecha", sql`${t.espacioId} IS NULL OR ${t.fechaPublicacion} IS NOT NULL`),
    check("piezas_permanente_sin_fecha", sql`NOT ${t.permanente} OR ${t.fechaPublicacion} IS NULL`),
    check("piezas_red_solo_permanente", sql`${t.permanente} OR ${t.red} IS NULL`),
    check(
      "piezas_crudo_tramo",
      sql`(${t.crudoDesdeSeg} IS NULL OR (${t.crudoUrl} IS NOT NULL AND ${t.crudoDesdeSeg} >= 0))
          AND (${t.crudoHastaSeg} IS NULL OR (${t.crudoDesdeSeg} IS NOT NULL AND ${t.crudoHastaSeg} > ${t.crudoDesdeSeg}))`,
    ),
    check(
      "piezas_crudo_video",
      sql`(${t.crudoVideoId} IS NULL) = (${t.crudoVideoNombre} IS NULL) AND (${t.crudoVideoId} IS NULL OR ${t.crudoUrl} IS NOT NULL)`,
    ),
    check(
      "piezas_enviada_completa",
      sql`(${t.enviadaEn} IS NULL) = (${t.enviadaPor} IS NULL) AND (${t.enviadaEn} IS NULL OR ${t.editorId} IS NOT NULL)`,
    ),
    check(
      "piezas_editada_completa",
      sql`(${t.editadaEn} IS NULL OR ${t.editadoUrl} IS NOT NULL) AND (${t.editadaPor} IS NULL OR ${t.editadaEn} IS NOT NULL)`,
    ),
    check("piezas_orden_con_envio", sql`${t.ordenEnCola} IS NULL OR ${t.enviadaEn} IS NOT NULL`),
    check("piezas_aprobada_completa", sql`(${t.aprobadaEn} IS NULL) = (${t.aprobadaPor} IS NULL)`),
  ],
);

/**
 * En qué redes sale una pieza y el link de lo publicado en cada una (ADR 0166). La pieza sigue siendo una: contar se hace sobre
 * `piezas`, nunca uniéndola con esta tabla. El link fijo de un creador no tiene filas aquí.
 */
export const piezaRedes = pgTable(
  "pieza_redes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    piezaId: uuid("pieza_id").notNull().references(() => piezas.id, { onDelete: "restrict" }),
    /** Viaja como `utm_source`. Lista cerrada en `lib/media/redes.ts`. */
    red: text("red").notNull(),
    publicadaUrl: text("publicada_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("pieza_redes_pieza_red_uq").on(t.piezaId, t.red)],
);

/**
 * Cuántos videos al día edita una persona para un creador, qué días y desde cuándo (ADR 0164 punto 6). Un cambio es otra fila con
 * su fecha: la anterior sigue explicando los días que ya pasaron. Cero videos = desde ese día ya no edita para el creador.
 */
export const capacidadesDeEdicion = pgTable(
  "capacidades_de_edicion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editorId: uuid("editor_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    creadorId: uuid("creador_id").notNull().references(() => creadores.id, { onDelete: "restrict" }),
    videosPorDia: integer("videos_por_dia").notNull(),
    /** 0 = domingo … 6 = sábado, como `diaDeLaSemana`. */
    diasQueEdita: integer("dias_que_edita").array().notNull(),
    rigeDesde: date("rige_desde").notNull(),
    creadaPor: uuid("creada_por").notNull().references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("capacidades_de_edicion_pareja_fecha_uq").on(t.editorId, t.creadorId, t.rigeDesde),
    check("capacidades_de_edicion_videos", sql`${t.videosPorDia} >= 0`),
    check(
      "capacidades_de_edicion_dias",
      sql`${t.diasQueEdita} <@ ARRAY[0,1,2,3,4,5,6] AND (${t.videosPorDia} = 0 OR cardinality(${t.diasQueEdita}) > 0)`,
    ),
  ],
);

/* ───────── El cockpit de contenido en el CRM (ticket 322, ADR 0111) ─────────
 * Tablas con el vocabulario del CRM (el cockpit las llama distinto; el mapa vive en
 * `docs/tasks/322-esquema-y-traslado-del-cockpit.md`). Sin tenencia: la frontera es el programa
 * del creador (ADR 0110), y un creador puede no tener programa. Un video se identifica por
 * `(red, external_id)`, la misma llave que usa el motor de n8n.
 */

/**
 * La tematica (el "proyecto" del cockpit): un tema que se vigila para un creador, con los
 * criterios con los que el gate de relevancia decide y los que aprende de las calificaciones
 * (`criterios_aprendidos`, el aprendizaje de lo calificado).
 */
export const tematicas = pgTable(
  "tematicas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creadorId: uuid("creador_id").notNull().references(() => creadores.id, { onDelete: "restrict" }),
    nombre: text("nombre").notNull(),
    descripcion: text("descripcion"),
    criteriosRelevancia: text("criterios_relevancia").notNull(),
    criteriosAprendidos: text("criterios_aprendidos"),
    advertenciaCriterios: text("advertencia_criterios"),
    /** Redes en las que se busca (lista cerrada en `lib/media/redes.ts`). */
    redes: text("redes").array().notNull().default(sql`'{}'::text[]`),
    /** Cuantos candidatos por entrega pide la tematica (`n` del cockpit). */
    metaEntrega: integer("meta_entrega"),
    perfilLimpieza: text("perfil_limpieza"),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("tematicas_creador_nombre_idx").on(t.creadorId, sql`lower(${t.nombre})`),
    index("tematicas_creador_idx").on(t.creadorId),
  ],
);

/** La cuenta que se vigila. La salud (tasa del gate, de aprobacion) se DERIVA al leer: no se guarda. */
export const referentes = pgTable(
  "referentes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    handle: text("handle").notNull(),
    red: text("red").notNull(),
    notas: text("notas"),
    activo: boolean("activo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("referentes_red_handle_idx").on(t.red, sql`lower(${t.handle})`)],
);

export const referentesTematicas = pgTable(
  "referentes_tematicas",
  {
    referenteId: uuid("referente_id").notNull().references(() => referentes.id, { onDelete: "cascade" }),
    tematicaId: uuid("tematica_id").notNull().references(() => tematicas.id, { onDelete: "cascade" }),
  },
  (t) => [unique("referentes_tematicas_pk").on(t.referenteId, t.tematicaId), index("referentes_tematicas_tematica_idx").on(t.tematicaId)],
);

/** Cuentas que el descubrimiento propone y una persona acepta o descarta. */
export const referentesSugeridos = pgTable(
  "referentes_sugeridos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    handle: text("handle").notNull(),
    red: text("red"),
    afinidad: numeric("afinidad"),
    razon: text("razon"),
    seguidores: bigint("seguidores", { mode: "number" }),
    bio: text("bio"),
    url: text("url"),
    semillas: text("semillas"),
    estado: text("estado").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("referentes_sugeridos_estado_idx").on(t.estado)],
);

export const referentesSugeridosTematicas = pgTable(
  "referentes_sugeridos_tematicas",
  {
    sugeridoId: uuid("sugerido_id").notNull().references(() => referentesSugeridos.id, { onDelete: "cascade" }),
    tematicaId: uuid("tematica_id").notNull().references(() => tematicas.id, { onDelete: "cascade" }),
  },
  (t) => [unique("referentes_sugeridos_tematicas_pk").on(t.sugeridoId, t.tematicaId)],
);

/**
 * El video que el motor entrega para calificar. Vive poco: al calificarse pasa a
 * `calificaciones`. `calificacion` y `estado` se guardan como llegan (el equipo los pone).
 */
export const candidatos = pgTable(
  "candidatos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creadorId: uuid("creador_id").references(() => creadores.id, { onDelete: "restrict" }),
    tematicaId: uuid("tematica_id").references(() => tematicas.id, { onDelete: "restrict" }),
    externalId: text("external_id"),
    titulo: text("titulo").notNull(),
    guion: text("guion"),
    idioma: text("idioma"),
    miniaturaUrl: text("miniatura_url"),
    referente: text("referente"),
    urlReferente: text("url_referente"),
    vistas: bigint("vistas", { mode: "number" }),
    meGusta: bigint("me_gusta", { mode: "number" }),
    seguidores: bigint("seguidores", { mode: "number" }),
    engagement: numeric("engagement"),
    heatScore: numeric("heat_score"),
    prescoreMetrico: numeric("prescore_metrico"),
    relevanciaScore: numeric("relevancia_score"),
    relevanciaRazon: text("relevancia_razon"),
    viralPorTamano: boolean("viral_por_tamano").notNull().default(false),
    calificacion: text("calificacion"),
    estado: text("estado").notNull(),
    calificadoEn: timestamp("calificado_en", { withTimezone: true }),
    notasEquipo: text("notas_equipo"),
    huellaGuion: text("huella_guion"),
    duracionSeg: numeric("duracion_seg"),
    coberturaSeg: numeric("cobertura_seg"),
    origen: text("origen").notNull(),
    fuenteTranscript: text("fuente_transcript"),
    publicadoEn: timestamp("publicado_en", { withTimezone: true }),
    /** La corrida de n8n que lo trajo (texto: las corridas no se migran, ADR 0111 punto 3). */
    corridaExterna: text("corrida_externa"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("candidatos_external_id_idx").on(t.externalId),
    index("candidatos_creador_idx").on(t.creadorId),
    index("candidatos_tematica_idx").on(t.tematicaId),
  ],
);

/**
 * Lo calificado (el historico `outputs` de tipo `guion_reel` del cockpit): una fila por pieza
 * que el equipo aprobo o descarto. Es el corpus del que aprenden los criterios de la tematica.
 * `resultado` es `aprobado` | `descartado`.
 */
export const calificaciones = pgTable(
  "calificaciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creadorId: uuid("creador_id").references(() => creadores.id, { onDelete: "restrict" }),
    tematicaId: uuid("tematica_id").references(() => tematicas.id, { onDelete: "restrict" }),
    externalId: text("external_id"),
    titulo: text("titulo").notNull(),
    guion: text("guion").notNull(),
    resultado: text("resultado").notNull(),
    calificacion: text("calificacion"),
    referente: text("referente"),
    urlReferente: text("url_referente"),
    idioma: text("idioma"),
    vistas: bigint("vistas", { mode: "number" }),
    meGusta: bigint("me_gusta", { mode: "number" }),
    seguidores: bigint("seguidores", { mode: "number" }),
    engagement: numeric("engagement"),
    heatScore: numeric("heat_score"),
    relevanciaScore: numeric("relevancia_score"),
    relevanciaRazon: text("relevancia_razon"),
    viralPorTamano: boolean("viral_por_tamano"),
    notasEquipo: text("notas_equipo"),
    calificadaEn: timestamp("calificada_en", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("calificaciones_creador_idx").on(t.creadorId),
    index("calificaciones_tematica_idx").on(t.tematicaId),
    index("calificaciones_resultado_idx").on(t.resultado),
  ],
);

/** Lo que el gate de relevancia dejo afuera, expuesto para auditar falsos negativos. */
export const descartes = pgTable(
  "descartes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tematicaId: uuid("tematica_id").references(() => tematicas.id, { onDelete: "restrict" }),
    externalId: text("external_id"),
    titulo: text("titulo").notNull(),
    guion: text("guion"),
    referente: text("referente"),
    urlReferente: text("url_referente"),
    relevanciaScore: numeric("relevancia_score"),
    relevanciaRazon: text("relevancia_razon"),
    miniaturaUrl: text("miniatura_url"),
    veredicto: text("veredicto"),
    origen: text("origen").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("descartes_tematica_idx").on(t.tematicaId)],
);

/** Un lote de transcripciones pedidas juntas. Las que vienen del cockpit no traen autor: sus usuarios no existen en el CRM. */
export const tandas = pgTable("tandas", {
  id: uuid("id").primaryKey().defaultRandom(),
  titulo: text("titulo"),
  creadaPor: uuid("creada_por").references(() => users.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ESTADOS_DE_TRANSCRIPCION = ["pendiente", "listo", "sin_transcript", "fallo", "abandonado"] as const;

/**
 * La transcripcion literal de un video de un referente (el guion crudo, ADR-009 del cockpit). Las filas pendientes son la
 * cola de `lib/media/cola-de-transcripcion.ts`.
 */
export const transcripciones = pgTable(
  "transcripciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    red: text("red").notNull(),
    externalId: text("external_id").notNull(),
    url: text("url").notNull(),
    estado: text("estado", { enum: ESTADOS_DE_TRANSCRIPCION }).notNull(),
    guion: text("guion"),
    /** El del video. No dice si el `guion` ya esta en español: eso lo dice `sinTraducir`. */
    idioma: text("idioma"),
    sinTraducir: boolean("sin_traducir").notNull().default(false),
    error: text("error"),
    origen: text("origen").notNull(),
    modo: text("modo"),
    coberturaSeg: numeric("cobertura_seg"),
    duracionSeg: numeric("duracion_seg"),
    tandaId: uuid("tanda_id").references(() => tandas.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** Cuando un trabajador la tomo. Solo quien conserva este mismo valor puede escribir el resultado. */
    reclamadaEn: timestamp("reclamada_en", { withTimezone: true }),
    intentos: integer("intentos").notNull().default(0),
    /** El numero que da el transcriptor cuando deja el video en espera: preguntar por el no cuesta, pedirlo de nuevo si. */
    trabajoExterno: text("trabajo_externo"),
    procesadaEn: timestamp("procesada_en", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("transcripciones_video_idx").on(t.red, t.externalId),
    index("transcripciones_tanda_idx").on(t.tandaId),
    index("transcripciones_cola_idx").on(t.createdAt).where(sql`${t.estado} = 'pendiente'`),
    check("transcripciones_estado_chk", sql`${t.estado} IN ('pendiente', 'listo', 'sin_transcript', 'fallo', 'abandonado')`),
  ],
);

/** El guion pulido de un video, al lado del crudo y nunca encima. Una fila por video. */
export const guionesLimpios = pgTable(
  "guiones_limpios",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    red: text("red").notNull(),
    externalId: text("external_id").notNull(),
    creadorId: uuid("creador_id").references(() => creadores.id, { onDelete: "set null" }),
    texto: text("texto").notNull(),
    modelo: text("modelo").notNull(),
    /** Huella de los criterios con que se limpio: avisa que quedo viejo, no re-limpia solo. */
    criteriosHash: text("criterios_hash"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("guiones_limpios_video_idx").on(t.red, t.externalId), index("guiones_limpios_creador_idx").on(t.creadorId)],
);

/**
 * La coleccion de videos que se arma para un creador. El cockpit no la ataba a nadie
 * (`creador_id` nace nulo en el traslado; se asigna en 325), asi que no se inventa.
 */
export const colecciones = pgTable(
  "colecciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    creadorId: uuid("creador_id").references(() => creadores.id, { onDelete: "restrict" }),
    nombre: text("nombre").notNull(),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("colecciones_nombre_idx").on(sql`lower(${t.nombre})`)],
);

export const coleccionesVideos = pgTable(
  "colecciones_videos",
  {
    coleccionId: uuid("coleccion_id").notNull().references(() => colecciones.id, { onDelete: "cascade" }),
    red: text("red").notNull(),
    externalId: text("external_id").notNull(),
    url: text("url").notNull(),
    agregadoEn: timestamp("agregado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("colecciones_videos_pk").on(t.coleccionId, t.red, t.externalId)],
);

/** Lo que se sabe de un video para mostrarlo en una coleccion (el `videos_meta` del cockpit). */
export const videosReferentes = pgTable(
  "videos_referentes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    red: text("red").notNull(),
    externalId: text("external_id").notNull(),
    titulo: text("titulo"),
    referente: text("referente"),
    miniaturaUrl: text("miniatura_url"),
    vistas: bigint("vistas", { mode: "number" }),
    meGusta: bigint("me_gusta", { mode: "number" }),
    seguidores: bigint("seguidores", { mode: "number" }),
    duracionSeg: numeric("duracion_seg"),
    fuente: text("fuente").notNull(),
    traidoEn: timestamp("traido_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("videos_referentes_video_idx").on(t.red, t.externalId)],
);

/** Cuantas veces se ha pagado por la ficha de un video y quien la esta trayendo. La ficha vive en `videos_referentes`. */
export const comprasDeFicha = pgTable(
  "compras_de_ficha",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    red: text("red").notNull(),
    externalId: text("external_id").notNull(),
    reclamadaEn: timestamp("reclamada_en", { withTimezone: true }),
    intentos: integer("intentos").notNull().default(0),
  },
  (t) => [uniqueIndex("compras_de_ficha_video_idx").on(t.red, t.externalId)],
);

/** Los videos que el equipo ya grabo (para no volver a proponerlos). */
export const videosGrabados = pgTable(
  "videos_grabados",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    red: text("red").notNull(),
    externalId: text("external_id").notNull(),
    url: text("url").notNull(),
    grabadoEn: timestamp("grabado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("videos_grabados_video_idx").on(t.red, t.externalId)],
);

/**
 * La huella del traslado unico del cockpit (ticket 322, molde de `migracion:deshacer`): una
 * fila por fila trasladada, con su id en el cockpit. Es lo que reconoce el deshacer y lo que
 * hace idempotente una segunda corrida. Lo que alguien cree despues en el CRM no esta aqui.
 */
export const trasladoCockpit = pgTable(
  "traslado_cockpit",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tabla: text("tabla").notNull(),
    filaId: uuid("fila_id").notNull(),
    /** El id de la fila en el cockpit, o su llave natural (`red:external_id`) si no tenia id. */
    refCockpit: text("ref_cockpit").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("traslado_cockpit_ref_idx").on(t.tabla, t.refCockpit), index("traslado_cockpit_fila_idx").on(t.tabla, t.filaId)],
);

// ─────────────────────────────────────────────────────────── alertas por persistencia

/**
 * Las métricas que llevan umbral y alerta (ticket 147, QM-11): SOLO las del semáforo de la meta
 * (DP-24), cupos vendidos contra lo esperado a la fecha. Es un tipo porque el código calcula cada
 * una a su manera (ADR 0012); los valores del umbral son filas.
 *   meta_mes:     cumplimiento de la meta del mes (146)
 *   meta_cohorte: cumplimiento de la meta de la cohorte activa (020)
 */
export const metricaConUmbralEnum = pgEnum("metrica_con_umbral", ["meta_mes", "meta_cohorte"]);

/**
 * El umbral de una métrica del semáforo en un programa (ticket 147, DP-23, GC-39): por debajo de
 * `aceptable` (porcentaje de cumplimiento, 80 = 80 %) durante `dias_seguidos` días hábiles, sale la
 * alerta (*"5 días seguidos, paila"*, QD-6). Lo carga quien administra mientras Dani lo usa en el
 * daily; la alerta se calcula al leer, nunca se guarda. Uno por programa y métrica: el programa es
 * frontera.
 */
export const umbralesAlerta = pgTable(
  "umbrales_alerta",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    metrica: metricaConUmbralEnum("metrica").notNull(),
    aceptable: numeric("aceptable", { precision: 5, scale: 2 }).notNull(),
    diasSeguidos: integer("dias_seguidos").notNull().default(5),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("umbrales_alerta_programa_metrica_idx").on(t.programId, t.metrica),
    check("umbrales_alerta_aceptable_check", sql`${t.aceptable} > 0 AND ${t.aceptable} <= 100`),
    check("umbrales_alerta_dias_check", sql`${t.diasSeguidos} BETWEEN 1 AND 30`),
  ],
);

// ─────────────────────────────────────────────────────────── recursos y enlaces de pago

/**
 * Un link del equipo: brochure, pagina web, guion, formulario, Calendly, Drive
 * (ADR 0017). Se guarda el LINK, nunca el archivo: los archivos ya viven en Drive y
 * duplicarlos crea dos versiones que se desincronizan.
 *
 * `vigente` y `activo` son cosas distintas y las dos hacen falta:
 * - `vigente` marca cual es la version de hoy entre el historial. Reemplazar un
 *   brochure crea una fila nueva vigente y deja la anterior no vigente, pero la
 *   anterior sigue ahi: el historial es el punto (ADR 0017).
 * - `activo` es el borrado suave del molde de catalogo (ADR 0012): nunca se borra.
 *
 * `programId` nulo significa GLOBAL (sirve para todos los programas).
 */
export const recursos = pgTable(
  "recursos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Nulo = recurso global, no atado a un programa. */
    programId: uuid("program_id").references(() => programs.id, { onDelete: "cascade" }),
    titulo: text("titulo").notNull(),
    url: text("url").notNull(),
    vigente: boolean("vigente").notNull().default(true),
    /** La fila que este recurso reemplaza. Encadena el historial de versiones. */
    reemplazaA: uuid("reemplaza_a").references((): AnyPgColumn => recursos.id, {
      onDelete: "set null",
    }),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    /**
     * Una sola version VIGENTE por (programa, titulo). La garantia vive
     * en la base y no solo en el codigo (ADR 0005), igual que la cohorte activa.
     *
     * Dos detalles que no son adorno:
     * - Indice PARCIAL: solo compiten las filas vigentes y activas. El historial
     *   (vigente = false) y lo desactivado no ocupan el cupo.
     * - `coalesce` sobre `program_id`: un recurso global lo tiene NULL, y Postgres
     *   considera dos NULL como DISTINTOS, asi que un indice ingenuo dejaria pasar
     *   dos recursos globales vigentes con el mismo titulo. El uuid de ceros no es
     *   un programa real, es el valor con el que se colapsan los nulos.
     */
    uniqueIndex("recursos_vigente_idx")
      .on(
        sql`coalesce(${t.programId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
        sql`lower(${t.titulo})`,
      )
      .where(sql`${t.vigente} = true and ${t.activo} = true`),
    index("recursos_programa_idx").on(t.programId),
  ],
);

/**
 * Un link de pago ya generado (PayPal y demas), con el monto y la moneda que cobra
 * (ADR 0017). La moneda vive al lado del monto y nunca se convierte en silencio
 * (restriccion dura de AGENTS.md): los links se generan a mano segun la TRM del
 * momento, asi que el monto es el que cobra ese link y nada mas.
 *
 * `vigente` y `activo` significan lo mismo que en `recursos`. `nombre` es como lo ve el
 * closer al elegirlo en un abono: el abono apunta al link (`abonos.enlace_pago_id`).
 */
export const enlacesPago = pgTable(
  "enlaces_pago",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "cascade" }),
    plataformaId: uuid("plataforma_id")
      .notNull()
      .references(() => plataformasPago.id, { onDelete: "restrict" }),
    nombre: text("nombre").notNull(),
    monto: numeric("monto", { precision: 12, scale: 2 }).notNull(),
    moneda: text("moneda").notNull().default("USD"),
    url: text("url").notNull(),
    vigente: boolean("vigente").notNull().default(true),
    reemplazaA: uuid("reemplaza_a").references((): AnyPgColumn => enlacesPago.id, {
      onDelete: "set null",
    }),
    /**
     * El SKU que vende este enlace (ADR 0151 punto 7): una compra de pasarela va a este SKU sin mirar
     * fechas; sin SKU, la compra queda en revision. FK compuesta: el SKU es del mismo programa (ADR 0125).
     */
    skuId: uuid("sku_id"),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("enlaces_pago_programa_idx").on(t.programId),
    foreignKey({
      name: "enlaces_pago_sku_programa_fk",
      columns: [t.skuId, t.programId],
      foreignColumns: [skus.id, skus.programId],
    }).onDelete("restrict"),
    // Moneda cerrada en la base (ADR 0124): COP o USD, igual que el abono que lo paga (la reja de
    // `registrarAbono` compara las dos monedas, asi que la base tiene que dejar que difieran).
    check("enlaces_pago_moneda_chk", sql`${t.moneda} in ('COP', 'USD')`),
  ],
);

// ─────────────────────────────────────────────────────────── Meta (ticket 119)

/**
 * Que proveedor conecta una integracion (ADR 0095). Es un TIPO, no una instancia: el codigo
 * decide con el como se prueba y quien lee su secreto (`INTEGRACIONES` en
 * `lib/integraciones/`). Agregar una integracion es un valor aqui y una entrada alli.
 */
export const tipoIntegracionEnum = pgEnum("tipo_integracion", ["dapta", "typeform", "calendly", "meta", "meta_capi", "hotmart", "kapso"]);

/**
 * Las conexiones de un programa con sus proveedores (ADR 0095, ticket 278): una fila por
 * programa y tipo. `secretos` son los valores que no se devuelven nunca (Calendly tiene dos:
 * el token y la clave de firma del webhook); los escribe y los lee SOLO `lib/integraciones/`,
 * nunca pasan por el molde ni van a `change_log` con su valor, y un test guardian lo vigila.
 * `config` es lo no secreto (el usuario o el workspace del proveedor) y si se puede mostrar.
 *
 * `probada_en` nula = cargada sin probar (asi quedan las copiadas por la migracion 0094).
 */
export const integraciones = pgTable(
  "integraciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "restrict" }),
    tipo: tipoIntegracionEnum("tipo").notNull(),
    secretos: jsonb("secretos").notNull(),
    config: jsonb("config").notNull().default(sql`'{}'::jsonb`),
    probadaEn: timestamp("probada_en", { withTimezone: true }),
    actualizadaPorUserId: uuid("actualizada_por_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("integraciones_programa_tipo_idx").on(t.programId, t.tipo),
    // Un número de WhatsApp es de un solo programa: si dos lo comparten, uno le escribe a los leads del otro.
    uniqueIndex("integraciones_numero_idx").on(sql`(${t.config}->>'phoneNumberId')`),
  ],
);

/** Cuándo sale un push, contado desde la cita. El sentido va aquí y no en el signo del tiempo. */
export const momentoDePushEnum = pgEnum("momento_de_push", ["al_agendar", "al_reagendar", "antes", "despues"]);

export const confirmacionDePushEnum = pgEnum("confirmacion_de_push", ["confirmada", "sin_confirmar"]);

/**
 * Un aviso por WhatsApp al lead: cuándo sale y a quién. Lo que dice vive en `push_plantillas`, así que cambiar
 * la hora o los filtros aplica al instante y no pasa por Meta. En los filtros, nulo es «todos».
 */
export const pushes = pgTable(
  "pushes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    nombre: text("nombre").notNull(),
    /** Prendido. Nace apagado: todavía no hay un mensaje aprobado. */
    activo: boolean("activo").notNull().default(false),
    momento: momentoDePushEnum("momento").notNull(),
    /** «1 hora antes». Excluye `dias` y `hora`. */
    minutos: integer("minutos"),
    /** «La víspera a las 19:00» es 1 y 19:00; 0 es el mismo día de la cita. `hora` es 'HH:MM', hora de Bogotá. */
    dias: integer("dias"),
    hora: text("hora"),
    /** 0 = domingo … 6 = sábado, como `diaDeLaSemana`. */
    diasSemanaCita: integer("dias_semana_cita").array(),
    confirmacion: confirmacionDePushEnum("confirmacion"),
    resultados: resultadoLlamadaEnum("resultados").array(),
    /** No sale si a la persona ya le salió otro push en las últimas N horas. */
    frenoHoras: integer("freno_horas"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("pushes_id_programa_uq").on(t.id, t.programId),
    index("pushes_programa_idx").on(t.programId),
    check(
      "pushes_momento",
      sql`CASE WHEN ${t.momento} IN ('al_agendar', 'al_reagendar')
        THEN ${t.minutos} IS NULL AND ${t.dias} IS NULL AND ${t.hora} IS NULL
        ELSE (${t.minutos} IS NOT NULL AND ${t.dias} IS NULL AND ${t.hora} IS NULL)
          OR (${t.minutos} IS NULL AND ${t.dias} IS NOT NULL AND ${t.hora} IS NOT NULL) END`,
    ),
    check("pushes_tiempos", sql`${t.minutos} > 0 AND ${t.dias} >= 0 AND ${t.frenoHoras} > 0`),
    check("pushes_hora", sql`${t.hora} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`),
    check("pushes_dias_semana", sql`${t.diasSemanaCita} <@ ARRAY[0,1,2,3,4,5,6] AND cardinality(${t.diasSemanaCita}) > 0`),
    check("pushes_resultados", sql`${t.resultados} IS NULL OR (${t.momento} = 'despues' AND cardinality(${t.resultados}) > 0)`),
  ],
);

/** `por_enviar` es que Meta aún no la tiene. Un estado de Meta que no conocemos entra como `bloqueada`. */
export const estadoDePushPlantillaEnum = pgEnum("estado_de_push_plantilla", [
  "por_enviar", "en_revision", "aprobada", "rechazada", "pausada", "bloqueada",
]);

/**
 * Lo que dice un push. Cada fila es una versión y una plantilla de Meta con nombre propio: no se edita, se crea
 * otra, y la vigente sigue enviando hasta que aprueben la nueva.
 */
export const pushPlantillas = pgTable(
  "push_plantillas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    pushId: uuid("push_id").notNull(),
    version: integer("version").notNull(),
    cuerpo: text("cuerpo").notNull(),
    archivoId: uuid("archivo_id"),
    /** `BotonDePush[]` de `lib/pushes/reglas.ts`. */
    botones: jsonb("botones").notNull(),
    /** La cuenta de WhatsApp donde vive la plantilla: si el programa cambia de cuenta, allá no existe. */
    wabaId: text("waba_id").notNull(),
    nombreMeta: text("nombre_meta").notNull(),
    /** El id que Meta le dio; con él se consulta. */
    plantillaMetaId: text("plantilla_meta_id"),
    estado: estadoDePushPlantillaEnum("estado").notNull().default("por_enviar"),
    /** Por qué Meta la rechazó o la bloqueó, ya en palabras nuestras. */
    motivo: text("motivo"),
    /** La que decidió Meta: se pide UTILITY y la puede pasar a MARKETING. */
    categoria: text("categoria"),
    /** Cuándo se le preguntó a Meta por última vez. */
    consultadaEn: timestamp("consultada_en", { withTimezone: true }),
    vigente: boolean("vigente").notNull().default(false),
    aprobadaEn: timestamp("aprobada_en", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("push_plantillas_version_uq").on(t.pushId, t.version),
    unique("push_plantillas_nombre_meta_uq").on(t.wabaId, t.nombreMeta),
    uniqueIndex("push_plantillas_vigente_idx").on(t.pushId).where(sql`${t.vigente}`),
    foreignKey({
      name: "push_plantillas_push_programa_fk",
      columns: [t.pushId, t.programId],
      foreignColumns: [pushes.id, pushes.programId],
    }).onDelete("restrict"),
    foreignKey({
      name: "push_plantillas_archivo_programa_fk",
      columns: [t.archivoId, t.programId],
      foreignColumns: [archivos.id, archivos.programId],
    }).onDelete("restrict"),
    check("push_plantillas_vigente_aprobada", sql`NOT ${t.vigente} OR ${t.aprobadaEn} IS NOT NULL`),
  ],
);

/** Una fila por compra aceptada por una pasarela; la transacción es la reja de idempotencia. */
export const comprasPasarela = pgTable("compras_pasarela", {
  id: uuid("id").primaryKey().defaultRandom(),
  programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
  integracionId: uuid("integracion_id").notNull().references(() => integraciones.id, { onDelete: "restrict" }),
  sobreId: uuid("sobre_id").references(() => sobresCrudos.id, { onDelete: "set null" }),
  proveedor: text("proveedor").notNull(), transaccion: text("transaccion").notNull(), evento: text("evento").notNull(),
  estado: estadoCompraPasarelaEnum("estado").notNull(),
  motivoRevision: text("motivo_revision"), codigoOferta: text("codigo_oferta"),
  enlacePagoId: uuid("enlace_pago_id").references(() => enlacesPago.id, { onDelete: "restrict" }),
  /** El SKU del enlace al recibir la compra (ADR 0151 punto 7), congelado: editar el enlace no la reubica. */
  skuId: uuid("sku_id"),
  cohortId: uuid("cohort_id").references(() => cohorts.id, { onDelete: "restrict" }),
  monto: numeric("monto", { precision: 12, scale: 2 }), moneda: text("moneda"),
  correo: text("correo"), telefono: text("telefono"), nombre: text("nombre"),
  leadId: uuid("lead_id").references(() => leads.id, { onDelete: "set null" }),
  emparejadaPor: text("emparejada_por"), notaSistema: text("nota_sistema"),
  asignadaPorUserId: uuid("asignada_por_user_id").references(() => users.id, { onDelete: "set null" }),
  aprobadaEn: timestamp("aprobada_en", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("compras_pasarela_proveedor_transaccion_idx").on(t.proveedor, t.transaccion),
  index("compras_pasarela_programa_estado_idx").on(t.programId, t.estado),
  index("compras_pasarela_sobre_idx").on(t.sobreId),
  check("compras_pasarela_moneda_chk", sql`${t.moneda} is null or ${t.moneda} in ('COP', 'USD')`),
  check("compras_pasarela_emparejada_por_chk", sql`${t.emparejadaPor} is null or ${t.emparejadaPor} in ('correo', 'telefono', 'manual')`),
  check("compras_pasarela_motivo_revision_chk", sql`${t.motivoRevision} is null or ${t.motivoRevision} in ('oferta_desconocida', 'sin_oferta', 'moneda_no_soportada', 'sin_cohorte', 'cohorte_ambigua', 'enlace_sin_sku')`),
  foreignKey({
    name: "compras_pasarela_sku_programa_fk",
    columns: [t.skuId, t.programId],
    foreignColumns: [skus.id, skus.programId],
  }).onDelete("restrict"),
]);

/**
 * Que evento del CRM le llega a Meta por la API de Conversiones (ADR 0097, ticket 281). Es un
 * TIPO: el codigo decide con el cuando se dispara y que payload arma. `purchase` es la venta y
 * `atendido` la primera vez que el deal entra a Atendido (ticket 294, evento propio que Meta
 * usa para optimizar por asistencia a la llamada).
 */
export const eventoMetaEnum = pgEnum("evento_meta", ["purchase", "atendido"]);

/**
 * Donde va una fila de la bandeja de salida hacia Meta (ADR 0097 punto 6). `fallido` se reintenta
 * con espera creciente; `vencido` es terminal (pasaron los 7 dias que Meta acepta); `omitido` dice por
 * que en `razon` (cortesia, sin valor, programa apagado, deal anulado, venta deshecha, atendido deshecho) y
 * es terminal salvo estos casos: un deal anulado que se recupera dentro de la ventana sale en la corrida
 * siguiente, y un Purchase omitido por una cortesia que se quito o por una venta deshecha, o un Atendido
 * deshecho, se evalua de nuevo cuando el deal vuelve a esa etapa.
 */
export const estadoEventoMetaEnum = pgEnum("estado_evento_meta", ["pendiente", "enviado", "fallido", "vencido", "omitido"]);

/**
 * La bandeja de salida hacia la API de Conversiones de Meta (ADR 0097, ticket 281). La fila la
 * escribe `moverEtapa` en la misma transaccion en que el deal entra por primera vez a una etapa
 * vendida (`purchase`) o a Atendido (`atendido`); la manda el cron de `lib/meta-capi/`. Una sola
 * por deal y evento, por el indice unico.
 * "Anulado despues del envio" no se guarda: se deriva de `deals.anulado_en > enviado_en`.
 */
export const eventosMeta = pgTable(
  "eventos_meta",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "restrict" }),
    dealId: uuid("deal_id").notNull(),
    evento: eventoMetaEnum("evento").notNull(),
    estado: estadoEventoMetaEnum("estado").notNull().default("pendiente"),
    razon: text("razon"),
    eventId: text("event_id").notNull(),
    eventTime: timestamp("event_time", { withTimezone: true }).notNull(),
    valor: numeric("valor", { precision: 10, scale: 2 }),
    moneda: text("moneda").notNull().default("USD"),
    intentos: integer("intentos").notNull().default(0),
    proximoIntentoEn: timestamp("proximo_intento_en", { withTimezone: true }),
    ultimoError: text("ultimo_error"),
    enviadoEn: timestamp("enviado_en", { withTimezone: true }),
    llevoFbc: boolean("llevo_fbc"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // ADR 0125: el evento es del programa de su deal.
    foreignKey({
      name: "eventos_meta_deal_programa_fk",
      columns: [t.dealId, t.programId],
      foreignColumns: [deals.id, deals.programId],
    }).onDelete("restrict"),
    uniqueIndex("eventos_meta_deal_evento_idx").on(t.dealId, t.evento),
    index("eventos_meta_programa_estado_idx").on(t.programId, t.estado),
    // Moneda cerrada en la base (ADR 0124): el valor de la conversion que se manda a Meta es USD.
    check("eventos_meta_moneda_chk", sql`${t.moneda} = 'USD'`),
  ],
);

/**
 * El aviso de estudiante nuevo para Customer Success (ticket 408, ADR 0128). La fila la escribe
 * `moverEtapa` en la misma transaccion en que el deal entra por primera vez a Abonado o Completo; una
 * sola por deal, por el indice unico. A quien se le entrego lo dice `avisos_estudiante_nuevo_envios`.
 */
export const avisosEstudianteNuevo = pgTable(
  "avisos_estudiante_nuevo",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "restrict" }),
    dealId: uuid("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "restrict" }),
    creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("avisos_estudiante_nuevo_deal_idx").on(t.dealId),
    index("avisos_estudiante_nuevo_programa_idx").on(t.programId, t.creadoEn),
  ],
);

/**
 * Los WhatsApp de una persona (ticket 408): puede tener varios. Solo digitos con indicativo. Un numero
 * es de UNA persona (indice unico). Que Juanito pueda escribirle (opt-in) vive en Juanito, no aqui.
 */
export const usuariosWhatsapp = pgTable(
  "usuarios_whatsapp",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    telefono: text("telefono").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("usuarios_whatsapp_telefono_idx").on(t.telefono),
    index("usuarios_whatsapp_user_idx").on(t.userId),
    check("usuarios_whatsapp_telefono_chk", sql`${t.telefono} ~ '^[0-9]{8,15}$'`),
  ],
);

/** Una entrega confirmada por Juanito: un aviso a un numero de CS, una sola vez. */
export const avisosEstudianteNuevoEnvios = pgTable(
  "avisos_estudiante_nuevo_envios",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    avisoId: uuid("aviso_id")
      .notNull()
      .references(() => avisosEstudianteNuevo.id, { onDelete: "restrict" }),
    telefono: text("telefono").notNull(),
    enviadoEn: timestamp("enviado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("avisos_estudiante_nuevo_envios_par_idx").on(t.avisoId, t.telefono)],
);

/**
 * Una entrega confirmada por Juanito del aviso de registros pendientes de un closer (ticket 428): una sola por
 * closer, día hábil de Bogotá y ventana (la de la mañana lleva todo lo acumulado; la de la tarde, solo lo de hoy).
 * El índice único ES el silencio: el mismo bloque no se manda dos veces en la misma ventana.
 */
export const avisosPendientesCloserEnvios = pgTable(
  "avisos_pendientes_closer_envios",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dia: date("dia").notNull(),
    ventana: text("ventana").notNull(),
    telefono: text("telefono").notNull(),
    enviadoEn: timestamp("enviado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("avisos_pendientes_closer_envios_ventana_idx").on(t.userId, t.dia, t.ventana),
    check("avisos_pendientes_closer_envios_ventana_chk", sql`${t.ventana} IN ('manana', 'tarde')`),
  ],
);

/**
 * Una cuenta publicitaria de Meta y el programa al que sirve (ticket 119). Un programa
 * puede tener varias, en monedas distintas; una cuenta es de UN programa
 * (frontera, ADR 0043), y lo garantiza el indice unico sobre `id_meta`.
 *
 * Moneda y zona horaria se leen de Meta al vincular, nunca se teclean: el gasto se guarda
 * en la moneda de la cuenta (nada se convierte en silencio) y una zona distinta de Bogota
 * correria el gasto por dia.
 */
export const cuentasPublicitarias = pgTable(
  "cuentas_publicitarias",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** El `account_id` de Meta, sin el prefijo `act_`. */
    idMeta: text("id_meta").notNull(),
    programId: uuid("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "restrict" }),
    nombre: text("nombre").notNull(),
    moneda: text("moneda").notNull(),
    zonaHoraria: text("zona_horaria").notNull(),
    activo: boolean("activo").notNull().default(true),
    /** Ultima vez que la cuenta se sincronizo bien con Meta. */
    sincronizadaOkEn: timestamp("sincronizada_ok_en", { withTimezone: true }),
    /** Ultima vez que la sincronizacion de ESTA cuenta fallo; el semaforo lo compara con el ok. */
    errorDeSincronizacionEn: timestamp("error_de_sincronizacion_en", { withTimezone: true }),
    /** Mensaje ya sin tokens del ultimo fallo (nunca un token). */
    errorDeSincronizacion: text("error_de_sincronizacion"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cuentas_publicitarias_id_meta_idx").on(t.idMeta),
    index("cuentas_publicitarias_programa_idx").on(t.programId),
    // ADR 0125: destino de la FK compuesta de `plan_inversion` (417); el plan es del programa de su cuenta.
    unique("cuentas_publicitarias_id_programa_uq").on(t.id, t.programId),
    // Moneda cerrada en la base (ADR 0124): la cuenta gasta en COP o en USD, nunca otra cosa.
    check("cuentas_publicitarias_moneda_chk", sql`${t.moneda} in ('COP', 'USD')`),
  ],
);

/**
 * El plan de inversión diario de una cuenta de Meta (ticket 417; Excel de Paid Media, «Inversión sugerida»): Pauta lo
 * fija con su criterio (Q-4, 17-nov), por tramos de fechas. Cada tramo dice cuánto planea gastar la cuenta CADA día de
 * `desde` a `hasta` (rango cerrado, días de Bogotá) y en la MISMA moneda de la cuenta: nada se convierte al guardar; la
 * tabla de Pauta lo pasa a pesos con la TRM del día, igual que la inversión real. Dos tramos activos de la misma cuenta
 * no se cruzan (EXCLUDE de la 0177, el mismo molde que `cohorts_sin_solape_de_ventas`). `program_id` es el programa de
 * la cuenta (lo garantiza la FK compuesta; el catálogo da antes un 404 legible) y está aquí para leer el plan por
 * programa sin unir cuentas.
 * Se escribe solo por el molde de catálogo: cada cambio deja su fila en `change_log`; un tramo se desactiva, no se borra.
 */
export const planInversion = pgTable(
  "plan_inversion",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Sin FK propia: la garantiza la FK compuesta (cuenta_id, program_id) de abajo.
    cuentaId: uuid("cuenta_id").notNull(),
    programId: uuid("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "restrict" }),
    desde: date("desde").notNull(),
    hasta: date("hasta").notNull(),
    montoDiario: numeric("monto_diario", { precision: 14, scale: 2 }).notNull(),
    moneda: text("moneda").notNull(),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // ADR 0125: la cuenta es del programa del tramo; la base lo impide (un plan de A no contamina a B).
    foreignKey({
      name: "plan_inversion_cuenta_programa_fk",
      columns: [t.cuentaId, t.programId],
      foreignColumns: [cuentasPublicitarias.id, cuentasPublicitarias.programId],
    }).onDelete("restrict"),
    index("plan_inversion_programa_idx").on(t.programId),
    check("plan_inversion_moneda_chk", sql`${t.moneda} in ('COP', 'USD')`),
    check("plan_inversion_rango_chk", sql`${t.hasta} >= ${t.desde}`),
    check("plan_inversion_monto_chk", sql`${t.montoDiario} >= 0`),
  ],
);

// ─────────────────────────────────────────────────────────── pauta (ticket 120)

export const pautaObjetos = pgTable(
  "pauta_objetos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cuentaId: uuid("cuenta_id")
      .notNull()
      .references(() => cuentasPublicitarias.id, { onDelete: "restrict" }),
    programId: uuid("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "restrict" }),
    idMeta: text("id_meta").notNull().unique(),
    nivel: nivelPautaEnum("nivel").notNull(),
    padreIdMeta: text("padre_id_meta"),
    nombre: text("nombre").notNull(),
    estado: text("estado").notNull(),
    objetivo: text("objetivo"),
    proposito: propositoCampanaEnum("proposito"),
    eventoOptimizacion: text("evento_optimizacion"),
    formato: text("formato"),
    urlTags: text("url_tags"),
    actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "pauta_objetos_padre_por_nivel_chk",
      sql`(${t.nivel} = 'campana' and ${t.padreIdMeta} is null) or (${t.nivel} <> 'campana' and ${t.padreIdMeta} is not null)`,
    ),
    check(
      "pauta_objetos_objetivo_campana_chk",
      sql`${t.objetivo} is null or ${t.nivel} = 'campana'`,
    ),
    check(
      "pauta_objetos_proposito_campana_chk",
      sql`${t.proposito} is null or ${t.nivel} = 'campana'`,
    ),
    check(
      "pauta_objetos_evento_optimizacion_conjunto_chk",
      sql`${t.eventoOptimizacion} is null or ${t.nivel} = 'conjunto'`,
    ),
    check(
      "pauta_objetos_formato_anuncio_chk",
      sql`${t.formato} is null or (${t.nivel} = 'anuncio' and ${t.formato} in ('video', 'imagen', 'carrusel'))`,
    ),
    check(
      "pauta_objetos_url_tags_anuncio_chk",
      sql`${t.urlTags} is null or ${t.nivel} = 'anuncio'`,
    ),
    index("pauta_objetos_programa_nivel_idx").on(t.programId, t.nivel),
  ],
);

export const gastoPauta = pgTable(
  "gasto_pauta",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "restrict" }),
    fecha: date("fecha").notNull(),
    monto: numeric("monto", { precision: 14, scale: 2 }).notNull(),
    moneda: text("moneda").notNull(),
    agendasMeta: integer("agendas_meta"),
    /** Registros según el pixel de Meta (`complete_registration`): el denominador del CPL de lanzamiento. */
    registrosMeta: integer("registros_meta"),
    /**
     * Trafico segun Meta, por anuncio y dia (412). Nulos a proposito: lo anterior a la migracion no se
     * conoce y la pantalla dice "—" con cobertura (N3), nunca 0. El alcance de varios dias no se suma (D-5).
     */
    impresiones: integer("impresiones"),
    alcance: integer("alcance"),
    clicsEnlace: integer("clics_enlace"),
    vistasLanding: integer("vistas_landing"),
    origen: origenGastoEnum("origen").notNull(),
    pautaObjetoId: uuid("pauta_objeto_id").references(() => pautaObjetos.id, {
      onDelete: "restrict",
    }),
    area: text("area"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "gasto_pauta_un_destino_chk",
      sql`(${t.pautaObjetoId} is not null) <> (${t.area} is not null)`,
    ),
    check(
      "gasto_pauta_area_chk",
      sql`${t.area} is null or ${t.area} in ('paid', 'organico', 'referidos')`,
    ),
    check(
      "gasto_pauta_meta_con_objeto_chk",
      sql`${t.origen} = 'manual' or ${t.pautaObjetoId} is not null`,
    ),
    uniqueIndex("gasto_pauta_objeto_fecha_meta_idx")
      .on(t.pautaObjetoId, t.fecha)
      .where(sql`${t.origen} = 'meta_api'`),
    index("gasto_pauta_programa_fecha_idx").on(t.programId, t.fecha),
    // Moneda cerrada en la base (ADR 0124): COP o USD; sumar las dos sin convertir es el error que esto ataja.
    check("gasto_pauta_moneda_chk", sql`${t.moneda} in ('COP', 'USD')`),
  ],
);

/**
 * Una proyeccion del ROAS guardada con su fecha (ticket 375, ADR 0115 N3). El cron diario escribe una por
 * programa y dia: el periodo es el mes en curso de Bogota hasta ese dia (`desde`..`hasta`, fijos), con el
 * ROAS a hoy y el proyectado. Nunca se reescribe `roas_proyectado` despues: una proyeccion que cambia al
 * verla no sirve para compararla (ADR 0126).
 * Todo monto en USD; un ROAS que no se pudo calcular es NULL con su `motivo`, nunca un cero.
 */
export const proyeccionesRoas = pgTable(
  "proyecciones_roas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id")
      .notNull()
      .references(() => programs.id, { onDelete: "restrict" }),
    /** Dia de Bogota en que se calculo (la llave junto con el programa). */
    dia: date("dia").notNull(),
    desde: date("desde").notNull(),
    hasta: date("hasta").notNull(),
    gastoUsd: numeric("gasto_usd", { precision: 14, scale: 2 }),
    vendidoUsd: numeric("vendido_usd", { precision: 14, scale: 2 }),
    roasAHoy: numeric("roas_a_hoy", { precision: 10, scale: 4 }),
    roasProyectado: numeric("roas_proyectado", { precision: 10, scale: 4 }),
    /** Por que el proyectado es NULL (gasto parcial, sin muestra...). Nulo cuando se calculo. */
    motivo: text("motivo"),
    citasPendientes: integer("citas_pendientes").notNull().default(0),
    /** Hora de la ultima cita pendiente: desde ahi se puede comparar con lo real. */
    ultimaCitaEn: timestamp("ultima_cita_en", { withTimezone: true }),
    /** Las probabilidades usadas, por closer, con su muestra y si cayo a la tasa del programa. */
    supuestos: jsonb("supuestos").notNull().default({}),
    creadaEn: timestamp("creada_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("proyecciones_roas_programa_dia_idx").on(t.programId, t.dia),
    check("proyecciones_roas_rango_chk", sql`${t.desde} <= ${t.hasta}`),
    check("proyecciones_roas_citas_chk", sql`${t.citasPendientes} >= 0`),
  ],
);

export const pautaSincronizaciones = pgTable(
  "pauta_sincronizaciones",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    inicio: timestamp("inicio", { withTimezone: true }).notNull().defaultNow(),
    fin: timestamp("fin", { withTimezone: true }),
    estado: estadoSincronizacionPautaEnum("estado").notNull().default("corriendo"),
    disparadaPor: text("disparada_por").notNull(),
    desde: date("desde").notNull(),
    hasta: date("hasta").notNull(),
    filas: integer("filas"),
    error: text("error"),
  },
  (t) => [
    // 'endpoint' y 'hub' son las corridas livianas del día en curso (245, 259): Juanito y abrir el Hub.
    check(
      "pauta_sincronizaciones_disparada_por_chk",
      sql`${t.disparadaPor} in ('cron', 'manual', 'endpoint', 'hub')`,
    ),
    uniqueIndex("pauta_sincronizaciones_una_corriendo_idx")
      .on(sql`(true)`)
      .where(sql`${t.estado} = 'corriendo'`),
  ],
);

export const cuadresPauta = pgTable(
  "cuadres_pauta",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cuentaId: uuid("cuenta_id")
      .notNull()
      .references(() => cuentasPublicitarias.id, { onDelete: "restrict" }),
    fecha: date("fecha").notNull(),
    gastoMeta: numeric("gasto_meta", { precision: 14, scale: 2 }).notNull(),
    gastoCrm: numeric("gasto_crm", { precision: 14, scale: 2 }).notNull(),
    revisadoEn: timestamp("revisado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cuadres_pauta_cuenta_fecha_idx").on(t.cuentaId, t.fecha),
  ],
);

// ─────────────────────────────────────────────────────────── TRM del día (ticket 244, ADR 0088)

/**
 * La TRM oficial COP/USD, una fila por publicación de la Superintendencia Financiera (datos.gov.co).
 * Una publicación cubre un rango (`vigente_desde` a `vigente_hasta`: el viernes cubre el fin de semana
 * y el festivo), así que un día sin publicación se resuelve por el rango, sin inventar filas.
 * La escribe solo `registrarTasa` (`lib/trm/`).
 */
export const tasasCambio = pgTable(
  "tasas_cambio",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    vigenteDesde: date("vigente_desde").notNull().unique(),
    vigenteHasta: date("vigente_hasta").notNull(),
    pesosPorDolar: numeric("pesos_por_dolar", { precision: 12, scale: 2 }).notNull(),
    fuente: text("fuente").notNull(),
    leidaEn: timestamp("leida_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("tasas_cambio_rango_chk", sql`${t.vigenteHasta} >= ${t.vigenteDesde}`),
    check("tasas_cambio_positiva_chk", sql`${t.pesosPorDolar} > 0`),
  ],
);

// ─────────────────────────────────────────────────────────── fotos del gasto durante el día (ticket 245, ADR 0089)

/**
 * Una foto del gasto acumulado de HOY de una campaña, tomada en una corrida liviana (245). Sirve para que
 * el semáforo compare contra "ayer a esta misma hora" y no contra el umbral de cierre (ADR 0089 punto 5).
 * No es historia: el gasto del día cerrado lo escribe solo el 120 en `gasto_pauta`, y las fotos de más de
 * 30 días se borran en la misma corrida. `fecha` es el día de Bogotá al que pertenece el acumulado.
 * La escribe solo `sincronizarDiaEnCurso` (`lib/pauta/`).
 */
export const fotosPauta = pgTable(
  "fotos_pauta",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tomadaEn: timestamp("tomada_en", { withTimezone: true }).notNull(),
    fecha: date("fecha").notNull(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    campanaId: uuid("campana_id").notNull().references(() => pautaObjetos.id, { onDelete: "restrict" }),
    gasto: numeric("gasto", { precision: 14, scale: 2 }).notNull(),
    moneda: text("moneda").notNull(),
    agendasMeta: integer("agendas_meta"),
    /** Registros según el pixel de Meta (`complete_registration`): el denominador del CPL de lanzamiento. */
    registrosMeta: integer("registros_meta"),
  },
  (t) => [
    uniqueIndex("fotos_pauta_campana_tomada_idx").on(t.campanaId, t.tomadaEn),
    index("fotos_pauta_programa_fecha_idx").on(t.programId, t.fecha, t.tomadaEn),
    index("fotos_pauta_tomada_idx").on(t.tomadaEn),
    check("fotos_pauta_gasto_chk", sql`${t.gasto} >= 0`),
    // Moneda cerrada en la base (ADR 0124), igual que el gasto del que sale la foto.
    check("fotos_pauta_moneda_chk", sql`${t.moneda} in ('COP', 'USD')`),
  ],
);

// ─────────────────────────────────────────────────────────── objetivos de la cohorte (ticket 122, ADR 0063)

/**
 * Las métricas con objetivo (ticket 122, DP-23). Es un tipo y no una fila porque el código decide con
 * cada una: su sentido (en un costo menor es mejor), su unidad y quién la lee (ADR 0012). Una métrica
 * nueva es código; sus valores, filas de `objetivos`.
 */
export const metricaObjetivoEnum = pgEnum("metrica_objetivo", [
  // Retirado (ADR 0151 punto 6): la meta de cupos es de cada SKU. Se queda en el enum (quitar un valor de un enum de
  // Postgres no vale la pena); el escritor de objetivos lo rechaza y nadie lo lee.
  "cupos",
  "costo_por_agenda",
  "roas",
  "conversion_agenda_venta",
  // 412: meta total de la cohorte (agendas) y presupuesto de la cohorte (inversion, en `objetivos.moneda`).
  "agendas",
  "inversion",
  // 415: el costo por venta (CAC) de Pauta, inversión ÷ ventas; un costo, así que verde por debajo.
  "costo_por_venta",
]);

/**
 * El objetivo de una métrica en una cohorte, total (`area` nula) o de un área (ticket 122, DP-23). `meta`
 * es verde; `aceptable`, el borde del amarillo (en un costo, encima de la meta; en lo demás, debajo).
 * El objetivo `costo_por_agenda` es el umbral del semáforo (258). Un programa nuevo arranca sin filas y
 * el Hub dice "sin umbral": el CRM nunca trae un valor escrito. Las filas se escriben por el molde
 * (`lib/catalogo/`), con `change_log`. Cuelga de la cohorte y se va con ella: es un atributo suyo.
 */
export const objetivos = pgTable(
  "objetivos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cohortId: uuid("cohort_id").notNull().references(() => cohorts.id, { onDelete: "cascade" }),
    area: text("area"),
    metrica: metricaObjetivoEnum("metrica").notNull(),
    meta: numeric("meta", { precision: 14, scale: 2 }).notNull(),
    aceptable: numeric("aceptable", { precision: 14, scale: 2 }),
    moneda: text("moneda"),
    activo: boolean("activo").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("objetivos_cohorte_area_metrica_uq").on(t.cohortId, t.area, t.metrica).nullsNotDistinct(),
    check(
      "objetivos_area_chk",
      sql`${t.area} is null or ${t.area} in ('paid', 'organico', 'referidos')`,
    ),
    check("objetivos_meta_chk", sql`${t.meta} >= 0`),
    check("objetivos_aceptable_chk", sql`${t.aceptable} is null or ${t.aceptable} >= 0`),
    check("objetivos_moneda_chk", sql`${t.moneda} is null or ${t.moneda} in ('COP', 'USD')`),
    // Un costo o un presupuesto sin moneda no se puede comparar contra nada, y una tasa con moneda es un error de tecleo.
    // `::text` (0136): un valor recién agregado al enum no se puede usar como literal en la misma transacción que lo agrega.
    check(
      "objetivos_moneda_de_costo_chk",
      sql`(${t.metrica}::text in ('costo_por_agenda', 'inversion', 'costo_por_venta')) = (${t.moneda} is not null)`,
    ),
  ],
);

/**
 * El reporte de pauta por WhatsApp de un programa (ticket 265, ADR 0089 enmendado el 15-oct): si se
 * manda, a qué horas y con qué métricas. Juanito no guarda nada de esto: pregunta al
 * endpoint (259) "¿qué mando ahora?" y el CRM responde con esta fila. Una por programa (el programa es
 * frontera: un reporte nunca mezcla dos). `horas` son las horas en punto (Bogotá) de los envíos de
 * día; `hora_cierre`, la del resumen.
 * Se escribe por el molde (`lib/catalogo/`), con `change_log`.
 */
export const reportesWhatsapp = pgTable(
  "reportes_whatsapp",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    activo: boolean("activo").notNull().default(false),
    horas: integer("horas").array().notNull().default(sql`'{}'::integer[]`),
    horaCierre: integer("hora_cierre"),
    metricas: metricaObjetivoEnum("metricas").array().notNull().default(sql`'{}'::metrica_objetivo[]`),
    /** El id del grupo de WhatsApp (`…@g.us`); nulo = el grupo por defecto de Juanito (ADR 0089, 274). */
    destino: text("destino"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("reportes_whatsapp_programa_idx").on(t.programId),
    check("reportes_whatsapp_destino_chk", sql`${t.destino} IS NULL OR ${t.destino} ~ '^[0-9-]+@g[.]us$'`),
    check(
      "reportes_whatsapp_horas_chk",
      sql`${t.horas} <@ array[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23]`,
    ),
    check(
      "reportes_whatsapp_hora_cierre_chk",
      sql`${t.horaCierre} is null or ${t.horaCierre} between 0 and 23`,
    ),
    check(
      "reportes_whatsapp_activo_completo_chk",
      sql`not ${t.activo} or (cardinality(${t.horas}) > 0 or ${t.horaCierre} is not null)`,
    ),
  ],
);

/**
 * El cierre de ventas por WhatsApp de un programa (ticket 509): cada mañana Juanito manda al grupo de ventas las
 * citas, llamadas realizadas y ventas del día anterior por closer. Una fila por programa, editada con el molde.
 * No es una columna de `reportes_whatsapp`: ese es el reporte de pauta, va a otro grupo y tiene su propio `activo`.
 */
export const cierresDeVentasWhatsapp = pgTable(
  "cierres_de_ventas_whatsapp",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    activo: boolean("activo").notNull().default(false),
    /** El id del grupo de ventas (`…@g.us`). Sin grupo por defecto: Juanito no tiene a dónde mandarlo. */
    destino: text("destino").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cierres_de_ventas_whatsapp_programa_idx").on(t.programId),
    check("cierres_de_ventas_whatsapp_destino_chk", sql`${t.destino} ~ '^[0-9-]+@g[.]us$'`),
  ],
);

// ─────────────────────────────────────────────────────────── tipos

export type Usuario = typeof users.$inferSelect;
export type NuevoUsuario = typeof users.$inferInsert;
export type MiembroPrograma = typeof miembrosPrograma.$inferSelect;
export type Programa = typeof programs.$inferSelect;
export type Cohorte = typeof cohorts.$inferSelect;
export type Fuente = typeof sources.$inferSelect;
export type EstadoFuente = (typeof estadoFuenteEnum.enumValues)[number];
export type Lead = typeof leads.$inferSelect;
export type NuevoLead = typeof leads.$inferInsert;
export type LeadContacto = typeof leadContactos.$inferSelect;
export type NuevoLeadContacto = typeof leadContactos.$inferInsert;
export type Envio = typeof submissions.$inferSelect;
export type NuevoEnvio = typeof submissions.$inferInsert;
export type Deal = typeof deals.$inferSelect;
export type NuevoDeal = typeof deals.$inferInsert;
export type EtapaDeal = (typeof etapaDealEnum.enumValues)[number];
export type MovimientoDeEtapa = typeof dealEtapaHistorial.$inferSelect;
export type ActividadDeDeal = typeof dealActividades.$inferSelect;
export type CuotaPactada = typeof cuotasPactadas.$inferSelect;
export type Llamada = typeof calls.$inferSelect;
export type Abono = typeof abonos.$inferSelect;
export type NuevoAbono = typeof abonos.$inferInsert;
export type Cambio = typeof changeLog.$inferSelect;
export type PlataformaPago = typeof plataformasPago.$inferSelect;
export type PlataformaPrograma = typeof plataformasPrograma.$inferSelect;
export type Motivo = typeof motivos.$inferSelect;
export type Recurso = typeof recursos.$inferSelect;
export type EnlacePago = typeof enlacesPago.$inferSelect;
export type SobreCrudo = typeof sobresCrudos.$inferSelect;
export type EntregaWebhook = typeof entregasWebhook.$inferSelect;
export type TipoIntegracion = (typeof tipoIntegracionEnum.enumValues)[number];
export type CompraPasarela = typeof comprasPasarela.$inferSelect;
export type CuentaPublicitaria = typeof cuentasPublicitarias.$inferSelect;
export type PautaObjeto = typeof pautaObjetos.$inferSelect;
export type NuevoPautaObjeto = typeof pautaObjetos.$inferInsert;
export type GastoPauta = typeof gastoPauta.$inferSelect;
export type NuevoGastoPauta = typeof gastoPauta.$inferInsert;
export type PautaSincronizacion = typeof pautaSincronizaciones.$inferSelect;
export type NuevaPautaSincronizacion = typeof pautaSincronizaciones.$inferInsert;
export type CuadrePauta = typeof cuadresPauta.$inferSelect;
export type NuevoCuadrePauta = typeof cuadresPauta.$inferInsert;

export type TasaCambio = typeof tasasCambio.$inferSelect;
export type NuevaTasaCambio = typeof tasasCambio.$inferInsert;

export type Objetivo = typeof objetivos.$inferSelect;
export type NuevoObjetivo = typeof objetivos.$inferInsert;
export type FotoPauta = typeof fotosPauta.$inferSelect;
export type NuevaFotoPauta = typeof fotosPauta.$inferInsert;

// ─────────────────────────────────────────────────────────── MCP del CRM (ADR 0119)

export const mcpScopeEnum = pgEnum("mcp_scope", ["lectura", "escritura"]);
/** `personal`: lo genera la persona a mano (fase 1). `oauth`: lo emite el flujo OAuth del CRM (ticket 383). */
export const mcpTokenTipoEnum = pgEnum("mcp_token_tipo", ["personal", "oauth"]);
export const mcpResultadoEnum = pgEnum("mcp_resultado", ["ok", "error", "denegado", "tope"]);

/**
 * Los tokens con los que una persona usa el CRM desde una IA (ADR 0119). Se guarda el hash,
 * nunca el valor; el valor se muestra una vez al crearlo. El rol y el alcance NO se guardan
 * aqui: salen de `users` en cada llamada, asi que desactivar a alguien lo corta de inmediato.
 */
export const mcpTokens = pgTable(
  "mcp_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    /** Lo escribe la persona: "Claude Code de mi Mac". */
    nombre: text("nombre").notNull(),
    /** sha256 del token en hexadecimal. Unico: es la llave con la que se busca. */
    hash: text("hash").notNull(),
    scope: mcpScopeEnum("scope").notNull().default("lectura"),
    tipo: mcpTokenTipoEnum("tipo").notNull().default("personal"),
    creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
    ultimoUsoEn: timestamp("ultimo_uso_en", { withTimezone: true }),
    revocadoEn: timestamp("revocado_en", { withTimezone: true }),
    revocadoPorUserId: uuid("revocado_por_user_id").references(() => users.id, { onDelete: "set null" }),
    /**
     * Vencimiento del acceso. Todo token personal vence (CHECK de la 0178, ticket 531: los anteriores al 383 recibieron
     * `creado_en + 365 días`). Un OAuth lo lleva desde que nace.
     */
    venceEn: timestamp("vence_en", { withTimezone: true }),
    /** Solo `tipo = 'oauth'` (ticket 383): el cliente (URL del documento CIMD) y la audiencia (RFC 8707). */
    clientId: text("client_id"),
    resource: text("resource"),
    /** sha256 del refresh token vigente. Unico; rota en cada uso. */
    refreshHash: text("refresh_hash"),
    refreshVenceEn: timestamp("refresh_vence_en", { withTimezone: true }),
    /**
     * Última rotación de la conexión, para auditar. La gracia de reintento se mide contra el `rotado_en` del refresh que
     * llega (`oauth_refrescos_rotados`), no contra esta.
     */
    rotadoEn: timestamp("rotado_en", { withTimezone: true }),
    /** El codigo de autorizacion que lo emitio: reutilizarlo revoca todo lo emitido con el. */
    codigoId: uuid("codigo_id").references((): AnyPgColumn => oauthCodigos.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("mcp_tokens_hash_idx").on(t.hash),
    uniqueIndex("mcp_tokens_refresh_hash_idx").on(t.refreshHash),
    index("mcp_tokens_user_idx").on(t.userId),
    index("mcp_tokens_codigo_idx").on(t.codigoId),
    check("mcp_tokens_personal_vence", sql`${t.tipo} <> 'personal' OR ${t.venceEn} IS NOT NULL`),
  ],
);

/**
 * Todo refresh que una conexión OAuth ya rotó (ticket 531, RFC 9700 §4.14.2). Si alguno vuelve a llegar fuera de la
 * gracia de reintento, alguien lo copió: se revoca la conexión entera. Guardar solo el último (la columna de la 0178,
 * borrada en la 0180) dejaba escapar a quien rota dos veces seguidas. `vence_en` es el del refresh cuando se rotó:
 * pasado ese día ya no sirve ni para canjear, y la retención lo borra.
 */
export const oauthRefrescosRotados = pgTable(
  "oauth_refrescos_rotados",
  {
    hash: text("hash").primaryKey(),
    tokenId: uuid("token_id").notNull().references(() => mcpTokens.id, { onDelete: "cascade" }),
    rotadoEn: timestamp("rotado_en", { withTimezone: true }).notNull().defaultNow(),
    venceEn: timestamp("vence_en", { withTimezone: true }).notNull(),
  },
  (t) => [
    index("oauth_refrescos_rotados_token_idx").on(t.tokenId),
    index("oauth_refrescos_rotados_vence_idx").on(t.venceEn),
  ],
);

/**
 * Clientes OAuth que el CRM conoce por su documento de metadatos (CIMD, ticket 383). Es cache +
 * historial: el `client_id` ES la URL https del documento. `bloqueado_en` corta un cliente entero.
 */
export const oauthClientes = pgTable(
  "oauth_clientes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientId: text("client_id").notNull(),
    nombre: text("nombre").notNull(),
    redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
    obtenidoEn: timestamp("obtenido_en", { withTimezone: true }).notNull().defaultNow(),
    bloqueadoEn: timestamp("bloqueado_en", { withTimezone: true }),
  },
  (t) => [uniqueIndex("oauth_clientes_client_id_idx").on(t.clientId)],
);

/** Codigos de autorizacion de un solo uso (10 min). Se guarda el hash, nunca el valor. */
export const oauthCodigos = pgTable(
  "oauth_codigos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    hash: text("hash").notNull(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    clientId: text("client_id").notNull(),
    redirectUri: text("redirect_uri").notNull(),
    codeChallenge: text("code_challenge").notNull(),
    scope: mcpScopeEnum("scope").notNull(),
    resource: text("resource").notNull(),
    venceEn: timestamp("vence_en", { withTimezone: true }).notNull(),
    usadoEn: timestamp("usado_en", { withTimezone: true }),
    creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("oauth_codigos_hash_idx").on(t.hash)],
);

/**
 * Cada llamada al MCP (ADR 0119, punto 16): quien, que herramienta, que programa, como termino.
 * Los argumentos de texto libre NO se guardan (pueden traer nombres o correos). El tope por token
 * se cuenta con el indice `(token_id, creado_en)`.
 */
export const mcpLlamadas = pgTable(
  "mcp_llamadas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenId: uuid("token_id").notNull().references(() => mcpTokens.id, { onDelete: "restrict" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    /** A quien suplanto el developer con el argumento `vista`, si aplica. */
    userIdVista: uuid("user_id_vista").references(() => users.id, { onDelete: "set null" }),
    herramienta: text("herramienta").notNull(),
    programId: uuid("program_id").references(() => programs.id, { onDelete: "set null" }),
    resultado: mcpResultadoEnum("resultado").notNull(),
    codigoError: text("codigo_error"),
    duracionMs: integer("duracion_ms"),
    /** Tamaño de la respuesta en bytes (411 F4). Nulo en las llamadas anteriores al 14-nov. */
    bytesRespuesta: integer("bytes_respuesta"),
    /** Consultas SQL que ejecutó la herramienta (411 F4). Nulo en las llamadas anteriores al 14-nov. */
    consultas: integer("consultas"),
    /** Nombre y version que manda el cliente MCP al iniciar. */
    cliente: text("cliente"),
    creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mcp_llamadas_token_creado_idx").on(t.tokenId, t.creadoEn)],
);

/**
 * Vista previa de una escritura del MCP: `preparar_accion` la guarda y
 * `confirmar_cambio` la aplica UNA vez. El uso unico lo garantiza la base: el UPDATE que pone
 * `confirmada_en` exige que siga nula y sin vencer (molde del ADR 0005). `accion` es texto, no enum:
 * el tipo vive en el registro `ACCIONES` del codigo (ADR 0012). Se purga 7 dias despues de
 * vencer; el rastro permanente del cambio sigue en `change_log` con origen `mcp`.
 */
export const mcpVistasPrevias = pgTable(
  "mcp_vistas_previas",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenId: uuid("token_id").notNull().references(() => mcpTokens.id, { onDelete: "restrict" }),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "restrict" }),
    accion: text("accion").notNull(),
    argumentos: jsonb("argumentos").notNull(),
    /** Una por fila del lote: `[{ objetivo_id, huella }]`. */
    huellas: jsonb("huellas").notNull(),
    /** Lo que se le mostro a la persona (antes y despues, lo que no se podra aplicar). */
    vistaPrevia: jsonb("vista_previa").notNull(),
    creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
    venceEn: timestamp("vence_en", { withTimezone: true }).notNull(),
    confirmadaEn: timestamp("confirmada_en", { withTimezone: true }),
    /** Por fila: aplicada o rechazada con su razon, y los eventos con que se deshace. */
    resultado: jsonb("resultado"),
  },
  (t) => [
    index("mcp_vistas_previas_vence_idx").on(t.venceEn),
    check("mcp_vistas_previas_vence_despues", sql`${t.venceEn} > ${t.creadoEn}`),
  ],
);

export type OauthCliente = typeof oauthClientes.$inferSelect;
export type OauthCodigo = typeof oauthCodigos.$inferSelect;
export type McpToken = typeof mcpTokens.$inferSelect;
export type McpLlamada = typeof mcpLlamadas.$inferSelect;

export type Creador = typeof creadores.$inferSelect;
export type TipoPieza = typeof tiposPieza.$inferSelect;
export type Pieza = typeof piezas.$inferSelect;
export type Tematica = typeof tematicas.$inferSelect;
export type Referente = typeof referentes.$inferSelect;
export type Candidato = typeof candidatos.$inferSelect;
export type Calificacion = typeof calificaciones.$inferSelect;

// Definiciones de hecho (407 fase 2): vistas de SOLO LECTURA creadas por la migracion 0160, no tablas.
export { definicionAgendas, definicionCitas } from "./definiciones";
