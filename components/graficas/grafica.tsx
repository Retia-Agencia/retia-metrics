import type { ReactNode } from "react";
import { GraficaDinamica } from "@/components/graficas/grafica-dinamica";
import { GraficaConResumen, type CargarResumenDePunto } from "@/components/graficas/resumen-de-punto";
import { crearModeloGrafica, filasDeTabla, type EntradaDeGrafica, type SerieDeGrafica } from "@/components/graficas/contrato";
import { Card, CardContent } from "@/components/ui/card";

interface GraficaProps extends Omit<EntradaDeGrafica, "escribir" | "pista" | "zoom"> {
  titulo: string;
  /** Qué cuenta y con qué fecha, en una línea. */
  cuenta: string;
  interruptores: ReactNode;
  formato: (valor: number) => string;
  frescura: string;
  /** Lo que hay que saber para no leerla mal: de dónde sale el ritmo o por qué no está. */
  nota?: string;
  punto?: { slug: string; origen: string; titulos: string[]; cargar: CargarResumenDePunto };
  /** Lo que la tabla muestra en lugar de las series dibujadas: cada grupo que la gráfica junta en «Otros», con su enlace. */
  seriesDeLaTabla?: SerieDeGrafica[];
  /** Una línea con enlaces bajo la gráfica, de lo que se cuenta aparte y no se dibuja. */
  pie?: ReactNode;
  /** Qué se lee cuando ninguna serie suma nada en el periodo, en lugar de un eje vacío; sin él, se dibuja el eje en cero. */
  vacio?: string;
}

/** La tarjeta de una gráfica del Hub: título, qué cuenta, interruptores, gráfica y tabla (ADR 0160). */
export function Grafica({ titulo, cuenta, interruptores, formato, frescura, nota, punto, seriesDeLaTabla, pie, vacio, ...entrada }: GraficaProps) {
  const modelo = crearModeloGrafica({ ...entrada, escribir: formato });
  const deLaTabla = seriesDeLaTabla ? crearModeloGrafica({ ...entrada, series: seriesDeLaTabla, escribir: formato }) : modelo;
  const { unidad } = modelo;
  const ultimaMeta = modelo.meta?.textos.findLast((texto) => texto !== null);
  const tieneDatos = modelo.series.some((serie) => serie.valores.some((valor) => valor !== null));
  const sinCantidad = vacio !== undefined && modelo.series.every((serie) => serie.valores.every((valor) => !valor));

  return (
    <Card className="min-w-0">
      <CardContent>
        <figure className="space-y-3">
          <figcaption className="space-y-1">
            <h3 className="font-medium">
              {titulo}
              {modelo.meta && ultimaMeta ? <span className="font-normal text-muted-foreground"> · {modelo.meta.etiqueta}: <span className="cifra">{ultimaMeta}</span></span> : null}
            </h3>
            <p className="text-xs text-muted-foreground">{cuenta}</p>
          </figcaption>
          {interruptores}
          {tieneDatos && sinCantidad ? <>
            <p className="text-sm text-muted-foreground">{vacio}</p>
            {nota ? <p className="text-xs text-muted-foreground">{nota}</p> : null}
            {pie}
          </> : !tieneDatos ? <><p className="text-sm text-muted-foreground">Sin días con datos en este periodo.{nota ? ` ${nota}` : null}</p>{pie}</> : <>
            {punto
              ? <GraficaConResumen modelo={modelo} titulo={titulo} {...punto} />
              : <GraficaDinamica modelo={modelo} titulo={`${titulo}, ${unidad}. Ejes lineales con cero visible.`} />}
            <div className="space-y-1 text-xs text-muted-foreground">
              {nota ? <p>{nota}</p> : null}
              <p>{frescura}</p>
            </div>
            {pie}
            <details className="text-sm">
              <summary className="cursor-pointer rounded-lg px-2 py-1 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                Ver cifras de {titulo}
              </summary>
              <div className="overflow-x-auto">
                <table className="w-full cifra text-xs">
                  <caption>{titulo}, {unidad}</caption>
                  <thead><tr><th>Punto</th>{deLaTabla.series.map((serie) => <th key={serie.clave}>{serie.clave}</th>)}{deLaTabla.meta ? <th>{deLaTabla.meta.etiqueta}</th> : null}</tr></thead>
                  <tbody>{filasDeTabla(deLaTabla).map((fila) => (
                    <tr key={fila.dia}>
                      <th>{fila.etiqueta}</th>
                      {fila.celdas.map((celda) => <td key={celda.clave} className="px-2 py-1 text-right whitespace-nowrap">
                        {celda.enlace ? <a href={celda.enlace} className="text-primary underline hover:opacity-70 focus-visible:outline-2 focus-visible:outline-ring">{celda.texto}</a> : celda.texto}
                      </td>)}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </details>
          </>}
        </figure>
      </CardContent>
    </Card>
  );
}
