import { fecha, num } from "@/lib/format";
import type { CapacidadVista } from "@/lib/media/tipos-de-edicion";

/** De lunes a domingo; el número es el de `diaDeLaSemana` (0 es domingo). */
export const DIAS = [
  { valor: 1, corto: "lun" },
  { valor: 2, corto: "mar" },
  { valor: 3, corto: "mié" },
  { valor: 4, corto: "jue" },
  { valor: 5, corto: "vie" },
  { valor: 6, corto: "sáb" },
  { valor: 0, corto: "dom" },
];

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
