import { eq, max } from "drizzle-orm";
import { exigirAccesoAlPrograma, type ActorConAcceso } from "./acceso-programa";
import { moldeDeCatalogo } from "./molde";
import { archivoParaPush, pedirSubida } from "@/lib/archivos";
import type { Almacen } from "@/lib/archivos/almacen";
import { configuraPrograma } from "@/lib/auth/roles";
import { crearConRastro } from "@/lib/crm/rastro";
import { esViolacionUnica } from "@/lib/db/errores";
import { pushes, pushPlantillas } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { credencialesKapso } from "@/lib/integraciones";
import { esquemaMensajeDePush, esquemaPush, type EntradaMensajeDePush, type EntradaPush } from "@/lib/pushes/reglas";

const catalogo = (db: Db) => moldeDeCatalogo({
  tabla: pushes,
  nombreTabla: "pushes",
  esquema: esquemaPush,
  etiqueta: (fila) => String(fila.nombre),
  nombreEntidad: "un push",
  dependientes: [{ tabla: pushPlantillas, columna: pushPlantillas.pushId }],
}, db);

export async function exigirQuienConfigura(db: Db, actor: ActorConAcceso, programId: string): Promise<void> {
  const mensaje = "No puedes configurar los pushes de este programa.";
  if (!configuraPrograma(actor.rol)) throw new ErrorDeApp(mensaje, 403);
  await exigirAccesoAlPrograma(db, actor, programId, mensaje);
}

export async function exigirKapso(db: Db, programId: string) {
  const kapso = await credencialesKapso(db, programId);
  if (!kapso) throw new ErrorDeApp("Primero conecta el número de WhatsApp en Integraciones.", 422);
  return kapso;
}

/** El programa sale de la fila guardada, nunca de lo que mande el llamador. */
async function pushConfigurable(db: Db, actor: ActorConAcceso, id: string) {
  const [push] = await db.select({ id: pushes.id, programId: pushes.programId, nombre: pushes.nombre })
    .from(pushes).where(eq(pushes.id, id));
  if (!push) throw new ErrorDeApp("No existe ese push.", 404);
  await exigirQuienConfigura(db, actor, push.programId);
  return push;
}

/** Nace apagado. */
export async function crearPush(db: Db, actor: ActorConAcceso, input: EntradaPush): Promise<string> {
  return normalizando(async () => {
    const datos = esquemaPush.parse(input);
    await exigirQuienConfigura(db, actor, datos.programId);
    return (await catalogo(db).crear(actor.id, datos)).id;
  });
}

/** Cuándo sale y a quién. Aplica al instante y no toca sus mensajes. */
export async function editarPush(
  db: Db, actor: ActorConAcceso, id: string, input: Omit<EntradaPush, "programId">,
): Promise<void> {
  await normalizando(async () => {
    const push = await pushConfigurable(db, actor, id);
    await catalogo(db).editar(actor.id, id, { ...input, programId: push.programId });
  });
}

export async function prenderPush(db: Db, actor: ActorConAcceso, id: string, prendido: boolean): Promise<void> {
  await pushConfigurable(db, actor, id);
  await (prendido ? catalogo(db).reactivar(actor.id, id) : catalogo(db).desactivar(actor.id, id));
}

/** Un push con mensajes no se borra: se apaga. */
export async function borrarPush(db: Db, actor: ActorConAcceso, id: string) {
  await pushConfigurable(db, actor, id);
  return catalogo(db).borrarSiNoSeUso(actor.id, id);
}

/** Comprueba el permiso ANTES de dar la URL de subida. Quien subió el archivo lo confirma con `confirmarArchivo`. */
export async function pedirSubidaParaPush(
  db: Db, almacen: Almacen, actor: ActorConAcceso, archivo: { programId: string; tipoMime: string; bytes: number },
) {
  await exigirQuienConfigura(db, actor, archivo.programId);
  return pedirSubida(db, almacen, { ...archivo, actorId: actor.id, para: "pushes" });
}

/** Guarda un mensaje como versión nueva, sin aprobar. La vigente no se toca. */
export async function crearVersionDePush(
  db: Db, actor: ActorConAcceso, pushId: string, input: EntradaMensajeDePush,
): Promise<string> {
  return normalizando(async () => {
    const push = await pushConfigurable(db, actor, pushId);
    const mensaje = esquemaMensajeDePush.parse(input);
    const kapso = await exigirKapso(db, push.programId);
    if (mensaje.archivoId && !(await archivoParaPush(db, mensaje.archivoId, push.programId))) {
      throw new ErrorDeApp("Ese archivo no se subió para un push de este programa. Súbelo aquí.", 400);
    }
    const [{ ultima }] = await db.select({ ultima: max(pushPlantillas.version) })
      .from(pushPlantillas).where(eq(pushPlantillas.pushId, pushId));
    const version = (ultima ?? 0) + 1;
    try {
      return await crearConRastro(
        { db, tabla: pushPlantillas, nombreTabla: "push_plantillas", actorId: actor.id, etiqueta: `${push.nombre} · v${version}` },
        {
          ...mensaje, programId: push.programId, pushId, version, wabaId: kapso.wabaId,
          // Meta solo admite minúsculas, dígitos y guion bajo. Sale del id: el nombre del push se puede cambiar y repetir.
          nombreMeta: `push_${pushId.replaceAll("-", "")}_v${version}`,
        },
      );
    } catch (error) {
      if (esViolacionUnica(error)) throw new ErrorDeApp("Alguien guardó otra versión al mismo tiempo. Inténtalo de nuevo.", 409);
      throw error;
    }
  });
}
