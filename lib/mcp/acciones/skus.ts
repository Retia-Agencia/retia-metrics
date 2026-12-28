import { z } from "zod";
import { esAdministrador } from "@/lib/auth/roles";
import { exigirAccesoAlPrograma } from "@/lib/catalogo/acceso-programa";
import { crearSku, desactivarSku, editarSku, fechaDeCalendario, fechaDeCalendarioOVacia, reactivarSku, type EntradaSku } from "@/lib/catalogo/skus";
import {
  contarLineasVigentesDeSku,
  huellaDeProgramaParaCrearSku,
  huellaDeSku,
  leerProgramaParaAccion,
  leerSkuParaAccion as leerSku,
  resumenDeSku,
} from "@/lib/catalogo/skus-para-accion";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { fecha, monto } from "@/lib/format";
import { ensayar } from "./ensayo";
import { unir } from "./resumen";
import { sinCreados, type CreadoMcp } from "./creados";
import { programaDelPedido } from "./programa-del-pedido";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { EN_LOTE, SIN_LOTE_POR_PROGRAMA, llaveDelObjetivo } from "./tipos";

/**
 * Acciones de SKU del MCP (ticket 386). Llaman las MISMAS funciones que la pestaña Programa
 * (`lib/catalogo/skus.ts`): validación, cohorte nueva y rastro en change_log viven allá.
 * Aquí solo se decide quién puede, de qué programa es el objetivo y qué se muestra antes de confirmar.
 * Capacidad: la de la pantalla (`esAdministrador`: gerente y developer).
 */

const MENSAJE_PROGRAMA = "No puedes administrar este programa.";

type Actor = ActorDeMovimiento;

function numeroDeCohorte(codigo: string): number {
  const coincidencia = /^C(\d+)$/.exec(codigo);
  if (!coincidencia) throw new ErrorDeApp(`La cohorte ${codigo} no tiene un número válido.`, 409);
  return Number(coincidencia[1]);
}

async function exigirPrograma(db: Db, actor: Actor, programId: string) {
  await exigirAccesoAlPrograma(db, { id: actor.userId, rol: actor.rol }, programId, MENSAJE_PROGRAMA);
}

async function ubicarSku(db: Db, objetivo: ObjetivoAccionMcp) {
  const fila = await leerSku(db, objetivo.id);
  return fila ? { programId: fila.sku.programId, nombre: fila.sku.codigo, antes: resumenDeSku(fila.sku) } : null;
}

type FilaSku = NonNullable<Awaited<ReturnType<typeof leerSku>>>["sku"];

function usdDeTexto(valor: string): string {
  const numero = Number(valor);
  return Number.isFinite(numero) ? monto(numero, "USD") : valor;
}

/** Cada campo del SKU que se edita, como lo lee la persona. */
const CAMPOS_DE_SKU: { etiqueta: string; leer: (sku: FilaSku) => string }[] = [
  { etiqueta: "nombre", leer: (sku) => sku.nombre },
  { etiqueta: "precio de lista", leer: (sku) => usdDeTexto(sku.precioListaUsd) },
  { etiqueta: "paga comisión", leer: (sku) => (sku.pagaComision ? "sí" : "no") },
  { etiqueta: "cuenta como cupo", leer: (sku) => (sku.cuentaComoCupo ? "sí" : "no") },
  { etiqueta: "predeterminado", leer: (sku) => (sku.predeterminado ? "sí" : "no") },
  { etiqueta: "inicio de ventas", leer: (sku) => (sku.fechaInicioVentas ? fecha(sku.fechaInicioVentas) : "sin fecha") },
  { etiqueta: "cierre de ventas", leer: (sku) => (sku.fechaCierreVentas ? fecha(sku.fechaCierreVentas) : "sin fecha") },
  { etiqueta: "inicio de clases", leer: (sku) => (sku.fechaInicioClases ? fecha(sku.fechaInicioClases) : "sin fecha") },
  { etiqueta: "meta de cupos", leer: (sku) => (sku.metaCupos == null ? "sin meta" : String(sku.metaCupos)) },
];

