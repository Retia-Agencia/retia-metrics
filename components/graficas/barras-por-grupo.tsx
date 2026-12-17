"use client";

import type { ReactNode } from "react";
import type { ResumenDePunto } from "@/components/graficas/contrato";
import { useResumenDePunto, type CargarResumenDePunto } from "@/components/graficas/resumen-de-punto";
import { Card, CardContent } from "@/components/ui/card";
import { num } from "@/lib/format";

export interface GrupoDeBarra {
  clave: string;
  etiqueta: string;
  cantidad: number;
  /** Los registros del grupo; sin ellos la barra no abre nada. */
  resumen: ResumenDePunto | null;
  enlace: string | null;
}

/**
 * Una cantidad por grupo, sin tiempo: barras horizontales en el orden que llega, con su nombre y su cifra a la vista. El
 * clic abre los registros por la misma acción que un punto de `Grafica`; la tabla trae los mismos enlaces.
 */
export function GraficaDeBarrasPorGrupo({ titulo, cuenta, unidad, grupos, nota, punto }: {
  titulo: string;
  cuenta: string;
  unidad: string;
  grupos: readonly GrupoDeBarra[];
  nota?: ReactNode;
  punto?: { slug: string; origen: string; cargar: CargarResumenDePunto };
}) {
  const { abrir, dialogo } = useResumenDePunto(punto);
  const maximo = Math.max(1, ...grupos.map((grupo) => grupo.cantidad));
  const total = grupos.reduce((suma, grupo) => suma + grupo.cantidad, 0);

  return (
    <Card className="min-w-0">
      <CardContent>
        <figure className="space-y-3">
          <figcaption className="space-y-1">
            <h3 className="font-medium">{titulo}</h3>
            <p className="text-xs text-muted-foreground">{cuenta}</p>
          </figcaption>
          {total === 0 ? <p className="text-sm text-muted-foreground">Sin {unidad} en este periodo.</p> : <>
            <ul role="list" aria-label={`${titulo}, ${unidad}`} className="space-y-1.5">
              {grupos.map((grupo) => {
                const abre = punto && grupo.resumen && grupo.cantidad > 0 ? grupo.resumen : null;
                const barra = (
                  <span className="flex h-6 min-w-0 flex-1 items-center gap-2">
                    {grupo.cantidad > 0
                      ? <span aria-hidden className="h-full rounded-sm bg-primary" style={{ width: `${Math.max(1, (grupo.cantidad / maximo) * 100)}%` }} />
                      : null}
                    <span className="cifra shrink-0 text-xs">{num(grupo.cantidad)}</span>
                  </span>
                );
                return (
                  <li key={grupo.clave} className="flex min-h-6 items-center gap-3 text-sm">
                    <span className="w-28 shrink-0 break-words leading-tight sm:w-44">{grupo.etiqueta}</span>
                    {abre ? (
                      <button type="button" onClick={() => abrir(`${titulo} · ${grupo.etiqueta}`, abre)}
                        aria-label={`${grupo.etiqueta}: ${num(grupo.cantidad)} ${unidad}. Ver los registros`}
                        className="flex min-w-0 flex-1 cursor-pointer rounded-sm outline-none transition-opacity duration-150 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-ring">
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
                  <thead><tr><th>Grupo</th><th>Cantidad</th></tr></thead>
                  <tbody>{grupos.map((grupo) => (
                    <tr key={grupo.clave}>
                      <th className="text-left font-normal">{grupo.etiqueta}</th>
                      <td className="px-2 py-1 text-right whitespace-nowrap">
                        {grupo.enlace && grupo.cantidad > 0
                          ? <a href={grupo.enlace} className="text-primary underline hover:opacity-70 focus-visible:outline-2 focus-visible:outline-ring">{num(grupo.cantidad)}</a>
                          : num(grupo.cantidad)}
                      </td>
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
