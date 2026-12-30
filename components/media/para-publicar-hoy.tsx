"use client";

import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { marcarPublicadaAccion, salioAyerAccion } from "@/app/(app)/media/acciones";
import { pasarAlProximoEspacioAccion } from "@/app/(app)/media/parrilla/acciones";
import { fecha, horaSuelta } from "@/lib/format";
import { nombresDeRedes } from "@/lib/media/redes";
import type { ParaPublicar, PiezaParaPublicar, RenglonDeHoy } from "@/lib/media/tipos-de-parrilla";
import { DialogoDeMedia, EnlaceExterno, ErrorDeAccion, copiar, useAccionDeMedia } from "./dialogo-de-media";
import { ESTADOS_DE_ESPACIO, FALTA } from "./estado-de-espacio";
import { LinksDelVideo } from "./formularios-de-ficha";
import { Bloque, Vacio } from "./piezas-para-editar";
import { TodaviaNoLaPublique } from "./todavia-no-la-publique";

/**
 * Lo que se hace desde el celular (ticket 326): primero lo que no salió, después lo de hoy. «Ya publiqué» marca de un toque y
 * solo entonces pide el link del video, que puede quedar para después; ahí mismo se corrige si salió ayer o si no ha salido.
 */
type PiezaSinLink = Pick<PiezaParaPublicar, "id" | "nombre" | "redes"> & { deHoy: boolean };

export function ParaPublicarHoy({ atrasadas, hoy }: ParaPublicar) {
  const [porPegar, setPorPegar] = useState<PiezaSinLink | null>(null);
  return (
    <Bloque titulo="Para publicar hoy">
      {atrasadas.length === 0 && hoy.length === 0 ? <Vacio>No hay nada para publicar hoy.</Vacio> : null}
      <ul className="divide-y">
        {atrasadas.map((pieza) => <NoSalio key={pieza.id} pieza={pieza} alPublicar={setPorPegar} />)}
        {hoy.map((renglon) => <Renglon key={renglon.clave} renglon={renglon} pedirLink={setPorPegar} />)}
      </ul>
      {porPegar ? <LinkDelVideo pieza={porPegar} onCerrar={() => setPorPegar(null)} /> : null}
    </Bloque>
  );
}

const BOTON = "min-h-11 flex-1 sm:flex-none";

function Fila({ titulo, detalle, estado, error = null, children }: { titulo: string; detalle: string; estado: ReactNode; error?: string | null; children?: ReactNode }) {
  return (
    <li className="space-y-2 py-3 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-medium break-words">{titulo}</h3>
          <p className="text-sm text-muted-foreground">{detalle}</p>
        </div>
        {estado}
      </div>
      {children}
      <ErrorDeAccion error={error} />
    </li>
  );
}

