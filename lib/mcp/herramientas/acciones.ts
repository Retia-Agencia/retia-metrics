import { z, ZodError } from "zod";
import { ACCIONES, accionPorClave, CLAVES_DE_ACCION } from "@/lib/mcp/acciones";
import { TIPOS_DE_CREADO } from "@/lib/mcp/acciones/creados";
import { avisandoReservaSinRegistrar, ReservaSinRegistrar } from "@/lib/deals/agendar-llamada";
import { estadoParaAccionDeal } from "@/lib/deals/estado-para-accion";
import { eventosDeshacibles } from "@/lib/deshacer/deshacer";
import { ErrorDeApp } from "@/lib/errors";
import { esEtapaVendida } from "@/lib/deals/etapas";
import { MovimientoRechazado } from "@/lib/deals/mover-etapa";
import { programaDeLaFichaPorId, programaEnAlcance } from "@/lib/auth/alcance";
import { programaOperativo } from "@/lib/auth/operacion";
import { alcanceDeDealsDeRol, dealVisiblePara, type AlcanceDeals } from "@/lib/auth/alcance-deals";
import { anotarFila, anotarFilaSinResultado, guardarVistaPrevia, leerVistaPreviaConfirmada, tomarVistaPrevia } from "@/lib/mcp/vistas-previas";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import type { ContextoMcp, Herramienta } from "./tipos";
import { campoPrograma, programaDeLaFichaMcp, programaOperativoMcp, programaVisible } from "./programa";
import { cambioDeEtapa, unir } from "@/lib/mcp/acciones/resumen";
import type { AccionMcp, AplicacionAccionMcp, ObjetivoAccionMcp, UbicacionDeObjetivoMcp } from "@/lib/mcp/acciones/tipos";

const claveAccion = z.enum(CLAVES_DE_ACCION);
const entradaPreparar = z.object({
  programa: campoPrograma,
  accion: claveAccion,
  argumentos: z.record(z.string(), z.unknown()),
}).strict();
const entradaConfirmar = z.object({ id: z.string().uuid("Vista previa inválida.") }).strict();

const filaVista = z.object({
  objetivo_id: z.string().uuid().describe("Identificador opaco del deal revisado."),
  nombre: z.string().describe("Nombre de la persona del deal, o Sin nombre."),
  antes: z.record(z.string(), z.unknown()).nullable().describe("Estado relevante antes de la acción."),
  despues: z.record(z.string(), z.unknown()).nullable().describe("Estado esperado después de la acción."),
  se_puede_aplicar: z.boolean().describe("Si esta fila cumple hoy permisos y requisitos."),
  razon: z.string().nullable().describe("Motivo legible por el que la fila no se podrá aplicar."),
  efecto_externo: z.boolean().describe("Si la acción contactará un servicio fuera del CRM."),
  aviso: z.string().optional().describe("Advertencia adicional de la vista previa."),
  detalle: z.record(z.string(), z.unknown()).optional().describe("Requisitos y explicación adicional de la revisión."),
}).strict();
const salidaPreparar = z.object({
  id: z.string().uuid().describe("Identificador de uso único de la vista previa."),
  vence_en: z.string().datetime().describe("Instante hasta el que puede confirmarse la vista previa."),
  accion: z.string().describe("Clave estable de la acción revisada."),
  filas: z.array(filaVista).describe("Resultado de la revisión por deal."),
  como_confirmar: z.string().describe("Instrucción para confirmar después del sí explícito."),
  texto_para_la_persona: z.string().describe("Resumen legible que debe mostrarse antes de confirmar."),
}).strict();
const filaCreado = z.object({
  tipo: z.enum(TIPOS_DE_CREADO).describe("Qué es el registro creado: persona (el lead_id de crear_deal), deal, llamada, abono, actividad, sku, linea (de un deal) o cohorte."),
  id: z.string().uuid().describe("Identificador del registro creado, para usarlo tal cual en el siguiente paso."),
}).strict();
const filaResultado = z.object({
  objetivo_id: z.string().uuid().describe("Identificador opaco del deal procesado."),
  estado: z.enum(["aplicada", "rechazada", "en_curso"])
    .describe("Resultado de esta fila. en_curso: la primera confirmación todavía no termina; repite la misma para saber cómo quedó."),
  razon: z.string().nullable().describe("Motivo legible del rechazo, cuando exista."),
  evento_id: z.string().uuid().nullable().describe("Evento con el que puede deshacerse la fila aplicada."),
  aviso: z.string().nullable().default(null).describe("Aviso de un efecto externo que quedó pendiente."),
  creados: z.array(filaCreado).default([]).describe("Lo que esta fila CREÓ al aplicarse, cada cosa con su id; vacío si solo editó, movió o anuló. Úsalos para encadenar el siguiente paso sin buscarlos."),
}).strict();
const salidaConfirmar = z.object({
  id: z.string().uuid().describe("Identificador consumido de la vista previa."),
  filas: z.array(filaResultado).describe("Resultado independiente de cada fila del lote."),
  como_deshacer: z.string().nullable().describe("Instrucción para revertir las filas que lo permiten."),
}).strict();

