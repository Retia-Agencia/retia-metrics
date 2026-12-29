"use client";

import { useState } from "react";
import { activarCreadorAccion, crearLinkFijoAccion } from "@/app/(app)/media/acciones";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { DialogoDeMedia, ErrorDeAccion, Etiqueta, campoSelect, copiar, useAccionDeMedia } from "./dialogo-de-media";
import { FormularioDeCreador } from "./formulario-de-creador";
import type { CreadorConLinksVista, OpcionesDeMedia } from "@/lib/media/tipos-de-vista";

const SIN_RED = "__sin_red__";

function copiarSiExiste(link: CreadorConLinksVista["links"][number]["link"]) {
  if (link.ok) copiar(link.url);
}

/** Los links fijos viven con su creador; los links y sus errores llegan resueltos del servidor. */
export function PanelDeCreadores({ creadores, opciones }: { creadores: CreadorConLinksVista[]; opciones: OpcionesDeMedia }) {
  const [abierto, setAbierto] = useState<{ id: string; para: "link" | "editar" | "desactivar" } | null>(null);
  const { pendiente, error, correr } = useAccionDeMedia();
  const creador = creadores.find((c) => c.id === abierto?.id);
  const cerrar = () => setAbierto(null);

  if (creadores.length === 0) {
    return <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">No hay creadores en este programa.</p>;
  }

  return (
    <div className="overflow-hidden rounded-lg border">
      <ul className="divide-y">
        {creadores.map((c) => (
          <li key={c.id} className="space-y-3 px-4 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {c.nombre}
                  {c.activo ? null : <Badge variant="neutro">Desactivado</Badge>}
                </p>
                <p className="text-sm text-muted-foreground">{c.programa ?? "Sin programa"}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {c.activo ? (
                  <>
                    <Button type="button" className="min-h-11 sm:min-h-8" onClick={() => setAbierto({ id: c.id, para: "link" })} disabled={opciones.tipos.length === 0}>Agregar link fijo</Button>
                    <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" aria-label={`Editar a ${c.nombre}`} onClick={() => setAbierto({ id: c.id, para: "editar" })}>Editar</Button>
                    <Button type="button" variant="ghost" className="min-h-11 sm:min-h-8" aria-label={`Desactivar a ${c.nombre}`} onClick={() => setAbierto({ id: c.id, para: "desactivar" })}>Desactivar</Button>
                  </>
                ) : (
                  <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" disabled={pendiente} aria-label={`Activar a ${c.nombre}`} onClick={() => correr(() => activarCreadorAccion(c.id, true), "Creador activado")}>Activar</Button>
                )}
              </div>
            </div>
            {c.links.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aún no tiene links fijos.</p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {c.links.map((link) => (
                  <li key={link.id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{link.red ?? "Sin red"}</p>
                      {link.link.ok ? (
                        <p className="truncate font-mono text-xs text-muted-foreground">{link.link.url}</p>
                      ) : (
                        <p className="text-xs text-muted-foreground">{link.link.motivo}</p>
                      )}
                    </div>
                    {link.link.ok ? <Button type="button" size="sm" variant="outline" onClick={() => copiarSiExiste(link.link)}>Copiar</Button> : null}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {creador && abierto?.para === "link" ? <FormularioDeLinkFijo creador={creador} opciones={opciones} onCerrar={cerrar} /> : null}
      {creador && abierto?.para === "editar" ? <FormularioDeCreador creador={creador} opciones={opciones} onCerrar={cerrar} /> : null}
      {creador && abierto?.para === "desactivar" ? (
        <DialogoDeMedia titulo={`¿Desactivar a ${creador.nombre}?`} descripcion="Sale de Inicio, de la parrilla y de los formularios. Sus piezas y sus links publicados siguen contando, y puedes activarlo otra vez." onCerrar={cerrar}>
          <ErrorDeAccion error={error} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={cerrar}>Volver</Button>
            <Button type="button" variant="destructive" disabled={pendiente} onClick={() => correr(() => activarCreadorAccion(creador.id, false), "Creador desactivado", cerrar)}>Desactivar</Button>
          </DialogFooter>
        </DialogoDeMedia>
      ) : null}
    </div>
  );
}

function FormularioDeLinkFijo({ creador, opciones, onCerrar }: { creador: CreadorConLinksVista; opciones: OpcionesDeMedia; onCerrar: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [red, setRed] = useState(SIN_RED);
  const [tipoId, setTipoId] = useState("");
  return (
    <DialogoDeMedia titulo="Agregar link fijo" descripcion={`${creador.nombre} · ${creador.programa ?? "sin programa"}`} onCerrar={onCerrar}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          correr(
            () => crearLinkFijoAccion({ creadorId: creador.id, tipoId, red: red === SIN_RED ? null : red as never }),
            "Link fijo agregado",
            onCerrar,
          );
        }}
      >
        <Etiqueta texto="Red">
          <select className={campoSelect} value={red} onChange={(e) => setRed(e.target.value)} required>
            <option value={SIN_RED}>Sin red</option>
            {opciones.redes.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </Etiqueta>
        <Etiqueta texto="Tipo de pieza" ayuda="Elige el tipo que media usa para su contenido propio.">
          <select className={campoSelect} value={tipoId} onChange={(e) => setTipoId(e.target.value)} required>
            <option value="">Elige…</option>
            {opciones.tipos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
        </Etiqueta>
        <ErrorDeAccion error={error} />
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>Cancelar</Button>
          <Button type="submit" disabled={pendiente}>Agregar link fijo</Button>
        </DialogFooter>
      </form>
    </DialogoDeMedia>
  );
}
