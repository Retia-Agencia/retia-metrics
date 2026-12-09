import { igualEnTiempoConstante } from "@/lib/auth/secretos";
import { leerCompraHotmart } from "./hotmart";

function verificar(_cuerpo: string, recibido: string | null, secreto: string): boolean {
  return recibido !== null && igualEnTiempoConstante(recibido, secreto);
}
export const PROVEEDORES_DE_PAGO = {
  hotmart: { headerSecreto: "x-hotmart-hottok", verificar, leerCompra: leerCompraHotmart },
} as const;
