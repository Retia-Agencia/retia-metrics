/** Formato colombiano: punto de miles, coma decimal. La moneda SIEMPRE visible. */

import { diaDeCalendario, diasEntre } from "@/lib/dias-habiles";

const numeroCO = new Intl.NumberFormat("es-CO");
const formatosPorDecimales = new Map<number, Intl.NumberFormat>();

function formatoCon(decimales: number): Intl.NumberFormat {
  let formato = formatosPorDecimales.get(decimales);
  if (!formato) {
    formato = new Intl.NumberFormat("es-CO", {
      minimumFractionDigits: decimales,
      maximumFractionDigits: decimales,
    });
    formatosPorDecimales.set(decimales, formato);
  }
  return formato;
}

export function num(valor: number, decimales = 0): string {
  return formatoCon(decimales).format(valor);
}

/**
 * El signo de un monto negativo va ANTES de la moneda y es el menos tipografico (U+2212): "−USD 300,00", nunca
 * "USD -300,00". Es el mismo orden que ya usan las diferencias (`conSigno` de `variacion.ts` y `cifra.ts`), asi un negativo
 * se lee igual en Pauta (Profit) y en la diferencia de una cifra. Un valor que redondea a cero no lleva signo.
 */
const MENOS = "\u2212";

/** Signo y magnitud salen del MISMO valor ya redondeado a centavos: -0,005 redondea a 0 y no lleva menos ni se vuelve 0,01. */
function centavosConSigno(valor: number): { signo: string; magnitud: number } {
  const centavos = Math.round(valor * 100);
  return { signo: centavos < 0 ? MENOS : "", magnitud: Math.abs(centavos) / 100 };
}

export function cop(valor: number): string {
  const redondeado = Math.round(valor);
  return `${redondeado < 0 ? MENOS : ""}COP ${numeroCO.format(Math.abs(redondeado))}`;
}

/**
 * Un monto en dolares SIEMPRE con sus dos decimales: "USD 750,00", no "USD 750".
 *
 * Antes se omitian los decimales cuando el monto era entero. Se cambio el 18-sep tras
 * el recorrido visual: un precio de contrato, un saldo y un abono se leen al lado de
 * otros montos y con decimales variables la columna deja de alinearse y el ojo tiene
 * que confirmar si "USD 797" es 797 exactos o un redondeo. En dinero los centavos
 * existen aunque hoy valgan cero.
 *
 * `cop` NO cambia: en Colombia el peso no se cobra con centavos y "COP 2.000.000,00"
 * seria ruido, no precision.
 */
export function usd(valor: number): string {
  const { signo, magnitud } = centavosConSigno(valor);
  return `${signo}USD ${num(magnitud, 2)}`;
}

export function pct(fraccion: number, decimales = 1): string {
  return `${num(fraccion * 100, decimales)}%`;
}

/** Cuántos decimales (0 a `max`) hacen falta para escribir `valor` sin perder precisión ni dejar ceros al final. */
export function decimalesDe(valor: number, max = 2): number {
  for (let d = 0; d < max; d++) {
    const k = 10 ** d;
    if (Math.abs(Math.round(valor * k) / k - valor) < 1e-9) return d;
  }
  return max;
}

/**
 * Un porcentaje guardado en PUNTOS (15 = 15 %, como la comisión de un closer, los umbrales y los objetivos) escrito con la
 * precisión con que se guardó: 15 → "15%", 6,7 → "6,7%", 99,99 → "99,99%". `pct` es para fracciones (0,15).
 */
export function pctDePuntos(puntos: number, max = 2): string {
  return pct(puntos / 100, decimalesDe(puntos, max));
}

/**
 * Una razón entre dos magnitudes (costo por agenda sobre meta, ROAS): "1,25 ×". Dos decimales por defecto.
 * Lleva su unidad "×" siempre, igual que `pct` lleva "%": un número pelado no dice si es razón, cantidad o fracción.
 * Recibe un número; si puede faltar, la pantalla decide el vacío con `DatoOVacio` (N5), no con un texto propio.
 */
