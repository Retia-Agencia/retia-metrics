import { ETIQUETA_DE_RESULTADO } from "@/lib/deals/estado-de-llamada";
import type { ColumnaDelTablero, EtapaDeal, PendienteDeal } from "@/lib/deals/etapas";
import { etapaTrasActividad } from "@/lib/deals/actividad-mueve";

/**
 * La pregunta de cada etapa y sus respuestas (ADR 0072 punto 1; Atendido, ADR 0071
 * punto 5). La respuesta ES la flecha: elige el destino y dice qué dato pide, y
 * `moverEtapa()` valida y escribe como siempre. La ficha la muestra en vez de un menú
 * de "mover", y el Kanban la abre al soltar una tarjeta (punto 2).
 *
 * Que ninguna respuesta apunte a una flecha que no existe, y que ninguna flecha que
 * toma una persona se quede sin respuesta, lo garantiza `tests/pregunta-de-etapa.test.ts`
 * contra la tabla del motor.
 *
 * `import type` se borra en compilacion: este archivo es client-safe, como
 * `etapa-tono.ts`, y no arrastra el motor al bundle.
 */
export type AccionDeRespuesta =
  /** Una flecha del motor: a otra etapa, o la misma etapa con otro pendiente. */
  | { tipo: "mover"; a: EtapaDeal; pendiente: PendienteDeal | null }
  /** El retroceso de Compromiso Verbal: el destino lo calcula el motor del historial. */
  | { tipo: "retroceder"; destinos: readonly EtapaDeal[] }
  /** Registrar una actividad: `registrarActividad` mueve el deal (ADR 0071 puntos 1 y 2). */
  | { tipo: "actividad"; actividad: "contacto" }
  /** A ganado solo se entra con plata (ADR 0037). */
  | { tipo: "abono" }
  /** Los formularios de llamada: una cita con fecha mueve, una fallida pone Re-agenda. */
  | { tipo: "llamada"; uso: "agendar" | "reprogramar" | "fallida" };

export interface Respuesta {
  id: string;
  etiqueta: string;
  accion: AccionDeRespuesta;
  /** Solo se ofrece cuando el deal ya tiene un pendiente (E9, y PC desde Agendado). */
  soloConPendiente?: boolean;
  /** Solo con una cita vigente (llamada "agendada" sin anular): Terminó, Se movió, No asistió. */
  soloConCita?: true;
  /** Solo sin cita vigente (Calendly ya la canceló o se marcó fallida): Agendar nueva cita. */
  soloSinCita?: true;
}

export interface PreguntaDeEtapa {
  pregunta: string | null;
  respuestas: readonly Respuesta[];
}

const descartar = (etiqueta = "Descartar"): Respuesta => ({
  id: "descartar",
  etiqueta,
  accion: { tipo: "mover", a: "cierre_perdido", pendiente: null },
});

const dejarParaMasAdelante: Respuesta = {
  id: "a_futuro",
  etiqueta: "Dejar para más adelante",
  accion: { tipo: "mover", a: "a_futuro", pendiente: null },
};

const respuestasDeRecuperacion: readonly Respuesta[] = [
  { id: "recuperar_gestion", etiqueta: "A gestión", accion: { tipo: "mover", a: "en_gestion", pendiente: null } },
  { id: "recuperar_agendado", etiqueta: "A agendado", accion: { tipo: "mover", a: "agendado", pendiente: null } },
];

const proximaCohorte = (etapa: EtapaDeal, soloConPendiente = false): Respuesta => ({
  id: "proxima_cohorte",
  etiqueta: "Próxima cohorte",
  accion: { tipo: "mover", a: etapa, pendiente: "proxima_cohorte" },
  ...(soloConPendiente ? { soloConPendiente } : {}),
});

const registrarContacto: Respuesta = {
  id: "contacto",
  etiqueta: "Registrar contacto",
  accion: { tipo: "actividad", actividad: "contacto" },
};
/**
 * "Lo estoy trabajando" (ticket 228): la respuesta de Potencial y Registrado que mueve el
 * deal a En gestión por la flecha E1 (que pasó de `sistema` a `ambos`). Pide un comentario
 * obligatorio en el diálogo de mover; esa nota del closer cuenta como la actividad que E1
 * exige. Antes esto lo hacía Anotar en silencio, y ahora Anotar nunca mueve.
 */
