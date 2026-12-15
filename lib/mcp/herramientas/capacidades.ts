import { z } from "zod";
import { ErrorDeApp } from "@/lib/errors";
import { veEquipoComercial } from "@/lib/auth/roles";
import { FILAS_DE_TABLA, tablaClasificada } from "@/lib/crm/columnas";
import { dimensionesVisibles, HECHOS_CONSULTABLES } from "@/lib/queries/hechos/registro";
import { TABLAS_DE_LECTURA, tablasQueLee } from "@/lib/queries/mcp-lectura/tablas";
import type { Herramienta } from "./tipos";
import { capacidadesDeLectura } from "@/lib/auth/lectura";
import { negacionDeAccion } from "./acciones";
import { ACCIONES, accionPorClave } from "@/lib/mcp/acciones";
import { loteEnPalabras } from "@/lib/mcp/lotes";
import { COBERTURA_MCP, comoLoPide, listasAbiertas, type PedidoDeConcepto } from "@/lib/mcp/cobertura";
import { explicacionDe } from "@/lib/metricas/explicacion";
import { REGISTRO, type ClaveRegistrada } from "@/lib/metricas/registro";

const conceptos = Object.keys(REGISTRO) as [ClaveRegistrada, ...ClaveRegistrada[]];

const entrada = z.object({
  detalle: z.enum(["nombre", "resumen", "esquema"]).optional()
    .describe("Cuánto contar: nombre es el índice, resumen agrega cuándo usar cada una y esquema agrega sus argumentos, de una sola herramienta o acción a la vez. Sin pedirlo, llega el índice, o el resumen de lo que pediste."),
  herramienta: z.string().min(1).max(100).optional().describe("Nombre de una consulta del índice, para recibir solo esa."),
  accion: z.string().min(1).max(100).optional().describe("Clave de una acción del índice, para recibir solo esa."),
  concepto: z.enum(conceptos).optional().describe("Clave de una métrica del Hub, para saber qué mide y con qué herramienta se pide."),
  tabla: z.enum(TABLAS_DE_LECTURA).optional().describe("Nombre de una tabla del CRM, para ver de quién es cada fila y qué es cada una de sus columnas."),
}).strict();

const consulta = z.object({
  nombre: z.string().describe("Nombre estable de la herramienta."),
  titulo: z.string().optional().describe("Título legible de la consulta."),
  descripcion: z.string().optional().describe("Cuándo usar la consulta y qué devuelve."),
  entrada: z.record(z.string(), z.unknown()).optional().describe("Esquema JSON de los argumentos aceptados."),
  hechos: z.record(z.string(), z.object({
    dimensiones: z.array(z.string()).describe("Formas válidas de agrupar y filtrar este hecho."),
    medidas: z.array(z.string()).describe("Cifras que entrega este hecho."),
    filtros: z.array(z.string()).describe("Filtros disponibles para el rol actual."),
    valores: z.record(z.string(), z.array(z.object({
      valor: z.string().describe("Valor estable para agrupar o filtrar."),
      etiqueta: z.string().describe("Nombre legible del valor."),
    }).strict())).optional().describe("Valores cerrados de las dimensiones que los tienen."),
  }).strict()).optional().describe("Contrato consultable de cada hecho base."),
}).strict().describe("Consulta que la persona actual puede usar.");

