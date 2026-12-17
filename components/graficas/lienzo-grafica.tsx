"use client";

import { useId, useMemo, useState, type ComponentProps, type CSSProperties } from "react";
import { Area, Bar, Brush, CartesianGrid, ComposedChart, DefaultZIndexes, LabelList, Line, Rectangle, useXAxisScale, useYAxisScale, XAxis, YAxis, ZIndexLayer, type BarShapeProps, type DotItemDotProps } from "recharts";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import {
  detalleDePunto,
  ejesDeGrafica,
  filasDeGrafica,
  franjasDeClic,
  puntoDeClic,
  trazoDeSerie,
  trazosDeGrafica,
  type FilaDeGrafica,
  type ModeloDeGrafica,
  type TramaDeSerie,
  type TrazoDeGrafica,
} from "@/components/graficas/contrato";
import { abreviado } from "@/lib/format";
import { cn } from "@/lib/utils";

const colorDe = ({ comparacion, color }: TrazoDeGrafica) => comparacion ? "var(--muted-foreground)"
  : typeof color === "string" ? `var(--tono-${color})` : `var(--chart-${(color % 5) + 1})`;

/** Con más puntos, los círculos tapan la línea: solo quedan el último y los que no tienen línea a los lados. */
const CIRCULOS_HASTA = 14;
const ALCANCE_DEL_CLIC = 14;
const TRAZO_ESPERADO = { strokeDasharray: "0.1 5", strokeLinecap: "round", strokeOpacity: 0.7 } as const;
const TEXTO_DE_EJE = { fill: "var(--muted-foreground)" };

/** La misma trama en la muestra de la leyenda y del hover que en la barra. */
function fondoDeTrama(trama: TramaDeSerie, color: string): CSSProperties {
  return trama === "rayas"
    ? { backgroundImage: `repeating-linear-gradient(45deg, ${color} 0 2px, transparent 2px 4px)` }
    : { backgroundImage: `radial-gradient(${color} 1px, transparent 1.2px)`, backgroundSize: "3px 3px" };
}

/** Rayas o puntos del color de la serie sobre el fondo de la tarjeta. */
function Trama({ id, trama, color }: { id: string; trama: TramaDeSerie; color: string }) {
  return trama === "rayas"
    ? <pattern id={id} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width={6} height={6} fill="var(--card)" /><line x1={0} y1={0} x2={0} y2={6} stroke={color} strokeWidth={3} />
    </pattern>
    : <pattern id={id} width={5} height={5} patternUnits="userSpaceOnUse">
      <rect width={5} height={5} fill="var(--card)" /><circle cx={2.5} cy={2.5} r={1.6} fill={color} />
    </pattern>;
}

function Muestra({ trazo, punteada }: { trazo: TrazoDeGrafica; punteada?: boolean }) {
  const color = colorDe(trazo);
  return trazo.tipo === "barra"
    ? <span aria-hidden className="size-2.5 shrink-0 rounded-[3px] border"
      style={trazo.trama ? { borderColor: color, ...fondoDeTrama(trazo.trama, color) } : { borderColor: color, backgroundColor: trazo.suave ? "var(--marca-suave)" : color }} />
    : <span aria-hidden className={cn("w-4 shrink-0 border-t-2", punteada && "border-dashed", trazo.esperado && "border-dotted opacity-70")} style={{ borderColor: color }} />;
}

function Punto({ punto: { cx, cy, points, payload }, valores, trazo }: {
  punto: DotItemDotProps;
  valores: ModeloDeGrafica["series"][number]["valores"];
  trazo: TrazoDeGrafica;
}) {
  if (typeof cx !== "number" || typeof cy !== "number") return null;
  const { punto } = payload as FilaDeGrafica;
  const suelto = (valores[punto - 1] ?? null) === null && (valores[punto + 1] ?? null) === null;
  const ultimo = valores.findLastIndex((valor) => valor !== null) === punto;
  // Un solo día no tiene línea: lo esperado queda como un trazo a puntos, no como un círculo que parecería un dato.
  if (trazo.esperado) {
    return suelto ? <line x1={cx - 12} x2={cx + 12} y1={cy} y2={cy} stroke={colorDe(trazo)} strokeWidth={2} {...TRAZO_ESPERADO} /> : null;
  }
  const conCirculo = !trazo.comparacion && (points.length <= CIRCULOS_HASTA || ultimo);
  return conCirculo || suelto ? <circle cx={cx} cy={cy} r={3} fill="var(--card)" stroke={colorDe(trazo)} strokeWidth={2} /> : null;
}

