import { PanelDePieza } from "@/components/media/panel-de-pieza";
import { db } from "@/lib/db";
import { cargarPieza } from "@/lib/media/cargar-pieza";
import type { ActorDeMedia } from "@/lib/media/piezas";

/** El panel de `?pieza=` en cualquier pantalla de Media. Si la pieza ya no está, no abre nada. */
export async function PiezaAbierta({ piezaId, actor, hoy, hrefAlCerrar }: { piezaId: string | undefined; actor: ActorDeMedia; hoy: string; hrefAlCerrar: string }) {
  const datos = piezaId ? await cargarPieza(db, { userId: actor.id, rol: actor.rol, piezaId, hoy }) : null;
  return datos ? <PanelDePieza key={datos.pieza.id} {...datos} hoy={hoy} hrefAlCerrar={hrefAlCerrar} /> : null;
}
