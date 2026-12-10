import type { Db } from "@/lib/db/tipos";
import { leadsQueCasan } from "@/lib/queries/busqueda-de-leads";
import { lineaVendidaCasaFiltro, resolverFiltroStudents, studentsDelPrograma } from "@/lib/queries/estudiantes";
import { pagosDeStudents } from "@/lib/queries/pagos-de-students";
import { opcionesDeSkuYCiclo } from "@/lib/queries/opciones-de-sku";
import { hoyEnBogota } from "@/lib/format";
import { tasasDelRango, trmDeHoy } from "@/lib/trm/consultar";

type Busqueda = Record<string, string | string[] | undefined>;
const uno = (valor: string | string[] | undefined) => Array.isArray(valor) ? valor[0] : valor;

export async function cargarDatosDeStudents(db: Db, entrada: { programId: string; busqueda: Busqueda }) {
  const vistaCop = uno(entrada.busqueda.moneda) === "cop";
  const trmDeCadaPago = vistaCop && uno(entrada.busqueda.trm) === "pago";
  const opcionesSku = await opcionesDeSkuYCiclo(db, entrada.programId, hoyEnBogota());
  const ciclos = [...new Map(opcionesSku.map((opcion) => [opcion.cicloId, { id: opcion.cicloId, codigo: opcion.cicloCodigo }])).values()];
  const leadsCasan = await leadsQueCasan(db, entrada.programId, uno(entrada.busqueda.q) ?? "");
  const resuelto = resolverFiltroStudents({
    cohortes: ciclos,
    opcionesSku,
    cohorte: uno(entrada.busqueda.cohorte),
    ciclo: uno(entrada.busqueda.ciclo),
    nombreSku: uno(entrada.busqueda.nombre_sku),
    sku: uno(entrada.busqueda.sku),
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
