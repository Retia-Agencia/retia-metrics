import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { motivos as catalogoDeMotivos } from "@/lib/catalogo/motivos";
import { crearConRastro, type OrigenOperativo } from "@/lib/crm/rastro";
import { dealActividades, motivos } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import type { TipoMotivo } from "./etapas";

export const TOPE_MOTIVO_LIBRE = 80;

/** El motivo escrito al mover un deal: lo valida igual la pantalla y el MCP. */
export const esquemaMotivoLibre = z.object({
  texto: z.string().trim().min(1, "Escribe el motivo.").max(TOPE_MOTIVO_LIBRE, `El motivo no puede superar ${TOPE_MOTIVO_LIBRE} caracteres.`),
  guardarComoOpcion: z.boolean(),
});

export type MotivoLibre = z.infer<typeof esquemaMotivoLibre>;

export const MENSAJE_MOTIVO_DOBLE = "Elige un motivo o escribe uno, no ambos.";

/** Para el `superRefine` de quien recibe `motivoId` y `motivoLibre` a la vez; `campo` es como se llama ahí el motivo escrito. */
export function exigirUnSoloMotivo(datos: { motivoId?: string | null; motivoLibre?: unknown }, ctx: z.RefinementCtx, campo = "motivoLibre"): void {
  if (datos.motivoId && datos.motivoLibre) {
    ctx.addIssue({ code: "custom", path: [campo], message: MENSAJE_MOTIVO_DOBLE });
  }
}

interface EntradaResolverMotivoLibre {
  motivoLibre: MotivoLibre;
  tipo: TipoMotivo;
  actorUserId: string;
  dealId: string;
  etiqueta: string | null;
  origen: OrigenOperativo;
}

/**
 * Convierte el texto escrito durante un movimiento en un motivo del catálogo. Es la
 * excepción nombrada que permite al closer crear opciones sin administrar el catálogo:
 * toda escritura sigue pasando por el molde y conserva actor y rastro.
 */
export async function resolverMotivoLibre(
  db: Db,
  entrada: EntradaResolverMotivoLibre,
): Promise<string> {
  const texto = entrada.motivoLibre.texto.trim();
  if (!texto) throw new ErrorDeApp("Escribe el motivo.", 422);
  if (texto.length > TOPE_MOTIVO_LIBRE) throw new ErrorDeApp(`El motivo no puede superar ${TOPE_MOTIVO_LIBRE} caracteres.`, 422);

  const nombre = entrada.motivoLibre.guardarComoOpcion ? texto : "Otro";
  const [existente] = await db
    .select()
    .from(motivos)
    .where(and(eq(motivos.tipo, entrada.tipo), sql`lower(${motivos.nombre}) = lower(${nombre})`));
  const catalogo = catalogoDeMotivos(db);

  let motivoId = existente?.id;
  if (!existente) {
    const creado = await catalogo.crear(entrada.actorUserId, {
      nombre,
      tipo: entrada.tipo,
      pideTexto: !entrada.motivoLibre.guardarComoOpcion,
    }, entrada.origen);
    motivoId = creado.id;
  } else {
    if (!existente.activo) await catalogo.reactivar(entrada.actorUserId, existente.id, entrada.origen);
    if (!entrada.motivoLibre.guardarComoOpcion && !existente.pideTexto) {
      await catalogo.editar(entrada.actorUserId, existente.id, {
        nombre: existente.nombre,
        tipo: existente.tipo,
        pideTexto: true,
      }, entrada.origen);
    }
  }

  if (!entrada.motivoLibre.guardarComoOpcion) {
    await crearConRastro(
      {
        db,
        tabla: dealActividades,
        nombreTabla: "deal_actividades",
        actorId: entrada.actorUserId,
        etiqueta: entrada.etiqueta ?? entrada.dealId,
        origen: entrada.origen,
      },
      {
        dealId: entrada.dealId,
        tipo: "nota",
        canal: null,
        userId: entrada.actorUserId,
        fecha: new Date(),
        nota: texto,
      },
    );
  }

  return motivoId!;
}
