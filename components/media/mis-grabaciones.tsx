import { fecha } from "@/lib/format";
import type { MiGrabacion, MisGrabacionesVista } from "@/lib/media/tipos-de-grabacion";
import { CrudosDeGrabacion } from "./crudos-de-grabacion";
import { Bloque, Vacio } from "./piezas-para-editar";

/** La pantalla de audiovisual: qué graba, cuándo y dónde pega la carpeta. */
export function MisGrabaciones({ vista }: { vista: MisGrabacionesVista }) {
  const { faltaCarpeta, proximas, entregadas } = vista;
  if (faltaCarpeta.length + proximas.length + entregadas.length === 0) {
    return <Vacio>No tienes grabaciones. Cuando media te asigne una, aparece aquí.</Vacio>;
  }
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Grupo titulo="Falta la carpeta" descripcion="Ya se grabaron. Pega el link de la carpeta con las cámaras y el audio." grabaciones={faltaCarpeta} />
      <Grupo titulo="Próximas" grabaciones={proximas} />
      <Grupo titulo="Entregadas" descripcion="Si un link quedó mal, corrígelo aquí." grabaciones={entregadas} />
    </div>
  );
}

function Grupo({ titulo, descripcion, grabaciones }: { titulo: string; descripcion?: string; grabaciones: MiGrabacion[] }) {
  if (grabaciones.length === 0) return null;
  return (
    <Bloque titulo={titulo} descripcion={descripcion}>
      <ul className="divide-y">
        {grabaciones.map((grabacion) => (
          <li key={grabacion.id} className="space-y-3 py-4 first:pt-0 last:pb-0">
            <h3 className="font-medium break-words">{grabacion.creador}, {fecha(grabacion.fecha)}</h3>
            <CrudosDeGrabacion grabacionId={grabacion.id} crudos={grabacion.crudos} />
          </li>
        ))}
      </ul>
    </Bloque>
  );
}
