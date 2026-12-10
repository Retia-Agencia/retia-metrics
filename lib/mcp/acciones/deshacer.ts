import { z } from "zod";
import type { Db } from "@/lib/db/tipos";
import { avisosDeAlcance, type ReservasDeCitas } from "@/lib/deshacer/anulacion";
import { entradaDeEventoDeshacible, eventosDeshacibles, type EventoDeshacible } from "@/lib/deshacer/deshacer";
import { NOMBRE_DE_REGISTRO } from "@/lib/deshacer/legible";
import type { TablaDeshacible } from "@/lib/deshacer/registro";
import { reservasDeLoQueVuelve } from "@/lib/deshacer/reservas";
import { abreDealPorId } from "@/lib/deals/alcance";
import { OtroDealAbierto } from "@/lib/deals/deal-abierto";
import { estadoParaAccionDeal } from "@/lib/deals/estado-para-accion";
import { huellaDeAccionLineas } from "@/lib/deals/lineas-para-accion";
import { deshacerEventoComo, type ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { NOMBRE_DE_ETAPA, type EtapaDeal } from "@/lib/deals/etapas";
import { nombresDeUsuariosYCohortes } from "@/lib/queries/resolver-filtros";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { sinCreados } from "./creados";
import { ensayar } from "./ensayo";
import { cambioDeEtapa, cambioDeSaldo, entreComillas, unir } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp, RevisionAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";

export const argumentosDeshacerEvento = z.object({
  deal_id: z.string().uuid("Deal inválido."),
  evento_id: z.string().uuid("Evento inválido."),
  motivo: z.string().trim().max(500).optional(),
}).strict();

const FORMA_DE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ObjetivoDeshacer extends ObjetivoAccionMcp {
  eventoId: string;
  motivo?: string;
}

async function eventoDelObjetivo(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoDeshacer) {
  return (await eventosDeshacibles(db, actor, objetivo.id)).find((evento) => evento.id === objetivo.eventoId) ?? null;
}

const ejecutar = (db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoDeshacer, evento: EventoDeshacible, opciones: { origen: "mcp"; reservas?: ReservasDeCitas }) =>
  deshacerEventoComo(db, actor, { dealId: objetivo.id, evento: entradaDeEventoDeshacible(evento), motivo: objetivo.motivo }, opciones);

/** Solo un evento de la bitácora puede ser una anulación; si el id es de un movimiento de etapa, no hay reservas que leer. */
const pedidoDeCambio = (objetivo: ObjetivoDeshacer) => ({ dealId: objetivo.id, evento: { tipo: "cambio" as const, changeLogId: objetivo.eventoId } });

/** Recuperar toca dinero, etapa y citas: la vista previa lo ensaya completo y dice qué vuelve, qué no y qué lo impide. */
async function revisarAnulacion(
  db: Db,
  actor: ActorDeMovimiento,
  objetivo: ObjetivoDeshacer,
  { evento, anulacion, estado }: { evento: EventoDeshacible; anulacion: NonNullable<EventoDeshacible["anulacion"]>; estado: Awaited<ReturnType<typeof estadoParaAccionDeal>> },
): Promise<RevisionAccionMcp> {
  const { nombre, genero } = NOMBRE_DE_REGISTRO[evento.tabla as TablaDeshacible];
  const saldoDelDeal = async (conexion: Db) => (await saldosDeDeals(conexion, [objetivo.id])).get(objetivo.id) ?? null;
  const saldo = await saldoDelDeal(db);
  const reservas = evento.puedeDeshacer ? await reservasDeLoQueVuelve(db, pedidoDeCambio(objetivo)) : undefined;
  const prueba = evento.puedeDeshacer
    ? await ensayar(db, async (tx) => {
        try {
          const avisos = await ejecutar(tx, actor, objetivo, evento, { origen: "mcp", reservas });
          return { conflicto: null, hecho: { avisos, deal: await estadoParaAccionDeal(tx, objetivo.id), saldo: await saldoDelDeal(tx) } };
        } catch (error) {
          if (error instanceof OtroDealAbierto) return { conflicto: error, hecho: null };
          throw error;
        }
      })
    : { ok: false as const, razon: anulacion.razon ?? "No puedes deshacer este evento." };
  const { conflicto, hecho } = prueba.ok ? prueba.resultado : { conflicto: null, hecho: null };
  const abreElOtro = conflicto != null && await abreDealPorId(db, actor, conflicto.dealId);
  const avisos = [...avisosDeAlcance(anulacion), ...(hecho?.avisos ?? [])];
  return {
    antes: estado ? { etapa: estado.etapa, pendiente: estado.pendiente, saldo: saldo?.saldo ?? null } : null,
    despues: hecho ? { etapa: hecho.deal?.etapa, pendiente: hecho.deal?.pendiente, saldo: hecho.saldo?.saldo ?? null } : null,
    sePuedeAplicar: hecho != null,
    razon: prueba.ok ? conflicto?.message ?? null : prueba.razon,
    detalle: {
      resumen: unir([
        `deshacer la anulación: ${nombre.toLowerCase()} recuperad${genero}`,
        hecho && estado?.etapa !== hecho.deal?.etapa && `etapa ${cambioDeEtapa(estado?.etapa, hecho.deal?.etapa)}`,
        hecho && saldo?.saldo !== hecho.saldo?.saldo && cambioDeSaldo(saldo, hecho.saldo),
        objetivo.motivo && `motivo: ${entreComillas(objetivo.motivo)}`,
      ]),
      evento_id: evento.id,
      ...(abreElOtro ? { deal_existente_id: conflicto.dealId } : {}),
      ...(avisos.length > 0 ? { aviso: avisos.join(" ") } : {}),
    },
  };
}

export const deshacerEventoMcp: AccionMcp<typeof argumentosDeshacerEvento> = {
  clave: "deshacer_evento",
  titulo: "Deshacer un evento",
  cuandoUsarla: "Cuando una persona quiere revertir un movimiento que la ficha permite deshacer, también una anulación: el registro vuelve con lo que se anuló con él.",
  argumentos: argumentosDeshacerEvento,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    evento_id: "00000000-0000-4000-8000-000000000001",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (argumentos) => [{ id: argumentos.deal_id, eventoId: argumentos.evento_id, motivo: argumentos.motivo }],
  async revisar(db, actor, objetivoBase) {
    const objetivo = objetivoBase as ObjetivoDeshacer;
    const estado = await estadoParaAccionDeal(db, objetivo.id);
    const evento = await eventoDelObjetivo(db, actor, objetivo);
    if (evento?.anulacion) return revisarAnulacion(db, actor, objetivo, { evento, anulacion: evento.anulacion, estado });
    const razon = !evento ? "No existe ese evento en el deal." : !evento.puedeDeshacer ? "Este evento no se puede deshacer." : null;
    // Un valor que es un id de persona se dice con su nombre; cualquier otro id se omite (nunca se escribe un uuid).
    const idsDePersonas = (evento?.resumen ?? []).map((fila) => fila.quedaria).filter((valor): valor is string => valor != null && FORMA_DE_ID.test(valor));
    const personas = idsDePersonas.length ? (await nombresDeUsuariosYCohortes(db, idsDePersonas, [])).usuarios : new Map<string, string>();
    const quedaria = (campo: string, valor: string | null) => {
      if (valor == null) return "vacío";
      if (FORMA_DE_ID.test(valor)) return personas.get(valor) ?? null;
      return campo === "etapa" ? NOMBRE_DE_ETAPA[valor as EtapaDeal] ?? valor : valor;
    };
    return {
      antes: estado ? { etapa: estado.etapa, pendiente: estado.pendiente } : null,
      despues: evento ? { cambios: evento.resumen.map((fila) => ({ campo: fila.campo, valor: fila.quedaria })) } : null,
      sePuedeAplicar: razon == null,
      razon,
      detalle: {
        resumen: unir([
          "deshacer un evento del deal",
          evento?.esCreacion && "anular el registro que creó ese evento",
          evento && evento.resumen.length > 0 && `queda: ${evento.resumen.map((fila) => {
            const valor = quedaria(fila.campo, fila.quedaria);
            return valor === null ? `${fila.campo} cambia` : `${fila.campo}: ${valor}`;
          }).join(", ")}`,
          objetivo.motivo && `motivo: ${entreComillas(objetivo.motivo)}`,
        ]),
        ...(evento ? { cambios: evento.resumen, evento_id: evento.id } : {}),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionLineas(db, objetivo.id, opciones),
  leerReservas: (db, objetivo) => reservasDeLoQueVuelve(db, pedidoDeCambio(objetivo as ObjetivoDeshacer)),
  async aplicar(db, actor, objetivoBase, opciones) {
    const objetivo = objetivoBase as ObjetivoDeshacer;
    const evento = await eventoDelObjetivo(db, actor, objetivo);
    if (!evento || !evento.puedeDeshacer) throw new ErrorDeApp(evento?.anulacion?.razon ?? "Este evento no se puede deshacer.", 409);
    return { avisos: await ejecutar(db, actor, objetivo, evento, opciones) };
  },
  creados: sinCreados,
  seDeshace: false,
  efectoExterno: false,
};
