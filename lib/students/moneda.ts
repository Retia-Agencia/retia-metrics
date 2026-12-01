export type VistaMonedaStudents = {
  moneda: "usd" | "cop";
  trm: "hoy" | "pago";
  trmHoy: number | null;
  tasasPorDia: Record<string, number>;
};

export type AbonoParaConversion = {
  fecha: string;
  monto: string | number;
  moneda: string;
  anuladoEn: Date | string | null;
};

export type LineaParaConversion = {
  precioListaUsd: number;
  valorVendidoUsd: number;
  saldoUsd: number | null;
  estado: "vendida" | "propuesta";
  diaDeVenta: string | null;
};

export type CifraConvertida = { valor: number | null; tasa: number | null };

export function convertirUsdACop(valorUsd: number, tasa: number | null | undefined): CifraConvertida {
  return tasa == null ? { valor: null, tasa: null } : { valor: valorUsd * tasa, tasa };
}

export function tasaDeVenta(linea: LineaParaConversion, vista: VistaMonedaStudents): number | null {
  if (vista.moneda !== "cop") return null;
  return vista.trm === "pago" && linea.diaDeVenta
    ? vista.tasasPorDia[linea.diaDeVenta] ?? null
    : vista.trmHoy;
}

export function resumenMonetarioDeLinea(
  linea: LineaParaConversion,
  abonos: readonly AbonoParaConversion[],
  vista: VistaMonedaStudents,
) {
  const vigentes = abonos.filter((abono) => abono.anuladoEn == null);
  if (vista.moneda === "usd") {
    const monedaDistinta = vigentes.some((abono) => abono.moneda !== "USD");
    return {
      lista: { valor: linea.precioListaUsd, tasa: null },
      vendido: { valor: linea.valorVendidoUsd, tasa: null },
      pagado: { valor: monedaDistinta ? null : sumar(vigentes.map((abono) => Number(abono.monto))), tasa: null },
      saldo: { valor: linea.saldoUsd, tasa: null },
    };
  }

  const tasaVenta = tasaDeVenta(linea, vista);
  const pagos = vigentes.map((abono) => {
    if (abono.moneda === "COP") return Number(abono.monto);
    const tasa = vista.trm === "pago" ? vista.tasasPorDia[abono.fecha] : vista.trmHoy;
    return tasa == null ? null : Number(abono.monto) * tasa;
  });
  const tasaComunDePagos = vista.trm === "hoy" && vigentes.every((abono) => abono.moneda === "USD")
    ? vista.trmHoy
    : null;
  return {
    lista: convertirUsdACop(linea.precioListaUsd, tasaVenta),
    vendido: convertirUsdACop(linea.valorVendidoUsd, tasaVenta),
    pagado: { valor: pagos.some((pago) => pago == null) ? null : sumar(pagos as number[]), tasa: tasaComunDePagos },
    // El saldo y Por cobrar siempre se presentan a la TRM de hoy.
    saldo: linea.saldoUsd == null ? { valor: null, tasa: vista.trmHoy } : convertirUsdACop(linea.saldoUsd, vista.trmHoy),
  };
}

export function copDeAbono(abono: AbonoParaConversion, vista: VistaMonedaStudents): CifraConvertida {
  if (abono.moneda === "COP") return { valor: Number(abono.monto), tasa: null };
  const tasa = vista.trm === "pago" ? vista.tasasPorDia[abono.fecha] : vista.trmHoy;
  return convertirUsdACop(Number(abono.monto), tasa);
}

export function totalesMonetariosDeStudents<
  TLinea extends LineaParaConversion & { lineaId: string },
  TAbono extends AbonoParaConversion & { lineaId: string },
>(lineas: readonly TLinea[], abonos: readonly TAbono[], vista: VistaMonedaStudents) {
  const vendidas = lineas.filter((linea) => linea.estado === "vendida");
  const resumenes = vendidas.map((linea) => resumenMonetarioDeLinea(
    linea,
    abonos.filter((abono) => abono.lineaId === linea.lineaId),
    vista,
  ));
  const total = (clave: "vendido" | "pagado" | "saldo") => {
    const valores = resumenes.map((resumen) => resumen[clave].valor);
    return valores.some((valor) => valor == null) ? null : sumar(valores as number[]);
  };
  return { vendido: total("vendido"), pagado: total("pagado"), saldo: total("saldo") };
}

function sumar(valores: readonly number[]): number {
  return valores.reduce((total, valor) => total + valor, 0);
}
