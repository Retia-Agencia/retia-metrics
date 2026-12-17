"use client";

import type { CSSProperties, ReactNode } from "react";
import type { ResumenDePunto, TonoDeSerie } from "@/components/graficas/contrato";
import { useResumenDePunto, type CargarResumenDePunto } from "@/components/graficas/resumen-de-punto";
import { Enlace } from "@/components/enlace";
import { Card, CardContent } from "@/components/ui/card";
import { num } from "@/lib/format";

export interface GrupoDeBarra {
  clave: string;
  etiqueta: string;
  cantidad: number;
  /** Los registros del grupo; sin ellos la barra no abre nada. */
  resumen: ResumenDePunto | null;
  enlace: string | null;
  /** Un tono de Tinta para el grupo que no es uno más (lo vencido, el closer elegido); sin él, el de la marca. */
  tono?: TonoDeSerie;
  /** La cifra ya escrita en su unidad («USD 1.200»); sin ella, el número. Llega escrita: una función no cruza al cliente. */
  texto?: string;
  /** Lo que acompaña a la cifra, en texto: «3 sin resultado», «4 deals». */
  detalle?: string;
}

/**
 * Una cantidad por grupo, sin tiempo: barras horizontales en el orden que llega, con su nombre y su cifra a la vista. El
 * clic abre los registros por la misma acción que un punto de `Grafica`; la tabla trae los mismos enlaces.
 */
export function GraficaDeBarrasPorGrupo({ titulo, cuenta, unidad, grupos, nota, punto, vacio, interruptores }: {
  titulo: string;
  cuenta: string;
  unidad: string;
  grupos: readonly GrupoDeBarra[];
  nota?: ReactNode;
  punto?: { slug: string; origen: string; cargar: CargarResumenDePunto };
  /** Qué se lee sin ninguna cantidad; por defecto, «Sin <unidad> en este periodo». */
  vacio?: string;
  interruptores?: ReactNode;
}) {
  const { abrir, dialogo } = useResumenDePunto(punto);
  const maximo = Math.max(1, ...grupos.map((grupo) => grupo.cantidad));
  const total = grupos.reduce((suma, grupo) => suma + grupo.cantidad, 0);
  const escrita = (grupo: GrupoDeBarra) => grupo.texto ?? num(grupo.cantidad);
  const cifraDe = (grupo: GrupoDeBarra) => `${escrita(grupo)}${grupo.detalle ? ` · ${grupo.detalle}` : ""}`;
  const anchoDeCifra = Math.max(0, ...grupos.map((grupo) => cifraDe(grupo).length));

  return (
    <Card className="min-w-0">
      <CardContent>
        <figure className="space-y-3">
          <figcaption className="space-y-1">
            <h3 className="font-medium">{titulo}</h3>
            <p className="text-xs text-muted-foreground">{cuenta}</p>
          </figcaption>
          {interruptores}
          {total === 0 ? <><p className="text-sm text-muted-foreground">{vacio ?? `Sin ${unidad} en este periodo.`}</p>{nota ? <div className="space-y-1 text-xs text-muted-foreground">{nota}</div> : null}</> : <>
            <ul role="list" aria-label={`${titulo}, ${unidad}`} className="space-y-1.5">
              {grupos.map((grupo) => {
                const abre = punto && grupo.resumen && grupo.cantidad > 0 ? grupo.resumen : null;
                const cifra = cifraDe(grupo);
                // La barra vive sola en su carril y la cifra afuera: debajo en pantalla angosta y, desde sm, en una columna del
                // mismo ancho en todas las filas. Así el largo es proporcional a la cantidad en cualquier pantalla.
                const barra = (
                  <span className="flex min-w-0 flex-1 flex-col gap-x-2 sm:flex-row sm:items-center">
                    <span className="h-6 w-full min-w-0 sm:flex-1">
                      {grupo.cantidad > 0
                        ? <span aria-hidden className={grupo.tono ? "block h-full rounded-sm" : "block h-full rounded-sm bg-primary"}
                          style={{ width: `${Math.max(1, (grupo.cantidad / maximo) * 100)}%`, ...(grupo.tono ? { backgroundColor: `var(--tono-${grupo.tono})` } : {}) }} />
                        : null}
                    </span>
                    <span className="cifra shrink-0 text-left text-xs sm:w-(--ancho-de-cifra)" style={{ "--ancho-de-cifra": `${anchoDeCifra}ch` } as CSSProperties}>{cifra}</span>
                  </span>
                );
                const clase = "flex min-w-0 flex-1 cursor-pointer rounded-sm outline-none transition-opacity duration-150 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-ring";
                return (
                  <li key={grupo.clave} className="flex min-h-6 items-center gap-3 text-sm">
                    <span className="w-28 shrink-0 break-words leading-tight sm:w-44">{grupo.etiqueta}</span>
                    {abre ? (
                      <button type="button" onClick={() => abrir(`${titulo} · ${grupo.etiqueta}`, abre)}
                        aria-label={`${grupo.etiqueta}: ${cifra} ${unidad}. Ver los registros`} className={clase}>
                        {barra}
                      </button>
                    ) : barra}
                  </li>
                );
              })}
            </ul>
            {nota ? <div className="space-y-1 text-xs text-muted-foreground">{nota}</div> : null}
            <details className="text-sm">
              <summary className="cursor-pointer rounded-lg px-2 py-1 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                Ver cifras de {titulo}
              </summary>
              <div className="overflow-x-auto">
                <table className="w-full cifra text-xs">
                  <caption>{titulo}, {unidad}</caption>
                  <thead><tr><th>Grupo</th><th>{unidad}</th>{grupos.some((grupo) => grupo.detalle) ? <th>Detalle</th> : null}</tr></thead>
                  <tbody>{grupos.map((grupo) => (
                    <tr key={grupo.clave}>
                      <th className="text-left font-normal">{grupo.etiqueta}</th>
                      <td className="px-2 py-1 text-right whitespace-nowrap">
                        {grupo.enlace && grupo.cantidad > 0
                          ? <Enlace href={grupo.enlace} precarga="al-pasar" className="text-primary underline hover:opacity-70 focus-visible:outline-2 focus-visible:outline-ring">{escrita(grupo)}</Enlace>
                          : escrita(grupo)}
                      </td>
                      {grupos.some((otro) => otro.detalle) ? <td className="px-2 py-1 text-right whitespace-nowrap">{grupo.detalle ?? ""}</td> : null}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </details>
          </>}
        </figure>
        {dialogo}
      </CardContent>
    </Card>
  );
}
