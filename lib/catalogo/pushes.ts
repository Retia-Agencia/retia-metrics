import { desc, eq, max } from "drizzle-orm";
import { z } from "zod";
import { exigirAccesoAlPrograma, type ActorConAcceso } from "./acceso-programa";
import { moldeDeCatalogo } from "./molde";
import { archivoParaPush, pedirSubida } from "@/lib/archivos";
import type { Almacen } from "@/lib/archivos/almacen";
import { configuraPrograma } from "@/lib/auth/roles";
import { crearConRastro } from "@/lib/crm/rastro";
import { enTransaccion } from "@/lib/db/en-transaccion";
import { esViolacionUnica } from "@/lib/db/errores";
import { pushes, pushPlantillas } from "@/lib/db/schema";
import { textoDeBitacora } from "@/lib/db/texto-de-bitacora";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { credencialesKapso } from "@/lib/integraciones";
import { esquemaMensajeDePush, esquemaPush, impedimentoDeEnvio, type EntradaMensajeDePush, type EntradaPush } from "@/lib/pushes/reglas";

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

const NO_EXISTE = "No existe ese push.";
const esquemaId = z.uuid("Push inválido.");

/** El programa sale de la fila guardada, nunca de lo que mande el llamador. */
async function pushConfigurable(db: Db, actor: ActorConAcceso, id: string) {
  const [push] = await db.select({ id: pushes.id, programId: pushes.programId, nombre: pushes.nombre })
    .from(pushes).where(eq(pushes.id, id));
  if (!push) throw new ErrorDeApp(NO_EXISTE, 404);
  await exigirQuienConfigura(db, actor, push.programId);
  return push;
}

/** Nace apagado. */
export async function crearPush(db: Db, actor: ActorConAcceso, input: EntradaPush, id?: string): Promise<string> {
  return normalizando(async () => {
    const datos = esquemaPush.parse(input);
    await exigirQuienConfigura(db, actor, datos.programId);
    return (await catalogo(db).crear(actor.id, datos, "app", id)).id;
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

const versionesDe = (db: Db, pushId: string) =>
  db.select().from(pushPlantillas).where(eq(pushPlantillas.pushId, pushId)).orderBy(desc(pushPlantillas.version));

/** Apagar siempre se puede; prender exige un mensaje que se pueda enviar. */
export async function prenderPush(db: Db, actor: ActorConAcceso, id: string, prendido: boolean): Promise<void> {
  const push = await pushConfigurable(db, actor, id);
  if (!prendido) {
    await catalogo(db).desactivar(actor.id, id);
    return;
  }
  const { wabaId } = await exigirKapso(db, push.programId);
  const versiones = await versionesDe(db, id);
  const mensaje = versiones.find(({ vigente }) => vigente) ?? versiones[0];
  const impedimento = mensaje ? impedimentoDeEnvio(mensaje, wabaId) : "Le falta el mensaje.";
  if (impedimento) throw new ErrorDeApp(`Todavía no se puede prender. ${impedimento}`, 422);
  await catalogo(db).reactivar(actor.id, id);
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

/**
 * Guarda el push y su mensaje, los dos o ninguno. El id de uno nuevo lo trae el formulario: si la respuesta se pierde y se
 * repite, el segundo intento actualiza el push que dejó el primero. `versionId` es la versión por mandar a aprobar: nula si
 * el mensaje quedó igual al último, porque otra versión idéntica no cambia nada y Meta rechaza un texto repetido.
 */
export async function guardarPush(
  db: Db, actor: ActorConAcceso, { id, nuevo }: { id: string; nuevo: boolean }, input: EntradaPush, mensaje: EntradaMensajeDePush | null,
): Promise<{ versionId: string | null }> {
  const { programId } = await normalizando(async () => {
    esquemaId.parse(id);
    return esquemaPush.parse(input);
  });
  await exigirQuienConfigura(db, actor, programId);

  const guardar = () => enTransaccion(db, async (tx) => {
    const [guardado] = await tx.select({ programId: pushes.programId }).from(pushes).where(eq(pushes.id, id));
    // Uno de otro programa responde igual que uno que no existe.
    if (guardado ? guardado.programId !== programId : !nuevo) throw new ErrorDeApp(NO_EXISTE, 404);
    if (guardado) await editarPush(tx, actor, id, input);
    else await crearPush(tx, actor, input, id);
    if (!mensaje) return { versionId: null };

    const [ultima] = await versionesDe(tx, id).limit(1);
    const { wabaId } = await exigirKapso(tx, programId);
    const escrito = await normalizando(async () => esquemaMensajeDePush.parse(mensaje));
    const igual = ultima?.wabaId === wabaId && ultima.cuerpo === escrito.cuerpo && ultima.archivoId === escrito.archivoId
      && textoDeBitacora(ultima.botones) === textoDeBitacora(escrito.botones);
    return { versionId: igual ? null : await crearVersionDePush(tx, actor, id, mensaje) };
  });
  try {
    return await guardar();
  } catch (error) {
    // El id de un push nuevo solo lo conoce su formulario: un choque es ese mismo guardado, que llegó dos veces a la vez.
    if (nuevo && error instanceof ErrorDeApp && error.status === 409) return guardar();
    throw error;
  }
}
