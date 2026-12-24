import { z } from "zod";
import { configuraPrograma } from "@/lib/auth/roles";
import { leerProgramaGeneralParaAccion } from "@/lib/catalogo/configuracion-para-accion";
import {
  activarFuente, crearFuente, desactivarFuente, editarFuente, marcarFuentePrincipal, type EntradaFuente, type FuenteVista,
} from "@/lib/catalogo/fuentes";
import { huellaDeFuentes, resolverFuenteParaAccion, resumenDeFuente } from "@/lib/catalogo/fuentes-para-accion";
import { PROVEEDORES_FORMULARIO } from "@/lib/catalogo/fuentes-webhook";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { esquemaUrlHttps } from "@/lib/enlaces/guardados";
import { ErrorDeApp } from "@/lib/errors";
import { enlaceDeTab } from "@/lib/mcp/enlaces";
import { ensayar } from "./ensayo";
import { sinCreados, type CreadoMcp } from "./creados";
import { argumentoDeMapeo, CAMPOS_VALIDOS, cambiosDeMapeo } from "./mapeo";
import { programaDelPedido } from "./programa-del-pedido";
import type { AccionMcp, AplicacionAccionMcp, ObjetivoAccionMcp } from "./tipos";
import { MARCA_DE_EJEMPLO, SIN_LOTE_POR_VALOR, llaveDelObjetivo } from "./tipos";

/**
 * Las fuentes de un programa (formularios y hojas) en la pestaña Programa. Llaman las MISMAS funciones que la pantalla
 * (`lib/catalogo/fuentes.ts`): permiso, acceso al programa, reglas y rastro con origen mcp viven allá. Capacidad y puerta: las
 * de la pestaña Programa.
 *
 * Ninguna recibe ni devuelve el secreto del formulario: solo se dice si está configurado, y generarlo o pegarlo se hace en la
 * app. Activar una hoja (o editarla activa) la prueba contra Google al preparar y al confirmar, igual que la pantalla.
 */

const actorDeLib = (actor: ActorDeMovimiento) => ({ id: actor.userId, rol: actor.rol });
const ORIGEN = { origen: "mcp" } as const;
const SECRETO_EN_LA_APP = "Su secreto se genera o se pega en la app, en Programa: por aquí nunca se pide ni se muestra.";

const nombre = z.string().trim().min(1, "El nombre es obligatorio.").max(120, "Máximo 120 caracteres.");
const urlPublica = esquemaUrlHttps("La URL del formulario no es válida.");
const horas = z.number().int("Horas enteras.").min(1, "Mínimo 1 hora.");
const camposEditables = {
  proveedor: z.enum(PROVEEDORES_FORMULARIO, "Elige el proveedor del formulario.").optional().describe("De qué servicio es el formulario. Solo para un formulario."),
  hoja_id: z.string().trim().min(1, "El ID de la hoja es obligatorio.").max(200, "Máximo 200 caracteres.").optional()
    .describe("Id de la hoja de Google, el que va en su enlace. Solo para una hoja."),
  pestana: z.string().trim().min(1, "La pestaña es obligatoria.").max(200, "Máximo 200 caracteres.").optional()
    .describe("Nombre de la pestaña de la hoja. Solo para una hoja."),
  rango: z.string().trim().min(1, "Escribe el rango.").max(50, "Máximo 50 caracteres.").optional()
    .describe("Columnas que se leen, como A1:BZ. Solo para una hoja."),
  mapeo_columnas: argumentoDeMapeo.optional()
    .describe(`Los ajustes propios de esta fuente: campo del CRM → texto de la pregunta o encabezado (uno o varios). Es la lista COMPLETA que queda: lo que no venga vuelve a la plantilla del lead del programa. ${CAMPOS_VALIDOS}`),
  umbral_sin_respuesta_horas: horas.optional().describe("Horas sin recibir nada para marcarla «sin respuestas»."),
  umbral_muerta_horas: horas.optional().describe("Horas sin recibir nada para darla por muerta; mayor que el anterior."),
};
const fuentePedida = z.string().trim().min(1, "Di cuál fuente.").max(120, "Máximo 120 caracteres.")
  .describe("La fuente del programa: su nombre, o su id si dos se llaman igual.");

