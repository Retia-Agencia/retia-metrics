import { z } from "zod";
import { ErrorDeApp } from "@/lib/errors";
import { programasVisibles } from "@/lib/auth/alcance";
import { capacidadesDeLectura } from "@/lib/auth/lectura";
import { operativosEntre } from "@/lib/auth/operacion";
import { puedeConsultarDatos } from "@/lib/auth/roles";
import { comoLoPide, comoSePide, explicacionEnElMcp } from "@/lib/mcp/cobertura";
import { salidaDeConsultarDatos, salidaDeDefiniciones } from "@/lib/mcp/salidas/datos";
import { fichaDe, REGISTRO, type AnclaDeFecha, type ClaveRegistrada } from "@/lib/metricas/registro";
import {
  CATALOGO_DE_VISTAS,
  REGLAS_DE_LECTURA,
  VISTA_POR_ANCLA,
  VISTAS_DE_LECTURA,
  type TipoDeColumna,
  type VistaDeLectura,
} from "@/lib/queries/mcp-lectura/catalogo";
import { BYTES_MAXIMOS, consultarDatos, FILAS_MAXIMAS, FILAS_POR_DEFECTO, type Corte } from "@/lib/queries/mcp-lectura/consultar";
import { describirTabla, TABLAS_DE_LECTURA, tablasQueLee } from "@/lib/queries/mcp-lectura/tablas";
import { vistasQueLee } from "@/lib/queries/mcp-lectura/vistas-de-hechos";
import { nombreDeConcepto } from "@/lib/vocabulario-metricas";
import { campoPrograma, DESCRIPCION_DEL_PROGRAMA, programaVisible } from "./programa";
import type { ContextoMcp, Herramienta } from "./tipos";

const entradaDatos = z.object({
  sql: z.string().min(1).max(8_000).describe("Un solo SELECT sobre las vistas de los esquemas mcp_lectura y mcp_tablas."),
  programa: campoPrograma.optional().describe(`${DESCRIPCION_DEL_PROGRAMA} Acota la consulta a ese programa; sin él, ves todos los que te tocan.`),
  limite: z.number().int().min(1).max(FILAS_MAXIMAS).default(FILAS_POR_DEFECTO).describe("Tope de filas devueltas."),
}).strict();

/** Las métricas registradas que se ubican en la vista por su ancla de fecha: su definición es la oficial. */
function metricasDeLaVista(vista: VistaDeLectura) {
  return (Object.keys(REGISTRO) as ClaveRegistrada[])
    .filter((clave) => {
      const ancla: AnclaDeFecha = fichaDe(clave).anclaDeFecha;
      return ancla !== "sin_fecha" && VISTA_POR_ANCLA[ancla] === vista;
    })
    .map((clave) => ({ clave, nombre: nombreDeConcepto(clave), ficha: fichaDe(clave) }));
}

const ANCLAS_EN_PALABRAS = {
  primer_pago_del_deal: "día de su primer pago vigente (o de su entrada a Abonado o Completo si no tiene abono)",
  primer_pago_de_la_linea: "día de su primer abono vigente propio (sin abono propio, el día de la venta del deal, o el día en que se agregó la línea si fue después)",
  fecha_del_abono: "fecha del abono",
  fecha_del_envio: "fecha del envío",
  fecha_de_creacion_de_la_cita: "fecha de creación de la cita",
  primera_aplicacion: "día de su primera aplicación",
  hora_de_la_cita: "hora de la cita",
  fecha_del_gasto: "día del gasto cargado",
  sin_fecha: "no se ubica en un periodo",
} as const satisfies Record<AnclaDeFecha, string>;

/** Quién lee y dónde: los programas que ve, los que opera y sus capacidades, como en la app. */
async function lectorDeLaSesion(contexto: ContextoMcp, programa?: string) {
  const visibles = programa
    ? [await programaVisible(contexto, programa)]
    : await programasVisibles(contexto.session.user.id, contexto.rol, contexto.db);
  const { user } = contexto.session;
  const actor = { userId: user.id, rol: contexto.rol, operaComoCloser: user.operaComoCloser };
  const operados = await operativosEntre(contexto.db, actor, visibles);
  return {
    programaIds: visibles.map((visible) => visible.id),
    persona: user.id,
    ...capacidadesDeLectura({ ...actor, alcanceLimitado: user.alcanceLimitado ?? false, operaEn: operados.map((operado) => operado.id) }),
  };
}

