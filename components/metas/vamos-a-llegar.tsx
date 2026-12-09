import { VamosALlegarProgramaVista } from "@/components/metas/vamos-a-llegar-programa";
import { cifrasDelDesglose, cifrasDelNorte, type ListasDelNorte } from "@/lib/hub/cifras-del-norte";
import { leerDesglosePorSku, leerVistaPreviaPorSku, type DesglosePorSku } from "@/lib/metas/desglose-por-sku";
import { listaDeVentas } from "@/components/pauta/cumplimiento";
import { leerEvidenciaDeVentas } from "@/lib/metas/cumplimiento-de-cohorte";
import { explicacionesDelNorte } from "@/lib/hub/explicaciones-del-norte";
import { urlDeLista } from "@/lib/queries/vista-metrica";
import {
  leerVamosALlegar,
  type VamosALlegar as DatosVamosALlegar,
} from "@/lib/queries/vamos-a-llegar";

export interface PropsVamosALlegar {
  programa: { id: string; slug: string; nombre: string };
  hoy: string;
  origen: string;
  conListas: boolean;
  configurar: { hrefBase: string; origen: string } | null;
  conNombre?: boolean;
}

export async function VamosALlegar(props: PropsVamosALlegar) {
  const datos = await leerVamosALlegar(props.programa.id, props.hoy);
  const [listas, desglose] = await Promise.all([
    listasDelNorte(datos, props),
    datos.cohorte ? leerDesglosePorSku(datos.cohorte.id, props.hoy) : Promise.resolve(null),
  ]);
  const explicaciones = explicacionesDelNorte();
  const cifras = cifrasDelNorte({ datos, programa: props.programa.nombre, explicaciones, listas });
  const cifrasPorSku = cifrasDelDesglose({
    desglose, programa: props.programa.nombre, explicaciones,
    listas: props.conListas && datos.cohorte && desglose
      ? await listasPorSku(desglose, { ...props, cohorteId: datos.cohorte.id, desde: datos.cohorte.desdeLista })
      : undefined,
  });
  return <VamosALlegarProgramaVista datos={datos} cifras={cifras} desglose={cifrasPorSku} props={props} />;
}

/**
 * Las cinco filas de cierres de cada horizonte, solo para quien abre listas. La de la cohorte pregunta lo mismo que
 * Llevamos: solo las ventas que ocupan un cupo (`soloCupo`, `dealEnCiclo` como `ventasDeLaCohorte`), y su enlace abre
 * esa misma lista (`?cupo=ocupa`). Lo vigila `tests/norte-evidencia.test.ts`.
 */
async function listasDelNorte(datos: DatosVamosALlegar, props: PropsVamosALlegar): Promise<ListasDelNorte | undefined> {
  if (!props.conListas) return undefined;
  const { programa, hoy } = props;
  const [mes, cohorte] = await Promise.all([
    leerEvidenciaDeVentas({ programId: programa.id, cohorteId: null, desde: `${datos.mes.clave}-01`, hoy }),
    datos.cohorte
      ? leerEvidenciaDeVentas({ programId: programa.id, cohorteId: datos.cohorte.id, desde: datos.cohorte.desdeLista, hoy, soloCupo: true })
      : Promise.resolve(undefined),
  ]);
  return {
    mes: listaDeVentas(mes, hrefDeCierres(props, `${datos.mes.clave}-01`)),
    cohorte: cohorte && datos.cohorte
      ? listaDeVentas(cohorte, hrefDeCierres(props, datos.cohorte.desdeLista, { cohorteId: datos.cohorte.id, soloCupo: true }))
      : undefined,
  };
}

function hrefDeCierres(
  props: PropsVamosALlegar, desde: string, filtro: { cohorteId?: string; soloCupo?: boolean; nombreDeSku?: string } = {},
) {
  return urlDeLista({
    slug: props.programa.slug, metrica: "cierres", origen: props.origen, ...filtro,
    periodo: { preset: "custom", a: { desde, hasta: props.hoy }, b: null },
  });
}

/**
 * La lista de ventas de cada SKU del desglose: total = Llevamos del SKU y sus primeras ventas, de todas las suyas
 * (`leerVistaPreviaPorSku`, solo para quien abre listas), no de una página de la cohorte. El enlace abre los cierres de la cohorte filtrados por el
 * SKU (SKU + Cohorte, el filtro de la pantalla: por `skus_programa_slug_cohorte_idx` es ese SKU). Un SKU con cupo no
 * necesita `?cupo=ocupa`: toda venta con una línea suya ya ocupa un cupo del ciclo.
 */
async function listasPorSku(desglose: DesglosePorSku, contexto: PropsVamosALlegar & { cohorteId: string; desde: string }) {
  const vistas = await leerVistaPreviaPorSku(desglose, contexto.hoy);
  return new Map(vistas.map(({ sku, vista }) => [
    sku.id,
    listaDeVentas(vista, hrefDeCierres(contexto, contexto.desde, { cohorteId: contexto.cohorteId, nombreDeSku: sku.slug })),
  ] as const));
}
