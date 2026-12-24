import { z } from "zod";
import { ACCIONES, accionPorClave, CLAVES_DE_ACCION } from "@/lib/mcp/acciones";
import { DEAL_AUSENTE } from "@/lib/deals/alcance";
import { MARCA_DE_EJEMPLO, usaValoresDeEjemplo } from "@/lib/mcp/acciones/tipos";
import { TIPOS_DE_CREADO } from "@/lib/mcp/acciones/creados";
import { avisandoReservaSinRegistrar, ReservaSinRegistrar } from "@/lib/deals/agendar-llamada";
import { estadoParaAccionDeal } from "@/lib/deals/estado-para-accion";
import { eventosDeshacibles } from "@/lib/deshacer/deshacer";
import { ErrorDeApp } from "@/lib/errors";
import type { EtapaDeal } from "@/lib/deals/etapas";
import { esPrimeraVenta, MovimientoRechazado } from "@/lib/deals/mover-etapa";
import { programaDeLaFichaPorId, programaEnAlcance } from "@/lib/auth/alcance";
import { programaOperativo } from "@/lib/auth/operacion";
import { alcanceDeDealsDeRol, dealVisiblePara, type AlcanceDeals } from "@/lib/auth/alcance-deals";
import { anotarFila, anotarFilaSinResultado, guardarVistaPrevia, leerVistaPreviaConfirmada, resultadosPorFila, tomarVistaPrevia } from "@/lib/mcp/vistas-previas";
import { cambioAgrupable, CORTE_DE_LA_CONFIRMACION_MS, errorDeLoteRepetido, exigirColumnas, exigirLlavesSinRepetir, exigirTiempoDePreparacion, exigirLote, filaInvalida, filasDeLaSeleccion, leerColumnasJson, leerLoteGuardado, textoDeLote, type FilaInvalida } from "@/lib/mcp/lotes";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { analizarEntrada, MENSAJE_DE_CHOQUE, MENSAJE_DE_DESBORDE, type AnalisisDeEntrada } from "@/lib/mcp/entrada-invalida";
import { esChoqueDeCambios, esDesbordeNumerico } from "@/lib/db/errores";
import { negacionPorRol, negacionSinEscritura, type ContextoMcp, type Herramienta } from "./tipos";
import { campoPrograma, programaDeLaFichaMcp, programaOperativoMcp, programaVisible } from "./programa";
import { cambioDeEtapa, cambiosDeDinero, fraseDeDinero, montosSinMoneda, unir } from "@/lib/mcp/acciones/resumen";
import { CONCEPTOS_DE_DINERO, TOPE_DE_LOTE_POR_ACCION, type AccionMcp, type AplicacionAccionMcp, type ObjetivoAccionMcp, type UbicacionDeObjetivoMcp } from "@/lib/mcp/acciones/tipos";

const claveAccion = z.enum(CLAVES_DE_ACCION);
const argumentosDeAccion = z.record(z.string(), z.unknown());
const entradaPreparar = z.object({
  programa: campoPrograma,
  accion: claveAccion,
  argumentos: argumentosDeAccion.optional().describe("Los argumentos de un solo objetivo, con el esquema de la acción."),
  lote: z.array(argumentosDeAccion).min(1).optional()
    .describe(`Varios objetivos de la misma acción: una lista de argumentos, uno por fila, hasta ${TOPE_DE_LOTE_POR_ACCION}. Cada registro va una sola vez.`),
  seleccion: z.object({
    sql: z.string().min(1).max(8_000).describe("Un SELECT como el de consultar_datos. Cada columna es un argumento de la acción: SELECT id AS deal_id FROM ..."),
    argumentos: argumentosDeAccion.default({}).describe("Los argumentos comunes a todas las filas; una columna del SELECT con el mismo nombre los reemplaza."),
  }).strict().optional().describe("Las filas que escoge un SELECT, cada una con los argumentos comunes."),
}).strict();
const entradaConfirmar = z.object({ id: z.string().uuid("Vista previa inválida.") }).strict();