export function razon(valor: number, decimales = 2): string {
  return `${num(valor, decimales)} ×`;
}

/**
 * Un número grande para un eje: 4000 se lee "4K" y 2500000 "2,5M". Solo para ejes de gráfica, donde el valor exacto
 * ya va en el tooltip y en la tabla. Coma decimal y sin separador de miles, como el resto del sistema.
 */
export function abreviado(valor: number): string {
  const abs = Math.abs(valor);
  const corto = (n: number, sufijo: string) => `${String(Math.round(n * 10) / 10).replace(".", ",")}${sufijo}`;
  if (abs >= 1_000_000) return corto(valor / 1_000_000, "M");
  if (abs >= 10_000) return corto(valor / 1_000, "K");
  return String(Math.round(valor * 100) / 100).replace(".", ",");
}

/**
 * Un monto con su moneda al lado, despachando por el texto que trae la fila de la
 * base. La moneda NUNCA se convierte ni se omite: hay caja en USD y pauta en COP y
 * no existe una TRM historica unica (restriccion dura de AGENTS.md). Una moneda que
 * el codigo no conoce se muestra igual, con su codigo delante.
 */
export function monto(valor: number, moneda: string): string {
  if (moneda === "USD") return usd(valor);
  if (moneda === "COP") return cop(valor);
  const { signo, magnitud } = centavosConSigno(valor);
  return `${signo}${moneda} ${num(magnitud, 2)}`;
}

/**
 * Como se escribe lo que falta por pagar de una venta. Cada estado tiene su frase:
 *
 * - `null` sin valor vendido → no hay total contra el cual restar y no se inventa un numero.
 * - `null` con moneda distinta → hay abonos que no se pueden mezclar con el valor vendido.
 * - negativo → NO es "un saldo pendiente de -103". Es un SOBREPAGO de 103, que
 *   alguien confirmo a proposito (el registro de abonos, que vuelve con el ticket 060). Un menos delante le
 *   dice al closer que debe plata quien en realidad pago de mas.
 * - cero o positivo → el saldo, tal cual.
 *
 * Devuelve la ETIQUETA junto al valor porque el sobrepago cambia las dos: "Saldo
 * pendiente: sobrepago de USD 103" no se lee, "Sobrepago: USD 103" si. Si solo
 * devolviera el numero, cada pantalla tendria que decidir la etiqueta por su cuenta
 * y volveriamos a tener la misma pregunta contestada en dos sitios (ADR 0024).
 *
 * Dice también si el valor es una CIFRA (`esCifra`): sin valor vendido es texto, y pintarlo con la
 * fuente de cifras lo hace leer como un número roto (A-17). La pantalla usa esa marca y no
 * vuelve a preguntar si el saldo es `null`.
 *
 * Lo preguntan Students y la ficha del deal.
 */
export function saldoLegible(
  saldo: string | number | null,
  moneda: string,
  porque?: "sin_valor_vendido" | "moneda_distinta" | null,
): { etiqueta: string; valor: string; esCifra: boolean } {
  if (saldo === null) {
    return {
      etiqueta: "Saldo pendiente",
      valor: porque === "moneda_distinta" ? "abonos en otra moneda" : "Falta el valor vendido",
      esCifra: false,
    };
  }
  const valor = Number(saldo);
  if (valor < 0) return { etiqueta: "Sobrepago", valor: monto(Math.abs(valor), moneda), esCifra: true };
  return { etiqueta: "Saldo pendiente", valor: monto(valor, moneda), esCifra: true };
}

/**
 * `saldoLegible` en una sola frase para donde cabe un texto y no etiqueta + valor (celda de tabla, tarjeta): el saldo
 * tal cual, o "Sobrepago USD 79,70" cuando es negativo. Sin saldo devuelve null (la pantalla decide su vacio).
 */
