"use client";

import { useMemo, useState, type ComponentProps } from "react";
import { Area, Bar, Brush, CartesianGrid, ComposedChart, LabelList, Line, Rectangle, useYAxisScale, XAxis, YAxis, type BarShapeProps, type DotItemDotProps } from "recharts";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import {
  detalleDePunto,
  ejesDeGrafica,
  filasDeGrafica,
  puntoDeClic,
  trazoDeSerie,
  trazosDeGrafica,
  type FilaDeGrafica,
  type ModeloDeGrafica,
  type TrazoDeGrafica,
} from "@/components/graficas/contrato";
import { abreviado } from "@/lib/format";
import { cn } from "@/lib/utils";

const colorDe = (trazo: TrazoDeGrafica) => trazo.comparacion ? "var(--muted-foreground)" : `var(--chart-${(trazo.color % 5) + 1})`;

/** Con más puntos, los círculos tapan la línea: solo quedan el último y los que no tienen línea a los lados. */
const CIRCULOS_HASTA = 14;
const ALCANCE_DEL_CLIC = 14;
const TEXTO_DE_EJE = { fill: "var(--muted-foreground)" };

function Muestra({ trazo, punteada }: { trazo: TrazoDeGrafica; punteada?: boolean }) {
  const color = colorDe(trazo);
  return trazo.tipo === "barra"
    ? <span aria-hidden className="size-2.5 shrink-0 rounded-[3px] border" style={{ borderColor: color, backgroundColor: trazo.suave ? "var(--marca-suave)" : color }} />
    : <span aria-hidden className={cn("w-4 shrink-0 border-t-2", punteada && "border-dashed")} style={{ borderColor: color }} />;
}

/** El círculo de un punto y su zona de clic: tan ancha como el paso y sin pisar la de otra serie que abra algo ese día (si empatan, se reparten el alto). */
function Punto({ punto: { cx, cy, points, payload, dataKey }, modelo, trazos, visibles, onAbrir }: {
  punto: DotItemDotProps;
  modelo: ModeloDeGrafica;
  trazos: TrazoDeGrafica[];
  visibles: number[];
  onAbrir?: (trazo: string, fila: FilaDeGrafica) => void;
}) {
  const escalas = [useYAxisScale(0), useYAxisScale(1)];
  const i = visibles.find((serie) => trazoDeSerie(serie) === dataKey);
  if (i === undefined || typeof cx !== "number" || typeof cy !== "number") return null;
  const fila = payload as FilaDeGrafica;
  const { valores } = modelo.series[i];
  const suelto = (valores[fila.punto - 1] ?? null) === null && (valores[fila.punto + 1] ?? null) === null;
  const ultimo = valores.findLastIndex((valor) => valor !== null) === fila.punto;
  const conCirculo = !trazos[i].comparacion && (points.length <= CIRCULOS_HASTA || ultimo);

  const ancho = points.length > 1 ? Math.abs((points[1].x ?? 0) - (points[0].x ?? 0)) : ALCANCE_DEL_CLIC * 2;
  const distancias = visibles.flatMap((serie) => {
    const valor = fila[trazoDeSerie(serie)];
    if (trazos[serie].tipo === "barra" || valor === null || !puntoDeClic(modelo, trazoDeSerie(serie), fila)) return [];
    const y = escalas[modelo.series[serie].eje ?? 0]?.(valor);
    return y === undefined ? [] : [{ serie, dy: y - cy }];
  });
  const empatadas = distancias.filter(({ dy }) => Math.abs(dy) < 1).map(({ serie }) => serie);
  const arriba = Math.min(ALCANCE_DEL_CLIC, ...distancias.filter(({ dy }) => dy <= -1).map(({ dy }) => -dy / 2));
  const abajo = Math.min(ALCANCE_DEL_CLIC, ...distancias.filter(({ dy }) => dy >= 1).map(({ dy }) => dy / 2));
  const alto = (arriba + abajo) / empatadas.length;

  return (
    <g>
      {conCirculo || suelto ? <circle cx={cx} cy={cy} r={3} fill="var(--card)" stroke={colorDe(trazos[i])} strokeWidth={2} /> : null}
      {onAbrir && empatadas.includes(i)
        ? <rect data-punto={`${dataKey}-${fila.punto}`} x={cx - ancho / 2} y={cy - arriba + empatadas.indexOf(i) * alto} width={ancho} height={alto} fill="transparent" className="cursor-pointer" onClick={() => onAbrir(dataKey as string, fila)} />
        : null}
    </g>
  );
}

