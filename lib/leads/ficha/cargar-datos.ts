import { abreArchivosDelLead, type Rol } from "@/lib/auth/roles";
import { idsDeProgramasVisibles } from "@/lib/auth/alcance";
import type { Db } from "@/lib/db/tipos";
import { abonosDelLead } from "@/lib/queries/abonos-del-lead";
import { anexosDelLead } from "@/lib/queries/anexos-del-lead";
import { fichaDeLeadParaActor, sinComprobanteSiNoLoAbre } from "@/lib/queries/operacion";
import { puedeCorregirElLead, puedeEscribirEnElLead } from "@/lib/leads/escribir-en-la-persona";
import { otrosProgramasDelCorreo } from "@/lib/queries/otros-programas-del-correo";

export async function cargarDatosDeFichaDeLead(db: Db, entrada: { programId: string; leadId: string; userId: string; rol: Rol; operaComoCloser: boolean }) {
  const resultado = await fichaDeLeadParaActor(db, entrada.programId, entrada.leadId, { userId: entrada.userId, rol: entrada.rol, operaComoCloser: entrada.operaComoCloser });
  if (!resultado) return null;
  const [otros, visibles, abonosDeTodos, anexos] = await Promise.all([
    otrosProgramasDelCorreo(db, resultado.ficha.email, entrada.programId),
    idsDeProgramasVisibles(entrada.userId, entrada.rol, db),
    abonosDelLead(db, entrada.programId, resultado.ficha.id),
    abreArchivosDelLead(entrada.rol) ? anexosDelLead(db, resultado.ficha.id) : null,
  ]);
  // Proyección de la capacidad `escribeEnLaPersona` sin consultas nuevas: los dueños salen de los deals que la ficha
  // ya leyó y el alcance de `visibles` (para el customer success, su membresía). La reja real es `fijarCedula`.
  const actor = { userId: entrada.userId, rol: entrada.rol, operaComoCloser: entrada.operaComoCloser };
  const puedeEscribir = puedeEscribirEnElLead(
    actor,
    resultado.duenosVigentes,
    visibles.has(entrada.programId),
  );
  const puedeCorregir = puedeCorregirElLead(actor, resultado.duenosVigentes);
  const abonos = sinComprobanteSiNoLoAbre(abonosDeTodos.filter((abono) => !resultado.dealsAjenos.has(abono.dealId)), entrada.rol);
  return { resultado, otros, visibles, abonos, anexos, puedeEscribir, puedeCorregir, dealsQueAbre: resultado.dealsQueAbre, dealsDeOtros: resultado.dealsDeOtros };
}
