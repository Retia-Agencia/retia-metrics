import { cop, monto } from "@/lib/format";
import { faltaCedula } from "@/lib/leads/cedula";

export interface DatosDeAvisoEstudianteNuevo {
  programa: string;
  nombre: string | null;
  telefono: string | null;
  correo: string | null;
  cedula: string | null;
  exigeCedula: boolean;
  cohorte: string | null;
  etapa: "ganado_parcial" | "ganado_completo";
  abonado: number | null;
  moneda: string;
  /** Los pesos de los abonos vigentes; `aproximado` si alguno salió de una TRM y no de un comprobante. `null` si no se pueden calcular. */
  pesos: { valor: number; aproximado: boolean } | null;
  enlace: string;
}

/** Texto plano que Juanito envia sin completar ni reinterpretar campos. */
export function textoDeAvisoEstudianteNuevo(datos: DatosDeAvisoEstudianteNuevo): string {
  const etapa = datos.etapa === "ganado_completo" ? "pago completo" : "pago parcial";
  return [
    `🎓 Estudiante nuevo · ${datos.programa}`,
    `Nombre: ${datos.nombre ?? "—"}`,
    `Celular: ${datos.telefono ?? "—"}`,
    `Correo: ${datos.correo ?? "—"}`,
    `Cédula: ${faltaCedula(datos) ? "FALTA, pídela" : datos.cedula?.trim() || "—"}`,
    `Cohorte: ${datos.cohorte ?? "—"}`,
    `Etapa: ${etapa}`,
    `Monto abonado: ${datos.abonado === null ? "—" : `${monto(datos.abonado, datos.moneda)}${textoDePesos(datos.pesos)}`}`,
    `Deal: ${datos.enlace}`,
  ].join("\n");
}

function textoDePesos(pesos: DatosDeAvisoEstudianteNuevo["pesos"]): string {
  if (!pesos) return "";
  return pesos.aproximado ? ` (aprox. ${cop(pesos.valor)} a TRM)` : ` (${cop(pesos.valor)})`;
}
