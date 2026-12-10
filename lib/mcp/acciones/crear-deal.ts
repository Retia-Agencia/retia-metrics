import { z } from "zod";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import { crearDealAMano, dealAbiertoDe, DealYaAbierto, ETAPA_DE_ENTRADA, leadDeLaAlta, type DealCreado, type EntradaDealAMano } from "@/lib/deals/crear-a-mano";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { leerLeadParaAsignarCompra } from "@/lib/pagos/compra-para-accion";
import { ensayar } from "./ensayo";
import { unir } from "./resumen";
import { huellaDeEstado } from "@/lib/db/huella";
import type { CreadoMcp } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";

const argumentos = z.object({
  programa_id: z.string().uuid("Programa inválido."),
  persona: z.discriminatedUnion("tipo", [
    z.object({ tipo: z.literal("existente"), lead_id: z.string().uuid("Lead inválido.") }).strict(),
    z.object({
      tipo: z.literal("nueva"),
      correo: z.string().trim().max(320, "El correo es demasiado largo."),
      nombre: z.string().trim().max(120, "Máximo 120 caracteres.").optional(),
      telefono: z.string().trim().max(40, "Máximo 40 caracteres.").optional(),
    }).strict(),
  ]).describe("existente: una persona que ya está en el programa (lead_id). nueva: se da de alta por correo; si el correo ya existe se usa esa persona."),
}).strict();

interface Entrada extends ObjetivoAccionMcp {
  id: string;
  persona: z.output<typeof argumentos>["persona"];
}

function entradaDe(objetivo: Entrada): EntradaDealAMano {
  return {
    programId: objetivo.id,
    lead: objetivo.persona.tipo === "existente"
      ? { tipo: "existente", leadId: objetivo.persona.lead_id }
      : { tipo: "nuevo", correo: objetivo.persona.correo, nombre: objetivo.persona.nombre || undefined, telefono: objetivo.persona.telefono || undefined },
  };
}

export const crearDealMcp: AccionMcp<typeof argumentos, DealCreado> = {
  clave: "crear_deal",
  titulo: "Crear deal",
  cuandoUsarla: "Cuando hay que abrir a mano un deal en En gestión para una persona del programa (la elegida por su lead_id, o una nueva por correo; si el correo ya existe se usa esa persona, sin duplicarla). Si la persona ya tiene un deal abierto, la vista previa dice cuál y no se crea otro.",
  argumentos,
  ejemplo: {
    programa_id: "00000000-0000-4000-8000-000000000000",
    persona: { tipo: "nueva", correo: "ana@ejemplo.com", nombre: "Ana Pérez" },
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, persona: entrada.persona }],
  async ubicar(db, objetivo) {
    const programa = await leerProgramaParaAccion(db, objetivo.id);
    return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
  },
  async revisar(db, actor, base) {
    const objetivo = base as Entrada;
    const leadId = await leadDeLaAlta(db, objetivo.id, entradaDe(objetivo).lead);
    const personaPedida = objetivo.persona;
    const existente = personaPedida.tipo === "existente" ? await leerLeadParaAsignarCompra(db, objetivo.id, personaPedida.lead_id) : null;
    const persona = personaPedida.tipo === "existente"
      ? existente?.nombre ?? existente?.correo ?? "la persona elegida"
      : unir([personaPedida.nombre, personaPedida.correo, personaPedida.telefono && `tel. ${personaPedida.telefono}`], ", ");
    const dealAbierto = leadId ? await dealAbiertoDe(db, leadId, objetivo.id) : null;
    const prueba = await ensayar(db, async (tx) => {
      try {
        return { dealYaAbierto: null, creado: await crearDealAMano(tx, actor, entradaDe(objetivo), { origen: "mcp" }) };
      } catch (error) {
        if (error instanceof DealYaAbierto) return { dealYaAbierto: error.dealId, creado: null };
        throw error;
      }
    });
    const dealYaAbierto = prueba.ok ? prueba.resultado.dealYaAbierto : null;
    const creado = prueba.ok ? prueba.resultado.creado : null;
    return {
      antes: { persona_existente: leadId !== null, deal_abierto_id: dealAbierto },
      despues: creado ? { etapa: ETAPA_DE_ENTRADA, persona_nueva: creado.leadCreado } : null,
      sePuedeAplicar: prueba.ok && creado !== null,
      razon: !prueba.ok
        ? prueba.razon
        : dealYaAbierto
          ? "Esta persona ya tiene un deal abierto en el programa: trabaja ese."
          : null,
      detalle: {
        resumen: creado
          ? `${creado.leadCreado ? "crear la persona y " : ""}abrir un deal en ${NOMBRE_DE_ETAPA[ETAPA_DE_ENTRADA]} para ${persona}, con quien confirma como dueño`
          : `abrir un deal a mano para ${persona}`,
        ...(dealYaAbierto ? { deal_existente_id: dealYaAbierto } : {}),
      },
    };
  },
  async huella(db, objetivo) {
    const leadId = await leadDeLaAlta(db, objetivo.id, entradaDe(objetivo as Entrada).lead);
    return huellaDeEstado({ lead: leadId, dealAbierto: leadId ? await dealAbiertoDe(db, leadId, objetivo.id) : null });
  },
  aplicar: (db, actor, objetivo) => crearDealAMano(db, actor, entradaDe(objetivo as Entrada), { origen: "mcp" }),
  creados: (creado): CreadoMcp[] => [
    { tipo: "deal", id: creado.dealId },
    ...(creado.leadCreado ? [{ tipo: "persona" as const, id: creado.leadId }] : []),
  ],
  seDeshace: false,
  efectoExterno: false,
};