const loEstoyTrabajando: Respuesta = {
  id: "lo_estoy_trabajando",
  etiqueta: "Lo estoy trabajando",
  accion: { tipo: "mover", a: "en_gestion", pendiente: null },
};
const pago = (etiqueta: string): Respuesta => ({ id: "abono", etiqueta, accion: { tipo: "abono" } });

export const PREGUNTA_DE_ETAPA: Readonly<Record<EtapaDeal, PreguntaDeEtapa>> = {
  potencial: {
    pregunta: null,
    respuestas: [registrarContacto, loEstoyTrabajando, proximaCohorte("potencial"), dejarParaMasAdelante, descartar()],
  },
  registrado: {
    pregunta: null,
    respuestas: [registrarContacto, loEstoyTrabajando, proximaCohorte("registrado"), dejarParaMasAdelante, descartar()],
  },
  en_gestion: {
    pregunta: "¿Se logró el contacto?",
    respuestas: [{ ...registrarContacto, etiqueta: "Sí" }, proximaCohorte("en_gestion"), dejarParaMasAdelante, descartar()],
  },
  contactado: {
    pregunta: "¿Califica?",
    respuestas: [
      { id: "califica", etiqueta: "Sí", accion: { tipo: "mover", a: "calificado", pendiente: null } },
      { id: "negocia", etiqueta: "Negocia", accion: { tipo: "mover", a: "compromiso_verbal", pendiente: null } },
      proximaCohorte("contactado"),
      dejarParaMasAdelante,
      descartar("No califica"),
    ],
  },
  calificado: {
    pregunta: "¿Qué pasó?",
    respuestas: [
      { id: "agendo", etiqueta: "Agendó", accion: { tipo: "llamada", uso: "agendar" } },
      { id: "negocia", etiqueta: "Negocia", accion: { tipo: "mover", a: "compromiso_verbal", pendiente: null } },
      pago("Pagó"),
      {
        id: "seguimiento",
        etiqueta: "Interesado, más adelante",
        accion: { tipo: "mover", a: "calificado", pendiente: "seguimiento" },
      },
      proximaCohorte("calificado"),
      dejarParaMasAdelante,
      descartar(),
    ],
  },
  agendado: {
    pregunta: "¿Cómo va la cita?",
    respuestas: [
      { id: "termino", etiqueta: "Terminó", accion: { tipo: "mover", a: "atendido", pendiente: null }, soloConCita: true },
      { id: "se_movio", etiqueta: "Se movió", accion: { tipo: "llamada", uso: "reprogramar" }, soloConCita: true },
      // Con la cita ya fallida (Re-agenda) no hay cita que mover: se agenda una nueva (E7 limpia el pendiente).
      { id: "agendar_nueva", etiqueta: "Agendar nueva cita", accion: { tipo: "llamada", uso: "agendar" }, soloSinCita: true },
      { id: "fallida", etiqueta: `${ETIQUETA_DE_RESULTADO.no_show} o canceló`, accion: { tipo: "llamada", uso: "fallida" }, soloConCita: true },
      proximaCohorte("agendado", true),
      dejarParaMasAdelante,
      descartar(),
    ],
  },
  atendido: {
    pregunta: "¿Cómo terminó?",
    respuestas: [
      { id: "agendo", etiqueta: "Agendó", accion: { tipo: "llamada", uso: "agendar" }, soloConPendiente: true },
      pago("Pagó ahora"),
      { id: "compromiso", etiqueta: "Compromiso", accion: { tipo: "mover", a: "compromiso_verbal", pendiente: null } },
      { id: "seguimiento", etiqueta: "Seguimiento", accion: { tipo: "mover", a: "atendido", pendiente: "seguimiento" } },
      { id: "otra_llamada", etiqueta: "Otra llamada", accion: { tipo: "mover", a: "atendido", pendiente: "reagenda" } },
      proximaCohorte("atendido"),
      dejarParaMasAdelante,
      descartar("Perdido"),
    ],
  },
  compromiso_verbal: {
    pregunta: "¿Cómo va la negociación?",
    respuestas: [
      pago("Pagó"),
      {
        id: "revisando",
        etiqueta: "Revisando propuesta",
        accion: { tipo: "mover", a: "compromiso_verbal", pendiente: "seguimiento" },
      },
      {
        id: "retroceso",
        etiqueta: "Se echó para atrás",
        accion: { tipo: "retroceder", destinos: ["atendido", "contactado", "calificado"] },
      },
      proximaCohorte("compromiso_verbal"),
      dejarParaMasAdelante,
      descartar(),
    ],
  },
  ganado_parcial: {
    pregunta: null,
    respuestas: [pago("Registrar abono"), dejarParaMasAdelante, descartar("Desistió")],
  },
  ganado_completo: { pregunta: null, respuestas: [] },
  cierre_perdido: {
    pregunta: "¿Se recupera?",
    respuestas: [...respuestasDeRecuperacion, dejarParaMasAdelante],
  },
  a_futuro: {
    pregunta: "¿Retomamos?",
    respuestas: [...respuestasDeRecuperacion, descartar()],
  },
};

