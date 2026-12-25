import { createHash, randomUUID } from "node:crypto";
import { and, eq, exists, isNull, or } from "drizzle-orm";
import { z } from "zod";

import { abonos, archivos, devoluciones, leadAnexos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { fechaDeInstanteEnBogota } from "@/lib/format";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import type { Almacen } from "./almacen";
import {
  excesoDePeso, extensionDeTipo, TIPOS_DE_PUSH, TIPOS_PERMITIDOS, tipoPorBytesMagicos, type TipoDePush,
} from "./reglas";
import { crearAlmacenSupabase } from "./supabase";
import { crearAlmacenEnDisco } from "./disco";
import { esUrlLocal } from "@/lib/db/es-local";

const entradaSubida = (tipos: typeof TIPOS_PERMITIDOS | typeof TIPOS_DE_PUSH) => z.object({
  programId: z.string().uuid(),
  tipoMime: z.enum(tipos, { error: "El tipo de archivo no está permitido." }),
  bytes: z.number().int().positive("El archivo debe tener contenido."),
  actorId: z.string().uuid(),
}).superRefine(({ tipoMime, bytes }, ctx) => {
  const exceso = excesoDePeso(tipoMime, bytes);
  if (exceso) ctx.addIssue({ code: "custom", path: ["bytes"], message: exceso });
});

/** Sin destino, el archivo es de una persona o de un pago. */
type Destino = { para?: "pushes" };

/**
 * La fila no dice para qué se subió: lo dice su ruta, que escribe el servidor y no cambia. Que nadie lo use todavía no
 * basta: el comprobante que un abono reemplazó también queda suelto.
 */
const CARPETA_DE_PUSHES = "pushes";
export const esArchivoDePush = (ruta: string): boolean => ruta.split("/")[1] === CARPETA_DE_PUSHES;

export interface ArchivoVerificado {
  archivoId: string;
  programId: string;
  bytes: number;
  sha256: string;
}

export function almacenDeArchivos(): Almacen {
  if (esUrlLocal(process.env.DATABASE_URL ?? "")) return crearAlmacenEnDisco();
  const url = process.env.SUPABASE_URL;
  const clave = process.env.SUPABASE_SECRET_KEY;
  if (!url || !clave) throw new ErrorDeApp("El almacén de archivos no está configurado.", 503);
  return crearAlmacenSupabase(url, clave);
}

export async function pedirSubida(
  db: Db,
  almacen: Almacen,
  entrada: { programId: string; tipoMime: string; bytes: number; actorId: string } & Destino,
) {
  return normalizando(async () => {
    const datos = entradaSubida(entrada.para ? TIPOS_DE_PUSH : TIPOS_PERMITIDOS).parse(entrada);
    const archivoId = randomUUID();
    const mes = fechaDeInstanteEnBogota(new Date()).slice(0, 7);
    const carpeta = entrada.para ? `${CARPETA_DE_PUSHES}/${mes}` : mes;
    const ruta = `${datos.programId}/${carpeta}/${archivoId}.${extensionDeTipo(datos.tipoMime)}`;
    await db.insert(archivos).values({
      id: archivoId,
      programId: datos.programId,
      ruta,
      tipoMime: datos.tipoMime,
      bytes: datos.bytes,
      subidoPorUserId: datos.actorId,
    });
    return { archivoId, subida: await almacen.urlDeSubida(ruta, datos.tipoMime) };
  });
}

export async function verificarArchivo(
  db: Db,
  almacen: Almacen,
  entrada: { archivoId: string; actorId: string } & Destino,
): Promise<ArchivoVerificado> {
  const [archivo] = await db.select().from(archivos).where(eq(archivos.id, entrada.archivoId));
  if (!archivo) throw new ErrorDeApp("No existe el archivo.", 404);
  if (archivo.subidoPorUserId !== entrada.actorId) {
    throw new ErrorDeApp("No puedes confirmar un archivo subido por otra persona.", 403);
  }
  if (esArchivoDePush(archivo.ruta) !== (entrada.para === "pushes")) {
    throw new ErrorDeApp("Ese archivo se subió para otra cosa. Súbelo de nuevo aquí.", 422);
  }
  if (archivo.estado === "listo") {
    return {
      archivoId: archivo.id,
      programId: archivo.programId,
      bytes: archivo.bytes,
      sha256: archivo.sha256!,
    };
  }

  const contenido = await almacen.leer(archivo.ruta);
  if (!contenido) throw new ErrorDeApp("El archivo no se subió.", 409);

  const tipoReal = tipoPorBytesMagicos(contenido);
  const exceso = excesoDePeso(archivo.tipoMime, contenido.byteLength);
  if (exceso || tipoReal !== archivo.tipoMime) {
    await almacen.borrar(archivo.ruta);
    await db.delete(archivos).where(and(eq(archivos.id, archivo.id), eq(archivos.estado, "pendiente")));
    throw new ErrorDeApp(exceso ?? "El contenido del archivo no coincide con su tipo declarado.", 422);
  }

  const sha256 = createHash("sha256").update(contenido).digest("hex");
  return { archivoId: archivo.id, programId: archivo.programId, bytes: contenido.byteLength, sha256 };
}

export async function marcarListo(db: Db, verificado: ArchivoVerificado) {
  const [confirmado] = await db.update(archivos).set({
    bytes: verificado.bytes,
    sha256: verificado.sha256,
    estado: "listo",
    confirmadoEn: new Date(),
  }).where(and(eq(archivos.id, verificado.archivoId), eq(archivos.estado, "pendiente"))).returning();
  if (confirmado) return confirmado;
  const [existente] = await db.select().from(archivos).where(eq(archivos.id, verificado.archivoId));
  if (!existente) throw new ErrorDeApp("No existe el archivo.", 404);
  return existente;
}

export async function confirmarArchivo(
  db: Db,
  almacen: Almacen,
  entrada: { archivoId: string; actorId: string } & Destino,
) {
  return marcarListo(db, await verificarArchivo(db, almacen, entrada));
}

/** La autorización de quien puede ver el comprobante corresponde al llamador (ticket 239). */
export async function urlParaVer(db: Db, almacen: Almacen, archivoId: string): Promise<string> {
  const [archivo] = await db.select().from(archivos).where(and(
    eq(archivos.id, archivoId),
    eq(archivos.estado, "listo"),
  ));
  if (!archivo) throw new ErrorDeApp("No existe el archivo.", 404);
  return almacen.urlDeLectura(archivo.ruta, 60);
}

/**
 * ¿Este archivo es de este programa y sigue en pie? Cualquier estado: el estado `listo` lo exige `urlParaVer`.
 * El archivo de un anexo que se quitó ya no se abre; el de un comprobante de abono o devolución (aunque también
 * haya sido un anexo que se quitó) o uno aún sin anexo, sí.
 */
export async function archivoDelPrograma(db: Db, archivoId: string, programId: string): Promise<boolean> {
  const [archivo] = await db
    .select({ id: archivos.id })
    .from(archivos)
    .leftJoin(leadAnexos, eq(leadAnexos.archivoId, archivos.id))
    .where(and(
      eq(archivos.id, archivoId),
      eq(archivos.programId, programId),
      or(
        isNull(leadAnexos.id),
        vigente(leadAnexos),
        exists(db.select({ id: abonos.id }).from(abonos).where(and(eq(abonos.comprobanteArchivoId, archivos.id), incluyendoAnulados(abonos)))),
        exists(db.select({ id: devoluciones.id }).from(devoluciones)
          .where(and(eq(devoluciones.comprobanteArchivoId, archivos.id), incluyendoAnulados(devoluciones)))),
      ),
    ));
  return archivo != null;
}

/** El archivo que un push puede llevar: de su programa, ya verificado y subido para pushes. Un comprobante nunca lo es. */
export async function archivoParaPush(
  db: Db, archivoId: string, programId: string,
): Promise<{ ruta: string; tipoMime: TipoDePush } | null> {
  const [archivo] = await db.select({ ruta: archivos.ruta, tipoMime: archivos.tipoMime }).from(archivos)
    .where(and(eq(archivos.id, archivoId), eq(archivos.programId, programId), eq(archivos.estado, "listo")));
  const tipoMime = TIPOS_DE_PUSH.find((tipo) => tipo === archivo?.tipoMime);
  return archivo && tipoMime && esArchivoDePush(archivo.ruta) ? { ruta: archivo.ruta, tipoMime } : null;
}
