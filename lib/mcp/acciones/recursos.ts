import { z } from "zod";
import {
  borrarRecursoSiNoSeUso,
  crearRecurso,
  desactivarRecurso,
  esquemaRecurso,
  reemplazarRecurso,
} from "@/lib/catalogo/recursos";
import { esquemaUrlHttps } from "@/lib/enlaces/guardados";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import {
  huellaDeProgramaParaCrearRecurso,
  huellaDeRecurso,
  leerRecursoPorTituloParaAccion,
  resumenDeRecurso,
  titulosDeRecursosActivos,
} from "@/lib/catalogo/recursos-para-accion";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import { programaDelPedido } from "./programa-del-pedido";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { MARCA_DE_EJEMPLO, SIN_LOTE_POR_VALOR, llaveDelObjetivo } from "./tipos";

/**
 * Recursos del programa (ticket 532): los enlaces del equipo (brochure, guion, formulario). Llaman las MISMAS funciones que
 * la pantalla de Recursos (`lib/catalogo/recursos.ts`): validación (solo https), acceso al programa, historial y rastro en
 * `change_log` con origen mcp viven allá. Capacidad: `abreOperacionMcp`, la de la pantalla (`requireOperacion`, ADR 0149); un
 * closer solo toca los programas donde vende, lo decide `lib/` en cada fila. Puerta: la operativa por defecto (la pantalla de
 * Recursos es de operación). Los recursos GLOBALES (sin programa) no se tocan por el MCP: son de administración global.
 *
 * Ninguna lectura del MCP lista ids de recursos, así que se piden por lo que la pantalla muestra: el título del recurso
 * activo del programa (el índice único de la base garantiza que nombra uno solo).
 */

const titulo = esquemaRecurso.shape.titulo.describe("Título del recurso tal como lo muestra la pantalla de Recursos (máximo 120 caracteres).");
const url = esquemaUrlHttps();

const actorDeLib = (actor: ActorDeMovimiento) => ({ id: actor.userId, rol: actor.rol, alcanceLimitado: actor.alcanceLimitado ?? false });
const opciones = { origen: "mcp" } as const;
const AUSENTE = "No existe un recurso activo con ese título en este programa.";

async function ubicarPrograma(db: Db, objetivo: ObjetivoAccionMcp) {
  const programa = await leerProgramaParaAccion(db, objetivo.id);
  return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
}

async function recursoPedido(db: Db, programId: string, tituloPedido: string, bloquear = false) {
  const recurso = await leerRecursoPorTituloParaAccion(db, programId, tituloPedido, bloquear);
  if (!recurso) {
    const titulos = await titulosDeRecursosActivos(db, programId);
    throw new ErrorDeApp(`${AUSENTE}${titulos.length ? ` Recursos activos: ${titulos.map((t) => `«${t}»`).join(", ")}.` : " El programa no tiene recursos activos."}`, 404);
  }
  return recurso;
}

// ───────────────────────────────────────────── crear

const argumentosCrear = z.object({
  programa_id: programaDelPedido,
  titulo,
  url: url.describe("Enlace del recurso. Solo https://; se guarda el enlace, nunca el archivo."),
}).strict();

interface ObjetivoCrear extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentosCrear>;
}

function ejecutarCrear(db: Db, actor: ActorDeMovimiento, { id, datos }: ObjetivoCrear) {
  return crearRecurso(db, actorDeLib(actor), { programId: id, titulo: datos.titulo, url: datos.url }, opciones);
}

