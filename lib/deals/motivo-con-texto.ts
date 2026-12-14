import { and, asc, eq } from "drizzle-orm";
import { motivos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import type { TipoMotivo } from "./etapas";

/** Lo que dice el CRM de un motivo que no sirve para esa lista, con los que sí sirven. */
export async function mensajeDeMotivoFueraDeLista(db: Db, tipo: TipoMotivo): Promise<string> {
  const validos = await db
    .select({ nombre: motivos.nombre })
    .from(motivos)
    .where(and(eq(motivos.tipo, tipo), eq(motivos.activo, true)))
    .orderBy(asc(motivos.nombre));
  const lista = validos.length > 0 ? validos.map((m) => m.nombre).join(", ") : "ninguno activo";
  return `El motivo no existe, está inactivo o pertenece a otra lista. Motivos válidos: ${lista}.`;
}

async function motivoDeLaLista(db: Db, motivoId: string, tipo: TipoMotivo) {
  const [motivo] = await db
    .select({ pideTexto: motivos.pideTexto })
    .from(motivos)
    .where(and(eq(motivos.id, motivoId), eq(motivos.tipo, tipo), eq(motivos.activo, true)));
  if (!motivo) throw new ErrorDeApp(await mensajeDeMotivoFueraDeLista(db, tipo), 422);
  return motivo;
}

/** El motivo tiene que existir, estar activo y ser de la lista que el movimiento pide. */
export async function exigirMotivoDeLaLista(db: Db, motivoId: string, tipo: TipoMotivo): Promise<void> {
  await motivoDeLaLista(db, motivoId, tipo);
}

/**
 * Exige la explicación solo cuando así lo configura el motivo de la lista esperada: la marca
 * `pide_texto` ("Otro"), nunca el nombre. Anotar conserva el mismo contrato de re-agenda.
 */
export async function exigirTextoDelMotivo(
  db: Db,
  motivoId: string,
  tipo: TipoMotivo,
  comentario: string | null | undefined,
): Promise<void> {
  const motivo = await motivoDeLaLista(db, motivoId, tipo);
  if (motivo.pideTexto && !comentario?.trim()) {
    throw new ErrorDeApp("Este motivo pide que escribas el porqué.", 422);
  }
}
