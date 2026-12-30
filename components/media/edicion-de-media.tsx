"use client";

import { useState, type ReactNode } from "react";
import { ArrowUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CLASES_DE_TABLERO, ColumnaConScroll, useAbrirEnColumna } from "@/components/layout/columna-con-scroll";
import { useColumnasPaginadas } from "@/components/layout/use-columnas-paginadas";
import { aprobarAccion, intercambiarEnColaAccion, masVideosDeEdicionAccion } from "@/app/(app)/media/edicion/acciones";
import { fechaCorta, num } from "@/lib/format";
import type { CupoDeHoy, TurnoEnCola } from "@/lib/media/capacidad-de-edicion";
import { hrefDeEdicion } from "@/lib/media/pestanas";
import { POR_APROBAR, POR_ENVIAR, type ColumnaDeEdicion, type EdicionVista, type TarjetaDeEdicion } from "@/lib/media/tipos-de-edicion";
import { cn } from "@/lib/utils";
import { EnlaceExterno, ErrorDeAccion, useAccionDeMedia } from "./dialogo-de-media";
import { MenuDeMas } from "./menu-de-mas";
import { InicialDe, Persona } from "./persona";
import { TarjetaDeVideo } from "./tarjeta-de-video";
import { EntregarVideo, EnviarAEditor, EnviarVarios, PedirCorreccion } from "./ventanas-de-edicion";

/** Media › Edición (tickets 580 y 588): por enviar, la cola de cada editor y por aprobar, de izquierda a derecha. */

type Editores = Pick<EdicionVista, "editores" | "susEditores">;

const idDe = ({ id }: TarjetaDeEdicion) => id;
const BOTON = "min-h-11 sm:min-h-8";

export function ColumnasDeEdicion({ columnas, editores, susEditores, creadorId }: Pick<EdicionVista, "columnas" | "creadorId"> & Editores) {
  const [enviando, setEnviando] = useState(false);
  const paginas = useColumnasPaginadas({
    columnas,
    // Abrir o cerrar un video vuelve a pedir la pantalla con las mismas tarjetas: lo ya traído y el scroll se quedan.
    lote: JSON.stringify([creadorId, columnas.map(({ clave, cantidad, huella }) => [clave, cantidad, huella])]),
    idDe,
    traer: (clave: string, offset) => masVideosDeEdicionAccion({ clave, creador: creadorId, offset }),
    alFallar: "Se perdió la conexión y no llegaron más videos.",
  });
  const href = (id: string) => hrefDeEdicion(creadorId ?? undefined, id);
  // Lo que le toca a media va primero; si no hay, la primera que tenga algo.
  const conVideos = columnas.filter(({ cantidad }) => cantidad > 0);
  const primera = conVideos.find(({ clave }) => clave === POR_ENVIAR || clave === POR_APROBAR) ?? conVideos[0];
  const tablero = useAbrirEnColumna(primera ? columnas.indexOf(primera) : -1, creadorId);

  return (
    <div ref={tablero} role="group" aria-label="Edición" className={cn(CLASES_DE_TABLERO, "h-[calc(100dvh-13rem)] min-h-96 md:h-auto md:min-h-0")}>
      {columnas.map((columna) => {
        const pagina = paginas.de(columna);
        const comun = { ...pagina, idDe, nombre: columna.titulo, altoEstimado: 88, className: "bg-muted/60 lg:w-auto lg:min-w-60 lg:flex-1" };
        if (columna.clave === POR_ENVIAR) {
          return (
            <ColumnaConScroll
              key={columna.clave}
              {...comun}
              encabezado={
                <Encabezado columna={columna}>
                  {columna.cantidad > 0 ? <Button type="button" size="sm" className={BOTON} onClick={() => setEnviando(true)}>Enviar</Button> : null}
                </Encabezado>
              }
              pie={enviando ? <EnviarVarios videos={pagina.tarjetas} total={columna.cantidad} editores={editores} susEditores={susEditores} onCerrar={() => setEnviando(false)} /> : null}
              renderTarjeta={(video) => <Tarjeta video={video} href={href(video.id)} />}
            />
          );
        }
        if (columna.clave === POR_APROBAR) {
          return <ColumnaConScroll key={columna.clave} {...comun} encabezado={<Encabezado columna={columna} />} renderTarjeta={(video) => <PorAprobar video={video} href={href(video.id)} />} />;
        }
        return (
          <ColumnaConScroll
            key={columna.clave}
            {...comun}
            className={cn(comun.className, "border-t-4 border-marca")}
            encabezado={<Encabezado columna={columna} persona>{columna.cupo ? <Cupo cupo={columna.cupo} /> : null}</Encabezado>}
            renderTarjeta={(video) => <EnCola video={video} href={href(video.id)} editores={editores} susEditores={susEditores} />}
          />
        );
      })}
    </div>
  );
}

function Encabezado({ columna: { titulo, cantidad }, persona = false, children }: { columna: ColumnaDeEdicion; persona?: boolean; children?: ReactNode }) {
  return (
    <div className="flex min-h-11 w-full items-center justify-between gap-2 sm:min-h-8">
      <h2 className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
        {persona ? <Persona nombre={titulo} /> : titulo}
        <span className="cifra text-muted-foreground">{num(cantidad)}</span>
      </h2>
      {children}
    </div>
  );
}

