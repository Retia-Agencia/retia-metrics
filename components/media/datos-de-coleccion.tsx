"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { agregarVideosAccion, archivarColeccionAccion, crearColeccionAccion, editarColeccionAccion } from "@/app/(app)/media/guiones/acciones";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { num } from "@/lib/format";
import type { ColeccionVista } from "@/lib/media/cargar-colecciones";
import { LARGO_DE_COLECCION } from "@/lib/media/guion-de-video";
import { hrefDeColeccion, hrefDePorGrabar } from "@/lib/media/pestanas";
import { campoTexto, Etiqueta, useAccionDeMedia } from "./dialogo-de-media";
import { ListaConCrear } from "./lista-con-crear";
import { MenuDeMas } from "./menu-de-mas";
import { VentanaDeFormulario } from "./ventana-de-formulario";

/** Crear una colección, agregarle videos, cambiarle el nombre o el creador, y archivarla. */

export type DatosDeColeccion = Pick<ColeccionVista, "id" | "nombre" | "activo" | "creador" | "creadores">;

export function NuevaColeccion({ creadores }: Pick<ColeccionVista, "creadores">) {
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <Button type="button" className="min-h-11 sm:min-h-8" onClick={() => setAbierta(true)}><Plus aria-hidden />Colección</Button>
      {abierta ? <VentanaDeColeccion creadores={creadores} onCerrar={() => setAbierta(false)} /> : null}
    </>
  );
}

/** `vacia`: agregar videos es lo primero, así que su botón es el principal. */
export function AccionesDeColeccion({ coleccion, vacia }: { coleccion: DatosDeColeccion; vacia: boolean }) {
  const { pendiente, correr } = useAccionDeMedia();
  const router = useRouter();
  const [ventana, setVentana] = useState<"links" | "datos" | null>(null);
  const { id, activo, creador } = coleccion;
  const archivar = () => !pendiente && correr(() => archivarColeccionAccion(id, activo), activo ? "Colección archivada" : "Colección en uso otra vez");
  return (
    <div className="flex items-center gap-1">
      <Button type="button" variant={vacia ? "default" : "outline"} className="min-h-11 sm:min-h-9" onClick={() => setVentana("links")}><Plus aria-hidden />Links</Button>
      <MenuDeMas
        nombre={coleccion.nombre}
        acciones={[
          { texto: "Nombre y creador", alPulsar: () => setVentana("datos") },
          ...(creador ? [{ texto: "Ver por grabar", alPulsar: () => router.push(hrefDePorGrabar({ creador: creador.id })) }] : []),
          { texto: activo ? "Archivar" : "Volver a usar", alPulsar: archivar },
        ]}
      />
      {ventana === "links" ? <VentanaDeLinks coleccionId={id} onCerrar={() => setVentana(null)} /> : null}
      {ventana === "datos" ? <VentanaDeColeccion coleccion={coleccion} creadores={coleccion.creadores} onCerrar={() => setVentana(null)} /> : null}
    </div>
  );
}

const SIN_CREADOR = "";

export function VentanaDeColeccion({ coleccion, creadores, onCerrar }: { coleccion?: DatosDeColeccion; creadores: ColeccionVista["creadores"]; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const router = useRouter();
  const [nombre, setNombre] = useState(coleccion?.nombre ?? "");
  const [creadorId, setCreadorId] = useState(coleccion?.creador?.id ?? SIN_CREADOR);
  const actual = coleccion?.creador;
  const yaNoEsta = actual && !creadores.some((creador) => creador.id === actual.id);
  const enviar = () => {
    const entrada = { nombre, creadorId: creadorId || null };
    if (coleccion) accion.correr(() => editarColeccionAccion(coleccion.id, entrada), "Colección guardada", onCerrar);
    else accion.correr(() => crearColeccionAccion(entrada), "Colección creada", ({ id }) => router.push(hrefDeColeccion(id)));
  };
  return (
    <VentanaDeFormulario titulo={coleccion ? "Nombre y creador" : "Colección"} boton={coleccion ? "Guardar" : "Crear"} accion={accion} onEnviar={enviar} onCerrar={onCerrar}>
      <Etiqueta texto="Nombre">
        <Input className="h-11 sm:h-9" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={LARGO_DE_COLECCION} required autoFocus />
      </Etiqueta>
      <ListaConCrear
        etiqueta="Creador"
        valor={creadorId}
        opciones={[{ id: SIN_CREADOR, nombre: "Sin creador" }, ...(yaNoEsta ? [{ id: actual.id, nombre: `${actual.nombre} (desactivado)` }] : []), ...creadores]}
        onCambiar={setCreadorId}
      />
    </VentanaDeFormulario>
  );
}

function VentanaDeLinks({ coleccionId, onCerrar }: { coleccionId: string; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [texto, setTexto] = useState("");
  return (
    <VentanaDeFormulario
      titulo="Links"
      boton="Agregar"
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() =>
        accion.correr(() => agregarVideosAccion(coleccionId, texto), null, ({ agregados, repetidos, rechazados }) => {
          const partes = [
            agregados === 0 ? "Ninguno nuevo" : agregados === 1 ? "1 video agregado" : `${num(agregados)} videos agregados`,
            repetidos > 0 ? `${num(repetidos)} ya ${repetidos === 1 ? "estaba" : "estaban"}` : null,
            rechazados > 0 ? `${num(rechazados)} no se ${rechazados === 1 ? "pudo" : "pudieron"} leer` : null,
          ];
          toast.success(partes.filter(Boolean).join(". "));
          onCerrar();
        })
      }
    >
      <Etiqueta texto="Instagram o TikTok, uno o varios">
        <textarea className={`${campoTexto} min-h-32 text-base sm:text-sm`} value={texto} onChange={(e) => setTexto(e.target.value)} required autoFocus />
      </Etiqueta>
    </VentanaDeFormulario>
  );
}
