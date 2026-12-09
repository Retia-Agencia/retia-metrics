import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DatoOVacio } from "@/components/dato-o-vacio";
import { abreviado, diaLegibleEnBogota, fecha, fechaDeInstanteEnBogota, horaDelDiaEnBogota, horaEnBogota, horaEnPunto, horaLegibleEnBogota, instanteDeBogota, isoEnBogota, monto, pct, pctDePuntos, rangoLegible, razon, saldoEnUnaFrase, saldoLegible, usd } from "@/lib/format";

/**
 * Ticket 005 — la moneda va SIEMPRE al lado del numero y nunca se convierte
 * (restriccion dura de AGENTS.md: hay caja en USD y pauta en COP, sin TRM historica
 * unica). La pantalla recibe filas `{ moneda, total }` de la base, asi que el
 * formateador tiene que despachar por ese texto, no por un tipo del codigo.
 */
describe("monto con su moneda", () => {
  it("formatea USD y COP con el formato de cada uno", () => {
    // El dolar SIEMPRE con dos decimales (cambio del 18-sep): son montos de dinero y
    // con decimales variables la columna no alinea. El peso NO los lleva: en Colombia
    // no se cobra con centavos.
    expect(monto(750, "USD")).toBe("USD 750,00");
    expect(monto(1234.5, "USD")).toBe("USD 1.234,50");
    expect(monto(2_000_000, "COP")).toBe("COP 2.000.000");
  });

  it("una moneda que el codigo no conoce igual se muestra con su codigo, nunca sin el", () => {
    // El dia que el negocio registre un abono en otra moneda, el numero no puede
    // salir desnudo ni convertido a USD.
    expect(monto(10, "EUR")).toBe("EUR 10,00");
  });
});

/** Pauta (Profit) mostraba "USD -300,00" junto a "−USD 317,30" de la diferencia: un negativo se escribe de una sola forma. */
describe("dinero negativo", () => {
  it("el menos tipografico va antes de la moneda, igual que en las diferencias", () => {
    expect(usd(-300)).toBe("\u2212USD 300,00");
    expect(monto(-300, "USD")).toBe("\u2212USD 300,00");
    expect(usd(-0.001)).toBe("USD 0,00");
    // Borde: Math.round(-0,5) es -0 (sin menos) pero Intl redondeaba el abs a 0,01: signo y magnitud salen del mismo redondeo.
    expect(usd(-0.005)).toBe("USD 0,00");
    expect(usd(0.005)).toBe("USD 0,01");
  });

  it("un sobrepago se escribe en una frase con su etiqueta, nunca con menos (tarjeta del Kanban, Students)", () => {
    expect(saldoEnUnaFrase(-79.7, "USD")).toBe("Sobrepago USD 79,70");
    expect(saldoEnUnaFrase(100, "USD")).toBe("USD 100,00");
    expect(saldoEnUnaFrase(null, "USD")).toBeNull();
  });
});

/**
 * Lo que falta por pagar tiene TRES estados y cada uno se escribe distinto. El caso
 * que motivo esto salio del recorrido visual del 18-sep: tras confirmar un sobrepago,
 * el historial decia "Saldo pendiente: USD -103", que le dice al closer que el cliente
 * debe plata cuando en realidad pago de mas.
 */
describe("saldo legible", () => {
  it("un saldo negativo cambia la ETIQUETA a sobrepago, no solo el signo del numero", () => {
    // "Saldo pendiente: USD -103" le dice al closer que el cliente debe plata.
    expect(saldoLegible("-103", "USD")).toEqual({
      etiqueta: "Sobrepago",
      valor: "USD 103,00",
      esCifra: true,
    });
    expect(saldoLegible(-103, "USD")).toEqual({
      etiqueta: "Sobrepago",
      valor: "USD 103,00",
      esCifra: true,
    });
  });

  it("sin valor vendido no se inventa un numero y dice qué falta, y ese texto no es una cifra (A-17)", () => {
    expect(saldoLegible(null, "USD", "sin_valor_vendido")).toEqual({
      etiqueta: "Saldo pendiente",
      valor: "Falta el valor vendido",
      esCifra: false,
    });
    expect(saldoLegible(null, "USD")).toEqual({
      etiqueta: "Saldo pendiente",
      valor: "Falta el valor vendido",
      esCifra: false,
    });
  });

  it("distingue los abonos en otra moneda de un valor vendido faltante", () => {
    expect(saldoLegible(null, "USD", "moneda_distinta")).toEqual({
      etiqueta: "Saldo pendiente",
      valor: "abonos en otra moneda",
      esCifra: false,
    });
  });

  it("un saldo normal sale tal cual, con su moneda", () => {
    expect(saldoLegible("397.00", "USD")).toEqual({
      etiqueta: "Saldo pendiente",
      valor: "USD 397,00",
      esCifra: true,
    });
    expect(saldoLegible("0", "USD")).toEqual({
      etiqueta: "Saldo pendiente",
      valor: "USD 0,00",
      esCifra: true,
    });
  });
});

