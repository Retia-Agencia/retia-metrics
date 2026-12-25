import { z } from "zod";
import { configuraPrograma } from "@/lib/auth/roles";
import {
  asignarSkuDeEnlacePago, crearEnlacePago, desactivarEnlacePago, esquemaEnlacePago, reemplazarEnlacePago,
} from "@/lib/catalogo/enlaces-pago";
import {
  contarAbonosDePlataforma, dominioDe, enlacePedido, huellaDePagos, leerPagosParaAccion, montoDeEnlace, nombreDePlataforma, nombreDeSku,
  plataformaPedida, resumenDeEnlace, skuPedido, type EnlaceDelEstado, type EstadoDePagos,
} from "@/lib/catalogo/pagos-para-accion";
import { asociarPrograma, crearOVincularPlataforma, desasociarPrograma, esquemaPlataformaPago } from "@/lib/catalogo/plataformas";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { esquemaUrlHttps } from "@/lib/enlaces/guardados";
import { ErrorDeApp } from "@/lib/errors";
import { abreOperacionMcp } from "@/lib/mcp/herramientas/tipos";
import { MONEDAS } from "@/lib/monedas";
import { codigoOff } from "@/lib/pagos/traducir";
import type { CreadoMcp } from "./creados";
import { ensayar } from "./ensayo";
import { programaDelPedido } from "./programa-del-pedido";
import { unir } from "./resumen";
import type { AccionMcp, ObjetivoAccionMcp } from "./tipos";
import { MARCA_DE_EJEMPLO, SIN_LOTE_POR_VALOR, llaveDelObjetivo } from "./tipos";

/**
 * Las plataformas y los enlaces de pago de un programa. Llaman las MISMAS funciones que la pantalla (`lib/catalogo/plataformas.ts`
 * y `enlaces-pago.ts`): acceso al programa, reglas y rastro con origen mcp viven allá.
 *
 * Es dinero: la vista previa trae el enlace completo, su dominio aparte y el monto con su moneda. El enlace no se recorta ni se
 * enmascara aunque su URL lleve un código largo: es lo que se le manda al cliente, los closers ya lo ven entero en Recursos y a
 * medias no se puede comprobar a dónde lleva.
 *
 * Capacidad: configurar el programa, la de la pestaña. Crear una plataforma es además de quien opera, que la da de alta al
 * registrar un abono.
 */

const actorDeLib = (actor: ActorDeMovimiento) => ({ id: actor.userId, rol: actor.rol });
const ORIGEN = { origen: "mcp" } as const;

/** Lo que un cambio deja a la vista, igual en el ensayo de la vista previa y al aplicarlo. */
interface CambioDePagos {
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown>;
  resumen: string;
  avisos: (string | false | null)[];
  creados: CreadoMcp[];
}

interface ObjetivoDePagos<D> extends ObjetivoAccionMcp {
  datos: D;
}

async function leerEstado(db: Db, programId: string): Promise<EstadoDePagos> {
  const estado = await leerPagosParaAccion(db, programId);
  if (!estado) throw new ErrorDeApp("No existe ese programa.", 404);
  return estado;
}

function accionDePagos<E extends z.ZodObject>(propia: {
  puede?: AccionMcp["puede"];
  /** Lo pedido en una frase, para cuando no se puede aplicar y no hay un resultado que mostrar. */
  pedido: (datos: z.output<E>) => string;
  ejecutar: (db: Db, actor: ReturnType<typeof actorDeLib>, estado: EstadoDePagos, datos: z.output<E>) => Promise<CambioDePagos>;
} & Pick<AccionMcp<E>, "clave" | "titulo" | "cuandoUsarla" | "argumentos" | "ejemplo" | "comoRevertir">): AccionMcp<E, { cambio: CambioDePagos }> {
  const { pedido, ejecutar, ...textos } = propia;
  const escribir = async (db: Db, actor: ActorDeMovimiento, { id, datos }: ObjetivoDePagos<z.output<E>>) =>
    ejecutar(db, actorDeLib(actor), await leerEstado(db, id), datos);
  return {
    puede: (contexto) => configuraPrograma(contexto.rol),
    puerta: "ficha",
    objetivoAusente: "No existe ese programa.",
    seDeshace: false,
    llaveDeRepetido: llaveDelObjetivo("el programa"),
    lote: SIN_LOTE_POR_VALOR,
    efectoExterno: false,
    ...textos,
    objetivos: (datos) => [{ id: (datos as { programa_id: string }).programa_id, datos }],
    async ubicar(db, objetivo) {
      const programa = await leerProgramaParaAccion(db, objetivo.id);
      return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
    },
    huella: (db, objetivo, opciones) => huellaDePagos(db, objetivo.id, opciones?.bloquear),
    async revisar(db, actor, base) {
      const objetivo = base as ObjetivoDePagos<z.output<E>>;
      const prueba = await ensayar(db, (tx) => escribir(tx, actor, objetivo));
      if (!prueba.ok) {
        return { antes: null, despues: null, sePuedeAplicar: false, razon: prueba.razon, detalle: { resumen: pedido(objetivo.datos) } };
      }
      const { antes, despues, resumen, avisos } = prueba.resultado;
      const aviso = unir(avisos, " ");
      return { antes, despues, sePuedeAplicar: true, razon: null, detalle: { resumen, ...(aviso ? { aviso } : {}) } };
    },
    aplicar: async (db, actor, objetivo) => ({ cambio: await escribir(db, actor, objetivo as ObjetivoDePagos<z.output<E>>) }),
    creados: ({ cambio }) => cambio.creados,
  };
}

