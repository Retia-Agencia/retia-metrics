import { Minus, Plus } from "lucide-react";
import { Enlace } from "@/components/enlace";
import { Button } from "@/components/ui/button";
import { num, pct } from "@/lib/format";
import { capacidadesVigentes } from "@/lib/media/capacidad-de-edicion";
import type { CreadorConParrilla, TipoVista } from "@/lib/media/cargar-normas";
import { hrefDeAjustes } from "@/lib/media/pestanas";
import { cuantosPorTipo, moverReparto, type Semana } from "@/lib/media/semana";
import { cn } from "@/lib/utils";
import { tinteDeTipo } from "./tinte-de-tipo";

const videos = (n: number) => `${num(n)} ${n === 1 ? "video" : "videos"}`;

/** Cuántos videos hay que editar para esa semana. Lo que se diseña o sube el creador no le pide nada a los editores. */
function porEditar(semana: Semana, tipos: TipoVista[]): number {
  const cuenta = cuantosPorTipo(semana);
  return tipos.filter((tipo) => tipo.clase === "se_edita").reduce((suma, tipo) => suma + (cuenta.get(tipo.id) ?? 0), 0);
}

/** Lo que la semana pide contra lo que sus editores entregan. */
export function PideContraEdita({ creador, semana, antes, tipos, desde }: { creador: CreadorConParrilla; semana: Semana; antes: Semana; tipos: TipoVista[]; desde: string }) {
  const pide = porEditar(semana, tipos);
  const pedia = porEditar(antes, tipos);
  const editan = capacidadesVigentes(creador.capacidades, desde).reduce((suma, fila) => suma + fila.videosPorDia * fila.diasQueEdita.length, 0);
  const faltan = pide - editan;
  return (
    <div className={cn("rounded-lg p-3 text-sm", faltan > 0 ? "bg-tono-alerta-suave text-tono-alerta" : "bg-tono-exito-suave text-tono-exito")}>
      <p className="font-medium">Pide {videos(pide)} por semana y sus editores entregan {num(editan)}.</p>
      <p>
        {faltan > 0 ? `Quedarían ${videos(faltan)} sin editar cada semana. ` : "La edición alcanza. "}
        {pide !== pedia ? `Sin este cambio pide ${num(pedia)}. ` : null}
        {faltan > 0 ? (
          <Enlace precarga="al-pasar" href={hrefDeAjustes("editores")} className="rounded-lg underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            Cambiar cuánto se edita
          </Enlace>
        ) : null}
      </p>
    </div>
  );
}

/** Cuántos de cada tipo salen por semana. Subir uno baja otro que produce la misma persona: el total no cambia. */
export function RepartoDeSemana({ semana, tipos, alCambiar }: { semana: Semana; tipos: TipoVista[]; alCambiar: (semana: Semana) => void }) {
  const cuenta = cuantosPorTipo(semana);
  const total = [...cuenta.values()].reduce((suma, n) => suma + n, 0);
  if (total === 0) return null;
  const filas = tipos
    .map((tipo) => {
      const losOtros = tipos.filter((otro) => otro.activo && otro.clase === tipo.clase).map((otro) => otro.id);
      return {
        tipo,
        cuantos: cuenta.get(tipo.id) ?? 0,
        menos: moverReparto(semana, tipo.id, -1, losOtros),
        mas: tipo.activo ? moverReparto(semana, tipo.id, 1, losOtros) : null,
      };
    })
    .filter((fila) => fila.cuantos > 0 || fila.mas);

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">Cuántos de cada tipo por semana</h3>
      <div aria-hidden className="flex h-3 gap-0.5 overflow-hidden rounded-full">
        {filas.filter((f) => f.cuantos > 0).map(({ tipo, cuantos }) => (
          <span key={tipo.id} className={cn(tinteDeTipo(tipos, tipo.id), "bg-current")} style={{ flexGrow: cuantos }} />
        ))}
      </div>
      <ul className="divide-y">
        {filas.map(({ tipo, cuantos, menos, mas }) => (
          <li key={tipo.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
            <span className="min-w-0 break-words">
              {tipo.nombre} <span className="text-muted-foreground">{pct(cuantos / total, 0)}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <Button type="button" variant="outline" className="size-11 sm:size-8" aria-label={`Un ${tipo.nombre} menos por semana`} disabled={!menos} onClick={() => menos && alCambiar(menos)}>
                <Minus aria-hidden />
              </Button>
              <span className="cifra w-8 text-center font-medium">{num(cuantos)}</span>
              <Button type="button" variant="outline" className="size-11 sm:size-8" aria-label={`Un ${tipo.nombre} más por semana`} disabled={!mas} onClick={() => mas && alCambiar(mas)}>
                <Plus aria-hidden />
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">Subir uno baja otro: el total de la semana no cambia. Para publicar más, llena una casilla libre o agrega un espacio.</p>
    </div>
  );
}