export const consultarDatosMcp: Herramienta<typeof entradaDatos, typeof salidaDeConsultarDatos> = {
  nombre: "consultar_datos",
  titulo: "Consultar datos",
  descripcion:
    "Úsala cuando ninguna otra herramienta responda la pregunta y necesites explorar los datos con un SELECT (cruces, listas largas, hipótesis). " +
    "Si la pregunta es una métrica registrada del Hub (ventas, citas, caja, tasas), usa consultar_metrica o resumen_del_hub: esas son las cifras oficiales. " +
    "Lee solo las vistas de mcp_lectura (hechos con su definición) y mcp_tablas (cada tabla tal cual) que describe definiciones_de_metricas, " +
    "en las filas que tu rol ve en la app; devuelve filas con tope y dice cómo se calculó; el resultado no es una cifra del Hub.",
  entrada: entradaDatos,
  salida: salidaDeConsultarDatos,
  puede: (contexto) => puedeConsultarDatos(contexto.rol) && Boolean(contexto.conexionDeLectura),
  soloLectura: true,
  async ejecutar(contexto, pedido) {
    const conexion = contexto.conexionDeLectura;
    if (!conexion) throw new Error("consultar_datos se ejecutó sin conexión de lectura.");
    const resultado = await consultarDatos(conexion, { ...(await lectorDeLaSesion(contexto, pedido.programa)), sql: pedido.sql, limite: pedido.limite });
    const partes = [
      ...resultado.vistas.map((vista) => {
        const { cuenta, fecha } = CATALOGO_DE_VISTAS[vista];
        return `${vista}: ${cuenta} Se ubica por: ${fecha}`;
      }),
      ...resultado.tablas.map((tabla) => `tabla ${tabla}: sus filas tal cual. ${describirTabla(tabla).vigencia}`),
    ];
    const comoSeCalculo = partes.length === 0 ? "Consulta exploratoria sobre las vistas de lectura." : partes.join(" ");
    const relacionadas = [...new Map(resultado.vistas.flatMap(metricasDeLaVista).map((m) => [m.clave, { clave: m.clave, nombre: m.nombre }])).values()];
    const respuestaCon = (cuantas: number) => {
      const truncadoPor: Corte | null = cuantas < resultado.filas.length ? "bytes" : resultado.truncadoPor;
      const corte = truncadoPor === "filas"
        ? ` (hay más: tope de ${resultado.limite} filas)`
        : truncadoPor === "bytes" ? ` (hay más: tope de ${BYTES_MAXIMOS / 1_000} KB; pide menos columnas o menos filas)` : "";
      return {
        texto: `${cuantas} filas${corte}. ${comoSeCalculo} No es una cifra del Hub.`,
        estructurado: {
          columnas: resultado.columnas,
          filas: resultado.filas.slice(0, cuantas),
          truncado: truncadoPor !== null,
          truncado_por: truncadoPor,
          limite: resultado.limite,
          vistas_usadas: resultado.vistas,
          tablas_usadas: resultado.tablas,
          como_se_calculo: comoSeCalculo,
          es_cifra_del_hub: false as const,
          metricas_del_hub_relacionadas: relacionadas,
        },
      };
    };
    return respuestaDentroDelTope(resultado.filas.length, respuestaCon);
  },
};

/**
 * Lo que el transporte suma alrededor del resultado y aquí no se ve: `{"jsonrpc":"2.0","id":…,"result":…}`, unos 50 bytes más
 * el id que eligió el cliente. Un KB lo cubre con holgura sin quitar filas que importen.
 */
const BYTES_DEL_SOBRE_JSON_RPC = 1_024;

/**
 * La base corta por el texto de cada fila, pero la respuesta repite el nombre de cada columna en cada fila y suma el sobre:
 * puede pasar del tope que el cliente lee. Se mide la respuesta final (texto y estructurado, como la envía el servidor, más el
 * margen del sobre JSON-RPC) y se quedan las filas que caben, buscando el corte por bisección.
 */
function respuestaDentroDelTope<R extends { texto: string; estructurado: unknown }>(filas: number, respuestaCon: (cuantas: number) => R): R {
  const cabe = (cuantas: number) => {
    const { texto, estructurado } = respuestaCon(cuantas);
    return Buffer.byteLength(JSON.stringify({ content: [{ type: "text", text: texto }], structuredContent: estructurado }), "utf8") <= BYTES_MAXIMOS - BYTES_DEL_SOBRE_JSON_RPC;
  };
  if (cabe(filas)) return respuestaCon(filas);
  let dentro = 0;
  let fuera = filas;
  while (fuera - dentro > 1) {
    const medio = Math.floor((dentro + fuera) / 2);
    if (cabe(medio)) dentro = medio;
    else fuera = medio;
  }
  return respuestaCon(dentro);
}

const entradaDefiniciones = z.object({
  vista: z.enum(VISTAS_DE_LECTURA).optional().describe("Una vista de hechos, con sus columnas y la fórmula de sus métricas; sin ella ni tabla llega el índice de todas."),
  tabla: z.enum(TABLAS_DE_LECTURA).optional().describe("Una tabla de mcp_tablas, con quién lee qué filas y sus columnas."),
}).strict();