type CamposEditables = z.output<z.ZodObject<typeof camposEditables>>;
type Tipo = "formulario" | "hoja";

/** `lib/` descarta en silencio lo que no es del tipo de la fuente; aquí se dice, para no prometer un cambio que no ocurre. */
function exigirCamposDelTipo(tipo: Tipo, campos: CamposEditables): void {
  if (tipo === "hoja" && campos.proveedor !== undefined) throw new ErrorDeApp("Una hoja no tiene proveedor.", 400);
  if (tipo === "formulario" && (campos.hoja_id ?? campos.pestana ?? campos.rango) !== undefined) {
    throw new ErrorDeApp("Un formulario no tiene hoja, pestaña ni rango.", 400);
  }
}

async function ubicarPrograma(db: Db, objetivo: ObjetivoAccionMcp) {
  const programa = await leerProgramaParaAccion(db, objetivo.id);
  return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
}

const comunes = {
  puede: (contexto) => configuraPrograma(contexto.rol),
  puerta: "ficha",
  objetivoAusente: "No existe ese programa.",
  ubicar: ubicarPrograma,
  huella: (db, objetivo, opciones) => huellaDeFuentes(db, objetivo.id, opciones?.bloquear),
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_VALOR,
  efectoExterno: false,
} satisfies Partial<AccionMcp>;

// ───────────────────────────────────────────── crear

const argumentosCrear = z.object({
  programa_id: programaDelPedido,
  nombre: nombre.describe("Nombre de la fuente (máximo 120 caracteres)."),
  tipo: z.enum(["formulario", "hoja"], "Elige formulario u hoja.").describe("formulario: sus envíos llegan solos por webhook. hoja: una hoja de Google. No se cambia después."),
  ...camposEditables,
  url_publica: urlPublica.optional().describe("El enlace donde la gente llena el formulario (https). Hace falta para que sea la principal."),
}).strict();

interface ObjetivoCrear extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentosCrear>;
}

async function ejecutarCrear(db: Db, actor: ActorDeMovimiento, { id, datos }: ObjetivoCrear): Promise<FuenteVista> {
  exigirCamposDelTipo(datos.tipo, datos);
  const comun = {
    programId: id,
    nombre: datos.nombre,
    mapeoColumnas: datos.mapeo_columnas,
    urlPublica: datos.url_publica,
    umbralSinRespuestaHoras: datos.umbral_sin_respuesta_horas,
    umbralMuertaHoras: datos.umbral_muerta_horas,
  };
  if (datos.tipo === "formulario") {
    if (!datos.proveedor) throw new ErrorDeApp(`Di el proveedor del formulario: ${PROVEEDORES_FORMULARIO.join(" o ")}.`, 400);
    return crearFuente(db, actorDeLib(actor), { ...comun, tipo: "webhook", proveedor: datos.proveedor }, ORIGEN);
  }
  if (!datos.hoja_id || !datos.pestana) throw new ErrorDeApp("Una hoja necesita su id y su pestaña.", 400);
  return crearFuente(db, actorDeLib(actor), { ...comun, tipo: "google_sheet", sheetId: datos.hoja_id, tab: datos.pestana, rango: datos.rango }, ORIGEN);
}

/** Qué falta para que la fuente nueva reciba envíos. */
async function siguientePaso(db: Db, { id, datos }: ObjetivoCrear): Promise<string> {
  if (datos.tipo === "hoja") return "Queda inactiva: actívala con activar_fuente, que primero prueba la hoja.";
  const programa = await leerProgramaGeneralParaAccion(db, id);
  return `Queda inactiva: para recibir envíos necesita su secreto. ${SECRETO_EN_LA_APP}${programa ? ` ${enlaceDeTab(programa.slug, "programa")}` : ""}`;
}

