import { z } from "zod";
import { configuraPrograma } from "@/lib/auth/roles";
import {
  huellaDeEstadoYPlantilla,
  huellaDeProgramaGeneral,
  huellaDeProgramasExistentes,
  huellaDeSetterPorDefecto,
  leerEstadoYPlantillaParaAccion,
  leerProgramaGeneralParaAccion,
  etiquetaDeCampoDePrograma,
  resumenDePrograma,
  type CampoDeProgramaVisible,
} from "@/lib/catalogo/configuracion-para-accion";
import {
  crearPrograma, desactivarPrograma, editarPlantillaLead, editarPrograma, esquemaPrograma, reactivarPrograma, type EntradaPrograma,
} from "@/lib/catalogo/programas";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import type { Db } from "@/lib/db/tipos";
import { marcarSetterPorDefecto, setterPorDefectoDelPrograma } from "@/lib/deals/setter-por-defecto";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { nombresDeUsuariosYCohortes, resolverDueno } from "@/lib/queries/resolver-filtros";
import { ensayar } from "./ensayo";
import { sinCreados, type CreadoMcp } from "./creados";
import { administraCatalogosEnMcp } from "./capacidad";
import { argumentoDeMapeo, CAMPOS_VALIDOS, cambiosDeMapeo } from "./mapeo";
import { programaDelPedido } from "./programa-del-pedido";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { MARCA_DE_EJEMPLO, SIN_LOTE_POR_PROGRAMA, llaveDelObjetivo } from "./tipos";

