"use client";

import { marcarPublicadaAccion } from "@/app/(app)/media/acciones";
import { Button } from "@/components/ui/button";
import { fechaCorta, num } from "@/lib/format";
import type { GrupoDeParrilla } from "@/lib/media/parrilla";
import { copiar, useAccionDeMedia } from "./dialogo-de-media";

function FilaDeParrilla({ pieza }: { pieza: GrupoDeParrilla["hoy"][number] }) {
  const { pendiente, correr } = useAccionDeMedia();
  const { link } = pieza;
  return (
    <li className="space-y-2 py-3 text-sm [overflow-wrap:anywhere]">
      <div>
        <p className="font-medium">{pieza.nombre}</p>
        <p className="text-muted-foreground">{pieza.red ?? "Sin red"} · {pieza.tipo}{pieza.fecha && ` · ${fechaCorta(pieza.fecha)}`}</p>
      </div>
      {pieza.cta && <p>{pieza.cta}</p>}
      {!link.ok && <p className="text-muted-foreground">{link.motivo}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button className="min-h-11" variant="outline" disabled={!link.ok} onClick={() => link.ok && copiar(link.url)}>Copiar link</Button>
        <Button className="min-h-11" disabled={pendiente} onClick={() => correr(() => marcarPublicadaAccion(pieza.id), "Marcada como publicada")}>
          Ya publiqué
        </Button>
      </div>
    </li>
  );
}

export function Parrilla({ grupos }: { grupos: GrupoDeParrilla[] }) {
  return (
    <div className="space-y-6">
      {(["atrasadas", "hoy"] as const).map((turno) => {
        const conPiezas = grupos.filter((g) => g[turno].length);
        if (!conPiezas.length) return null;
        return (
          <section key={turno} className="space-y-3">
            <h2 className={turno === "atrasadas" ? "font-semibold text-destructive" : "font-semibold"}>
              {turno === "atrasadas" ? "Vencidas sin publicar" : "Para publicar hoy"}
            </h2>
            {conPiezas.map((g) => (
              <div key={g.id} className="rounded-lg border px-4 pt-3">
                <h3 className="font-medium [overflow-wrap:anywhere]">{g.nombre}</h3>
                <ul className="divide-y">{g[turno].map((p) => <FilaDeParrilla key={p.id} pieza={p} />)}</ul>
              </div>
            ))}
          </section>
        );
      })}
      {!grupos.some((g) => g.atrasadas.length || g.hoy.length) && (
        <p className="rounded-lg border border-dashed p-4 text-sm">No hay piezas pendientes para hoy ni publicaciones vencidas.</p>
      )}
      {grupos.length > 0 && (
        <section>
          <h2 className="font-semibold">Cumplimiento del mes</h2>
          <dl className="divide-y text-sm">
            {grupos.map((g) => (
              <div key={g.id} className="flex justify-between gap-3 py-3">
                <dt className="[overflow-wrap:anywhere]">{g.nombre}</dt>
                <dd className="shrink-0 tabular-nums">{g.total ? `${num(g.publicadas)} de ${num(g.total)} publicadas` : "Sin datos"}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
