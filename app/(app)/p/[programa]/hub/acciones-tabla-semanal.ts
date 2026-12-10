"use server";

import { z } from "zod";
import { programaVisiblePorSlug } from "@/lib/auth/alcance";
import { requireSessionDeLectura } from "@/lib/auth/guards";
import { AuthorizationError, veTableroDelPrograma } from "@/lib/auth/roles";
import { rolDeVista } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { hoyEnBogota } from "@/lib/format";
import { resolverCorteDePauta } from "@/lib/pauta/corte-de-pauta";
import { EVIDENCIA_DE_CELDA_SEMANAL } from "@/lib/pauta/evidencia-de-celda-semanal";
import { cohortesSonDelPrograma, leerEvidenciaDeCeldaSemanal } from "@/lib/pauta/lista-de-celda-semanal";
import { opcionesDeCorteDePauta } from "@/lib/pauta/opciones-de-corte";
import { capacidadParaMetrica } from "@/lib/queries/metricas-con-filas";
import type { ClavePautaSemanal } from "@/lib/queries/hechos/pauta-semanal";
import { esquemaDeFiltroDeCohorte } from "@/lib/queries/cohorte-del-hub";

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const claves = Object.keys(EVIDENCIA_DE_CELDA_SEMANAL) as [ClavePautaSemanal, ...ClavePautaSemanal[]];
const entrada = z.object({
  slug: z.string().min(1).max(200),
  clave: z.enum(claves),
  desde: dia,
  hasta: dia,
  cohorteId: esquemaDeFiltroDeCohorte,
  // El id del corte no siempre es uuid (el canal es «paid», «organico»…): lo valida `resolverCorteDePauta` contra el programa.
  corte: z.object({ nivel: z.string().min(1).max(40), id: z.string().min(1).max(200) }).nullable(),
  origen: z.string().min(1).max(2_000).startsWith("/"),
}).refine((valor) => valor.desde <= valor.hasta, { message: "Periodo inválido." });

export type EntradaEvidenciaDeCelda = z.input<typeof entrada>;

/** Lectura bajo demanda de la evidencia de una celda de la tabla semanal de Pauta, al abrir su panel (524). */
export async function evidenciaDeCeldaSemanalAccion(input: EntradaEvidenciaDeCelda) {
  const validado = entrada.parse(input);
  const session = await requireSessionDeLectura();
  const rol = await rolDeVista(session);
  // La capacidad que abre el Hub de Pauta y la reja con la que la página arma `listasQueAbre`.
  const evidencia = EVIDENCIA_DE_CELDA_SEMANAL[validado.clave];
  if (!evidencia || !veTableroDelPrograma(rol) || !capacidadParaMetrica({ metrica: evidencia.metrica, tieneOrigen: true })(rol)) {
    throw new AuthorizationError();
  }
  const programa = await programaVisiblePorSlug(session.user.id, rol, validado.slug);
  if (!programa) throw new AuthorizationError();
  const corte = validado.corte
    ? resolverCorteDePauta(await opcionesDeCorteDePauta(db, programa.id), validado.corte.nivel, validado.corte.id)
    : null;
  if (validado.corte && !corte) throw new AuthorizationError();
  if (validado.cohorteId && !(await cohortesSonDelPrograma(programa.id, validado.cohorteId))) throw new AuthorizationError();
  return leerEvidenciaDeCeldaSemanal({
    programId: programa.id,
    slug: programa.slug,
    clave: validado.clave,
    rango: { desde: validado.desde, hasta: validado.hasta },
    cohorteId: validado.cohorteId,
    corte,
    origen: validado.origen,
    hoy: hoyEnBogota(),
  });
}