function Detalle({ active, payload, modelo, trazos, visibles }: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: FilaDeGrafica }>;
  modelo: ModeloDeGrafica;
  trazos: TrazoDeGrafica[];
  visibles: number[];
}) {
  const fila = payload?.[0]?.payload;
  if (!active || !fila) return null;
  const { titulo, series } = detalleDePunto(modelo, fila.punto, visibles);
  return (
    <div role="status" className="grid max-w-72 min-w-40 gap-1.5 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-flotante">
      <p className="font-medium">{titulo}</p>
      {series.map(({ serie, clave, valor, cambio, extras }) => (
        <div key={serie} className="grid gap-0.5">
          <div className="flex items-center gap-2">
            <Muestra trazo={trazos[serie]} punteada={modelo.series[serie].punteada} />
            <span className="mr-auto min-w-0 text-muted-foreground">{clave}</span>
            <span className="cifra pl-2 font-medium whitespace-nowrap">
              {valor}{cambio ? <span className="font-normal text-muted-foreground"> ({cambio})</span> : null}
            </span>
          </div>
          {extras.map((extra) => (
            <p key={`${extra.etiqueta} ${extra.texto}`} className="flex justify-between gap-3 pl-5 text-muted-foreground">
              {extra.etiqueta}<span className="cifra whitespace-nowrap">{extra.texto}</span>
            </p>
          ))}
        </div>
      ))}
      {modelo.pista ? <p className="border-t pt-1.5 text-muted-foreground">{modelo.pista}</p> : null}
    </div>
  );
}