// ───────────────────────────────────────────── plataformas

const plataformaDelPedido = z.string().trim().min(1, "Di cuál plataforma.").max(80, "Máximo 80 caracteres.")
  .describe("La plataforma de pago, por su nombre o su id.");

const resumenDePlataforma = (estado: EstadoDePagos, id: string) => {
  const plataforma = estado.plataformas.find((opcion) => opcion.id === id)!;
  return { plataforma: plataforma.nombre, vinculada_al_programa: plataforma.vinculada };
};

const NO_COBRA_SOLA = "Una plataforma no cobra por sí sola: hace falta un enlace de pago.";

export const crearPlataformaMcp = accionDePagos({
  puede: (contexto) => abreOperacionMcp(contexto),
  clave: "crear_plataforma",
  titulo: "Crear una plataforma de pago",
  cuandoUsarla: "Cuando el programa cobra por un medio que todavía no tiene (una pasarela, un banco, Zelle): queda para elegirla al registrar un abono y para crearle enlaces de pago. Si ya existe en el CRM con ese nombre, no crea otra: la vincula al programa. El catálogo es uno para todos los programas.",
  argumentos: z.object({
    programa_id: programaDelPedido,
    nombre: esquemaPlataformaPago.shape.nombre.describe("Nombre de la plataforma, como la reconoce el equipo (máximo 80 caracteres)."),
  }).strict(),
  ejemplo: { nombre: `${MARCA_DE_EJEMPLO} Banco del Ejemplo` },
  pedido: ({ nombre }) => `crear la plataforma de pago «${nombre}» en el programa`,
  async ejecutar(db, actor, estado, { nombre }) {
    const { id } = await crearOVincularPlataforma(db, actor, nombre, estado.programa.id, ORIGEN);
    const existente = estado.plataformas.find((plataforma) => plataforma.id === id);
    if (existente?.vinculada) throw new ErrorDeApp(`«${existente.nombre}» ya es una plataforma de este programa: no cambia nada.`, 409);
    return {
      antes: existente ? resumenDePlataforma(estado, id) : null,
      despues: resumenDePlataforma(await leerEstado(db, estado.programa.id), id),
      resumen: existente
        ? `vincular a ${estado.programa.nombre} la plataforma «${existente.nombre}», que ya existe en el CRM (no se crea otra)`
        : `crear la plataforma de pago «${nombre}» y vincularla a ${estado.programa.nombre}`,
      avisos: [NO_COBRA_SOLA],
      creados: existente ? [] : [{ tipo: "plataforma", id }],
    };
  },
  comoRevertir: "Administración la saca del programa con desvincular_plataforma. La plataforma sigue en el catálogo: borrarla o desactivarla se hace en la app, en Ajustes › Catálogos.",
});

