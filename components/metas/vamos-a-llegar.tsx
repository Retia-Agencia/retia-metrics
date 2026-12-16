import { VamosALlegarProgramaVista } from "@/components/metas/vamos-a-llegar-programa";
import { cifrasDelDesglose, cifrasDelNorte, type ListasDelNorte } from "@/lib/hub/cifras-del-norte";
import { leerDesglosePorSku, leerVistaPreviaPorSku, type DesglosePorSku } from "@/lib/metas/desglose-por-sku";
import { listaDeCupos } from "@/lib/metas/lista-de-ventas";
import { leerEvidencia } from "@/lib/metas/cumplimiento-de-cohorte";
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
 * Los cinco primeros cupos de cada horizonte, solo para quien abre listas: una fila por línea que ocupa un cupo, las
 * mismas que cuenta Llevamos. La celda de cupos abre SKUs vendidos y la de USD abre Vendido, las dos con `?cupo=ocupa`:
 * son las mismas líneas, así que una sola lectura alcanza para las dos. Lo vigila `tests/norte-evidencia.test.ts`.
 */
async function listasDelNorte(datos: DatosVamosALlegar, props: PropsVamosALlegar): Promise<ListasDelNorte | undefined> {
  if (!props.conListas) return undefined;
  const { programa, hoy } = props;
  const listas = async (desde: string, cohorteId: string | null) => {
    const pagina = await leerEvidencia("contratado", { programId: programa.id, cohorteId, desde, hoy, soloCupo: true });
    return {
      cupos: listaDeCupos(pagina, hrefDeCupos(props, "skus_vendidos", desde, { cohorteId })),
      usd: listaDeCupos(pagina, hrefDeCupos(props, "contratado", desde, { cohorteId }), true),
    };
  };
  const [mes, cohorte] = await Promise.all([
    listas(`${datos.mes.clave}-01`, null),
    datos.cohorte ? listas(datos.cohorte.desdeLista, datos.cohorte.id) : undefined,
  ]);
  return { mes, cohorte };
}

function hrefDeCupos(
  props: PropsVamosALlegar, metrica: "skus_vendidos" | "contratado", desde: string,
  filtro: { cohorteId: string | null; nombreDeSku?: string },
) {
  return urlDeLista({
    slug: props.programa.slug, metrica, origen: props.origen, soloCupo: true, ...filtro,
    periodo: { preset: "custom", a: { desde, hasta: props.hoy }, b: null },
  });
}

/**
 * La lista de cupos de cada SKU del desglose: total = Llevamos del SKU y sus primeros cupos, de todos los suyos
 * (`leerVistaPreviaPorSku`, solo para quien abre listas), no de una página de la cohorte. El enlace abre SKUs vendidos
 * filtrado por SKU y cohorte (por `skus_programa_slug_cohorte_idx` es ese SKU).
 */
async function listasPorSku(desglose: DesglosePorSku, contexto: PropsVamosALlegar & { cohorteId: string; desde: string }) {
  const vistas = await leerVistaPreviaPorSku(desglose, contexto.hoy);
  return new Map(vistas.map(({ sku, vista }) => [
    sku.id,
    listaDeCupos(vista, hrefDeCupos(contexto, "skus_vendidos", contexto.desde, { cohorteId: contexto.cohorteId, nombreDeSku: sku.slug })),
  ] as const));
}
