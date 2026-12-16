import { z } from "zod";
import { diasEntre, lunesDe, sumarDias } from "@/lib/dias-habiles";
import { esFecha } from "@/lib/rangos";
import { diasHabilesEntre, esDiaHabil } from "@/lib/dias-habiles";
import { fecha as formatearFecha } from "@/lib/format";
import type { Rango } from "@/lib/queries/dashboard";

export const atajosDePeriodo = {
  hoy: "Hoy",
  ayer: "Ayer",
  ultimos_7: "Últimos 7 días",
  ultimos_14: "Últimos 14 días",
  ultimos_28: "Últimos 28 días",
  manana: "Mañana",
  esta_semana: "Esta semana",
  semana_pasada: "Semana pasada",
  este_mes: "Este mes",
  mes_pasado: "Mes pasado",
  desde_el_inicio: "Desde el inicio",
} as const;

export type AtajoDePeriodo = keyof typeof atajosDePeriodo;

export function atajosDelHub(opciones: { conMeses: boolean; conDesdeElInicio: boolean }): AtajoDePeriodo[] {
  return [
    ...(opciones.conMeses ? ["este_mes", "mes_pasado"] as const : []),
    "ayer", "hoy", "ultimos_7", "ultimos_14", "ultimos_28",
    ...(opciones.conDesdeElInicio ? ["desde_el_inicio"] as const : []),
  ];
}

export function periodoPorDefectoDelHub(
  seccion: "comercial" | "dinero" | "pauta" | "graficas",
  opciones: { todos: boolean },
): AtajoDePeriodo {
  if (seccion === "comercial" || seccion === "dinero") return "ayer";
  // Un solo día daría un solo punto.
  if (seccion === "graficas") return "este_mes";
  if (seccion === "pauta" && !opciones.todos) return "desde_el_inicio";
  return "hoy";
}

/**
 * Los atajos que ya no existen en el periodo (377, G-1): "Cohorte actual" y "Cohorte anterior" eran la
 * ventana de una cohorte disfrazada de periodo. Un enlace guardado con ellos sigue sirviendo: se lee como
 * "Desde el inicio" + la cohorte que decía (`cohorteVieja`), y quien arma la vista la traduce al filtro.
 */
const ATAJOS_VIEJOS_DE_COHORTE = { cohorte_actual: "actual", cohorte_anterior: "anterior" } as const;
export type CohorteVieja = (typeof ATAJOS_VIEJOS_DE_COHORTE)[keyof typeof ATAJOS_VIEJOS_DE_COHORTE];
/**
 * Lo que se pide comparar (ADR 0106): el mismo punto del periodo anterior, la cohorte anterior o
 * un rango elegido. Es lo que vive en la URL; el rango real lo decide `resolverPeriodo`.
 */
export type PedidoDeComparacion =
  | { tipo: "anterior" }
  | { tipo: "cohorte" }
  | { tipo: "rango"; rango: Rango };

/** Tope de comparaciones a la vez: cada una es otra corrida de consultas (ADR 0106). */
export const MAXIMO_DE_COMPARACIONES = 3;

interface Ventana {
  inicio: string;
  cierre: string;
}

interface ContextoDePeriodo {
  hoy: string;
  /** El día en que empieza "Desde el inicio" (377): la cohorte elegida o, con "Todas", el programa. */
  inicio?: string | null;
  /** La ventana de venta de la cohorte anterior a la elegida: la base de la comparación por cohorte. */
  anterior?: Ventana | null;
}

const fecha = z.string().refine(esFecha);
const rango = z.object({
  desde: fecha,
  hasta: fecha,
}).refine((r) => r.desde <= r.hasta);

/**
 * Un mes concreto, `AAAA-MM` (ticket 400): del día 1 al último día de ese mes, en días de Bogotá.
 * Es la única respuesta a "¿qué rango es este mes?": la leen la URL de las pantallas y el MCP.
 * El último día sale de `sumarDias` (aritmética de fechas ISO en UTC, sin zona del proceso), así que
 * febrero de un bisiesto y los meses de 30 y 31 días salen bien en cualquier máquina.
 */
const ANO_MINIMO_DE_MES = 2000;
const MES = /^(\d{4})-(0[1-9]|1[0-2])$/;
export const esquemaDeMes = z.string().regex(MES, "Usa un mes AAAA-MM, por ejemplo 2026-10.").refine(
  (mes) => esFecha(`${mes}-01`) && Number(mes.slice(0, 4)) >= ANO_MINIMO_DE_MES,
  "Ese mes no existe.",
);