function actorDe(contexto: ContextoMcp): ActorDeMovimiento {
  if (!contexto.rol) throw new ErrorDeApp("No tienes un rol válido para hacer cambios.", 403, "rol_invalido");
  return {
    tipo: "usuario",
    userId: contexto.session.user.id,
    rol: contexto.rol,
    operaComoCloser: contexto.session.user.operaComoCloser,
    alcanceLimitado: contexto.session.user.alcanceLimitado,
  };
}

function accionesPermitidas(contexto: ContextoMcp) {
  return ACCIONES.filter((accion) => accion.puede(contexto));
}

function errorDeArgumentos(error: ZodError, accion: (typeof ACCIONES)[number]): ErrorDeApp {
  const primera = error.issues[0];
  const campo = primera?.path.join(".") || "argumentos";
  const esperado = JSON.stringify(z.toJSONSchema(accion.argumentos, { io: "input", unrepresentable: "any" }));
  const mensaje = primera?.message
    ? `${primera.message} (campo ${campo}). Esquema esperado: ${esperado}`
    : `El campo ${campo} no es válido. Esquema esperado: ${esperado}`;
  // El primer tramo de la ruta es un campo del esquema; los siguientes pueden ser llaves libres de un record.
  const raiz = typeof primera?.path[0] === "string" && primera.code !== "unrecognized_keys" ? `.${primera.path[0]}` : "";
  return new ErrorDeApp(mensaje, 400, `argumentos${raiz}`);
}

const esRechazo = (error: unknown): error is MovimientoRechazado | ErrorDeApp => error instanceof MovimientoRechazado || error instanceof ErrorDeApp;

function mensajeDeError(error: unknown): { mensaje: string; status: number } {
  if (esRechazo(error)) return { mensaje: error.message, status: error.status };
  throw error;
}

async function ubicacionDeDeal(
  db: ContextoMcp["db"],
  dealId: string,
  opciones: { bloquear?: true } = {},
): Promise<UbicacionDeObjetivoMcp | null> {
  const estado = await estadoParaAccionDeal(db, dealId, opciones);
  return estado
    ? { programId: estado.programId, nombre: estado.nombreLead, ownerUserId: estado.ownerUserId, antes: { etapa: estado.etapa, pendiente: estado.pendiente } }
    : null;
}

async function ubicacionVisibleDeDeal(
  db: ContextoMcp["db"],
  alcance: AlcanceDeals,
  dealId: string,
  opciones: { bloquear?: true } = {},
): Promise<UbicacionDeObjetivoMcp | null> {
  const ubicacion = await ubicacionDeDeal(db, dealId, opciones);
  return ubicacion && dealVisiblePara(alcance, ubicacion.ownerUserId ?? null) ? ubicacion : null;
}

/** Lo que la persona lee antes de confirmar: el resumen de la acción y, si el resumen no lo dice ya, el cambio de etapa. */
function textoDeFila(fila: { nombre: string; antes: Record<string, unknown> | null; despues: Record<string, unknown> | null; detalle?: Record<string, unknown> }): string {
  const resumen = typeof fila.detalle?.resumen === "string" ? fila.detalle.resumen : null;
  const { etapa: antes } = fila.antes ?? {};
  const { etapa: despues } = fila.despues ?? {};
  const etapa = typeof antes === "string" && typeof despues === "string" && antes !== despues ? cambioDeEtapa(antes, despues) : null;
  return unir([fila.nombre, unir([resumen, etapa && !resumen?.includes(etapa) && `etapa ${etapa}`])], ": ");
}