export function saldoEnUnaFrase(saldo: string | number | null, moneda: string): string | null {
  if (saldo === null) return null;
  const { etiqueta, valor } = saldoLegible(saldo, moneda);
  return etiqueta === "Sobrepago" ? `Sobrepago ${valor}` : valor;
}

/** Los meses como los escribe el negocio: tres letras, sin punto. */
/** Los doce meses en minúscula y completos: "septiembre". Para frases, no para fechas. */
export const NOMBRES_DE_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"] as const;

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/*
 * Los formateadores de fecha se crean una vez por proceso y se reutilizan. Crear un `Intl.DateTimeFormat` en cada llamada
 * era el 43 % de la CPU de un render de Hub › Pauta (perfil del 7-dic, ticket 524): la tabla llama estas funciones por
 * celda y por envío. Misma salida; solo cambia cuántas veces se construye el formateador.
 */
const fechaYHoraEnBogota = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bogota",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const soloHoraEnBogota = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Bogota",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const horaLegible = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
const horaDelDia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota", hour: "2-digit", hourCycle: "h23" });
const nombreDelDia = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", weekday: "long" });
const partesDelDia = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", weekday: "long", day: "numeric", month: "short" });
const diaCortoConSemana = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", weekday: "short", day: "2-digit", month: "short" });

/**
 * El ID de una hoja de Google recortado para la pantalla (S-13). El ID completo no
 * es un secreto, pero tampoco tiene por que estar entero en una pantalla: el prefijo
 * alcanza para saber cual es cual (`1DBKL4zw…`). La URL completa vive en
 * `docs/operations.md` §2, no en la pantalla. Se muestran los primeros 8 caracteres y un puntos suspensivos.
 */
export function truncarId(id: string | null | undefined, visibles = 8): string {
  const s = String(id ?? "").trim();
  if (!s) return "—";
  return s.length <= visibles ? s : `${s.slice(0, visibles)}…`;
}

/**
 * Una fecha de calendario 'YYYY-MM-DD' escrita para leer: "14 ago 2026".
 *
 * Se parte el string, no se construye un `Date`: la fecha es un DIA de calendario, no
 * un instante, y pasarla por `Date` la correria un dia segun la zona del servidor
 * (Vercel corre en UTC y el equipo esta en Bogota). Lo que no tenga forma de fecha se
 * devuelve tal cual, sin inventar un dia.
 */
/**
 * El dia de HOY en Bogota, como 'YYYY-MM-DD' (lo que espera un `<input type="date">`).
 *
 * NO es `new Date().toISOString().slice(0, 10)`: eso da el dia en UTC, y Bogota va
 * cinco horas atras, asi que **de 7pm a medianoche prellenaria el dia siguiente**. Un
 * abono registrado a las 9 de la noche quedaria fechado manana y caeria en otro rango
 * del dashboard. `en-CA` se usa porque su formato corto ES `YYYY-MM-DD`.
 *
 * Vive aca y no en cada formulario porque lo preguntan los dos formularios de abono de
 * `/mi-dia` (el del cierre y el suelto): una sola respuesta para una sola pregunta.
 */
export function hoyEnBogota(): string {
  return diaDeCalendario(new Date());
}

/**
 * El INSTANTE de una fecha y hora escritas en Bogota (un `<input type="date">` mas uno
 * `type="time"`, ticket 074). Colombia no tiene horario de verano: siempre `-05:00`, y va
 * EXPLICITO porque la zona del proceso no es la de Bogota (Vercel corre en UTC). Nunca
 * `new Date("YYYY-MM-DDTHH:mm")` (usa la zona del proceso) ni `new Date(a, m, d)`.
 * `null` si el texto no es una fecha y hora validas.
 */
export function instanteDeBogota(dia: string, hora: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}$/.test(hora)) return null;
  const instante = new Date(`${dia}T${hora}:00-05:00`);
  return Number.isNaN(instante.getTime()) ? null : instante;
}

