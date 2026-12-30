"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { TipoVista } from "@/lib/media/cargar-normas";
import { DIAS, ponerTipo, type Semana } from "@/lib/media/semana";
import { cn } from "@/lib/utils";
import { nombreDeTipo, tinteDeTipo } from "./tinte-de-tipo";

const LIBRE = "libre";

/** Una fila por hora y una columna por día. Cada casilla abre la lista de tipos, con «Libre» al final. */
export function CuadriculaDeSemana({ semana, tipos, alCambiar }: { semana: Semana; tipos: TipoVista[]; alCambiar: (semana: Semana) => void }) {
  const { caja, falta, medir, irA } = useDiasPorVer();

  return (
    <div>
      {falta ? (
        <div className="flex justify-end">
          <Button type="button" variant="ghost" className="min-h-11 sm:min-h-9" onClick={() => irA(falta)}>
            {falta === "derecha" ? <>Más días <ArrowRight aria-hidden /></> : <><ArrowLeft aria-hidden /> Volver al lunes</>}
          </Button>
        </div>
      ) : null}
      <div className="relative">
        <div ref={caja} onScroll={medir} className="overflow-x-auto pb-2">
          <table className="w-full min-w-[34rem] table-fixed border-separate border-spacing-1">
            <thead>
              <tr>
                <th scope="col" className="sticky left-0 z-10 w-36 bg-card sm:w-40 text-left text-xs font-medium text-muted-foreground">Hora</th>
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
                        <Button type="button" variant="ghost" className="size-11 shrink-0" aria-label={`Quitar ${cual}, ${espacio.hora}`} onClick={() => alCambiar(semana.filter((uno) => uno.id !== espacio.id))}>
                          <X aria-hidden />
                        </Button>
                      </span>
                    </th>
                    {DIAS.map((dia) => (
                      <td key={dia.valor} className="p-0">
                        <Casilla cuando={`${dia.largo}, ${espacio.hora}`} actual={espacio.tipoPorDia[dia.valor]} tipos={tipos} alEscoger={(tipoId) => alCambiar(ponerTipo(semana, espacio.id, dia.valor, tipoId))} />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {falta === "derecha" ? <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-linear-to-l from-card to-transparent" /> : null}
      </div>
    </div>
  );
}

function Casilla({ cuando, actual, tipos, alEscoger }: { cuando: string; actual: string | undefined; tipos: TipoVista[]; alEscoger: (tipoId: string | null) => void }) {
  const nombre = actual ? nombreDeTipo(tipos, actual) : null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        aria-label={`${cuando}: ${nombre ?? "libre"}`}
        title={nombre ?? undefined}
        className={cn(
          "flex h-11 w-full items-center justify-center overflow-hidden rounded-lg px-0.5 text-xs leading-tight font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-popup-open:ring-3 data-popup-open:ring-ring/50",
          actual ? tinteDeTipo(tipos, actual) : "bg-muted text-muted-foreground",
        )}
      >
        {nombre ? <span className="line-clamp-2 break-words">{nombre}</span> : <Plus aria-hidden className="size-4" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-56">
        <DropdownMenuRadioGroup value={actual ?? LIBRE} onValueChange={(valor: string) => alEscoger(valor === LIBRE ? null : valor)}>
          {/* Uno desactivado ya no se puede escoger: sale solo si es el que está puesto, para que se vea por qué hay que cambiarlo. */}
          {tipos.filter(({ id, activo }) => activo || id === actual).map(({ id, nombre: tipo, activo }) => (
            <DropdownMenuRadioItem key={id} value={id} disabled={!activo} closeOnClick className="min-h-11 sm:min-h-8">
              <span aria-hidden className={cn("size-3 shrink-0 rounded-sm ring-1 ring-current/30", tinteDeTipo(tipos, id))} />
              <span className="min-w-0 break-words">{tipo}{activo ? "" : ", desactivado"}</span>
            </DropdownMenuRadioItem>
          ))}
          <DropdownMenuRadioItem value={LIBRE} closeOnClick className="min-h-11 sm:min-h-8">
            <span aria-hidden className="size-3 shrink-0 rounded-sm border border-dashed border-muted-foreground" />
            Libre
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** En un celular no cabe la semana: hacia dónde quedan días sin ver. Nulo si caben todos. */
function useDiasPorVer() {
  const caja = useRef<HTMLDivElement>(null);
  const [falta, setFalta] = useState<"derecha" | "izquierda" | null>(null);

  function medir() {
    const el = caja.current;
    if (!el) return;
    const porVer = el.scrollWidth - el.clientWidth;
    setFalta(porVer <= 1 ? null : el.scrollLeft < porVer - 1 ? "derecha" : "izquierda");
  }

  useEffect(() => {
    if (!caja.current) return;
    const vigia = new ResizeObserver(medir);
    vigia.observe(caja.current);
    return () => vigia.disconnect();
  }, []);

  const irA = (lado: "derecha" | "izquierda") => caja.current?.scrollTo({ left: lado === "derecha" ? caja.current.scrollWidth : 0, behavior: "smooth" });
  return { caja, falta, medir, irA };
}