export const crearFuenteMcp: AccionMcp<typeof argumentosCrear, { fuente: FuenteVista } & AplicacionAccionMcp> = {
  ...comunes,
  clave: "crear_fuente",
  titulo: "Crear una fuente de un programa",
  cuandoUsarla: "Cuando administración conecta un formulario o una hoja nueva a un programa. Nace inactiva. El secreto de un formulario no se maneja por aquí: se genera o se pega en la app, y después se activa con activar_fuente.",
  argumentos: argumentosCrear,
  ejemplo: {
    nombre: `${MARCA_DE_EJEMPLO} Formulario de la página`,
    tipo: "formulario",
    proveedor: PROVEEDORES_FORMULARIO[0],
    url_publica: "https://ejemplo.com/formulario",
  },
  objetivos: (entrada) => [{ id: entrada.programa_id, datos: entrada }],
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoCrear;
    const prueba = await ensayar(db, (tx) => ejecutarCrear(tx, actor, objetivo));
    return {
      antes: null,
      despues: prueba.ok ? resumenDeFuente(prueba.resultado) : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        ...(prueba.ok ? { aviso: await siguientePaso(db, objetivo) } : {}),
        resumen: prueba.ok
          ? `crear la fuente ${describir(prueba.resultado)}`
          : `crear la fuente «${objetivo.datos.nombre}» (${objetivo.datos.tipo})`,
      },
    };
  },
  async aplicar(db, actor, base) {
    const objetivo = base as ObjetivoCrear;
    return { fuente: await ejecutarCrear(db, actor, objetivo), avisos: [await siguientePaso(db, objetivo)] };
  },
  creados: ({ fuente }): CreadoMcp[] => [{ tipo: "fuente", id: String(fuente.id) }],
  comoRevertir: "Una fuente nueva nace inactiva: mientras no se active, no recibe nada.",
};

// ───────────────────────────────────────────── editar

const argumentosEditar = z.object({
  programa_id: programaDelPedido,
  fuente: fuentePedida,
  nombre: nombre.optional().describe("El nombre nuevo (máximo 120 caracteres)."),
  ...camposEditables,
  url_publica: urlPublica.nullable().optional().describe("El enlace donde la gente llena el formulario (https). Null lo quita, salvo en la principal."),
}).strict();

interface ObjetivoEditar extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentosEditar>;
}

/** Cómo lee la persona cada dato de `resumenDeFuente`; el mapeo se nombra campo por campo aparte. */
const ETIQUETA = {
  nombre: "Nombre",
  tipo: "Tipo",
  proveedor: "Proveedor",
  hoja_id: "Hoja",
  pestana: "Pestaña",
  rango: "Rango",
  url_publica: "Enlace del formulario",
  umbral_sin_respuesta_horas: "Horas para «sin respuestas»",
  umbral_muerta_horas: "Horas para darla por muerta",
} as const;

const datoDe = (fuente: FuenteVista, campo: string) =>
  String((resumenDeFuente(fuente) as Record<string, unknown>)[campo] ?? "ninguno");

function describir(fuente: FuenteVista): string {
  const datos = Object.entries(ETIQUETA).filter(([campo]) => campo !== "nombre" && campo in resumenDeFuente(fuente));
  return [
    `«${fuente.nombre}»`,
    ...datos.map(([campo, etiqueta]) => `${etiqueta}: ${datoDe(fuente, campo)}`),
    ...cambiosDeMapeo({}, fuente.mapeoColumnas),
  ].join("; ");
}

function cambiosDeFuente(antes: FuenteVista, despues: FuenteVista): string[] {
  return [
    ...Object.entries(ETIQUETA)
      .filter(([campo]) => datoDe(antes, campo) !== datoDe(despues, campo))
      .map(([campo, etiqueta]) => `${etiqueta}: ${datoDe(antes, campo)} → ${datoDe(despues, campo)}`),
    ...cambiosDeMapeo(antes.mapeoColumnas, despues.mapeoColumnas),
  ];
}