/**
 * Las fechas se guardan y viajan como 'YYYY-MM-DD' (columnas `date` de la base), pero
 * un reporte comercial no se lee en ISO. Los reportes diarios de Retia escriben
 * "14-ago a 21-sep", asi que el mes va abreviado a tres letras y en espanol.
 *
 * No se usa `Intl` a proposito: en es-CO devuelve "14 de ago de 2026" y "1 de sept de
 * 2026", que no es ni compacto ni como escribe el negocio.
 */
describe("fecha de calendario legible", () => {
  it("escribe el dia, el mes en tres letras y el ano", () => {
    expect(fecha("2026-08-14")).toBe("14 ago 2026");
    expect(fecha("2026-09-01")).toBe("1 sep 2026");
    expect(fecha("2026-12-31")).toBe("31 dic 2026");
  });

  describe("fecha de instante en Bogota", () => {
    it("usa el dia de Bogota aunque el instante ya sea el dia siguiente en UTC", () => {
      expect(fechaDeInstanteEnBogota("2026-09-20T04:30:00.000Z")).toBe("2026-09-19");
    });
  });

  it("no corre la fecha un dia por la zona horaria del servidor", () => {
    // Vercel corre en UTC y el equipo esta en Bogota (UTC-5). Si esto se parseara
    // como instante y se formateara en local, el 1 de septiembre saldria como 31 de
    // agosto. La fecha es un dia de calendario, no un instante.
    expect(fecha("2026-09-01")).toBe("1 sep 2026");
    expect(fecha("2026-01-01")).toBe("1 ene 2026");
  });

  it("lo que no es una fecha se devuelve tal cual, sin inventar un dia", () => {
    expect(fecha("")).toBe("");
    expect(fecha("sin fecha")).toBe("sin fecha");
  });

  it("un rango repite el mes solo cuando cambia", () => {
    expect(rangoLegible("2026-10-27", "2026-10-31")).toBe("27 al 31 oct");
    expect(rangoLegible("2026-10-30", "2026-11-04")).toBe("30 oct al 4 nov");
    expect(rangoLegible("2026-11-04", "2026-11-04")).toBe("4 nov");
  });
});

describe("instante de una fecha y hora de Bogota", () => {
  it("es -05:00 explicito, no la zona del proceso", () => {
    expect(instanteDeBogota("2026-09-29", "19:30")?.toISOString()).toBe("2026-09-30T00:30:00.000Z");
    expect(instanteDeBogota("2026-09-29", "09:00")?.toISOString()).toBe("2026-09-29T14:00:00.000Z");
  });

  it("un texto que no es fecha y hora da null", () => {
    expect(instanteDeBogota("", "09:00")).toBeNull();
    expect(instanteDeBogota("2026-09-29", "9am")).toBeNull();
    expect(instanteDeBogota("2026-13-45", "09:00")).toBeNull();
  });
});

describe("instante en ISO con el offset de Bogota", () => {
  it("escribe la hora de Bogota con -05:00, tambien pasada la medianoche UTC", () => {
    expect(isoEnBogota(new Date("2026-10-16T16:00:04Z"))).toBe("2026-10-16T11:00:04-05:00");
    expect(isoEnBogota(new Date("2026-10-17T02:30:00Z"))).toBe("2026-10-16T21:30:00-05:00");
  });

  it("es el mismo instante al leerlo de vuelta", () => {
    const instante = new Date("2026-10-16T16:00:04Z");
    expect(new Date(isoEnBogota(instante)).getTime()).toBe(instante.getTime());
  });
});

