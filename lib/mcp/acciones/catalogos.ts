import { z } from "zod";
import type { FilaCatalogo } from "@/lib/catalogo/molde";
import { REGISTRO_CATALOGOS } from "@/lib/catalogo/registro";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import {
  borrarItemSiNoSeUsoComo,
  contarReferenciasDeItem,
  crearItemComo,
  definicionDeCatalogo,
  desactivarItemComo,
  editarBooleanoItemComo,
  exigirAdministracionGlobal,
  reactivarItemComo,
  renombrarItemComo,
} from "@/lib/catalogo/valores-de-catalogo";
import {
  huellaDeValorDeCatalogo,
  huellaDelCatalogo,
  resolverValorDeCatalogoParaAccion,
  resumenDeValorDeCatalogo,
} from "@/lib/catalogo/valores-de-catalogo-para-accion";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { administraCatalogosEnMcp } from "./capacidad";
import { ensayar } from "./ensayo";
import { unir } from "./resumen";
import { sinCreados, type CreadoMcp } from "./creados";
import { programaDelPedido } from "./programa-del-pedido";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { MARCA_DE_EJEMPLO, SIN_LOTE_POR_VALOR, llaveDelObjetivo } from "./tipos";

/**
 * Valores de los catálogos globales: agregar, renombrar, cambiar una propiedad, desactivar, reactivar y borrar
 * uno que no se ha usado. Llaman las MISMAS operaciones que la pantalla de catálogos (`lib/catalogo/valores-de-catalogo.ts`,
 * el tramo de `operaciones.ts` que no depende de la sesión): validación del molde, reglas de cada catálogo y rastro en
 * `change_log` con origen mcp viven allá. Capacidad: `administraGlobal`, la de la pantalla (`requireAdministracionGlobal`);
 * el alcance de la persona lo lee `exigirAdministracionGlobal` en cada escritura.
 *
 * Los catálogos son GLOBALES: no pertenecen a un programa. Como toda acción del MCP se prepara dentro de un programa,
 * `programa_id` es el programa desde el que se pide y debe ser el mismo de la petición; no cambia qué se escribe. Puerta
 * operativa por defecto: la función de `lib/` no valida programa alguno (ADR 0119 punto 7).
 *
 * Solo entran los catálogos que NO se vinculan a programas (`vinculadoAProgramas`, hoy motivos). Las plataformas de pago
 * tienen sus propias acciones (`pagos.ts`), que se piden dentro de un programa; renombrarlas o desactivarlas se hace en la app.
 *
 * Ninguna lectura del MCP lista ids de catálogos, así que un valor se pide por su nombre (o su id). Agregar devuelve el id
 * del valor creado.
 */

const CATALOGOS = REGISTRO_CATALOGOS.filter((catalogo) => !catalogo.vinculadoAProgramas).map((catalogo) => catalogo.slug);

const baseArgumentos = {
  programa_id: programaDelPedido,
  catalogo: z.enum(CATALOGOS as [string, ...string[]])
    .describe(`Catálogo que se modifica: ${CATALOGOS.join(", ")}.`),
};
const valor = z.string().trim().min(1, "Di cuál es el valor del catálogo.").max(120, "Máximo 120 caracteres.")
  .describe("El valor del catálogo, por su nombre actual o por su id. Si el nombre está en más de una lista, el error trae las opciones con su id.");

const actorDeLib = (actor: ActorDeMovimiento) => ({ id: actor.userId, rol: actor.rol, alcanceLimitado: actor.alcanceLimitado ?? false });
const ORIGEN = "mcp" as const;

interface ObjetivoCatalogo extends ObjetivoAccionMcp {
  catalogo: string;
  valor?: string;
}

/** Los catálogos son globales: el valor existe o no, y el programa de la petición es el que declara `programa_id`. */
function ubicarValor(programaId: (objetivo: ObjetivoCatalogo) => string) {
  return async (db: Db, base: ObjetivoAccionMcp) => {
    const objetivo = base as ObjetivoCatalogo;
    try {
      const fila = await resolverValorDeCatalogoParaAccion(db, objetivo.catalogo, objetivo.valor ?? "");
      return { programId: programaId(objetivo), nombre: String(fila.nombre), antes: resumenDeValorDeCatalogo(objetivo.catalogo, fila) };
    } catch (error) {
      // Ambiguo o inexistente: la fila lo dice con su mensaje (las opciones con id), no como «no existe el programa».
      if (error instanceof ErrorDeApp && error.status === 409) return { programId: programaId(objetivo), nombre: objetivo.valor ?? null, antes: null };
      if (error instanceof ErrorDeApp) return null;
      throw error;
    }
  };
}