/** Lo que cambia entre dos versiones del SKU: `campo: antes → después`, solo los campos distintos. */
function cambiosDeSku(antes: FilaSku, despues: FilaSku): string[] {
  return CAMPOS_DE_SKU
    .filter((campo) => campo.leer(antes) !== campo.leer(despues))
    .map((campo) => `${campo.etiqueta}: ${campo.leer(antes)} → ${campo.leer(despues)}`);
}

const idDeSku = z.string().uuid("SKU inválido.");
const precio = z.string().trim().max(30);
const pagaComision = z.boolean().describe("Si lo que se recauda de este SKU le paga comisión al closer. Cuánto lo dice la regla de cada closer (fijar_comision_de_closer).");

// ───────────────────────────────────────────── crear

const argumentosCrear = z.object({
  programa_id: programaDelPedido,
  nombre: z.string().trim().max(80),
  cohorte: z.number().int("La cohorte debe ser un entero."),
  precio_lista_usd: precio,
  paga_comision: pagaComision.default(true),
  cuenta_como_cupo: z.boolean().default(false),
  predeterminado: z.boolean().default(false),
  ventana: z.object({
    inicio_ventas: fechaDeCalendario("El inicio de ventas"),
    cierre_ventas: fechaDeCalendario("El cierre de ventas"),
    meta_cupos: z.number().int().optional(),
    inicio_clases: fechaDeCalendarioOVacia("El inicio de clases").optional(),
  }).strict().optional().describe(
    "La ventana de ventas del SKU (AAAA-MM-DD), su inicio de clases y, si cuenta como cupo, su meta de cupos (ADR 0151). Obligatoria con cupo; sin cupo es opcional y no lleva meta.",
  ),
}).strict();

interface ObjetivoCrear extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentosCrear>;
}

function entradaDeCrear(datos: z.output<typeof argumentosCrear>): EntradaSku {
  return {
    programId: datos.programa_id,
    nombre: datos.nombre,
    cohorteN: datos.cohorte,
    precioListaUsd: datos.precio_lista_usd,
    pagaComision: datos.paga_comision,
    cuentaComoCupo: datos.cuenta_como_cupo,
    predeterminado: datos.predeterminado,
    fechaInicioVentas: datos.ventana?.inicio_ventas ?? null,
    fechaCierreVentas: datos.ventana?.cierre_ventas ?? null,
    fechaInicioClases: datos.ventana?.inicio_clases ?? null,
    metaCupos: datos.ventana?.meta_cupos ?? null,
  };
}

async function ejecutarCrear(db: Db, actor: Actor, objetivo: ObjetivoCrear) {
  await exigirPrograma(db, actor, objetivo.id);
  const creado = await crearSku(db, actor.userId, entradaDeCrear(objetivo.datos), "mcp");
  return { sku: creado, herencia: creado.herencia };
}