const salida = z.object({
  consultas: z.array(consulta).describe("Herramientas de lectura disponibles para el rol actual; si pediste algo puntual, solo eso."),
  acciones: z.array(z.object({
    clave: z.string().describe("Nombre estable de la acción."),
    titulo: z.string().describe("Título legible de la acción."),
    cuando_usarla: z.string().optional().describe("Situación en la que conviene preparar esta acción."),
    se_deshace: z.boolean().optional().describe("Si una aplicación exitosa devuelve un evento para revertirla."),
    como_revertir: z.string().optional().describe("Cómo volver atrás cuando la acción no se deshace con un evento."),
    en_lote: z.string().optional().describe("Si la acción se prepara con varias filas a la vez y hasta cuántas, o por qué va de a una."),
    argumentos: z.record(z.string(), z.unknown()).optional().describe("Esquema JSON de los argumentos aceptados."),
    ejemplo: z.record(z.string(), z.unknown()).optional().describe("Ejemplo válido de argumentos."),
  }).strict()).describe("Acciones disponibles para el rol y la conexión actuales; si pediste algo puntual, solo eso."),
  todavia_solo_en_la_app: z.array(z.object({
    grupo: z.enum(["operacion", "configuracion"]).describe("Tipo de capacidad pendiente."),
    capacidad: z.string().describe("Acción expresada en palabras de negocio."),
  }).strict()).describe("Capacidades que todavía se hacen solo en la app."),
  concepto: z.object({
    nombre: z.string().describe("Nombre de negocio del concepto."),
    que: z.string().describe("Qué mide el concepto."),
    formula: z.object({
      forma: z.enum(["razon", "suma", "conteo", "resta", "producto"]).describe("Operación que relaciona los términos."),
      terminos: z.array(z.string()).describe("Partes de la fórmula en orden."),
      por1000: z.boolean().optional().describe("Si la razón se expresa por cada mil."),
    }).strict().describe("Fórmula canónica expresada en palabras de negocio."),
    variables: z.array(z.object({
      nombre: z.string().describe("Nombre de la variable."),
      explicacion: z.string().describe("Significado de la variable."),
    }).strict()).describe("Variables que intervienen en la fórmula."),
    via: z.array(z.string()).describe("Listas de consultar_metrica que abren sus filas con tu rol; si no hay, la herramienta que devuelve la cifra. Vacío si nada de lo tuyo lo abre."),
  }).strict().optional().describe("Definición canónica del concepto pedido."),
  tabla: z.object({
    nombre: z.string().describe("Nombre de la tabla en la base."),
    filas: z.enum(FILAS_DE_TABLA)
      .describe("De quién es cada fila: de un programa, de alguien del equipo, del dueño del deal, de una sola persona, de todos o solo del equipo técnico."),
    columnas: z.array(z.object({
      nombre: z.string().describe("Nombre de la columna en la base."),
      clase: z.enum(["directa", "accion", "fija", "secreta", "sin_uso"])
        .describe("Qué es la columna: directa se corrige sin reglas propias, y mientras no exista la acción genérica la cambia la app o alguna de las acciones que salen al pedir capacidades sin argumentos; acción se cambia solo con las acciones que se listan; fija no se cambia; secreta nunca se muestra; sin uso es de una tabla que nadie usa todavía."),
      acciones: z.array(z.string()).optional().describe("Acciones que hoy cambian la columna. Pueden ser alternativas o pasos en orden: para corregir la fecha, el monto o la moneda de un pago primero se anula el abono y luego se registra uno nuevo."),
      ticket: z.number().optional().describe("Número del ticket que construirá la acción que todavía no existe."),
      razon: z.string().optional().describe("Por qué la columna es como es, cuando hace falta decirlo."),
    }).strict()).describe("Cada columna de la tabla con su clase."),
  }).strict().optional().describe("La tabla pedida con su clasificación. Describe las columnas, no da acceso a sus filas."),
}).strict();

const DUENOS_DE_FILA: Record<(typeof FILAS_DE_TABLA)[number], string> = {
  programa: "de un programa",
  equipo: "de alguien del equipo",
  dueno: "del dueño del deal",
  propia: "de una sola persona",
  global: "de todos",
  developer: "del equipo técnico",
};

function resumirTabla(tabla: NonNullable<ReturnType<typeof tablaClasificada>>): string {
  const conAccion = tabla.columnas.filter((c) => c.clase === "accion").map((c) => `${c.nombre} (${c.acciones?.join(" o ") ?? "acción todavía en construcción"})`);
  const directas = tabla.columnas.filter((c) => c.clase === "directa").length;
  const cambios = conAccion.length > 0 ? `Se cambian con una acción: ${conAccion.join(", ")}.` : "Ninguna columna se cambia con una acción hoy.";
  const aparte = directas > 0 ? ` Otras ${directas} se corrigen sin reglas propias: hoy, en la app o con alguna acción; pide capacidades sin argumentos para ver cuáles.` : "";
  return `Las filas de ${tabla.nombre} son ${DUENOS_DE_FILA[tabla.filas]}. ${cambios}${aparte}`;
}

/**
 * Lo que la salida declara de una tabla. El registro de columnas trae además llaves internas (`campo` de Drizzle, `lectura`,
 * `audiencia` de las vistas de SQL) que la salida estricta rechazaría con un error interno.
 */