/** La fila lleva el nombre del valor nuevo, no el del programa: el valor es de todos los programas. */
async function ubicarValorNuevo(db: Db, base: ObjetivoAccionMcp) {
  const objetivo = base as ObjetivoAgregar;
  const programa = await leerProgramaParaAccion(db, objetivo.id);
  return programa ? { programId: programa.id, nombre: objetivo.nombre, antes: null } : null;
}

// ───────────────────────────────────────────── agregar

const argumentosAgregar = z.object({
  ...baseArgumentos,
  nombre: z.string().trim().min(1, "El nombre es obligatorio.").max(80, "Máximo 80 caracteres.").describe("Nombre del valor nuevo (máximo 80 caracteres)."),
  propiedades: z.record(z.string().max(40, "Máximo 40 caracteres."), z.union([z.boolean(), z.string().max(40, "Máximo 40 caracteres.")])).optional()
    .describe("Propiedades del valor según el catálogo: las listas con el valor que escoges y los sí/no con verdadero o falso, por el nombre del campo o su etiqueta (por ejemplo, el tipo de un motivo o si pide texto). Lo que no se pasa toma su valor por defecto; un campo desconocido se rechaza y el error dice cuáles hay."),
}).strict();

interface ObjetivoAgregar extends ObjetivoCatalogo {
  nombre: string;
  propiedades: Record<string, boolean | string>;
}

/** Cada propiedad por el nombre del campo o por su etiqueta en español; lo desconocido se rechaza diciendo qué hay. */
/** «Lo usan 12 registros»: cuántos usan el valor, para que quien confirma sepa el alcance. Null si nadie lo usa. */
async function fraseDeUsos(db: Db, catalogo: string, id: string | undefined): Promise<string | null> {
  if (!id) return null;
  const usos = await contarReferenciasDeItem(db, catalogo, id);
  return usos ? `${usos === 1 ? "Lo usa 1 registro" : `Lo usan ${usos} registros`} (incluidos los anulados).` : null;
}

function propiedadesDeLaFila(catalogo: string, pedidas: Record<string, boolean | string>): Record<string, boolean | string> {
  const def = definicionDeCatalogo(catalogo);
  const conocidas = [...def.camposBooleanos, ...def.camposOpciones];
  const resultado: Record<string, boolean | string> = {};
  for (const [nombre, dato] of Object.entries(pedidas)) {
    const campo = conocidas.find((c) => c.campo.toLowerCase() === nombre.trim().toLowerCase() || c.etiqueta.toLowerCase() === nombre.trim().toLowerCase());
    if (!campo) {
      const disponibles = conocidas.map((c) => `${c.campo} («${c.etiqueta}»)`).join(", ");
      throw new ErrorDeApp(`El catálogo no tiene la propiedad «${nombre}».${disponibles ? ` Propiedades: ${disponibles}.` : " Este catálogo solo tiene nombre."}`, 400);
    }
    const lista = def.camposOpciones.find((c) => c.campo === campo.campo);
    if (lista) {
      const opcion = lista.opciones.find((o) => o.valor === dato || o.etiqueta.toLowerCase() === String(dato).toLowerCase());
      if (!opcion) throw new ErrorDeApp(`«${String(dato)}» no es una opción de ${lista.etiqueta}. Opciones: ${lista.opciones.map((o) => `${o.valor} («${o.etiqueta}»)`).join(", ")}.`, 400);
      resultado[campo.campo] = opcion.valor;
    } else {
      if (typeof dato !== "boolean") throw new ErrorDeApp(`La propiedad «${campo.etiqueta}» es de sí o no: usa verdadero o falso.`, 400);
      resultado[campo.campo] = dato;
    }
  }
  return resultado;
}

/** Las propiedades pedidas con su nombre de campo (una etiqueta como «Lista» es `tipo`); vacío si alguna no vale (el ensayo dice por qué). */
function propiedadesNormalizadas(objetivo: ObjetivoAgregar): Record<string, boolean | string> {
  try {
    return propiedadesDeLaFila(objetivo.catalogo, objetivo.propiedades);
  } catch {
    return {};
  }
}