export const crearSkuMcp: AccionMcp<typeof argumentosCrear, Awaited<ReturnType<typeof ejecutarCrear>>> = {
  clave: "crear_sku",
  titulo: "Crear SKU",
  cuandoUsarla: "Cuando un administrador crea un SKU de un programa. Un SKU que cuenta como cupo exige su ventana de ventas y su meta de cupos; si el número de cohorte es nuevo, la cohorte nace con él.",
  argumentos: argumentosCrear,
  ejemplo: {
    nombre: "Programa completo",
    cohorte: 3,
    precio_lista_usd: "797.00",
    paga_comision: true,
    cuenta_como_cupo: true,
    ventana: { inicio_ventas: "2027-01-04", cierre_ventas: "2027-02-26", meta_cupos: 40, inicio_clases: "2027-03-02" },
  },
  puede: (contexto) => esAdministrador(contexto.rol),
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, datos: entrada }],
  async ubicar(db, objetivo) {
    const programa = await leerProgramaParaAccion(db, objetivo.id);
    return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
  },
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoCrear;
    const prueba = await ensayar(db, (tx) => ejecutarCrear(tx, actor, objetivo));
    return {
      antes: null,
      despues: prueba.ok ? resumenDeSku(prueba.resultado.sku) : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          prueba.ok
            ? `crear el SKU ${prueba.resultado.sku.codigo}${prueba.resultado.herencia ? " (la cohorte nace con él)" : ""}`
            : `crear el SKU ${objetivo.datos.nombre} de la cohorte C${objetivo.datos.cohorte}`,
          `precio de lista ${usdDeTexto(objetivo.datos.precio_lista_usd)}`,
          objetivo.datos.paga_comision ? "paga comisión" : "no paga comisión",
          objetivo.datos.cuenta_como_cupo ? "cuenta como cupo" : "no cuenta como cupo",
          objetivo.datos.predeterminado && "predeterminado",
          objetivo.datos.ventana && `ventas del ${fecha(objetivo.datos.ventana.inicio_ventas)} al ${fecha(objetivo.datos.ventana.cierre_ventas)}`,
          objetivo.datos.ventana?.inicio_clases && `clases desde el ${fecha(objetivo.datos.ventana.inicio_clases)}`,
          objetivo.datos.ventana?.meta_cupos != null && `meta de ${objetivo.datos.ventana.meta_cupos} cupos`,
          prueba.ok && prueba.resultado.herencia && `la cohorte nueva hereda de ${prueba.resultado.herencia.desde} los objetivos de ${prueba.resultado.herencia.metricas.join(", ")}`,
        ], ", "),
        ...(prueba.ok && prueba.resultado.herencia ? { cohorte_nueva: true, objetivos_heredados: prueba.resultado.herencia } : {}),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeProgramaParaCrearSku(db, objetivo.id, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarCrear(db, actor, objetivo as ObjetivoCrear),
  // Una cohorte nueva nace con el SKU (`herencia` solo viene entonces): se devuelve junto a él.
  creados: (hecho): CreadoMcp[] => [
    { tipo: "sku", id: hecho.sku.id },
    ...(hecho.herencia ? [{ tipo: "cohorte" as const, id: hecho.sku.cohortId }] : []),
  ],
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_PROGRAMA,
  efectoExterno: false,
};

// ───────────────────────────────────────────── editar

const argumentosEditar = z.object({
  sku_id: idDeSku,
  nombre: z.string().trim().max(80).optional(),
  precio_lista_usd: precio.optional(),
  paga_comision: pagaComision.optional(),
  cuenta_como_cupo: z.boolean().optional(),
  predeterminado: z.boolean().optional(),
  inicio_ventas: fechaDeCalendarioOVacia("El inicio de ventas").optional(),
  cierre_ventas: fechaDeCalendarioOVacia("El cierre de ventas").optional(),
  inicio_clases: fechaDeCalendarioOVacia("El inicio de clases").optional(),
  meta_cupos: z.number().int().optional(),
}).strict().refine(
  (datos) => Object.keys(datos).some((clave) => clave !== "sku_id"),
  { message: "Indica al menos un campo para cambiar." },
);

interface ObjetivoEditar extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentosEditar>;
}

