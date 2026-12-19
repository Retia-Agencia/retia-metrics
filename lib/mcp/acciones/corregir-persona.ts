import { z } from "zod";
import type { Db } from "@/lib/db/tipos";
import { huellaDeEstado } from "@/lib/db/huella";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { deshacerCorreccionDePersona, type CorreccionDeshecha } from "@/lib/deshacer/persona";
import { corregirPersona, leerPersonaParaAccion as leerPersona, type DatosDeLaPersona, type PersonaCorregida } from "@/lib/leads/corregir-persona";
import { puedeCorregirPersonas } from "@/lib/auth/roles";
import type { SujetoDeAccionMcp } from "@/lib/mcp/herramientas/tipos";
import { sinCreados } from "./creados";
import { ensayar } from "./ensayo";
import { unir } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp, UbicacionDeObjetivoMcp } from "./tipos";
import { EN_LOTE, EN_LOTE_NOMBRANDO_CADA_FILA, llaveDelObjetivo } from "./tipos";

/**
 * Corregir la persona y deshacer esa corrección (ticket 546). Adaptadores de `corregirPersona` y
 * `deshacerCorreccionDePersona` (ADR 0119 punto 5): quién puede sobre ESTA persona lo deciden ellas con
 * `bloquearLeadParaEscribir`, la misma puerta de la ficha. El objetivo es la persona, no un deal: la corrección no toca
 * ningún deal, así que su evento de deshacer es la `operacion_id` que dejó en la bitácora.
 */

const OBJETIVO_AUSENTE = "No existe esa persona.";
const ETIQUETA: Record<keyof DatosDeLaPersona, string> = { nombre: "nombre", correo: "correo", telefono: "teléfono", cedula: "cédula" };

async function ubicarPersona(db: Db, objetivo: ObjetivoAccionMcp): Promise<UbicacionDeObjetivoMcp | null> {
  const persona = await leerPersona(db, objetivo.id);
  return persona
    ? {
      programId: persona.programId,
      personaId: persona.id,
      nombre: persona.nombre ?? persona.correo,
      antes: { nombre: persona.nombre, correo: persona.correo, telefono: persona.telefono, cedula: persona.cedula },
    }
    : null;
}

async function huellaDePersona(db: Db, objetivo: ObjetivoAccionMcp, opciones?: { bloquear?: true }): Promise<string | null> {
  const persona = await leerPersona(db, objetivo.id, opciones?.bloquear);
  return persona ? huellaDeEstado(persona) : null;
}

/** La puerta de lista; la de cada persona (administrador o dueño de un deal vigente) la deciden `corregirPersona` y su deshacer. */
const puedeCorregirEnMcp = (contexto: SujetoDeAccionMcp) =>
  puedeCorregirPersonas({ rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser === true });

const actorEnLaPersona = (actor: ActorDeMovimiento) => ({ userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser });

const argumentosCorregir = z.object({
  persona_id: z.string().uuid("Persona inválida."),
  nombre: z.string().trim().max(120, "Máximo 120 caracteres.").optional(),
  correo: z.string().trim().max(320, "El correo es demasiado largo.").optional(),
  telefono: z.string().trim().max(40, "Máximo 40 caracteres.").optional()
    .describe("Vacío quita el teléfono principal; el anterior queda como contacto de la persona."),
  cedula: z.string().trim().max(60, "La cédula es demasiado larga.").optional().describe("Vacía la borra."),
}).strict().refine(
  (argumentos) => [argumentos.nombre, argumentos.correo, argumentos.telefono, argumentos.cedula].some((valor) => valor !== undefined),
  { message: "Di qué corregir: nombre, correo, teléfono o cédula." },
);

interface ObjetivoCorregir extends ObjetivoAccionMcp {
  nombre?: string;
  correo?: string;
  telefono?: string;
  cedula?: string;
}

const corregir = (db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoCorregir) => corregirPersona(db, actorEnLaPersona(actor), {
  leadId: objetivo.id,
  nombre: objetivo.nombre,
  email: objetivo.correo,
  telefono: objetivo.telefono,
  cedula: objetivo.cedula,
}, { origen: "mcp" });