/** Las respuestas que el deal puede tomar hoy, según tenga pendiente y cita vigente. */
export function respuestasDe(
  etapa: EtapaDeal,
  pendiente: PendienteDeal | null,
  tieneCitaVigente: boolean,
): Respuesta[] {
  return PREGUNTA_DE_ETAPA[etapa].respuestas.filter((r) =>
    (!r.soloConPendiente || pendiente != null)
    && (!r.soloConCita || tieneCitaVigente)
    && (!r.soloSinCita || !tieneCitaVigente)
  );
}

/** Si la respuesta deja la tarjeta en la columna `columna` del Kanban. */
export function llevaA(accion: AccionDeRespuesta, etapa: EtapaDeal, columna: EtapaDeal): boolean {
  switch (accion.tipo) {
    case "mover":
      return accion.a === columna && accion.a !== etapa;
    case "retroceder":
      return accion.destinos.includes(columna);
    case "abono":
      return columna === "ganado_parcial" || columna === "ganado_completo";
    case "actividad":
      return columna === "en_gestion" || columna === "contactado";
    case "llamada":
      // Agendar sobre un deal que ya está en Agendado (cita nueva tras una fallida) no cambia de columna.
      return accion.uso === "agendar" && columna === "agendado" && etapa !== "agendado";
  }
}

export type ClaveDestino = EtapaDeal | "ganado";

export interface GrupoDeRespuestas {
  destino: ClaveDestino;
  respuestas: Respuesta[];
}

type AccionDescriptible = Respuesta | "contacto" | "nota";

/** Explica una accion con la misma regla de destino que agrupa los botones de Transicion. */
export function queHace(
  etapa: EtapaDeal,
  pendiente: PendienteDeal | null,
  accionOId: AccionDescriptible,
  orden: readonly EtapaDeal[],
  nombreDeEtapa: Record<EtapaDeal, string>,
  nombreDePendiente: Record<PendienteDeal, string>,
): string {
  const respuesta = typeof accionOId === "string" ? null : accionOId;
  const accion = respuesta?.accion;
  const id = typeof accionOId === "string" ? accionOId : accionOId.id;
  const actividad = id === "contacto" ? id : accion?.tipo === "actividad" ? accion.actividad : null;
  const registro = id === "nota"
    ? "Una nota en el historial."
    : id === "descartar"
      ? "Se pierde; pide el motivo."
      : accion?.tipo === "abono"
        ? "Registra el pago."
        : accion?.tipo === "retroceder"
          ? "Vuelve a la etapa anterior según el historial."
          : accion?.tipo === "llamada"
            ? accion.uso === "agendar"
              ? "Anota la cita con fecha."
              : accion.uso === "reprogramar"
                ? "La cita cambió de fecha."
                : "Queda para re-agendar."
            : actividad === "contacto"
              ? "Hablaste con el lead."
              : null;
  const con = (consecuencia: string) => (registro ? `${registro} ${consecuencia}` : consecuencia);
  const pasaA = (destino: EtapaDeal | undefined) =>
    destino && destino !== etapa ? con(`El deal pasa a ${nombreDeEtapa[destino]}.`) : con("No cambia la etapa.");

  // Una actividad mueve con la regla del motor, no con la de las columnas del Kanban.
  if (actividad) return pasaA(etapaTrasActividad(etapa, actividad));
  if (accion?.tipo === "abono") return con("El deal pasa a Ganado.");
  if (accion?.tipo === "mover" && accion.a === etapa && accion.pendiente != null) {
    return con(`Queda en ${nombreDeEtapa[etapa]} con ${nombreDePendiente[accion.pendiente]}.`);
  }
  return pasaA(accion ? orden.filter((candidato) => llevaA(accion, etapa, candidato)).at(-1) : undefined);
}