function tablaParaLaIa(tabla: NonNullable<ReturnType<typeof tablaClasificada>>) {
  return {
    nombre: tabla.nombre,
    filas: tabla.filas,
    columnas: tabla.columnas.map(({ nombre, clase, acciones, ticket, razon }) => ({
      nombre,
      clase,
      ...(acciones ? { acciones: [...acciones] } : {}),
      ...(ticket !== undefined ? { ticket } : {}),
      ...(razon ? { razon } : {}),
    })),
  };
}

function dondeSePide({ herramienta, argumentos, campo, nota }: PedidoDeConcepto): string {
  const con = argumentos.length > 0 ? ` con ${argumentos.map((juego) => JSON.stringify(juego)).join(" y ")}` : "";
  return [...(herramienta ? [`Se pide a ${herramienta}${con}${campo ? `, en ${campo}` : ""}.`] : []), ...(nota ? [nota] : [])].join(" ");
}

export const capacidadesMcp: Herramienta<typeof entrada, typeof salida> = {
  nombre: "capacidades",
  titulo: "Capacidades",
  descripcion: "Úsala cuando necesites descubrir qué consultas y acciones tiene el rol actual, conocer el esquema, dimensiones, medidas y filtros de una antes de llamarla, o saber qué acción cambia un dato (con `tabla`, la clase de cada columna). Sin argumentos devuelve el índice; con `herramienta`, `accion`, `concepto` o `tabla` devuelve solo eso. No consulta datos del negocio ni ejecuta acciones.",
  entrada,
  salida,
  puede: () => true,
  soloLectura: true,
  async ejecutar(contexto, pedido) {
    // Importación diferida: index registra esta herramienta y una importación estática crearía un ciclo.
    const { herramientasPara, negacionDeHerramienta } = await import("./index");
    const unaSola = Boolean(pedido.herramienta || pedido.accion);
    const puntual = unaSola || Boolean(pedido.concepto || pedido.tabla);
    const detalle = pedido.detalle === "esquema" && !unaSola ? "nombre" : pedido.detalle ?? (puntual ? "resumen" : "nombre");
    const permitidasPorRol = herramientasPara(contexto);
    // Lo que el rol no tiene no vuelve vacío: el error dice por qué y qué sí hay, igual que al llamarlo.
    if (pedido.herramienta && !permitidasPorRol.some((herramienta) => herramienta.nombre === pedido.herramienta)) {
      throw negacionDeHerramienta(pedido.herramienta, contexto);
    }
    const disponibles = permitidasPorRol.filter((herramienta) => puntual
      ? herramienta.nombre === pedido.herramienta
      : !["preparar_accion", "confirmar_cambio"].includes(herramienta.nombre));
    const consultas = disponibles.map((herramienta) => {
      const base: z.input<typeof consulta> = { nombre: herramienta.nombre, titulo: herramienta.titulo };
      if (detalle !== "nombre") base.descripcion = herramienta.descripcion;
      if (detalle === "esquema") {
        base.entrada = z.toJSONSchema(herramienta.entrada, { io: "input", unrepresentable: "any" });
        if (herramienta.nombre === "consultar_hechos") {
          const veEquipo = veEquipoComercial(contexto.rol);
          base.hechos = Object.fromEntries(Object.entries(HECHOS_CONSULTABLES).map(([nombre, hecho]) => {
            const dimensiones = dimensionesVisibles(hecho.dimensiones, veEquipo);
            return [nombre, {
              dimensiones,
              medidas: [...hecho.medidas],
              filtros: dimensiones,
              ...(hecho.valoresDeDimensiones ? { valores: Object.fromEntries(Object.entries(hecho.valoresDeDimensiones).map(([dimension, valores]) => [dimension, [...valores]])) } : {}),
            }];
          }));
        }
      }
      return base;
    });
    const seleccionada = pedido.accion ? accionPorClave(pedido.accion) : undefined;
    if (pedido.accion && !(contexto.escritura && seleccionada?.puede(contexto))) throw negacionDeAccion(pedido.accion, contexto);
    const permitidas = contexto.escritura
      ? ACCIONES.filter((accion) => accion.puede(contexto) && (puntual ? accion === seleccionada : true))
      : [];
    const acciones = permitidas.map((accion) => ({
      clave: accion.clave,
      titulo: accion.titulo,
      ...(detalle === "nombre" ? {} : { cuando_usarla: accion.cuandoUsarla, se_deshace: accion.seDeshace, en_lote: loteEnPalabras(accion.lote), ...(accion.comoRevertir ? { como_revertir: accion.comoRevertir } : {}) }),
      ...(detalle === "esquema" ? {
        argumentos: z.toJSONSchema(accion.argumentos, { io: "input", unrepresentable: "any" }) as Record<string, unknown>,
        ejemplo: accion.ejemplo as Record<string, unknown>,
      } : {}),
    }));
    const todaviaSoloEnLaApp = Object.values(COBERTURA_MCP)
      .filter((fila) => fila.clase === "pendiente")
      .map((fila) => ({ grupo: fila.grupo, capacidad: fila.capacidad }));
    const quien = { rol: contexto.rol, herramientas: new Set(permitidasPorRol.map((herramienta) => herramienta.nombre)) };
    const ruta = pedido.concepto ? comoLoPide(pedido.concepto, quien) : undefined;
    const concepto = pedido.concepto
      ? (() => {
          // Fuera de la tabla de Pauta, el Hub cuenta todas las áreas: la ficha no dice «de pauta» ahí.
          const explicacion = explicacionDe(pedido.concepto, ruta?.herramienta === "pauta_roas" ? {} : { universo: "todas" });
          const listas = listasAbiertas(pedido.concepto, quien);
          const via: string[] = listas.length > 0 ? listas : ruta?.herramienta ? [ruta.herramienta] : [];
          return {
            nombre: explicacion.rotulo,
            que: explicacion.que,
            formula: { ...explicacion.formula, terminos: [...explicacion.formula.terminos] },
            variables: [...explicacion.variables],
            via,
          };
        })()
      : undefined;
    // Como definiciones_de_metricas: una tabla que el rol no lee no se describe (credenciales y tablas de otro rol).
    // «Alguna fila en algún programa»: quien opera como closer cuenta con un programa operado, sin leerlos de la base.
    const { user } = contexto.session;
    const lector = capacidadesDeLectura({ userId: user.id, rol: contexto.rol, operaComoCloser: user.operaComoCloser, alcanceLimitado: user.alcanceLimitado ?? false, operaEn: user.operaComoCloser ? ["*"] : [] });
    if (pedido.tabla && !tablasQueLee(lector).includes(pedido.tabla)) {
      throw new ErrorDeApp(`No existe la tabla «${pedido.tabla}» para tu rol.`, 404, "tabla");
    }
    const tabla = pedido.tabla ? tablaClasificada(pedido.tabla) : undefined;
    const texto = [
      ...(puntual ? [] : [
        `${consultas.length} consultas y ${acciones.length} acciones disponibles para ti.`,
        "Para ver solo una, con sus argumentos, pide `herramienta` o `accion` con detalle esquema; con detalle resumen llega cuándo usar cada una.",
        "Con `concepto` ves qué mide una métrica y dónde se pide; con `tabla`, qué es cada columna y qué la cambia.",
      ]),
      ...(pedido.herramienta ? disponibles.map((herramienta) => `${herramienta.titulo} (${herramienta.nombre}): ${herramienta.descripcion}`) : []),
      ...(pedido.accion ? permitidas.map((accion) => `${accion.titulo} (${accion.clave}): ${accion.cuandoUsarla} ${accion.seDeshace ? "Se puede deshacer." : "No se puede deshacer."} ${loteEnPalabras(accion.lote)}`) : []),
      ...(concepto && ruta ? [`${concepto.nombre}: ${concepto.que} ${dondeSePide(ruta)}`] : []),
      ...(tabla ? [resumirTabla(tabla)] : []),
      ...(!puntual && todaviaSoloEnLaApp.length > 0 ? [`${todaviaSoloEnLaApp.length} capacidades todavía solo en la app.`] : []),
    ].join(" ");
    return {
      texto,
      estructurado: {
        consultas,
        acciones,
        todavia_solo_en_la_app: todaviaSoloEnLaApp,
        ...(concepto ? { concepto } : {}),
        ...(tabla ? { tabla: tablaParaLaIa(tabla) } : {}),
      },
    };
  },
};