async function ejecutarEditar(db: Db, actor: Actor, objetivo: ObjetivoEditar) {
  const actual = await leerSku(db, objetivo.id);
  if (!actual) throw new ErrorDeApp("No existe un SKU con ese id.", 404);
  await exigirPrograma(db, actor, actual.sku.programId);
  const { datos } = objetivo;
  if (cambiosDeSku(actual.sku, skuPropuesto(actual.sku, datos)).length === 0) {
    throw new ErrorDeApp("El SKU ya tiene esos valores: no cambia nada.", 409);
  }
  const cuentaComoCupo = datos.cuenta_como_cupo ?? actual.sku.cuentaComoCupo;
  await editarSku(db, actor.userId, objetivo.id, {
    programId: actual.sku.programId,
    nombre: datos.nombre ?? actual.sku.nombre,
    cohorteN: numeroDeCohorte(actual.codigoCohorte),
    precioListaUsd: datos.precio_lista_usd ?? actual.sku.precioListaUsd,
    pagaComision: datos.paga_comision ?? actual.sku.pagaComision,
    cuentaComoCupo,
    predeterminado: datos.predeterminado ?? actual.sku.predeterminado,
    fechaInicioVentas: datos.inicio_ventas ?? actual.sku.fechaInicioVentas,
    fechaCierreVentas: datos.cierre_ventas ?? actual.sku.fechaCierreVentas,
    fechaInicioClases: datos.inicio_clases ?? actual.sku.fechaInicioClases,
    // Un SKU que deja de contar como cupo pierde su meta: sin cupo no la lleva (ADR 0151 punto 1).
    metaCupos: cuentaComoCupo ? datos.meta_cupos ?? actual.sku.metaCupos : null,
  }, "mcp");
  return (await leerSku(db, objetivo.id))!.sku;
}

/** Lo que quedaría si el SKU se guardara con lo pedido: para decir el cambio también cuando el ensayo lo rechaza. */
function skuPropuesto(actual: FilaSku, datos: z.output<typeof argumentosEditar>): FilaSku {
  const cuentaComoCupo = datos.cuenta_como_cupo ?? actual.cuentaComoCupo;
  return {
    ...actual,
    nombre: datos.nombre ?? actual.nombre,
    precioListaUsd: datos.precio_lista_usd ?? actual.precioListaUsd,
    pagaComision: datos.paga_comision ?? actual.pagaComision,
    cuentaComoCupo,
    predeterminado: datos.predeterminado ?? actual.predeterminado,
    fechaInicioVentas: datos.inicio_ventas ?? actual.fechaInicioVentas,
    fechaCierreVentas: datos.cierre_ventas ?? actual.fechaCierreVentas,
    fechaInicioClases: datos.inicio_clases ?? actual.fechaInicioClases,
    metaCupos: cuentaComoCupo ? datos.meta_cupos ?? actual.metaCupos : null,
  };
}

