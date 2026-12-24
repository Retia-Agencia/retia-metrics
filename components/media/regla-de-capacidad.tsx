import { fecha, num } from "@/lib/format";
import { DIAS } from "@/lib/media/semana";
import type { CapacidadVista } from "@/lib/media/tipos-de-edicion";

type Regla = Pick<NonNullable<CapacidadVista["hoy"]>, "videosPorDia" | "diasQueEdita">;

function textoDeRegla(regla: Regla, creador: string): string {
  if (regla.videosPorDia === 0) return `Ya no edita para ${creador}`;
  const dias = DIAS.filter((d) => regla.diasQueEdita.includes(d.valor)).map((d) => d.corto).join(", ");
  return `${num(regla.videosPorDia)} ${regla.videosPorDia === 1 ? "video" : "videos"} al día: ${dias}`;
}

/** Lo que una persona edita hoy para un creador y los cambios que vienen. */
export function ReglaDeCapacidad({ capacidad: c }: { capacidad: CapacidadVista }) {
  return (
    <>
      <p className="text-sm">{c.hoy ? `${textoDeRegla(c.hoy, c.creador)} (desde el ${fecha(c.hoy.rigeDesde)})` : "Todavía no empieza"}</p>
      {c.cambios.map((cambio) => (
        <p key={cambio.rigeDesde} className="text-xs text-muted-foreground">
          Desde el {fecha(cambio.rigeDesde)}. {textoDeRegla(cambio, c.creador)}
        </p>
      ))}
    </>
  );
}
