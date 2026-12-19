import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { crearConRastro, editarConRastro, type Contexto, type OrigenOperativo } from "@/lib/crm/rastro";
import { leadContactos, leads } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esViolacionUnica } from "@/lib/db/errores";
import { ErrorDeApp } from "@/lib/errors";
import { normalizando } from "@/lib/errors-zod";
import { DIGITOS_MINIMOS_TELEFONO, normalizarTelefono } from "@/lib/ingesta/envio";
import { normalizarEmail } from "@/lib/ingesta/identidad";
import { normalizarCedula } from "@/lib/leads/cedula";
import { bloquearLeadParaEscribir, type ActorEnLaPersona, type Transaccion } from "@/lib/leads/escribir-en-la-persona";
import { fijarCedula } from "@/lib/leads/fijar-cedula";

/**
 * Corregir la persona (ticket 546): nombre, correo, teléfono y cédula en un paso, cuando quien compró no es quien se
 * registró. El correo es la identidad dentro del programa: el nuevo queda principal y el viejo se queda como contacto no
 * principal de la MISMA persona, así un formulario que llegue con él cae aquí y no duplica (la ingesta reconoce los
 * contactos). Igual con el teléfono. El deal, sus llamadas, los envíos y el origen no se tocan: la venta sigue atribuida
 * al anuncio que trajo el registro. Unir dos personas no entra (ADR 0035): si el dato nuevo ya es de otra, se rechaza.
 * La usan la ficha de la persona y la acción `corregir_persona` del MCP. Se deshace con `lib/deshacer/persona.ts`.
 */

const esquemaCorregirPersona = z.object({
  leadId: z.string().uuid("La persona no es válida."),
  nombre: z.string().trim().max(120, "El nombre no puede pasar de 120 caracteres.").optional(),
  email: z.string().trim().max(320, "El correo es demasiado largo.").optional(),
  telefono: z.string().trim().max(40, "El teléfono es demasiado largo.").optional(),
  cedula: z.string().optional(),
});
/** Un campo ausente no cambia. Vacío borra el nombre, el teléfono principal o la cédula; el correo no se puede borrar. */
export type DatosCorregirPersona = z.input<typeof esquemaCorregirPersona>;

export interface DatosDeLaPersona {
  nombre: string | null;
  correo: string;
  telefono: string | null;
  cedula: string | null;
}

export type CampoDeLaPersona = keyof DatosDeLaPersona;

export interface PersonaCorregida {
  /** Igual en cada fila de `change_log` que escribió la corrección: con ella se deshace. */
  operacionId: string;
  antes: DatosDeLaPersona;
  despues: DatosDeLaPersona;
  campos: CampoDeLaPersona[];
}

type Contacto = typeof leadContactos.$inferSelect;
type TipoDeContacto = Contacto["tipo"];

const NOMBRE_DEL_CONTACTO: Record<TipoDeContacto, string> = { correo: "correo", telefono: "teléfono" };

/** El valor nuevo de cada campo, ya normalizado como lo guarda la ingesta. */
function datosNuevos(antes: DatosDeLaPersona, datos: z.output<typeof esquemaCorregirPersona>): DatosDeLaPersona {
  let correo = antes.correo;
  if (datos.email !== undefined) {
    const normalizado = normalizarEmail(datos.email);
    if (!normalizado) throw new ErrorDeApp("El correo no es válido.", 400);
    correo = normalizado;
  }
  let telefono = antes.telefono;
  if (datos.telefono !== undefined) {
    telefono = datos.telefono === "" ? null : normalizarTelefono(datos.telefono);
    if (datos.telefono !== "" && !telefono) throw new ErrorDeApp(`El teléfono necesita al menos ${DIGITOS_MINIMOS_TELEFONO} dígitos.`, 400);
  }
  return {
    nombre: datos.nombre === undefined ? antes.nombre : datos.nombre || null,
    correo,
    telefono,
    cedula: datos.cedula === undefined ? antes.cedula : normalizarCedula(datos.cedula) || null,
  };
}

/** Rechaza un correo o teléfono que ya es de otra persona del programa (como su correo o como contacto) y dice de quién. */
async function exigirQueNoSeaDeOtra(tx: Db, lead: { id: string; programId: string }, tipo: TipoDeContacto, valor: string): Promise<void> {
  const [porCorreo] = tipo === "correo"
    ? await tx
      .select({ nombre: leads.nombre, correo: leads.emailNormalizado })
      .from(leads)
      .where(and(eq(leads.programId, lead.programId), eq(leads.emailNormalizado, valor), ne(leads.id, lead.id)))
      .limit(1)
    : [];
  const [porContacto] = porCorreo ? [] : await tx
    .select({ nombre: leads.nombre, correo: leads.emailNormalizado })
    .from(leadContactos)
    .innerJoin(leads, eq(leads.id, leadContactos.leadId))
    .where(and(
      eq(leadContactos.programId, lead.programId),
      eq(leadContactos.tipo, tipo),
      eq(leadContactos.valor, valor),
      ne(leadContactos.leadId, lead.id),
    ))
    .limit(1);
  const otra = porCorreo ?? porContacto;
  if (otra) {
    throw new ErrorDeApp(
      `Ese ${NOMBRE_DEL_CONTACTO[tipo]} ya es de ${otra.nombre ?? otra.correo}, otra persona del programa. Unir dos personas no se hace aquí.`,
      409,
    );
  }
}

