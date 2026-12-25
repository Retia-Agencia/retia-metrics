import { z } from "zod";
import { NOMBRE_DE_ETAPA, esEtapaVendida } from "@/lib/deals/etapas";
import type { Db } from "@/lib/db/tipos";
import { avisosDeAlcance, type ReservasDeCitas } from "@/lib/deshacer/anulacion";
import { leerEventosDelDeal, type FilaCambio } from "@/lib/deshacer/grupos";
import { entradaDeEventoDeshacible, eventosDeshacibles, type EventoDeshacible } from "@/lib/deshacer/deshacer";
import { cambiosLegibles, ETIQUETA_AL_DESHACER, ETIQUETA_CAMPO, idsPorNombrar, NOMBRE_DE_REGISTRO, type NombresDeLosIds } from "@/lib/deshacer/legible";
import { REGISTRO, type ReglaDeCampo, type TablaDeshacible } from "@/lib/deshacer/registro";
import { reservasDeLoQueVuelve } from "@/lib/deshacer/reservas";
import { abreDealPorId } from "@/lib/deals/alcance";
import { OtroDealAbierto } from "@/lib/deals/deal-abierto";
import { estadoParaAccionDeal, nombresDeCatalogosParaAccion } from "@/lib/deals/estado-para-accion";
import { huellaDeAccionLineas } from "@/lib/deals/lineas-para-accion";
import { deshacerEventoComo, type ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { nombresDeUsuariosYCohortes } from "@/lib/queries/resolver-filtros";
import { sinCreados } from "./creados";
import { ensayar } from "./ensayo";
import { cambioDeEtapa, entreComillas, unir } from "./resumen";
import { cambioDeDineroDelDeal, dineroDelDeal } from "./dinero-del-deal";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { leerVistaPreviaConfirmadaDelUsuario, resultadosPorFila } from "@/lib/mcp/vistas-previas";
import { fechaHoraEnBogota } from "@/lib/format";
import { EN_LOTE_NOMBRANDO_CADA_FILA, llaveDelCampo } from "./tipos";

export const argumentosDeshacerEvento = z.object({
  deal_id: z.string().uuid("Deal inválido.").optional(),
  evento_id: z.string().uuid("Evento inválido.").optional(),
  vista_previa_id: z.string().uuid("Vista previa inválida.").optional()
    .describe("Deshace todas las filas aplicadas de esa vista previa confirmada, en orden inverso. Va sin deal_id ni evento_id."),
  motivo: z.string().trim().max(500).optional(),
  solo_si_no_cambio: z.literal(true).optional()
    .describe("Lo pone deshacer un lote: si algo que la reversión escribe cambió después del evento, la fila se informa y no se aplica."),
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

/** El evento pedido y, para un lote, lo que el deal tenía antes de deshacerlo: con eso se ve qué cambió después. */
async function eventoDelObjetivo(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoDeshacer): Promise<{ evento: EventoDeshacible; antes: AntesDeDeshacer | null } | null> {
  const todos = await eventosDeshacibles(db, actor, objetivo.id);
  const evento = todos.find((candidato) => candidato.id === objetivo.eventoId);
  if (!evento) return null;
  return { evento, antes: objetivo.soloSiNoCambio ? { todos, bitacora: await bitacoraDelDeal(db, objetivo.id) } : null };
}

interface AntesDeDeshacer {
  todos: readonly EventoDeshacible[];
  bitacora: readonly FilaCambio[];
}

const bitacoraDelDeal = async (db: Db, dealId: string) => (await leerEventosDelDeal(db, dealId))?.grupos.flat() ?? [];

/** Un campo que el sistema escribe de paso (la novedad del dueño, la cohorte) no es algo que la persona cambió. */
function esDePaso(tabla: string, campo: string): boolean {
  const regla: ReglaDeCampo | undefined = (REGISTRO as Record<string, Record<string, ReglaDeCampo>>)[tabla]?.[campo];
  return regla != null && "omitirEnGrupo" in regla;
}

/** El campo con su nombre del Historial; si es de otro registro que la reversión también escribe, cuál («Dueño», «Closer de una llamada»). */
function queCambio(evento: EventoDeshacible, tabla: string, campo: string): string {
  const etiqueta = ETIQUETA_AL_DESHACER[campo];
  const registro = NOMBRE_DE_REGISTRO[tabla as TablaDeshacible];
  if (tabla === evento.tabla || !registro) return etiqueta ?? "otro dato del registro";
  const cual = `${registro.genero === "a" ? "una" : "un"} ${registro.nombre.toLowerCase()}`;
  return etiqueta ? `${etiqueta} de ${cual}` : cual;
}

const claveDeCampo = (fila: Pick<FilaCambio, "tabla" | "registroId" | "campo">) => `${fila.tabla}\u0000${fila.registroId}\u0000${fila.campo}`;

/**
 * En un lote, deshacer no pisa lo que otra operación cambió después del evento. Corre en la transacción que ya ejecutó la
 * reversión (ensayo o aplicación): lo nuevo en la bitácora del deal es lo que ella escribió, así que se mira cada registro y
 * campo que de verdad escribe (las citas que vuelven con el dueño incluidas), no solo los del evento. Las filas de la
 * operación original comparten su `detectado_en` (el inicio de su transacción) y no cuentan.
 * La etapa solo se mira si el evento es un movimiento: ahí la reversión devuelve la etapa de antes; en lo demás el motor la
 * recalcula con los hechos de hoy, que ya incluyen lo posterior. El movimiento que se deshace es el último que escribió su
 * operación, así que un movimiento posterior a él es de otra.
 */
async function exigirSinCambioPosterior(tx: Db, dealId: string, evento: EventoDeshacible, antes: AntesDeDeshacer): Promise<void> {
  const vistas = new Set(antes.bitacora.map((fila) => fila.id));
  const escritas = new Set((await bitacoraDelDeal(tx, dealId))
    .filter((fila) => !vistas.has(fila.id) && !esDePaso(fila.tabla, fila.campo))
    .map(claveDeCampo));
  const posteriores = [
    ...antes.bitacora.filter((fila) => fila.detectadoEn > evento.fecha && escritas.has(claveDeCampo(fila)))
      .map((fila) => ({ que: queCambio(evento, fila.tabla, fila.campo), fecha: fila.detectadoEn })),
    ...(evento.tabla === "deal_etapa_historial"
      ? antes.todos.filter((otro) => otro.tabla === "deal_etapa_historial" && otro.fecha > evento.fecha).map((otro) => ({ que: ETIQUETA_CAMPO.etapa, fecha: otro.fecha }))
      : []),
  ];
  const ultimo = posteriores.sort((a, b) => b.fecha.getTime() - a.fecha.getTime())[0];
  if (ultimo) {
    throw new ErrorDeApp(`Cambió después del lote (${ultimo.que}, ${fechaHoraEnBogota(ultimo.fecha)}); deshazla a mano desde la ficha si aún quieres.`, 409, "cambio_posterior");
  }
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

export const deshacerEventoMcp: AccionMcp<typeof argumentosDeshacerEvento, unknown, ReservasDeCitas> = {
  clave: "deshacer_evento",
  titulo: "Deshacer un evento",
  cuandoUsarla: "Cuando una persona quiere revertir algo que pasó en un deal, en la app o por el asistente: un movimiento de etapa, un cambio, un alta o una anulación (el registro vuelve con lo que se anuló con él). evento_id sale de la bitácora de ficha_de_deal, que dice cuáles se pueden deshacer, o de lo que devolvió confirmar_cambio. Para deshacer un lote entero que confirmaste, manda solo vista_previa_id (el id de su vista previa): cada fila aplicada se revisa y se deshace en orden inverso, y la que cambió después se informa sin forzarla.",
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
    const { evento, antes } = await eventoDelObjetivo(db, actor, objetivo) ?? {};
    const motivo = objetivo.motivo && `motivo: ${entreComillas(objetivo.motivo)}`;
    if (!estado || !evento) {
      return { antes: null, despues: null, sePuedeAplicar: false, razon: NO_EXISTE, detalle: { resumen: unir(["deshacer un evento del deal", motivo]) } };
    }
    const dinero = await dineroDelDeal(db, objetivo.id);
    const cambios = cambiosLegibles(evento, { etapaDeHoy: estado.etapa, nombres: await nombresDelEvento(db, objetivo.id, evento) });
    const reservas = evento.anulacion && evento.puedeDeshacer ? await reservasDeLoQueVuelve(db, pedidoDeCambio(objetivo)) : undefined;
    const prueba = evento.puedeDeshacer
      ? await ensayar(db, async (tx) => {
          try {
            const avisos = await ejecutar(tx, actor, objetivo, evento, { origen: "mcp", reservas });
            if (antes) await exigirSinCambioPosterior(tx, objetivo.id, evento, antes);
            return { conflicto: null, hecho: { avisos, deal: await estadoParaAccionDeal(tx, objetivo.id), dinero: await dineroDelDeal(tx, objetivo.id) } };
          } catch (error) {
            if (error instanceof OtroDealAbierto) return { conflicto: error, hecho: null };
            throw error;
          }
        })
      : { ok: false as const, razon: evento.razon! };
    const { conflicto, hecho } = prueba.ok ? prueba.resultado : { conflicto: null, hecho: null };
    const abreElOtro = conflicto != null && await abreDealPorId(db, actor, conflicto.dealId);
    // Una llamada que vuelve atrás no mueve la etapa: en un deal ya vendido queda una venta con la cita otra vez pendiente.
    const llamadaEnDealVendido = evento.tabla === "calls" && !evento.anulacion && !evento.esCreacion && esEtapaVendida(estado.etapa)
      ? `El deal está en ${NOMBRE_DE_ETAPA[estado.etapa]}: la llamada vuelve a su estado anterior pero el deal sigue vendido, así que puede quedar una cita pendiente en un deal ganado.`
      : null;
    const avisos = [...new Set([...(evento.anulacion ? avisosDeAlcance(evento.anulacion) : []), ...(hecho?.avisos ?? []), ...(llamadaEnDealVendido ? [llamadaEnDealVendido] : [])])];
    return {
      antes: { etapa: estado.etapa, pendiente: estado.pendiente, saldo: dinero.saldo?.saldo ?? null },
      despues: hecho ? { etapa: hecho.deal?.etapa, pendiente: hecho.deal?.pendiente, saldo: hecho.dinero.saldo?.saldo ?? null } : null,
      dinero: cambioDeDineroDelDeal(dinero, hecho?.dinero ?? null),
      sePuedeAplicar: hecho != null,
      razon: prueba.ok ? conflicto?.message ?? null : prueba.razon,
      detalle: {
        resumen: unir([
          queSeDeshace(evento, cambios),
          hecho && estado.etapa !== hecho.deal?.etapa && `etapa ${cambioDeEtapa(estado.etapa, hecho.deal?.etapa)}`,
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
  leerAfuera: (db, _actor, objetivo) => reservasDeLoQueVuelve(db, pedidoDeCambio(objetivo as ObjetivoDeshacer)),
  async aplicar(db, actor, objetivoBase, { origen, leido: reservas }) {
    const objetivo = objetivoBase as ObjetivoDeshacer;
    const { evento, antes } = await eventoDelObjetivo(db, actor, objetivo) ?? {};
    if (!evento) throw new ErrorDeApp(NO_EXISTE, 404);
    if (evento.razon) throw new ErrorDeApp(evento.razon, 409);
    const avisos = await ejecutar(db, actor, objetivo, evento, { origen, reservas });
    if (antes) await exigirSinCambioPosterior(db, objetivo.id, evento, antes);
    return { avisos };
  },
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelCampo("el evento", "eventoId"),
  lote: EN_LOTE_NOMBRANDO_CADA_FILA,
  efectoExterno: false,
};
