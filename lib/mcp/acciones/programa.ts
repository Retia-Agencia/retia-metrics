import { z } from "zod";
import { configuraPrograma } from "@/lib/auth/roles";
import {
  huellaDeProgramaGeneral,
  huellaDeSetterPorDefecto,
  leerProgramaGeneralParaAccion,
  etiquetaDeCampoDePrograma,
  resumenDePrograma,
  type CampoDeProgramaVisible,
} from "@/lib/catalogo/configuracion-para-accion";
import { editarPrograma, esquemaPrograma, type EntradaPrograma } from "@/lib/catalogo/programas";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import type { Db } from "@/lib/db/tipos";
import { marcarSetterPorDefecto, setterPorDefectoDelPrograma } from "@/lib/deals/setter-por-defecto";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { nombresDeUsuariosYCohortes, resolverDueno } from "@/lib/queries/resolver-filtros";
import { ensayar } from "./ensayo";
import { sinCreados } from "./creados";
import { programaDelPedido } from "./programa-del-pedido";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { MARCA_DE_EJEMPLO, SIN_LOTE_POR_PROGRAMA, llaveDelObjetivo } from "./tipos";

/**
 * Acciones del programa en la pestaña Programa. Llaman las MISMAS funciones que la
 * pantalla (`editarPrograma` y `marcarSetterPorDefecto`): validación, rastro en `change_log` con origen mcp y reglas del
 * setter viven allá. Capacidad: `configuraPrograma`, la de la pantalla (las dos server actions de la app piden `gerente`).
 * Puerta del programa: `"ficha"`, la de la pestaña Programa, que deja a administración entrar a un programa
 * inactivo. Ninguna abre filas, así que declaran `sinCreados`.
 */

// ───────────────────────────────────────────── editar programa

/**
 * Los validadores de la pantalla (`esquemaPrograma.shape`), una llave por campo y SIN el slug (decisión de Mani, 8-dic: las URLs guardadas dependen de él y el MCP nunca lo
 * cambia) y parcial: lo que no viene conserva su valor actual. `.strict()` rechaza un `slug` que alguien fuerce.
 */
const argumentosEditar = z.object({
  programa_id: programaDelPedido,
  nombre: esquemaPrograma.shape.nombre.optional(),
  web_url: esquemaPrograma.shape.webUrl.optional(),
  calendly_url: esquemaPrograma.shape.calendlyUrl.optional(),
  dias_sin_actividad: esquemaPrograma.shape.diasSinActividad.optional(),
  muestra_minima_conversion: esquemaPrograma.shape.muestraMinimaConversion.optional(),
  corte_pago_rapido_dias: esquemaPrograma.shape.cortePagoRapidoDias.optional(),
  meta_leads_dia: esquemaPrograma.shape.metaLeadsDia.optional()
    .describe("Meta de leads por día hábil de todo el programa (entero ≥ 0), o null para dejarlo sin meta."),
  exige_cedula: esquemaPrograma.shape.exigeCedula.describe("Si el programa pide la cédula de sus students: avisa cuando falta, sin bloquear pagos ni etapas."),
}).strict();

interface ObjetivoEditar extends ObjetivoAccionMcp {
  datos: z.output<typeof argumentosEditar>;
}

type ProgramaGeneral = NonNullable<Awaited<ReturnType<typeof leerProgramaGeneralParaAccion>>>;

