import { Enlace } from "@/components/enlace";
import { VamosALlegarProgramaVista } from "@/components/metas/vamos-a-llegar-programa";
import { cifrasDelDesglose, cifrasDelNorte, type ListasDelNorte } from "@/lib/hub/cifras-del-norte";
import { leerDesglosePorSku, type DesglosePorSku } from "@/lib/metas/desglose-por-sku";
import { listaDeVentas } from "@/components/pauta/cumplimiento";
import { leerEvidenciaDeVentas } from "@/lib/metas/cumplimiento-de-cohorte";
import { explicacionesDelNorte } from "@/lib/hub/explicaciones-del-norte";
import type { ReactNode } from "react";
import { BarraDeAvance } from "@/components/hub/barra-de-avance";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fecha, num, usd } from "@/lib/format";
import { fraseDeAvance } from "@/lib/metas/frase-de-avance";
import { enlaceConVueltaAFragmento } from "@/lib/navegacion/volver";
import { nombreCorto } from "@/lib/vocabulario-metricas";
import { urlDeLista } from "@/lib/queries/vista-metrica";
import {
  leerVamosALlegar,
  type CeldaDeMeta,
  type CuadranteDeMeta,
  type TonoDeMeta,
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

const TONO_DE_BARRA: Record<TonoDeMeta, string> = {
  ok: "bg-tono-exito", atencion: "bg-tono-alerta", peligro: "bg-tono-peligro", neutro: "bg-primary",
};

function Dato({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-3 text-sm">
    <dt className="text-muted-foreground">{rotulo}</dt>
    <dd className="cifra text-right">{children}</dd>
  </div>;
}

function BarraDeLaCelda({ celda }: { celda: CeldaDeMeta }) {
  // Sin objetivo no hay a qué medir la barra: no se dibuja.
  if (celda.meta === null) return null;
  return <BarraDeAvance llevamos={celda.llevamos} objetivo={celda.meta} tono={TONO_DE_BARRA[celda.tono]} />;
}

function DetalleDeCelda({ celda, unidad, conProyeccion }: {
  celda: CeldaDeMeta;
  unidad: "cupos" | "usd";
  conProyeccion: boolean;
}) {
  const f = (valor: number) => unidad === "usd" ? usd(valor) : num(valor);
  return <section className="space-y-1">
    <h4 className="text-xs font-medium text-muted-foreground">{unidad === "usd" ? `${nombreCorto("vendido")} (USD)` : "Cupos"}</h4>
    <Dato rotulo="Llevamos">{f(celda.llevamos)}{celda.meta === null ? "" : ` de ${f(celda.meta)}`}</Dato>
    <Dato rotulo={nombreCorto("faltan")}>{celda.faltan === null ? "—" : f(celda.faltan)}</Dato>
    <Dato rotulo={nombreCorto("esperado_a_hoy")}>{celda.esperado === null ? "—" : f(celda.esperado)}</Dato>
    <Dato rotulo={nombreCorto("por_dia_habil")}>{celda.porDiaHabil === null ? "—" : f(celda.porDiaHabil)}</Dato>
    {conProyeccion ? <Dato rotulo={nombreCorto("proyeccion")}>{celda.proyeccion === null ? "—" : f(celda.proyeccion)}</Dato> : null}
  </section>;
}

function Fila({ titulo, cierre, cuadrante, href, conProyeccion, aviso }: {
  titulo: string;
  cierre: string | null;
  cuadrante: CuadranteDeMeta;
  href: string | null;
  conProyeccion: boolean;
  aviso: ReactNode;
}) {
  const frase = fraseDeAvance(cuadrante.cupos, { cierre });
  return <section aria-label={titulo} className="space-y-3">
    <h3 className="text-sm font-medium">{titulo}</h3>
    <BarraDeLaCelda celda={cuadrante.cupos} />
    <div>
      {href ? <Enlace precarga="nunca" className="font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring" href={href}>{frase}</Enlace> : <p className="font-medium">{frase}</p>}
    </div>
    {aviso}
    {cuadrante.ventasSinValorVendido > 0
      ? <Badge variant="alerta">{num(cuadrante.ventasSinValorVendido)} sin valor vendido: el total está incompleto</Badge>
      : null}
    <div className="grid gap-4 rounded-lg bg-muted p-3 text-sm sm:grid-cols-2">
      <DetalleDeCelda celda={cuadrante.cupos} unidad="cupos" conProyeccion={conProyeccion} />
      <DetalleDeCelda celda={cuadrante.usd} unidad="usd" conProyeccion={conProyeccion} />
    </div>
  </section>;
}

// /hub de todos los programas conserva esta vista hasta E-4.
export function VamosALlegarVista({ datos, props }: { datos: DatosVamosALlegar; props: PropsVamosALlegar }) {
  const { programa, hoy, origen, conListas, configurar, conNombre } = props;
  const periodo = (desde: string) => ({ preset: "custom" as const, a: { desde, hasta: hoy }, b: null });
  const hrefMes = conListas ? urlDeLista({ slug: programa.slug, metrica: "cierres", periodo: periodo(`${datos.mes.clave}-01`), origen }) : null;
  const hrefCohorte = conListas && datos.cohorte
    ? urlDeLista({ slug: programa.slug, metrica: "cierres", periodo: periodo(datos.cohorte.desdeLista), origen, cohorteId: datos.cohorte.id })
    : null;
  const configurarLink = configurar
    ? <Button size="sm" variant="link" nativeButton={false} render={<Enlace precarga="nunca" href={enlaceConVueltaAFragmento(configurar.hrefBase, configurar.origen, "cohortes")} />}>Configurar</Button>
    : null;
  const mesNombre = datos.mes.nombre.split(" ")[0];
  return <Card data-testid="vamos-a-llegar">
    <CardHeader className="space-y-1">
      <CardTitle>¿Vamos a llegar?{conNombre ? ` · ${programa.nombre}` : ""}</CardTitle>
      <p className="text-sm text-muted-foreground">Mes de {mesNombre}{datos.cohorte ? ` y cohorte ${datos.cohorte.codigo}` : ""} · no cambia con los filtros ni con la fecha</p>
    </CardHeader>
    <CardContent className="space-y-6">
      <Fila titulo={`Mes de ${mesNombre}`} cierre={datos.mes.cierre} cuadrante={datos.mes.cuadrante} href={hrefMes} conProyeccion={false} aviso={datos.mes.sinMeta ? configurarLink : null} />
      {datos.cohorte ? <Fila
        titulo={`Cohorte ${datos.cohorte.codigo}${datos.cohorte.cierre ? ` · cierra ${fecha(datos.cohorte.cierre)}` : ""}`}
        cierre={datos.cohorte.cierre}
        cuadrante={datos.cohorte.cuadrante}
        href={hrefCohorte}
        conProyeccion
        aviso={<>{datos.cohorte.cuadrante.cupos.proyeccion === null && datos.cohorte.razonProyeccion
          ? <p className="text-xs text-muted-foreground">{datos.cohorte.razonProyeccion}</p> : null}{datos.cohorte.sinMeta ? configurarLink : null}</>}
      /> : <section aria-label="Cohorte" className="space-y-1">
        <h3 className="text-sm font-medium">Cohorte</h3>
        <p className="text-sm text-muted-foreground">Sin cohorte activa</p>
        {configurarLink}
      </section>}
    </CardContent>
  </Card>;
}

export async function VamosALlegar(props: PropsVamosALlegar) {
  const datos = await leerVamosALlegar(props.programa.id, props.hoy);
  const [evidencias, desglose] = await Promise.all([
    listasDelNorte(datos, props),
    datos.cohorte ? leerDesglosePorSku(datos.cohorte.id, props.hoy) : Promise.resolve(null),
  ]);
  const explicaciones = explicacionesDelNorte();
  const cifras = cifrasDelNorte({ datos, programa: props.programa.nombre, explicaciones, listas: evidencias?.listas });
  const cifrasPorSku = cifrasDelDesglose({
    desglose, programa: props.programa.nombre, explicaciones,
    listas: evidencias?.cohorte && datos.cohorte && desglose
      ? listasPorSku(desglose, evidencias.cohorte, { ...props, cohorteId: datos.cohorte.id, desde: datos.cohorte.desdeLista })
      : undefined,
  });
  return <VamosALlegarProgramaVista datos={datos} cifras={cifras} desglose={cifrasPorSku} props={props} />;
}

type EvidenciaDeVentas = Awaited<ReturnType<typeof leerEvidenciaDeVentas>>;

/**
 * Las cinco filas de cierres de cada horizonte, solo para quien abre listas. Es la misma lista que contaba la frase de
 * avance, y cuenta lo mismo que Llevamos (`tests/norte-evidencia.test.ts`). Devuelve también la página de la cohorte
 * tal cual, para que cada SKU del desglose filtre la suya sin otra consulta.
 */
async function listasDelNorte(
  datos: DatosVamosALlegar, props: PropsVamosALlegar,
): Promise<{ listas: ListasDelNorte; cohorte: EvidenciaDeVentas | undefined } | undefined> {
  if (!props.conListas) return undefined;
  const { programa, hoy } = props;
  const [mes, cohorte] = await Promise.all([
    leerEvidenciaDeVentas({ programId: programa.id, cohorteId: null, desde: `${datos.mes.clave}-01`, hoy }),
    datos.cohorte
      ? leerEvidenciaDeVentas({ programId: programa.id, cohorteId: datos.cohorte.id, desde: datos.cohorte.desdeLista, hoy })
      : Promise.resolve(undefined),
  ]);
  return {
    listas: {
      mes: listaDeVentas(mes, hrefDeCierres(props, `${datos.mes.clave}-01`, null)),
      cohorte: cohorte && datos.cohorte ? listaDeVentas(cohorte, hrefDeCierres(props, datos.cohorte.desdeLista, datos.cohorte.id)) : undefined,
    },
    cohorte,
  };
}

function hrefDeCierres(props: PropsVamosALlegar, desde: string, cohorteId: string | null, nombreDeSku?: string) {
  return urlDeLista({
    slug: props.programa.slug, metrica: "cierres", origen: props.origen, ...(cohorteId ? { cohorteId } : {}),
    ...(nombreDeSku ? { nombreDeSku } : {}),
    periodo: { preset: "custom", a: { desde, hasta: props.hoy }, b: null },
  });
}

/**
 * La lista de ventas de cada SKU del desglose, sin consultas: la página de cierres de la cohorte que ya se leyó,
 * filtrada a los deals que ocupan el cupo del SKU; su total es Llevamos del SKU. El enlace abre los cierres de la
 * cohorte filtrados por ese SKU (SKU + Cohorte, el filtro de la pantalla). Límite: la página trae hasta 50 ventas de
 * la cohorte; con más, la vista previa de un SKU puede mostrar menos de cinco filas, y el enlace abre la lista entera.
 */
function listasPorSku(
  desglose: DesglosePorSku,
  evidencia: EvidenciaDeVentas,
  contexto: PropsVamosALlegar & { cohorteId: string; desde: string },
) {
  return new Map(desglose.filas.map((fila) => {
    const deals = new Set(fila.dealIds);
    const delSku = {
      ...evidencia,
      subtotal: { ...evidencia.subtotal, cantidad: fila.cupos.llevamos },
      filas: evidencia.filas.filter((venta) => venta.dealId !== null && deals.has(venta.dealId)),
    };
    return [fila.sku.id, listaDeVentas(delSku, hrefDeCierres(contexto, contexto.desde, contexto.cohorteId, fila.sku.slug))] as const;
  }));
}