export const corregirPersonaMcp: AccionMcp<typeof argumentosCorregir, PersonaCorregida> = {
  clave: "corregir_persona",
  titulo: "Corregir persona",
  cuandoUsarla: "Cuando los datos de una persona están mal o quien compró no es quien se registró (su pareja, un familiar): cambia nombre, correo, teléfono y cédula en un paso. El correo y el teléfono nuevos quedan principales y los anteriores se quedan como contactos de la misma persona, así un formulario que llegue con el correo viejo no la duplica. El deal, sus llamadas y su origen no cambian. Si el correo o el teléfono nuevo ya es de otra persona del programa, se rechaza y dice de quién: unir dos personas no se hace aquí.",
  argumentos: argumentosCorregir,
  ejemplo: { persona_id: "00000000-0000-4000-8000-000000000000", correo: "persona@example.com" },
  puede: puedeCorregirEnMcp,
  objetivoAusente: OBJETIVO_AUSENTE,
  objetivos: (entrada) => [{ id: entrada.persona_id, nombre: entrada.nombre, correo: entrada.correo, telefono: entrada.telefono, cedula: entrada.cedula }],
  ubicar: (db, objetivo) => ubicarPersona(db, objetivo),
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoCorregir;
    const prueba = await ensayar(db, (tx) => corregir(tx, actor, objetivo));
    const hecho = prueba.ok ? prueba.resultado : null;
    return {
      antes: hecho ? hecho.antes as unknown as Record<string, unknown> : (await ubicarPersona(db, objetivo))?.antes ?? null,
      despues: hecho ? hecho.despues as unknown as Record<string, unknown> : null,
      sePuedeAplicar: hecho != null,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: hecho
          ? `corregir la persona: ${unir(hecho.campos.map((campo) => `${ETIQUETA[campo]} ${hecho.antes[campo] ?? "vacío"} → ${hecho.despues[campo] ?? "vacío"}`), ", ")}`
          : "corregir la persona",
        // Solo si se aplicará: en una fila rechazada el aviso confunde y se pega a la razón.
        ...(hecho ? { aviso: "El deal, sus llamadas y su origen no cambian: la venta sigue atribuida al anuncio que trajo el registro. El correo y el teléfono anteriores quedan como contactos no principales de la misma persona." } : {}),
      },
    };
  },
  huella: huellaDePersona,
  aplicar: (db, actor, objetivo) => corregir(db, actor, objetivo as ObjetivoCorregir),
  creados: sinCreados,
  eventoDelResultado: (corregida) => corregida.operacionId,
  comoDeshacer: "Para deshacer la corrección, prepara la acción deshacer_correccion_de_persona con persona_id (el objetivo_id de la fila) y su evento_id.",
  seDeshace: true,
  llaveDeRepetido: llaveDelObjetivo("la persona"),
  lote: EN_LOTE,
  efectoExterno: false,
};

const argumentosDeshacer = z.object({
  persona_id: z.string().uuid("Persona inválida."),
  evento_id: z.string().uuid("Evento inválido.").describe("El evento_id que devolvió confirmar_cambio al corregir la persona."),
}).strict();

interface ObjetivoDeshacer extends ObjetivoAccionMcp {
  eventoId: string;
}

const deshacer = (db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoDeshacer) =>
  deshacerCorreccionDePersona(db, actorEnLaPersona(actor), { leadId: objetivo.id, operacionId: objetivo.eventoId }, { origen: "mcp" });

const datosVisibles = (persona: Awaited<ReturnType<typeof leerPersona>>) =>
  persona && { nombre: persona.nombre, correo: persona.correo, telefono: persona.telefono, cedula: persona.cedula };

export const deshacerCorreccionDePersonaMcp: AccionMcp<typeof argumentosDeshacer, CorreccionDeshecha> = {
  clave: "deshacer_correccion_de_persona",
  titulo: "Deshacer corrección de persona",
  cuandoUsarla: "Cuando una corrección de la persona (corregir_persona) quedó mal: devuelve nombre, correo, teléfono, cédula y contactos a como estaban. Si algo de eso cambió después, se rechaza y dice qué y cuándo.",
  argumentos: argumentosDeshacer,
  ejemplo: { persona_id: "00000000-0000-4000-8000-000000000000", evento_id: "00000000-0000-4000-8000-000000000001" },
  puede: puedeCorregirEnMcp,
  objetivoAusente: OBJETIVO_AUSENTE,
  objetivos: (entrada) => [{ id: entrada.persona_id, eventoId: entrada.evento_id }],
  ubicar: (db, objetivo) => ubicarPersona(db, objetivo),
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoDeshacer;
    const antes = datosVisibles(await leerPersona(db, objetivo.id));
    const prueba = await ensayar(db, async (tx) => ({ hecho: await deshacer(tx, actor, objetivo), persona: datosVisibles(await leerPersona(tx, objetivo.id)) }));
    return {
      antes,
      despues: prueba.ok ? prueba.resultado.persona : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: prueba.ok ? `deshacer la corrección de la persona: vuelven ${unir(prueba.resultado.hecho.campos, ", ")}` : "deshacer la corrección de la persona",
      },
    };
  },
  huella: huellaDePersona,
  aplicar: (db, actor, objetivo) => deshacer(db, actor, objetivo as ObjetivoDeshacer),
  creados: sinCreados,
  seDeshace: false,
  comoRevertir: "Vuelve a corregir la persona con corregir_persona.",
  llaveDeRepetido: llaveDelObjetivo("la persona"),
  lote: EN_LOTE_NOMBRANDO_CADA_FILA,
  efectoExterno: false,
};