export const vincularPlataformaMcp = accionDePagos({
  clave: "vincular_plataforma",
  titulo: "Vincular una plataforma de pago a un programa",
  cuandoUsarla: "Cuando un programa empieza a cobrar por una plataforma que ya existe en el CRM. No cambia los otros programas que la usan. Si la plataforma no existe, usa crear_plataforma.",
  argumentos: z.object({ programa_id: programaDelPedido, plataforma: plataformaDelPedido }).strict(),
  ejemplo: { plataforma: "PayPal" },
  pedido: ({ plataforma }) => `vincular la plataforma «${plataforma}» al programa`,
  async ejecutar(db, actor, estado, datos) {
    const plataforma = plataformaPedida(estado, datos.plataforma, estado.plataformas.filter((opcion) => opcion.activo && !opcion.vinculada));
    if (plataforma.vinculada) throw new ErrorDeApp(`«${plataforma.nombre}» ya está vinculada a este programa: no cambia nada.`, 409);
    if (!plataforma.activo) throw new ErrorDeApp(`«${plataforma.nombre}» está desactivada: reactívala primero en la app, en Ajustes › Catálogos.`, 409);
    await asociarPrograma(db, actor, plataforma.id, estado.programa.id, ORIGEN);
    return {
      antes: resumenDePlataforma(estado, plataforma.id),
      despues: resumenDePlataforma(await leerEstado(db, estado.programa.id), plataforma.id),
      resumen: `vincular la plataforma «${plataforma.nombre}» a ${estado.programa.nombre}: se podrá elegir al registrar un abono y al crear un enlace de pago`,
      avisos: [NO_COBRA_SOLA],
      creados: [],
    };
  },
  comoRevertir: "Se quita con desvincular_plataforma.",
});

export const desvincularPlataformaMcp = accionDePagos({
  clave: "desvincular_plataforma",
  titulo: "Desvincular una plataforma de pago de un programa",
  cuandoUsarla: "Cuando un programa deja de cobrar por una plataforma. La plataforma sigue existiendo para los demás programas y los abonos ya registrados no cambian. No desactiva sus enlaces de pago: cada uno se desactiva con desactivar_enlace_de_pago.",
  argumentos: z.object({ programa_id: programaDelPedido, plataforma: plataformaDelPedido }).strict(),
  ejemplo: { plataforma: "PayPal" },
  pedido: ({ plataforma }) => `desvincular la plataforma «${plataforma}» del programa`,
  async ejecutar(db, actor, estado, datos) {
    const plataforma = plataformaPedida(estado, datos.plataforma, estado.plataformas.filter((opcion) => opcion.vinculada));
    if (!plataforma.vinculada) throw new ErrorDeApp(`«${plataforma.nombre}» no está vinculada a este programa: no cambia nada.`, 409);
    const abonos = await contarAbonosDePlataforma(db, estado.programa.id, plataforma.id);
    const enlaces = estado.enlaces.filter((enlace) => enlace.plataformaId === plataforma.id);
    const loQueQueda = { enlaces_vigentes: enlaces.length, abonos_registrados: abonos };
    await desasociarPrograma(db, actor, plataforma.id, estado.programa.id, ORIGEN);
    return {
      antes: { ...resumenDePlataforma(estado, plataforma.id), ...loQueQueda },
      despues: { ...resumenDePlataforma(await leerEstado(db, estado.programa.id), plataforma.id), ...loQueQueda },
      resumen: `desvincular la plataforma «${plataforma.nombre}» de ${estado.programa.nombre}: deja de ofrecerse al registrar un abono y sale de la pestaña Programa; los demás programas no cambian`,
      avisos: [
        abonos > 0 && `Sus abonos ya registrados en este programa (${abonos}) no cambian.`,
        enlaces.length > 0 && `Sus enlaces de pago NO se desactivan: siguen cobrando y a la vista en Recursos, aunque ya no salgan en la pestaña Programa: ${enlaces.map(enUnaFrase).join("; ")}. Para retirarlos, desactiva cada uno.`,
      ],
      creados: [],
    };
  },
  comoRevertir: "Se vuelve a vincular con vincular_plataforma.",
});

// ───────────────────────────────────────────── enlaces de pago

const enlaceDelPedido = z.string().trim().min(1, "Di cuál enlace.").max(80, "Máximo 80 caracteres.")
  .describe("El enlace de pago vigente del programa: su nombre, o su id si dos se llaman igual.");
const skuDelPedido = z.string().trim().min(1, "Di cuál SKU.").max(120, "Máximo 120 caracteres.").nullable();
const urlDePago = esquemaUrlHttps();

const enUnaFrase = (enlace: EnlaceDelEstado) => `«${enlace.nombre}» por ${montoDeEnlace(enlace)}, ${enlace.url}`;
const destino = (url: string) => `${url} (dominio: ${dominioDe(url)})`;
const conSuSku = (estado: EstadoDePagos, enlace: EnlaceDelEstado) => {
  const sku = nombreDeSku(estado, enlace.skuId);
  return sku ? `SKU ${sku}` : "sin SKU";
};
const quienLoVe = (estado: EstadoDePagos) => (estado.programa.activo
  ? "es el que verán los closers del programa en Recursos"
  : "los closers no lo ven mientras el programa esté inactivo");