async function ejecutarEditar(db: Db, actor: ActorDeMovimiento, { id, datos }: ObjetivoEditar) {
  const actual = await resolverFuenteParaAccion(db, id, datos.fuente);
  const esFormulario = actual.tipo === "webhook";
  exigirCamposDelTipo(esFormulario ? "formulario" : "hoja", datos);
  // `editarFuente` reemplaza la ficha entera, como el formulario de la pantalla: lo que no viene sale de la fila actual.
  const entrada = {
    programId: id,
    nombre: datos.nombre ?? actual.nombre,
    tipo: actual.tipo,
    rango: datos.rango ?? actual.rango,
    mapeoColumnas: datos.mapeo_columnas ?? actual.mapeoColumnas ?? {},
    urlPublica: datos.url_publica,
    umbralSinRespuestaHoras: datos.umbral_sin_respuesta_horas,
    umbralMuertaHoras: datos.umbral_muerta_horas,
    ...(esFormulario
      ? { proveedor: datos.proveedor ?? actual.proveedor }
      : { sheetId: datos.hoja_id ?? actual.sheetId, tab: datos.pestana ?? actual.tab }),
  } as EntradaFuente;
  const fuente = await editarFuente(db, actorDeLib(actor), actual.id, entrada, ORIGEN);
  const cambios = cambiosDeFuente(actual, fuente);
  if (cambios.length === 0) throw new ErrorDeApp("La fuente ya tiene esos datos: no cambia nada.", 409);
  return { fuente, cambios };
}

export const editarFuenteMcp: AccionMcp<typeof argumentosEditar, Awaited<ReturnType<typeof ejecutarEditar>>> = {
  ...comunes,
  clave: "editar_fuente",
  titulo: "Editar una fuente de un programa",
  cuandoUsarla: "Cuando cambian los datos de una fuente: su nombre, su enlace, qué pregunta alimenta cada campo, su hoja o cuántas horas aguanta en silencio. Manda solo lo que cambia. No cambia su tipo, su programa ni su secreto (eso va en la app). El mapeo se reemplaza entero: lee antes el actual (sources.mapeo_columnas, por consultar_datos).",
  argumentos: argumentosEditar,
  ejemplo: {
    fuente: "Formulario de la página",
    mapeo_columnas: { telefono: `${MARCA_DE_EJEMPLO} Tu número de WhatsApp` },
  },
  objetivos: (entrada) => [{ id: entrada.programa_id, datos: entrada }],
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoEditar;
    const { actual, prueba } = await ensayarSobreFuente(db, objetivo.id, objetivo.datos.fuente, (tx) => ejecutarEditar(tx, actor, objetivo));
    return {
      antes: actual && resumenDeFuente(actual),
      despues: prueba.ok ? resumenDeFuente(prueba.resultado.fuente) : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: { resumen: `editar la fuente «${actual?.nombre ?? objetivo.datos.fuente}»: ${prueba.ok ? prueba.resultado.cambios.join("; ") : "sin cambios"}` },
    };
  },
  aplicar: (db, actor, objetivo) => ejecutarEditar(db, actor, objetivo as ObjetivoEditar),
  creados: sinCreados,
  comoRevertir: "Se vuelve a editar con los datos anteriores; la vista previa los muestra en «antes».",
};

// ───────────────────────────────────────────── activar, desactivar y marcar principal

const argumentosDeFuente = z.object({ programa_id: programaDelPedido, fuente: fuentePedida }).strict();

interface ObjetivoFuente extends ObjetivoAccionMcp {
  fuente: string;
}

/** La fuente como está y el ensayo del cambio. Una fuente que no existe o es ambigua es la razón del ensayo, no un fallo. */
async function ensayarSobreFuente<T>(db: Db, programId: string, pedida: string, ejecutar: (tx: Db) => Promise<T>) {
  const actual = await ensayar(db, (tx) => resolverFuenteParaAccion(tx, programId, pedida));
  if (!actual.ok) return { actual: null, prueba: actual };
  return { actual: actual.resultado, prueba: await ensayar(db, ejecutar) };
}