/** Lo que no viene conserva el valor guardado; el slug es siempre el actual leído de la base, nunca el de la petición. */
function entradaCompleta(actual: ProgramaGeneral, datos: ObjetivoEditar["datos"]): EntradaPrograma {
  return {
    nombre: datos.nombre ?? actual.nombre,
    slug: actual.slug,
    webUrl: datos.web_url !== undefined ? datos.web_url : actual.webUrl,
    calendlyUrl: datos.calendly_url !== undefined ? datos.calendly_url : actual.calendlyUrl,
    diasSinActividad: datos.dias_sin_actividad ?? actual.diasSinActividad,
    muestraMinimaConversion: datos.muestra_minima_conversion ?? actual.muestraMinimaConversion,
    cortePagoRapidoDias: datos.corte_pago_rapido_dias !== undefined ? datos.corte_pago_rapido_dias : actual.cortePagoRapidoDias,
    metaLeadsDia: datos.meta_leads_dia !== undefined ? datos.meta_leads_dia : actual.metaLeadsDia,
    exigeCedula: datos.exige_cedula ?? actual.exigeCedula,
  };
}

async function ejecutarEditar(db: Db, actor: ActorDeMovimiento, { datos }: ObjetivoEditar) {
  const actual = await leerProgramaGeneralParaAccion(db, datos.programa_id);
  if (!actual) throw new ErrorDeApp("No existe un programa con ese id.", 404);
  await editarPrograma(db, actor.userId, datos.programa_id, entradaCompleta(actual, datos), { origen: "mcp" });
  return (await leerProgramaGeneralParaAccion(db, datos.programa_id))!;
}

