import { ETAPAS_VENDIDAS, type EtapaDeal } from "./etapas";

// Piso más bajo del núcleo de dinero: predicado puro, sin base de datos, para que saldo, comisión y líneas lo compartan sin ciclo.

/**
 * Única definición de línea vendida: con algún abono vigente, todas las líneas vigentes
 * del deal son vendidas; sin abonos, solo cuentan las de cupo en una etapa vendida.
 */
export function esLineaVendida(entrada: {
  etapa: EtapaDeal;
  cortesia: boolean;
  cuentaComoCupo: boolean;
  abonosVigentes: number;
  abonosVigentesDelDeal: number;
}): boolean {
  if (entrada.cortesia) return false;
  if (entrada.abonosVigentesDelDeal > 0) return true;
  return entrada.cuentaComoCupo
    && (ETAPAS_VENDIDAS as readonly EtapaDeal[]).includes(entrada.etapa);
}
