import { z } from "zod";
import { auditaComision } from "@/lib/auth/roles";
import { hoyEnBogota, monto, num } from "@/lib/format";
import { lineasSinAbonoPropio } from "@/lib/hub/cifras-de-comision";
import { enlaceDeDeal, enlaceDeSeccionHub } from "@/lib/mcp/enlaces";
import { salidaDeComisionPorLinea } from "@/lib/mcp/salidas/comision";
import { parsearPeriodoUrl } from "@/lib/periodo";
import { comisionDeCloser, lineasDeComisionPorCloser } from "@/lib/queries/comision";
import { resolverContextoDeVista } from "@/lib/queries/vista-dashboard";
import { busquedaDePeriodoMcp, camposDePeriodoMcp, presetDePeriodoMcp } from "./periodo";
import { campoPrograma, programaVisible } from "./programa";
import type { Herramienta } from "./tipos";

const entrada = z.object({
  programa: campoPrograma,
  ...camposDePeriodoMcp,
}).strict();

const usd = (valor: number | null) => ({ valor, moneda: "USD" as const, legible: valor === null ? "—" : monto(valor, "USD") });

/**
 * Comisión por línea: la misma lectura que Hub › Dinero › Comisión por closer (`lineasDeComisionPorCloser`), con
 * el periodo y la cohorte resueltos como el Hub. Solo quien audita la comisión; el rol es el de la conexión
 * (`contexto.rol`), nunca el de una vista con cookies (ADR 0119 punto 8).
 */
export const comisionPorLineaMcp: Herramienta<typeof entrada> = {
  nombre: "comision_por_linea",
  titulo: "Comisión por línea",
  descripcion:
    "Úsala cuando gerencia quiera auditar la comisión de los closers de un programa en un periodo: cuánto suma cada closer y " +
    "qué línea de cada venta la sostiene (SKU, ciclo, valor vendido en USD, porcentaje, comisión y abonos propios). " +
    "Marca las líneas que pagan comisión sin un abono propio porque su deal ya tiene otro abono: ahí se cuela un SKU olvidado " +
    "o que nunca se vendió. La suma de cada closer es la misma de Mi espacio. No cambia nada ni mezcla programas.",
  entrada,
  salida: salidaDeComisionPorLinea,
  puede: (contexto) => auditaComision(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, pedido) {
    const programa = await programaVisible(contexto, pedido.programa);
    const hoy = hoyEnBogota();
    const vista = await resolverContextoDeVista({
      programId: programa.id, hoy, periodo: parsearPeriodoUrl(busquedaDePeriodoMcp(pedido)), preset: presetDePeriodoMcp(pedido),
    }, contexto.db);
    const rango = vista.periodo.a;
    const closers = await lineasDeComisionPorCloser({ programId: programa.id, rango, cohorteId: vista.filtroDeCohorte.cohorteId }, contexto.db);
    const enlace = enlaceDeSeccionHub(programa.slug, "dinero");
    const estructurado = {
      programa: { nombre: programa.nombre, slug: programa.slug },
      enlace,
      periodo: { desde: rango.desde, hasta: rango.hasta },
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
    const resumen = estructurado.closers.map((closer) =>
      `${closer.closer ?? "Sin dueño"}: ${closer.comision.legible} · ventas sin comisión calculada: ${num(closer.ventas_sin_comision)} · líneas sin abono propio: ${num(closer.lineas_sin_abono_propio)}`);
    return {
      texto: [
        `Programa: ${programa.nombre}`,
        `Periodo: ${rango.desde} a ${rango.hasta} (Bogotá)`,
        ...(resumen.length ? resumen : ["Sin ventas en el periodo."]),
        enlace,
      ].join("\n"),
      estructurado,
    };
  },
};
