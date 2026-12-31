import type { Db } from "@/lib/db/tipos";
import { leadsQueCasan } from "@/lib/queries/busqueda-de-leads";
import { lineaVendidaCasaFiltro, resolverFiltroStudents, studentsDelPrograma } from "@/lib/queries/estudiantes";
import { pagosDeStudents } from "@/lib/queries/pagos-de-students";
import { cohorteParaStudents, resolverCatalogo } from "@/lib/queries/resolver-filtros";
import { opcionesDeSkuYCiclo } from "@/lib/queries/opciones-de-sku";
import { hoyEnBogota } from "@/lib/format";
import { tasasDelRango, trmDeHoy } from "@/lib/trm/consultar";

type Busqueda = Record<string, string | string[] | undefined>;
const uno = (valor: string | string[] | undefined) => Array.isArray(valor) ? valor[0] : valor;

/**
 * La pantalla ignora en silencio un filtro que no reconoce. Con `resolverPara` (el nombre del programa, desde el MCP)
 * cohorte, SKU y nombre del SKU se aceptan por nombre o id y uno que no existe falla con sus opciones (ADR 0119 punto 16).
 */
export async function cargarDatosDeStudents(db: Db, entrada: { programId: string; busqueda: Busqueda; resolverPara?: string }) {
  const vistaCop = uno(entrada.busqueda.moneda) === "cop";
  const trmDeCadaPago = vistaCop && uno(entrada.busqueda.trm) === "pago";
  const opcionesSku = await opcionesDeSkuYCiclo(db, entrada.programId, hoyEnBogota());
  const ciclos = [...new Map(opcionesSku.map((opcion) => [opcion.cicloId, { id: opcion.cicloId, codigo: opcion.cicloCodigo }])).values()];
  // Students no la abre quien no ve la cédula (`veStudents`).
  const leadsCasan = await leadsQueCasan(db, entrada.programId, uno(entrada.busqueda.q) ?? "", { porCedula: true });
  const pedido = { cohorte: uno(entrada.busqueda.cohorte), nombreSku: uno(entrada.busqueda.nombre_sku), sku: uno(entrada.busqueda.sku) };
  if (entrada.resolverPara !== undefined) {
    const programa = entrada.resolverPara;
    if (pedido.cohorte !== undefined) pedido.cohorte = cohorteParaStudents(pedido.cohorte, ciclos, programa);
    if (pedido.sku !== undefined) {
      const skus = opcionesSku.flatMap((o) => o.id && o.codigo ? [{ id: o.id, nombre: o.codigo }] : []);
      pedido.sku = resolverCatalogo(pedido.sku, skus, "SKU", programa, "sku").id;
    }
    if (pedido.nombreSku !== undefined) {
      const nombres = [...new Map(opcionesSku.flatMap((o) => o.slug && o.nombre ? [[o.slug, { id: o.slug, nombre: o.nombre }] as const] : [])).values()];
      pedido.nombreSku = resolverCatalogo(pedido.nombreSku, nombres, "SKU", programa, "nombre_sku").id;
    }
  }
  const resuelto = resolverFiltroStudents({
    cohortes: ciclos,
    opcionesSku,
    cohorte: pedido.cohorte,
    ciclo: uno(entrada.busqueda.ciclo),
    nombreSku: pedido.nombreSku,
    sku: pedido.sku,
    onboarding: uno(entrada.busqueda.onboarding),
    orden: uno(entrada.busqueda.orden),
    leadsCasan,
  });
  const filasCandidatas = await studentsDelPrograma(db, entrada.programId, resuelto.filtro);
  const pagos = await pagosDeStudents(db, entrada.programId, filasCandidatas.map((fila) => fila.dealId));
  const filtraSku = resuelto.filtro.cicloId != null || resuelto.filtro.nombreSku || resuelto.filtro.skuId;
  const filas = filtraSku ? filasCandidatas.filter((fila) => pagos.get(fila.dealId)?.lineas.some((linea) =>
    lineaVendidaCasaFiltro(linea, resuelto.filtro))) : filasCandidatas;
  const fechas = trmDeCadaPago
    ? [...pagos.values()].flatMap((pago) => pago.abonos.map((abono) => abono.fecha)).sort()
    : [];
  const tasas = fechas.length > 0 ? await tasasDelRango(db, fechas[0], fechas.at(-1)!) : null;
  return {
    opcionesSku,
    ciclos,
    ...resuelto,
    filas,
    pagos,
    trmHoy: vistaCop ? await trmDeHoy(db) : null,
    tasasPorDia: Object.fromEntries(tasas?.porDia ?? []),
  };
}
