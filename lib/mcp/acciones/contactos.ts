import { z } from "zod";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import type { Db } from "@/lib/db/tipos";
import { dealAbiertoDe } from "@/lib/deals/deal-abierto";
import { NOMBRE_DE_ETAPA } from "@/lib/deals/etapas";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { leerContactoParaAccion, idsDeEnviosDeLaPersona } from "@/lib/ingesta/contacto-para-accion";
import { confirmarCorreo, EnvioConDealVigenteError, separarCorreo, type CorreoSeparado } from "@/lib/ingesta/separar";
import { ensayar } from "./ensayo";
import { huellaDeEstado } from "@/lib/db/huella";
import { sinCreados } from "./creados";
import type { AccionMcp, UbicacionDeObjetivoMcp } from "./tipos";
import { EN_LOTE, llaveDelObjetivo, llave } from "./tipos";

/**
 * Confirmar o separar el contacto de una persona (ticket 386, tanda O2). Las dos parejas de server actions de la app
 * (`leads/acciones.ts` y `deals/[id]/acciones.ts`) llaman las mismas `confirmarCorreo` y `separarCorreo` de
 * `lib/ingesta/separar.ts`, que deciden quién puede (dueño del deal abierto o quien administra) y dejan el rastro.
 */

const argumentos = z.object({
  contacto_id: z.string().uuid("Contacto inválido."),
}).strict();

/** Lo mismo que arma la app: id y rol de vista. `lib/ingesta/separar.ts` decide el resto. */
function actorDeContacto(actor: ActorDeMovimiento) {
  return { id: actor.userId, rol: actor.rol };
}

const OBJETIVO_AUSENTE = "No existe ese contacto.";

/** `personaId`: separar mueve los envíos de la persona, que la huella de cada contacto suyo cubre (su `llaveDeRepetido`). */
async function ubicarContacto(db: Db, contactoId: string): Promise<UbicacionDeObjetivoMcp & { antes: { tipo: string; valor: string; confirmado: boolean; correo_principal: string | null } } | null> {
  const contacto = await leerContactoParaAccion(db, contactoId);
  return contacto
    ? {
      programId: contacto.programId,
      personaId: contacto.leadId,
      nombre: contacto.nombre ?? contacto.correoPrincipal,
      antes: { tipo: contacto.tipo, valor: contacto.valor, confirmado: contacto.confirmado, correo_principal: contacto.correoPrincipal },
    }
    : null;
}

/** Cambia si el contacto cambia de marca o de persona, o si los envíos de la persona (que separar mueve) cambian. */
async function huellaDeContacto(db: Db, contactoId: string, bloquear?: true): Promise<string | null> {
  const contacto = await leerContactoParaAccion(db, contactoId, { bloquear });
  if (!contacto) return null;
  const { leadId, tipo, valor, confirmado } = contacto;
  return huellaDeEstado({ leadId, tipo, valor, confirmado, envios: await idsDeEnviosDeLaPersona(db, leadId) });
}

