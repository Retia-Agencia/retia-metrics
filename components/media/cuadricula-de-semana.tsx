"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TipoVista } from "@/lib/media/cargar-normas";
import { DIAS, ponerTipo, type Semana } from "@/lib/media/semana";
import { cn } from "@/lib/utils";
import { tinteDeTipo } from "./tinte-de-tipo";

/** Una fila por hora y una columna por día. Tocar una casilla la pasa al siguiente tipo y, después del último, a libre. */
export function CuadriculaDeSemana({ semana, tipos, alCambiar }: { semana: Semana; tipos: TipoVista[]; alCambiar: (semana: Semana) => void }) {
  const nombreDe = (tipoId: string) => tipos.find((tipo) => tipo.id === tipoId)?.nombre ?? "Tipo borrado";
  const vueltas = [...tipos.filter((tipo) => tipo.activo).map((tipo) => tipo.id), null];
  // Uno inactivo no está en la vuelta: pasa al primero.
  const elQueSigue = (actual: string | undefined) => vueltas[(vueltas.indexOf(actual ?? null) + 1) % vueltas.length];

  return (
    <div className="overflow-x-auto pb-2">
      <table className="w-full min-w-[34rem] table-fixed border-separate border-spacing-1">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 z-10 w-32 bg-card sm:w-40 text-left text-xs font-medium text-muted-foreground">Hora</th>
            {DIAS.map((dia) => <th key={dia.valor} scope="col" className="text-xs font-medium text-muted-foreground"><span aria-hidden>{dia.corto}</span><span className="sr-only">{dia.largo}</span></th>)}
          </tr>
        </thead>
        <tbody>
          {semana.map((espacio, i) => {
            const cual = `la hora ${i + 1}`;
            return (
              <tr key={espacio.id}>
                <th scope="row" className="sticky left-0 z-10 bg-card font-normal">
                  <span className="flex items-center">
                    <Input type="time" aria-label={`Cambiar ${cual}`} className="h-11 min-w-0 px-1.5 max-sm:[&::-webkit-calendar-picker-indicator]:hidden sm:px-2" value={espacio.hora} onChange={(e) => alCambiar(semana.map((uno) => (uno.id === espacio.id ? { ...uno, hora: e.target.value } : uno)))} />
                    <Button type="button" variant="ghost" className="h-11 w-9 shrink-0 sm:w-11" aria-label={`Quitar ${cual}, ${espacio.hora}`} onClick={() => alCambiar(semana.filter((uno) => uno.id !== espacio.id))}>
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
                        aria-label={`${dia.largo}, ${espacio.hora}: ${actual ? nombreDe(actual) : "libre"}`}
                        title={actual ? nombreDe(actual) : undefined}
                        onClick={() => alCambiar(ponerTipo(semana, espacio.id, dia.valor, elQueSigue(actual)))}
                        className={cn(
                          "h-11 w-full overflow-hidden rounded-lg px-0.5 text-xs leading-tight font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                          actual ? tinteDeTipo(tipos, actual) : "bg-muted text-muted-foreground",
                        )}
                      >
                        <span className="line-clamp-2 break-words">{actual ? nombreDe(actual) : "–"}</span>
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
