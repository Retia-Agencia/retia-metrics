"use server";

import { z } from "zod";
import { programaVisiblePorSlug } from "@/lib/auth/alcance";
import { requireSessionDeLectura } from "@/lib/auth/guards";
import { AuthorizationError, veEquipoComercial } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { ETAPAS_EN_ORDEN, type EtapaDeal } from "@/lib/deals/etapas";
import { hoyEnBogota } from "@/lib/format";
import { detalleDeCifra } from "@/lib/queries/vista-metrica";
import { esquemaDeFiltroDeCohorte } from "@/lib/queries/cohorte-del-hub";
import { GRUPOS_DE_CIERRE, type GrupoDeCierre } from "@/lib/escalones";
import { capacidadParaMetrica, tramosDeLaFoto } from "@/lib/queries/metricas-con-filas";

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const entrada = z.object({
  slug: z.string().min(1).max(200),
  metrica: z.enum([
    "skus_vendidos", "contratado", "caja",
    "deals_creados", "agendas_creadas", "shows", "no_shows", "citas_sin_marcar", "agendas_futuras",
    // «¿Quién?»: la lista de cada closer en la métrica elegida. «¿Dónde está la plata?»: un grupo de cierre y los tramos de las fotos.
    "agendas", "cierres", "deals_por_dueno", "escalera", "compromisos_verbales", "por_cobrar_hoy",
  ]),
  /** Cada punto dice si abre solo lo que ocupa cupo: Cupos vendidos sí, Vendido no. */
  soloCupo: z.boolean(),
  moneda: z.string().regex(/^[A-Z]{3}$/).nullable(),
  desde: dia,
  hasta: dia,
  cohorteId: esquemaDeFiltroDeCohorte,
  nombreDeSku: z.string().min(1).max(300).nullable(),
  claveCloser: z.string().min(1).max(300).nullable(),
  /** El canal del deal; `null` es «Sin UTM» y ausente no filtra. */
  canal: z.string().min(1).max(300).nullable().optional(),
  /** Solo Deals creados: la etapa de hoy. */
  etapa: z.enum(ETAPAS_EN_ORDEN as [EtapaDeal, ...EtapaDeal[]]).optional(),
  /** Solo la escalera: el grupo de cierre. */
  grupo: z.enum(Object.keys(GRUPOS_DE_CIERRE) as [GrupoDeCierre, ...GrupoDeCierre[]]).optional(),
  /** Solo las fotos de plata por perseguir: el tramo, del catálogo de su métrica. */
  tramo: z.string().min(1).max(100).optional(),
  origen: z.string().min(1).max(2_000).startsWith("/"),
}).refine((valor) => valor.desde <= valor.hasta, { message: "Periodo inválido." })
  .refine((valor) => valor.etapa === undefined || valor.metrica === "deals_creados", { message: "La etapa solo acota Deals creados." })
  .refine((valor) => (valor.grupo === undefined) === (valor.metrica !== "escalera"), { message: "La escalera se abre por un grupo de cierre, y solo ella." })
  .refine((valor) => valor.tramo === undefined || tramosDeLaFoto(valor.metrica)?.some((tramo) => tramo.clave === valor.tramo), { message: "Tramo inválido para esta métrica." });

export type EntradaDetalleDePunto = z.input<typeof entrada>;

/** Lectura bajo demanda del mismo resumen que abre una cifra del Hub. */
export async function detalleDePuntoAccion(input: EntradaDetalleDePunto) {
  const validado = entrada.parse(input);
  const session = await requireSessionDeLectura();
  const rol = await rolDeVista(session);
  // La capacidad de la lista que abre (hub/lista/page.tsx) y, como en la pestaña, la de quien ve al equipo comercial.
  if (!capacidadParaMetrica({ metrica: validado.metrica, tieneOrigen: false })(rol) || !veEquipoComercial(rol)) throw new AuthorizationError();
  const programa = await programaVisiblePorSlug(session.user.id, rol, validado.slug);
  if (!programa) throw new AuthorizationError();
  return detalleDeCifra(validado.metrica, {
    programId: programa.id,
    slug: programa.slug,
    hoy: hoyEnBogota(),
    periodo: { preset: "custom", a: { desde: validado.desde, hasta: validado.hasta }, b: null },
    claveCloser: validado.claveCloser,
    cohorteId: validado.cohorteId,
    nombreDeSku: validado.nombreDeSku,
    origen: validado.origen,
    soloCupo: validado.soloCupo,
    moneda: validado.moneda ?? undefined,
    canal: validado.canal,
    etapa: validado.etapa,
    grupo: validado.grupo,
    tramo: validado.tramo,
  });
}
