import { z } from "zod";
import { auditaComision, trabajaLeads } from "@/lib/auth/roles";
import { hoyEnBogota, monto, num } from "@/lib/format";
import { lineasSinAbonoPropio } from "@/lib/hub/cifras-de-comision";
import { enlaceDeDeal, enlaceDeMisMetricas, enlaceDeSeccionHub } from "@/lib/mcp/enlaces";
import { salidaDeComisionPorLinea } from "@/lib/mcp/salidas/comision";
import { parsearPeriodoUrl } from "@/lib/periodo";
import { comisionDeCloser, lineasDeComisionPorCloser } from "@/lib/queries/comision";
import { TAMANO_PAGINA } from "@/lib/queries/metricas-con-filas";
import { resolverContextoDeVista } from "@/lib/queries/vista-dashboard";
import { busquedaDePeriodoMcp, camposDePeriodoMcp, presetDePeriodoMcp } from "./periodo";
import { campoPrograma, programaVisible } from "./programa";
import { campoDeTamanoDePagina, cortarPagina, fraseDeSiguientePagina } from "./paginacion";
import type { Herramienta } from "./tipos";

const entrada = z.object({
  programa: campoPrograma,
  ...camposDePeriodoMcp,
  pagina: z.number().int().min(1).max(1_000_000).default(1).describe("Página pedida, desde 1. Pagina las ventas (deals) del periodo; la comisión de cada closer siempre suma todas sus ventas."),
  tamano_de_pagina: campoDeTamanoDePagina(TAMANO_PAGINA),
}).strict();

const usd = (valor: number | null) => ({ valor, moneda: "USD" as const, legible: valor === null ? "—" : monto(valor, "USD") });

/**
 * Corta las ventas de todos los closers, en el orden en que salen, a la página pedida. Los totales de cada closer
 * se calculan antes, sobre todas sus ventas; aquí solo se recorta `deals`.
 */
export function cortarVentasPorPagina<T extends { deals: readonly unknown[] }>(closers: readonly T[], pagina: number, tamano: number): T[] {
  const inicio = (pagina - 1) * tamano;
  let antes = 0;
  return closers.map((closer) => {
    const desde = antes;
    antes += closer.deals.length;
    return { ...closer, deals: closer.deals.slice(Math.max(0, inicio - desde), Math.max(0, inicio + tamano - desde)) };
  });
}

/**
 * Comisión por línea: la misma lectura que Hub › Dinero › Comisión por closer (`lineasDeComisionPorCloser`), con
 * el periodo y la cohorte resueltos como el Hub. Quien audita la comisión ve a todos los closers; quien trabaja leads,
 * solo la suya, por su id. El rol es el de la conexión (`contexto.rol`), nunca el de una vista con cookies (ADR 0119 punto 8).
 */
export const comisionPorLineaMcp: Herramienta<typeof entrada, typeof salidaDeComisionPorLinea> = {
  nombre: "comision_por_linea",
  titulo: "Comisión por línea",
  descripcion:
    "Úsala cuando un closer pregunte de dónde sale su comisión o qué SKUs vendió, o cuando gerencia quiera auditar la de todos, en un programa y un periodo. " +
    "Un closer recibe solo sus propias ventas; gerencia, las de cada closer. Da cuánto suma y qué línea de cada venta la sostiene (SKU, ciclo, valor vendido en USD, porcentaje, comisión y abonos propios). " +
    "Marca las líneas que pagan comisión sin un abono propio porque su deal ya tiene otro abono: ahí se cuela un SKU olvidado " +
    "o que nunca se vendió. La suma de cada closer es la misma de Mi espacio. Las ventas vienen paginadas, hasta 50 por página. No cambia nada ni mezcla programas.",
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
    const todos = await lineasDeComisionPorCloser({ programId: programa.id, rango, cohorteId: vista.filtroDeCohorte.cohorteId }, contexto.db);
    const closers = audita ? todos : todos.filter((closer) => closer.userId === contexto.session.user.id);
    const enlace = audita ? enlaceDeSeccionHub(programa.slug, "dinero") : enlaceDeMisMetricas();
    const totalDeVentas = closers.reduce((total, closer) => total + closer.deals.length, 0);
    const { haySiguiente } = cortarPagina(pedido.pagina, pedido.tamano_de_pagina, totalDeVentas);
    const completo = {
      programa: { nombre: programa.nombre, slug: programa.slug },
      enlace,
      periodo: { desde: rango.desde, hasta: rango.hasta },
      total_de_ventas: totalDeVentas,
      pagina: pedido.pagina,
      hay_otra_pagina: haySiguiente,
      closers: closers.map((closer) => {
        const suma = comisionDeCloser(closer);
        return {
          closer: closer.closerId,
          id_del_usuario: closer.userId,
          comision: usd(suma.comisionUsd),
          ventas_sin_comision: suma.ventasSinComision,
          lineas_sin_abono_propio: lineasSinAbonoPropio(closer.deals),
          deals: closer.deals.map((deal) => ({
            id_del_deal: deal.dealId,
            enlace: enlaceDeDeal(programa.slug, deal.dealId),
            persona: deal.persona,
            comision: usd(deal.comisionUsd),
            lineas: deal.lineas.map((linea) => ({
              sku: linea.skuNombre,
              codigo_sku: linea.skuCodigo,
              ciclo: linea.cicloCodigo,
              valor_vendido: { valor: linea.valorVendidoUsd, moneda: "USD" as const, legible: monto(linea.valorVendidoUsd, "USD") },
              porcentaje_de_comision: linea.comisionPorcentaje,
              comision: usd(linea.comisionUsd),
              abonos_propios: linea.abonosPropios,
              sin_abono_propio: linea.sinAbonoPropio,
            })),
          })),
        };
      }),
    };
    const estructurado = { ...completo, closers: cortarVentasPorPagina(completo.closers, pedido.pagina, pedido.tamano_de_pagina) };
    const resumen = estructurado.closers.map((closer) =>
      `${closer.closer ?? "Sin dueño"}: ${closer.comision.legible} · ventas sin comisión calculada: ${num(closer.ventas_sin_comision)} · líneas sin abono propio: ${num(closer.lineas_sin_abono_propio)}`);
    return {
      texto: [
        `Programa: ${programa.nombre}`,
        `Periodo: ${rango.desde} a ${rango.hasta} (Bogotá)`,
        `${num(totalDeVentas)} ventas; página ${num(pedido.pagina)} de hasta ${num(pedido.tamano_de_pagina)}. ${fraseDeSiguientePagina(pedido.pagina, pedido.tamano_de_pagina, totalDeVentas)} La comisión de cada closer suma todas sus ventas.`,
        ...(resumen.length ? resumen : ["Sin ventas en el periodo."]),
        enlace,
      ].join("\n"),
      estructurado,
    };
  },
};
