import type { Db } from "@/lib/db/tipos";
import { comisionesDeDeals } from "@/lib/queries/comision";
import { saldosDeDeals } from "@/lib/queries/saldo";
import { dineroDelSaldo, dineroEnUsd } from "./resumen";
import type { DineroDeLaRevisionMcp } from "./tipos";

/**
 * El saldo y la comisión de un deal, leídos con las mismas funciones que la ficha y el Hub: lo que una
 * acción de dinero lee antes y dentro del ensayo para que el centro nombre los dos con su moneda. La comisión va en USD, como
 * el precio de las líneas de las que sale.
 */
export async function dineroDelDeal(db: Db, dealId: string) {
  const [saldo, comision] = await Promise.all([
    saldosDeDeals(db, [dealId]).then((mapa) => mapa.get(dealId) ?? null),
    comisionesDeDeals(db, [dealId]).then((mapa) => mapa.get(dealId) ?? null),
  ]);
  return { saldo, comision };
}

type DineroDelDeal = Awaited<ReturnType<typeof dineroDelDeal>>;

/** `dinero` de la revisión: saldo y comisión antes y después, cada uno con su moneda. */
export function cambioDeDineroDelDeal(antes: DineroDelDeal | null, despues: DineroDelDeal | null): DineroDeLaRevisionMcp {
  return {
    saldo: { antes: dineroDelSaldo(antes?.saldo), despues: dineroDelSaldo(despues?.saldo) },
    comision: { antes: dineroEnUsd(antes?.comision), despues: dineroEnUsd(despues?.comision) },
  };
}