export default function LienzoGrafica({ modelo, titulo, onPunto }: {
  modelo: ModeloDeGrafica;
  titulo: string;
  onPunto?: (serieIndex: number, puntoIndex: number) => void;
}) {
  const [ocultas, setOcultas] = useState<ReadonlySet<string>>(new Set());
  const filas = useMemo(() => filasDeGrafica(modelo), [modelo]);
  const trazos = useMemo(() => trazosDeGrafica(modelo), [modelo]);
  const ejes = ejesDeGrafica(modelo);
  const pocos = filas.length <= CIRCULOS_HASTA;
  // Al acercar, la animación mezclaría los puntos de antes con los nuevos y dibujaría por un momento cifras que no existen.
  const animada = modelo.zoom ? false : "auto" as const;
  const visibles = modelo.series.flatMap((serie, i) => ocultas.has(serie.clave) ? [] : [i]);

  const alternar = (clave: string) => setOcultas((antes) => {
    const despues = new Set(antes);
    if (!despues.delete(clave)) despues.add(clave);
    return despues;
  });
  const abrir = (trazo: string, fila: FilaDeGrafica) => {
    const clic = puntoDeClic(modelo, trazo, fila);
    if (clic) onPunto?.(clic.serie, clic.punto);
  };
  const etiqueta = (punto: number) => modelo.etiquetas[punto] ?? "";

  return (
    <div role="group" aria-label={titulo} className="flex h-72 w-full flex-col gap-2">
      <div className="grid grid-cols-2 items-baseline gap-x-2 text-xs sm:grid-cols-[1fr_auto_1fr] text-muted-foreground">
        <span>{ejes[0].unidad}</span>
        <div className="order-first col-span-2 flex flex-wrap justify-center gap-x-1 sm:order-none sm:col-span-1">
          {modelo.series.map((serie, i) => (
            <button key={serie.clave} type="button" aria-pressed={!ocultas.has(serie.clave)} onClick={() => alternar(serie.clave)}
              className="flex items-center gap-1.5 rounded-md px-2 py-1 text-foreground outline-none transition-colors duration-150 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring aria-[pressed=false]:text-muted-foreground aria-[pressed=false]:line-through aria-[pressed=false]:opacity-60">
              <Muestra trazo={trazos[i]} punteada={serie.punteada} />
              {serie.clave}
            </button>
          ))}
        </div>
        <span className="text-right">{ejes[1]?.unidad}</span>
      </div>
      <ChartContainer className="min-h-0 w-full flex-1">
        <ComposedChart data={filas} margin={{ top: 20, right: 12, bottom: 0, left: 4 }} aria-label={titulo}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="punto" tickFormatter={etiqueta} tick={TEXTO_DE_EJE} tickLine={false} axisLine={false} tickMargin={8} minTickGap={pocos ? 8 : 24}
            interval="preserveStartEnd" padding={pocos ? { left: 24, right: 24 } : undefined} />
          {ejes.map((eje) => (
            <YAxis key={eje.id} yAxisId={eje.id} orientation={eje.id === 0 ? "left" : "right"} width="auto" tick={TEXTO_DE_EJE} tickLine={false} axisLine={false} tickMargin={6}
              tickFormatter={abreviado} domain={[(minimo: number) => Math.min(0, minimo), "auto"]}
              allowDecimals={eje.series.some((i) => modelo.series[i].valores.some((valor) => valor !== null && !Number.isInteger(valor)))} />
          ))}
          <ChartTooltip cursor={{ strokeWidth: 1 }} animationDuration={150} content={<Detalle modelo={modelo} trazos={trazos} visibles={visibles} />} />
          {ejes.flatMap((eje) => eje.series.map((i) => {
            const trazo = trazos[i];
            const color = colorDe(trazo);
            const comunes = { dataKey: trazoDeSerie(i), yAxisId: eje.id, hide: !visibles.includes(i), animationDuration: 400, isAnimationActive: animada };
            const escritos = <LabelList dataKey={(fila: FilaDeGrafica) => trazo.escritos[fila.punto] ?? undefined} position="top" offset={8} fill="var(--foreground)" />;
            if (trazo.tipo === "barra") {
              return <Bar key={i} {...comunes} fill={trazo.suave ? "var(--marca-suave)" : color} stroke={trazo.suave ? color : undefined} radius={[4, 4, 0, 0]} maxBarSize={40}
                shape={(barra: BarShapeProps) => <Rectangle {...barra} cursor={onPunto && puntoDeClic(modelo, trazoDeSerie(i), barra.payload as FilaDeGrafica) ? "pointer" : undefined} />}
                onClick={(barra) => abrir(trazoDeSerie(i), barra.payload as FilaDeGrafica)}>{escritos}</Bar>;
            }
            const linea = {
              ...comunes,
              type: "monotone" as const,
              connectNulls: false,
              stroke: color,
              strokeWidth: trazo.comparacion ? 1.5 : 2,
              strokeDasharray: modelo.series[i].punteada ? "4 4" : undefined,
              dot: (punto: DotItemDotProps) => <Punto key={punto.index} punto={punto} modelo={modelo} trazos={trazos} visibles={visibles} onAbrir={onPunto && abrir} />,
              activeDot: { r: 4, fill: color, stroke: "var(--card)", strokeWidth: 2, pointerEvents: "none" } satisfies ComponentProps<typeof Line>["activeDot"],
            };
            return trazo.area
              ? <Area key={i} {...linea} fill={color} fillOpacity={0.1}>{escritos}</Area>
              : <Line key={i} {...linea}>{escritos}</Line>;
          }))}
          {modelo.zoom ? <Brush dataKey="punto" tickFormatter={etiqueta} height={18} travellerWidth={8} fill="var(--muted)" stroke="var(--muted-foreground)" ariaLabel="Acercar un rango de días" /> : null}
        </ComposedChart>
      </ChartContainer>
    </div>
  );
}