/**
 * Agrupa la pregunta por el destino que se presenta en pantalla (ADR 0075). Cada
 * respuesta que cambia de etapa queda en un solo boton; las dos etapas de pago son
 * una sola intencion porque el saldo decide cual escribe el motor.
 */
export function respuestasPorDestino(
  etapa: EtapaDeal,
  pendiente: PendienteDeal | null,
  tieneCitaVigente: boolean,
  orden: readonly EtapaDeal[],
): { destinos: GrupoDeRespuestas[]; sinCambio: Respuesta[] } {
  const grupos = new Map<ClaveDestino, Respuesta[]>();
  const sinCambio: Respuesta[] = [];

  for (const respuesta of respuestasDe(etapa, pendiente, tieneCitaVigente)) {
    if (respuesta.accion.tipo === "abono") {
      grupos.set("ganado", [...(grupos.get("ganado") ?? []), respuesta]);
      continue;
    }
    const destinos = orden.filter((destino) => llevaA(respuesta.accion, etapa, destino));
    const destino = destinos.at(-1);
    if (!destino) {
      sinCambio.push(respuesta);
      continue;
    }
    grupos.set(destino, [...(grupos.get(destino) ?? []), respuesta]);
  }

  const indice = (destino: ClaveDestino) => orden.indexOf(destino === "ganado" ? "ganado_parcial" : destino);
  return {
    destinos: [...grupos]
      .map(([destino, respuestas]) => ({ destino, respuestas }))
      .sort((a, b) => indice(a.destino) - indice(b.destino)),
    sinCambio,
  };
}

/**
 * Las respuestas que llevan la tarjeta a la columna donde se soltó (ADR 0072 punto 2).
 * Ninguna: la tarjeta vuelve. Una: se abre ya elegida. Varias: se escoge entre ellas.
 */
export function respuestasHacia(
  etapa: EtapaDeal,
  pendiente: PendienteDeal | null,
  tieneCitaVigente: boolean,
  columna: EtapaDeal,
): Respuesta[] {
  if (columna === etapa) return [];
  return respuestasDe(etapa, pendiente, tieneCitaVigente).filter((r) => llevaA(r.accion, etapa, columna));
}

/**
 * Las respuestas que llevan la tarjeta de la columna `desde` a la columna `hacia` del Kanban.
 * Cada columna es una etapa; los pendientes se muestran como tags (ADR 0142).
 */
export function respuestasHaciaColumna(
  etapa: EtapaDeal,
  pendiente: PendienteDeal | null,
  tieneCitaVigente: boolean,
  desde: ColumnaDelTablero,
  hacia: ColumnaDelTablero,
): Respuesta[] {
  if (desde === hacia) return [];
  return respuestasHacia(etapa, pendiente, tieneCitaVigente, hacia);
}

/**
 * Quita las respuestas que llevan a registrar un abono cuando quien mira no puede registrarlo
 * (`puedeRegistrarAbono`, lib/deals/permiso.ts). La pantalla refleja la regla del servidor: no
 * ofrece una entrada que el servidor va a rechazar después de que la persona llenó el formulario.
 */
export function sinRespuestasDeAbono<T extends { accion: AccionDeRespuesta }>(respuestas: readonly T[]): T[] {
  return respuestas.filter((r) => r.accion.tipo !== "abono");
}

/** Si la respuesta cambia la etapa del deal (va al grupo "Mover a" de Transición, ticket 176). */
export function cambiaLaEtapa(etapa: EtapaDeal, accion: AccionDeRespuesta): boolean {
  switch (accion.tipo) {
    case "mover":
      return accion.a !== etapa;
    case "retroceder":
      return accion.destinos.length > 0;
    case "abono":
      return true;
    case "actividad":
      // Una actividad mueve con la regla del motor (`etapaTrasActividad`), no con las columnas.
      return etapaTrasActividad(etapa, accion.actividad) !== etapa;
    case "llamada":
      // "Agendó" mueve a Agendado (salvo desde Agendado, donde limpia el pendiente); reprogramar y
      // fallida dejan la MISMA etapa con un pendiente.
      return accion.uso === "agendar" && etapa !== "agendado";
  }
}

export type TipoDeActividad = "contacto" | "nota";

export const TIPOS_DE_ACTIVIDAD: readonly TipoDeActividad[] = ["contacto", "nota"];