/** Quedar vendido encola los dos avisos en el motor de etapas, una sola vez por deal. */
function avisoDeVenta(fila: { antes: Record<string, unknown> | null; despues: Record<string, unknown> | null; se_puede_aplicar: boolean }): string {
  const { etapa: antes } = fila.antes ?? {};
  const { etapa: despues } = fila.despues ?? {};
  return fila.se_puede_aplicar && typeof antes === "string" && !esEtapaVendida(antes) && typeof despues === "string" && esEtapaVendida(despues)
    ? " La primera vez que un deal queda vendido se avisa a Customer Success y la compra se reporta a Meta, salvo una cortesía o un programa con ese reporte apagado."
    : "";
}

function avisoDe(aplicacion: unknown): string | null {
  const avisos = aplicacion && typeof aplicacion === "object" ? (aplicacion as AplicacionAccionMcp).avisos : undefined;
  return Array.isArray(avisos) && avisos.length > 0 ? avisos.join(" ") : null;
}

function diferidoDe(aplicacion: unknown): AplicacionAccionMcp["diferido"] {
  if (!aplicacion || typeof aplicacion !== "object" || !("diferido" in aplicacion)) return undefined;
  const diferido = (aplicacion as AplicacionAccionMcp).diferido;
  return typeof diferido === "function" ? diferido : undefined;
}

export const prepararAccionMcp: Herramienta<typeof entradaPreparar> = {
  nombre: "preparar_accion",
  titulo: "Preparar una acción",
  descripcion: "Úsala cuando una persona pida cambiar algo. Revisa permisos y requisitos, muestra el antes y el después y guarda una vista previa por diez minutos; no modifica datos del negocio.",
  entrada: entradaPreparar,
  salida: salidaPreparar,
  puede: (contexto) => contexto.escritura,
  soloLectura: true,
  async ejecutar(contexto, pedido) {
    const accion = accionPorClave(pedido.accion);
    if (!accion) throw new ErrorDeApp("No existe esa acción.", 404, "accion");
    const permitidas = accionesPermitidas(contexto);
    if (!accion.puede(contexto)) {
      throw new ErrorDeApp(`No puedes usar esa acción. Acciones disponibles: ${permitidas.map((a) => a.clave).join(", ") || "ninguna"}.`, 403, "accion_por_rol");
    }
    // El programa OPERATIVO (ADR 0149), el mismo resolvedor de las acciones de la app: con la
    // capacidad sola, además, membresía activa. Las acciones de administrar pasan igual (el
    // administrador opera todo programa que ve, sin consulta extra).
    const visible = accion.puerta === "ficha"
      ? await programaDeLaFichaMcp(contexto, pedido.programa)
      : accion.puerta === "alcance"
        ? await programaVisible(contexto, pedido.programa)
        : await programaOperativoMcp(contexto, pedido.programa);
    const analisis = accion.argumentos.safeParse("programa_id" in accion.argumentos.shape
      ? { programa_id: visible.id, ...pedido.argumentos }
      : pedido.argumentos);
    if (!analisis.success) throw errorDeArgumentos(analisis.error, accion as (typeof ACCIONES)[number]);
    const actor = actorDe(contexto);
    const alcance = alcanceDeDealsDeRol(contexto.rol, contexto.session.user.id);
    const objetivos = accion.objetivos(analisis.data);
    const filas: z.output<typeof filaVista>[] = [];
    const huellas = [];
    for (const objetivo of objetivos) {
      const estado = accion.ubicar
        ? await accion.ubicar(contexto.db, objetivo, actor)
        : await ubicacionVisibleDeDeal(contexto.db, alcance, objetivo.id);
      if (!estado || estado.programId !== visible.id) {
        filas.push({ objetivo_id: objetivo.id, nombre: "Sin nombre", antes: null, despues: null, se_puede_aplicar: false, razon: accion.objetivoAusente ?? "No existe ese deal", efecto_externo: accion.efectoExterno });
        huellas.push({ objetivo_id: objetivo.id, huella: null });
        continue;
      }
      // Antes de revisar: un cambio entre las dos lecturas rechaza la confirmación en vez de aprobarse sin que nadie lo viera.
      huellas.push({ objetivo_id: objetivo.id, huella: await accion.huella(contexto.db, objetivo) });
      try {
        const revision = await accion.revisar(contexto.db, actor, objetivo);
        filas.push({
          objetivo_id: objetivo.id,
          nombre: estado.nombre ?? "Sin nombre",
          antes: revision.antes,
          despues: revision.despues,
          se_puede_aplicar: revision.sePuedeAplicar,
          razon: revision.razon,
          efecto_externo: revision.efectoExterno ?? accion.efectoExterno,
          ...(revision.aviso ? { aviso: revision.aviso } : {}),
          ...(revision.detalle ? { detalle: revision.detalle } : {}),
        });
      } catch (error) {
        const falla = mensajeDeError(error);
        filas.push({ objetivo_id: objetivo.id, nombre: estado.nombre ?? "Sin nombre", antes: estado.antes, despues: null, se_puede_aplicar: false, razon: falla.mensaje, efecto_externo: accion.efectoExterno });
      }
    }
    const guardada = await guardarVistaPrevia(contexto.db, {
      tokenId: contexto.tokenId,
      userId: contexto.session.user.id,
      programId: visible.id,
      accion: accion.clave,
      argumentos: analisis.data,
      huellas,
      vistaPrevia: filas,
    });
    const texto = filas.map((fila) => `${textoDeFila(fila)}: ${fila.se_puede_aplicar ? "se puede aplicar" : `no se podrá aplicar: ${fila.razon}`}${avisoDeVenta(fila)}${fila.aviso ? ` ${fila.aviso}` : ""}${typeof fila.detalle?.aviso === "string" ? ` ${fila.detalle.aviso}` : ""}`).join("\n");
    const estructurado = {
      id: guardada.id,
      vence_en: guardada.venceEn.toISOString(),
      accion: accion.clave,
      filas,
      como_confirmar: "Confirma esta vista previa después del sí explícito de la persona.",
      texto_para_la_persona: texto,
    };
    return { texto: `${texto}\nLa vista previa vence en diez minutos. Confirma solo con el sí explícito de la persona.`, estructurado };
  },
};

