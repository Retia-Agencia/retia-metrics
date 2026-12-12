import { z } from "zod";
import { VISTAS_DE_LECTURA } from "@/lib/queries/mcp-lectura/catalogo";
import { TABLAS_DE_LECTURA } from "@/lib/queries/mcp-lectura/tablas";

const valor = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const salidaDeConsultarDatos = z.object({
  columnas: z.array(z.object({
    nombre: z.string().describe("Nombre de la columna devuelta."),
    tipo: z.enum(["texto", "numero", "fecha", "si_no", "otro"]).describe("Tipo de los valores de la columna."),
  }).strict()).describe("Columnas de la respuesta, en orden."),
  filas: z.array(z.record(z.string(), valor).describe("Una fila, por nombre de columna.")).describe("Filas devueltas, hasta el tope."),
  truncado: z.boolean().describe("Verdadero si la respuesta no trae todas las filas: agrega filtros, agrupa o pide menos columnas antes de concluir nada."),
  truncado_por: z.enum(["filas", "bytes"]).nullable().describe("Qué tope la cortó: filas (el límite de filas) o bytes (el tamaño total, por columnas grandes como raw o respuestas); nulo si llegó entera."),
  limite: z.number().int().describe("Tope de filas aplicado a esta llamada."),
  vistas_usadas: z.array(z.enum(VISTAS_DE_LECTURA)).describe("Vistas de hechos (mcp_lectura) que usa la consulta."),
  tablas_usadas: z.array(z.enum(TABLAS_DE_LECTURA)).describe("Tablas (mcp_tablas) que usa la consulta."),
  como_se_calculo: z.string().describe("Qué cuenta cada vista usada y con qué fecha, en palabras de negocio."),
  es_cifra_del_hub: z.literal(false).describe("Siempre falso: esta consulta es exploratoria y no es una cifra oficial del Hub."),
  metricas_del_hub_relacionadas: z.array(z.object({
    clave: z.string().describe("Clave de la métrica del Hub."),
    nombre: z.string().describe("Nombre de la métrica en el Hub."),
  }).strict()).describe("Métricas registradas del Hub que salen de las mismas vistas: capacidades, con su clave en `concepto`, dice con qué herramienta se pide la cifra oficial."),
}).strict();

export const salidaDeDefiniciones = z.object({
  consultar_datos_disponible: z.boolean().describe("Si consultar_datos está habilitada en este servidor."),
  reglas: z.array(z.string()).describe("Reglas que acompañan a toda consulta de datos."),
  vistas: z.array(z.object({
    nombre: z.string().describe("Nombre de la vista, dentro del esquema mcp_lectura."),
    fila: z.string().describe("Qué es una fila."),
    cuenta: z.string().describe("Qué cuenta y qué no, en palabras de negocio."),
    fecha: z.string().describe("Con qué fecha se ubica una fila en un periodo."),
    vigencia: z.string().describe("Qué registros anulados o descartados quedan fuera."),
    columnas: z.array(z.object({
      nombre: z.string().describe("Nombre de la columna."),
      tipo: z.enum(["texto", "fecha", "numero", "si_no", "id"]).describe("Tipo de la columna."),
      descripcion: z.string().describe("Qué significa."),
    }).strict()).optional().describe("Columnas de la vista; llegan al pedir una vista."),
    metricas_del_hub: z.array(z.object({
      clave: z.string().describe("Clave de la métrica."),
      nombre: z.string().describe("Nombre en el Hub."),
      consultar_con: z.string().nullable().describe("Herramienta que devuelve la cifra oficial; null si ninguna de las tuyas la devuelve: con `vista`, `nota` dice por qué."),
      argumentos: z.array(z.record(z.string(), z.unknown())).optional()
        .describe("Lo que esa herramienta recibe además del programa y el periodo, un juego por consulta; vacío si no recibe nada más. Si trae `periodo`, la cifra es de ese."),
      campo: z.string().optional().describe("En qué parte de la respuesta de esa herramienta viene la cifra."),
      nota: z.string().optional().describe("Lo que hay que saber para pedirla o leerla bien, como el filtro que falta escoger o de qué área es."),
      que: z.string().optional().describe("Qué mide."),
      formula: z.object({
        forma: z.enum(["razon", "suma", "conteo", "resta", "producto"]).describe("Operación."),
        terminos: z.array(z.string()).describe("Partes de la fórmula, en orden."),
      }).strict().optional().describe("Fórmula en palabras de negocio."),
      se_ubica_por: z.string().optional().describe("Con qué fecha se ubica en un periodo."),
      monedas: z.array(z.string()).optional().describe("Monedas en que se expresa; vacío si no es dinero."),
      cobertura: z.string().optional().describe("Cómo dice la métrica lo que no pudo calcular."),
    }).strict()).describe("Métricas registradas del Hub que salen de esta vista: su definición es la oficial."),
  }).strict()).describe("Vistas de hechos descritas."),
  tablas: z.array(z.object({
    nombre: z.string().describe("Nombre de la tabla, dentro del esquema mcp_tablas."),
    lee: z.string().describe("Qué filas de la tabla ve cada rol."),
    vigencia: z.string().optional().describe("Si trae lo anulado y cómo quitarlo."),
    columnas: z.array(z.object({
      nombre: z.string().describe("Nombre de la columna."),
      tipo: z.enum(["texto", "fecha", "numero", "si_no", "id"]).describe("Tipo de la columna."),
      descripcion: z.string().describe("Cómo cambia, con qué tabla une y si se oculta."),
    }).strict()).optional().describe("Columnas de la tabla; llegan al pedir una tabla."),
  }).strict()).describe("Tablas descritas: en índice sin argumentos, completa con `tabla`."),
}).strict();
