import { z } from "zod";
import type { Db } from "@/lib/db/tipos";
import { avisosDeAlcance, type ReservasDeCitas } from "@/lib/deshacer/anulacion";
import { entradaDeEventoDeshacible, eventosDeshacibles, type EventoDeshacible } from "@/lib/deshacer/deshacer";
import { cambiosLegibles, ETIQUETA_CAMPO, idsPorNombrar, NOMBRE_DE_REGISTRO, type NombresDeLosIds } from "@/lib/deshacer/legible";
import type { TablaDeshacible } from "@/lib/deshacer/registro";
import { reservasDeLoQueVuelve } from "@/lib/deshacer/reservas";
import { abreDealPorId } from "@/lib/deals/alcance";
import { OtroDealAbierto } from "@/lib/deals/deal-abierto";
import { estadoParaAccionDeal, nombresDeCatalogosParaAccion } from "@/lib/deals/estado-para-accion";
import { huellaDeAccionLineas } from "@/lib/deals/lineas-para-accion";
import { deshacerEventoComo, type ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { nombresDeUsuariosYCohortes } from "@/lib/queries/resolver-filtros";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { sinCreados } from "./creados";
import { ensayar } from "./ensayo";
import { cambioDeEtapa, cambioDeSaldo, entreComillas, unir } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { leerVistaPreviaConfirmadaDelUsuario, resultadosPorFila } from "@/lib/mcp/vistas-previas";
import { fechaHoraEnBogota } from "@/lib/format";
import { EN_LOTE_NOMBRANDO_CADA_FILA } from "./tipos";

export const argumentosDeshacerEvento = z.object({
  deal_id: z.string().uuid("Deal inválido.").optional(),
  evento_id: z.string().uuid("Evento inválido.").optional(),
  vista_previa_id: z.string().uuid("Vista previa inválida.").optional()
    .describe("Deshace todas las filas aplicadas de esa vista previa confirmada, en orden inverso. Va sin deal_id ni evento_id."),
  motivo: z.string().trim().max(500).optional(),
  solo_si_no_cambio: z.literal(true).optional()
    .describe("Lo pone deshacer un lote: si el registro cambió después del evento, la fila se informa y no se aplica."),
}).strict().refine(
  (argumentos) => argumentos.vista_previa_id ? !argumentos.deal_id && !argumentos.evento_id : Boolean(argumentos.deal_id && argumentos.evento_id),
  { message: "Pide deal_id con evento_id para un evento, o solo vista_previa_id para un lote entero." },
);

const filaAplicada = z.object({ objetivo_id: z.string().uuid(), estado: z.string(), evento_id: z.string().uuid().nullable() });

/** Las filas aplicadas de una vista previa que dejaron un evento, de la última a la primera: deshacer va en orden inverso. */
async function loteDeLaVistaPrevia(db: Db, vistaPreviaId: string, quien: { userId: string; programId: string }, motivo?: string) {
  const vista = await leerVistaPreviaConfirmadaDelUsuario(db, { id: vistaPreviaId, userId: quien.userId });
  if (!vista || vista.programId !== quien.programId) {
    throw new ErrorDeApp(
      "No existe una vista previa confirmada tuya con ese id en este programa. Las vistas previas se borran 7 días después de vencer: deshaz cada fila con su deal_id y evento_id, que salen de la bitácora de la ficha del deal.",
      404,
      "vista_previa_ausente",
    );
  }
  const conEvento = [...resultadosPorFila(vista.resultado, filaAplicada).values()]
    .filter((fila) => fila.estado === "aplicada" && fila.evento_id != null);
  if (conEvento.length === 0) throw new ErrorDeApp("Esa vista previa no tiene filas aplicadas que se puedan deshacer.", 409, "vista_previa_sin_eventos");
  return conEvento.reverse().map((fila) => ({ deal_id: fila.objetivo_id, evento_id: fila.evento_id, solo_si_no_cambio: true, ...(motivo ? { motivo } : {}) }));
}

interface ObjetivoDeshacer extends ObjetivoAccionMcp {
  eventoId: string;
  motivo?: string;
  soloSiNoCambio?: true;
}

/** El cambio más reciente, posterior al evento, del mismo registro y de alguno de sus campos (o de etapa, si es de etapa). */
function cambioPosterior(todos: readonly EventoDeshacible[], evento: EventoDeshacible): EventoDeshacible | undefined {
  const campos = new Set(evento.resumen.map((cambio) => cambio.campo));
  return todos.find((otro) => otro.id !== evento.id && otro.fecha > evento.fecha && otro.tabla === evento.tabla
    && otro.registroId === evento.registroId && otro.resumen.some((cambio) => campos.has(cambio.campo)));
}

/** En un lote, una fila que cambió después no se fuerza: revisar y aplicar la rechazan con la misma razón. */
async function eventoDelObjetivo(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoDeshacer): Promise<EventoDeshacible | null> {
  const todos = await eventosDeshacibles(db, actor, objetivo.id);
  const evento = todos.find((candidato) => candidato.id === objetivo.eventoId);
  if (!evento) return null;
  const posterior = objetivo.soloSiNoCambio && evento.puedeDeshacer ? cambioPosterior(todos, evento) : undefined;
  if (!posterior) return evento;
  const campo = posterior.resumen.find((cambio) => evento.resumen.some((propio) => propio.campo === cambio.campo))?.campo ?? "";
  const que = ETIQUETA_CAMPO[campo] ?? campo;
  return { ...evento, puedeDeshacer: false, razon: `Cambió después del lote (${que}, ${fechaHoraEnBogota(posterior.fecha)}); deshazla a mano desde la ficha si aún quieres.` };
}

const ejecutar = (db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoDeshacer, evento: EventoDeshacible, opciones: { origen: "mcp"; reservas?: ReservasDeCitas }) =>
  deshacerEventoComo(db, actor, { dealId: objetivo.id, evento: entradaDeEventoDeshacible(evento), motivo: objetivo.motivo }, opciones);

/** Solo un evento de la bitácora puede ser una anulación; si el id es de un movimiento de etapa, no hay reservas que leer. */
const pedidoDeCambio = (objetivo: ObjetivoDeshacer) => ({ dealId: objetivo.id, evento: { tipo: "cambio" as const, changeLogId: objetivo.eventoId } });

/** Los nombres de los ids que trae el evento: la vista previa nunca escribe uno. */
async function nombresDelEvento(db: Db, dealId: string, evento: EventoDeshacible): Promise<NombresDeLosIds> {
  const ids = idsPorNombrar(evento.resumen.map(({ campo, ahora, quedaria }) => ({ campo, valores: [ahora, quedaria] })));
  const [{ usuarios, cohortes }, { motivos }] = await Promise.all([
    nombresDeUsuariosYCohortes(db, ids.usuarios, ids.cohortes),
    nombresDeCatalogosParaAccion(db, dealId, { motivos: ids.motivos }),
  ]);
  return { usuario: (id) => usuarios.get(id), cohorte: (id) => cohortes.get(id), motivo: (id) => motivos.get(id) };
}

function queSeDeshace(evento: EventoDeshacible, cambios: ReturnType<typeof cambiosLegibles>): string {
  if (evento.tabla === "deal_etapa_historial") {
    return unir(["deshacer un movimiento de etapa", cambioDeEtapa(evento.resumen[0]?.quedaria, evento.resumen[0]?.ahora)], ": ");
  }
  const { nombre, genero } = NOMBRE_DE_REGISTRO[evento.tabla as TablaDeshacible];
  const registro = unir([nombre.toLowerCase(), evento.sena], " ");
  if (evento.anulacion) return `deshacer la anulación: ${registro} recuperad${genero}`;
  if (evento.esCreacion) return `deshacer el alta: ${registro} queda anulad${genero} y deja de contar en las cifras`;
  return `deshacer un cambio (${registro}): ${unir(cambios.map(({ etiqueta, ahora, quedaria }) => `${etiqueta}: ${ahora ?? "vacío"} → ${quedaria ?? "vacío"}`), ", ")}`;
}

const NO_EXISTE = "No existe ese evento en el deal.";

export const deshacerEventoMcp: AccionMcp<typeof argumentosDeshacerEvento> = {
  clave: "deshacer_evento",
  titulo: "Deshacer un evento",
  cuandoUsarla: "Cuando una persona quiere revertir algo que pasó en un deal, en la app o por el asistente: un movimiento de etapa, un cambio, un alta o una anulación (el registro vuelve con lo que se anuló con él). evento_id sale de la bitácora de ficha_de_deal, que dice cuáles se pueden deshacer, o de lo que devolvió confirmar_cambio. Para deshacer un lote entero que confirmaste por esta conexión, manda solo vista_previa_id (el id de su vista previa): cada fila aplicada se revisa y se deshace en orden inverso, y la que cambió después se informa sin forzarla.",
  argumentos: argumentosDeshacerEvento,
  ejemplo: {
    deal_id: "00000000-0000-4000-8000-000000000000",
    evento_id: "00000000-0000-4000-8000-000000000001",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivos: (argumentos) => {
    if (!argumentos.deal_id || !argumentos.evento_id) throw new ErrorDeApp("vista_previa_id va sola, no dentro de un lote.", 400, "argumentos.vista_previa_id");
    return [{ id: argumentos.deal_id, eventoId: argumentos.evento_id, motivo: argumentos.motivo, soloSiNoCambio: argumentos.solo_si_no_cambio }];
  },
  desplegar: (db, argumentos, quien) =>
    argumentos.vista_previa_id ? loteDeLaVistaPrevia(db, argumentos.vista_previa_id, quien, argumentos.motivo) : Promise.resolve(null),
  async revisar(db, actor, objetivoBase) {
    const objetivo = objetivoBase as ObjetivoDeshacer;
    const estado = await estadoParaAccionDeal(db, objetivo.id);
    const evento = await eventoDelObjetivo(db, actor, objetivo);
    const motivo = objetivo.motivo && `motivo: ${entreComillas(objetivo.motivo)}`;
    if (!estado || !evento) {
      return { antes: null, despues: null, sePuedeAplicar: false, razon: NO_EXISTE, detalle: { resumen: unir(["deshacer un evento del deal", motivo]) } };
    }
    const saldoDelDeal = async (conexion: Db) => (await saldosDeDeals(conexion, [objetivo.id])).get(objetivo.id) ?? null;
    const saldo = await saldoDelDeal(db);
    const cambios = cambiosLegibles(evento, { etapaDeHoy: estado.etapa, nombres: await nombresDelEvento(db, objetivo.id, evento) });
    const reservas = evento.anulacion && evento.puedeDeshacer ? await reservasDeLoQueVuelve(db, pedidoDeCambio(objetivo)) : undefined;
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
      : { ok: false as const, razon: evento.razon! };
    const { conflicto, hecho } = prueba.ok ? prueba.resultado : { conflicto: null, hecho: null };
    const abreElOtro = conflicto != null && await abreDealPorId(db, actor, conflicto.dealId);
    const avisos = [...new Set([...(evento.anulacion ? avisosDeAlcance(evento.anulacion) : []), ...(hecho?.avisos ?? [])])];
    return {
      antes: { etapa: estado.etapa, pendiente: estado.pendiente, saldo: saldo?.saldo ?? null },
      despues: hecho ? { etapa: hecho.deal?.etapa, pendiente: hecho.deal?.pendiente, saldo: hecho.saldo?.saldo ?? null } : null,
      sePuedeAplicar: hecho != null,
      razon: prueba.ok ? conflicto?.message ?? null : prueba.razon,
      detalle: {
        resumen: unir([
          queSeDeshace(evento, cambios),
          hecho && estado.etapa !== hecho.deal?.etapa && `etapa ${cambioDeEtapa(estado.etapa, hecho.deal?.etapa)}`,
          hecho && saldo?.saldo !== hecho.saldo?.saldo && cambioDeSaldo(saldo, hecho.saldo),
          motivo,
        ]),
        cambios,
        evento_id: evento.id,
        ...(abreElOtro ? { deal_existente_id: conflicto.dealId } : {}),
        ...(avisos.length > 0 ? { aviso: avisos.join(" ") } : {}),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeAccionLineas(db, objetivo.id, opciones),
  leerReservas: (db, objetivo) => reservasDeLoQueVuelve(db, pedidoDeCambio(objetivo as ObjetivoDeshacer)),
  async aplicar(db, actor, objetivoBase, opciones) {
    const objetivo = objetivoBase as ObjetivoDeshacer;
    const evento = await eventoDelObjetivo(db, actor, objetivo);
    if (!evento) throw new ErrorDeApp(NO_EXISTE, 404);
    if (evento.razon) throw new ErrorDeApp(evento.razon, 409);
    return { avisos: await ejecutar(db, actor, objetivo, evento, opciones) };
  },
  creados: sinCreados,
  seDeshace: false,
  lote: EN_LOTE_NOMBRANDO_CADA_FILA,
  efectoExterno: false,
};