const APAGARLO_ALLA = "El CRM no apaga el enlace anterior en la plataforma: quien ya lo tenga todavía puede pagar por él, así que desactívalo también allá.";
const SIN_SKU = "Queda sin SKU: las compras de este enlace quedan en revisión hasta que tenga uno.";

/** Hotmart es la única pasarela cuyas compras entran solas al CRM, y se reconocen por el código de oferta de un enlace vigente. */
const esHotmart = (estado: EstadoDePagos, enlace: EnlaceDelEstado) => nombreDePlataforma(estado, enlace.plataformaId).toLowerCase() === "hotmart";
const COMPRAS_DEL_ANTERIOR = "Las compras de Hotmart que entren por el enlace anterior quedarán en revisión.";

/** El enlace nuevo como quedó en la base, con lo que puede cobrar mal: un dominio que imita a otro o un enlace repetido. */
function enlaceNuevo(estado: EstadoDePagos, id: string) {
  const enlace = estado.enlaces.find((opcion) => opcion.id === id)!;
  const otros = estado.enlaces.filter((opcion) => opcion.id !== id);
  const mismaUrl = otros.filter((otro) => otro.url === enlace.url);
  const mismoNombre = otros.filter((otro) => otro.nombre.toLowerCase() === enlace.nombre.toLowerCase());
  return {
    enlace,
    avisos: [
      dominioDe(enlace.url).split(".").some((parte) => parte.startsWith("xn--"))
        && "Ojo: el dominio tiene letras especiales que pueden imitar a otro. Compruébalo antes de confirmar.",
      mismaUrl.length > 0 && `Esa misma URL ya está en otro enlace vigente: ${mismaUrl.map(enUnaFrase).join("; ")}.`,
      mismoNombre.length > 0 && `Ya hay otro enlace vigente con ese nombre y los dos quedan a la vista: ${mismoNombre.map(enUnaFrase).join("; ")}.`,
      esHotmart(estado, enlace) && !codigoOff(enlace.url)
        && "El enlace de Hotmart no trae el código de oferta (off=): el CRM no podrá reconocer sus compras y quedarán en revisión.",
    ],
  };
}

export const crearEnlaceDePagoMcp = accionDePagos({
  clave: "crear_enlace_de_pago",
  titulo: "Crear un enlace de pago",
  cuandoUsarla: "Cuando administración agrega un enlace para cobrar, ya generado en la plataforma (PayPal, Hotmart u otra). El CRM no crea el cobro ni comprueba cuánto cobra: guarda el enlace con el monto y la moneda que diga la persona, así que pídeselos y no los calcules. Para cambiar la URL de uno que ya existe usa reemplazar_enlace_de_pago.",
  argumentos: z.object({
    programa_id: programaDelPedido,
    plataforma: plataformaDelPedido.describe("La plataforma donde se generó el enlace, por su nombre o su id. Si no está en el programa, queda vinculada."),
    nombre: esquemaEnlacePago.shape.nombre.describe("Cómo lo reconoce el equipo, por ejemplo «Pago completo» (máximo 80 caracteres)."),
    monto: esquemaEnlacePago.shape.monto.describe("Lo que cobra el enlace, como texto, sin separador de miles y con punto para los decimales: \"1200\" o \"1200.50\"."),
    moneda: z.enum(MONEDAS, `Di la moneda en que cobra el enlace. Opciones: ${MONEDAS.join(", ")}. El CRM no convierte.`)
      .describe("La moneda en que cobra el enlace. Obligatoria: si la persona no la dijo, pregúntale."),
    url: urlDePago.describe("El enlace de pago completo (https)."),
    sku: skuDelPedido.optional().describe("El SKU que vende, por su código o su id. Sin SKU, sus compras quedan en revisión."),
  }).strict(),
  ejemplo: {
    plataforma: "PayPal",
    nombre: `${MARCA_DE_EJEMPLO} Pago completo`,
    monto: "1200.50",
    moneda: MONEDAS[0],
    url: "https://ejemplo.com/pago",
    sku: "SKU-EJEMPLO",
  },
  pedido: (datos) => `crear el enlace de pago «${datos.nombre}» por ${montoDeEnlace(datos)} en ${datos.plataforma}, que lleva a ${destino(datos.url)}`,
  async ejecutar(db, actor, estado, datos) {
    const plataforma = plataformaPedida(estado, datos.plataforma, estado.plataformas.filter((opcion) => opcion.activo && opcion.vinculada));
    if (!plataforma.activo) throw new ErrorDeApp(`«${plataforma.nombre}» está desactivada: elige otra o reactívala en la app, en Ajustes › Catálogos.`, 409);
    const { id } = await crearEnlacePago(db, actor, {
      programId: estado.programa.id,
      plataformaId: plataforma.id,
      nombre: datos.nombre,
      monto: datos.monto,
      moneda: datos.moneda,
      url: datos.url,
      skuId: datos.sku ? skuPedido(estado, datos.sku).id : null,
    }, ORIGEN);
    const nuevo = await leerEstado(db, estado.programa.id);
    const { enlace, avisos } = enlaceNuevo(nuevo, id);
    return {
      antes: null,
      despues: resumenDeEnlace(nuevo, enlace),
      resumen: `crear el enlace de pago «${enlace.nombre}» por ${montoDeEnlace(enlace)}, plataforma ${plataforma.nombre}, ${conSuSku(nuevo, enlace)}; lleva a ${destino(enlace.url)}; ${quienLoVe(nuevo)}`,
      avisos: [...avisos, !plataforma.vinculada && `«${plataforma.nombre}» no estaba en el programa: queda vinculada.`, !enlace.skuId && SIN_SKU],
      creados: [{ tipo: "enlace_de_pago", id }],
    };
  },
  comoRevertir: "Se retira con desactivar_enlace_de_pago.",
});

