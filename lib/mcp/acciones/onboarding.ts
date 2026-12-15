import { z } from "zod";
import { marcaOnboarding } from "@/lib/auth/roles";
import { exigirDealVisible } from "@/lib/deals/alcance";
import { ETAPAS_VENDIDAS, type EtapaDeal } from "@/lib/deals/etapas";
import {
  camposDeCobroDeDeal,
  estadoParaAccionDeal,
  huellaDeAccionDealConCamposDeCobro,
} from "@/lib/deals/estado-para-accion";
import { desmarcarOnboarded, marcarOnboarded } from "@/lib/deals/estudiante";
import type { Db } from "@/lib/db/tipos";
import { fechaHoraEnBogota } from "@/lib/format";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import type { AccionMcp, ObjetivoAccionMcp, UbicacionDeObjetivoMcp } from "./tipos";
import { EN_LOTE, LLAVE_DEL_DEAL } from "./tipos";

/**
 * Onboarding de un estudiante. El customer success lo marca sin ser dueño del deal, así que estas dos
 * acciones NO usan la reja de dueño de `preparar_accion` (`alcanceDeDealsDeRol`, ADR 0119 punto 8: un rol que no administra
 * ve solo lo suyo). Declaran `ubicar` y la reja es la misma que usa la pantalla Students: el programa con
 * membresía (ya impuesto por `programaVisible` y `programaEnAlcance`), no el dueño. Quién puede sobre ESE deal lo
 * decide `puedeMarcarOnboarding` dentro de `lib/deals/estudiante.ts`, igual que en la app.
 */

const argumentos = z.object({
  deal_id: z.string().uuid("Deal inválido."),
}).strict();

const MENSAJE_AUSENTE = "Ese deal no está entre los estudiantes del programa: solo aparece ahí un deal con venta.";

const esEstudiante = (etapa: EtapaDeal) => (ETAPAS_VENDIDAS as readonly EtapaDeal[]).includes(etapa);

/** Los estudiantes que lista Students: vendidos y vigentes. `quitar` también admite un deal con la marca puesta, para poder corregirla. */
async function ubicarEstudiante(
  db: Db,
  objetivo: ObjetivoAccionMcp,
  admite: (fila: { etapa: EtapaDeal; onboardedAt: Date | null }) => boolean,
): Promise<UbicacionDeObjetivoMcp | null> {
  const [estado, campos] = await Promise.all([
    estadoParaAccionDeal(db, objetivo.id),
    camposDeCobroDeDeal(db, objetivo.id),
  ]);
  // Un deal anulado no cuenta (Students lo omite) y la función de lib lo rechaza igual.
  if (!estado || !campos || estado.anuladoEn || !admite({ etapa: estado.etapa, onboardedAt: campos.onboardedAt })) return null;
  return {
    programId: estado.programId,
    nombre: estado.nombreLead,
    ownerUserId: estado.ownerUserId,
    antes: { etapa: estado.etapa, onboarded_en: campos.onboardedAt?.toISOString() ?? null },
  };
}

function accionDeOnboarding(config: {
  clave: string;
  titulo: string;
  cuandoUsarla: string;
  admite: (fila: { etapa: EtapaDeal; onboardedAt: Date | null }) => boolean;
  /** Qué se va a guardar, dada la marca que el deal tiene hoy. */
  resumen: (marcadoEn: Date | null) => string;
  escribir: (db: Db, actor: Parameters<typeof marcarOnboarded>[1], dealId: string) => Promise<unknown>;
}): AccionMcp<typeof argumentos> {
  async function ejecutar(db: Db, actor: Parameters<typeof marcarOnboarded>[1], objetivo: ObjetivoAccionMcp) {
    // Onboarding por rol (ADR 0149): el alcance de la sesión, como `ROLES_ONBOARDING` en la ficha.
    await exigirDealVisible(db, actor, objetivo.id, "alcance");
    await config.escribir(db, actor, objetivo.id);
    return camposDeCobroDeDeal(db, objetivo.id);
  }
  return {
    clave: config.clave,
    titulo: config.titulo,
    cuandoUsarla: config.cuandoUsarla,
    argumentos,
    ejemplo: { deal_id: "00000000-0000-4000-8000-000000000000" },
    puede: (contexto) => marcaOnboarding(contexto.rol),
    puerta: "alcance",
    ubicar: (db, objetivo) => ubicarEstudiante(db, objetivo, config.admite),
    objetivoAusente: MENSAJE_AUSENTE,
    objetivos: (entrada) => [{ id: entrada.deal_id }],
    async revisar(db, actor, objetivo) {
      const [deal, campos] = await Promise.all([
        estadoParaAccionDeal(db, objetivo.id),
        camposDeCobroDeDeal(db, objetivo.id),
      ]);
      const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
      return {
        antes: deal && campos ? { etapa: deal.etapa, onboarded_en: campos.onboardedAt?.toISOString() ?? null } : null,
        despues: prueba.ok ? { etapa: deal?.etapa, onboarded_en: prueba.resultado?.onboardedAt?.toISOString() ?? null } : null,
        sePuedeAplicar: prueba.ok,
        razon: prueba.ok ? null : prueba.razon,
        detalle: { resumen: config.resumen(campos?.onboardedAt ?? null) },
      };
    },
    huella: (db, objetivo, opciones) => huellaDeAccionDealConCamposDeCobro(db, objetivo.id, opciones),
    aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo),
    creados: sinCreados,
    seDeshace: false,
    llaveDeRepetido: LLAVE_DEL_DEAL,
    lote: EN_LOTE,
    efectoExterno: false,
  };
}

export const marcarOnboardedMcp = accionDeOnboarding({
  clave: "marcar_onboarded",
  titulo: "Marcar onboarding completado",
  cuandoUsarla: "Cuando un estudiante (deal en Ganado pago parcial o Ganado pagado completo) terminó su onboarding. Se guarda la fecha y no se pisa: marcar de nuevo es un error. Lo hace el closer dueño, quien administra o el customer success del programa. Se corrige con desmarcar_onboarded.",
  admite: (fila) => esEstudiante(fila.etapa),
  resumen: () => "marcar el onboarding como completado con la fecha de hoy",
  escribir: (db, actor, dealId) => marcarOnboarded(db, actor, { dealId }, { origen: "mcp" }),
});

export const desmarcarOnboardedMcp = accionDeOnboarding({
  clave: "desmarcar_onboarded",
  titulo: "Quitar marca de onboarding",
  cuandoUsarla: "Cuando la marca de onboarding se puso por error. Quien puede marcarla puede quitarla; queda en la bitácora con el valor anterior. Funciona aunque el deal ya no sea estudiante, mientras tenga la marca.",
  admite: (fila) => esEstudiante(fila.etapa) || fila.onboardedAt != null,
  resumen: (marcadoEn) => `quitar la marca de onboarding${marcadoEn ? ` puesta el ${fechaHoraEnBogota(marcadoEn)}` : ""}`,
  escribir: (db, actor, dealId) => desmarcarOnboarded(db, actor, { dealId }, { origen: "mcp" }),
});
