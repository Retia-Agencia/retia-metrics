import { Enlace } from "@/components/enlace";
import { diaDeLaSemana } from "@/lib/dias-habiles";
import { fechaCorta, num } from "@/lib/format";
import type { EstadoDeEspacio } from "@/lib/media/agenda-de-creador";
import { hrefDeParrilla, type PedidoDeParrilla } from "@/lib/media/pestanas";
import { DIAS, diaDe } from "@/lib/media/semana";
import type { MesVista } from "@/lib/media/tipos-de-parrilla";
import { cn } from "@/lib/utils";
import { ESTADOS_DE_ESPACIO } from "./estado-de-espacio";
import { Bloque } from "./piezas-para-editar";

/** El mes de la parrilla (ticket 326): cada día con un cuadro por espacio, una línea por creador. Tocar un día abre su semana. */
export function MesDeParrilla({ dias, creadores, hoy, filtro }: Pick<MesVista, "dias" | "creadores"> & { hoy: string; filtro: PedidoDeParrilla }) {
  // La semana empieza el lunes.
  const antes = (diaDeLaSemana(dias[0].dia) + 6) % 7;
  return (
    <div className="space-y-2">
      <div aria-hidden className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {DIAS.map(({ valor, corto }) => <span key={valor}>{corto}</span>)}
      </div>
      <ol className="grid grid-cols-7 gap-1">
        {dias.map(({ dia, estados }, i) => (
          <li key={dia} style={i === 0 ? { gridColumnStart: antes + 1 } : undefined}>
            <Enlace
              precarga="al-pasar"
              href={hrefDeParrilla("semana", { ...filtro, semana: dia })}
              aria-label={`${diaDe(dia).largo} ${fechaCorta(dia)}: ${resumen(estados.flat())}`}
              aria-current={dia === hoy ? "date" : undefined}
              className={cn("block h-full min-h-16 space-y-1 rounded-lg border p-1 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-2", dia === hoy && "border-primary")}
            >
              <span className={cn("block text-xs tabular-nums", dia === hoy ? "font-semibold" : "text-muted-foreground")}>{Number(dia.slice(8))}</span>
              {estados.map((delCreador, j) => delCreador.length > 0 ? (
                <span key={creadores[j].id} title={`${creadores[j].nombre}: ${resumen(delCreador)}`} className="flex flex-wrap gap-0.5">
                  {delCreador.map((estado, k) => <span key={k} className={cn("size-2 rounded-xs", ESTADOS_DE_ESPACIO[estado].barra)} />)}
                </span>
              ) : null)}
            </Enlace>
          </li>
        ))}
      </ol>
    </div>
  );
}

function resumen(estados: EstadoDeEspacio[]): string {
  if (estados.length === 0) return "sin espacios";
  const cuantos = Map.groupBy(estados, (estado) => ESTADOS_DE_ESPACIO[estado].texto.toLowerCase());
  return [...cuantos].map(([texto, suyos]) => `${suyos.length} ${texto}`).join(", ");
}

/** El cierre del mes: lo publicado contra los espacios que pedía la parrilla. */
export function CierreDelMes({ cierre, mes }: Pick<MesVista, "cierre" | "mes">) {
  return (
    <Bloque titulo="Cierre del mes">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            <th scope="col" className="py-1 pr-2 font-medium">Creador</th>
            <th scope="col" className="py-1 pr-2 text-right font-medium">Publicadas</th>
            <th scope="col" className="py-1 pr-2 text-right font-medium">Espacios</th>
            <th scope="col" className="py-1 text-right font-medium">No salieron</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {cierre.map(({ creadorId, creador, publicadas, espacios, noSalieron }) => (
            <tr key={creadorId}>
              <th scope="row" className="py-2 pr-2 text-left font-medium break-words">{creador}</th>
              <td className="py-2 pr-2 text-right tabular-nums">
                <Enlace
                  precarga="al-pasar"
                  href={`/media?${new URLSearchParams({ creador: creadorId, mes, estado: "publicado" })}`}
                  aria-label={`${num(publicadas)} publicadas de ${creador}: verlas en el Tablero`}
                  className="text-marca-texto underline underline-offset-4"
                >
                  {num(publicadas)}
                </Enlace>
              </td>
              <td className="py-2 pr-2 text-right tabular-nums">{num(espacios)}</td>
              <td className="py-2 text-right tabular-nums">{num(noSalieron)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="pt-2 text-xs text-muted-foreground">
        «Publicadas» son todas las del mes, tengan espacio o no. «Espacios» son los del mes completo que pide la parrilla, sin los que sube el creador. «No salieron» son los espacios que ya pasaron sin nada publicado.
      </p>
    </Bloque>
  );
}