/** El instante en que empieza un dia de calendario en Bogota. No valida: un texto que no es dia da Invalid Date. */
export function medianocheDeBogota(dia: string): Date {
  return new Date(`${dia}T00:00:00-05:00`);
}

/**
 * El ultimo segundo de un dia de calendario en Bogota (23:59:59): el reloj de la tabla de Pauta y de `pauta_roas`, para que
 * una cita de hoy que aun no llega cuente igual en las dos (557, H-HEC-5). No valida.
 */
export function cierreDelDiaDeBogota(dia: string): Date {
  return new Date(`${dia}T23:59:59-05:00`);
}

/** El instante del mediodia de un dia de calendario en Bogota: el ancla que no cruza de dia por un desfase de horas. */
export function mediodiaDeBogota(dia: string): Date {
  return new Date(`${dia}T12:00:00-05:00`);
}

/** Fecha de calendario de un instante, observada en Bogota. */
export function fechaDeInstanteEnBogota(instante: Date | string): string {
  return diaDeCalendario(new Date(instante));
}

/**
 * Un instante en ISO con el offset de Bogota explicito: "2026-10-16T11:00:04-05:00". Lo
 * pide un contrato de maquina (el endpoint del semaforo, ticket 259), donde `toISOString()`
 * daria la hora en UTC con `Z` y quien lo lee tendria que convertirla. Sin horario de
 * verano: correr el instante cinco horas y escribir el offset fijo es exacto.
 */
export function isoEnBogota(instante: Date): string {
  return `${new Date(instante.getTime() - 5 * 3_600_000).toISOString().slice(0, 19)}-05:00`;
}

/**
 * Un instante escrito con su HORA en Bogota: "14 ago 2026, 19:05". Lo pide la
 * pantalla de salud del CRM (ticket 110), donde una entrega del webhook a las 7pm y
 * otra a las 11pm son eventos distintos y la hora importa. TODA fecha del sistema es
 * de Bogota (AGENTS.md): la zona va EXPLICITA, no se deja al proceso (Vercel corre en
 * UTC), y por eso no se usa `new Date().toLocaleString()` sin `timeZone`.
 */
export function fechaHoraEnBogota(instante: Date | string): string {
  const partes = fechaYHoraEnBogota.formatToParts(new Date(instante));
  const p = Object.fromEntries(partes.filter((x) => x.type !== "literal").map((x) => [x.type, x.value]));
  const nombre = MESES[Number(p.month) - 1] ?? p.month;
  return `${Number(p.day)} ${nombre} ${p.year}, ${p.hour}:${p.minute}`;
}

/** Hora de un instante observada en Bogota, para contratos y mensajes de negocio. */
export function horaEnBogota(instante: Date | string): string | null {
  const fecha = new Date(instante);
  if (Number.isNaN(fecha.getTime())) return null;
  return soloHoraEnBogota.format(fecha);
}

/** La hora de un instante en Bogotá para leerla en pantalla: "9:05 a. m.". `horaEnBogota` es la de máquina ("09:05"). */
export function horaLegibleEnBogota(instante: Date | string): string {
  return horaLegible.format(new Date(instante)).replace(/\s+/g, " ");
}

/** Una hora suelta, 'HH:MM', para leerla en pantalla: "15:00" → "3:00 p. m.". */
export function horaSuelta(hora: string): string {
  return horaLegibleEnBogota(`2026-01-01T${hora}:00-05:00`);
}

/** La hora del reloj (0 a 23) de un instante en Bogotá, para decidir "antes o después de las 18". */
export function horaDelDiaEnBogota(instante: Date | string): number {
  return Number(horaDelDia.format(new Date(instante)));
}