export const reemplazarEnlaceDePagoMcp = accionDePagos({
  clave: "reemplazar_enlace_de_pago",
  titulo: "Reemplazar la URL de un enlace de pago",
  cuandoUsarla: "Cuando un enlace de pago lleva a una URL nueva. Conserva nombre, monto, moneda, plataforma y SKU, y la URL anterior queda en el historial. Si el enlace nuevo cobra otro monto, no lo reemplaces: crea otro con crear_enlace_de_pago y desactiva el anterior.",
  argumentos: z.object({
    programa_id: programaDelPedido,
    enlace: enlaceDelPedido,
    nueva_url: urlDePago.describe("El enlace de pago nuevo, completo (https)."),
  }).strict(),
  ejemplo: { enlace: "Pago completo", nueva_url: "https://ejemplo.com/pago-nuevo" },
  pedido: (datos) => `reemplazar el enlace de pago «${datos.enlace}» por ${destino(datos.nueva_url)}`,
  async ejecutar(db, actor, estado, datos) {
    const anterior = enlacePedido(estado, datos.enlace);
    if (anterior.url === datos.nueva_url) throw new ErrorDeApp("El enlace ya lleva a esa URL: no cambia nada.", 409);
    const { id } = await reemplazarEnlacePago(db, actor, anterior.id, datos.nueva_url, ORIGEN);
    const nuevo = await leerEstado(db, estado.programa.id);
    const { enlace, avisos } = enlaceNuevo(nuevo, id);
    return {
      antes: resumenDeEnlace(estado, anterior),
      despues: resumenDeEnlace(nuevo, enlace),
      resumen: `reemplazar el enlace de pago «${enlace.nombre}» (${montoDeEnlace(enlace)}, plataforma ${nombreDePlataforma(nuevo, enlace.plataformaId)}, ${conSuSku(nuevo, enlace)}): deja de mostrarse ${destino(anterior.url)} y en su lugar queda ${destino(enlace.url)}; ${quienLoVe(nuevo)}`,
      avisos: [
        dominioDe(anterior.url) !== dominioDe(enlace.url) && `El dominio cambia: ${dominioDe(anterior.url)} → ${dominioDe(enlace.url)}.`,
        ...avisos,
        `El CRM mantiene el monto de ${montoDeEnlace(enlace)}: comprueba que el enlace nuevo cobre eso.`,
        APAGARLO_ALLA,
        esHotmart(nuevo, enlace) && codigoOff(anterior.url) !== codigoOff(enlace.url) && COMPRAS_DEL_ANTERIOR,
      ],
      creados: [{ tipo: "enlace_de_pago", id }],
    };
  },
  comoRevertir: "Se reemplaza otra vez con la URL anterior; la vista previa la muestra en «antes».",
});