async function ejecutarAgregar(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoAgregar) {
  await exigirAdministracionGlobal(db, actorDeLib(actor));
  const propiedades = propiedadesDeLaFila(objetivo.catalogo, objetivo.propiedades);
  return crearItemComo(db, actor.userId, objetivo.catalogo, { nombre: objetivo.nombre, ...propiedades }, ORIGEN);
}

export const agregarValorDeCatalogoMcp: AccionMcp<typeof argumentosAgregar, Awaited<ReturnType<typeof ejecutarAgregar>>> = {
  clave: "agregar_valor_de_catalogo",
  titulo: "Agregar un valor a un catálogo",
  cuandoUsarla: "Cuando administración agrega un valor nuevo a un catálogo global (hoy los motivos): su nombre y, si el catálogo las tiene, sus propiedades. No puede repetir un valor que ya existe en la misma lista. Devuelve el id del valor creado. Para cambiar uno existente usa renombrar_valor_de_catalogo o cambiar_propiedad_de_valor_de_catalogo.",
  argumentos: argumentosAgregar,
  ejemplo: {
    catalogo: CATALOGOS[0],
    nombre: `${MARCA_DE_EJEMPLO} Nombre del valor`,
  },
  puede: administraCatalogosEnMcp,
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, catalogo: entrada.catalogo, nombre: entrada.nombre, propiedades: entrada.propiedades ?? {} }],
  ubicar: ubicarValorNuevo,
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoAgregar;
    const prueba = await ensayar(db, (tx) => ejecutarAgregar(tx, actor, objetivo));
    return {
      antes: null,
      despues: prueba.ok ? resumenDeValorDeCatalogo(objetivo.catalogo, prueba.resultado) : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        ...(objetivo.catalogo === "motivos" && !("tipo" in propiedadesNormalizadas(objetivo)) ? { aviso: "Sin la lista (tipo) elegida, el motivo queda en «Pérdida»: decide cómo cuenta en Pérdidas por motivo y no se cambia después." } : {}),
        resumen: `agregar «${objetivo.nombre}» al catálogo ${definicionDeCatalogo(objetivo.catalogo).nombre}, que comparten todos los programas${Object.keys(objetivo.propiedades).length ? `, con ${Object.entries(objetivo.propiedades).map(([campo, dato]) => `${campo}: ${typeof dato === "boolean" ? (dato ? "sí" : "no") : dato}`).join(", ")}` : ""}`,
      },
    };
  },
  huella: (db, objetivo) => huellaDelCatalogo(db, (objetivo as ObjetivoAgregar).catalogo),
  aplicar: (db, actor, objetivo) => ejecutarAgregar(db, actor, objetivo as ObjetivoAgregar),
  creados: (fila): CreadoMcp[] => [{ tipo: "valor_de_catalogo", id: fila.id }],
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_VALOR,
  efectoExterno: false,
};

// ───────────────────────────────────────────── renombrar

const argumentosRenombrar = z.object({
  ...baseArgumentos,
  valor,
  nombre_nuevo: z.string().trim().min(1, "El nombre es obligatorio.").max(80, "Máximo 80 caracteres.").describe("El nombre nuevo del valor (máximo 80 caracteres)."),
}).strict();

interface ObjetivoRenombrar extends ObjetivoCatalogo {
  nombreNuevo: string;
}

async function ejecutarRenombrar(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoRenombrar) {
  await exigirAdministracionGlobal(db, actorDeLib(actor));
  const fila = await resolverValorDeCatalogoParaAccion(db, objetivo.catalogo, objetivo.valor ?? "");
  return renombrarItemComo(db, actor.userId, objetivo.catalogo, fila.id, { nombre: objetivo.nombreNuevo }, ORIGEN);
}