export const editarProgramaMcp: AccionMcp<typeof argumentosEditar, Awaited<ReturnType<typeof ejecutarEditar>>> = {
  clave: "editar_programa",
  titulo: "Editar los datos generales de un programa",
  cuandoUsarla: "Cuando administración cambia el nombre de un programa o sus parámetros: página web, enlace de Calendly, días sin actividad, muestra mínima de conversión, corte de pago rápido, meta de leads por día o si exige la cédula. Solo se pasa lo que cambia; lo demás se conserva. El slug (la dirección del programa) nunca se cambia desde el MCP.",
  argumentos: argumentosEditar,
  ejemplo: {
    dias_sin_actividad: 5,
  },
  puede: (contexto) => configuraPrograma(contexto.rol),
  puerta: "ficha", // La pestaña Programa abre con la puerta de la ficha y `editarProgramaAccion` exige el acceso al programa.
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, datos: entrada }],
  async ubicar(db, objetivo) {
    const programa = await leerProgramaParaAccion(db, objetivo.id);
    return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
  },
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoEditar;
    const actual = await leerProgramaGeneralParaAccion(db, objetivo.datos.programa_id);
    const prueba = await ensayar(db, (tx) => ejecutarEditar(tx, actor, objetivo));
    const resumenAntes = actual ? resumenDePrograma(actual) : null;
    const resumenDespues = prueba.ok ? resumenDePrograma(prueba.resultado) : null;
    // Solo los campos que cambian, antes → después.
    const campos = resumenAntes && resumenDespues
      ? (Object.keys(resumenAntes) as CampoDeProgramaVisible[]).filter((campo) => resumenAntes[campo] !== resumenDespues[campo])
      : [];
    const soloCambios = <T extends Record<string, unknown>>(resumen: T | null) =>
      resumen ? Object.fromEntries(campos.map((campo) => [campo, resumen[campo as string]])) : null;
    return {
      antes: soloCambios(resumenAntes),
      despues: soloCambios(resumenDespues),
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: !resumenAntes || !resumenDespues
          ? `editar los datos del programa: ${Object.entries(objetivo.datos).filter(([campo]) => campo !== "programa_id").map(([campo, valor]) => `${etiquetaDeCampoDePrograma(campo as CampoDeProgramaVisible)}: ${valor ?? "sin definir"}`).join("; ")}`
          : campos.length
            ? `cambiar: ${campos.map((campo) => `${etiquetaDeCampoDePrograma(campo)}: ${resumenAntes[campo]} → ${resumenDespues[campo]}`).join("; ")}`
            : "sin cambios",
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeProgramaGeneral(db, objetivo.id, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarEditar(db, actor, objetivo as ObjetivoEditar),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_PROGRAMA,
  efectoExterno: false,
};

// ───────────────────────────────────────────── setter por defecto

const argumentosSetter = z.object({
  programa_id: programaDelPedido,
  persona: z.string().trim().min(1, "Di quién es la persona (nombre o id), o null para quitar al setter por defecto.").nullable()
    .describe("Nombre o id de la persona que recibe por defecto los deals nuevos del programa, o null para quitar al actual. Debe trabajar leads y tener membresía activa en el programa."),
}).strict();

interface ObjetivoSetter extends ObjetivoAccionMcp {
  persona: string | null;
}

/** El nombre o id de la persona, resuelto entre quienes el CRM reconoce en el programa (el mismo resolvedor de los filtros de dueño). */
async function resolverPersona(db: Db, programId: string, valor: string | null): Promise<string | null> {
  if (valor === null) return null;
  const programa = await leerProgramaParaAccion(db, programId);
  if (!programa) throw new ErrorDeApp("No existe un programa con ese id.", 404);
  return (await resolverDueno(db, programId, programa.nombre, valor)).id;
}

async function ejecutarSetter(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoSetter) {
  const userId = await resolverPersona(db, objetivo.id, objetivo.persona);
  if (userId === await setterPorDefectoDelPrograma(db, objetivo.id)) {
    throw new ErrorDeApp(userId ? "Esa persona ya es el setter por defecto: no cambia nada." : "El programa no tiene setter por defecto: no cambia nada.", 409);
  }
  await marcarSetterPorDefecto(db, { userId: actor.userId, rol: actor.rol }, { programId: objetivo.id, userId }, { origen: "mcp" });
  return { setterId: await setterPorDefectoDelPrograma(db, objetivo.id) };
}

export const marcarSetterPorDefectoMcp: AccionMcp<typeof argumentosSetter, Awaited<ReturnType<typeof ejecutarSetter>>> = {
  clave: "marcar_setter_por_defecto",
  titulo: "Elegir el setter por defecto de un programa",
  cuandoUsarla: "Cuando administración elige quién recibe por defecto los deals nuevos de un programa, o lo quita. La persona se dice por nombre o id, debe trabajar leads y tener membresía activa en el programa; el anterior deja de serlo.",
  argumentos: argumentosSetter,
  ejemplo: {
    persona: `${MARCA_DE_EJEMPLO} Nombre de la persona`,
  },
  puede: (contexto) => configuraPrograma(contexto.rol),
  puerta: "ficha", // `marcarSetterPorDefectoAccion` exige el acceso al programa, igual que la pestaña Programa.
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, persona: entrada.persona }],
  async ubicar(db, objetivo) {
    const programa = await leerProgramaParaAccion(db, objetivo.id);
    return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
  },
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoSetter;
    const marcadoAntes = await setterPorDefectoDelPrograma(db, objetivo.id);
    const prueba = await ensayar(db, (tx) => ejecutarSetter(tx, actor, objetivo));
    const ids = [marcadoAntes, prueba.ok ? prueba.resultado.setterId : null].filter((id): id is string => id !== null);
    const nombres = (await nombresDeUsuariosYCohortes(db, ids, [])).usuarios;
    const persona = (id: string | null) => id === null ? null : { id, nombre: nombres.get(id) ?? "Sin nombre" };
    const antes = { setter_por_defecto: persona(marcadoAntes) };
    const despues = prueba.ok ? { setter_por_defecto: persona(prueba.resultado.setterId) } : null;
    return {
      antes,
      despues,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: !despues
          ? `elegir el setter por defecto: ${objetivo.persona ?? "ninguno"}`
          : `setter por defecto: ${antes.setter_por_defecto?.nombre ?? "ninguno"} → ${despues.setter_por_defecto?.nombre ?? "ninguno"}`,
      },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeSetterPorDefecto(db, objetivo.id, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarSetter(db, actor, objetivo as ObjetivoSetter),
  creados: sinCreados,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_PROGRAMA,
  efectoExterno: false,
};