export const editarSkuMcp: AccionMcp<typeof argumentosEditar> = {
  clave: "editar_sku",
  titulo: "Editar SKU",
  cuandoUsarla: "Cuando un administrador cambia el nombre, el precio de lista, si paga comisión, si cuenta como cupo, si es predeterminado, la ventana de ventas (AAAA-MM-DD), el inicio de clases o la meta de cupos de un SKU. Solo se pasan los campos que cambian.",
  argumentos: argumentosEditar,
  ejemplo: { sku_id: "00000000-0000-4000-8000-000000000000", precio_lista_usd: "897.00" },
  puede: (contexto) => esAdministrador(contexto.rol),
  objetivoAusente: "No existe ese SKU en este programa.",
  objetivos: (entrada) => [{ id: entrada.sku_id, datos: entrada }],
  ubicar: ubicarSku,
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoEditar;
    const actual = await leerSku(db, objetivo.id);
    const prueba = await ensayar(db, (tx) => ejecutarEditar(tx, actor, objetivo));
    return {
      antes: actual ? resumenDeSku(actual.sku) : null,
      despues: prueba.ok ? resumenDeSku(prueba.resultado) : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: unir([
          `editar el SKU ${actual?.sku.codigo ?? "elegido"}`,
          ...(actual ? cambiosDeSku(actual.sku, prueba.ok ? prueba.resultado : skuPropuesto(actual.sku, objetivo.datos)) : []),
        ], "; "),
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeSku(db, objetivo.id, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarEditar(db, actor, objetivo as ObjetivoEditar),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el SKU"),
  lote: EN_LOTE,
  efectoExterno: false,
};

// ───────────────────────────────────────────── desactivar y reactivar

const argumentosActivo = z.object({ sku_id: idDeSku }).strict();

/** Lo que desactivar un SKU deja: si es el predeterminado, si cuenta cupo y cuántas líneas de deals lo llevan (las conservan). */
async function avisoDeDesactivar(db: Db, sku: { id: string; predeterminado: boolean; cuentaComoCupo: boolean }) {
  const lineas = await contarLineasVigentesDeSku(db, sku.id);
  const aviso = unir([
    sku.predeterminado && "Es el SKU predeterminado del programa.",
    sku.cuentaComoCupo && "Cuenta como cupo de su cohorte.",
    lineas ? `${lineas === 1 ? "1 línea de un deal lo lleva" : `${lineas} líneas de deals lo llevan`} y lo conserva${lineas === 1 ? "" : "n"}.` : null,
    "Deja de ofrecerse al asignar o cambiar de SKU.",
  ], " ");
  return { aviso };
}

function accionDeActivo(
  clave: string,
  titulo: string,
  cuandoUsarla: string,
  activar: boolean,
): AccionMcp<typeof argumentosActivo> {
  const ejecutar = async (db: Db, actor: Actor, objetivo: ObjetivoAccionMcp) => {
    const actual = await leerSku(db, objetivo.id);
    if (!actual) throw new ErrorDeApp("No existe un SKU con ese id.", 404);
    await exigirPrograma(db, actor, actual.sku.programId);
    if (actual.sku.activo === activar) {
      throw new ErrorDeApp(activar ? "Ese SKU ya está activo." : "Ese SKU ya está inactivo.", 409);
    }
    return activar ? reactivarSku(db, actor.userId, objetivo.id, "mcp") : desactivarSku(db, actor.userId, objetivo.id, "mcp");
  };
  return {
    clave,
    titulo,
    cuandoUsarla,
    argumentos: argumentosActivo,
    ejemplo: { sku_id: "00000000-0000-4000-8000-000000000000" },
    puede: (contexto) => esAdministrador(contexto.rol),
    objetivoAusente: "No existe ese SKU en este programa.",
    objetivos: (entrada) => [{ id: entrada.sku_id }],
    ubicar: ubicarSku,
    async revisar(db, actor, objetivo) {
      const actual = await leerSku(db, objetivo.id);
      const prueba = await ensayar(db, (tx) => ejecutar(tx, actor, objetivo));
      return {
        antes: actual ? resumenDeSku(actual.sku) : null,
        despues: prueba.ok ? resumenDeSku(prueba.resultado) : null,
        sePuedeAplicar: prueba.ok,
        razon: prueba.ok ? null : prueba.razon,
        detalle: {
          resumen: `${activar ? "reactivar" : "desactivar"} el SKU ${actual?.sku.codigo ?? "elegido"}`,
          ...(!activar && actual ? await avisoDeDesactivar(db, actual.sku) : {}),
        },
      };
    },
    huella: (db, objetivo, opciones) => huellaDeSku(db, objetivo.id, opciones?.bloquear),
    aplicar: (db, actor, objetivo) => ejecutar(db, actor, objetivo),
    creados: sinCreados,
    seDeshace: false,
    comoRevertir: activar ? "Se vuelve a desactivar el SKU." : "Se reactiva el SKU con reactivar_sku.",
    llaveDeRepetido: llaveDelObjetivo("el SKU"),
    lote: EN_LOTE,
    efectoExterno: false,
  };
}

export const desactivarSkuMcp = accionDeActivo(
  "desactivar_sku",
  "Desactivar SKU",
  "Cuando un administrador retira un SKU del catálogo: deja de ofrecerse en deals nuevos.",
  false,
);

export const reactivarSkuMcp = accionDeActivo(
  "reactivar_sku",
  "Reactivar SKU",
  "Cuando un administrador vuelve a ofrecer un SKU que estaba desactivado.",
  true,
);
