import { z } from "zod";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import { dealAbiertoDe } from "@/lib/deals/deal-abierto";
import { crearDealAMano, DealYaAbierto, ETAPA_DE_ENTRADA, leadDeLaAlta, parecidosDeLaAlta, type ActorDeAlta, type DealCreado, type EntradaDealAMano } from "@/lib/deals/crear-a-mano";
import type { Db } from "@/lib/db/tipos";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import { avisoParaVistaPrevia } from "@/lib/leads/parecidos";
import { leerLeadParaAsignarCompra } from "@/lib/pagos/compra-para-accion";
import { ensayar } from "./ensayo";
import { unir } from "./resumen";
import { huellaDeEstado } from "@/lib/db/huella";
import { programaDelPedido } from "./programa-del-pedido";
import type { CreadoMcp } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { SIN_LOTE_POR_PROGRAMA, llaveDelObjetivo } from "./tipos";

const argumentos = z.object({
  programa_id: programaDelPedido,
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

/** El sí a la vista previa confirma los parecidos que mostró; la huella ya garantizó que siguen siendo esos. */
async function escribir(db: Db, actor: ActorDeAlta, objetivo: Entrada): Promise<DealCreado> {
  const entrada = entradaDe(objetivo);
  const parecidos = await parecidosDeLaAlta(db, entrada.programId, entrada.lead);
  return crearDealAMano(db, actor, { ...entrada, parecidosVistos: parecidos.map((parecido) => parecido.leadId) }, { origen: "mcp" });
}

export const crearDealMcp: AccionMcp<typeof argumentos, DealCreado> = {
  clave: "crear_deal",
  titulo: "Crear deal",
  cuandoUsarla: "Cuando hay que abrir a mano un deal en En gestión para una persona del programa (la elegida por su lead_id, o una nueva por correo; si el correo ya existe se usa esa persona, sin duplicarla). Si la persona ya tiene un deal abierto, la vista previa dice de quién es y no se crea otro. Si se parece a alguien del programa o ya tuvo un deal, la vista previa lo avisa: muéstraselo completo a la persona antes de su sí.",
  argumentos,
  ejemplo: {
    persona: { tipo: "nueva", correo: "ana@ejemplo.com", nombre: "Ana Pérez" },
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, persona: entrada.persona }],
  async ubicar(db, base) {
    const objetivo = base as Entrada;
    const programa = await leerProgramaParaAccion(db, objetivo.id);
    if (!programa) return null;
    const pedida = objetivo.persona;
    const existente = pedida.tipo === "existente" ? await leerLeadParaAsignarCompra(db, objetivo.id, pedida.lead_id) : null;
    const nombre = pedida.tipo === "existente" ? existente?.nombre ?? existente?.correo : pedida.nombre || pedida.correo;
    return { programId: programa.id, nombre: nombre ?? programa.nombre, antes: null };
  },
  async revisar(db, actor, base) {
    const objetivo = base as Entrada;
    const leadId = await leadDeLaAlta(db, objetivo.id, entradaDe(objetivo).lead);
    const personaPedida = objetivo.persona;
    const existente = personaPedida.tipo === "existente" ? await leerLeadParaAsignarCompra(db, objetivo.id, personaPedida.lead_id) : null;
    const persona = personaPedida.tipo === "existente"
      ? existente?.nombre ?? existente?.correo ?? "la persona elegida"
      : unir([personaPedida.nombre, personaPedida.correo, personaPedida.telefono && `tel. ${personaPedida.telefono}`], ", ");
    const prueba = await ensayar(db, async (tx) => {
      try {
        return { dealYaAbierto: null, creado: await escribir(tx, actor, objetivo) };
      } catch (error) {
        if (error instanceof DealYaAbierto) return { dealYaAbierto: error, creado: null };
        throw error;
      }
    });
    const dealYaAbierto = prueba.ok ? prueba.resultado.dealYaAbierto : null;
    const creado = prueba.ok ? prueba.resultado.creado : null;
    const aviso = avisoParaVistaPrevia(creado?.parecidos ?? []);
    return {
      antes: { persona_existente: leadId !== null, deal_abierto_id: dealYaAbierto?.dealId ?? null },
      despues: creado ? { etapa: ETAPA_DE_ENTRADA, persona_nueva: creado.leadCreado } : null,
      sePuedeAplicar: prueba.ok && creado !== null,
      razon: prueba.ok ? dealYaAbierto?.message ?? null : prueba.razon,
      detalle: {
        resumen: creado
          ? `${creado.leadCreado ? "crear la persona y " : ""}abrir un deal en ${NOMBRE_DE_ETAPA[ETAPA_DE_ENTRADA]} para ${persona}, con quien confirma como dueño`
          : `abrir un deal a mano para ${persona}`,
        ...(dealYaAbierto?.dealId ? { deal_existente_id: dealYaAbierto.dealId } : {}),
        ...(aviso ? { aviso } : {}),
      },
    };
  },
  async huella(db, objetivo) {
    const { lead } = entradaDe(objetivo as Entrada);
    const leadId = await leadDeLaAlta(db, objetivo.id, lead);
    return huellaDeEstado({
      lead: leadId,
      dealAbierto: leadId ? await dealAbiertoDe(db, leadId, objetivo.id) : null,
      parecidos: await parecidosDeLaAlta(db, objetivo.id, lead),
    });
  },
  aplicar: (db, actor, objetivo) => escribir(db, actor, objetivo as Entrada),
  creados: (creado): CreadoMcp[] => [
    { tipo: "deal", id: creado.dealId },
    ...(creado.leadCreado ? [{ tipo: "persona" as const, id: creado.leadId }] : []),
  ],
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_PROGRAMA,
  efectoExterno: false,
};
