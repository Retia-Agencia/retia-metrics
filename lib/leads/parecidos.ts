import { and, eq, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { sinTildes, sinTildesSql } from "@/lib/busqueda-sin-tildes";
import type { OrigenOperativo } from "@/lib/crm/rastro";
import { changeLog, deals, leadContactos, leads, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { NOMBRE_DE_ETAPA, type EtapaDeal } from "@/lib/deals/etapas";
import { ErrorDeApp } from "@/lib/errors";
import { normalizarTelefono, ultimosDiezDigitos, ultimosDiezDigitosSql } from "@/lib/ingesta/envio";
import { normalizarEmail } from "@/lib/ingesta/identidad";
import { idsDelDealDeLaPersona } from "@/lib/queries/deal-de-la-persona";
import { vigente } from "@/lib/queries/vigente";

/**
 * A quién se parece una persona antes de crearle a mano un lead o un deal (ADR 0158). Solo avisa: nunca une
 * leads, y nunca mira otro programa. No lleva montos, ids de deal ni enlaces, porque el deal puede ser ajeno.
 */

export type MotivoDeParecido = "deal_previo" | "correo" | "telefono" | "nombre";

export interface Parecido {
  leadId: string;
  /** El nombre del lead, o su correo si no tiene. */
  nombre: string;
  /** El dueño del deal que importa; `null` si no tiene dueño o no hay deal. */
  dueno: string | null;
  /** La etapa del deal abierto o, si no hay, del más reciente; `null` sin deal. */
  etapa: EtapaDeal | null;
  motivos: MotivoDeParecido[];
}

/** Un lead que ya existe se compara con sus propios datos; uno por crear, con los que se escribieron. */
export type PersonaAComparar =
  | { programId: string; leadId: string }
  | { programId: string; correo: string; nombre?: string | null; telefono?: string | null };

const MAXIMO_DE_PARECIDOS = 5;

export const esquemaParecidosVistos = z.array(z.string().uuid("Parecido inválido.")).max(50).default([]);

export interface DealDeLead {
  dealId: string;
  ownerUserId: string | null;
  dueno: string | null;
  etapa: EtapaDeal;
}

/** El deal que importa de cada lead (el abierto o, si no hay, el más reciente), con el nombre de su dueño. */
export async function dealsDeLeads(db: Db, programId: string, leadIds: readonly string[]): Promise<Map<string, DealDeLead>> {
  if (leadIds.length === 0) return new Map();
  const filas = await db
    .select({
      dealId: deals.id, leadId: deals.leadId, etapa: deals.etapa, ownerUserId: deals.ownerUserId,
      ownerNombre: users.nombre, ownerCorreo: users.email,
    })
    .from(deals)
    .leftJoin(users, eq(users.id, deals.ownerUserId))
    .where(and(inArray(deals.leadId, [...leadIds]), inArray(deals.id, idsDelDealDeLaPersona(db, programId)), vigente(deals)));
  return new Map(filas.map(({ leadId, ownerNombre, ownerCorreo, ...deal }) => [leadId, { ...deal, dueno: ownerNombre || ownerCorreo }]));
}

interface DatosComparables {
  leadId: string | null;
  nombre: string | null;
  correo: string | null;
  telefonos: (string | null)[];
}

async function datosComparables(db: Db, persona: PersonaAComparar): Promise<DatosComparables | null> {
  if (!("leadId" in persona)) {
    return { leadId: null, nombre: persona.nombre ?? null, correo: normalizarEmail(persona.correo), telefonos: [persona.telefono ?? null] };
  }
  const filas = await db
    .select({ nombre: leads.nombre, correo: leads.emailNormalizado, telefono: leads.telefono, contacto: leadContactos.valor })
    .from(leads)
    .leftJoin(leadContactos, and(eq(leadContactos.leadId, leads.id), eq(leadContactos.tipo, "telefono")))
    .where(and(eq(leads.id, persona.leadId), eq(leads.programId, persona.programId)));
  if (filas.length === 0) return null;
  return {
    leadId: persona.leadId, nombre: filas[0].nombre, correo: filas[0].correo,
    telefonos: filas.flatMap((fila) => [fila.telefono, fila.contacto]),
  };
}

/** Todas las palabras de un nombre están en el otro, con dos o más en cada uno: un nombre solo no dice quién es. */
function nombreParecidoSql(nombre: string | null): SQL {
  const palabras = [...new Set(sinTildes(nombre ?? "").split(/\s+/).filter(Boolean))];
  if (palabras.length < 2) return sql`false`;
  const propias = sql`array[${sql.join(palabras.map((palabra) => sql`${palabra}`), sql`, `)}]::text[]`;
  const ajenas = sql`array_remove(regexp_split_to_array(${sinTildesSql(leads.nombre)}, '[[:space:]]+'), '')`;
  return sql`(cardinality(${ajenas}) >= 2 and (${ajenas} @> ${propias} or ${ajenas} <@ ${propias}))`;
}

/** Los parecidos del programa, máximo cinco: primero el deal anterior de la misma persona y luego quienes tienen deal. */
export async function buscarParecidos(db: Db, persona: PersonaAComparar): Promise<Parecido[]> {
  const datos = await datosComparables(db, persona);
  if (!datos) return [];
  const { programId } = persona;
  const celulares = [...new Set(datos.telefonos.flatMap((telefono) => {
    const digitos = normalizarTelefono(telefono);
    return digitos ? [ultimosDiezDigitos(digitos)] : [];
  }))];

  const porContacto = [
    datos.correo ? and(eq(leadContactos.tipo, "correo"), eq(leadContactos.valor, datos.correo)) : undefined,
    celulares.length > 0 ? and(eq(leadContactos.tipo, "telefono"), inArray(ultimosDiezDigitosSql(leadContactos.valor), celulares)) : undefined,
  ].filter((condicion) => condicion !== undefined);
  const contactos = porContacto.length === 0 ? [] : await db
    .select({ leadId: leadContactos.leadId, tipo: leadContactos.tipo })
    .from(leadContactos)
    .where(and(eq(leadContactos.programId, programId), or(...porContacto)));
  const conMismo = (tipo: "correo" | "telefono") => new Set(contactos.filter((fila) => fila.tipo === tipo).map((fila) => fila.leadId));
  const conCorreo = conMismo("correo");
  const conTelefono = conMismo("telefono");

  const mismoTelefono = celulares.length > 0 ? inArray(ultimosDiezDigitosSql(leads.telefono), celulares) : sql`false`;
  const nombreParecido = nombreParecidoSql(datos.nombre);
  const otros = await db
    .select({
      leadId: leads.id, nombre: leads.nombre, correo: leads.emailNormalizado,
      porTelefono: sql<boolean>`coalesce(${mismoTelefono}, false)`,
      porNombre: sql<boolean>`coalesce(${nombreParecido}, false)`,
    })
    .from(leads)
    .where(and(
      eq(leads.programId, programId),
      datos.leadId ? ne(leads.id, datos.leadId) : undefined,
      or(
        contactos.length > 0 ? inArray(leads.id, contactos.map((fila) => fila.leadId)) : undefined,
        mismoTelefono,
        nombreParecido,
      ),
    ));

  const deLeads = await dealsDeLeads(db, programId, [...(datos.leadId ? [datos.leadId] : []), ...otros.map((lead) => lead.leadId)]);
  const parecido = (leadId: string, nombre: string, motivos: MotivoDeParecido[]): Parecido => {
    const deal = deLeads.get(leadId);
    return { leadId, nombre, dueno: deal?.dueno ?? null, etapa: deal?.etapa ?? null, motivos };
  };
  const ajenos = otros.map((lead) => parecido(lead.leadId, lead.nombre?.trim() || lead.correo, [
    ...(conCorreo.has(lead.leadId) ? ["correo" as const] : []),
    ...(conTelefono.has(lead.leadId) || lead.porTelefono ? ["telefono" as const] : []),
    ...(lead.porNombre ? ["nombre" as const] : []),
  ]));
  // Orden total: al confirmar se exige la misma lista recortada que se mostró.
  const peso = (p: Parecido) => (p.etapa ? 0 : 2) + (p.motivos[0] === "nombre" ? 1 : 0);
  ajenos.sort((a, b) => peso(a) - peso(b) || (a.leadId < b.leadId ? -1 : 1));
  const propio = datos.leadId && deLeads.has(datos.leadId)
    ? [parecido(datos.leadId, datos.nombre?.trim() || datos.correo || "Sin nombre", ["deal_previo"])]
    : [];
  return [...propio, ...ajenos].slice(0, MAXIMO_DE_PARECIDOS);
}

/** Hay parecidos que quien crea no ha visto: se le muestran y vuelve a pedirlo con sus `leadId`. */
export class ParecidosSinConfirmar extends ErrorDeApp {
  constructor(readonly parecidos: Parecido[]) {
    super(`Esta persona se parece a alguien del programa o ya tuvo un deal aquí: ${textoDeParecidos(parecidos)}. Revisa y confirma para crear.`, 409);
  }
}

/** Devuelve los parecidos ya confirmados, para el rastro; lanza si alguno no estaba en lo que la persona vio. */
export async function exigirParecidosVistos(db: Db, persona: PersonaAComparar, vistos: readonly string[]): Promise<Parecido[]> {
  const parecidos = await buscarParecidos(db, persona);
  if (parecidos.some((parecido) => !vistos.includes(parecido.leadId))) throw new ParecidosSinConfirmar(parecidos);
  return parecidos;
}

const TEXTO_DE_MOTIVO: Readonly<Record<MotivoDeParecido, string>> = {
  deal_previo: "ya tuvo un deal en este programa",
  correo: "mismo correo",
  telefono: "mismo teléfono",
  nombre: "nombre parecido",
};

/** Un parecido en palabras, listo para pintar: la pantalla no decide textos ni importa este módulo. */
export interface AvisoDeParecido {
  leadId: string;
  nombre: string;
  deal: string;
  motivo: string;
}

/** "de Maru, en Agendado": de quién es un deal y dónde va. */
export function duenoYEtapa(deal: { dueno: string | null; etapa: EtapaDeal }): string {
  return `${deal.dueno ? `de ${deal.dueno}` : "sin dueño"}, en ${NOMBRE_DE_ETAPA[deal.etapa]}`;
}

export function avisoDeParecido({ leadId, nombre, dueno, etapa, motivos }: Parecido): AvisoDeParecido {
  return {
    leadId,
    nombre,
    deal: etapa ? `deal ${duenoYEtapa({ dueno, etapa })}` : "sin deal",
    motivo: motivos.map((motivo) => TEXTO_DE_MOTIVO[motivo]).join(", "),
  };
}

function textoDeParecidos(parecidos: readonly Parecido[]): string {
  return parecidos.map(avisoDeParecido).map(({ nombre, deal, motivo }) => `${nombre}, ${deal} (${motivo})`).join("; ");
}

/** El aviso de la vista previa del MCP: el sí a esa vista previa es la confirmación. `null` sin parecidos. */
export function avisoParaVistaPrevia(parecidos: readonly Parecido[]): string | null {
  return parecidos.length === 0 ? null : `Antes de confirmar, revisa estos parecidos en el programa: ${textoDeParecidos(parecidos)}.`;
}

/**
 * Qué aviso tenía delante quien creó la fila. Va en la transacción del alta y sin valor anterior: así queda en el
 * mismo evento de creación, que se deshace anulando el registro, y no como una edición suelta.
 */
export function rastroDeParecidos(
  tx: Db,
  alta: { tabla: "leads" | "deals"; registroId: string; etiqueta: string; userId: string; origen?: OrigenOperativo },
  parecidos: readonly Parecido[],
) {
  return tx.insert(changeLog).values({
    tabla: alta.tabla,
    registroId: alta.registroId,
    etiqueta: alta.etiqueta,
    campo: "parecidos",
    valorAnterior: null,
    valorNuevo: `Creado después de ver el aviso: ${textoDeParecidos(parecidos)}.`,
    origen: alta.origen ?? "app",
    userId: alta.userId,
  });
}