export function rangoDeMes(mes: string): Rango | null {
  if (!esquemaDeMes.safeParse(mes).success) return null;
  const desde = `${mes}-01`;
  const [anio, numero] = mes.split("-").map(Number);
  const siguiente = numero === 12 ? `${anio + 1}-01-01` : `${anio}-${String(numero + 1).padStart(2, "0")}-01`;
  return { desde, hasta: sumarDias(siguiente, -1) };
}

const RANGO_EN_URL = /^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/;

/** Un elemento de `?comparar=`: `anterior`, `cohorte` o `AAAA-MM-DD_AAAA-MM-DD`. */
const pedidoEnUrl = z.string().transform((texto, ctx): PedidoDeComparacion => {
  if (texto === "anterior" || texto === "cohorte") return { tipo: texto };
  const partes = RANGO_EN_URL.exec(texto);
  const par = partes ? rango.safeParse({ desde: partes[1], hasta: partes[2] }) : null;
  if (par?.success) return { tipo: "rango", rango: par.data };
  ctx.addIssue({ code: "custom", message: "Comparación inválida" });
  return z.NEVER;
});

/** `comparar=no` es la forma vieja de "ninguna"; el resto es la lista nueva separada por comas. */
const listaDeComparar = z.string().transform((texto, ctx) => {
  if (texto === "no") return [];
  const lista: PedidoDeComparacion[] = [];
  for (const parte of texto.split(",")) {
    const pedido = pedidoEnUrl.safeParse(parte);
    if (!pedido.success) {
      ctx.addIssue({ code: "custom", message: "Comparación inválida" });
      return z.NEVER;
    }
    lista.push(pedido.data);
  }
  return lista;
});

const esquema = z.object({
  periodo: z.enum([...Object.keys(atajosDePeriodo) as AtajoDePeriodo[], ...Object.keys(ATAJOS_VIEJOS_DE_COHORTE) as (keyof typeof ATAJOS_VIEJOS_DE_COHORTE)[], "custom"]).optional(),
  a_desde: fecha.optional(),
  a_hasta: fecha.optional(),
  b_desde: fecha.optional(),
  b_hasta: fecha.optional(),
  comparar: listaDeComparar.optional(),
  rango: z.enum(["hoy", "semana", "mes", "cohorte", "custom"]).optional(),
  desde: fecha.optional(),
  hasta: fecha.optional(),
});

export interface EntradaDePeriodo {
  preset: AtajoDePeriodo | "custom";
  /** Vino de un enlace viejo con "Cohorte actual/anterior": la cohorte que ese enlace pedía (377). */
  cohorteVieja?: CohorteVieja;
  a?: Rango;
  /** El atajo salió del valor por defecto de la pantalla (ADR 0106, A-168). */
  predeterminado?: true;
  /**
   * La lista de lo que se compara; si viene, manda sola. La URL siempre la trae (vacía = sin
   * comparación, ADR 0106). Sin ella rige la forma vieja, la que usan los llamadores de código
   * que arman su propio periodo (la gráfica de deals contra agendas, las series de dinero):
   * `b` explícito, `comparar` o, sin nada, el mismo punto del periodo anterior.
   * ponytail: cuando esas pantallas pasen a N comparaciones, que pidan `comparaciones` explícito
   * y este respaldo se borra.
   */
  comparaciones?: PedidoDeComparacion[];
  b?: Rango;
  comparar?: "no" | "cohorte";
  aviso?: string;
}

/** Una comparación ya resuelta a fechas. Las que no se pudieron resolver no están: lo dice el aviso. */
export interface ComparacionResuelta {
  pedido: PedidoDeComparacion;
  rango: Rango;
  /**
   * La base es la cohorte anterior (377): sus cifras son las de ESA cohorte, no las de la elegida
   * sobre otras fechas. Quien arma la vista consulta B con la cohorte anterior.
   */
  conCohorteAnterior?: true;
}

export interface PeriodoResuelto {
  preset: EntradaDePeriodo["preset"];
  a: Rango;
  /** La primera comparación o null: lo que leen las pantallas de un solo B (ADR 0106). */
  b: Rango | null;
  /** Todas las comparaciones resueltas, en el orden pedido. Ausente equivale a `[b]` o `[]`. */
  comparaciones?: ComparacionResuelta[];
  aviso?: string;
}