/**
 * Los tipos de actividad que NO cambian la etapa en esta etapa (ticket 176, decisión 1):
 * son los que ofrece el único botón "Registrar actividad". Contacto cuando mueve
 * (Potencial, Registrado, En gestión) vive en "Mover a" y sale de aquí. La regla la
 * decide `etapaTrasActividad`, no una lista.
 */
export function actividadesQueNoMueven(etapa: EtapaDeal): TipoDeActividad[] {
  return TIPOS_DE_ACTIVIDAD.filter((tipo) => etapaTrasActividad(etapa, tipo) === etapa);
}

/**
 * Las respuestas que un closer puede tomar sobre un deal SIN dueño (ticket 229, A-138): los
 * tres gestos que reclaman el deal solos en el servidor —Registrar contacto
 * (`registrarActividad`), "Lo estoy trabajando" (E1 por `moverConHecho`) y Anotar (`anotar`)—.
 * Anotar es un gesto aparte (no una respuesta de la pregunta), así que de la lista de
 * `moverA` solo sobreviven las respuestas `contacto` y `lo_estoy_trabajando`. Todo lo demás
 * (Descartar, Corregir, Próxima cohorte, pago, llamadas…) sigue pidiendo dueño: la reja de
 * verdad la aplica el motor (`quienNoPuede` en `mover-etapa.ts`), esto solo decide QUÉ se
 * ofrece para no mostrar botones que van a dar 403.
 *
 * Vive aquí, junto a `gruposDeTransicion`, y no en la página: es la misma pregunta ("¿qué
 * gestos se ofrecen sin dueño?") y una sola respuesta.
 */
export const RESPUESTAS_SIN_DUENO: readonly string[] = ["contacto", "lo_estoy_trabajando"];

export interface GruposDeTransicion {
  /** Cambian la etapa: un grupo por destino, cada grupo con sus respuestas. */
  moverA: GrupoDeRespuestas[];
  /** Misma etapa, queda un pendiente con fecha (Seguimiento, Re-agenda, Próxima cohorte). */
  enEspera: Respuesta[];
  /** Los tipos de actividad que no mueven y abre el único botón "Registrar actividad". */
  actividades: TipoDeActividad[];
}

/**
 * Los tres grupos de la tarjeta Transición (ticket 176, decisión 1): lo que cambia la
 * etapa ("Mover a"), lo que deja un pendiente con fecha ("Dejar en espera") y las
 * actividades que no mueven, que entran por un único botón "Registrar actividad". La
 * regla única: si una respuesta cambia la etapa, va en "Mover a".
 */
export function gruposDeTransicion(
  etapa: EtapaDeal,
  pendiente: PendienteDeal | null,
  tieneCitaVigente: boolean,
  orden: readonly EtapaDeal[],
): GruposDeTransicion {
  const { destinos, sinCambio } = respuestasPorDestino(etapa, pendiente, tieneCitaVigente, orden);
  // En "sinCambio" quedan los pendientes (mover a la misma etapa con pendiente) y las
  // actividades que no mueven; estas últimas se ofrecen por el botón de actividad, no sueltas.
  const enEspera = sinCambio.filter((respuesta) => respuesta.accion.tipo !== "actividad");
  return { moverA: destinos, enEspera, actividades: actividadesQueNoMueven(etapa) };
}

/**
 * Los grupos de "Mover a" que se ofrecen sobre un deal SIN dueño (ticket 229, A-138): se
 * recortan los de `gruposDeTransicion` a las respuestas de `RESPUESTAS_SIN_DUENO`, y un grupo
 * se conserva solo si le queda alguna respuesta ofrecible. "Dejar en espera" desaparece (todo
 * pendiente pide dueño) y las actividades también (el único contacto que se ofrece sin dueño
 * es el que mueve, y ese ya vive en "Mover a"). Anotar lo pone la pantalla aparte.
 *
 * Es una función pura sobre los grupos: la reja real sigue en el motor (`quienNoPuede`), esto
 * solo evita ofrecer un botón que daría 403.
 */
export function gruposSinDueno(grupos: GruposDeTransicion): GruposDeTransicion {
  const moverA = grupos.moverA
    .map((grupo) => ({
      ...grupo,
      respuestas: grupo.respuestas.filter((respuesta) => RESPUESTAS_SIN_DUENO.includes(respuesta.id)),
    }))
    .filter((grupo) => grupo.respuestas.length > 0);
  return { moverA, enEspera: [], actividades: [] };
}