/** El nuevo queda principal (y confirmado); el viejo, contacto no principal de la misma persona. */
async function cambiarPrincipal(
  ctx: Contexto,
  lead: { id: string; programId: string },
  contactos: readonly Contacto[],
  tipo: TipoDeContacto,
  viejo: string | null,
  nuevo: string | null,
): Promise<void> {
  const delTipo = contactos.filter((contacto) => contacto.tipo === tipo);
  for (const contacto of delTipo) {
    if (contacto.esPrincipal && contacto.valor !== nuevo) await editarConRastro(ctx, contacto.id, { esPrincipal: false });
  }
  const base = { leadId: lead.id, programId: lead.programId, tipo, submissionId: null, confirmado: true };
  if (viejo && !delTipo.some((contacto) => contacto.valor === viejo)) {
    await crearConRastro(ctx, { ...base, valor: viejo, esPrincipal: false });
  }
  if (!nuevo) return;
  const existente = delTipo.find((contacto) => contacto.valor === nuevo);
  if (existente) await editarConRastro(ctx, existente.id, { esPrincipal: true, confirmado: true });
  else await crearConRastro(ctx, { ...base, valor: nuevo, esPrincipal: true });
}

/**
 * Todo en una transacción, bajo el bloqueo del lead (`bloquearLeadParaEscribir`, la misma puerta de la cédula y las notas):
 * gerencia en todas, el closer en las personas de sus deals, customer success en las de su programa. Una fila de
 * `change_log` por campo, de `leads` y de `lead_contactos`, con el actor y una misma `operacionId`. Sin nada que cambie,
 * se rechaza: una corrección vacía no deja rastro.
 */
export async function corregirPersona(
  db: Db,
  actor: ActorEnLaPersona,
  datos: DatosCorregirPersona,
  opciones: { origen?: OrigenOperativo } = {},
): Promise<PersonaCorregida> {
  return normalizando(async () => {
    const entrada = esquemaCorregirPersona.parse(datos);
    return (db as unknown as Transaccion).transaction(async (tx) => {
      const lead = await bloquearLeadParaEscribir(tx, actor, entrada.leadId);
      const [actual] = await tx.select({ nombre: leads.nombre, telefono: leads.telefono }).from(leads).where(eq(leads.id, lead.id));
      const contactos = await tx.select().from(leadContactos).where(eq(leadContactos.leadId, lead.id));
      const antes: DatosDeLaPersona = {
        nombre: actual.nombre,
        correo: lead.email,
        telefono: contactos.find((contacto) => contacto.tipo === "telefono" && contacto.esPrincipal)?.valor ?? normalizarTelefono(actual.telefono),
        cedula: lead.cedula,
      };
      const despues = datosNuevos(antes, entrada);
      const campos = (Object.keys(antes) as CampoDeLaPersona[]).filter((campo) => antes[campo] !== despues[campo]);
      if (campos.length === 0) throw new ErrorDeApp("No hay nada que corregir: son los mismos datos que ya tiene la persona.", 400);
      if (campos.includes("correo")) await exigirQueNoSeaDeOtra(tx, lead, "correo", despues.correo);
      if (campos.includes("telefono") && despues.telefono) await exigirQueNoSeaDeOtra(tx, lead, "telefono", despues.telefono);

      const operacionId = crypto.randomUUID();
      const origen = opciones.origen ?? "app";
      const rastro = { db: tx, actorId: actor.userId, etiqueta: antes.nombre ?? antes.correo, operacionId, origen };
      try {
        const enElLead = {
          ...(campos.includes("nombre") ? { nombre: despues.nombre } : {}),
          ...(campos.includes("correo") ? { emailNormalizado: despues.correo } : {}),
          ...(campos.includes("telefono") ? { telefono: despues.telefono } : {}),
        };
        if (Object.keys(enElLead).length > 0) await editarConRastro({ ...rastro, tabla: leads, nombreTabla: "leads" }, lead.id, enElLead);
        const deContactos = { ...rastro, tabla: leadContactos, nombreTabla: "lead_contactos" as const };
        if (campos.includes("correo")) await cambiarPrincipal(deContactos, lead, contactos, "correo", antes.correo, despues.correo);
        if (campos.includes("telefono")) await cambiarPrincipal(deContactos, lead, contactos, "telefono", antes.telefono, despues.telefono);
      } catch (error) {
        // Otra escritura tomó el correo o el teléfono entre la revisión y el guardado: el índice único decide (ADR 0005).
        if (esViolacionUnica(error)) throw new ErrorDeApp("Ese correo o teléfono acaba de quedar en otra persona del programa.", 409);
        throw error;
      }
      if (campos.includes("cedula")) await fijarCedula(tx, actor, { leadId: lead.id, cedula: entrada.cedula ?? "" }, { operacionId, origen });
      return { operacionId, antes, despues, campos };
    });
  });
}

/** Lo que la persona tiene hoy, con sus contactos, para la vista previa y la huella de las acciones del MCP sobre ella. */
export async function leerPersonaParaAccion(db: Db, leadId: string, bloquear?: true) {
  const consulta = db
    .select({ id: leads.id, programId: leads.programId, nombre: leads.nombre, correo: leads.emailNormalizado, telefono: leads.telefono, cedula: leads.cedula })
    .from(leads)
    .where(eq(leads.id, leadId));
  const [persona] = bloquear ? await consulta.for("update") : await consulta;
  if (!persona) return null;
  const contactos = await db
    .select({ id: leadContactos.id, tipo: leadContactos.tipo, valor: leadContactos.valor, esPrincipal: leadContactos.esPrincipal, confirmado: leadContactos.confirmado })
    .from(leadContactos)
    .where(eq(leadContactos.leadId, leadId))
    .orderBy(leadContactos.id);
  return { ...persona, contactos };
}
