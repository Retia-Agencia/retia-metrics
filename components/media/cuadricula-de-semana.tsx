"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TipoVista } from "@/lib/media/cargar-normas";
import { DIAS, ponerTipo, type Semana } from "@/lib/media/semana";
import { cn } from "@/lib/utils";
import { tinteDeTipo } from "./tinte-de-tipo";

/** Una fila por espacio y una columna por día. Tocar una casilla le pone el tipo escogido; si ya lo tenía, la deja libre. */
export function CuadriculaDeSemana({
  semana,
  tipos,
  tipoEscogido,
  alCambiar,
}: {
  semana: Semana;
  tipos: TipoVista[];
  /** Nulo deja libre la casilla que se toque. */
  tipoEscogido: string | null;
  alCambiar: (semana: Semana) => void;
}) {
  const nombreDe = (tipoId: string) => tipos.find((tipo) => tipo.id === tipoId)?.nombre ?? "Tipo borrado";
  const editar = (id: string, campos: { nombre?: string; hora?: string }) => alCambiar(semana.map((e) => (e.id === id ? { ...e, ...campos } : e)));

  return (
    <div className="overflow-x-auto pb-2">
      <table className="w-full min-w-[46rem] table-fixed border-separate border-spacing-1">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 w-36 bg-card text-left text-xs font-medium text-muted-foreground sm:w-44">Espacio</th>
            {DIAS.map((dia) => <th key={dia.valor} scope="col" className="text-xs font-medium text-muted-foreground first-letter:uppercase">{dia.largo}</th>)}
          </tr>
        </thead>
        <tbody>
          {semana.map((espacio, i) => {
            const cual = espacio.nombre.trim() || `Espacio ${i + 1}`;
            return (
              <tr key={espacio.id}>
                <th scope="row" className="sticky left-0 z-10 bg-card py-1 pr-1 align-top font-normal">
                  <Input aria-label={`Nombre de ${cual}`} className="h-9 px-2" maxLength={40} value={espacio.nombre} onChange={(e) => editar(espacio.id, { nombre: e.target.value })} />
                  <span className="mt-1 flex gap-1">
                    <Input
                      type="time"
                      aria-label={`Hora de ${cual}`}
                      className="h-9 min-w-0 px-2"
                      value={espacio.hora}
                      onChange={(e) => editar(espacio.id, { hora: e.target.value })}
                    />
                    <Button type="button" variant="ghost" size="icon-lg" aria-label={`Quitar ${cual}`} title="Quitar este espacio" onClick={() => alCambiar(semana.filter((e) => e.id !== espacio.id))}>
                      <X aria-hidden />
                    </Button>
                  </span>
                </th>
                {DIAS.map((dia) => {
                  const actual = espacio.tipoPorDia[dia.valor];
                  return (
                    <td key={dia.valor} className="p-0">
                      <button
                        type="button"
                        aria-label={`${dia.largo}, ${cual}: ${actual ? nombreDe(actual) : "libre"}`}
                        onClick={() => alCambiar(ponerTipo(semana, espacio.id, dia.valor, actual === tipoEscogido ? null : tipoEscogido))}
                        className={cn(
                          "h-19 w-full rounded-lg px-1 text-xs font-medium break-words outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                          actual ? tinteDeTipo(tipos, actual) : "border border-dashed font-normal text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {actual ? nombreDe(actual) : "Libre"}
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
