import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { programaEnAlcance } from "@/lib/auth/alcance";
import { abreFichaDeDeal } from "@/lib/auth/alcance-deals";
import { abreOperacion, type Rol } from "@/lib/auth/roles";
import { operaEnPrograma } from "@/lib/auth/operacion";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import {
  buscarParecidos, dealsDeLeads, duenoYEtapa, esquemaParecidosVistos, exigirParecidosVistos, rastroDeParecidos,
  type DealDeLead, type Parecido,
} from "@/lib/leads/parecidos";
import { buscarPersonaPorCorreoDeAlta, crearPersonaManual } from "@/lib/mutations/personas";
import { abrirDeal } from "./mover-etapa";
import type { EtapaDeal } from "./etapas";

/**
 * Crear un deal a mano desde la app (ticket 140, comercial.md §9.1; el "Add deals" de
 * HubSpot).
 *
 * No es un escritor nuevo: el deal lo abre `abrirDeal()` del motor, el MISMO que usa la
 * ingesta, asi que nace con su fila de `deal_etapa_historial`, su rastro en `change_log`
 * y la reja de un deal abierto por lead y programa (ADR 0037). Este modulo solo decide
 * lo que el motor no sabe:
 *
 *  - **El programa es frontera (ADR 0048).** Un programa fuera del alcance de la sesion
 *    responde 404, igual que uno inexistente: un closer que forja la accion con el id del
 *    otro programa no se entera de que existe, y la base no se mueve.
 *  - **Nunca un deal sin lead.** O se elige un lead del programa, o se crea primero con el
 *    alta manual de siempre (`crearPersonaManual`, ticket 026), con su dedup y su reja de
 *    quien puede crear personas.
 *  - **Nace en la etapa de entrada** (`ETAPA_DE_ENTRADA`, En gestión, ADR 0071 punto 6)
 *    con quien lo crea como dueño, como lo decide `abrirDeal`: elegir otra etapa al crear
 *    esta fuera del alcance; lo demas lo mueve el motor.
 *  - **Si el lead ya tiene un deal abierto**, se rechaza con el id de ese deal para que la
 *    pantalla lo enlace (`DealYaAbierto`). La reja es el indice
 *    `deals_uno_abierto_por_lead_y_programa_idx`; la lectura previa solo arma el mensaje,
 *    y si dos personas chocan, el indice gana y se relee.
 *  - **Si se parece a alguien del programa** (o el lead ya tuvo un deal), no escribe nada y lanza
 *    `ParecidosSinConfirmar` hasta que quien crea devuelva lo que vio en `parecidosVistos` (ADR 0158).
 *
 * El actor sale SIEMPRE de la sesion (quien llama lo arma), nunca del input.
 */

/**
 * Donde nace un deal creado a mano: En gestión (ADR 0071 punto 6, D-5), la unica etapa
 * de nacimiento que el motor le permite a una persona (`NACIMIENTOS.usuario`).
 */
export const ETAPA_DE_ENTRADA: EtapaDeal = "en_gestion";

/** Quien crea. `userId` es la identidad y la membresia decide el alcance. */
export interface ActorDeAlta {
  userId: string;
  rol: Rol;
  operaComoCloser: boolean;
}

type Transaccion = { transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T> };

const esquemaDealAMano = z.object({
  programId: z.string().uuid("Programa inválido."),
  lead: z.discriminatedUnion("tipo", [
    z.object({ tipo: z.literal("existente"), leadId: z.string().uuid("Lead inválido.") }),
    z.object({
      tipo: z.literal("nuevo"),
      correo: z.string(),
      nombre: z.string().optional(),
      telefono: z.string().optional(),
    }),
  ]),
  parecidosVistos: esquemaParecidosVistos,
});

export type EntradaDealAMano = z.input<typeof esquemaDealAMano>;

export interface DealCreado {
  dealId: string;
  leadId: string;
  /** `true` si ESTA alta creo el lead; `false` si ya existia (elegido o por dedup del correo). */
  leadCreado: boolean;
  /** Los parecidos que quien lo creó tenía delante. */
  parecidos: Parecido[];
}

/**
 * El lead ya tiene un deal abierto en el programa. Siempre dice de quién es y en qué etapa; el id solo va si quien
 * crea puede abrir esa ficha (ADR 0154).
 */
export class DealYaAbierto extends ErrorDeApp {
  readonly dealId: string | null;
  constructor(actor: ActorDeAlta, deal: DealDeLead) {
    const abre = abreFichaDeDeal(actor, deal);
    super(
      abre
        ? `Este lead ya tiene un deal abierto en el programa (${duenoYEtapa(deal)}): trabaja ese.`
        : `Este lead ya tiene un deal abierto con otro dueño (${duenoYEtapa(deal)}). Pídele a gerencia que te lo asigne.`,
      409,
    );
    this.dealId = abre ? deal.dealId : null;
  }
}

/** Las etapas que liberan el cupo, las mismas del indice `deals_uno_abierto_por_lead_y_programa_idx`. */
const CERRADAS: EtapaDeal[] = ["ganado_completo", "cierre_perdido"];