function NoSalio({ pieza, alPublicar }: { pieza: PiezaParaPublicar; alPublicar: (pieza: PiezaSinLink) => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  return (
    <Fila titulo={pieza.nombre} detalle={`${pieza.creador}, ${pieza.tipo}. Era para el ${fecha(pieza.dia)}.`} estado={<Badge variant="peligro">No salió</Badge>} error={error}>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className={BOTON}
          disabled={pendiente}
          aria-label={`Ya se publicó: ${pieza.nombre}`}
          onClick={() => correr(() => marcarPublicadaAccion(pieza.id, { dia: pieza.dia, espacioId: pieza.espacioId }), "Marcada como publicada", () => alPublicar({ ...pieza, deHoy: false }))}
        >
          Ya se publicó
        </Button>
        <Button
          type="button"
          variant="outline"
          className={BOTON}
          disabled={pendiente}
          aria-label={`Pasar al próximo espacio: ${pieza.nombre}`}
          onClick={() => correr(() => pasarAlProximoEspacioAccion(pieza.id), "Pasa a su próximo espacio")}
        >
          Pasar al próximo espacio
        </Button>
      </div>
    </Fila>
  );
}

function Renglon({ renglon, pedirLink }: { renglon: RenglonDeHoy; pedirLink: (pieza: PiezaSinLink) => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const { creador, hora, tipo, estado, pieza } = renglon;
  const cuando = hora ? horaSuelta(hora) : "Sin espacio";
  if (!pieza) {
    const titulo = estado === "lo_sube_el_creador" ? tipo : "Espacio vacío";
    return <Fila titulo={titulo} detalle={`${cuando}, ${creador}${titulo === tipo ? "" : `, ${tipo}`}.`} estado={<Etiquetado {...renglon} />} />;
  }
  const { link } = pieza;
  return (
    <Fila titulo={pieza.nombre} detalle={`${cuando}, ${creador}, ${pieza.tipo}${pieza.redes.length > 0 ? ` en ${nombresDeRedes(pieza.redes)}` : ""}.`} estado={<Etiquetado {...renglon} />} error={error}>
      {pieza.cta ? <p className="text-sm break-words"><span className="text-muted-foreground">Llamado a la acción:</span> {pieza.cta}</p> : null}
      {pieza.editadoUrl ? <p><EnlaceExterno href={pieza.editadoUrl}>Abrir el video editado</EnlaceExterno></p> : null}
      {link.ok ? null : <p className="text-sm text-muted-foreground">{link.motivo}</p>}
      {estado === "publicada" ? (
        pieza.redes.every((red) => red.publicadaUrl) ? null : (
          <Button type="button" variant="outline" className={BOTON} aria-label={`Agregar el link del video: ${pieza.nombre}`} onClick={() => pedirLink({ ...pieza, deHoy: true })}>Agregar el link del video</Button>
        )
      ) : (
        <div className="flex flex-wrap gap-2">
          {link.ok ? link.links.map(({ red, url }) => (
            <Button key={red} type="button" variant="outline" className={BOTON} aria-label={`Copiar link de ${red}: ${pieza.nombre}`} onClick={() => copiar(url)}>{link.links.length > 1 ? `Copiar link de ${red}` : "Copiar link"}</Button>
          )) : null}
          <Button
            type="button"
            className={BOTON}
            disabled={pendiente}
            aria-label={`Ya publiqué: ${pieza.nombre}`}
            onClick={() => correr(() => marcarPublicadaAccion(pieza.id, { dia: pieza.dia, espacioId: pieza.espacioId }), "Marcada como publicada", () => pedirLink({ ...pieza, deHoy: true }))}
          >
            Ya publiqué
          </Button>
        </div>
      )}
    </Fila>
  );
}

function Etiquetado({ estado, falta, pieza }: Pick<RenglonDeHoy, "estado" | "falta" | "pieza">) {
  const texto = falta ? FALTA[falta] : pieza?.paso === "editado" ? "Sin aprobar" : ESTADOS_DE_ESPACIO[estado].texto;
  const variante = estado === "publicada" ? "exito" : falta || estado === "vacio" ? "peligro" : estado === "aprobada" ? "secondary" : estado === "lo_sube_el_creador" ? "neutro" : "alerta";
  return <Badge variant={variante}>{texto}</Badge>;
}

function LinkDelVideo({ pieza, onCerrar }: { pieza: PiezaSinLink; onCerrar: () => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [links, setLinks] = useState(() => pieza.redes.map(({ red, publicadaUrl }) => ({ red, url: publicadaUrl ?? "" })));
  const [deAyer, setDeAyer] = useState(false);
  return (
    <DialogoDeMedia titulo="Pega el link del video" descripcion={`«${pieza.nombre}» ya quedó como publicada${deAyer ? " ayer" : ""}. Si todavía no tienes el link, lo agregas después.`} onCerrar={onCerrar}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          correr(() => marcarPublicadaAccion(pieza.id, { links }), "Links guardados", onCerrar);
        }}
      >
        <LinksDelVideo links={links} onCambiar={setLinks} />
        <ErrorDeAccion error={error} />
        <div className="flex flex-wrap gap-2">
          {pieza.deHoy && !deAyer ? (
            <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={pendiente} onClick={() => correr(() => salioAyerAccion(pieza.id), "Queda como publicada ayer", () => setDeAyer(true))}>
              Salió ayer
            </Button>
          ) : null}
          <TodaviaNoLaPublique piezaId={pieza.id} alDeshacer={onCerrar} />
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onCerrar}>Después</Button>
          <Button type="submit" disabled={pendiente || links.every(({ url }) => url.trim() === "")}>Guardar links</Button>
        </DialogFooter>
      </form>
    </DialogoDeMedia>
  );
}
