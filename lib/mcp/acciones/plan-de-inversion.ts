import { z } from "zod";
import { manejaPauta } from "@/lib/auth/roles";
import { desactivarTramoDePlan, guardarTramoDePlan } from "@/lib/catalogo/plan-inversion";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import {
  huellaDePlanParaAccion,
  leerTramoDelDiaParaAccion,
  resolverCuentaDelProgramaParaAccion,
  resumenDeTramo,
} from "@/lib/catalogo/plan-de-inversion-para-accion";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { monto } from "@/lib/format";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import { programaDelPedido } from "./programa-del-pedido";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { MARCA_DE_EJEMPLO, SIN_LOTE_POR_PROGRAMA, llaveDelObjetivo } from "./tipos";

/**
 * Tramos del plan de inversión diario de Meta. Llaman las MISMAS funciones que Programa › Ventas
 * (`guardarTramoDePlan` y `desactivarTramoDePlan` en `lib/catalogo/plan-inversion.ts`): validación, cruce de tramos, moneda
 * de la cuenta y rastro en `change_log` con origen mcp viven allá. Capacidad: `manejaPauta`, la de la pantalla (paid
 * trafficker, gerente y developer). Puerta `"ficha"`: la pestaña Programa, con el programa dentro del alcance.
 * Es dato del CRM, no toca Meta.
 *
 * Ninguna lectura del MCP lista ids de cuentas ni de tramos, así que se piden por lo que la pantalla de Pauta muestra: la
 * cuenta por su nombre (o id) y el tramo por un día que cubre (los tramos activos de una cuenta no se cruzan, así que un día
 * nombra uno solo). La moneda nunca se escribe: es la de la cuenta.
 */

const cuenta = z.string().trim().min(1, "Di cuál es la cuenta de Meta.").max(120, "Máximo 120 caracteres.")
  .describe("Cuenta de Meta del programa, por su nombre o su id. Si el nombre no existe, el error lista las cuentas del programa.");

const actorDeLib = (actor: ActorDeMovimiento) => ({ id: actor.userId, rol: actor.rol, alcanceLimitado: actor.alcanceLimitado ?? false });

async function ubicarPrograma(db: Db, objetivo: ObjetivoAccionMcp) {
  const programa = await leerProgramaParaAccion(db, objetivo.id);
  return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
}

// ───────────────────────────────────────────── guardar

const argumentosGuardar = z.object({
  programa_id: programaDelPedido,
  cuenta,
  desde: z.iso.date("La fecha de inicio no es válida.").describe("Primer día del tramo (AAAA-MM-DD, día de Bogotá)."),
  hasta: z.iso.date("La fecha final no es válida.").describe("Último día del tramo (AAAA-MM-DD), igual o posterior a `desde`."),
  monto_diario: z.number({ message: "El monto diario es un número." })
    .min(0, "El monto diario no puede ser negativo.").max(999_999_999_999, "El monto diario es demasiado grande.")
    .describe("Lo que la cuenta planea gastar CADA día del tramo, en la moneda de la cuenta (COP o USD; no se convierte)."),
  tramo_del_dia: z.iso.date("El día del tramo no es válido.").optional()
    .describe("Para EDITAR un tramo existente: un día que ese tramo cubre hoy (AAAA-MM-DD). Sin él se crea un tramo nuevo, que no puede cruzarse con otro activo de la cuenta."),
}).strict();

interface ObjetivoGuardar extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentosGuardar>;
}

async function ejecutarGuardar(db: Db, actor: ActorDeMovimiento, { id, datos }: ObjetivoGuardar) {
  const laCuenta = await resolverCuentaDelProgramaParaAccion(db, id, datos.cuenta);
  let tramoId: string | undefined;
  if (datos.tramo_del_dia) {
    const tramo = await leerTramoDelDiaParaAccion(db, laCuenta.id, datos.tramo_del_dia);
    if (!tramo) throw new ErrorDeApp("No hay un tramo activo de esa cuenta que cubra ese día. Los tramos que sí existen se ven con consultar_datos sobre la tabla plan_inversion (mcp_tablas).", 404);
    tramoId = tramo.id;
  }
  return guardarTramoDePlan(
    db,
    actorDeLib(actor),
    id,
    { ...(tramoId ? { id: tramoId } : {}), cuentaId: laCuenta.id, desde: datos.desde, hasta: datos.hasta, montoDiario: datos.monto_diario },
    { origen: "mcp" },
  );
}

