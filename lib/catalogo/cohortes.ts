import { eq } from "drizzle-orm";
import { z } from "zod";
import { changeLog, cohorts } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { columnasCohorteConEstado } from "@/lib/cohortes/estado";
import { hoyEnBogota } from "@/lib/format";
import type { OrigenOperativo } from "@/lib/crm/rastro";

/**
 * Ciclos de un programa (ticket 014, ADR 0151). El ciclo no tiene alta propia: nace con su primer SKU en `crearSku`
 * (ADR 0139), y su periodo de ventas es un derivado de sus SKUs que solo escribe `sincronizarCiclo`
 * (lib/catalogo/ciclo.ts). La meta de cupos y el inicio de clases son de cada SKU y la meta de leads por dia es del
 * programa. A mano solo se editan sus notas (`editarCohorte`) y sus objetivos de pauta (`objetivos.ts`).
 */

/** id de una cohorte: uuid o error de validacion (400). */
const esquemaId = z.string().uuid("El identificador no es válido.");

/**
 * Lo que la pantalla edita de un ciclo existente: sus notas (ADR 0151 punto 6). La ventana, la meta de cupos y el
 * inicio de clases son de cada SKU (se editan en el popup del SKU) y la meta de leads por día es del programa (pestaña
 * Programa); el periodo del ciclo es derivado y nadie lo edita a mano.
 */
export const esquemaNotasDeCohorte = z.object({
  notas: z.string().trim().max(500, "Máximo 500 caracteres.").nullable()
    .transform((v) => (v === "" ? null : v)),
}).strict();

export type EntradaNotasDeCohorte = z.input<typeof esquemaNotasDeCohorte>;

/** Valida el id como uuid; un id invalido sale como ErrorDeApp 400, nunca como 500. */
function idValido(id: string): string {
  const parsed = esquemaId.safeParse(id);
  if (!parsed.success) {
    throw new ErrorDeApp(parsed.error.issues[0]?.message ?? "Identificador inválido.", 400);
  }
  return parsed.data;
}

/** Etiqueta legible de una cohorte para `change_log`. */
function etiquetaDe(fila: { codigo: string }): string {
  return fila.codigo;
}

/** Lee una cohorte por id, como la ven los lectores: meta y clases de sus SKUs, meta de leads del programa (ADR 0151). */
async function leerCohorte(db: Db, id: string) {
  const [fila] = await db.select(columnasCohorteConEstado(hoyEnBogota())).from(cohorts).where(eq(cohorts.id, id));
  return fila;
}

/** Lista las cohortes de un programa. */
export async function listarCohortes(db: Db, programId: string) {
  const id = idValido(programId);
  const filas = await unaVezPorSolicitud(db, claveDe("listarCohortes", id), () =>
    db.select(columnasCohorteConEstado(hoyEnBogota()))
      .from(cohorts).where(eq(cohorts.programId, id)));
  return [...filas];
}

/**
 * Edita las notas de un ciclo, lo único suyo que se escribe a mano además de los objetivos de pauta (que tienen su
 * escritor en `objetivos.ts`). Registra el cambio en `change_log`; si no cambia, no escribe. No toca el periodo ni los
 * SKUs, así que no necesita `bloquearCiclo`.
 */
export async function editarCohorte(
  db: Db,
  actorId: string,
  id: string,
  input: EntradaNotasDeCohorte,
  origen: OrigenOperativo = "app",
) {
  return normalizando(async () => {
    const objetivoId = idValido(id);
    const { notas } = esquemaNotasDeCohorte.parse(input);
    return db.transaction(async (txBase) => {
      const tx = txBase as Db;
      const [actual] = await tx.select({ codigo: cohorts.codigo, notas: cohorts.notas })
        .from(cohorts).where(eq(cohorts.id, objetivoId)).for("update");
      if (!actual) throw new ErrorDeApp("No existe una cohorte con ese id.", 404);
      if (actual.notas !== notas) {
        await tx.update(cohorts).set({ notas }).where(eq(cohorts.id, objetivoId));
        await tx.insert(changeLog).values({
          tabla: "cohorts",
          registroId: objetivoId,
          etiqueta: etiquetaDe(actual),
          campo: "notas",
          valorAnterior: actual.notas,
          valorNuevo: notas,
          origen,
          userId: actorId,
        });
      }
      return (await leerCohorte(tx, objetivoId))!;
    });
  });
}