/** El deal abierto (no cerrado, no anulado) del lead en el programa, si lo hay. */
export async function dealAbiertoDe(db: Db, leadId: string, programId: string): Promise<DealDeLead | null> {
  const deal = (await dealsDeLeads(db, programId, [leadId])).get(leadId);
  return deal && !CERRADAS.includes(deal.etapa) ? deal : null;
}

/** El lead al que apuntaría el alta, si ya existe en el programa (por id, o por el correo con el mismo dedup del alta). Para la vista previa del MCP. */
export async function leadDeLaAlta(db: Db, programId: string, lead: EntradaDealAMano["lead"]): Promise<string | null> {
  if (lead.tipo === "existente") {
    const [fila] = await db
      .select({ id: leads.id })
      .from(leads)
      .where(and(eq(leads.id, lead.leadId), eq(leads.programId, programId)));
    return fila?.id ?? null;
  }
  return (await buscarPersonaPorCorreoDeAlta(db, programId, lead.correo))?.id ?? null;
}

/** Los parecidos que encontraría esta alta, sin crear nada. Para el MCP, donde la vista previa es el aviso. */
export async function parecidosDeLaAlta(db: Db, programId: string, lead: EntradaDealAMano["lead"]): Promise<Parecido[]> {
  const leadId = await leadDeLaAlta(db, programId, lead);
  if (leadId) return buscarParecidos(db, { programId, leadId });
  return lead.tipo === "nuevo"
    ? buscarParecidos(db, { programId, correo: lead.correo, nombre: lead.nombre, telefono: lead.telefono })
    : [];
}

export async function crearDealAMano(
  db: Db,
  actor: ActorDeAlta,
  entrada: EntradaDealAMano,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<DealCreado> {
  return normalizando(async () => {
    // Quien puede: quien abre la operación (gerente, closer, el developer por `esAccesoTotal`,
    // o cualquier rol con «Opera como closer», ADR 0149). La ruta ya lo exige; se repite aqui
    // porque esta funcion es la reja, no la pantalla.
    if (!abreOperacion(actor)) {
      throw new ErrorDeApp("No tienes permiso para crear deals.", 403);
    }
    const datos = esquemaDealAMano.parse(entrada);

    if (!(await programaEnAlcance(actor.userId, actor.rol, datos.programId, db))) {
      throw new ErrorDeApp("No existe el programa.", 404);
    }
    // Quien entra solo por la capacidad queda de dueño del deal: tiene que trabajar leads en ESTE
    // programa (membresía activa, ADR 0148 punto 5), no solo verlo por su alcance de pauta.
    if (!(await operaEnPrograma(db, actor, datos.programId))) {
      throw new ErrorDeApp("No puedes crear deals en un programa donde no vendes.", 403);
    }

    let lead: { id: string; nombre: string | null; emailNormalizado: string };
    let leadCreado = false;
    let parecidos: Parecido[] = [];
    if (datos.lead.tipo === "existente") {
      const [elegido] = await db
        .select({ id: leads.id, nombre: leads.nombre, emailNormalizado: leads.emailNormalizado })
        .from(leads)
        .where(and(eq(leads.id, datos.lead.leadId), eq(leads.programId, datos.programId)));
      // Un lead de otro programa responde igual que uno inexistente: el programa es frontera.
      if (!elegido) throw new ErrorDeApp("No existe el lead en este programa.", 404);
      lead = elegido;
    } else {
      const alta = await crearPersonaManual(
        db,
        { id: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser, closerId: null },
        {
          programId: datos.programId,
          correo: datos.lead.correo,
          nombre: datos.lead.nombre || undefined,
          telefono: datos.lead.telefono || undefined,
          parecidosVistos: datos.parecidosVistos,
        },
        opciones,
      );
      lead = alta.persona;
      leadCreado = alta.creada;
      parecidos = alta.parecidos;
    }
    const leadId = lead.id;

    const abierto = await dealAbiertoDe(db, leadId, datos.programId);
    if (abierto) throw new DealYaAbierto(actor, abierto);
    // Un lead recién creado ya pasó por esta reja en `crearPersonaManual`, antes de escribirse.
    if (!leadCreado) parecidos = await exigirParecidosVistos(db, { programId: datos.programId, leadId }, datos.parecidosVistos);

    try {
      const dealId = await (db as unknown as Transaccion).transaction(async (tx) => {
        const id = await abrirDeal(tx, {
          leadId,
          programId: datos.programId,
          etapa: ETAPA_DE_ENTRADA,
          actor: { tipo: "usuario", userId: actor.userId, rol: actor.rol, operaComoCloser: actor.operaComoCloser },
          origen: opciones.origen,
        });
        if (parecidos.length > 0) {
          await rastroDeParecidos(
            tx,
            { tabla: "deals", registroId: id, etiqueta: lead.nombre ?? lead.emailNormalizado, userId: actor.userId, origen: opciones.origen },
            parecidos,
          );
        }
        return id;
      });
      return { dealId, leadId, leadCreado, parecidos };
    } catch (e) {
      // Carrera: otro abrio un deal entre la lectura y la escritura. El indice gano;
      // se relee para enlazar el que quedo.
      if (e instanceof ErrorDeApp && e.status === 409) {
        const ganador = await dealAbiertoDe(db, leadId, datos.programId);
        if (ganador) throw new DealYaAbierto(actor, ganador);
      }
      throw e;
    }
  });
}