type HuellaGuardada = { objetivo_id: string; huella: string | null };
type VistaGuardada = {
  objetivo_id: string;
  nombre: string;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  se_puede_aplicar: boolean;
  razon: string | null;
  aviso?: string;
  detalle?: Record<string, unknown>;
};

/** La ruta del MCP se corta a los 60 s (`maxDuration`); pasado este margen, una fila sin resultado ya no se va a aplicar. */
const ESPERA_DE_LA_PRIMERA_CONFIRMACION_MS = 90_000;

function filaSinAplicar(objetivoId: string, estado: "rechazada" | "en_curso", razon: string): z.output<typeof filaResultado> {
  return { objetivo_id: objetivoId, estado, razon, evento_id: null, aviso: null, creados: [] };
}

function noSeAplico(accion: Pick<AccionMcp, "reservaEnCalendly">, objetivo: ObjetivoAccionMcp): z.output<typeof filaResultado> {
  return filaSinAplicar(objetivo.id, "rechazada", accion.reservaEnCalendly?.(objetivo)
    ? "El CRM no alcanzó a registrarla, pero la cita pudo quedar reservada en Calendly. Revisa primero si existe, en la ficha del deal o en Calendly, y prepárala de nuevo solo si no está."
    : "No se aplicó: prepárala de nuevo.");
}

function rechazadaPorLaVista(objetivoId: string, vista: VistaGuardada | undefined): z.output<typeof filaResultado> {
  return filaSinAplicar(objetivoId, "rechazada", vista?.razon ?? "La vista previa rechazó esta fila.");
}

/** Por objetivo, la última anotación de cada fila. */
function resultadosGuardados(resultado: unknown): Map<string, z.output<typeof filaResultado>> {
  const filas = (Array.isArray(resultado) ? resultado : []).flatMap((fila) => {
    const valida = filaResultado.safeParse(fila);
    return valida.success ? [valida.data] : [];
  });
  return new Map(filas.map((fila) => [fila.objetivo_id, fila]));
}

