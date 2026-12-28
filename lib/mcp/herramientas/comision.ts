import { z } from "zod";
import { auditaComision, trabajaLeads } from "@/lib/auth/roles";
import { hoyEnBogota, monto, num } from "@/lib/format";
import { enlaceDeDeal, enlaceDeMisMetricas, enlaceDeSeccionHub } from "@/lib/mcp/enlaces";
import { comisionEnUnaFrase, salidaDeComisionPorLinea } from "@/lib/mcp/salidas/comision";
import { parsearPeriodoUrl } from "@/lib/periodo";
import { comisionesPorCloser } from "@/lib/queries/comision";
import { TAMANO_PAGINA } from "@/lib/queries/metricas-con-filas";
import { resolverContextoDeVista } from "@/lib/queries/vista-dashboard";
import { busquedaDePeriodoMcp, camposDePeriodoMcp, presetDePeriodoMcp } from "./periodo";
import { campoPrograma, programaVisible } from "./programa";
import { campoDeTamanoDePagina, cortarPagina, fraseDeSiguientePagina } from "./paginacion";
import type { Herramienta } from "./tipos";

const entrada = z.object({
  programa: campoPrograma,
  ...camposDePeriodoMcp,
  pagina: z.number().int().min(1).max(1_000_000).default(1).describe("Página pedida, desde 1. Pagina los deals con caja en el periodo; la comisión de cada closer siempre suma todos los suyos."),
  tamano_de_pagina: campoDeTamanoDePagina(TAMANO_PAGINA),
}).strict();

const usd = (valor: number | null) => ({ valor, moneda: "USD" as const, legible: valor === null ? "—" : monto(valor, "USD") });

/**
 * Corta los deals de todos los closers, en el orden en que salen, a la página pedida. Los totales de cada closer
 * se calculan antes, sobre todos sus deals; aquí solo se recorta `deals`.
 */
export function cortarDealsPorPagina<T extends { deals: readonly unknown[] }>(closers: readonly T[], pagina: number, tamano: number): T[] {
  const inicio = (pagina - 1) * tamano;
  let antes = 0;
  return closers.map((closer) => {
    const desde = antes;
    antes += closer.deals.length;
    return { ...closer, deals: closer.deals.slice(Math.max(0, inicio - desde), Math.max(0, inicio + tamano - desde)) };
  });
}

/**
 * Comisión por línea: la misma lectura que Hub › Dinero › Comisión por closer (`comisionesPorCloser`), con
 * el periodo y la cohorte resueltos como el Hub. Quien audita la comisión ve a todos los closers; quien trabaja leads,
 * solo la suya, por su id. El rol es el de la conexión (`contexto.rol`), nunca el de una vista con cookies (ADR 0119 punto 8).
 */
export const comisionPorLineaMcp: Herramienta<typeof entrada, typeof salidaDeComisionPorLinea> = {
  nombre: "comision_por_linea",
  titulo: "Comisión por línea",
  descripcion:
    "Úsala cuando un closer pregunte de dónde sale su comisión, o cuando gerencia quiera auditar o liquidar la de todos, en un programa y un periodo. " +
    "La comisión se paga sobre lo que entró a caja en el periodo (abonos menos devoluciones, cada uno en su fecha, también de ventas de meses anteriores), al dueño del deal, con el porcentaje de su regla ese mes, más su fijo mensual. " +
    "Da el total de cada closer (variable y fijo) y qué línea de cada deal lo sostiene: SKU, ciclo, recaudado, porcentaje y comisión. " +
    "Un closer recibe solo la suya; gerencia, la de cada closer. Es la misma comisión de Mi espacio y de Hub, Dinero. Los deals vienen paginados, hasta 50 por página. No cambia nada ni mezcla programas.",
  entrada,
  salida: salidaDeComisionPorLinea,
  puede: (contexto) => auditaComision(contexto.rol) || trabajaLeads({
    rol: contexto.rol,
    operaComoCloser: contexto.session.user.operaComoCloser,
  }),
  soloLectura: true,
  async ejecutar(contexto, pedido) {
    const programa = await programaVisible(contexto, pedido.programa);
    const hoy = hoyEnBogota();
    const vista = await resolverContextoDeVista({
      programId: programa.id, hoy, periodo: parsearPeriodoUrl(busquedaDePeriodoMcp(pedido)), preset: presetDePeriodoMcp(pedido),
    }, contexto.db);
    const rango = vista.periodo.a;
    const audita = auditaComision(contexto.rol);
    const todos = await comisionesPorCloser({ programId: programa.id, rango, cohorteId: vista.filtroDeCohorte.cohorteId }, contexto.db);
    const closers = audita ? todos : todos.filter((closer) => closer.userId === contexto.session.user.id);
    const enlace = audita ? enlaceDeSeccionHub(programa.slug, "dinero") : enlaceDeMisMetricas();
    const totalDeDeals = closers.reduce((total, closer) => total + closer.deals.length, 0);
    const { haySiguiente } = cortarPagina(pedido.pagina, pedido.tamano_de_pagina, totalDeDeals);
    const completo = {
      programa: { nombre: programa.nombre, slug: programa.slug },
      enlace,
      periodo: { desde: rango.desde, hasta: rango.hasta },
      total_de_deals: totalDeDeals,
      pagina: pedido.pagina,
      hay_otra_pagina: haySiguiente,
      closers: closers.map((closer) => ({
        closer: closer.closerId,
        id_del_usuario: closer.userId,
        comision: usd(closer.totalUsd),
        variable: usd(closer.variableUsd),
        fijo: { usd: closer.fijoUsd, cop: closer.fijoCop },
        recaudado_sin_regla_usd: closer.sinReglaUsd,
        recaudado_sin_dueno_usd: closer.sinDuenoUsd,
        lineas_en_otra_moneda: closer.lineasEnOtraMoneda,
        deals: closer.deals.map((deal) => ({
          id_del_deal: deal.dealId,
          enlace: enlaceDeDeal(programa.slug, deal.dealId),
          persona: deal.persona,
          comision: usd(deal.comisionUsd),
          lineas: deal.lineas.map((linea) => ({
            sku: linea.skuNombre,
            codigo_sku: linea.skuCodigo,
            ciclo: linea.cicloCodigo,
            recaudado: { valor: linea.recaudado, moneda: linea.moneda, legible: monto(linea.recaudado, linea.moneda) },
            porcentaje_de_comision: linea.porcentaje,
            comision: usd(linea.comisionUsd),
            motivo_sin_comision: linea.motivo,
          })),
        })),
      })),
    };
    const estructurado = { ...completo, closers: cortarDealsPorPagina(completo.closers, pedido.pagina, pedido.tamano_de_pagina) };
    const resumen = closers.map((closer) => closer.userId === null
      ? `Sin dueño: ${monto(closer.sinDuenoUsd, "USD")} recaudados que no le pagan a nadie`
      : `${closer.closerId}: ${comisionEnUnaFrase(closer)}`);
    return {
      texto: [
        `Programa: ${programa.nombre}`,
        `Periodo: ${rango.desde} a ${rango.hasta} (Bogotá)`,
        `${num(totalDeDeals)} deals con caja; página ${num(pedido.pagina)} de hasta ${num(pedido.tamano_de_pagina)}. ${fraseDeSiguientePagina(pedido.pagina, pedido.tamano_de_pagina, totalDeDeals)} La comisión de cada closer suma todos sus deals.`,
        ...(resumen.length ? resumen : ["No entró plata en el periodo ni hay un fijo por pagar."]),
        enlace,
      ].join("\n"),
      estructurado,
    };
  },
};
