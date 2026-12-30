import { Enlace } from "@/components/enlace";
import { diaCercano, num } from "@/lib/format";
import { cuantoTardaElCrudo } from "@/lib/media/llegada-del-crudo";
import { hrefDeAjustes } from "@/lib/media/pestanas";
import type { AlcanceDeGrabacion } from "@/lib/media/tipos-de-grabacion";

/** Hasta qué día hay qué editar con lo de esta grabación, y qué entra en esa cuenta. */
export function AlcanceDeLaGrabacion({ alcance, creador, hoy }: { alcance: AlcanceDeGrabacion; creador: string; hoy: string }) {
  const { videos, sinConfirmar, otros, hasta, hayCapacidad, diasParaElCrudo } = alcance;
  if (!hasta) {
    return (
      <p className="text-sm text-muted-foreground">
        {hayCapacidad ? `Con lo que hoy le editan a ${creador} no sale hasta qué día alcanza. ` : `Falta anotar cuántos videos le editan al día a ${creador}. `}
        <Enlace
          precarga="al-pasar"
          href={hrefDeAjustes("editores")}
          className="rounded-lg text-marca-texto underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Abrir Ajustes
        </Enlace>
      </p>
    );
  }
  return (
    <details className="text-sm">
      <summary className="cursor-pointer rounded-lg font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
        {videos === 1 ? "Este video alcanza" : `Estos ${num(videos)} videos alcanzan`} para editar hasta {diaCercano(hasta, hoy)}{siSeGraban(videos, sinConfirmar)}.
      </summary>
      <p className="max-w-prose pt-1 text-muted-foreground">
        {otros > 0 ? `Cuenta también ${otros === 1 ? "otro video" : `otros ${num(otros)} videos`} de ${creador} que ya ${otros === 1 ? "espera" : "esperan"} edición. ` : ""}
        No suma otras grabaciones sin confirmar.
        {sinConfirmar > 0 ? ` Se cuenta con que el crudo llega ${cuantoTardaElCrudo(diasParaElCrudo)}, u hoy si ese día ya pasó.` : ""}
      </p>
    </details>
  );
}

function siSeGraban(videos: number, sinConfirmar: number): string {
  if (sinConfirmar === 0) return "";
  if (sinConfirmar === videos) return videos === 1 ? ", si queda grabado" : ", si todos quedan grabados";
  return sinConfirmar === 1 ? ", si queda grabado el que falta por confirmar" : `, si quedan grabados los ${num(sinConfirmar)} que faltan por confirmar`;
}
