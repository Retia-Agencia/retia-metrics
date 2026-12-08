/**
 * La inversión planeada de una columna de la tabla de Pauta y su diferencia contra la inversión real (ticket 417; Excel
 * de Paid Media, filas 24 y 25: «Inversión sugerida» y «Diferencia vs plan» = real − sugerida). Puro: recibe los tramos
 * ya leídos (`tramosDePlanDeProgramas`), el gasto de la columna y la TRM, y no toca la base.
 *
 * Reglas:
 * - El plan de un día es la suma, por cuenta, del monto diario del tramo vigente ese día, pasado a pesos con la TRM de
 *   ese día por el MISMO convertidor de la fila Inversión (`convertirMonto`). Sin TRM, «—» y qué días faltan.
 * - Sin plan no es cero: si un día de la columna una cuenta gastó y no tiene tramo, la columna es «—» y dice cuántos
 *   días faltan. El gasto sin cuenta de Meta (cargado a mano) no puede tener plan, así que también lo deja en «—».
 * - Solo cuenta hasta hoy: en una columna en curso se compara lo gastado a hoy con lo planeado a hoy.
 */
import { sumarDias } from "@/lib/dias-habiles";
import { convertirMonto } from "@/lib/pauta/convertir-gasto";

export interface TramoDePlan {
  cuentaId: string;
  desde: string;
  hasta: string;
  montoDiario: number;
  moneda: string;
}

/** El gasto de una cuenta en un día, en su moneda; `cuentaId` nulo es el gasto cargado a mano. */
export interface GastoDelDia {
  cuentaId: string | null;
  fecha: string;
  monto: number;
}

export type PlanDelRango = { valor: number; razon: null } | { valor: null; razon: string };

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** El plan de un rango, en pesos. Los tramos y el gasto llegan ya recortados a la cuenta (o cuentas) que se mide. */
export function planDelRango(e: {
  rango: { desde: string; hasta: string };
  hoy: string;
  tramos: readonly TramoDePlan[];
  gastos: readonly GastoDelDia[];
  pesosPorDolar: ReadonlyMap<string, number>;
}): PlanDelRango {
  const hasta = e.rango.hasta < e.hoy ? e.rango.hasta : e.hoy;
  if (hasta < e.rango.desde) return { valor: null, razon: "La columna todavía no empieza" };
  const tramoDe = (cuentaId: string, dia: string) =>
    e.tramos.find((t) => t.cuentaId === cuentaId && t.desde <= dia && dia <= t.hasta);

  // Lo gastado por cuenta y día (una cuenta puede traer varias filas el mismo día): un día con gasto exige plan.
  const gastado = new Map<string, { cuentaId: string | null; dia: string; monto: number }>();
  for (const g of e.gastos) {
    if (g.fecha < e.rango.desde || g.fecha > hasta) continue;
    const clave = `${g.cuentaId ?? ""}|${g.fecha}`;
    const actual = gastado.get(clave) ?? { cuentaId: g.cuentaId, dia: g.fecha, monto: 0 };
    actual.monto += g.monto;
    gastado.set(clave, actual);
  }
  const diasSinPlan = new Set<string>();
  let sinCuenta = false;
  for (const { cuentaId, dia, monto } of gastado.values()) {
    if (monto <= 0) continue;
    if (cuentaId === null) {
      sinCuenta = true;
      diasSinPlan.add(dia);
    } else if (!tramoDe(cuentaId, dia)) {
      diasSinPlan.add(dia);
    }
  }
  if (diasSinPlan.size > 0) {
    const aMano = sinCuenta ? " (el gasto cargado a mano no tiene cuenta de Meta ni plan)" : "";
    return { valor: null, razon: `Sin plan para ${plural(diasSinPlan.size, "día", "días")} con gasto${aMano}` };
  }

  let total = 0;
  let cubiertos = 0;
  const diasSinTrm = new Set<string>();
  for (let dia = e.rango.desde; dia <= hasta; dia = sumarDias(dia, 1)) {
    for (const tramo of e.tramos) {
      if (tramo.desde > dia || dia > tramo.hasta) continue;
      cubiertos += 1;
      const enPesos = convertirMonto(tramo.montoDiario, tramo.moneda, dia, e.pesosPorDolar, "COP");
      if (enPesos === null) diasSinTrm.add(dia);
      else total += enPesos;
    }
  }
  if (cubiertos === 0) return { valor: null, razon: "Sin plan cargado para estas fechas" };
  if (diasSinTrm.size > 0) return { valor: null, razon: `Falta TRM para ${[...diasSinTrm].sort().join(", ")}` };
  return { valor: total, razon: null };
}

/**
 * Real − planeada, las dos en pesos. Positivo = se gastó de más. Si falta una de las dos, «—» con la razón de la que
 * falta: nunca se resta contra un cero inventado.
 */
export function diferenciaContraElPlan(
  real: { valor: number | null; razon: string | null },
  planeada: { valor: number | null; razon: string | null },
): PlanDelRango & { partes?: readonly [number, number] } {
  if (planeada.valor === null) return { valor: null, razon: planeada.razon ?? "Sin plan" };
  if (real.valor === null) return { valor: null, razon: real.razon ?? "Sin inversión real" };
  return { valor: real.valor - planeada.valor, razon: null, partes: [real.valor, planeada.valor] };
}