export const confirmarContactoMcp: AccionMcp<typeof argumentos> = {
  clave: "confirmar_contacto",
  titulo: "Confirmar contacto",
  cuandoUsarla: "Cuando un correo que entró por teléfono quedó marcado como posible duplicado y es la misma persona con otro correo: se quita la marca.",
  argumentos,
  ejemplo: { contacto_id: "00000000-0000-4000-8000-000000000000" },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivoAusente: OBJETIVO_AUSENTE,
  objetivos: (entrada) => [{ id: entrada.contacto_id }],
  ubicar: (db, objetivo) => ubicarContacto(db, objetivo.id),
  async revisar(db, actor, objetivo) {
    const ubicado = await ubicarContacto(db, objetivo.id);
    const prueba = await ensayar(db, (tx) => confirmarCorreo(tx, actorDeContacto(actor), { contactoId: objetivo.id }, { origen: "mcp" }));
    return {
      antes: ubicado?.antes ?? null,
      despues: prueba.ok ? { confirmado: true } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: `confirmar que ${ubicado?.antes.valor ?? "el contacto"} es la misma persona con otro correo`,
        aviso: "Una vez confirmado, el correo deja de estar marcado y ya no se puede separar desde aquí.",
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeContacto(db, objetivo.id, opciones?.bloquear),
  aplicar: (db: Db, actor, objetivo) => confirmarCorreo(db, actorDeContacto(actor), { contactoId: objetivo.id }, { origen: "mcp" }),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el contacto"),
  lote: EN_LOTE,
  efectoExterno: false,
};

export const separarContactoMcp: AccionMcp<typeof argumentos, CorreoSeparado> = {
  clave: "separar_contacto",
  titulo: "Separar contacto",
  cuandoUsarla: "Cuando un correo que entró por teléfono quedó marcado como posible duplicado y son dos personas distintas (una familia, un número de trabajo): el correo pasa a una persona nueva del mismo programa, con los envíos que lo traen y su propio deal. Si algún envío ya abrió un deal vigente, se bloquea y dice cuál.",
  argumentos,
  ejemplo: { contacto_id: "00000000-0000-4000-8000-000000000000" },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivoAusente: OBJETIVO_AUSENTE,
  objetivos: (entrada) => [{ id: entrada.contacto_id }],
  ubicar: (db, objetivo) => ubicarContacto(db, objetivo.id),
  async revisar(db, actor, objetivo) {
    const ubicado = await ubicarContacto(db, objetivo.id);
    const prueba = await ensayar(db, async (tx) => {
      try {
        const separado = await separarCorreo(tx, actorDeContacto(actor), { contactoId: objetivo.id }, { origen: "mcp" });
        return { bloqueadoPor: null, separado, deal: ubicado && await dealAbiertoDe(tx, separado.leadNuevoId, ubicado.programId) };
      } catch (error) {
        // El mensaje ya dice la etapa; el id del deal que bloquea va en el detalle para abrirlo.
        if (error instanceof EnvioConDealVigenteError) return { bloqueadoPor: { dealId: error.dealId, mensaje: error.message }, separado: null, deal: null };
        throw error;
      }
    });
    const bloqueo = prueba.ok ? prueba.resultado.bloqueadoPor : null;
    const separado = prueba.ok ? prueba.resultado.separado : null;
    const deal = prueba.ok ? prueba.resultado.deal : null;
    return {
      antes: ubicado?.antes ?? null,
      despues: separado ? { persona_nueva: true, envios_movidos: separado.enviosMovidos } : null,
      sePuedeAplicar: prueba.ok && separado !== null,
      razon: !prueba.ok ? prueba.razon : bloqueo ? bloqueo.mensaje : null,
      detalle: {
        resumen: separado
          ? `separar ${ubicado?.antes.valor ?? "el contacto"} en una persona nueva, mover ${separado.enviosMovidos} envío(s)${deal ? ` y abrirle un deal sin dueño en ${NOMBRE_DE_ETAPA[deal.etapa]}` : ""}`
          : `separar ${ubicado?.antes.valor ?? "el contacto"} en una persona nueva`,
        ...(bloqueo ? { deal_que_bloquea_id: bloqueo.dealId } : {}),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeContacto(db, objetivo.id, opciones?.bloquear),
  aplicar: (db: Db, actor, objetivo) => separarCorreo(db, actorDeContacto(actor), { contactoId: objetivo.id }, { origen: "mcp" }),
  creados: (separado) => [{ tipo: "persona", id: separado.leadNuevoId }, { tipo: "deal", id: separado.dealNuevoId }],
  seDeshace: false,
  llaveDeRepetido: (objetivo, ubicacion) => [llave("el contacto", objetivo.id), ...(ubicacion.personaId ? [llave("la persona", ubicacion.personaId)] : [])],
  lote: EN_LOTE,
  efectoExterno: false,
};
