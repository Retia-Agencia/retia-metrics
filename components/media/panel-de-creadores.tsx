"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { activarCreadorAccion } from "@/app/(app)/media/acciones";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fechaCorta, num } from "@/lib/format";
import type { AjustesVista } from "@/lib/media/cargar-ajustes";
import { hrefDeAjustes } from "@/lib/media/pestanas";
import type { CapacidadVista } from "@/lib/media/tipos-de-edicion";
import { useCerrarFicha } from "@/lib/navegacion/historial";
import { Desactivados } from "./desactivados";
import { InicialDe } from "./persona";
import { Bloque, Vacio } from "./piezas-para-editar";
import { VentanaDeCreador } from "./ventana-de-creador";

/** Cada creador con quién le edita y cuántos videos al día; el lápiz abre todo lo suyo (ticket 588). `pedido` es el que llega abierto en la dirección. */
export function PanelDeCreadores({ pedido, creadores, capacidades, editores, opciones, hoy }: Pick<AjustesVista, "creadores" | "capacidades" | "editores" | "opciones"> & { pedido?: string; hoy: string }) {
  const [abierto, setAbierto] = useState<string | "nuevo" | null>(pedido ?? null);
  const activos = creadores.filter(({ activo }) => activo);
  const creador = activos.find(({ id }) => id === abierto);
  const suyas = (creadorId: string) => capacidades.filter((capacidad) => capacidad.creadorId === creadorId);
  const cerrarFicha = useCerrarFicha();
  const cerrar = () => {
    setAbierto(null);
    if (pedido) cerrarFicha(hrefDeAjustes());
  };

  return (
    <div id="creadores" className="scroll-mt-20">
      {/* `#editores`: los avisos de «falta un editor» traen aquí. */}
      <div id="editores" className="scroll-mt-20">
        <Bloque titulo="Creadores">
          {activos.length === 0 ? <Vacio>Todavía no hay ninguno.</Vacio> : (
            <ul className="divide-y">
              {activos.map(({ id, nombre, programId }) => (
                <li key={id} className="flex items-center gap-3 py-2 first:pt-0">
                  <InicialDe nombre={nombre} />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="flex flex-wrap items-center gap-2 font-medium break-words"><span className="min-w-0 break-words">{nombre}</span>{programId ? null : <Badge variant="neutro">Sin programa</Badge>}</p>
                    <QuienEdita capacidades={suyas(id)} />
                  </div>
                  <Button type="button" variant="ghost" className="size-11 shrink-0 sm:size-9" aria-label={`Editar a ${nombre}`} onClick={() => setAbierto(id)}><Pencil aria-hidden /></Button>
                </li>
              ))}
            </ul>
          )}
          <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" onClick={() => setAbierto("nuevo")}>+ Creador</Button>
          <Desactivados filas={creadores.filter(({ activo }) => !activo)} alActivar={(id) => activarCreadorAccion(id, true)} aviso="Creador activado" />
        </Bloque>
      </div>
      {creador || abierto === "nuevo" ? (
        <VentanaDeCreador creador={creador} capacidades={creador ? suyas(creador.id) : []} editores={editores} opciones={opciones} hoy={hoy} onCerrar={cerrar} />
      ) : null}
    </div>
  );
}

/** «Sofía, 3 al día», una línea por persona, con el cambio más cercano si lo hay. */
function QuienEdita({ capacidades }: { capacidades: CapacidadVista[] }) {
  const lineas = capacidades.flatMap(({ editorId, editor, hoy, cambios: [sigue] }) => {
    const ahora = hoy?.videosPorDia ? `${num(hoy.videosPorDia)} al día` : null;
    const luego = sigue ? `${num(sigue.videosPorDia)} al día desde el ${fechaCorta(sigue.rigeDesde)}` : null;
    return ahora || luego ? [{ editorId, texto: `${editor}, ${[ahora, luego].filter(Boolean).join("; ")}` }] : [];
  });
  if (lineas.length === 0) return <p className="text-tono-alerta">Sin editor</p>;
  return lineas.map(({ editorId, texto }) => <p key={editorId} className="break-words text-muted-foreground">{texto}</p>);
}
