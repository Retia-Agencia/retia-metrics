import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { num } from "@/lib/format";
import { hrefDeMiCola } from "@/lib/media/pestanas";
import type { MiColaVista, RenglonDeMiCola } from "@/lib/media/tipos-de-edicion";
import { Persona } from "./persona";
import { Bloque, Vacio } from "./piezas-para-editar";
import { TarjetaDeVideo } from "./tarjeta-de-video";
import { PanelDeMiVideo, VideoDeAhora } from "./video-por-editar";

/** La pantalla del editor (tickets 580 y 588): un video a la vez; lo que sigue y lo entregado, en una línea. */
export function MiCola({ cola: { ahora, hoy, despues, entregados, abierto } }: { cola: MiColaVista }) {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {ahora ? <VideoDeAhora key={ahora.id} video={ahora} /> : <Vacio>Cuando media te envíe un video, aparece aquí.</Vacio>}
      <div className="grid items-start gap-6 md:grid-cols-2">
        {hoy.length + despues.length > 0 ? (
          <Bloque titulo="Sigue">
            <Lista titulo="Hoy" videos={hoy} />
            <Lista titulo="Después" videos={despues} />
          </Bloque>
        ) : null}
        {entregados.length > 0 ? (
          <Bloque titulo="Entregados">
            <Lista videos={entregados} distintivoDe={({ paso }) => (paso === "aprobado" ? <Badge variant="exito">Aprobado</Badge> : <Badge variant="neutro">En revisión</Badge>)} />
          </Bloque>
        ) : null}
      </div>
      {abierto ? <PanelDeMiVideo key={abierto.id} video={abierto} hrefAlCerrar={hrefDeMiCola()} /> : null}
    </div>
  );
}

/** Los que se ven sin desplegar: la pantalla no crece con la cola. */
const A_LA_VISTA = 5;

const porCorregir = ({ porCorregir }: RenglonDeMiCola) => (porCorregir ? <Badge variant="alerta">Corregir</Badge> : undefined);

function Lista<V extends RenglonDeMiCola>({ titulo, videos, distintivoDe = porCorregir }: { titulo?: string; videos: V[]; distintivoDe?: (video: V) => ReactNode }) {
  if (videos.length === 0) return null;
  const renglones = (algunos: V[]) => (
    <ul className="space-y-2">
      {algunos.map((video) => (
        <li key={video.id}>
          <TarjetaDeVideo tamano="fila" titulo={video.nombre} texto={video.inicio} href={hrefDeMiCola(video.id)} pie={<Persona nombre={video.creador} />} distintivo={distintivoDe(video)} />
        </li>
      ))}
    </ul>
  );
  const resto = videos.slice(A_LA_VISTA);
  return (
    <div className="space-y-2">
      {titulo ? <h3 className="text-sm font-medium text-muted-foreground">{titulo}</h3> : null}
      {renglones(videos.slice(0, A_LA_VISTA))}
      {resto.length > 0 ? (
        <details className="space-y-2">
          <summary className="flex min-h-11 cursor-pointer items-center rounded-lg text-sm text-marca-texto outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-9">Ver {num(resto.length)} más</summary>
          {renglones(resto)}
        </details>
      ) : null}
    </div>
  );
}