export const definicionesDeMetricasMcp: Herramienta<typeof entradaDefiniciones, typeof salidaDeDefiniciones> = {
  nombre: "definiciones_de_metricas",
  titulo: "Definiciones de métricas",
  descripcion:
    "Úsala cuando vayas a usar consultar_datos y necesites saber qué vistas y tablas existen, qué cuenta cada una y con qué fecha, y qué métricas oficiales del Hub salen de ellas. " +
    "Sin argumentos devuelve el índice de vistas, métricas y tablas; con `vista`, sus columnas y cómo se pide cada métrica; con `tabla`, sus columnas. No consulta datos del negocio.",
  entrada: entradaDefiniciones,
  salida: salidaDeDefiniciones,
  puede: (contexto) => puedeConsultarDatos(contexto.rol),
  soloLectura: true,
  async ejecutar(contexto, pedido) {
    // Importación diferida: index registra esta herramienta y una importación estática crearía un ciclo.
    const { herramientasPara } = await import("./index");
    const quien = { rol: contexto.rol, herramientas: new Set(herramientasPara(contexto).map((herramienta) => herramienta.nombre)) };
    const lector = pedido.tabla && !pedido.vista ? null : await lectorDeLaSesion(contexto);
    const leidas = lector ? vistasQueLee(lector) : [];
    if (pedido.vista && !leidas.includes(pedido.vista)) {
      throw new ErrorDeApp(`Tu rol no lee ninguna fila de la vista ${pedido.vista}. Vistas que lees: ${leidas.join(", ") || "ninguna"}.`, 403, "vista_por_rol");
    }
    const nombres = pedido.vista ? [pedido.vista] : pedido.tabla ? [] : leidas;
    const vistas = nombres.map((nombre) => {
      const definicion = CATALOGO_DE_VISTAS[nombre];
      const base = { nombre, fila: definicion.fila, cuenta: definicion.cuenta, fecha: definicion.fecha, vigencia: definicion.vigencia };
      // Una métrica que se pide por alguna vía, pero no por ninguna del rol, no se ofrece: tampoco la podría pedir.
      const metricas = metricasDeLaVista(nombre)
        .map((metrica) => ({ ...metrica, pedido: comoLoPide(metrica.clave, quien) }))
        .filter((metrica) => metrica.pedido.herramienta !== null || comoSePide(metrica.clave).herramienta === null);
      if (!pedido.vista) {
        return { ...base, metricas_del_hub: metricas.map(({ clave, nombre: rotulo, pedido: { herramienta } }) => ({ clave, nombre: rotulo, consultar_con: herramienta })) };
      }
      return {
        ...base,
        columnas: Object.entries(definicion.columnas as Record<string, { tipo: TipoDeColumna; descripcion: string }>)
          .map(([columna, datos]) => ({ nombre: columna, ...datos })),
        metricas_del_hub: metricas.map(({ clave, nombre: rotulo, ficha, pedido: { herramienta, argumentos, campo, nota } }) => {
          const explicacion = explicacionEnElMcp(clave, herramienta);
          return {
            clave,
            nombre: rotulo,
            consultar_con: herramienta,
            argumentos,
            ...(campo ? { campo } : {}),
            ...(nota ? { nota } : {}),
            que: explicacion.que,
            formula: { forma: explicacion.formula.forma, terminos: [...explicacion.formula.terminos] },
            se_ubica_por: ANCLAS_EN_PALABRAS[ficha.anclaDeFecha],
            monedas: ficha.monedas.map((moneda) => moneda.toUpperCase()),
            cobertura: ficha.cobertura,
          };
        }),
      };
    });
    const tablas = pedido.tabla
      ? [describirTabla(pedido.tabla)]
      : pedido.vista || !lector ? [] : tablasQueLee(lector).map((tabla) => ({ nombre: tabla, lee: describirTabla(tabla).lee }));
    const disponible = Boolean(contexto.conexionDeLectura);
    return {
      texto: [
        pedido.vista
          ? `La vista ${pedido.vista}, con sus columnas y sus métricas.`
          : pedido.tabla
            ? `La tabla ${pedido.tabla} (mcp_tablas.${pedido.tabla}), con quién lee qué filas y sus columnas.`
            : `${vistas.length} vistas y las ${tablas.length} tablas de las que tu rol lee filas, en índice: pide \`vista\` o \`tabla\` para ver sus columnas.`,
        ...(disponible ? [] : ["consultar_datos no está habilitada en este servidor: falta su conexión de lectura."]),
        "La cifra oficial de una métrica la da la herramienta de su `consultar_con`.",
      ].join(" "),
      estructurado: { consultar_datos_disponible: disponible, reglas: [...REGLAS_DE_LECTURA], vistas, tablas },
    };
  },
};
