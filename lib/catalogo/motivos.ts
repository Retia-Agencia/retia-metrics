import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { calls, dealEtapaHistorial, deals, motivos as tablaMotivos, tipoMotivoEnum } from "@/lib/db/schema";
import { db as dbDeLaApp } from "@/lib/db";
import type { Db } from "@/lib/db/tipos";
import { moldeDeCatalogo } from "./molde";
import { TIPOS_DE_MOTIVO_EXIGIDOS, NOMBRE_DE_PENDIENTE } from "@/lib/deals/etapas";
import { ErrorDeApp } from "@/lib/errors";
import type { OrigenOperativo } from "@/lib/crm/rastro";

/**
 * Motivos de perdida de una llamada (ADR 0012, ADR 0015), sobre el molde de
 * catalogo.
 *
 * Un solo esquema zod para toda la entidad: lo usan el formulario, el route
 * handler y cualquier codigo. No hay dos validaciones de la misma cosa.
 *
 * `tipo` decide a que LISTA pertenece (Mani 27-sep, ticket 103): el motor solo acepta
 * un motivo de la lista que la flecha pide (P `perdida`, T29 `reagenda`, T15
 * `retroceso`, R `recuperacion`). Es TIPO y no catalogo porque el codigo decide con el.
 * Default `perdida`: todo lo que existia antes del 27-sep era de perdida (ADR 0015), y
 * la pantalla que no lo elija crea uno de perdida sin romperse.
 */
export const esquemaMotivo = z.object({
  nombre: z.string().trim().min(1, "El nombre es obligatorio.").max(80, "Maximo 80 caracteres."),
  tipo: z.enum(tipoMotivoEnum.enumValues).default("perdida"),
  pideTexto: z.boolean().default(false),
});

/** Las listas que se ofrecen al crear un motivo (`correccion` ya no se crea) y su nombre en pantalla. */
export const LISTAS_DE_MOTIVO = ["perdida", "reagenda", "retroceso", "recuperacion", "a_futuro"] as const;
export const NOMBRE_DE_LISTA_DE_MOTIVO: Readonly<Record<(typeof LISTAS_DE_MOTIVO)[number], string>> = {
  perdida: "Pérdida",
  reagenda: NOMBRE_DE_PENDIENTE.reagenda,
  retroceso: "Retroceso",
  recuperacion: "Recuperación",
  a_futuro: "A futuro",
};

/** Entrada validada para crear o editar un motivo (con `tipo` opcional: default `perdida`). */
export type EntradaMotivo = z.input<typeof esquemaMotivo>;

/** Catalogo de motivos. Recibe la base (por defecto la de la app). */
export function motivos(db?: Db) {
  // El molde se parametriza con la ENTRADA (`z.input`), donde `tipo` es opcional por su
  // default: asi el catalogo generico —que solo escribe `nombre`— sigue creando motivos
  // (de `perdida`) sin pasar `tipo`, y el tipo encaja con `EntradaCatalogo`.
  const catalogo = moldeDeCatalogo<EntradaMotivo>(
    {
      tabla: tablaMotivos,
      nombreTabla: "motivos",
      esquema: esquemaMotivo as unknown as z.ZodType<EntradaMotivo>,
      etiqueta: (fila) => String(fila.nombre),
      nombreEntidad: "un motivo",
      // Quien lo referencia por FK `restrict` (ADR 0026 punto 6). Sin esto el molde contaba
      // cero y un motivo ya usado reventaba con la FK al borrarse, en vez de desactivarse.
      dependientes: [
        { tabla: calls, columna: calls.motivoId },
        { tabla: deals, columna: deals.motivoId },
        { tabla: dealEtapaHistorial, columna: dealEtapaHistorial.motivoId },
      ],
    },
    db,
  );
  /** Retirar el único motivo activo de una lista que una flecha exige dejaría esa etapa sin poder alcanzarse. */
  async function exigirOtroActivoDeSuLista(id: string) {
    const fila = await catalogo.leer(id);
    if (!fila?.activo || !TIPOS_DE_MOTIVO_EXIGIDOS.has(fila.tipo as never)) return;
    const [otro] = await (db ?? dbDeLaApp)
      .select({ id: tablaMotivos.id })
      .from(tablaMotivos)
      .where(and(eq(tablaMotivos.tipo, fila.tipo as never), eq(tablaMotivos.activo, true), ne(tablaMotivos.id, id)))
      .limit(1);
    if (otro) return;
    const lista = NOMBRE_DE_LISTA_DE_MOTIVO[fila.tipo as keyof typeof NOMBRE_DE_LISTA_DE_MOTIVO] ?? String(fila.tipo);
    throw new ErrorDeApp(
      `Es el único motivo activo de la lista «${lista}»: sin él nadie puede mover un deal a esa etapa. Crea otro de la misma lista antes de retirarlo.`,
      409,
    );
  }
  return {
    ...catalogo,
    desactivar: async (userId: string, id: string, origen?: OrigenOperativo) => {
      await exigirOtroActivoDeSuLista(id);
      return catalogo.desactivar(userId, id, origen);
    },
    borrarSiNoSeUso: async (userId: string, id: string, origen?: OrigenOperativo) => {
      await exigirOtroActivoDeSuLista(id);
      return catalogo.borrarSiNoSeUso(userId, id, origen);
    },
    crear: async (userId: string, input: EntradaMotivo, origen?: OrigenOperativo) => {
      if (input.tipo === "correccion") {
        throw new ErrorDeApp("Los motivos de corrección ya no se crean; escribe el motivo al deshacer.", 400);
      }
      return catalogo.crear(userId, input, origen);
    },
  };
}
