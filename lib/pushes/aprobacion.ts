import { eq } from "drizzle-orm";
import { archivoParaPush } from "@/lib/archivos";
import type { Almacen } from "@/lib/archivos/almacen";
import type { ActorConAcceso } from "@/lib/catalogo/acceso-programa";
import { exigirKapso, exigirQuienConfigura } from "@/lib/catalogo/pushes";
import { editarConRastro, type Contexto } from "@/lib/crm/rastro";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { pushes, pushPlantillas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { buscarPlantilla, consultarPlantilla, crearPlantilla, type RespuestaDeMeta } from "@/lib/kapso/plantillas";
import { DE_OTRA_CUENTA, type BotonDePush } from "./reglas";

type Fetch = typeof globalThis.fetch;

/** Kapso descarga el archivo una vez, al crear la plantilla. */
const SEGUNDOS_PARA_DESCARGAR = 300;

/**
 * Guarda lo que contestó Meta y, si la aprobó, la deja vigente en lugar de la anterior. Una versión más vieja que la
 * vigente nunca la reemplaza, tampoco cuando la vigente está pausada o bloqueada.
 */
async function guardarRespuesta(
  db: Db, version: { id: string; pushId: string }, respuesta: RespuestaDeMeta, preguntadaEn: Date, actorId: string | null,
): Promise<void> {
  await enTransaccion(db, async (tx) => {
    // El push es el turno: sin él, dos respuestas a la vez leen la misma vigente y chocan al reemplazarla.
    const [push] = await tx.select({ nombre: pushes.nombre }).from(pushes).where(eq(pushes.id, version.pushId)).for("no key update");
    const versiones = await tx.select().from(pushPlantillas).where(eq(pushPlantillas.pushId, version.pushId));
    const actual = versiones.find(({ id }) => id === version.id);
    if (!push || !actual) throw new ErrorDeApp("No existe ese mensaje.", 404);
    // Una respuesta más vieja que la guardada llegó tarde.
    if (actual.consultadaEn && actual.consultadaEn > preguntadaEn) return;

    const vigente = versiones.find((otra) => otra.vigente);
    const aprobada = respuesta.estado === "aprobada";
    const reemplaza = aprobada && (!vigente || vigente.version < actual.version);
    const contexto = (numero: number): Contexto => ({
      db: tx, tabla: pushPlantillas, nombreTabla: "push_plantillas", actorId, etiqueta: `${push.nombre} · v${numero}`,
      sinBitacora: ["consultadaEn"],
    });
    if (reemplaza && vigente) await editarConRastro(contexto(vigente.version), vigente.id, { vigente: false });
    await editarConRastro(contexto(actual.version), actual.id, {
      ...respuesta,
      consultadaEn: preguntadaEn,
      aprobadaEn: actual.aprobadaEn ?? (aprobada ? preguntadaEn : null),
      vigente: actual.vigente || reemplaza,
    });
  });
}

/** Manda una versión a Meta. Si falla queda «por enviar», y repetirlo no crea otra plantilla. */
export async function pedirAprobacion(
  db: Db, almacen: Almacen, actor: ActorConAcceso, versionId: string, f: Fetch,
): Promise<void> {
  const [version] = await db.select().from(pushPlantillas).where(eq(pushPlantillas.id, versionId));
  if (!version) throw new ErrorDeApp("No existe ese mensaje.", 404);
  await exigirQuienConfigura(db, actor, version.programId);
  if (version.estado !== "por_enviar") return;
  const kapso = await exigirKapso(db, version.programId);
  if (version.wabaId !== kapso.wabaId) throw new ErrorDeApp(DE_OTRA_CUENTA, 409);

  const preguntadaEn = new Date();
  let respuesta = await buscarPlantilla(kapso, version.nombreMeta, f);
  if (!respuesta) {
    const archivo = version.archivoId ? await archivoParaPush(db, version.archivoId, version.programId) : null;
    if (version.archivoId && !archivo) throw new ErrorDeApp("El archivo de este mensaje ya no sirve. Súbelo de nuevo.", 422);
    respuesta = await crearPlantilla(kapso, {
      nombre: version.nombreMeta, cuerpo: version.cuerpo, botones: version.botones as BotonDePush[],
      archivo: archivo && { url: await almacen.urlDeLectura(archivo.ruta, SEGUNDOS_PARA_DESCARGAR), tipoMime: archivo.tipoMime },
    }, f).catch(async (error: unknown) => {
      // Otra pestaña pudo crearla mientras tanto: Meta rechaza el nombre repetido, pero el mensaje sí quedó en revisión.
      const yaEstaba = error instanceof ErrorDeApp && error.causa?.startsWith("kapso_4")
        ? await buscarPlantilla(kapso, version.nombreMeta, f).catch(() => null) : null;
      if (!yaEstaba) throw error;
      return yaEstaba;
    });
  }
  await guardarRespuesta(db, version, respuesta, preguntadaEn, actor.id);
}

/**
 * Le pregunta a Meta por los mensajes del programa que todavía pueden cambiar: la vigente de cada push, las más nuevas y
 * lo que siga en revisión. Uno que falla no frena a los demás; el permiso es del llamador. Con `consultadasAntesDe` se
 * salta lo que ya se preguntó después de ese momento. Devuelve por cuántos preguntó.
 */
export async function consultarAprobaciones(
  db: Db, programId: string, f: Fetch, opciones: { consultadasAntesDe?: Date } = {},
): Promise<number> {
  const kapso = await exigirKapso(db, programId);
  const versiones = await db.select({
    id: pushPlantillas.id, pushId: pushPlantillas.pushId, version: pushPlantillas.version, vigente: pushPlantillas.vigente,
    estado: pushPlantillas.estado, wabaId: pushPlantillas.wabaId, plantillaMetaId: pushPlantillas.plantillaMetaId,
    consultadaEn: pushPlantillas.consultadaEn,
  }).from(pushPlantillas).where(eq(pushPlantillas.programId, programId));
  const vigentePorPush = new Map(versiones.filter(({ vigente }) => vigente).map(({ pushId, version }) => [pushId, version]));
  const { consultadasAntesDe } = opciones;
  const porConsultar = versiones.flatMap((version) => {
    const { plantillaMetaId, consultadaEn } = version;
    if (consultadasAntesDe && consultadaEn && consultadaEn >= consultadasAntesDe) return [];
    const puedeCambiar = version.estado === "en_revision" || version.version >= (vigentePorPush.get(version.pushId) ?? 0);
    return plantillaMetaId && version.wabaId === kapso.wabaId && puedeCambiar ? [{ ...version, plantillaMetaId }] : [];
  });

  const preguntadaEn = new Date();
  const respuestas = await Promise.allSettled(
    porConsultar.map(({ plantillaMetaId }) => consultarPlantilla(kapso, plantillaMetaId, f)),
  );
  for (const [i, respuesta] of respuestas.entries()) {
    if (respuesta.status === "fulfilled") await guardarRespuesta(db, porConsultar[i], respuesta.value, preguntadaEn, null);
  }
  const fallida = respuestas.find((respuesta) => respuesta.status === "rejected");
  if (fallida) throw fallida.reason;
  return porConsultar.length;
}