/** Las franjas que abren cada serie, tan anchas como el paso y encima de todo: un círculo o un texto del eje se quedaría con el clic. */
function ZonasDeClic({ modelo, filas, visibles, onAbrir }: {
  modelo: ModeloDeGrafica;
  filas: FilaDeGrafica[];
  visibles: number[];
  onAbrir: (trazo: string, fila: FilaDeGrafica) => void;
}) {
  const escalaX = useXAxisScale();
  const escalasY = [useYAxisScale(0), useYAxisScale(1)];
  // Una barra apilada abre con su propio clic: la franja iría a la altura de su valor, no a la de su tramo en la pila.
  const sueltas = visibles.filter((serie) => modelo.series[serie].pila === undefined);
  // Con zoom, los puntos fuera del rango no tienen posición.
  const enPantalla = filas.flatMap((fila) => {
    const x = escalaX?.(fila.punto, { position: "middle" });
    return x === undefined ? [] : [{ fila, x }];
  });
  const ancho = enPantalla.length > 1 ? enPantalla[1].x - enPantalla[0].x : ALCANCE_DEL_CLIC * 2;
  return (
    <ZIndexLayer zIndex={DefaultZIndexes.label + 1}>
      {enPantalla.flatMap(({ fila, x }) => {
        const abren = sueltas.flatMap((serie) => {
          const trazo = trazoDeSerie(serie);
          const y = puntoDeClic(modelo, trazo, fila) ? escalasY[modelo.series[serie].eje ?? 0]?.(fila[trazo]) : undefined;
          return y === undefined ? [] : [{ trazo, y }];
        });
        return franjasDeClic(abren.map(({ y }) => y), ALCANCE_DEL_CLIC).map(({ desde, hasta }, i) => (
          <rect key={`${abren[i].trazo}-${fila.punto}`} data-punto={`${abren[i].trazo}-${fila.punto}`} x={x - ancho / 2} y={desde} width={ancho} height={hasta - desde}
            fill="transparent" className="cursor-pointer" onClick={() => onAbrir(abren[i].trazo, fila)} />
        ));
      })}
    </ZIndexLayer>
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
  // `useId` trae caracteres que no sirven dentro de `url(#…)`.
  const prefijoDeTrama = `trama${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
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
        <ComposedChart data={filas} margin={{ top: 20, right: 24, bottom: 0, left: 4 }} aria-label={titulo}>
          <defs>{trazos.flatMap((trazo, i) => trazo.trama ? [<Trama key={i} id={`${prefijoDeTrama}-${i}`} trama={trazo.trama} color={colorDe(trazo)} />] : [])}</defs>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="punto" tickFormatter={etiqueta} tick={TEXTO_DE_EJE} tickLine={false} axisLine={false} tickMargin={8} minTickGap={pocos ? 8 : 24}
            interval="preserveStartEnd" padding={pocos ? { left: 24, right: 24 } : undefined} />
          {ejes.map((eje) => (
            <YAxis key={eje.id} yAxisId={eje.id} orientation={eje.id === 0 ? "left" : "right"} width="auto" tick={TEXTO_DE_EJE} tickLine={false} axisLine={false} tickMargin={6}
              tickFormatter={abreviado} domain={[(minimo: number) => Math.min(0, minimo), "auto"]}
              allowDecimals={eje.series.some((i) => !trazos[i].esperado && modelo.series[i].valores.some((valor) => valor !== null && !Number.isInteger(valor)))} />
          ))}
          <ChartTooltip cursor={{ strokeWidth: 1 }} animationDuration={150} content={<Detalle modelo={modelo} trazos={trazos} visibles={visibles} />} />
          {ejes.flatMap((eje) => eje.series.map((i) => {
            const trazo = trazos[i];
            const color = colorDe(trazo);
            const comunes = { dataKey: trazoDeSerie(i), yAxisId: eje.id, hide: !visibles.includes(i), animationDuration: 400, isAnimationActive: animada };
            const escritos = <LabelList dataKey={(fila: FilaDeGrafica) => trazo.escritos[fila.punto] ?? undefined} position="top" offset={8} fill="var(--foreground)" />;
            if (trazo.tipo === "barra") {
              return <Bar key={i} {...comunes} stackId={modelo.series[i].pila} fill={trazo.trama ? `url(#${prefijoDeTrama}-${i})` : trazo.suave ? "var(--marca-suave)" : color}
                stroke={trazo.suave || trazo.trama ? color : undefined}
                radius={trazo.apilada ? 0 : [4, 4, 0, 0]} maxBarSize={40}
                shape={(barra: BarShapeProps) => <Rectangle {...barra} cursor={onPunto && puntoDeClic(modelo, trazoDeSerie(i), barra.payload as FilaDeGrafica) ? "pointer" : undefined} />}
                onClick={(barra) => abrir(trazoDeSerie(i), barra.payload as FilaDeGrafica)}>{escritos}</Bar>;
            }
            const linea = {
              ...comunes,
              type: "linear" as const,
              connectNulls: false,
              stroke: color,
              strokeWidth: trazo.comparacion ? 1.5 : 2,
              strokeDasharray: modelo.series[i].punteada ? "4 4" : undefined,
              ...(trazo.esperado ? TRAZO_ESPERADO : {}),
              dot: (punto: DotItemDotProps) => <Punto key={punto.index} punto={punto} valores={modelo.series[i].valores} trazo={trazo} />,
              activeDot: trazo.esperado ? false : { r: 4, fill: color, stroke: "var(--card)", strokeWidth: 2, pointerEvents: "none" } satisfies ComponentProps<typeof Line>["activeDot"],
            };
            return trazo.area
              ? <Area key={i} {...linea} fill={color} fillOpacity={0.1}>{escritos}</Area>
              : <Line key={i} {...linea}>{escritos}</Line>;
          }))}
          {onPunto ? <ZonasDeClic modelo={modelo} filas={filas} visibles={visibles} onAbrir={abrir} /> : null}
          {modelo.zoom ? <Brush dataKey="punto" tickFormatter={etiqueta} height={18} travellerWidth={8} fill="var(--muted)" stroke="var(--muted-foreground)" ariaLabel="Acercar un rango de días" /> : null}
        </ComposedChart>
      </ChartContainer>
    </div>
  );
}
