import type { Db } from "@/lib/db/tipos";
import { filtrosDeLeads } from "@/lib/queries/filtros-de-leads";
import { ocultarEnlace } from "@/lib/queries/ficha-lead";
import { leadsDelPrograma, posiblesDuplicadosDelPrograma, preguntasDisponiblesDelPrograma, respuestasDelUltimoEnvio } from "@/lib/queries/leads";

type Busqueda = Record<string, string | string[] | undefined>;

export async function cargarDatosDeLeads(db: Db, entrada: { programId: string; busqueda: Busqueda; pagina: number; paginaDuplicados: number; duenoUserId?: string; /** La vista básica del lead no ve los enlaces que llegaron como respuesta, igual que en la ficha. */ ocultarEnlaces?: boolean; sinCedula?: boolean }) {
  const { filtro, filtroDeFecha } = filtrosDeLeads(entrada.busqueda, entrada.pagina);
  const [{ total, filas }, duplicados, preguntasFormulario] = await Promise.all([
    leadsDelPrograma(db, entrada.programId, { ...filtro, sinCedula: entrada.sinCedula }),
    posiblesDuplicadosDelPrograma(db, entrada.programId, { duenoUserId: entrada.duenoUserId, pagina: entrada.paginaDuplicados }),
    preguntasDisponiblesDelPrograma(db, entrada.programId),
  ]);
  const respuestas = await respuestasDelUltimoEnvio(db, entrada.programId, filas.map((fila) => fila.id));
  const respuestasPorLead = Object.fromEntries([...respuestas].map(([leadId, porPregunta]) => [
    leadId,
    entrada.ocultarEnlaces ? Object.fromEntries(Object.entries(porPregunta).map(([pregunta, texto]) => [pregunta, ocultarEnlace(texto)])) : porPregunta,
  ]));
  return { filtro, filtroDeFecha, total, filas, duplicados, preguntasFormulario, respuestasPorLead };
}
