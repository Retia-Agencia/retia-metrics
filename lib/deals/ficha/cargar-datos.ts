import type { Session } from "next-auth";
import type { Rol } from "@/lib/auth/roles";
import type { Db } from "@/lib/db/tipos";
import { anexosDelLead } from "@/lib/queries/anexos-del-lead";
import { alertasDelDeal, opcionesDeFicha } from "@/lib/queries/ficha-deal";
import { cargarHechosDeEscaleraDeDeal } from "@/lib/queries/escalera";
import { fichaDeDealVisible } from "@/lib/queries/operacion";
import { devolucionesDeLaFicha } from "./devoluciones-de-ficha";
import { lineasVisiblesDelDeal, skusActivosDelPrograma } from "@/lib/queries/lineas-de-deal";

export async function cargarDatosDeFichaDeDeal(db: Db, entrada: { programId: string; dealId: string; session: Session; rol: Rol }) {
  const resultado = await fichaDeDealVisible(db, entrada.programId, entrada.dealId, entrada.session, entrada.rol);
  if (!resultado) return null;
  const { ficha } = resultado;
  const [opciones, alertas, hechosDeEscalera, lineas, skusActivos, anexos, devoluciones] = await Promise.all([
    opcionesDeFicha(
      db,
      entrada.programId,
      ficha.owner?.id ?? null,
      { enlacesDePago: ficha.enlacesDePago },
    ),
    alertasDelDeal(db, entrada.programId, ficha.dealId),
    cargarHechosDeEscaleraDeDeal(db, { programId: entrada.programId, dealId: ficha.dealId }),
    lineasVisiblesDelDeal(db, ficha.dealId),
    skusActivosDelPrograma(db, entrada.programId),
    anexosDelLead(db, ficha.lead.id),
    devolucionesDeLaFicha(db, ficha.dealId),
  ]);
  return { resultado, opciones, alertas, hechosDeEscalera, lineas, skusActivos, anexos, devoluciones };
}
