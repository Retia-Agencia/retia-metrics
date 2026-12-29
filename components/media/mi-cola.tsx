import type { MiColaVista, PiezaParaEditar } from "@/lib/media/tipos-de-edicion";
import { Bloque, FormularioDeEntrega, GuionYCrudo, Vacio } from "./piezas-para-editar";

/** La cola del editor (ticket 580): lo de hoy, lo que puede adelantar y lo que espera revisión. */
export function MiCola({ cola }: { cola: MiColaVista }) {
  const sinPendientes = cola.tocanHoy.length === 0 && cola.siguen.length === 0;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {cola.tocanHoy.length > 0 ? (
        <Bloque titulo="Para hoy">
          <Videos piezas={cola.tocanHoy} />
        </Bloque>
      ) : null}
      {sinPendientes ? <Vacio>No tienes videos pendientes. Cuando media te envíe uno, aparece aquí.</Vacio> : null}
      {cola.siguen.length > 0 ? (
        <Bloque titulo="Lo que sigue" descripcion="Puedes adelantar.">
          <Videos piezas={cola.siguen} />
        </Bloque>
      ) : null}
      {cola.enRevision.length > 0 ? (
        <Bloque titulo="En revisión" descripcion="Ya los entregaste. Mientras media no los apruebe puedes cambiar el link.">
          <Videos piezas={cola.enRevision} enRevision />
        </Bloque>
      ) : null}
    </div>
  );
}

function Videos({ piezas, enRevision = false }: { piezas: PiezaParaEditar[]; enRevision?: boolean }) {
  return (
    <ul className="divide-y">
      {piezas.map((p) => (
        <li key={p.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
          <div>
            <h3 className="font-medium break-words">{p.nombre}</h3>
            <p className="text-sm text-muted-foreground">{p.creador}</p>
          </div>
          {!enRevision && p.editadoUrl ? (
            <p className="rounded-lg bg-tono-alerta-suave p-3 text-sm break-words whitespace-pre-wrap text-tono-alerta">{p.notaDeCorreccion ? `Corregir: ${p.notaDeCorreccion}` : "Volvió para corrección. Los comentarios están en Frame."}</p>
          ) : null}
          <GuionYCrudo pieza={p} />
          <FormularioDeEntrega pieza={p} {...(enRevision ? { boton: "Cambiar link", aviso: "Link guardado" } : {})} />
        </li>
      ))}
    </ul>
  );
}
