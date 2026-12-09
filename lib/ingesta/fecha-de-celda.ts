import { ErrorDeApp } from "@/lib/errors";

/**
 * Piso de plausibilidad. Una fecha anterior a esto no es una fecha: es un CENTINELA
 * de "vacio" que alguna herramienta escribio en la celda.
 *
 * No es un numero al azar. Los dos centinelas de la familia son `1/1/0001` (el que
 * aparecio en una hoja real) y `30/12/1899` (el cero de Excel y de Google Sheets), y
 * el dato legitimo mas viejo de la base es de mediados de 2026. El ano 2000 queda a
 * mas de dos decadas del dato real mas antiguo y a un siglo del centinela mas nuevo:
 * no hay forma de que descarte algo real ni de que deje pasar uno de los dos.
 */
const ANO_MINIMO_PLAUSIBLE = 2000;

/** La zona de negocio del proyecto (AGENTS.md) y el default de `sources.tz_fechas`. */
export const ZONA_BOGOTA = "America/Bogota";

/**
 * La zona de una fuente no existe. Es configuracion rota, asi que falla ruidosamente
 * (como `MapeoInvalidoError`): leer la fecha "en alguna zona" la correria sin un error.
 */
export class ZonaHorariaInvalidaError extends ErrorDeApp {
  constructor(readonly zona: string) {
    super(
      `La zona horaria "${zona}" de la fuente no existe. Usa un nombre IANA, ` +
        `por ejemplo "UTC" o "${ZONA_BOGOTA}".`,
      422,
    );
    this.name = "ZonaHorariaInvalidaError";
  }
}

// Un formateador por zona: crearlo es lo caro, y una hoja trae miles de filas.
const formateadores = new Map<string, Intl.DateTimeFormat>();

function formateadorDe(zona: string): Intl.DateTimeFormat {
  let f = formateadores.get(zona);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-US", {
        timeZone: zona,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      throw new ZonaHorariaInvalidaError(zona);
    }
    formateadores.set(zona, f);
  }
  return f;
}

/** Comprueba que la zona exista. Lanza `ZonaHorariaInvalidaError` si no. */
export function validarZona(zona: string): void {
  if (zona !== ZONA_BOGOTA) formateadorDe(zona);
}

/** Cuanto adelanta el reloj de `zona` respecto de UTC en `instante`, en milisegundos. */
function desfaseMs(zona: string, instante: number): number {
  const p = Object.fromEntries(
    formateadorDe(zona)
      .formatToParts(new Date(instante))
      .filter((x) => x.type !== "literal")
      .map((x) => [x.type, Number(x.value)]),
  );
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - instante;
}

/**
 * El instante en que el reloj de `zona` marco esa fecha y hora. Dos pasadas porque el
 * desfase depende del propio instante cuando la zona tiene horario de verano.
 */
function instanteDelReloj(
  zona: string,
  a: number, mes: number, d: number, h: number, min: number, seg: number,
): Date {
  const comoUtc = Date.UTC(a, mes - 1, d, h, min, seg);
  let t = comoUtc - desfaseMs(zona, comoUtc);
  t = comoUtc - desfaseMs(zona, t);
  return new Date(t);
}

/**
 * Las hojas entregan fechas en formato colombiano: d/m/yyyy hh:mm:ss.
 * `new Date()` las lee como mes/dia y produce fechas equivocadas en silencio,
 * que es peor que fallar.
 *
 * Y un centinela de "vacio" tampoco es una fecha (18-sep). `1/1/0001 0:00:00` es
 * sintacticamente valido, asi que se parseaba sin un solo error y entraba a la base
 * como el 1 de enero del ano 1. Esas filas caen fuera de TODO rango, asi que dejan
 * de contar como lead sin que nada falle y sin que la cifra se vea rara: en un
 * programa de `production` eran el 39% de las personas. Un centinela se devuelve
 * como `null`, que es lo que de verdad significa, y el dedup ya sabe tratar una fila
 * sin fecha (F-02). El detalle del incidente esta en `docs/_archivo/handoff-memoria-2026.md`.
 */
export function parsearFecha(v: unknown, zona: string = ZONA_BOGOTA): Date | null {
  // La zona se valida antes que la celda: una fuente mal configurada falla aunque la
  // primera celda venga vacia, en vez de descubrirse a la mitad de la hoja.
  validarZona(zona);
  const s = String(v ?? "").trim();
  if (!s) return null;

  // El ano puede venir con DOS digitos (`5/08/26`): las pestañas de gestion escritas a mano
  // lo traen asi en ~260 filas (medido el 29-sep, ticket 078), siempre dia/mes y siempre 26.
  // Se lee como 20yy; un centinela de dos digitos no existe (los dos son de cuatro).
  const m = s.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?![\d/])(?:[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  );
  if (m) {
    const [, d, mes, anio, h = "0", min = "0", seg = "0"] = m;
    const a = anio.length === 2 ? `20${anio}` : anio;
    const p2 = (n: string) => n.padStart(2, "0");
    // El desplazamiento va explicito, no se lo deja al entorno. El constructor de
    // componentes (new Date(a, m, d, ...)) los interpreta en la zona local del
    // proceso: en la maquina de Michael eso es UTC-5 y en una funcion de Vercel es
    // UTC, asi que la misma fila producia dos instantes distintos sobre una columna
    // timestamptz. Colombia no tiene horario de verano: siempre es -05:00.
    if (zona === ZONA_BOGOTA) {
      const f = new Date(
        `${a}-${p2(mes)}-${p2(d)}T${p2(h)}:${p2(min)}:${p2(seg)}-05:00`,
      );
      return plausible(f);
    }
    // Ticket 053: otra zona es la de la FUENTE (`sources.tz_fechas`). Typeform escribe
    // `Submitted At` en UTC, y leerlo como Bogota corria cada fecha cinco horas.
    const n = (x: string) => Number(x);
    return plausible(instanteDelReloj(zona, n(a), n(mes), n(d), n(h), n(min), n(seg)));
  }

  // Un DIA ISO sin hora (`2026-09-05`) es un dia de la zona, no medianoche UTC: `new Date`
  // lo leeria en UTC y en Bogota caeria el dia anterior (hallazgo de Codex, ticket 078).
  const dia = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dia) {
    const [, a, mes, d] = dia;
    if (zona === ZONA_BOGOTA) return plausible(new Date(`${a}-${mes}-${d}T00:00:00-05:00`));
    return plausible(instanteDelReloj(zona, Number(a), Number(mes), Number(d), 0, 0, 0));
  }

  // ISO con hora u otros formatos que Date si entiende sin ambiguedad
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const f = new Date(s);
    return plausible(f);
  }

  return null;
}

/** Una fecha invalida o anterior al piso no es una fecha. Ver `ANO_MINIMO_PLAUSIBLE`. */
function plausible(f: Date): Date | null {
  if (Number.isNaN(f.getTime())) return null;
  return f.getUTCFullYear() < ANO_MINIMO_PLAUSIBLE ? null : f;
}
