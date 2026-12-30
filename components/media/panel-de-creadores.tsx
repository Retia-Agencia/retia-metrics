"use client";

import { useState } from "react";
import { activarCreadorAccion, crearLinkFijoAccion } from "@/app/(app)/media/acciones";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { esRedDeContenido, nombreDeRed } from "@/lib/media/redes";
import type { CreadorConLinksVista, OpcionesDeMedia } from "@/lib/media/tipos-de-vista";
import { crearTipoDeVideo } from "./campos-de-pieza";
import { ErrorDeAccion, Etiqueta, campoSelect, copiar, useAccionDeMedia } from "./dialogo-de-media";
import { FormularioDeCreador } from "./formulario-de-creador";
import { ListaConCrear } from "./lista-con-crear";
import { MenuDeMas } from "./menu-de-mas";
import { Persona } from "./persona";
import { Bloque, Vacio } from "./piezas-para-editar";
import { VentanaDeFormulario } from "./ventana-de-formulario";

const SIN_RED = "";

type Abierto = { para: "crear" } | { id: string; para: "link" | "editar" | "desactivar" };

/** Los creadores y, con cada uno, sus links fijos; los links y sus errores llegan resueltos del servidor. */
export function PanelDeCreadores({ creadores, opciones }: { creadores: CreadorConLinksVista[]; opciones: OpcionesDeMedia }) {
  const [abierto, setAbierto] = useState<Abierto | null>(null);
  const { pendiente, error, correr } = useAccionDeMedia();
  const creador = abierto && "id" in abierto ? creadores.find((c) => c.id === abierto.id) : undefined;
  const cerrar = () => setAbierto(null);

  return (
    <div id="creadores" className="scroll-mt-20">
      <Bloque titulo="Creadores">
        {creadores.length === 0 ? <Vacio>Todavía no hay ninguno.</Vacio> : (
          <ul className="divide-y">
            {creadores.map((c) => (
              <li key={c.id} className="space-y-1 py-2 first:pt-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <Persona nombre={c.nombre} className="font-medium" />
                    <span className="text-muted-foreground">{c.programa ?? "Sin programa"}</span>
                    {c.activo ? null : <Badge variant="neutro">Desactivado</Badge>}
                  </div>
                  {c.activo ? (
                    <MenuDeMas
                      nombre={c.nombre}
                      acciones={[
                        { texto: "Editar", alPulsar: () => setAbierto({ id: c.id, para: "editar" }) },
                        { texto: "Agregar link fijo", alPulsar: () => setAbierto({ id: c.id, para: "link" }) },
                        { texto: "Desactivar", alPulsar: () => setAbierto({ id: c.id, para: "desactivar" }), destructiva: true },
                      ]}
                    />
                  ) : (
                    <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" disabled={pendiente} aria-label={`Activar a ${c.nombre}`} onClick={() => correr(() => activarCreadorAccion(c.id, true), "Creador activado")}>Activar</Button>
                  )}
                </div>
                {c.links.map(({ id, red, link }) => (
                  <div key={id} className="flex flex-wrap items-center justify-between gap-x-3 pl-7.5 text-sm">
                    <span className="min-w-0 text-muted-foreground">Link fijo{red ? ` de ${nombreDeRed(red)}` : ""}{link.ok ? "" : `: ${link.motivo}`}</span>
                    {link.ok ? <Button type="button" size="sm" variant="ghost" className="min-h-11 sm:min-h-8" aria-label={`Copiar el link fijo${red ? ` de ${nombreDeRed(red)}` : ""} de ${c.nombre}`} onClick={() => copiar(link.url)}>Copiar</Button> : null}
                  </div>
                ))}
              </li>
            ))}
          </ul>
        )}
        {creador ? null : <ErrorDeAccion error={error} />}
        <Button type="button" variant="outline" className="min-h-11 sm:min-h-8" onClick={() => setAbierto({ para: "crear" })}>Nuevo creador</Button>
      </Bloque>
      {abierto?.para === "crear" ? <FormularioDeCreador opciones={opciones} onCerrar={cerrar} /> : null}
      {creador && abierto?.para === "link" ? <FormularioDeLinkFijo creador={creador} opciones={opciones} onCerrar={cerrar} /> : null}
      {creador && abierto?.para === "editar" ? <FormularioDeCreador creador={creador} opciones={opciones} onCerrar={cerrar} /> : null}
      {creador && abierto?.para === "desactivar" ? (
        <VentanaDeFormulario
          titulo={`¿Desactivar a ${creador.nombre}?`}
          descripcion="Deja de salir en Media. Lo que ya publicó sigue contando y puedes activarlo otra vez."
          boton="Desactivar"
          destructiva
          accion={{ pendiente, error }}
          onEnviar={() => correr(() => activarCreadorAccion(creador.id, false), "Creador desactivado", cerrar)}
          onCerrar={cerrar}
        />
      ) : null}
    </div>
  );
}

function FormularioDeLinkFijo({ creador, opciones, onCerrar }: { creador: CreadorConLinksVista; opciones: OpcionesDeMedia; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [red, setRed] = useState(SIN_RED);
  const [tipoId, setTipoId] = useState<string | null>(null);
  return (
    <VentanaDeFormulario
      titulo={`Link fijo de ${creador.nombre}`}
      boton="Agregar"
      lista={tipoId !== null}
      accion={accion}
      onEnviar={() => {
        if (tipoId) accion.correr(() => crearLinkFijoAccion({ creadorId: creador.id, tipoId, red: esRedDeContenido(red) ? red : null }), "Link fijo agregado", onCerrar);
      }}
      onCerrar={onCerrar}
    >
      <Etiqueta texto="Red">
        <select className={campoSelect} value={red} onChange={(e) => setRed(e.target.value)}>
          <option value={SIN_RED}>Sin red</option>
          {opciones.redes.map((r) => <option key={r} value={r}>{nombreDeRed(r)}</option>)}
        </select>
      </Etiqueta>
      <ListaConCrear etiqueta="Tipo" valor={tipoId} opciones={opciones.tipos} onCambiar={setTipoId} alCrear={crearTipoDeVideo} />
    </VentanaDeFormulario>
  );
}