/** El día de un instante en Bogotá con su nombre: "lunes, 5 ene". Agrupa las horas de una cita por día. */
export function diaLegibleEnBogota(instante: Date | string): string {
  const d = new Date(instante);
  const [, mes, dia] = diaDeCalendario(d).split("-");
  // El mes sale de MESES y no del formateador: el "de" entre día y mes cambia según la versión de ICU.
  return `${nombreDelDia.format(d)}, ${Number(dia)} ${MESES[Number(mes) - 1]}`;
}

/** Las partes de un día en Bogotá para armar un mensaje: semana "lunes", día "5", mes "ene" (sin punto). */
export function partesDelDiaEnBogota(instante: Date): { semana: string; dia: string; mes: string } {
  const partes = partesDelDia.formatToParts(instante);
  const valor = (tipo: Intl.DateTimeFormatPartTypes) => (partes.find((p) => p.type === tipo)?.value ?? "").replace(".", "");
  return { semana: valor("weekday"), dia: valor("day"), mes: valor("month") };
}

/** "lun, 05 ene" tal como lo da Intl (con sus puntos): quien lo muestra decide cómo limpiarlo. */
export function diaCortoConSemanaEnBogota(instante: Date): string {
  return diaCortoConSemana.format(instante);
}

/** Una hora en punto como la pide un contrato de máquina: 9 → "09:00". */
export function horaEnPunto(hora: number): string {
  return `${String(hora).padStart(2, "0")}:00`;
}

/**
 * "3-oct": un día de calendario en corto. Lleva el año solo cuando no es el de hoy (Bogotá), para que
 * "primera venta: 12-may-2025" no se confunda con mayo de este año.
 */
export function fechaCorta(iso: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!partes) return iso;
  const [, anio, mes, dia] = partes;
  const nombre = MESES[Number(mes) - 1];
  if (!nombre) return iso;
  return `${Number(dia)}-${nombre}${anio === hoyEnBogota().slice(0, 4) ? "" : `-${anio}`}`;
}

export function fecha(iso: string): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!partes) return iso;
  const [, anio, mes, dia] = partes;
  const nombre = MESES[Number(mes) - 1];
  if (!nombre) return iso;
  return `${Number(dia)} ${nombre} ${anio}`;
}

/** Un día de hoy en adelante para una frase: "hoy", "mañana martes", "el jueves" o, a una semana o más, "el jueves 5 ene". */
export function diaCercano(dia: string, hoy: string): string {
  const faltan = diasEntre(hoy, dia);
  if (faltan === 0) return "hoy";
  const { semana, dia: numero, mes } = partesDelDiaEnBogota(mediodiaDeBogota(dia));
  if (faltan === 1) return `mañana ${semana}`;
  return faltan < 7 ? `el ${semana}` : `el ${semana} ${numero} ${mes}`;
}

/** "27 al 31 oct", "30 oct al 4 nov" o "4 nov": un rango de días, sin año. */
export function rangoLegible(desde: string, hasta: string): string {
  const dia = (iso: string) => fecha(iso).replace(/ \d{4}$/, "");
  if (desde === hasta) return dia(desde);
  const mismoMes = desde.slice(0, 7) === hasta.slice(0, 7);
  return `${mismoMes ? String(Number(desde.slice(8))) : dia(desde)} al ${dia(hasta)}`;
}

/**
 * Hace cuanto paso un instante, en palabras. Vive aca y no dentro de una pantalla
 * porque lo preguntan dos (la tab Programa y `/nerd-stats`) y la respuesta tiene
 * que ser la misma (ADR 0024). Es un INSTANTE (timestamp), no un dia de calendario:
 * por eso pasa por `Date` y `fecha()` no.
 */
export function haceCuanto(d: Date | string | null | undefined): string {
  if (!d) return "nunca";
  const min = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (min < 1) return "hace segundos";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

/** Las iniciales de las dos primeras palabras, para un avatar o un espacio donde el nombre no cabe. */
export function inicialesDe(nombre: string): string {
  return nombre
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((palabra) => palabra[0])
    .join("")
    .toUpperCase();
}