describe("hora de un instante en Bogota", () => {
  it("formatea la hora y rechaza una fecha invalida", () => {
    expect(horaEnBogota("2026-07-14T15:27:00Z")).toBe("10:27");
    expect(horaEnBogota("fecha invalida")).toBeNull();
  });
});

/**
 * Ticket 358: `razon` es la única forma de escribir una razón ("1,25 ×") y la regla del vacío (N5) la decide
 * `DatoOVacio`, no un texto local. Este es el test dueño de ambas.
 */
describe("razón con su unidad", () => {
  it("lleva la unidad siempre, coma decimal y dos decimales por defecto", () => {
    expect(razon(1.25)).toBe("1,25 ×");
    expect(razon(0)).toBe("0,00 ×");
    expect(razon(3)).toBe("3,00 ×");
  });

  it("acepta otros decimales y separa miles como el resto del sistema", () => {
    expect(razon(1.256, 1)).toBe("1,3 ×");
    expect(razon(1234.5, 1)).toBe("1.234,5 ×");
  });

  it("pct escribe la fracción con su % pegado, para que una pantalla no lo arme a mano", () => {
    expect(pct(0.25)).toBe("25,0%");
    expect(pct(0.1523, 2)).toBe("15,23%");
  });
});

describe("porcentaje guardado en puntos conserva su precisión", () => {
  it("sin ceros al final y hasta dos decimales", () => {
    expect(pctDePuntos(15)).toBe("15%");
    expect(pctDePuntos(6.7)).toBe("6,7%");
    expect(pctDePuntos(10.04)).toBe("10,04%");
    expect(pctDePuntos(6.67)).toBe("6,67%");
    expect(pctDePuntos(99.99)).toBe("99,99%");
    expect(pctDePuntos(0)).toBe("0%");
  });
});

describe("la regla del vacío (N5) la decide DatoOVacio", () => {
  const escribir = (valor: number | null, extra: { motivo?: string; sinPeriodo?: boolean } = {}) =>
    renderToStaticMarkup(DatoOVacio({ valor, ...extra, children: (v: number) => razon(v) }));

  it("null es '—' con su motivo, no un cero", () => {
    const html = escribir(null, { motivo: "no hubo citas" });
    expect(html).toContain("—");
    expect(html).toContain('title="no hubo citas"');
  });

  it("cero es cero: se escribe como cualquier valor", () => {
    expect(escribir(0)).toBe("0,00 ×");
  });

  it("sin periodo medido dice 'Sin datos'", () => {
    expect(escribir(null, { sinPeriodo: true })).toContain("Sin datos");
  });
});

describe("números de eje", () => {
  it("abrevia miles y millones con coma decimal", () => {
    expect(abreviado(12_500)).toBe("12,5K");
    expect(abreviado(2_500_000)).toBe("2,5M");
    expect(abreviado(1.234)).toBe("1,23");
    expect(abreviado(-12_500)).toBe("-12,5K");
  });
});

describe("hora y día de Bogotá para leer en pantalla", () => {
  it("la hora legible lleva la franja y la hora del reloj va de 0 a 23", () => {
    expect(horaLegibleEnBogota("2026-07-14T15:27:00Z")).toMatch(/^10:27 a\. ?m\.$/);
    expect(horaDelDiaEnBogota("2026-07-14T15:27:00Z")).toBe(10);
    expect(horaDelDiaEnBogota("2026-07-14T05:00:00Z")).toBe(0);
  });

  it("el día legible usa Bogotá aunque el instante ya sea otro día en UTC", () => {
    expect(diaLegibleEnBogota("2026-01-06T03:00:00Z")).toBe("lunes, 5 ene");
  });

  it("una hora en punto se escribe con dos dígitos para un contrato de máquina", () => {
    expect(horaEnPunto(9)).toBe("09:00");
    expect(horaEnPunto(18)).toBe("18:00");
  });
});