export const crearRecursoMcp: AccionMcp<typeof argumentosCrear, Awaited<ReturnType<typeof ejecutarCrear>>> = {
  clave: "crear_recurso",
  titulo: "Crear un recurso del programa",
  cuandoUsarla: "Cuando alguien del equipo agrega un enlace útil al programa (brochure, página, guion, formulario, Drive). Solo https; no puede repetir el título de otro recurso activo del programa. Para cambiar el enlace de uno que ya existe usa reemplazar_recurso.",
  argumentos: argumentosCrear,
  ejemplo: {
    titulo: `${MARCA_DE_EJEMPLO} Guion de la llamada`,
    url: "https://ejemplo.com/guion",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, datos: entrada }],
  ubicar: ubicarPrograma,
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoCrear;
    const prueba = await ensayar(db, (tx) => ejecutarCrear(tx, actor, objetivo));
    const despues = prueba.ok ? resumenDeRecurso(prueba.resultado) : null;
    return {
      antes: null,
      despues,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: { resumen: `crear el recurso «${objetivo.datos.titulo}» con el enlace ${objetivo.datos.url}` },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeProgramaParaCrearRecurso(db, objetivo.id, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarCrear(db, actor, objetivo as ObjetivoCrear),
  // El recurso se vuelve a pedir por su título, no por un id: ninguna otra acción ni lectura recibe el suyo.
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_VALOR,
  efectoExterno: false,
};

// ───────────────────────────────────────────── reemplazar

const argumentosReemplazar = z.object({
  programa_id: programaDelPedido,
  titulo: titulo.describe("Título del recurso activo cuyo enlace se reemplaza."),
  nueva_url: url.describe("El enlace nuevo. Solo https://; el anterior queda en el historial."),
}).strict();

interface ObjetivoReemplazar extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentosReemplazar>;
}

async function ejecutarReemplazar(db: Db, actor: ActorDeMovimiento, { id, datos }: ObjetivoReemplazar) {
  const recurso = await recursoPedido(db, id, datos.titulo);
  return reemplazarRecurso(db, actorDeLib(actor), recurso.id, datos.nueva_url, opciones);
}

export const reemplazarRecursoMcp: AccionMcp<typeof argumentosReemplazar, Awaited<ReturnType<typeof ejecutarReemplazar>>> = {
  clave: "reemplazar_recurso",
  titulo: "Reemplazar el enlace de un recurso",
  cuandoUsarla: "Cuando cambia el enlace de un recurso del programa (el brochure se actualizó, el formulario se movió). Se pide por el título del recurso activo. Conserva el historial: el enlace anterior queda como versión anterior y el recurso nuevo pasa a ser el vigente.",
  argumentos: argumentosReemplazar,
  ejemplo: {
    titulo: "Guion de la llamada",
    nueva_url: "https://ejemplo.com/guion-v2",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, datos: entrada }],
  ubicar: ubicarPrograma,
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoReemplazar;
    const actual = await leerRecursoPorTituloParaAccion(db, objetivo.id, objetivo.datos.titulo);
    const prueba = await ensayar(db, (tx) => ejecutarReemplazar(tx, actor, objetivo));
    return {
      antes: actual ? resumenDeRecurso(actual) : null,
      despues: prueba.ok ? resumenDeRecurso(prueba.resultado) : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: { resumen: `reemplazar el enlace del recurso «${objetivo.datos.titulo}»${actual ? `: ${actual.url} → ${objetivo.datos.nueva_url}` : ""}` },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeRecurso(db, objetivo.id, (objetivo as ObjetivoReemplazar).datos.titulo, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarReemplazar(db, actor, objetivo as ObjetivoReemplazar),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_VALOR,
  efectoExterno: false,
};

// ───────────────────────────────────────────── desactivar y borrar

const argumentosPorTitulo = z.object({
  programa_id: programaDelPedido,
  titulo: titulo.describe("Título del recurso activo del programa."),
}).strict();

interface ObjetivoPorTitulo extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentosPorTitulo>;
}

async function ejecutarDesactivar(db: Db, actor: ActorDeMovimiento, { id, datos }: ObjetivoPorTitulo) {
  const recurso = await recursoPedido(db, id, datos.titulo, true);
  return desactivarRecurso(db, actorDeLib(actor), recurso.id, opciones);
}