function respuestaDeConfirmacion(
  id: string,
  filas: z.output<typeof filaResultado>[],
  vistas: Map<string, VistaGuardada>,
) {
  const comoDeshacer = filas.some((fila) => fila.evento_id)
    ? "Para deshacer una fila aplicada, prepara la acción deshacer_evento con su deal_id y evento_id."
    : null;
  const estructurado = { id, filas, como_deshacer: comoDeshacer };
  const texto = filas.map((fila) => {
    const vista = vistas.get(fila.objetivo_id) ?? { nombre: "Sin nombre", antes: null, despues: null };
    return `${textoDeFila(vista)}: ${fila.estado.replace("_", " ")}${fila.razon ? `: ${fila.razon}` : ""}${fila.creados.length ? `; creó ${fila.creados.map((creado) => `${creado.tipo} ${creado.id}`).join(", ")}` : ""}${fila.evento_id ? "; se puede deshacer" : ""}${fila.aviso ? ` ${fila.aviso}` : ""}`;
  }).join("\n");
  return { texto, estructurado };
}

export const confirmarCambioMcp: Herramienta<typeof entradaConfirmar> = {
  nombre: "confirmar_cambio",
  titulo: "Confirmar un cambio",
  descripcion: "Úsala cuando la persona ya dio su sí explícito a una vista previa vigente. Aplica cada fila una sola vez y explica cuáles se rechazaron y cómo deshacer las aplicadas. Si la respuesta no llega, repite la misma confirmación: devuelve lo que quedó, sin aplicar dos veces; no prepares otra.",
  entrada: entradaConfirmar,
  salida: salidaConfirmar,
  puede: (contexto) => contexto.escritura,
  soloLectura: false,
  destructiva: true,
  async ejecutar(contexto, pedido) {
    let guardada;
    let esReintento = false;
    try {
      guardada = await tomarVistaPrevia(contexto.db, { id: pedido.id, tokenId: contexto.tokenId });
    } catch (error) {
      if (!(error instanceof ErrorDeApp) || error.status !== 409) throw error;
      const confirmada = await leerVistaPreviaConfirmada(contexto.db, { id: pedido.id, tokenId: contexto.tokenId });
      if (!confirmada) throw error;
      guardada = confirmada;
      esReintento = true;
    }
    // Se vuelve a preguntar al confirmar: la membresía pudo caerse entre la vista previa y el sí.
    const actorDeOperacion = { userId: contexto.session.user.id, rol: contexto.rol, operaComoCloser: contexto.session.user.operaComoCloser };
    const accionGuardada = accionPorClave(guardada.accion);
    const programaSigue = accionGuardada?.puerta === "ficha"
      ? (await programaDeLaFichaPorId(contexto.session.user.id, contexto.rol, guardada.programId, contexto.db)) != null
      : accionGuardada?.puerta === "alcance"
        ? await programaEnAlcance(contexto.session.user.id, contexto.rol, guardada.programId, contexto.db)
        : await programaOperativo(contexto.db, actorDeOperacion, guardada.programId);
    if (!programaSigue) {
      throw new ErrorDeApp("No existe ese programa.", 404, "programa_ya_no");
    }
    const accion = accionPorClave(guardada.accion);
    if (!accion || !accion.puede(contexto)) throw new ErrorDeApp("Ya no puedes usar esa acción.", 403, "accion_por_rol");
    const argumentos = accion.argumentos.parse(guardada.argumentos);
    const objetivos = accion.objetivos(argumentos);
    const huellas = new Map((guardada.huellas as HuellaGuardada[]).map((fila) => [fila.objetivo_id, fila.huella]));
    const vistas = new Map((guardada.vistaPrevia as VistaGuardada[]).map((fila) => [fila.objetivo_id, fila]));
    const actor = actorDe(contexto);
    const alcance = alcanceDeDealsDeRol(contexto.rol, contexto.session.user.id);
    if (esReintento) {
      const guardados = resultadosGuardados(guardada.resultado);
      const sigueEnCurso = Date.now() - (guardada.confirmadaEn?.getTime() ?? 0) < ESPERA_DE_LA_PRIMERA_CONFIRMACION_MS;
      const filas = objetivos.map((objetivo) => guardados.get(objetivo.id) ?? (sigueEnCurso
        ? filaSinAplicar(objetivo.id, "en_curso", "La primera confirmación todavía no termina: repite esta misma en unos segundos; no prepares otra.")
        : noSeAplico(accion, objetivo)));
      return respuestaDeConfirmacion(guardada.id, filas, vistas);
    }
    const filas: z.output<typeof filaResultado>[] = [];
    for (const objetivo of objetivos) {
      const vista = vistas.get(objetivo.id);
      if (!vista?.se_puede_aplicar) {
        const fila = rechazadaPorLaVista(objetivo.id, vista);
        await anotarFila(contexto.db, guardada.id, fila);
        filas.push(fila);
        continue;
      }
      try {
        const reservas = await accion.leerReservas?.(contexto.db, objetivo);
        // Si la transacción falla después de reservar en Calendly, el error dice que la cita sí quedó (ticket 530).
        const aplicado = await avisandoReservaSinRegistrar(contexto.db, (anotarReserva) => contexto.db.transaction(async (tx) => {
          if (!accion.ubicar && !await ubicacionVisibleDeDeal(tx, alcance, objetivo.id, { bloquear: true })) {
            throw new ErrorDeApp(accion.objetivoAusente ?? "No existe ese deal", 404, "objetivo_ausente");
          }
          const actual = await accion.huella(tx, objetivo, { bloquear: true });
          if (actual == null || actual !== huellas.get(objetivo.id)) {
            throw new ErrorDeApp(accion.ubicar ? "El registro cambió desde la vista previa; prepárala de nuevo." : "El deal cambió desde la vista previa.", 409, "cambio_desde_vista_previa");
          }
          // Solo las acciones que se deshacen miran los eventos del deal; un SKU u otro objetivo que no es deal no los tiene.
          const anteriores = new Set(accion.seDeshace ? (await eventosDeshacibles(tx, actor, objetivo.id)).map((evento) => evento.id) : []);
          const aplicacion = await accion.aplicar(tx, actor, objetivo, { origen: "mcp", anotarReserva, reservas });
          const nuevos = accion.seDeshace
            ? (await eventosDeshacibles(tx, actor, objetivo.id)).filter((evento) => !anteriores.has(evento.id) && evento.puedeDeshacer)
            : [];
          const nuevo = accion.seDeshace ? accion.eventoDeshacer?.(nuevos, objetivo) : null;
          const resultado = { objetivo_id: objetivo.id, estado: "aplicada" as const, razon: null, evento_id: nuevo?.id ?? null, aviso: avisoDe(aplicacion), creados: accion.creados(aplicacion, objetivo) };
          await anotarFila(tx, guardada.id, resultado);
          return { fila: resultado, diferido: diferidoDe(aplicacion) };
        }), { origen: "mcp" });
        let fila: z.output<typeof filaResultado> = aplicado.fila;
        if (aplicado.diferido) {
          let pendiente = false;
          try {
            pendiente = (await aplicado.diferido(contexto.db)).pendiente;
          } catch {
            pendiente = true;
          }
          if (pendiente) {
            fila = {
              ...fila,
              aviso: "La cita en Calendly no se pudo cancelar; quedó pendiente y el deal tiene una nota para reintentar.",
            };
            await anotarFila(contexto.db, guardada.id, fila);
          }
        }
        filas.push(fila);
      } catch (error) {
        if (!esRechazo(error)) {
          try {
            // Deja escrito qué filas no se aplicaron, para que repetir la confirmación lo diga de una vez.
            for (const pendiente of objetivos) {
              const vistaPendiente = vistas.get(pendiente.id);
              await anotarFilaSinResultado(contexto.db, guardada.id, vistaPendiente?.se_puede_aplicar
                ? noSeAplico(accion, pendiente)
                : rechazadaPorLaVista(pendiente.id, vistaPendiente));
            }
          } catch {
            // Si la base tampoco deja anotar, el margen de la primera confirmación lo resuelve solo.
          }
        }
        const falla = mensajeDeError(error);
        const reservada = error instanceof ReservaSinRegistrar;
        const fila = {
          objetivo_id: objetivo.id,
          estado: "rechazada" as const,
          razon: reservada ? "El CRM no alcanzó a registrar la cita." : falla.mensaje,
          evento_id: null,
          aviso: reservada ? falla.mensaje : null,
          creados: [],
        };
        await anotarFilaSinResultado(contexto.db, guardada.id, fila);
        filas.push(fila);
      }
    }
    return respuestaDeConfirmacion(guardada.id, filas, vistas);
  },
};