export const asignarSkuDeEnlaceDePagoMcp = accionDePagos({
  clave: "asignar_sku_de_enlace_de_pago",
  titulo: "Asignar el SKU de un enlace de pago",
  cuandoUsarla: "Cuando hay que decir qué SKU vende un enlace de pago, cambiarlo o quitarlo. El SKU decide a dónde va cada compra que entre por ese enlace. No cambia el monto ni la URL. No es para el SKU de un deal: eso es asignar_sku.",
  argumentos: z.object({
    programa_id: programaDelPedido,
    enlace: enlaceDelPedido,
    sku: skuDelPedido.describe("El SKU activo del programa que vende el enlace, por su código o su id. Null lo deja sin SKU."),
  }).strict(),
  ejemplo: { enlace: "Pago completo", sku: "SKU-EJEMPLO" },
  pedido: (datos) => (datos.sku ? `asignar el SKU «${datos.sku}» al enlace de pago «${datos.enlace}»` : `quitar el SKU del enlace de pago «${datos.enlace}»`),
  async ejecutar(db, actor, estado, datos) {
    const anterior = enlacePedido(estado, datos.enlace);
    const skuId = datos.sku === null ? null : skuPedido(estado, datos.sku).id;
    if (skuId === anterior.skuId) throw new ErrorDeApp(skuId ? "El enlace ya tiene ese SKU: no cambia nada." : "El enlace ya está sin SKU: no cambia nada.", 409);
    await asignarSkuDeEnlacePago(db, actor, anterior.id, skuId, ORIGEN);
    const nuevo = await leerEstado(db, estado.programa.id);
    const enlace = nuevo.enlaces.find((opcion) => opcion.id === anterior.id)!;
    return {
      antes: resumenDeEnlace(estado, anterior),
      despues: resumenDeEnlace(nuevo, enlace),
      resumen: `el enlace de pago «${enlace.nombre}» (${montoDeEnlace(enlace)}, plataforma ${nombreDePlataforma(nuevo, enlace.plataformaId)}, ${destino(enlace.url)}) pasa de ${conSuSku(estado, anterior)} a ${conSuSku(nuevo, enlace)}; el monto y la URL no cambian`,
      avisos: [!enlace.skuId && SIN_SKU, "Vale para las compras que entren desde ahora: las que ya llegaron no cambian."],
      creados: [],
    };
  },
  comoRevertir: "Se asigna otra vez el SKU anterior, o null si no tenía; la vista previa lo muestra en «antes».",
});

export const desactivarEnlaceDePagoMcp = accionDePagos({
  clave: "desactivar_enlace_de_pago",
  titulo: "Desactivar un enlace de pago",
  cuandoUsarla: "Cuando un enlace de pago se retira y nada lo reemplaza: los closers dejan de verlo. Para cambiar solo su URL usa reemplazar_enlace_de_pago. No se puede reactivar.",
  argumentos: z.object({ programa_id: programaDelPedido, enlace: enlaceDelPedido }).strict(),
  ejemplo: { enlace: "Pago completo" },
  pedido: ({ enlace }) => `desactivar el enlace de pago «${enlace}»`,
  async ejecutar(db, actor, estado, datos) {
    const anterior = enlacePedido(estado, datos.enlace);
    await desactivarEnlacePago(db, actor, anterior.id, ORIGEN);
    const { enlaces } = await leerEstado(db, estado.programa.id);
    const resumen = resumenDeEnlace(estado, anterior);
    return {
      antes: { ...resumen, activo: true },
      despues: { ...resumen, activo: false, lo_ven_los_closers: false },
      resumen: `desactivar el enlace de pago «${anterior.nombre}» por ${montoDeEnlace(anterior)}, plataforma ${nombreDePlataforma(estado, anterior.plataformaId)}, ${conSuSku(estado, anterior)}: deja de mostrarse ${destino(anterior.url)} y no queda ninguno en su lugar`,
      avisos: [
        enlaces.length > 0 ? `Los otros enlaces vigentes del programa son: ${enlaces.map(enUnaFrase).join("; ")}.` : "El programa se queda sin enlaces de pago.",
        APAGARLO_ALLA,
        esHotmart(estado, anterior) && COMPRAS_DEL_ANTERIOR,
      ],
      creados: [],
    };
  },
  comoRevertir: "No se reactiva, ni aquí ni en la app: se crea otra vez con crear_enlace_de_pago y los mismos datos, que la vista previa muestra en «antes».",
});