/**
 * Acciones del programa en la pestaña Programa. Llaman las MISMAS funciones de `lib/` que la
 * pantalla: validación, rastro en `change_log` con origen mcp y reglas viven allá. Capacidad: `configuraPrograma`, la de
 * la pantalla (sus server actions piden `gerente`). Puerta del programa: `"ficha"`, la de la pestaña Programa, que deja
 * a administración entrar a un programa inactivo. La excepción es crear uno: es administración global, como en la app.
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
  dias_sin_actividad: esquemaPrograma.shape.diasSinActividad.optional(),
  muestra_minima_conversion: esquemaPrograma.shape.muestraMinimaConversion.optional(),
  corte_pago_rapido_dias: esquemaPrograma.shape.cortePagoRapidoDias.optional(),
  meta_leads_dia: esquemaPrograma.shape.metaLeadsDia.optional()
    .describe("Meta de leads por día hábil de todo el programa (entero ≥ 0), o null para dejarlo sin meta."),
  exige_cedula: esquemaPrograma.shape.exigeCedula.describe("Si el programa pide la cédula de sus students: avisa cuando falta, sin bloquear pagos ni etapas."),
  identificador_fluxi: esquemaPrograma.shape.fluxiRuleKey
    .describe("El identificador (rule_key) con que Fluxi marca los avisos de este programa, o null para quitarlo. No puede repetirse entre programas."),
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
    calendlyUrl: actual.calendlyUrl,
    diasSinActividad: datos.dias_sin_actividad ?? actual.diasSinActividad,
    muestraMinimaConversion: datos.muestra_minima_conversion ?? actual.muestraMinimaConversion,
    cortePagoRapidoDias: datos.corte_pago_rapido_dias !== undefined ? datos.corte_pago_rapido_dias : actual.cortePagoRapidoDias,
    metaLeadsDia: datos.meta_leads_dia !== undefined ? datos.meta_leads_dia : actual.metaLeadsDia,
    exigeCedula: datos.exige_cedula ?? actual.exigeCedula,
    fluxiRuleKey: datos.identificador_fluxi !== undefined ? datos.identificador_fluxi : actual.fluxiRuleKey,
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
  cuandoUsarla: "Cuando administración cambia el nombre de un programa o sus parámetros: página web, días sin actividad, muestra mínima de conversión, corte de pago rápido, meta de leads por día, si exige la cédula o su identificador de Fluxi. Solo se pasa lo que cambia; lo demás se conserva. El slug (la dirección del programa) nunca se cambia desde el MCP, y el enlace de Calendly se cambia con configurar_reparto_de_turnos.",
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

// ───────────────────────────────────────────── crear programa

const argumentosCrear = z.object({
  programa_id: programaDelPedido,
  nombre: esquemaPrograma.shape.nombre.describe("Nombre del programa nuevo (máximo 120 caracteres). No puede repetir el de otro."),
  slug: esquemaPrograma.shape.slug
    .describe("La dirección del programa en el CRM: minúsculas, números y guiones. No se puede cambiar después."),
}).strict();

interface ObjetivoCrear extends ObjetivoAccionMcp {
  nombre: string;
  slug: string;
}

const ejecutarCrear = (db: Db, actor: ActorDeMovimiento, { nombre, slug }: ObjetivoCrear) =>
  crearPrograma(db, actor.userId, { nombre, slug }, { origen: "mcp" });

export const crearProgramaMcp: AccionMcp<typeof argumentosCrear, Awaited<ReturnType<typeof ejecutarCrear>>> = {
  clave: "crear_programa",
  titulo: "Crear un programa",
  cuandoUsarla: "Cuando administración abre un programa nuevo. Nace inactivo: nadie lo ve en la operación hasta completar su configuración y activarlo con activar_programa. El programa del pedido es cualquiera que ya exista; no cambia.",
  argumentos: argumentosCrear,
  ejemplo: {
    nombre: `${MARCA_DE_EJEMPLO} Nombre del programa`,
    slug: "programa-nuevo",
  },
  puede: administraCatalogosEnMcp,
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, nombre: entrada.nombre, slug: entrada.slug }],
  async ubicar(db, objetivo) {
    const programa = await leerProgramaParaAccion(db, objetivo.id);
    return programa ? { programId: programa.id, nombre: (objetivo as ObjetivoCrear).nombre, antes: null } : null;
  },
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoCrear;
    const prueba = await ensayar(db, (tx) => ejecutarCrear(tx, actor, objetivo));
    return {
      antes: null,
      despues: prueba.ok ? { nombre: objetivo.nombre, slug: objetivo.slug, activo: false } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: { resumen: `crear el programa «${objetivo.nombre}» con la dirección ${objetivo.slug}, inactivo; la dirección no se cambia después` },
    };
  },
  huella: (db) => huellaDeProgramasExistentes(db),
  aplicar: (db, actor, objetivo) => ejecutarCrear(db, actor, objetivo as ObjetivoCrear),
  creados: (programa): CreadoMcp[] => [{ tipo: "programa", id: String(programa.id) }],
  seDeshace: false,
  comoRevertir: "Un programa no se borra: se deja inactivo, y con editar_programa se le cambia el nombre.",
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_PROGRAMA,
  efectoExterno: false,
};

// ───────────────────────────────────────────── activar y desactivar programa

const argumentosDelPrograma = z.object({ programa_id: programaDelPedido }).strict();

function cambioDeActivo(propia: {
  activo: boolean;
  resumen: string;
  yaEsta: string;
  ejecutar: typeof reactivarPrograma;
} & Pick<AccionMcp, "clave" | "titulo" | "cuandoUsarla" | "comoRevertir">): AccionMcp<typeof argumentosDelPrograma> {
  const { activo, resumen, yaEsta, ejecutar, ...textos } = propia;
  const escribir = async (db: Db, actor: ActorDeMovimiento, id: string) => {
    if ((await leerEstadoYPlantillaParaAccion(db, id))?.activo === activo) throw new ErrorDeApp(yaEsta, 409);
    return ejecutar(db, actor.userId, id, { origen: "mcp" });
  };
  return {
    ...textos,
    argumentos: argumentosDelPrograma,
    ejemplo: {},
    puede: (contexto) => configuraPrograma(contexto.rol),
    puerta: "ficha",
    objetivoAusente: "No existe ese programa.",
    objetivos: (entrada) => [{ id: entrada.programa_id }],
    async ubicar(db, objetivo) {
      const programa = await leerEstadoYPlantillaParaAccion(db, objetivo.id);
      return programa ? { programId: programa.id, nombre: programa.nombre, antes: { activo: programa.activo } } : null;
    },
    async revisar(db, actor, objetivo) {
      const actual = await leerEstadoYPlantillaParaAccion(db, objetivo.id);
      const prueba = await ensayar(db, (tx) => escribir(tx, actor, objetivo.id));
      return {
        antes: actual && { activo: actual.activo },
        despues: prueba.ok ? { activo } : null,
        sePuedeAplicar: prueba.ok,
        razon: prueba.ok ? null : prueba.razon,
        detalle: { resumen },
      };
    },
    huella: (db, objetivo, opciones) => huellaDeEstadoYPlantilla(db, objetivo.id, opciones?.bloquear),
    aplicar: (db, actor, objetivo) => escribir(db, actor, objetivo.id),
    creados: sinCreados,
    seDeshace: false,
    llaveDeRepetido: llaveDelObjetivo("el programa"),
    lote: SIN_LOTE_POR_PROGRAMA,
    efectoExterno: false,
  };
}

export const activarProgramaMcp = cambioDeActivo({
  clave: "activar_programa",
  titulo: "Activar un programa",
  cuandoUsarla: "Cuando administración abre a la operación un programa inactivo. Solo se activa con su configuración completa: si falta un paso, la respuesta dice cuál.",
  activo: true,
  resumen: "activar el programa: entra a la navegación y a la operación del equipo",
  yaEsta: "El programa ya está activo: no cambia nada.",
  ejecutar: reactivarPrograma,
  comoRevertir: "Se desactiva con desactivar_programa.",
});

export const desactivarProgramaMcp = cambioDeActivo({
  clave: "desactivar_programa",
  titulo: "Desactivar un programa",
  cuandoUsarla: "Cuando administración saca un programa de la operación. Conserva todos sus datos; deja de salir en la navegación y en las consultas de la operación.",
  activo: false,
  resumen: "desactivar el programa: sale de la navegación y de la operación del equipo; sus datos se conservan y sus fuentes activas siguen recibiendo envíos",
  yaEsta: "El programa ya está inactivo: no cambia nada.",
  ejecutar: desactivarPrograma,
  comoRevertir: "Se activa de nuevo con activar_programa, si su configuración sigue completa.",
});

// ───────────────────────────────────────────── plantilla del lead

const argumentosPlantilla = z.object({
  programa_id: programaDelPedido,
  plantilla: argumentoDeMapeo.describe(`La plantilla COMPLETA que queda: campo del CRM → texto de la pregunta o encabezado (uno o varios). Reemplaza la actual: lo que no venga se quita, y vacía la borra. ${CAMPOS_VALIDOS}`),
}).strict();

interface ObjetivoPlantilla extends ObjetivoAccionMcp {
  plantilla: z.output<typeof argumentoDeMapeo>;
}

async function ejecutarPlantilla(db: Db, actor: ActorDeMovimiento, { id, plantilla }: ObjetivoPlantilla) {
  const actual = await leerEstadoYPlantillaParaAccion(db, id);
  if (!actual) throw new ErrorDeApp("No existe ese programa.", 404);
  const cambios = cambiosDeMapeo(actual.plantillaLead, plantilla);
  if (cambios.length === 0) throw new ErrorDeApp("La plantilla ya es esa: no cambia nada.", 409);
  await editarPlantillaLead(db, actor.userId, id, plantilla, { origen: "mcp" });
  return cambios;
}

export const editarPlantillaDelLeadMcp: AccionMcp<typeof argumentosPlantilla, Awaited<ReturnType<typeof ejecutarPlantilla>>> = {
  clave: "editar_plantilla_del_lead",
  titulo: "Editar la plantilla del lead de un programa",
  cuandoUsarla: "Cuando cambia qué pregunta de los formularios del programa alimenta cada campo de la persona. Vale para todas sus fuentes, salvo lo que cada una ajuste en su mapeo. Reemplaza la plantilla entera: lee antes la actual (programs.plantilla_lead, por consultar_datos) y manda también lo que no cambia.",
  argumentos: argumentosPlantilla,
  ejemplo: {
    plantilla: { telefono: `${MARCA_DE_EJEMPLO} Tu número de WhatsApp` },
  },
  puede: (contexto) => configuraPrograma(contexto.rol),
  puerta: "ficha",
  objetivoAusente: "No existe ese programa.",
  objetivos: (entrada) => [{ id: entrada.programa_id, plantilla: entrada.plantilla }],
  async ubicar(db, objetivo) {
    const programa = await leerProgramaParaAccion(db, objetivo.id);
    return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
  },
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoPlantilla;
    const actual = await leerEstadoYPlantillaParaAccion(db, objetivo.id);
    const prueba = await ensayar(db, (tx) => ejecutarPlantilla(tx, actor, objetivo));
    return {
      antes: actual && { plantilla: actual.plantillaLead },
      despues: prueba.ok ? { plantilla: objetivo.plantilla } : null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: { resumen: `cambiar la plantilla del lead: ${prueba.ok ? prueba.resultado.join("; ") : "sin cambios"}` },
    };
  },
  huella: (db, objetivo, opciones) => huellaDeEstadoYPlantilla(db, objetivo.id, opciones?.bloquear),
  aplicar: (db, actor, objetivo) => ejecutarPlantilla(db, actor, objetivo as ObjetivoPlantilla),
  creados: sinCreados,
  seDeshace: false,
  comoRevertir: "Se vuelve a guardar la plantilla anterior con esta misma acción; la vista previa la muestra en «antes».",
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  lote: SIN_LOTE_POR_PROGRAMA,
  efectoExterno: false,
};