/** Más rayas no se cuentan de un vistazo: queda solo el número. */
const RAYAS = 6;

function Cupo({ cupo: { total, ocupado } }: { cupo: CupoDeHoy }) {
  if (total === 0) return <span className="shrink-0 text-xs text-muted-foreground">Hoy sin cupo</span>;
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground" title={`${num(ocupado)} de los ${num(total)} videos de hoy ya tienen puesto`}>
      {total <= RAYAS ? (
        <span aria-hidden className="flex gap-0.5">{Array.from({ length: total }, (_, i) => <span key={i} className={cn("h-1.5 w-3 rounded-full", i < ocupado ? "bg-marca" : "bg-border")} />)}</span>
      ) : null}
      <span className="tabular-nums">Hoy {num(ocupado)} de {num(total)}</span>
    </span>
  );
}

function Tarjeta({ video: { nombre, creador, tipo, fecha, porCorregir, editor }, href, conEditor = false, className }: { video: TarjetaDeEdicion; href: string; conEditor?: boolean; className?: string }) {
  const detalle = [conEditor && editor ? editor.nombre : tipo, fecha ? fechaCorta(fecha) : null].filter(Boolean).join(", ");
  return (
    <TarjetaDeVideo
      tamano="mini"
      titulo={nombre}
      href={href}
      className={className}
      pie={<span className="flex items-center gap-1.5"><InicialDe nombre={creador} /><span className="min-w-0 truncate"><span className="sr-only">{creador}, </span>{detalle}</span></span>}
      distintivo={porCorregir ? <Badge variant="alerta">Corregir</Badge> : undefined}
    />
  );
}

const TURNOS: Record<TurnoEnCola, string> = { ahora: "Ahora", hoy: "Hoy", despues: "Después" };

function EnCola({ video, href, editores, susEditores }: { video: TarjetaDeEdicion; href: string } & Editores) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [ventana, setVentana] = useState<"cambiar" | "entregar" | null>(null);
  const { puesto, nombre } = video;
  const cerrar = () => setVentana(null);
  const cambiarCon = (conId: string) => correr(() => intercambiarEnColaAccion(video.id, conId), "Orden guardado");
  const { subeCon = null, bajaCon = null } = puesto ?? {};
  return (
    <div className="space-y-1.5">
      {puesto?.abre ? <h3 className="px-1 pt-1 text-xs font-medium text-muted-foreground">{TURNOS[puesto.turno]}</h3> : null}
      <div className={cn("flex items-start rounded-xl bg-card shadow-tarjeta", puesto?.turno === "ahora" && "ring-2 ring-marca")}>
        <Tarjeta video={video} href={href} className="min-w-0 flex-1 bg-transparent shadow-none" />
        <div className="flex shrink-0 flex-col items-center">
          <MenuDeMas
            nombre={nombre}
            acciones={[
              ...(bajaCon ? [{ texto: "Bajar un puesto", alPulsar: () => cambiarCon(bajaCon) }] : []),
              { texto: "Cambiar de editor", alPulsar: () => setVentana("cambiar") },
              { texto: "Entregar en su nombre", alPulsar: () => setVentana("entregar") },
            ]}
          />
          {subeCon ? (
            <Button type="button" variant="ghost" className="size-11 sm:size-9" aria-label={`Subir: ${nombre}`} disabled={pendiente} focusableWhenDisabled onClick={() => cambiarCon(subeCon)}><ArrowUp aria-hidden /></Button>
          ) : null}
        </div>
      </div>
      <ErrorDeAccion error={error} />
      {ventana === "cambiar" ? <EnviarAEditor piezaIds={[video.id]} creador={{ nombre: video.creador, susEditores: susEditores[video.creadorId] ?? [] }} editorActualId={video.editor?.id} editores={editores} onCerrar={cerrar} /> : null}
      {ventana === "entregar" ? <EntregarVideo pieza={video} onCerrar={cerrar} /> : null}
    </div>
  );
}

function PorAprobar({ video, href }: { video: TarjetaDeEdicion; href: string }) {
  const { pendiente, error, correr } = useAccionDeMedia();
  const [corrigiendo, setCorrigiendo] = useState(false);
  return (
    <div className="space-y-2 rounded-xl bg-card p-2 shadow-tarjeta">
      <Tarjeta video={video} href={href} conEditor className="bg-transparent p-0 shadow-none" />
      {video.editadoUrl ? <p className="flex min-h-11 items-center sm:min-h-0"><EnlaceExterno href={video.editadoUrl}>Ver el video</EnlaceExterno></p> : null}
      <div className="flex gap-2">
        <Button type="button" className={cn(BOTON, "flex-1")} disabled={pendiente} aria-label={`Aprobar: ${video.nombre}`} onClick={() => correr(() => aprobarAccion(video.id), "Video aprobado")}>Aprobar</Button>
        <Button type="button" variant="outline" className={BOTON} aria-label={`Corregir: ${video.nombre}`} onClick={() => setCorrigiendo(true)}>Corregir</Button>
      </div>
      <ErrorDeAccion error={error} />
      {corrigiendo ? <PedirCorreccion piezaId={video.id} onCerrar={() => setCorrigiendo(false)} /> : null}
    </div>
  );
}