export const guardarTramoDePlanMcp: AccionMcp<typeof argumentosGuardar, Awaited<ReturnType<typeof ejecutarGuardar>>> = {
  clave: "guardar_tramo_de_plan",
  titulo: "Guardar un tramo del plan de inversión diario",
  cuandoUsarla: "Cuando quien maneja pauta crea un tramo del plan de inversión diario de una cuenta de Meta (fechas y monto por día) o cambia uno existente, y no hay un tramo igual ya cargado. Para cambiar un tramo se da un día que hoy cubre (tramo_del_dia); sin él se crea uno nuevo, que no puede cruzarse con otro activo de la misma cuenta. La moneda es la de la cuenta. Es dato del CRM: no cambia nada en Meta. Para quitar un tramo usa desactivar_tramo_de_plan.",
  argumentos: argumentosGuardar,
  ejemplo: {
    cuenta: `${MARCA_DE_EJEMPLO} Nombre de la cuenta`,
    desde: "2026-12-01",
    hasta: "2026-12-31",
    monto_diario: 150000,
  },
  puede: (contexto) => manejaPauta(contexto.rol),
  puerta: "ficha", // Programa › Ventas abre con la puerta de la ficha y `guardarTramoDePlan` exige el programa en alcance.
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, datos: entrada }],
  ubicar: ubicarPrograma,
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoGuardar;
    const { datos } = objetivo;
    const prueba = await ensayar(db, (tx) => ejecutarGuardar(tx, actor, objetivo));
    const laCuenta = await resolverCuentaDelProgramaParaAccion(db, objetivo.id, datos.cuenta).catch(() => null);
    const actual = laCuenta && datos.tramo_del_dia ? await leerTramoDelDiaParaAccion(db, laCuenta.id, datos.tramo_del_dia) : null;
    const antes = actual ? resumenDeTramo(actual) : null;
    const despues = prueba.ok ? resumenDeTramo(prueba.resultado) : null;
    return {
      antes,
      despues,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: despues
          ? `${antes ? "cambiar" : "crear"} el tramo del plan de ${despues.cuenta}: ${despues.desde} al ${despues.hasta}, ${despues.monto_diario} por día${antes ? ` (antes ${antes.desde} al ${antes.hasta}, ${antes.monto_diario})` : ""}`
          : `guardar un tramo del plan de inversión de ${datos.cuenta}: ${datos.desde} al ${datos.hasta}, ${laCuenta ? monto(datos.monto_diario, laCuenta.moneda) : `${datos.monto_diario} (moneda de la cuenta)`} por día`,
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDePlanParaAccion(db, objetivo.id, (objetivo as ObjetivoGuardar).datos.cuenta, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarGuardar(db, actor, objetivo as ObjetivoGuardar),
  // El tramo se vuelve a pedir por cuenta y día, no por id: ninguna otra acción ni lectura recibe el suyo.
  creados: sinCreados,
  seDeshace: false,
  comoRevertir: "Se vuelve a guardar el tramo con las fechas y el monto anteriores (la vista previa los muestra en «antes»). Si era nuevo («antes» vacío), se quita con desactivar_tramo_de_plan.",
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_PROGRAMA,
  efectoExterno: false,
};

// ───────────────────────────────────────────── desactivar

const argumentosDesactivar = z.object({
  programa_id: programaDelPedido,
  cuenta,
  tramo_del_dia: z.iso.date("El día del tramo no es válido.")
    .describe("Un día que el tramo cubre hoy (AAAA-MM-DD): los tramos activos de una cuenta no se cruzan, así que un día nombra uno solo."),
}).strict();

interface ObjetivoDesactivar extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentosDesactivar>;
}

async function ejecutarDesactivar(db: Db, actor: ActorDeMovimiento, { id, datos }: ObjetivoDesactivar) {
  const laCuenta = await resolverCuentaDelProgramaParaAccion(db, id, datos.cuenta);
  const tramo = await leerTramoDelDiaParaAccion(db, laCuenta.id, datos.tramo_del_dia, true);
  if (!tramo) throw new ErrorDeApp("No hay un tramo activo de esa cuenta que cubra ese día. Los tramos que sí existen se ven con consultar_datos sobre la tabla plan_inversion (mcp_tablas).", 404);
  await desactivarTramoDePlan(db, actorDeLib(actor), id, tramo.id, { origen: "mcp" });
  return tramo;
}

export const desactivarTramoDePlanMcp: AccionMcp<typeof argumentosDesactivar, Awaited<ReturnType<typeof ejecutarDesactivar>>> = {
  clave: "desactivar_tramo_de_plan",
  titulo: "Desactivar un tramo del plan de inversión diario",
  cuandoUsarla: "Cuando quien maneja pauta retira un tramo del plan de inversión diario de una cuenta de Meta: deja de contar en la tabla de Pauta, pero no se borra (queda su rastro). Se pide por la cuenta y un día que el tramo cubre. Para cambiar fechas o monto usa guardar_tramo_de_plan.",
  argumentos: argumentosDesactivar,
  ejemplo: {
    cuenta: "Nombre de la cuenta",
    tramo_del_dia: "2026-12-15",
  },
  puede: (contexto) => manejaPauta(contexto.rol),
  puerta: "ficha", // Igual que guardar_tramo_de_plan: `desactivarTramoDePlan` exige el programa en alcance.
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, datos: entrada }],
  ubicar: ubicarPrograma,
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoDesactivar;
    const { datos } = objetivo;
    const prueba = await ensayar(db, (tx) => ejecutarDesactivar(tx, actor, objetivo));
    return {
      antes: prueba.ok ? { ...resumenDeTramo(prueba.resultado), activo: true } : null,
      despues: prueba.ok ? { activo: false } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      aviso: "Desactivar un tramo lo saca de la tabla de Pauta; para recuperarlo hay que guardarlo de nuevo.",
      detalle: {
        resumen: prueba.ok
          ? `desactivar el tramo del plan de ${prueba.resultado.cuenta}: ${prueba.resultado.desde} al ${prueba.resultado.hasta}, ${resumenDeTramo(prueba.resultado).monto_diario} por día`
          : `desactivar el tramo del plan de ${datos.cuenta} que cubre el ${datos.tramo_del_dia}`,
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDePlanParaAccion(db, objetivo.id, (objetivo as ObjetivoDesactivar).datos.cuenta, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarDesactivar(db, actor, objetivo as ObjetivoDesactivar),
  creados: sinCreados,
  seDeshace: false,
  comoRevertir: "Se guarda de nuevo un tramo con las mismas fechas y monto.",
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_PROGRAMA,
  efectoExterno: false,
};
