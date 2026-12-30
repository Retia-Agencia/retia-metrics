"use client";

import { useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown, Plus } from "lucide-react";
import { ErrorDeAccion } from "./dialogo-de-media";

export interface OpcionDeLista {
  id: string;
  nombre: string;
  /** Lo que la distingue de las demás, en gris al lado del nombre. */
  detalle?: string;
}

/** Lo que devuelve `alCrear`: la opción ya guardada, o por qué no se pudo. */
export type ResultadoDeCrear = { ok: true; id: string } | { ok: false; error: string };

const POR_CREAR = "por-crear";
const mismoTexto = (a: string, b: string) => a.trim().localeCompare(b.trim(), "es", { sensitivity: "base" }) === 0;

/**
 * Una lista para escoger que, con `alCrear`, también deja crear lo que falta: se escribe el nombre y sale «+ Crear “…”». Sin
 * `alCrear` solo busca y escoge: así va con las personas, que las crea gerencia. Lo creado queda escogido.
 */
export function ListaConCrear({
  etiqueta,
  valor,
  opciones,
  onCambiar,
  alCrear,
}: {
  /** Va escrita encima del campo. */
  etiqueta: string;
  valor: string | null;
  opciones: readonly OpcionDeLista[];
  onCambiar: (id: string) => void;
  alCrear?: (nombre: string) => Promise<ResultadoDeCrear>;
}) {
  const [buscado, setBuscado] = useState("");
  const [creando, setCreando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lo recién creado se ve de una vez: las opciones del servidor llegan después.
  const [creadas, setCreadas] = useState<OpcionDeLista[]>([]);
  const todas = [...opciones, ...creadas.filter((creada) => !opciones.some(({ id }) => id === creada.id))];
  const nombre = buscado.trim();
  const sePuedeCrear = alCrear !== undefined && nombre !== "" && !todas.some((opcion) => mismoTexto(opcion.nombre, nombre));
  const items = sePuedeCrear ? [...todas, { id: POR_CREAR, nombre }] : todas;

  async function elegir(opcion: OpcionDeLista | null) {
    if (!opcion) return;
    setError(null);
    if (opcion.id !== POR_CREAR) return onCambiar(opcion.id);
    if (!alCrear) return;
    setCreando(true);
    try {
      const creada = await alCrear(opcion.nombre);
      if (!creada.ok) return setError(creada.error);
      setCreadas((antes) => [...antes, { id: creada.id, nombre: opcion.nombre }]);
      onCambiar(creada.id);
    } catch {
      setError("Se perdió la conexión. Revisa si quedó creado antes de repetirlo.");
    } finally {
      setCreando(false);
    }
  }

  return (
    <div className="space-y-1">
      <Combobox.Root
        items={items}
        value={todas.find(({ id }) => id === valor) ?? null}
        onValueChange={(opcion) => void elegir(opcion)}
        onInputValueChange={setBuscado}
        itemToStringLabel={(opcion) => opcion.nombre}
        isItemEqualToValue={(a, b) => a.id === b.id}
        disabled={creando}
        autoHighlight
      >
        <Combobox.Label className="block text-xs font-medium text-muted-foreground">{etiqueta}</Combobox.Label>
        <Combobox.Trigger className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 text-left text-sm outline-none transition-colors duration-150 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 sm:min-h-9">
          <span className="min-w-0 truncate">
            {creando ? "Creando…" : (
              <Combobox.Value>
                {(opcion: OpcionDeLista | null) => (opcion
                  ? <>{opcion.nombre}{opcion.detalle ? <span className="text-muted-foreground"> · {opcion.detalle}</span> : null}</>
                  : <span className="text-muted-foreground">Elegir</span>)}
              </Combobox.Value>
            )}
          </span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        </Combobox.Trigger>
        <Combobox.Portal>
          <Combobox.Positioner sideOffset={4} className="isolate z-50">
            <Combobox.Popup aria-label={etiqueta} className="w-(--anchor-width) min-w-56 rounded-lg bg-popover p-1 text-popover-foreground shadow-flotante ring-1 ring-foreground/10 outline-none">
              <Combobox.Input
                placeholder={alCrear ? "Buscar o crear" : "Buscar"}
                aria-label={alCrear ? `Buscar o crear: ${etiqueta}` : `Buscar: ${etiqueta}`}
                maxLength={60}
                className="mb-1 h-11 w-full rounded-md border border-border bg-background px-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-9 sm:text-sm"
              />
              <Combobox.Empty className="px-2 text-sm text-muted-foreground not-empty:py-2">Nada con ese nombre.</Combobox.Empty>
              <Combobox.List className="max-h-64 overflow-y-auto">
                {(opcion: OpcionDeLista) => (
                  <Combobox.Item
                    key={opcion.id}
                    value={opcion}
                    className="flex min-h-11 cursor-default items-center gap-2 rounded-md px-2 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground sm:min-h-9"
                  >
                    {opcion.id === POR_CREAR ? (
                      <span className="flex min-w-0 items-center gap-1.5 font-medium text-marca-texto"><Plus aria-hidden className="size-4 shrink-0" /><span className="break-words">Crear «{opcion.nombre}»</span></span>
                    ) : (
                      <>
                        <span className="min-w-0 flex-1 break-words">{opcion.nombre}{opcion.detalle ? <span className="block text-xs text-muted-foreground">{opcion.detalle}</span> : null}</span>
                        <Combobox.ItemIndicator><Check aria-hidden className="size-4" /></Combobox.ItemIndicator>
                      </>
                    )}
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
      <ErrorDeAccion error={error} />
    </div>
  );
}
