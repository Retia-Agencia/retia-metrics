export interface Conteo {
  readonly tipo: "conteo";
  readonly valor: number;
}

export interface Dinero<Moneda extends string = string> {
  readonly tipo: "dinero";
  readonly moneda: Moneda;
  readonly valor: number;
}

export interface Tasa {
  readonly tipo: "tasa";
  readonly valor: number | null;
}

export const conteo = (valor: number): Conteo => ({ tipo: "conteo", valor });
export const dinero = <Moneda extends string>(moneda: Moneda, valor: number): Dinero<Moneda> => ({ tipo: "dinero", moneda, valor });
export const tasa = (valor: number | null): Tasa => ({ tipo: "tasa", valor });

/** El dinero se agrupa por moneda y nunca se convierte (AGENTS.md). */
export function sumarDinero(xs: readonly (readonly Dinero[])[]): Dinero[] {
  const porMoneda = new Map<string, number>();
  for (const grupo of xs) {
    for (const item of grupo) {
      porMoneda.set(item.moneda, (porMoneda.get(item.moneda) ?? 0) + item.valor);
    }
  }
  return [...porMoneda]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([moneda, valor]) => dinero(moneda, Math.round((valor + Number.EPSILON) * 100) / 100));
}