/** Las comparaciones de un periodo, también de uno armado a mano con solo `b`. */
export function comparacionesDe(periodo: PeriodoResuelto): ComparacionResuelta[] {
  if (periodo.comparaciones) return periodo.comparaciones;
  return periodo.b ? [{ pedido: { tipo: "rango", rango: periodo.b }, rango: periodo.b }] : [];
}

/** La identidad de un pedido: dos iguales en la URL son uno solo. */
export function claveDePedido(pedido: PedidoDeComparacion): string {
  return pedido.tipo === "rango" ? `${pedido.rango.desde}_${pedido.rango.hasta}` : pedido.tipo;
}

function sinRepetidos(pedidos: PedidoDeComparacion[]): PedidoDeComparacion[] {
  const vistos = new Set<string>();
  return pedidos.filter((pedido) => {
    const clave = claveDePedido(pedido);
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
}

/** El valor de `?comparar=` para una lista de pedidos; vacía es null, que es "sin comparación". */
export function parametrosDeComparaciones(
  pedidos: PedidoDeComparacion[],
): Record<"comparar" | "b_desde" | "b_hasta", string | null> {
  const lista = sinRepetidos(pedidos).slice(0, MAXIMO_DE_COMPARACIONES);
  return {
    comparar: lista.length ? lista.map(claveDePedido).join(",") : null,
    // Las claves viejas se limpian siempre: una vez editada, la URL queda en la forma nueva.
    b_desde: null,
    b_hasta: null,
  };
}

const legibleRango = (r: Rango) => r.desde === r.hasta
  ? formatearFecha(r.desde)
  : `${formatearFecha(r.desde)} a ${formatearFecha(r.hasta)}`;

/** El nombre corto de un pedido, el del chip: "Cohorte anterior", "1 sep 2026 a 9 sep 2026". */
export function nombreDePedido(pedido: PedidoDeComparacion, preset: EntradaDePeriodo["preset"]): string {
  if (pedido.tipo === "rango") return legibleRango(pedido.rango);
  if (pedido.tipo === "cohorte" || preset === "desde_el_inicio") return "Cohorte anterior";
  return "Periodo anterior";
}

interface OpcionesDeUrl {
  /** El atajo cuando la URL no dice ninguno; cada pantalla decide su pregunta inicial. */
  porDefecto?: AtajoDePeriodo;
}

/**
 * Valida el periodo en el borde para que una URL compartida no rompa la página.
 * Parámetros repetidos, fechas imposibles o pares incompletos caen a Hoy con aviso:
 * el selector debe decir lo que se está consultando, no repetir el valor inválido.
 *
 * Las claves nuevas prevalecen sobre las antiguas. En enlaces viejos, desde/hasta
 * solo cuentan con custom, para conservar su significado.
 * Las comparaciones salen de `comparar` y, en URLs viejas, de `b_desde`/`b_hasta`, que va primero.
 */
export function parsearPeriodoUrl(url: Record<string, unknown>, opciones: OpcionesDeUrl = {}): EntradaDePeriodo {
  const invalido: EntradaDePeriodo = {
    preset: "hoy",
    comparaciones: [],
    aviso: "Periodo inválido: se muestra Hoy.",
  };
  const porDefecto = opciones.porDefecto ?? "hoy";
  const moderno = ["periodo", "a_desde", "a_hasta", "b_desde", "b_hasta", "comparar"].some(
    (clave) => url[clave] !== undefined,
  );
  const entrada = { ...url };
  if (typeof entrada.periodo === "string" && MES.test(entrada.periodo)) {
    // Un mes concreto es un periodo custom con las fechas del mes; con fechas propias a la vez es ambiguo.
    const mes = rangoDeMes(entrada.periodo);
    if (!mes || entrada.a_desde !== undefined || entrada.a_hasta !== undefined) return invalido;
    entrada.periodo = "custom";
    entrada.a_desde = mes.desde;
    entrada.a_hasta = mes.hasta;
  }
  if (moderno) delete entrada.rango;
  if (moderno || entrada.rango !== "custom") {
    delete entrada.desde;
    delete entrada.hasta;
  }

  const resultado = esquema.safeParse(entrada);
  if (!resultado.success) return invalido;

  const p = resultado.data;
  const antiguo = {
    hoy: "hoy",
    semana: "esta_semana",
    mes: "este_mes",
    cohorte: "cohorte_actual",
    custom: "custom",
  } as const;
  const pedido = moderno
    ? (p.periodo ?? (p.a_desde !== undefined || p.a_hasta !== undefined ? "custom" : porDefecto))
    : p.rango ? antiguo[p.rango] : porDefecto;
  const cohorteVieja = pedido in ATAJOS_VIEJOS_DE_COHORTE
    ? ATAJOS_VIEJOS_DE_COHORTE[pedido as keyof typeof ATAJOS_VIEJOS_DE_COHORTE]
    : undefined;
  const preset = cohorteVieja ? "desde_el_inicio" : (pedido as AtajoDePeriodo | "custom");
  const predeterminado = moderno
    ? p.periodo === undefined && p.a_desde === undefined && p.a_hasta === undefined
    : p.rango === undefined;
  const desde = moderno ? p.a_desde : preset === "custom" ? p.desde : undefined;
  const hasta = moderno ? p.a_hasta : preset === "custom" ? p.hasta : undefined;

  let a: Rango | undefined;
  if (preset === "custom" || desde !== undefined || hasta !== undefined) {
    const par = rango.safeParse({ desde, hasta });
    if (!par.success) return invalido;
    a = par.data;
  }

  let b: Rango | undefined;
  if (p.b_desde !== undefined || p.b_hasta !== undefined) {
    const par = rango.safeParse({
      desde: p.b_desde,
      hasta: p.b_hasta,
    });
    if (!par.success) return invalido;
    b = par.data;
  }
  const comparaciones = sinRepetidos([
    ...(b ? [{ tipo: "rango" as const, rango: b }] : []),
    ...(p.comparar ?? []),
  ]);
  if (comparaciones.length > MAXIMO_DE_COMPARACIONES) return invalido;
  return {
    preset: a ? "custom" : preset,
    cohorteVieja: a ? undefined : cohorteVieja,
    a,
    comparaciones,
    b,
    predeterminado: predeterminado ? true : undefined,
  };
}

/** El mes completo anterior al mes de `desde`. */
export function mesAnterior(desde: string): Rango {
  const hasta = sumarDias(`${desde.slice(0, 7)}-01`, -1);
  return {
    desde: `${hasta.slice(0, 7)}-01`,
    hasta,
  };
}

interface BusquedaDeDiaHabil {
  ancla: string;
  cantidad: number;
  direccion: "adelante" | "atras";
  limiteEnDias: number;
}

/**
 * Encuentra el primer desplazamiento que completa la cantidad de hábiles, contando
 * el ancla. La dirección solo cambia los extremos que recibe diasHabilesEntre:
 * la definición de hábil sigue en un único lugar, también al buscar hacia atrás.
 * Si no se alcanza la cantidad, devuelve el límite para no salir de la ventana.
 */
function diaQueCompletaHabiles({
  ancla,
  cantidad,
  direccion,
  limiteEnDias,
}: BusquedaDeDiaHabil): string {
  const signo = direccion === "adelante" ? 1 : -1;
  let izquierda = 0;
  let derecha = limiteEnDias;

  while (izquierda < derecha) {
    const medio = Math.floor((izquierda + derecha) / 2);
    const dia = sumarDias(ancla, signo * medio);
    const habiles = direccion === "adelante"
      ? diasHabilesEntre(ancla, dia)
      : diasHabilesEntre(dia, ancla);

    if (habiles >= cantidad) derecha = medio;
    else izquierda = medio + 1;
  }

  return sumarDias(ancla, signo * izquierda);
}

/**
 * Corta B al mismo número de hábiles de A: comparar un mes parcial con todo el
 * anterior exageraría la variación (ADR 0067). El cierre anterior es el tope,
 * aunque no alcance los hábiles de A. Sin hábiles devuelve null, no un rango ficticio.
 */
function mismoPuntoHabil(a: Rango, anterior: Rango): Rango | null {
  const n = diasHabilesEntre(a.desde, a.hasta);
  if (n === 0 || diasHabilesEntre(anterior.desde, anterior.hasta) === 0) return null;

  return {
    desde: anterior.desde,
    hasta: diaQueCompletaHabiles({
      ancla: anterior.desde,
      cantidad: n,
      direccion: "adelante",
      limiteEnDias: diasEntre(anterior.desde, anterior.hasta),
    }),
  };
}

/**
 * Resuelve A y B sin reloj ni base para que servidor y tests usen la misma regla.
 * Hoy ya viene calculado en Bogotá; las ventanas pertenecen al mismo programa.
 *
 * Solo se compara lo que se pidió (ADR 0106): un rango se respeta tal cual; "anterior" y
 * "cohorte" se cortan por hábiles contra su periodo previo. Sin ventana de cohorte no se
 * inventan fechas: A cae a Hoy con aviso o esa comparación falta y el aviso dice por qué.
 */
export function resolverPeriodo(
  entrada: EntradaDePeriodo,
  contexto: ContextoDePeriodo,
): PeriodoResuelto {
  const { hoy, inicio, anterior } = contexto;
  const { preset } = entrada;
  let a: Rango;
  let previo: Rango | null = null;
  const ventana = (v: Ventana): Rango => ({
    desde: v.inicio,
    hasta: v.cierre,
  });

  if (preset === "custom" && entrada.a) {
    a = entrada.a;
    // Rango libre: retroceder tantos hábiles como A desde el día anterior.
    const n = diasHabilesEntre(a.desde, a.hasta);
    const hasta = sumarDias(a.desde, -1);
    previo = {
      desde: diaQueCompletaHabiles({
        ancla: hasta,
        cantidad: n,
        direccion: "atras",
        // Solo se excluyen fines de semana: esta cota contiene n hábiles.
        limiteEnDias: Math.ceil(n / 5) * 7 + 7,
      }),
      hasta,
    };
  } else if (preset === "desde_el_inicio") {
    if (!inicio || inicio > hoy) {
      const reemplazo = entrada.predeterminado ? "este_mes" : "hoy";
      return {
        ...resolverPeriodo({ ...entrada, preset: reemplazo, a: undefined, aviso: undefined, predeterminado: undefined }, contexto),
        aviso: entrada.predeterminado
          ? "Aún no hay actividad desde la cual contar: se muestra Este mes."
          : "Aún no hay actividad desde la cual contar: se muestra Hoy.",
      };
    }
    a = { desde: inicio, hasta: hoy };
    previo = anterior ? ventana(anterior) : null;
  } else if (preset === "este_mes" || preset === "mes_pasado") {
    // "Este mes" y "Esta semana" llegan hasta hoy (Mani, 17-sep): los días futuros en cero ensuciarían las tasas.
    a = preset === "este_mes"
      ? { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy }
      : mesAnterior(hoy);
    previo = mesAnterior(a.desde);
  } else if (preset === "esta_semana" || preset === "semana_pasada") {
    const lunes = lunesDe(hoy);
    a = preset === "esta_semana"
      ? { desde: lunes, hasta: hoy }
      : {
          desde: sumarDias(lunes, -7),
          hasta: sumarDias(lunes, -1),
        };
    previo = {
      desde: sumarDias(a.desde, -7),
      hasta: sumarDias(a.desde, -1),
    };
  } else if (preset === "ultimos_7" || preset === "ultimos_14" || preset === "ultimos_28") {
    const cantidad = preset === "ultimos_7" ? 7 : preset === "ultimos_14" ? 14 : 28;
    a = {
      desde: sumarDias(hoy, -cantidad),
      hasta: sumarDias(hoy, -1),
    };
    previo = {
      desde: sumarDias(a.desde, -cantidad),
      hasta: sumarDias(a.desde, -1),
    };
  } else {
    const dia = sumarDias(hoy, preset === "ayer" ? -1 : preset === "manana" ? 1 : 0);
    a = { desde: dia, hasta: dia };
    let anteriorHabil = sumarDias(dia, -1);
    while (!esDiaHabil(anteriorHabil)) {
      anteriorHabil = sumarDias(anteriorHabil, -1);
    }
    previo = {
      desde: anteriorHabil,
      hasta: anteriorHabil,
    };
  }

  const pedidos: PedidoDeComparacion[] = entrada.comparaciones ?? (
    entrada.b ? [{ tipo: "rango", rango: entrada.b }]
      : entrada.comparar === "no" ? []
      : [{ tipo: entrada.comparar === "cohorte" ? "cohorte" : "anterior" }]
  );
  const esCohorte = preset === "desde_el_inicio";
  const avisos: string[] = [];
  const comparaciones: ComparacionResuelta[] = [];
  for (const pedido of pedidos) {
    if (pedido.tipo === "rango") {
      comparaciones.push({ pedido, rango: pedido.rango });
      continue;
    }
    // En un atajo de cohorte, el periodo anterior ES la cohorte anterior.
    const base = pedido.tipo === "cohorte" && !esCohorte ? (anterior ? ventana(anterior) : null) : previo;
    const resuelto = base ? mismoPuntoHabil(a, base) : null;
    const deLaCohorteAnterior = pedido.tipo === "cohorte" || esCohorte;
    if (resuelto) comparaciones.push({ pedido, rango: resuelto, ...(deLaCohorteAnterior ? { conCohorteAnterior: true as const } : {}) });
    else avisos.push(base
      ? "Sin días hábiles comparables. Elige un rango para comparar."
      : "Sin cohorte anterior con ventana de venta. Elige un rango para comparar.");
  }
  return {
    preset,
    a,
    b: comparaciones[0]?.rango ?? null,
    comparaciones,
    aviso: entrada.aviso ?? ([...new Set(avisos)].join(" ") || undefined),
  };
}

/** El filtro de fecha de una lista (ticket 141): QUÉ fecha y el periodo A del selector, sin B. */
export interface FiltroDeFecha<C extends string> {
  campo: C;
  /** `b` siempre es `null`: una lista filtra, no compara. */
  periodo: PeriodoResuelto;
}

/**
 * Lee el filtro de fecha de una lista desde la URL: `fecha` dice sobre qué campo y el resto son
 * las claves del selector (136). Con un periodo y sin `fecha` válida (falta, o no es un campo de la
 * lista) filtra por el primer campo. Sin periodo y sin `fecha` válida no hay filtro: una lista sin
 * parámetros muestra todo, no "Hoy". `hoy` viene de `hoyEnBogota()`.
 *
 * Las listas no tienen ventana de cohorte: un atajo de cohorte cae a Hoy con su aviso, igual
 * que una URL inválida. "Desde el inicio" arranca en `inicio` cuando quien llama lo trae
 * (`inicioDeDesdeElInicio`, la regla del Hub); sin él también cae a Hoy con su aviso.
 * Los avisos que hablan de B se callan, porque aquí no hay B.
 */
export function filtroDeFechaDeLaUrl<C extends string>(
  url: Record<string, unknown>,
  campos: readonly C[],
  hoy: string,
  inicio: string | null = null,
): FiltroDeFecha<C> | null {
  const pedido = url.fecha;
  const conPeriodo = ["periodo", "a_desde", "a_hasta", "rango"].some((clave) => url[clave] !== undefined);
  const campo = typeof pedido === "string" && (campos as readonly string[]).includes(pedido) ? pedido : conPeriodo ? campos[0] : null;
  if (campo === null || campo === undefined) return null;
  const entrada = parsearPeriodoUrl(url);
  const periodo = resolverPeriodo({ ...entrada, comparaciones: [] }, { hoy, inicio });
  const cayoAHoy = periodo.preset !== entrada.preset;
  const atajoDeCohorte = url.periodo === "cohorte_actual" || url.periodo === "cohorte_anterior" || url.rango === "cohorte";
  const avisoDeCohorte = atajoDeCohorte && cayoAHoy ? "Una lista no tiene cohorte: se muestra Hoy." : undefined;
  return {
    campo: campo as C,
    periodo: { ...periodo, b: null, comparaciones: [], aviso: entrada.aviso ?? avisoDeCohorte ?? (cayoAHoy ? periodo.aviso : undefined) },
  };
}

/** Cómo se lee el filtro de fecha vigente en la línea de filtros activos: el campo y su periodo. `null` si no filtra. */
export function etiquetaDeFecha(
  filtro: { campo: string; periodo: PeriodoResuelto } | null,
  campos: readonly { valor: string; etiqueta: string }[],
): { etiqueta: string; texto: string } | null {
  if (!filtro) return null;
  const { preset, a } = filtro.periodo;
  const rangoElegido = a.desde === a.hasta ? formatearFecha(a.desde) : `${formatearFecha(a.desde)} a ${formatearFecha(a.hasta)}`;
  return {
    etiqueta: campos.find((campo) => campo.valor === filtro.campo)?.etiqueta ?? "Fecha",
    texto: preset === "custom" ? rangoElegido : atajosDePeriodo[preset],
  };
}
