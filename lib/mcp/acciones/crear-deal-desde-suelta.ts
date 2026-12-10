import { z } from "zod";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { crearDealDesdeSueltaSinCalendly } from "@/lib/calendly/colgar-llamada";
import { cancelarCitasReemplazadas } from "@/lib/calendly/una-cita-activa";
import type { Db } from "@/lib/db/tipos";
import { estadoParaAccionDeal } from "@/lib/deals/estado-para-accion";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import type { CreadoMcp } from "./creados";
import { ensayar } from "./ensayo";
import { unir } from "./resumen";
import { huellaDeSuelta, ubicarSuelta } from "./suelta-comun";
import type { AccionMcp, AplicacionAccionMcp, ObjetivoAccionMcp } from "./tipos";

const AVISO_CALENDLY = "También cancelará la cita en Calendly, y deshacer no la restaura.";

const argumentos = z.object({
  llamada_id: z.string().uuid("Llamada inválida."),
  nombre: z.string().trim().max(200, "El nombre es demasiado largo.").optional(),
  telefono: z.string().trim().max(80, "El teléfono es demasiado largo.").optional(),
}).strict();

interface Entrada extends ObjetivoAccionMcp {
  id: string;
  nombre?: string;
  telefono?: string;
}

function escribir(
  db: Parameters<typeof crearDealDesdeSueltaSinCalendly>[0],
  actor: Parameters<typeof crearDealDesdeSueltaSinCalendly>[1],
  objetivo: Entrada,
) {
  return crearDealDesdeSueltaSinCalendly(
    db,
    actor,
    { callId: objetivo.id, nombre: objetivo.nombre || undefined, telefono: objetivo.telefono || undefined },
    { origen: "mcp" },
  );
}

export const crearDealDesdeSueltaMcp: AccionMcp<typeof argumentos, { dealId: string; leadId: string; leadCreado: boolean; diferido: AplicacionAccionMcp["diferido"] }> = {
  clave: "crear_deal_desde_suelta",
  titulo: "Crear deal desde una llamada suelta",
  cuandoUsarla: "Cuando una cita de Calendly sin deal es de una persona que aún no está en el CRM: crea la persona con el correo de la cita, abre su deal y cuelga la llamada. Si ya hay un deal, asignar_llamada_suelta.",
  argumentos,
  ejemplo: { llamada_id: "00000000-0000-4000-8000-000000000000", nombre: "Ana Pérez" },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivoAusente: "No existe esa llamada suelta.",
  objetivos: (entrada) => [{ id: entrada.llamada_id, nombre: entrada.nombre, telefono: entrada.telefono }],
  ubicar: (db, objetivo) => ubicarSuelta(db, objetivo.id),
  async revisar(db, actor, objetivo) {
    const antes = await ubicarSuelta(db, objetivo.id);
    const prueba = await ensayar(db, async (tx) => {
      const resultado = await escribir(tx, actor, objetivo as Entrada);
      return { resultado, deal: await estadoParaAccionDeal(tx, resultado.dealId) };
    });
    const tocaCalendly = prueba.ok && prueba.resultado.resultado.citasACancelar.length > 0;
    const datosDeLaPersona = unir([(objetivo as Entrada).nombre && `nombre ${(objetivo as Entrada).nombre}`, (objetivo as Entrada).telefono && `teléfono ${(objetivo as Entrada).telefono}`], ", ");
    return {
      antes: antes?.antes ?? null,
      despues: prueba.ok ? {
        etapa: prueba.resultado.deal?.etapa,
        pendiente: prueba.resultado.deal?.pendiente,
        persona_nueva: prueba.resultado.resultado.leadCreado,
      } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: prueba.ok
          ? `${prueba.resultado.resultado.leadCreado ? "crear la persona y " : "usar la persona que ya existe con ese correo y "}abrir su deal en ${prueba.resultado.deal ? NOMBRE_DE_ETAPA[prueba.resultado.deal.etapa] : "su etapa de entrada"} con esta llamada colgada${datosDeLaPersona ? ` (${datosDeLaPersona})` : ""}`
          : `crear la persona y su deal desde la llamada suelta${datosDeLaPersona ? ` (${datosDeLaPersona})` : ""}`,
        aviso: "No se deshace en un paso; si el resultado quedó mal, corrígelo con corregir resultado.",
      },
      efectoExterno: tocaCalendly,
      ...(tocaCalendly ? { aviso: AVISO_CALENDLY } : {}),
    };
  },
  huella: (db, objetivo, opciones) => huellaDeSuelta(db, objetivo.id, opciones?.bloquear),
  async aplicar(db, actor, objetivo) {
    const resultado = await escribir(db, actor, objetivo as Entrada);
    return {
      dealId: resultado.dealId,
      leadId: resultado.leadId,
      leadCreado: resultado.leadCreado,
      diferido: (dbEfecto: Db) => cancelarCitasReemplazadas(dbEfecto, resultado.citasACancelar, { origen: "mcp" })
        .then((pendiente) => ({ pendiente })),
    };
  },
  creados: (hecho): CreadoMcp[] => [
    { tipo: "deal", id: hecho.dealId },
    ...(hecho.leadCreado ? [{ tipo: "persona" as const, id: hecho.leadId }] : []),
  ],
  seDeshace: false,
  efectoExterno: true,
};
