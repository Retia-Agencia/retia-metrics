import { asc, desc, eq } from "drizzle-orm";
import type { TipoDePush } from "@/lib/archivos/reglas";
import { archivos, pushes, pushPlantillas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { credencialesKapso } from "@/lib/integraciones";
import { consultarAprobaciones } from "@/lib/pushes/aprobacion";
import { DE_OTRA_CUENTA, impedimentoDeEnvio, type BotonDePush } from "@/lib/pushes/reglas";
import type { EnvioDePush } from "@/lib/pushes/vocabulario";

export type ArchivoDePush = { id: string; tipoMime: TipoDePush };
export type MensajeDePush = { cuerpo: string; archivo: ArchivoDePush | null; botones: BotonDePush[] };

type AvisoDeMensaje = { texto: string; tono: "exito" | "info" | "alerta" | "peligro"; detalle: string | null };
export type EstadoDelMensaje = {
  /** El que está en uso y, si hay uno más nuevo sin aprobar, ese también. */
  avisos: AvisoDeMensaje[];
  /** Hay uno aprobado que se puede enviar mientras se revisa el nuevo. */
  enUso: boolean;
  /** La versión que no llegó a Meta y se puede volver a mandar. */
  porEnviarId: string | null;
};

export type PushVisible = {
  id: string;
  nombre: string;
  activo: boolean;
  envio: EnvioDePush;
  /** El más nuevo, esté aprobado o no: es el que se sigue editando. */
  mensaje: MensajeDePush | null;
  /** Guardarlo de nuevo lo manda a revisión aunque no cambie. */
  mensajeDeOtraCuenta: boolean;
  estado: EstadoDelMensaje;
};

type Version = typeof pushPlantillas.$inferSelect;

const EN_PALABRAS: Record<Version["estado"], Pick<AvisoDeMensaje, "texto" | "tono">> = {
  por_enviar: { texto: "Por enviar a revisión", tono: "alerta" },
  en_revision: { texto: "En revisión", tono: "info" },
  aprobada: { texto: "En uso", tono: "exito" },
  rechazada: { texto: "Rechazado", tono: "peligro" },
  pausada: { texto: "Pausado por Meta", tono: "peligro" },
  bloqueada: { texto: "Bloqueado por Meta", tono: "peligro" },
};

const A_MARKETING: AvisoDeMensaje = {
  texto: "Meta lo pasó a marketing", tono: "alerta",
  detalle: "Así no les llega a números de Estados Unidos ni a quien detuvo estos mensajes.",
};

function avisoDe(version: Version, wabaId: string, hayOtroEnUso: boolean): AvisoDeMensaje {
  if (version.wabaId !== wabaId) return { texto: "De otra cuenta", tono: "alerta", detalle: DE_OTRA_CUENTA };
  const detalle = version.estado === "por_enviar"
    ? "No llegó a Meta. Vuelve a enviarlo; si no lo acepta, cambia el texto."
    : version.motivo ?? impedimentoDeEnvio(version, wabaId);
  return {
    ...EN_PALABRAS[version.estado],
    detalle: [detalle, hayOtroEnUso ? "Mientras tanto sigue el anterior." : null].filter((parte) => parte !== null).join(" ") || null,
  };
}

/** `versiones` va de la más nueva a la más vieja. */
function estadoDelMensaje(versiones: Version[], wabaId: string): EstadoDelMensaje {
  const [ultima] = versiones;
  const vigente = versiones.find((version) => version.vigente);
  const nueva = ultima && !ultima.vigente ? ultima : null;
  const enUso = vigente !== undefined && impedimentoDeEnvio(vigente, wabaId) === null;
  return {
    enUso,
    avisos: [
      ...(vigente ? [avisoDe(vigente, wabaId, false)] : []),
      ...(nueva ? [avisoDe(nueva, wabaId, enUso)] : []),
      ...([vigente, nueva].some((version) => version?.categoria === "MARKETING") ? [A_MARKETING] : []),
    ],
    porEnviarId: nueva?.estado === "por_enviar" && nueva.wabaId === wabaId ? nueva.id : null,
  };
}

/** Los pushes del programa con lo último que se supo de sus mensajes, o `null` si no hay número conectado. */
export async function pushesDelPrograma(db: Db, programId: string): Promise<PushVisible[] | null> {
  const [kapso, filas, versiones] = await Promise.all([
    credencialesKapso(db, programId),
    db.select().from(pushes).where(eq(pushes.programId, programId)).orderBy(asc(pushes.createdAt)),
    db.select({ version: pushPlantillas, tipoMime: archivos.tipoMime }).from(pushPlantillas)
      .leftJoin(archivos, eq(archivos.id, pushPlantillas.archivoId))
      .where(eq(pushPlantillas.programId, programId)).orderBy(desc(pushPlantillas.version)),
  ]);
  if (!kapso) return null;
  const porPush = Map.groupBy(versiones, ({ version }) => version.pushId);
  return filas.map(({ id, nombre, activo, momento, minutos, dias, hora, diasSemanaCita, confirmacion, resultados, frenoHoras }) => {
    const suyas = porPush.get(id) ?? [];
    const [ultima] = suyas;
    return {
      id, nombre, activo,
      envio: { momento, minutos, dias, hora, diasSemanaCita, confirmacion, resultados, frenoHoras },
      mensaje: ultima ? {
        cuerpo: ultima.version.cuerpo,
        archivo: ultima.version.archivoId ? { id: ultima.version.archivoId, tipoMime: ultima.tipoMime as TipoDePush } : null,
        botones: ultima.version.botones as BotonDePush[],
      } : null,
      mensajeDeOtraCuenta: ultima !== undefined && ultima.version.wabaId !== kapso.wabaId,
      estado: estadoDelMensaje(suyas.map(({ version }) => version), kapso.wabaId),
    };
  });
}

const MINUTOS_ENTRE_CONSULTAS = 5;

/**
 * Le pregunta a Meta por lo que no se ha preguntado en los últimos minutos. Si Kapso falla, `falla` dice por qué y quedan
 * los estados conocidos, con lo que sí alcanzó a contestar.
 */
export async function estadosAlDia(
  db: Db, programId: string, conocidos: PushVisible[], f: typeof globalThis.fetch,
): Promise<{ estados: Map<string, EstadoDelMensaje>; falla: string | null }> {
  const consultadasAntesDe = new Date(Date.now() - MINUTOS_ENTRE_CONSULTAS * 60_000);
  const { cuantas, falla } = await consultarAprobaciones(db, programId, f, { consultadasAntesDe }).then(
    (cuantas) => ({ cuantas, falla: null }),
    (error: unknown) => ({ cuantas: 1, falla: error instanceof ErrorDeApp ? error.message : "Inténtalo en unos minutos." }),
  );
  const pushes = cuantas > 0 ? await pushesDelPrograma(db, programId) : null;
  return { estados: new Map((pushes ?? conocidos).map(({ id, estado }) => [id, estado])), falla };
}