const montoDeLaVista = z.object({
  valor: z.number().describe("El monto."),
  moneda: z.string().describe("Su moneda, por ejemplo USD."),
  legible: z.string().describe("El monto como lo lee una persona, con su moneda."),
}).strict();
const cambioDeDinero = z.object({
  concepto: z.enum(Object.keys(CONCEPTOS_DE_DINERO) as [keyof typeof CONCEPTOS_DE_DINERO, ...(keyof typeof CONCEPTOS_DE_DINERO)[]]).describe("Qué dinero cambia: valor_vendido, descuento, saldo o comision."),
  nombre: z.string().describe("El concepto como lo lee una persona."),
  antes: montoDeLaVista.nullable().describe("El monto antes; null si no se puede calcular (no es cero)."),
  despues: montoDeLaVista.nullable().describe("El monto después; null si no se puede calcular (no es cero)."),
}).strict();
const filaVista = z.object({
  objetivo_id: z.string().uuid().describe("Identificador opaco del deal revisado."),
  nombre: z.string().describe("Nombre de la persona del deal, o Sin nombre."),
  antes: z.record(z.string(), z.unknown()).nullable().describe("Estado relevante antes de la acción."),
  despues: z.record(z.string(), z.unknown()).nullable().describe("Estado esperado después de la acción."),
  se_puede_aplicar: z.boolean().describe("Si esta fila cumple hoy permisos y requisitos."),
  razon: z.string().nullable().describe("Motivo legible por el que la fila no se podrá aplicar."),
  efecto_externo: z.boolean().describe("Si la acción contactará un servicio fuera del CRM."),
  que_hace_afuera: z.string().optional().describe("Solo si efecto_externo: qué hará fuera del CRM (reservar o cancelar una cita en Calendly, programar la lectura de Grain)."),
  dinero: z.array(cambioDeDinero).optional().describe("El dinero que cambia esta fila, cada monto con su moneda; solo lo que cambia."),
  aviso: z.string().optional().describe("Advertencia adicional de la vista previa."),
  detalle: z.record(z.string(), z.unknown()).optional().describe("Requisitos y explicación adicional de la revisión."),
}).strict();
const salidaPreparar = z.object({
  id: z.string().uuid().describe("Identificador de uso único de la vista previa."),
  vence_en: z.string().datetime().describe("Instante hasta el que puede confirmarse la vista previa."),
  accion: z.string().describe("Clave estable de la acción revisada."),
  filas: z.array(filaVista).describe("Resultado de la revisión por deal."),
  invalidas: z.array(filaInvalida).optional().describe("Solo en un lote: las filas cuyos argumentos no sirven; no se revisaron ni se aplicarán."),
  como_confirmar: z.string().describe("Instrucción para confirmar después del sí explícito."),
  texto_para_la_persona: z.string().describe("Resumen legible que debe mostrarse antes de confirmar."),
}).strict();
const filaCreado = z.object({
  tipo: z.enum(TIPOS_DE_CREADO).describe("Qué es el registro creado: persona (el lead_id de crear_deal), deal, llamada, abono, devolucion, actividad, sku, linea (de un deal), cohorte, objetivo, valor_de_catalogo, programa, fuente, plataforma (de pago), enlace_de_pago o cuenta_meta."),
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
  invalidas: z.array(filaInvalida).optional().describe("Solo en un lote: las filas cuyos argumentos no servían; no se aplicaron."),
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

type AnalisisDeArgumentos = AnalisisDeEntrada<z.output<AccionMcp["argumentos"]>>;
type ArgumentosInvalidos = Extract<AnalisisDeArgumentos, { success: false }>;

function errorDeArgumentos(analisis: ArgumentosInvalidos): ErrorDeApp {
  const primera = analisis.error.issues[0];
  // El primer tramo de la ruta es un campo del esquema; los siguientes pueden ser llaves libres de un record.
  const raiz = typeof primera?.path[0] === "string" && primera.code !== "unrecognized_keys" ? `.${primera.path[0]}` : "";
  return new ErrorDeApp(analisis.mensaje, 400, `argumentos${raiz}`);
}

/**
 * Por qué esta llamada no puede usar una acción, y cuáles sí tiene: si el rol la tiene pero la llamada no escribe, lo dice
 * `negacionSinEscritura`; si no, lista las acciones del rol, derivadas de su `puede`. La usan `preparar_accion` y `capacidades`.
 */
export function negacionDeAccion(clave: string, contexto: ContextoMcp): ErrorDeApp {
  const accion = accionPorClave(clave);
  if (accion?.puede(contexto) && !contexto.escritura) return negacionSinEscritura(contexto, `la acción ${clave}`);
  const disponibles = accionesPermitidas({ ...contexto, escritura: true }).map((permitida) => permitida.clave);
  return negacionPorRol(contexto, { articulo: "esa acción", nombre: clave, plural: "Acciones" }, disponibles, "accion_por_rol");
}

const esRechazo = (error: unknown): error is MovimientoRechazado | ErrorDeApp => error instanceof MovimientoRechazado || error instanceof ErrorDeApp;

/** La falla que se le puede explicar a la persona; null si es interna. */
function fallaExplicable(error: unknown): { mensaje: string; status: number } | null {
  if (esRechazo(error)) return { mensaje: error.message, status: error.status };
  // Lo que la base rechaza por su tamaño es un valor de la persona, no una falla interna.
  if (esDesbordeNumerico(error)) return { mensaje: MENSAJE_DE_DESBORDE, status: 400 };
  if (esChoqueDeCambios(error)) return { mensaje: MENSAJE_DE_CHOQUE, status: 409 };
  return null;
}

function mensajeDeError(error: unknown): { mensaje: string; status: number } {
  const falla = fallaExplicable(error);
  if (!falla) throw error;
  return falla;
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
function textoDeFila(fila: {
  nombre: string;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  detalle?: Record<string, unknown>;
  dinero?: z.output<typeof cambioDeDinero>[];
}): string {
  const resumen = typeof fila.detalle?.resumen === "string" ? fila.detalle.resumen : null;
  const { etapa: antes } = fila.antes ?? {};
  const { etapa: despues } = fila.despues ?? {};
  const etapa = typeof antes === "string" && typeof despues === "string" && antes !== despues ? cambioDeEtapa(antes, despues) : null;
  const dinero = (fila.dinero ?? []).map(fraseDeDinero).filter((frase) => !resumen?.includes(frase));
  return unir([fila.nombre, unir([resumen, ...dinero, etapa && !resumen?.includes(etapa) && `etapa ${etapa}`])], ": ");
}

/** Lo que cambia en una fila, sin el nombre: lo que agrupa los cambios de un lote. */
const cambioDeFila = (fila: Parameters<typeof textoDeFila>[0]) => cambioAgrupable(fila, textoDeFila({ ...fila, nombre: "" }));

/** Lo que hace afuera la primera venta de un deal: la única definición del texto, en el aviso y en `que_hace_afuera`. */
const QUE_HACE_AFUERA_DE_LA_VENTA = "La primera vez que un deal queda vendido se avisa a Customer Success y la compra se reporta a Meta, salvo una cortesía o un programa con ese reporte apagado.";

/** El aviso de una fila que deja el deal vendido por primera vez: sale de `que_hace_afuera`, que la fila trae de `esPrimeraVenta`. */
function avisoDeVenta(fila: { se_puede_aplicar: boolean; que_hace_afuera?: string }): string {
  return fila.se_puede_aplicar && fila.que_hace_afuera?.includes(QUE_HACE_AFUERA_DE_LA_VENTA) ? ` ${QUE_HACE_AFUERA_DE_LA_VENTA}` : "";
}

/** Los avisos van después de un punto: pegados al estado se leían como parte de la frase. */
function conAvisos(texto: string, avisos: string[]): string {
  return avisos.length ? `${texto}. ${avisos.join(" ")}` : texto;
}

function avisosDeFila(fila: z.output<typeof filaVista>): string[] {
  return [avisoDeVenta(fila).trim(), fila.aviso, typeof fila.detalle?.aviso === "string" ? fila.detalle.aviso : null]
    .filter((aviso): aviso is string => Boolean(aviso));
}

interface Objetivos {
  /** Lo que se guarda en la vista previa: los argumentos de un objetivo, o el lote con sus filas inválidas. */
  guardar: unknown;
  objetivos: ObjetivoAccionMcp[];
  /** Nulo si no es un lote. */
  invalidas: FilaInvalida[] | null;
  /** La fila del lote de cada objetivo, por id en minúsculas; sin lote, su posición. */
  filaDe?: ReadonlyMap<string, number>;
}

/**
 * Las filas de un lote: cada una con el esquema de la acción. Una inválida queda anotada con su razón y las demás siguen,
 * salvo que ninguna sirva. Un registro repetido se rechaza aquí: aplicar la primera fila cambia la huella de la segunda.
 */
function objetivosDelLote(accion: AccionMcp, crudas: Record<string, unknown>[], analizar: (crudo: Record<string, unknown>) => AnalisisDeArgumentos, tope: number): Objetivos {
  const validas: unknown[] = [];
  const invalidas: FilaInvalida[] = [];
  const objetivos: ObjetivoAccionMcp[] = [];
  const filaDe = new Map<string, number>();
  let primerError: ArgumentosInvalidos | null = null;
  crudas.forEach((cruda, i) => {
    const fila = i + 1;
    const analisis = analizar(cruda);
    if (!analisis.success) {
      primerError ??= analisis;
      invalidas.push({ fila, razon: analisis.mensaje });
      return;
    }
    let propios: ObjetivoAccionMcp[];
    try {
      propios = accion.objetivos(analisis.data);
    } catch (error) {
      invalidas.push({ fila, razon: mensajeDeError(error).mensaje });
      return;
    }
    for (const objetivo of propios) {
      const anterior = filaDe.get(objetivo.id.toLowerCase());
      if (anterior !== undefined) throw errorDeLoteRepetido(anterior, fila);
      filaDe.set(objetivo.id.toLowerCase(), fila);
    }
    validas.push(analisis.data);
    objetivos.push(...propios);
  });
  if (validas.length === 0) throw primerError ? errorDeArgumentos(primerError) : new ErrorDeApp(invalidas[0].razon, 400, "argumentos");
  exigirLote({ tope }, objetivos.length);
  return { guardar: { lote: validas, invalidas }, objetivos, invalidas, filaDe };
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

export const prepararAccionMcp: Herramienta<typeof entradaPreparar, typeof salidaPreparar> = {
  nombre: "preparar_accion",
  titulo: "Preparar una acción",
  descripcion: "Úsala cuando una persona pida cambiar algo. Revisa permisos y requisitos, muestra el antes y el después y guarda una vista previa por diez minutos; no modifica datos del negocio. " +
    "Un objetivo va en argumentos. Varios de la misma acción van en una sola llamada: en lote, una lista de argumentos " +
    "(lote: [{ \"deal_id\": \"…\" }, { \"deal_id\": \"…\" }]), o en seleccion, un SELECT como el de consultar_datos cuyas columnas son argumentos, " +
    "más los argumentos comunes (seleccion: { \"sql\": \"SELECT id AS deal_id FROM … WHERE …\", \"argumentos\": { \"id_del_usuario\": \"…\" } }). " +
    `Hasta ${TOPE_DE_LOTE_POR_ACCION} filas, cada registro una sola vez; una fila inválida se informa y las demás siguen. Si la acción no va en lote, el error dice por qué.`,
  entrada: entradaPreparar,
  salida: salidaPreparar,
  puede: (contexto) => contexto.escritura && accionesPermitidas(contexto).length > 0,
  soloLectura: true,
  async ejecutar(contexto, pedido) {
    const inicio = Date.now();
    const accion = accionPorClave(pedido.accion);
    if (!accion) throw new ErrorDeApp("No existe esa acción.", 404, "accion");
    if (!accion.puede(contexto)) throw negacionDeAccion(pedido.accion, contexto);
    const modos = [pedido.argumentos, pedido.lote, pedido.seleccion].filter((modo) => modo !== undefined).length;
    if (modos !== 1) {
      throw new ErrorDeApp("Manda exactamente uno: argumentos (un objetivo), lote (una lista de argumentos) o seleccion (un SELECT y los argumentos comunes).", 400, "argumentos");
    }
    const tope = pedido.argumentos === undefined ? exigirLote(accion.lote, pedido.lote?.length ?? 0) : null;
    // El programa OPERATIVO (ADR 0149), el mismo resolvedor de las acciones de la app: con la
    // capacidad sola, además, membresía activa. Las acciones de administrar pasan igual (el
    // administrador opera todo programa que ve, sin consulta extra).
    const visible = accion.puerta === "ficha"
      ? await programaDeLaFichaMcp(contexto, pedido.programa)
      : accion.puerta === "alcance"
        ? await programaVisible(contexto, pedido.programa)
        : await programaOperativoMcp(contexto, pedido.programa);
    const analizar = (crudo: Record<string, unknown>) => (usaValoresDeEjemplo(crudo)
      ? (() => { throw new ErrorDeApp(`Esos valores son de ejemplo (empiezan con ${MARCA_DE_EJEMPLO}): cámbialos por los reales.`, 422, "argumentos"); })()
      : analizarEntrada(accion.argumentos, "programa_id" in accion.argumentos.shape
      ? { programa_id: visible.id, ...crudo }
      : crudo, accion.ejemplo));
    let lote: Objetivos;
    if (pedido.argumentos) {
      const analisis = analizar(pedido.argumentos);
      if (!analisis.success) throw errorDeArgumentos(analisis);
      const desplegado = await accion.desplegar?.(contexto.db, analisis.data, { userId: contexto.session.user.id, programId: visible.id }) ?? null;
      lote = desplegado
        ? objetivosDelLote(accion, desplegado, analizar, exigirLote(accion.lote, desplegado.length))
        : { guardar: analisis.data, objetivos: accion.objetivos(analisis.data), invalidas: null };
    } else if (pedido.lote) {
      lote = objetivosDelLote(accion, pedido.lote, analizar, tope!);
    } else {
      const { sql, argumentos: comunes } = pedido.seleccion!;
      const filas = await filasDeLaSeleccion(contexto, pedido.programa, sql, tope!);
      exigirColumnas(accion.argumentos, Object.keys(filas[0]), Object.keys(comunes));
      // Las columnas objeto o lista llegan como texto JSON (`consultar_datos`): se leen antes del esquema, sin tocar los comunes.
      lote = objetivosDelLote(accion, filas, (fila) => {
        const leida = leerColumnasJson(accion.argumentos, fila);
        return "error" in leida ? { success: false, error: leida.error, mensaje: leida.error.issues[0].message } : analizar({ ...comunes, ...leida.fila });
      }, tope!);
    }
    const { objetivos, invalidas, filaDe } = lote;
    const actor = actorDe(contexto);
    const alcance = alcanceDeDealsDeRol(contexto.rol, contexto.session.user.id);
    const filas: z.output<typeof filaVista>[] = [];
    const huellas = [];
    const filaDeLaLlave = new Map<string, number>();
    for (const [i, objetivo] of objetivos.entries()) {
      exigirTiempoDePreparacion(inicio, i);
      const estado = accion.ubicar
        ? await accion.ubicar(contexto.db, objetivo, actor)
        : await ubicacionVisibleDeDeal(contexto.db, alcance, objetivo.id);
      if (!estado || estado.programId !== visible.id) {
        filas.push({ objetivo_id: objetivo.id, nombre: "Sin nombre", antes: null, despues: null, se_puede_aplicar: false, razon: accion.objetivoAusente ?? DEAL_AUSENTE, efecto_externo: accion.efectoExterno });
        huellas.push({ objetivo_id: objetivo.id, huella: null });
        continue;
      }
      exigirLlavesSinRepetir(filaDeLaLlave, accion.llaveDeRepetido(objetivo, estado), filaDe?.get(objetivo.id.toLowerCase()) ?? i + 1);
      // Antes de revisar: un cambio entre las dos lecturas rechaza la confirmación en vez de aprobarse sin que nadie lo viera.
      huellas.push({ objetivo_id: objetivo.id, huella: await accion.huella(contexto.db, objetivo) });
      try {
        const revision = await accion.revisar(contexto.db, actor, objetivo);
        // Un monto sin moneda es un error de la acción, no de la persona: responde «Error interno.» y lo atrapa el test dueño.
        const sinMoneda = montosSinMoneda(revision);
        if (sinMoneda.length > 0) throw new Error(`${accion.clave}: montos sin moneda en antes o después: ${sinMoneda.join(", ")}`);
        // La primera venta del deal avisa a Customer Success y a Meta, la haga la acción que la haga: lo dice el mismo `esPrimeraVenta` del motor.
        const { etapa: etapaAntes } = revision.antes ?? {};
        const { etapa: etapaDespues } = revision.despues ?? {};
        const primeraVenta = revision.sePuedeAplicar && typeof etapaAntes === "string" && typeof etapaDespues === "string"
          && await esPrimeraVenta(contexto.db, objetivo.id, etapaAntes as EtapaDeal, etapaDespues as EtapaDeal);
        const propio = revision.efectoExterno ?? accion.efectoExterno;
        const efectoExterno = propio || primeraVenta;
        const queHaceAfuera = efectoExterno
          ? unir([propio ? revision.queHaceAfuera ?? accion.queHaceAfuera : undefined, primeraVenta && QUE_HACE_AFUERA_DE_LA_VENTA], " ")
          : undefined;
        // Una fila que no se aplicará no cambia dinero: solo se nombra el de las que sí.
        const dinero = revision.sePuedeAplicar ? cambiosDeDinero(revision.dinero) : [];
        filas.push({
          objetivo_id: objetivo.id,
          nombre: estado.nombre ?? "Sin nombre",
          antes: revision.antes,
          despues: revision.despues,
          se_puede_aplicar: revision.sePuedeAplicar,
          razon: revision.razon,
          efecto_externo: efectoExterno,
          ...(queHaceAfuera ? { que_hace_afuera: queHaceAfuera } : {}),
          ...(dinero.length > 0 ? { dinero } : {}),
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
      argumentos: lote.guardar,
      huellas,
      vistaPrevia: filas,
    });
    const texto = invalidas
      ? textoDeLote({ filas, invalidas, listaTodas: "listaTodas" in accion.lote && accion.lote.listaTodas === true, describir: textoDeFila, cambio: cambioDeFila, avisos: avisosDeFila })
      : filas.map((fila) => conAvisos(`${textoDeFila(fila)}: ${fila.se_puede_aplicar ? "se puede aplicar" : `no se podrá aplicar: ${fila.razon}`}`, avisosDeFila(fila))).join("\n");
    const estructurado = {
      id: guardada.id,
      vence_en: guardada.venceEn.toISOString(),
      accion: accion.clave,
      filas,
      ...(invalidas ? { invalidas } : {}),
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
  dinero?: z.output<typeof cambioDeDinero>[];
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

function respuestaDeConfirmacion(
  id: string,
  filas: z.output<typeof filaResultado>[],
  vistas: Map<string, VistaGuardada>,
  invalidas: FilaInvalida[] | null,
  comoDeshacerPropio?: string,
) {
  const comoDeshacer = !filas.some((fila) => fila.evento_id)
    ? null
    : comoDeshacerPropio ?? (invalidas
      ? `Para deshacer todo el lote, prepara la acción deshacer_evento con vista_previa_id ${id}; para una sola fila, con su deal_id y evento_id.`
      : "Para deshacer una fila aplicada, prepara la acción deshacer_evento con su deal_id y evento_id.");
  const estructurado = { id, filas, ...(invalidas ? { invalidas } : {}), como_deshacer: comoDeshacer };
  const texto = [
    ...filas.map((fila) => {
      const vista = vistas.get(fila.objetivo_id) ?? { nombre: "Sin nombre", antes: null, despues: null };
      return conAvisos(`${textoDeFila(vista)}: ${fila.estado.replace("_", " ")}${fila.razon ? `: ${fila.razon}` : ""}${fila.creados.length ? `; creó ${fila.creados.map((creado) => `${creado.tipo} ${creado.id}`).join(", ")}` : ""}${fila.evento_id ? "; se puede deshacer" : ""}`, fila.aviso ? [fila.aviso] : []);
    }),
    ...(invalidas ?? []).map((fila) => `Fila ${fila.fila} del lote: no se aplicó, sus argumentos no servían: ${fila.razon}`),
  ].join("\n");
  return { texto, estructurado };
}

export const confirmarCambioMcp: Herramienta<typeof entradaConfirmar, typeof salidaConfirmar> = {
  nombre: "confirmar_cambio",
  titulo: "Confirmar un cambio",
  descripcion: "Úsala cuando la persona ya dio su sí explícito a una vista previa vigente. Aplica cada fila una sola vez y explica cuáles se rechazaron y cómo deshacer las aplicadas. Si la respuesta no llega, repite la misma confirmación: devuelve lo que quedó, sin aplicar dos veces; no prepares otra. Un lote para a los 50 segundos y dice qué filas quedaron sin aplicar: esas se preparan de nuevo.",
  entrada: entradaConfirmar,
  salida: salidaConfirmar,
  puede: (contexto) => contexto.escritura && accionesPermitidas(contexto).length > 0,
  soloLectura: false,
  destructiva: true,
  async ejecutar(contexto, pedido) {
    const inicio = Date.now();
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
    const lote = leerLoteGuardado(guardada.argumentos);
    const invalidas = lote?.invalidas ?? null;
    const objetivos = (lote ? lote.lote : [guardada.argumentos]).flatMap((argumentos) => accion.objetivos(accion.argumentos.parse(argumentos)));
    const huellas = new Map((guardada.huellas as HuellaGuardada[]).map((fila) => [fila.objetivo_id, fila.huella]));
    const vistas = new Map((guardada.vistaPrevia as VistaGuardada[]).map((fila) => [fila.objetivo_id, fila]));
    const actor = actorDe(contexto);
    const alcance = alcanceDeDealsDeRol(contexto.rol, contexto.session.user.id);
    if (esReintento) {
      const guardados = resultadosPorFila(guardada.resultado, filaResultado);
      const sigueEnCurso = Date.now() - (guardada.confirmadaEn?.getTime() ?? 0) < ESPERA_DE_LA_PRIMERA_CONFIRMACION_MS;
      const filas = objetivos.map((objetivo) => guardados.get(objetivo.id) ?? (sigueEnCurso
        ? filaSinAplicar(objetivo.id, "en_curso", "La primera confirmación todavía no termina: repite esta misma en unos segundos; no prepares otra.")
        : noSeAplico(accion, objetivo)));
      return respuestaDeConfirmacion(guardada.id, filas, vistas, invalidas, accion.comoDeshacer);
    }
    const filas: z.output<typeof filaResultado>[] = [];
    for (const [i, objetivo] of objetivos.entries()) {
      if (Date.now() - inicio >= CORTE_DE_LA_CONFIRMACION_MS) {
        // Quedan anotadas: repetir la confirmación las informa y ninguna se aplica después.
        for (const pendiente of objetivos.slice(i)) {
          const vistaPendiente = vistas.get(pendiente.id);
          const fila = vistaPendiente?.se_puede_aplicar
            ? filaSinAplicar(pendiente.id, "rechazada", `No alcanzó a aplicarse: la confirmación para a los ${CORTE_DE_LA_CONFIRMACION_MS / 1000} segundos. Prepara de nuevo solo las filas que quedaron.`)
            : rechazadaPorLaVista(pendiente.id, vistaPendiente);
          await anotarFilaSinResultado(contexto.db, guardada.id, fila);
          filas.push(fila);
        }
        break;
      }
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
            throw new ErrorDeApp(accion.objetivoAusente ?? DEAL_AUSENTE, 404, "objetivo_ausente");
          }
          const actual = await accion.huella(tx, objetivo, { bloquear: true });
          if (actual == null || actual !== huellas.get(objetivo.id)) {
            throw new ErrorDeApp(accion.ubicar ? "El registro cambió desde la vista previa; prepárala de nuevo." : "El deal cambió desde la vista previa.", 409, "cambio_desde_vista_previa");
          }
          // Solo las acciones que se deshacen miran los eventos del deal; un SKU u otro objetivo que no es deal no los tiene.
          // La que trae su propio evento (una persona) lo devuelve al aplicar.
          const delDeal = accion.seDeshace && !accion.eventoDelResultado;
          const anteriores = new Set(delDeal ? (await eventosDeshacibles(tx, actor, objetivo.id)).map((evento) => evento.id) : []);
          const aplicacion = await accion.aplicar(tx, actor, objetivo, { origen: "mcp", anotarReserva, reservas });
          const nuevos = delDeal
            ? (await eventosDeshacibles(tx, actor, objetivo.id)).filter((evento) => !anteriores.has(evento.id) && evento.puedeDeshacer)
            : [];
          const eventoId = accion.seDeshace && accion.eventoDelResultado
            ? accion.eventoDelResultado(aplicacion)
            : delDeal ? accion.eventoDeshacer?.(nuevos, objetivo)?.id ?? null : null;
          const resultado = { objetivo_id: objetivo.id, estado: "aplicada" as const, razon: null, evento_id: eventoId, aviso: avisoDe(aplicacion), creados: accion.creados(aplicacion, objetivo) };
          await anotarFila(tx, guardada.id, resultado);
          return { fila: resultado, diferido: diferidoDe(aplicacion) };
        }), { origen: "mcp" });
        let fila: z.output<typeof filaResultado> = aplicado.fila;
        if (aplicado.diferido) {
          let cierre: { pendiente: boolean; aviso?: string };
          try {
            cierre = await aplicado.diferido(contexto.db);
          } catch {
            cierre = { pendiente: true };
          }
          const aviso = cierre.aviso
            ?? (cierre.pendiente ? "La cita en Calendly no se pudo cancelar; quedó pendiente y el deal tiene una nota para reintentar." : null);
          if (aviso) {
            fila = { ...fila, aviso };
            await anotarFila(contexto.db, guardada.id, fila);
          }
        }
        filas.push(fila);
      } catch (error) {
        if (!fallaExplicable(error)) {
          try {
            // Deja escrito qué filas no se aplicaron, para que repetir la confirmación lo diga de una vez: `mensajeDeError`
            // relanza el error, así que esto corre una sola vez y solo desde la fila que falló (las anteriores ya tienen resultado).
            for (const pendiente of objetivos.slice(i)) {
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
        // Un choque después de reservar en Calendly no deshace la cita: pide revisar antes de preparar otra.
        const razonDelChoque = esChoqueDeCambios(error) && accion.reservaEnCalendly?.(objetivo) ? noSeAplico(accion, objetivo).razon : null;
        const fila = {
          objetivo_id: objetivo.id,
          estado: "rechazada" as const,
          razon: reservada ? "El CRM no alcanzó a registrar la cita." : razonDelChoque ?? falla.mensaje,
          evento_id: null,
          aviso: reservada ? falla.mensaje : null,
          creados: [],
        };
        await anotarFilaSinResultado(contexto.db, guardada.id, fila);
        filas.push(fila);
      }
    }
    return respuestaDeConfirmacion(guardada.id, filas, vistas, invalidas, accion.comoDeshacer);
  },
};
