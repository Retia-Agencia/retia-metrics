"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { crearCreadorAccion, crearTipoDePiezaAccion } from "@/app/(app)/media/acciones";
import { fecha } from "@/lib/format";
import { BadgeDeEstado } from "./estado-de-pieza";
import { DialogoDeMedia, ErrorDeAccion, Etiqueta, campoSelect, useAccionDeMedia } from "./dialogo-de-media";
import { FichaDePieza } from "./ficha-de-pieza";
import { FormularioDePieza } from "./formulario-de-pieza";
import type { OpcionesDeMedia, PiezaVista } from "@/lib/media/tipos-de-vista";
import type { ReactNode } from "react";

/**
 * La pestaña Piezas (tickets 316, 317, 321 y 333): tres botones que abren pop-ups (crear es un boton
 * con dialogo, docs/structure.md §9), la barra y, debajo, las carpetas o la lista. Cada fila abre la
 * ficha de la pieza. Todo llega calculado del servidor; ninguna regla vive aqui.
 */
type Abierto = null | { tipo: "creador" } | { tipo: "tipos" } | { tipo: "pieza" } | { tipo: "ficha"; id: string };

export function PanelDeMedia({
  piezas,
  opciones,
  barra,
  migas,
  carpetas,
  filtrado,
}: {
  piezas: PiezaVista[];
  opciones: OpcionesDeMedia;
  barra: ReactNode;
  migas: ReactNode;
  /** Las carpetas ya pintadas, o nulo cuando va la lista. */
  carpetas: ReactNode;
  filtrado: boolean;
}) {
  const [abierto, setAbierto] = useState<Abierto>(null);
  const cerrar = () => setAbierto(null);
  const pieza = abierto?.tipo === "ficha" ? piezas.find((p) => p.id === abierto.id) : undefined;
  // Un cambio puede sacarla de la lista filtrada: su ficha se cierra y no reaparece sola al cambiar el filtro.
  if (abierto?.tipo === "ficha" && !pieza) setAbierto(null);
  const faltaAlgo = opciones.creadores.length === 0 ? "un creador" : opciones.tipos.length === 0 ? "un tipo de pieza" : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setAbierto({ tipo: "tipos" })}>Tipos de pieza</Button>
          <Button type="button" variant="outline" onClick={() => setAbierto({ tipo: "creador" })}>Nuevo creador</Button>
          <Button type="button" onClick={() => setAbierto({ tipo: "pieza" })} disabled={faltaAlgo !== null}>Crear pieza</Button>
        </div>
      </div>

      {barra}
      {migas}

      {carpetas ?? (piezas.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          {filtrado
            ? "Ninguna pieza coincide con los filtros. Quítalos con “Quitar todo”."
            : faltaAlgo
            ? `Aún no hay piezas. Para crear la primera hace falta ${faltaAlgo}: usa los botones de arriba.`
            : "Aún no hay piezas en este programa. Usa “Crear pieza” para crear la primera."}
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border">
          <div className="hidden grid-cols-[1.4fr_1fr_1fr_11rem] gap-4 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground sm:grid">
            <span>Pieza</span><span>Creador</span><span>Publicación</span><span>Estado</span>
          </div>
          <ul className="divide-y">
            {piezas.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setAbierto({ tipo: "ficha", id: p.id })}
                  className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left text-sm transition-colors hover:bg-muted/50 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:grid-cols-[1.4fr_1fr_1fr_11rem]"
                >
                  <span className="min-w-0">
                    <span className="block font-medium">{p.nombre}</span>
                    <span className="block truncate text-xs text-muted-foreground">{p.tipo} · {p.red ?? "Sin red"}</span>
                  </span>
                  <span className="order-3 text-xs text-muted-foreground sm:order-none sm:text-sm sm:text-foreground">{p.creador}</span>
                  <span className="order-4 text-right text-xs text-muted-foreground sm:order-none sm:text-left sm:text-sm sm:text-foreground">{p.fecha ? fecha(p.fecha) : "Sin fecha"}</span>
                  <BadgeDeEstado estado={p.estado} atrasada={p.atrasada} className="max-sm:flex-col max-sm:items-end" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {abierto?.tipo === "creador" ? <FormularioDeCreador opciones={opciones} onCerrar={cerrar} /> : null}
      {abierto?.tipo === "tipos" ? <DialogoDeTipos opciones={opciones} onCerrar={cerrar} /> : null}
      {abierto?.tipo === "pieza" ? <FormularioDePieza opciones={opciones} onCerrar={cerrar} /> : null}
      {pieza ? <FichaDePieza key={pieza.id} pieza={pieza} opciones={opciones} onCerrar={cerrar} /> : null}
    </div>
  );
}

function FormularioDeCreador({ opciones, onCerrar }: { opciones: OpcionesDeMedia; onCerrar: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [c, setC] = useState({ nombre: "", programId: opciones.programaInicial });
  return (
    <DialogoDeMedia titulo="Nuevo creador" descripcion="La persona que publica contenido. Su programa decide a qué formulario llegan sus links." onCerrar={onCerrar}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          correr(() => crearCreadorAccion({ nombre: c.nombre, programId: c.programId || null }), "Creador creado", onCerrar);
        }}
      >
        <Etiqueta texto="Nombre">
          <Input value={c.nombre} onChange={(e) => setC({ ...c, nombre: e.target.value })} required />
        </Etiqueta>
        <Etiqueta texto="Programa" ayuda="Sin programa el creador se planea, pero sus piezas no tienen link ni miden ventas.">
          <select className={campoSelect} required={!opciones.conSinPrograma} value={c.programId} onChange={(e) => setC({ ...c, programId: e.target.value })}>
            {opciones.conSinPrograma ? <option value="">Sin programa</option> : <option value="" disabled>Elige un programa</option>}
            {opciones.programas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </Etiqueta>
        <ErrorDeAccion error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" disabled={pendiente}>Crear creador</Button>
        </DialogFooter>
      </form>
    </DialogoDeMedia>
  );
}

function DialogoDeTipos({ opciones, onCerrar }: { opciones: OpcionesDeMedia; onCerrar: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [tipo, setTipo] = useState("");
  return (
    <DialogoDeMedia titulo="Tipos de pieza" descripcion="Reel, Historia, Carrusel… El tipo va dentro del UTM de campaña." onCerrar={onCerrar}>
      <p className="text-sm text-muted-foreground">{opciones.tipos.length === 0 ? "Aún no hay tipos." : opciones.tipos.map((t) => t.nombre).join(" · ")}</p>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          correr(() => crearTipoDePiezaAccion(tipo), "Tipo creado", () => setTipo(""));
        }}
      >
        <Input placeholder="Nuevo tipo" value={tipo} onChange={(e) => setTipo(e.target.value)} required />
        <Button type="submit" disabled={pendiente}>Agregar</Button>
      </form>
      <ErrorDeAccion error={error} />
    </DialogoDeMedia>
  );
}
