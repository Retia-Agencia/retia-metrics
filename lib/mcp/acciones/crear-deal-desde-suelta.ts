import { z } from "zod";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { crearDealDesdeSueltaSinCalendly, personaDeLaSuelta } from "@/lib/calendly/colgar-llamada";
import { leerSueltaParaAccion } from "@/lib/calendly/suelta-para-accion";
import { cancelarCitasReemplazadas } from "@/lib/calendly/una-cita-activa";
import { huellaDeEstado } from "@/lib/db/huella";
import type { Db } from "@/lib/db/tipos";
import { parecidosDeLaAlta } from "@/lib/deals/crear-a-mano";
import { estadoParaAccionDeal } from "@/lib/deals/estado-para-accion";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { avisoParaVistaPrevia, type Parecido } from "@/lib/leads/parecidos";
import type { CreadoMcp } from "./creados";
import { ensayar } from "./ensayo";
import { unir } from "./resumen";
import { duenoYSkusDelDeal, huellaDeSuelta, ubicarSuelta } from "./suelta-comun";
import type { AccionMcp, AplicacionAccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, llaveDelObjetivo } from "./tipos";

const AVISO_CALENDLY = "También cancelará la cita en Calendly, y deshacer no la restaura.";

const argumentos = z.object({
  llamada_id: z.string().uuid("Llamada inválida."),
  nombre: z.string().trim().max(200, "El nombre es demasiado largo.").optional(),
  telefono: z.string().trim().max(80, "El teléfono es demasiado largo.").optional(),
  correo: z.string().trim().max(320, "El correo es demasiado largo.").optional()
    .describe("Solo para una cita de Fluxi que llegó sin correo: el que dio la persona, nunca uno supuesto."),
}).strict();

interface Entrada extends ObjetivoAccionMcp {
  id: string;
  nombre?: string;
  telefono?: string;
  correo?: string;
}

async function parecidosDe(db: Db, objetivo: Entrada): Promise<Parecido[]> {
  const llamada = await leerSueltaParaAccion(db, objetivo.id);
  if (!llamada) return [];
  const { correo, nombre, telefono } = personaDeLaSuelta(llamada, objetivo);
  return correo ? parecidosDeLaAlta(db, llamada.programId, { tipo: "nuevo", correo, nombre, telefono }) : [];
}

/** El sí a la vista previa confirma los parecidos que mostró; la huella ya garantizó que siguen siendo esos. */
async function escribir(
  db: Parameters<typeof crearDealDesdeSueltaSinCalendly>[0],
  actor: Parameters<typeof crearDealDesdeSueltaSinCalendly>[1],
  objetivo: Entrada,
) {
  const parecidos = await parecidosDe(db, objetivo);
  return crearDealDesdeSueltaSinCalendly(
    db,
    actor,
    {
      callId: objetivo.id, nombre: objetivo.nombre || undefined, telefono: objetivo.telefono || undefined, correo: objetivo.correo || undefined,
      parecidosVistos: parecidos.map((parecido) => parecido.leadId),
    },
    { origen: "mcp" },
  );
}

export const crearDealDesdeSueltaMcp: AccionMcp<typeof argumentos, { dealId: string; leadId: string; leadCreado: boolean; diferido: AplicacionAccionMcp["diferido"] }> = {
  clave: "crear_deal_desde_suelta",
  titulo: "Crear deal desde una llamada suelta",
  cuandoUsarla: "Cuando una cita de Calendly o de Fluxi sin deal es de una persona que aún no está en el CRM: crea la persona con el correo de la cita (si una de Fluxi llegó sin correo, pídeselo a quien te habla), abre su deal y cuelga la llamada. Si ya hay un deal, asignar_llamada_suelta. Si se parece a alguien del programa o ya tuvo un deal, la vista previa lo avisa: muéstraselo completo a la persona antes de su sí.",
  argumentos,
  ejemplo: { llamada_id: "00000000-0000-4000-8000-000000000000", nombre: "Ana Pérez" },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivoAusente: "No existe esa llamada suelta.",
  objetivos: (entrada) => [{ id: entrada.llamada_id, nombre: entrada.nombre, telefono: entrada.telefono, correo: entrada.correo }],
  ubicar: (db, objetivo) => ubicarSuelta(db, objetivo.id),
  async revisar(db, actor, objetivo) {
    const antes = await ubicarSuelta(db, objetivo.id);
    const prueba = await ensayar(db, async (tx) => {
      const resultado = await escribir(tx, actor, objetivo as Entrada);
      return { resultado, deal: await estadoParaAccionDeal(tx, resultado.dealId), vende: await duenoYSkusDelDeal(tx, resultado.dealId) };
    });
    const tocaCalendly = prueba.ok && prueba.resultado.resultado.citasACancelar.length > 0;
    const datosDeLaPersona = unir([(objetivo as Entrada).nombre && `nombre ${(objetivo as Entrada).nombre}`, (objetivo as Entrada).telefono && `teléfono ${(objetivo as Entrada).telefono}`, (objetivo as Entrada).correo && `correo ${(objetivo as Entrada).correo}`], ", ");
    return {
      antes: antes?.antes ?? null,
      despues: prueba.ok ? {
        etapa: prueba.resultado.deal?.etapa,
        pendiente: prueba.resultado.deal?.pendiente,
        persona_nueva: prueba.resultado.resultado.leadCreado,
        ...prueba.resultado.vende,
      } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: prueba.ok
          ? unir([
              `${prueba.resultado.resultado.leadCreado ? "crear la persona y " : "usar la persona que ya existe con ese correo y "}abrir su deal en ${prueba.resultado.deal ? NOMBRE_DE_ETAPA[prueba.resultado.deal.etapa] : "su etapa de entrada"} con esta llamada colgada${datosDeLaPersona ? ` (${datosDeLaPersona})` : ""}`,
              `dueño: ${prueba.resultado.vende.dueno}`,
              `SKU: ${prueba.resultado.vende.skus}`,
            ])
          : `crear la persona y su deal desde la llamada suelta${datosDeLaPersona ? ` (${datosDeLaPersona})` : ""}`,
        aviso: unir([
          avisoParaVistaPrevia(prueba.ok ? prueba.resultado.resultado.parecidos : []),
          "No se deshace en un paso; si quedó mal, en la ficha del deal se deshace la asignación de la llamada, que vuelve a quedar suelta, y después se anula el deal.",
        ], " "),
      },
      efectoExterno: tocaCalendly,
      ...(tocaCalendly ? { aviso: AVISO_CALENDLY } : {}),
    };
  },
  async huella(db, objetivo, opciones) {
    const suelta = await huellaDeSuelta(db, objetivo.id, opciones?.bloquear);
    return suelta && huellaDeEstado({ suelta, parecidos: await parecidosDe(db, objetivo as Entrada) });
  },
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
  llaveDeRepetido: llaveDelObjetivo("la llamada"),
  lote: EN_LOTE,
  efectoExterno: true,
  queHaceAfuera: "Después de guardar, cancela en Calendly las citas que esta llamada reemplaza; deshacer no las restaura.",
};
