import { celdaCsv } from "@/lib/deals/csv-deals";

/**
 * El CSV de "Descargar" en Students (ticket 518): una fila por línea vendida, como la tabla.
 * Las cifras van siempre en USD y el encabezado lo dice (#moneda-visible): el selector de
 * moneda de la pantalla no aplica al archivo. Puro: sin base. El escapado y la protección
 * contra fórmulas de los textos son los de `celdaCsv` (la misma del CSV de deals).
 */
export interface FilaCsvStudent {
  nombre: string | null;
  correo: string;
  telefono: string | null;
  cedula: string | null;
  sku: string;
  cohorte: string;
  etapa: string;
  dueno: string | null;
  valorVendidoUsd: number;
  pagadoUsd: number;
  /** `null` cuando no hay saldo en USD (abonos en otra moneda). */
  saldoUsd: number | null;
  /** Día (AAAA-MM-DD, Bogotá) del primer abono vigente de la línea. */
  primerAbono: string | null;
  /** Día (AAAA-MM-DD, Bogotá) del onboarding, o `null` si no lo tiene. */
  onboarding: string | null;
}

const ENCABEZADOS = [
  "nombre", "correo", "telefono", "cedula", "sku", "cohorte", "etapa", "dueno",
  "valor_vendido_usd", "pagado_usd", "saldo_usd", "fecha_primer_abono", "onboarding",
] as const;

/** Un número no es texto de usuario: un saldo negativo no es una fórmula y no lleva apóstrofe. */
const celdaMonto = (valor: number | null) => `"${valor == null ? "" : valor}"`;

/** CSV para Excel: UTF-8 con BOM, CRLF y todas las celdas citadas. */
export function csvDeStudents(filas: readonly FilaCsvStudent[]): string {
  const lineas = [
    ENCABEZADOS.map(celdaCsv).join(","),
    ...filas.map((f) =>
      [
        celdaCsv(f.nombre), celdaCsv(f.correo), celdaCsv(f.telefono), celdaCsv(f.cedula),
        celdaCsv(f.sku), celdaCsv(f.cohorte), celdaCsv(f.etapa), celdaCsv(f.dueno),
        celdaMonto(f.valorVendidoUsd), celdaMonto(f.pagadoUsd), celdaMonto(f.saldoUsd),
        celdaCsv(f.primerAbono), celdaCsv(f.onboarding),
      ].join(","),
    ),
  ];
  return `\uFEFF${lineas.join("\r\n")}`;
}