export const desactivarRecursoMcp: AccionMcp<typeof argumentosPorTitulo, Awaited<ReturnType<typeof ejecutarDesactivar>>> = {
  clave: "desactivar_recurso",
  titulo: "Desactivar un recurso del programa",
  cuandoUsarla: "Cuando un recurso del programa ya no debe salir en la pantalla de Recursos pero conviene conservarlo (queda en el historial). Se pide por el título del recurso activo. Si se creó por error y nunca se usó, usa borrar_recurso.",
  argumentos: argumentosPorTitulo,
  ejemplo: {
    titulo: "Guion de la llamada",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, datos: entrada }],
  ubicar: ubicarPrograma,
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoPorTitulo;
    const actual = await leerRecursoPorTituloParaAccion(db, objetivo.id, objetivo.datos.titulo);
    const prueba = await ensayar(db, (tx) => ejecutarDesactivar(tx, actor, objetivo));
    return {
      antes: actual ? resumenDeRecurso(actual) : null,
      despues: prueba.ok ? resumenDeRecurso(prueba.resultado) : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: { resumen: `desactivar el recurso «${objetivo.datos.titulo}»` },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeRecurso(db, objetivo.id, (objetivo as ObjetivoPorTitulo).datos.titulo, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarDesactivar(db, actor, objetivo as ObjetivoPorTitulo),
  creados: sinCreados,
  seDeshace: false,
  comoRevertir: "Se crea de nuevo el recurso con el mismo título y enlace.",
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_VALOR,
  efectoExterno: false,
};

/** Borrar solo procede si nadie lo usó: con historial no borra, y eso se dice como rechazo (nunca «borrado» habiendo desactivado). */
async function ejecutarBorrar(db: Db, actor: ActorDeMovimiento, { id, datos }: ObjetivoPorTitulo) {
  const recurso = await recursoPedido(db, id, datos.titulo, true);
  const resultado = await borrarRecursoSiNoSeUso(db, actorDeLib(actor), recurso.id, opciones);
  if (!resultado.borrado) {
    throw new ErrorDeApp(`Este recurso tiene historial (${resultado.referencias} versión${resultado.referencias === 1 ? "" : "es"} enlazada${resultado.referencias === 1 ? "" : "s"}): no se puede borrar. Desactívalo con desactivar_recurso.`, 409);
  }
  return recurso;
}

export const borrarRecursoMcp: AccionMcp<typeof argumentosPorTitulo, Awaited<ReturnType<typeof ejecutarBorrar>>> = {
  clave: "borrar_recurso",
  titulo: "Borrar un recurso del programa que no se ha usado",
  cuandoUsarla: "Cuando un recurso se creó por error y nunca tuvo versiones anteriores ni posteriores: se borra de verdad y no se puede recuperar (queda solo en el historial de cambios). Si tiene historial no se borra y hay que usar desactivar_recurso. Se pide por el título del recurso activo.",
  argumentos: argumentosPorTitulo,
  ejemplo: {
    titulo: "Guion de la llamada",
  },
  puede: (contexto) => abreOperacionMcp(contexto),
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, datos: entrada }],
  ubicar: ubicarPrograma,
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoPorTitulo;
    const actual = await leerRecursoPorTituloParaAccion(db, objetivo.id, objetivo.datos.titulo);
    const prueba = await ensayar(db, (tx) => ejecutarBorrar(tx, actor, objetivo));
    return {
      antes: actual ? resumenDeRecurso(actual) : null,
      despues: null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      aviso: "Borrar un recurso lo elimina y no se puede deshacer; para recuperarlo hay que crearlo de nuevo.",
      detalle: { resumen: `borrar el recurso «${objetivo.datos.titulo}»` },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeRecurso(db, objetivo.id, (objetivo as ObjetivoPorTitulo).datos.titulo, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarBorrar(db, actor, objetivo as ObjetivoPorTitulo),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_VALOR,
  efectoExterno: false,
};
