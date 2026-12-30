"use client";

import { useState, type ReactNode } from "react";
import { Enlace } from "@/components/enlace";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { marcarPublicadaAccion, salioAyerAccion } from "@/app/(app)/media/acciones";
import { aprobarAccion } from "@/app/(app)/media/edicion/acciones";
import { pasarAlProximoEspacioAccion } from "@/app/(app)/media/parrilla/acciones";
import { fechaCorta, horaSuelta } from "@/lib/format";
import { nombreDeRed } from "@/lib/media/redes";
import type { ParaPublicar, PiezaParaPublicar, RenglonDeHoy } from "@/lib/media/tipos-de-parrilla";
import { cn } from "@/lib/utils";
import { EnlaceExterno, ErrorDeAccion, copiar, useAccionDeMedia } from "./dialogo-de-media";
import { ESTADOS_DE_ESPACIO, FALTA } from "./estado-de-espacio";
import { LinksDelVideo } from "./formularios-de-ficha";
import { Bloque } from "./piezas-para-editar";
import { Miniatura } from "./tarjeta-de-video";
import { TodaviaNoLaPublique } from "./todavia-no-la-publique";
import { VentanaDeFormulario } from "./ventana-de-formulario";

/**
 * Lo que se hace desde el celular (ticket 326): primero lo que no salió, después lo de hoy. «Publicar» marca de un toque y solo
 * entonces pide el link del video, que puede quedar para después; ahí mismo se corrige si salió ayer o si no ha salido.
 */
type PiezaSinLink = Pick<PiezaParaPublicar, "id" | "nombre" | "redes"> & { deHoy: boolean };
/** La dirección de esta misma pantalla con el panel de cada pieza abierto: la arma el servidor. */
type Paneles = Record<string, string>;

export function ParaPublicarHoy({ atrasadas, hoy, paneles }: Pick<ParaPublicar, "atrasadas" | "hoy"> & { paneles: Paneles }) {
  const [porPegar, setPorPegar] = useState<PiezaSinLink | null>(null);
  return (
    <>
      {atrasadas.length === 0 && hoy.length === 0 ? <Card><CardContent className="text-sm text-muted-foreground">Nada por hoy.</CardContent></Card> : null}
      {atrasadas.length > 0 ? (
        <Bloque titulo="No salió">
          <ul className="divide-y">{atrasadas.map((pieza) => <NoSalio key={pieza.id} pieza={pieza} href={paneles[pieza.id]} alPublicar={setPorPegar} />)}</ul>
        </Bloque>
      ) : null}
      {hoy.length > 0 ? (
        <Bloque titulo="Publicar hoy">
          <ul className="divide-y">{hoy.map((renglon) => <Renglon key={renglon.clave} renglon={renglon} href={renglon.pieza ? paneles[renglon.pieza.id] : undefined} pedirLink={setPorPegar} />)}</ul>
        </Bloque>
      ) : null}
      {porPegar ? <LinkDelVideo pieza={porPegar} onCerrar={() => setPorPegar(null)} /> : null}
    </>
  );
}

const BOTON = "min-h-11 sm:min-h-8";

function Fila({ titulo, inicio, detalle, href, estado, error = null, children }: { titulo: string; inicio?: string | null; detalle: string; href?: string; estado?: ReactNode; error?: string | null; children?: ReactNode }) {
  return (
    <li className="flex gap-3 py-3 first:pt-0 last:pb-0">
      <Miniatura texto={inicio} className={href ? "w-12 self-start rounded-md [&>span]:text-[0.5rem]" : "w-12 self-start rounded-md bg-muted"} />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-medium break-words">
              {href ? <Enlace precarga="nunca" scroll={false} href={href} className="rounded-lg outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">{titulo}</Enlace> : titulo}
            </h3>
            <p className="text-xs text-muted-foreground">{detalle}</p>
          </div>
          {estado}
        </div>
        {children}
        <ErrorDeAccion error={error} />
      </div>
    </li>
  );
}

