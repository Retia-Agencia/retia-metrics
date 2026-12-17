"use server";

import { z } from "zod";
import { programaVisiblePorSlug } from "@/lib/auth/alcance";
import { requireSessionDeLectura } from "@/lib/auth/guards";
import { AuthorizationError, veEquipoComercial } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { ETAPAS_EN_ORDEN, type EtapaDeal } from "@/lib/deals/etapas";
import { hoyEnBogota } from "@/lib/format";
import { capacidadParaMetrica } from "@/lib/queries/metricas-con-filas";
import { detalleDeCifra } from "@/lib/queries/vista-metrica";
import { esquemaDeFiltroDeCohorte } from "@/lib/queries/cohorte-del-hub";

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const entrada = z.object({
  slug: z.string().min(1).max(200),
  metrica: z.enum([
    "skus_vendidos", "contratado", "caja",
    "deals_creados", "agendas_creadas", "shows", "no_shows", "citas_sin_marcar", "agendas_futuras",
    // «¿Quién?»: la lista de cada closer en la métrica elegida.
    "agendas", "cierres", "deals_por_dueno",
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
  origen: z.string().min(1).max(2_000).startsWith("/"),
}).refine((valor) => valor.desde <= valor.hasta, { message: "Periodo inválido." })
  .refine((valor) => valor.etapa === undefined || valor.metrica === "deals_creados", { message: "La etapa solo acota Deals creados." });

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
  });
}