function cambioDeEstado(propia: {
  /** Cuándo la fuente ya está como se pide. */
  yaEsta: (fuente: FuenteVista) => boolean;
  razonSiYaEsta: string;
  resumen: (fuente: FuenteVista) => string;
  ejecutar: typeof activarFuente;
} & Pick<AccionMcp, "clave" | "titulo" | "cuandoUsarla" | "comoRevertir">): AccionMcp<typeof argumentosDeFuente, FuenteVista> {
  const { yaEsta, razonSiYaEsta, resumen, ejecutar, ...textos } = propia;
  const escribir = async (db: Db, actor: ActorDeMovimiento, { id, fuente }: ObjetivoFuente) => {
    const actual = await resolverFuenteParaAccion(db, id, fuente);
    if (yaEsta(actual)) throw new ErrorDeApp(razonSiYaEsta, 409);
    return ejecutar(db, actorDeLib(actor), actual.id, ORIGEN);
  };
  return {
    ...comunes,
    ...textos,
    argumentos: argumentosDeFuente,
    ejemplo: { fuente: "Formulario de la página" },
    objetivos: (entrada) => [{ id: entrada.programa_id, fuente: entrada.fuente }],
    async revisar(db, actor, base) {
      const objetivo = base as ObjetivoFuente;
      const { actual, prueba } = await ensayarSobreFuente(db, objetivo.id, objetivo.fuente, (tx) => escribir(tx, actor, objetivo));
      return {
        antes: actual && resumenDeFuente(actual),
        despues: prueba.ok ? resumenDeFuente(prueba.resultado) : null,
        sePuedeAplicar: prueba.ok,
        razon: prueba.ok ? null : prueba.razon,
        detalle: { resumen: actual ? resumen(actual) : `${textos.titulo.toLowerCase()}: «${objetivo.fuente}»` },
      };
    },
    aplicar: (db, actor, objetivo) => escribir(db, actor, objetivo as ObjetivoFuente),
    creados: sinCreados,
  };
}

export const activarFuenteMcp = cambioDeEstado({
  clave: "activar_fuente",
  titulo: "Activar una fuente de un programa",
  cuandoUsarla: "Cuando una fuente debe empezar a recibir. Un formulario necesita antes su secreto, que se genera o se pega en la app. Una hoja se prueba en el momento: si falta una columna obligatoria, no se activa y la respuesta dice cuál.",
  yaEsta: (fuente) => fuente.activo,
  razonSiYaEsta: "La fuente ya está activa: no cambia nada.",
  resumen: (fuente) => `activar la fuente «${fuente.nombre}»: ${fuente.tipo === "webhook" ? "los envíos de este formulario empiezan a entrar al CRM" : "queda conectada a su hoja"}`,
  ejecutar: activarFuente,
  comoRevertir: "Se desactiva con desactivar_fuente.",
});

export const desactivarFuenteMcp = cambioDeEstado({
  clave: "desactivar_fuente",
  titulo: "Desactivar una fuente de un programa",
  cuandoUsarla: "Cuando una fuente debe dejar de recibir. Conserva lo que ya entró. La principal no se desactiva: antes marca otra con marcar_fuente_principal.",
  yaEsta: (fuente) => !fuente.activo,
  razonSiYaEsta: "La fuente ya está inactiva: no cambia nada.",
  resumen: (fuente) => `desactivar la fuente «${fuente.nombre}»: ${fuente.tipo === "webhook" ? "los envíos nuevos de este formulario se rechazan y no quedan guardados" : "deja de estar conectada a su hoja"}; lo que ya entró se conserva`,
  ejecutar: desactivarFuente,
  comoRevertir: "Se activa de nuevo con activar_fuente; lo que se rechazó mientras tanto no se recupera por aquí.",
});

export const marcarFuentePrincipalMcp = cambioDeEstado({
  clave: "marcar_fuente_principal",
  titulo: "Marcar la fuente principal de un programa",
  cuandoUsarla: "Cuando cambia a qué formulario llevan los links que el CRM genera para el programa. Debe estar activa y tener su enlace. La que era principal deja de serlo.",
  yaEsta: (fuente) => fuente.principal,
  razonSiYaEsta: "La fuente ya es la principal: no cambia nada.",
  resumen: (fuente) => `marcar «${fuente.nombre}» como la fuente principal: los links nuevos del programa llevan a ${fuente.urlPublica ?? "su formulario"}, y la anterior deja de ser la principal`,
  ejecutar: marcarFuentePrincipal,
  comoRevertir: "Se vuelve a marcar la anterior con esta misma acción.",
});