function NoSalio({ pieza, href, alPublicar }: { pieza: ParaPublicar["atrasadas"][number]; href: string; alPublicar: (pieza: PiezaSinLink) => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const detalle = `Era para el ${fechaCorta(pieza.dia)} · ${pieza.creador}`;
  // Sin grabar no pudo publicarse, y sin su día no entra a la fila: se perdería de vista.
  if (pieza.sigue === "grabar") {
    return (
      <Fila titulo={pieza.nombre} inicio={pieza.inicio} href={href} detalle={detalle} estado={<Badge variant="peligro">{FALTA.grabacion}</Badge>}>
        <Enlace precarga="nunca" scroll={false} href={href} aria-label={`Abrir: ${pieza.nombre}`} className={cn(buttonVariants({ variant: "outline" }), BOTON)}>Abrir</Enlace>
      </Fila>
    );
  }
  return (
    <Fila titulo={pieza.nombre} inicio={pieza.inicio} href={href} detalle={detalle} estado={pieza.sigue === "aprobar" ? <Badge variant="alerta">Sin aprobar</Badge> : undefined} error={error}>
      <div className="flex flex-wrap gap-2">
        {pieza.sigue === "aprobar" ? <Aprobar pieza={pieza} pendiente={pendiente} correr={correr} /> : null}
        <Button
          type="button"
          variant={pieza.sigue === "publicar" ? "default" : "outline"}
          className={BOTON}
          disabled={pendiente}
          aria-label={`Ya se publicó: ${pieza.nombre}`}
          onClick={() => correr(() => marcarPublicadaAccion(pieza.id, { dia: pieza.dia, espacioId: pieza.espacioId }), "Publicado", () => alPublicar({ ...pieza, deHoy: false }))}
        >
          Ya se publicó
        </Button>
        {pieza.vuelveALaFila ? (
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
        ) : null}
      </div>
    </Fila>
  );
}

function Renglon({ renglon, href, pedirLink }: { renglon: RenglonDeHoy; href?: string; pedirLink: (pieza: PiezaSinLink) => void }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const { creador, hora, tipo, estado, pieza } = renglon;
  const detalle = `${hora ? horaSuelta(hora) : "Sin hora"} · ${creador}`;
  if (!pieza) return <Fila titulo={estado === "lo_sube_el_creador" ? tipo : `Falta un video: ${tipo}`} detalle={detalle} estado={<Etiquetado {...renglon} />} />;
  const { link } = pieza;
  const publicada = estado === "publicada";
  return (
    <Fila titulo={pieza.nombre} inicio={pieza.inicio} href={href} detalle={detalle} estado={estado === "aprobada" ? undefined : <Etiquetado {...renglon} />} error={error}>
      {publicada ? (
        pieza.redes.every((red) => red.publicadaUrl) ? null : (
          <Button type="button" variant="outline" className={BOTON} aria-label={`Agregar el link del video: ${pieza.nombre}`} onClick={() => pedirLink({ ...pieza, deHoy: true })}>Agregar el link del video</Button>
        )
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {pieza.sigue === "aprobar" ? <Aprobar pieza={pieza} pendiente={pendiente} correr={correr} /> : null}
          <Button
            type="button"
            variant={pieza.sigue === "publicar" ? "default" : "outline"}
            className={BOTON}
            disabled={pendiente}
            aria-label={`Publicar: ${pieza.nombre}`}
            onClick={() => correr(() => marcarPublicadaAccion(pieza.id, { dia: pieza.dia, espacioId: pieza.espacioId }), "Publicado", () => pedirLink({ ...pieza, deHoy: true }))}
          >
            Publicar
          </Button>
          {pieza.editadoUrl ? <EnlaceExterno href={pieza.editadoUrl}>Video</EnlaceExterno> : null}
          {link.ok ? link.links.map(({ red, url }) => (
            <Button key={red} type="button" variant="ghost" className={BOTON} aria-label={`Copiar link${red ? ` de ${nombreDeRed(red)}` : ""}: ${pieza.nombre}`} onClick={() => copiar(url)}>{link.links.length > 1 && red ? `Link de ${nombreDeRed(red)}` : "Copiar link"}</Button>
          )) : null}
        </div>
      )}
      {link.ok || publicada ? null : <p className="text-xs text-muted-foreground">{link.motivo}</p>}
    </Fila>
  );
}

function Aprobar({ pieza, pendiente, correr }: { pieza: PiezaParaPublicar } & Pick<ReturnType<typeof useAccionDeMedia>, "pendiente" | "correr">) {
  return (
    <Button type="button" className={BOTON} disabled={pendiente} aria-label={`Aprobar: ${pieza.nombre}`} onClick={() => correr(() => aprobarAccion(pieza.id), "Video aprobado")}>
      Aprobar
    </Button>
  );
}

function Etiquetado({ estado, falta, pieza }: Pick<RenglonDeHoy, "estado" | "falta" | "pieza">) {
  const texto = falta ? FALTA[falta] : pieza?.sigue === "aprobar" ? "Sin aprobar" : estado === "publicada" ? "Publicado" : ESTADOS_DE_ESPACIO[estado].texto;
  const variante = estado === "publicada" ? "exito" : falta || estado === "vacio" ? "peligro" : estado === "lo_sube_el_creador" ? "neutro" : "alerta";
  return <Badge variant={variante}>{texto}</Badge>;
}

function LinkDelVideo({ pieza, onCerrar }: { pieza: PiezaSinLink; onCerrar: () => void }) {
  const accion = useAccionDeMedia();
  const [links, setLinks] = useState(() => pieza.redes.map(({ red, publicadaUrl }) => ({ red, url: publicadaUrl ?? "" })));
  const [deAyer, setDeAyer] = useState(false);
  return (
    <VentanaDeFormulario
      titulo="Pega el link del video"
      descripcion={`«${pieza.nombre}» ya quedó como publicada${deAyer ? " ayer" : ""}. Si no tienes el link, lo agregas después.`}
      boton="Guardar"
      salir="Después"
      lista={links.some(({ url }) => url.trim() !== "")}
      accion={accion}
      onCerrar={onCerrar}
      onEnviar={() => accion.correr(() => marcarPublicadaAccion(pieza.id, { links }), "Links guardados", onCerrar)}
    >
      <LinksDelVideo links={links} onCambiar={setLinks} />
      <div className="flex flex-wrap gap-2">
        {pieza.deHoy && !deAyer ? (
          <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={accion.pendiente} onClick={() => accion.correr(() => salioAyerAccion(pieza.id), "Queda como publicada ayer", () => setDeAyer(true))}>
            Salió ayer
          </Button>
        ) : null}
        <TodaviaNoLaPublique piezaId={pieza.id} alDeshacer={onCerrar} />
      </div>
    </VentanaDeFormulario>
  );
}