export const renombrarValorDeCatalogoMcp: AccionMcp<typeof argumentosRenombrar, Awaited<ReturnType<typeof ejecutarRenombrar>>> = {
  clave: "renombrar_valor_de_catalogo",
  titulo: "Renombrar un valor de un catálogo",
  cuandoUsarla: "Cuando administración cambia el nombre de un valor de un catálogo global (hoy los motivos). Se pide por el nombre actual o el id; el nuevo no puede repetir otro de la misma lista. Las propiedades y los registros que ya lo usan no cambian.",
  argumentos: argumentosRenombrar,
  ejemplo: {
    catalogo: CATALOGOS[0],
    valor: "Nombre actual",
    nombre_nuevo: "Nombre nuevo",
  },
  puede: administraCatalogosEnMcp,
  objetivoAusente: "No existe ese valor en el catálogo o el programa no es el de la petición.",
  objetivos: (entrada) => [{ id: entrada.programa_id, catalogo: entrada.catalogo, valor: entrada.valor, nombreNuevo: entrada.nombre_nuevo }],
  ubicar: ubicarValor((objetivo) => objetivo.id),
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoRenombrar;
    const prueba = await ensayar(db, (tx) => ejecutarRenombrar(tx, actor, objetivo));
    const actual = await resolverValorDeCatalogoParaAccion(db, objetivo.catalogo, objetivo.valor ?? "").catch(() => null);
    return {
      antes: actual ? resumenDeValorDeCatalogo(objetivo.catalogo, actual) : null,
      despues: prueba.ok ? resumenDeValorDeCatalogo(objetivo.catalogo, prueba.resultado) : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: `renombrar «${actual?.nombre ?? objetivo.valor}» a «${objetivo.nombreNuevo}» en el catálogo ${definicionDeCatalogo(objetivo.catalogo).nombre}`,
        aviso: unir([await fraseDeUsos(db, objetivo.catalogo, actual?.id), "El nombre nuevo se ve en todo lo que ya lo usa."], " "),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeValorDeCatalogo(db, (objetivo as ObjetivoRenombrar).catalogo, (objetivo as ObjetivoRenombrar).valor ?? "", opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarRenombrar(db, actor, objetivo as ObjetivoRenombrar),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_VALOR,
  efectoExterno: false,
};

// ───────────────────────────────────────────── cambiar una propiedad

const argumentosPropiedad = z.object({
  ...baseArgumentos,
  valor,
  propiedad: z.string().trim().min(1, "Di cuál es la propiedad.").max(40, "Máximo 40 caracteres.")
    .describe("La propiedad de sí o no que se cambia, por el nombre del campo o su etiqueta (por ejemplo, si un motivo pide texto). Si el catálogo no la tiene, el error dice cuáles hay."),
  nuevo_valor: z.boolean().describe("El valor nuevo de la propiedad: verdadero o falso."),
}).strict();

interface ObjetivoPropiedad extends ObjetivoCatalogo {
  propiedad: string;
  nuevoValor: boolean;
}

function campoBooleano(catalogo: string, propiedad: string) {
  const def = definicionDeCatalogo(catalogo);
  const campo = def.camposBooleanos.find((c) => c.campo.toLowerCase() === propiedad.trim().toLowerCase() || c.etiqueta.toLowerCase() === propiedad.trim().toLowerCase());
  if (!campo) {
    const disponibles = def.camposBooleanos.map((c) => `${c.campo} («${c.etiqueta}»)`).join(", ");
    throw new ErrorDeApp(`El catálogo no tiene la propiedad de sí o no «${propiedad}».${disponibles ? ` Propiedades: ${disponibles}.` : " Este catálogo no tiene propiedades de sí o no."}`, 400);
  }
  return campo;
}

async function ejecutarPropiedad(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoPropiedad) {
  await exigirAdministracionGlobal(db, actorDeLib(actor));
  const campo = campoBooleano(objetivo.catalogo, objetivo.propiedad);
  const fila = await resolverValorDeCatalogoParaAccion(db, objetivo.catalogo, objetivo.valor ?? "");
  return editarBooleanoItemComo(db, actor.userId, objetivo.catalogo, fila.id, campo.campo, objetivo.nuevoValor, ORIGEN);
}

export const cambiarPropiedadDeValorDeCatalogoMcp: AccionMcp<typeof argumentosPropiedad, Awaited<ReturnType<typeof ejecutarPropiedad>>> = {
  clave: "cambiar_propiedad_de_valor_de_catalogo",
  titulo: "Cambiar una propiedad de un valor de un catálogo",
  cuandoUsarla: "Cuando administración cambia una propiedad de sí o no de un valor de un catálogo global (por ejemplo, que un motivo pida o no un texto al usarlo). Se pide por el nombre del valor o su id y por la propiedad. El resto de la fila no cambia.",
  argumentos: argumentosPropiedad,
  ejemplo: {
    catalogo: CATALOGOS[0],
    valor: "Nombre del valor",
    propiedad: "Nombre de la propiedad",
    nuevo_valor: true,
  },
  puede: administraCatalogosEnMcp,
  objetivoAusente: "No existe ese valor en el catálogo o el programa no es el de la petición.",
  objetivos: (entrada) => [{ id: entrada.programa_id, catalogo: entrada.catalogo, valor: entrada.valor, propiedad: entrada.propiedad, nuevoValor: entrada.nuevo_valor }],
  ubicar: ubicarValor((objetivo) => objetivo.id),
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoPropiedad;
    const prueba = await ensayar(db, (tx) => ejecutarPropiedad(tx, actor, objetivo));
    const actual = await resolverValorDeCatalogoParaAccion(db, objetivo.catalogo, objetivo.valor ?? "").catch(() => null);
    return {
      antes: actual ? resumenDeValorDeCatalogo(objetivo.catalogo, actual) : null,
      despues: prueba.ok ? resumenDeValorDeCatalogo(objetivo.catalogo, prueba.resultado) : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: { resumen: `${objetivo.nuevoValor ? "activar" : "quitar"} «${objetivo.propiedad}» en «${actual?.nombre ?? objetivo.valor}» del catálogo ${definicionDeCatalogo(objetivo.catalogo).nombre}` },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeValorDeCatalogo(db, (objetivo as ObjetivoPropiedad).catalogo, (objetivo as ObjetivoPropiedad).valor ?? "", opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarPropiedad(db, actor, objetivo as ObjetivoPropiedad),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_VALOR,
  efectoExterno: false,
};

// ───────────────────────────────────────────── desactivar, reactivar y borrar

const argumentosDeValor = z.object({ ...baseArgumentos, valor }).strict();

/** Las tres operaciones sobre un valor que solo cambian de verbo: misma estructura, una por acción. */
function accionSobreValor(opciones: {
  clave: string;
  titulo: string;
  cuandoUsarla: string;
  verbo: string;
  aviso?: string;
  /** La vista previa nombra cuántos registros usan el valor (desactivar). */
  cuentaUsos?: true;
  /** El estado `activo` que deja la acción: si el valor ya lo tiene, no cambia nada y se rechaza como `reactivar_sku`. */
  activoFinal?: boolean;
  aplicar: (db: Db, actor: ActorDeMovimiento, catalogo: string, id: string) => Promise<FilaCatalogo>;
  despues: (fila: FilaCatalogo, catalogo: string) => Record<string, unknown> | null;
}): AccionMcp<typeof argumentosDeValor, Awaited<ReturnType<typeof opciones.aplicar>>> {
  async function ejecutar(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoCatalogo) {
    await exigirAdministracionGlobal(db, actorDeLib(actor));
    const fila = await resolverValorDeCatalogoParaAccion(db, objetivo.catalogo, objetivo.valor ?? "");
    if (opciones.activoFinal !== undefined && fila.activo === opciones.activoFinal) {
      throw new ErrorDeApp(opciones.activoFinal ? "Ese valor ya está activo: no cambia nada." : "Ese valor ya está inactivo: no cambia nada.", 409);
    }
    return opciones.aplicar(db, actor, objetivo.catalogo, fila.id);
  }
  return {
    clave: opciones.clave,
    titulo: opciones.titulo,
    cuandoUsarla: opciones.cuandoUsarla,
    argumentos: argumentosDeValor,
    ejemplo: {
      catalogo: CATALOGOS[0],
      valor: "Nombre del valor",
    },
    puede: administraCatalogosEnMcp,
    objetivoAusente: "No existe ese valor en el catálogo o el programa no es el de la petición.",
    objetivos: (entrada) => [{ id: entrada.programa_id, catalogo: entrada.catalogo, valor: entrada.valor }],
    ubicar: ubicarValor((objetivo) => objetivo.id),
    async revisar(db, actor, base) {
      const objetivo = base as ObjetivoCatalogo;
      const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
      const actual = await resolverValorDeCatalogoParaAccion(db, objetivo.catalogo, objetivo.valor ?? "").catch(() => null);
      const avisoDeUsos = unir([opciones.aviso, opciones.cuentaUsos && await fraseDeUsos(db, objetivo.catalogo, actual?.id)], " ");
      return {
        antes: actual ? resumenDeValorDeCatalogo(objetivo.catalogo, actual) : null,
        despues: prueba.ok ? opciones.despues(prueba.resultado, objetivo.catalogo) : null,
        sePuedeAplicar: prueba.ok,
        razon: prueba.ok ? null : prueba.razon,
        ...(avisoDeUsos ? { aviso: avisoDeUsos } : {}),
        detalle: { resumen: `${opciones.verbo} «${actual?.nombre ?? objetivo.valor}» del catálogo ${definicionDeCatalogo(objetivo.catalogo).nombre}` },
      };
    },
    huella: (db, objetivo, huellaOpciones) => huellaDeValorDeCatalogo(db, (objetivo as ObjetivoCatalogo).catalogo, (objetivo as ObjetivoCatalogo).valor ?? "", huellaOpciones?.bloquear),
    aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo as ObjetivoCatalogo),
    creados: sinCreados,
    seDeshace: false,
    comoRevertir: opciones.verbo === "desactivar" ? "Se reactiva con reactivar_valor_de_catalogo." : opciones.verbo === "reactivar" ? "Se vuelve a desactivar con desactivar_valor_de_catalogo." : undefined,
    llaveDeRepetido: llaveDelObjetivo("el programa"),
    lote: SIN_LOTE_POR_VALOR,
    efectoExterno: false,
  };
}

export const desactivarValorDeCatalogoMcp = accionSobreValor({
  clave: "desactivar_valor_de_catalogo",
  titulo: "Desactivar un valor de un catálogo",
  cuandoUsarla: "Cuando administración retira un valor de un catálogo global sin borrarlo (deja de ofrecerse, pero lo ya registrado lo conserva). Se pide por el nombre o el id. Se revierte con reactivar_valor_de_catalogo.",
  verbo: "desactivar",
  activoFinal: false,
  cuentaUsos: true,
  aplicar: (db, actor, catalogo, id) => desactivarItemComo(db, actor.userId, catalogo, id, ORIGEN),
  despues: (fila, catalogo) => resumenDeValorDeCatalogo(catalogo, fila),
});

export const reactivarValorDeCatalogoMcp = accionSobreValor({
  clave: "reactivar_valor_de_catalogo",
  titulo: "Reactivar un valor de un catálogo",
  cuandoUsarla: "Cuando administración vuelve a ofrecer un valor de un catálogo global que estaba desactivado. Se pide por el nombre o el id.",
  verbo: "reactivar",
  activoFinal: true,
  aplicar: (db, actor, catalogo, id) => reactivarItemComo(db, actor.userId, catalogo, id, ORIGEN),
  despues: (fila, catalogo) => resumenDeValorDeCatalogo(catalogo, fila),
});

/** Con uso no borra: lo dice como rechazo, nunca «borrado» habiendo desactivado (ADR 0026 punto 6). */
export const borrarValorDeCatalogoMcp = accionSobreValor({
  clave: "borrar_valor_de_catalogo",
  titulo: "Borrar un valor de un catálogo que no se ha usado",
  cuandoUsarla: "Cuando administración borra de verdad un valor de un catálogo global que se creó por error y nadie ha usado. No se puede deshacer (queda solo en el historial de cambios). Si ya se usó no se borra: hay que usar desactivar_valor_de_catalogo. Se pide por el nombre o el id.",
  verbo: "borrar",
  aviso: "Borrar un valor lo elimina y no se puede deshacer; para recuperarlo hay que agregarlo de nuevo.",
  async aplicar(db, actor, catalogo, id) {
    const fila = await resolverValorDeCatalogoParaAccion(db, catalogo, id);
    const resultado = await borrarItemSiNoSeUsoComo(db, actor.userId, catalogo, id, ORIGEN);
    if (!resultado.borrado) {
      throw new ErrorDeApp(`Este valor ya se usó (${resultado.referencias} registro${resultado.referencias === 1 ? "" : "s"}): no se puede borrar. Desactívalo con desactivar_valor_de_catalogo.`, 409);
    }
    return fila;
  },
  despues: () => null,
});
