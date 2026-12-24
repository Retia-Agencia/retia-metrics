import type { TipoIntegracion } from "@/lib/db/schema";
import type { ConfigIntegracion } from "./registro";

/** Lo que se lee de una integración sin su secreto. Módulo puro: lo usan la tarjeta de Programa y el MCP, así dicen lo mismo. */
interface IntegracionLeida {
  tipo: TipoIntegracion;
  configurada: boolean;
  probada: boolean;
  config: ConfigIntegracion;
}

export function insigniaDeIntegracion({ tipo, configurada, probada, config }: IntegracionLeida): { texto: string; variante: "exito" | "alerta" | "neutro" } {
  if (!configurada) return { texto: "Sin conectar", variante: "neutro" };
  if (tipo === "meta_capi") {
    if (typeof config.ultimaPruebaEn !== "string") return { texto: "Falta la prueba", variante: "alerta" };
    return config.encendido === true
      ? { texto: "Enviando ventas y asistencias", variante: "exito" }
      : { texto: "Apagada", variante: "alerta" };
  }
  return probada ? { texto: "Conectada", variante: "exito" } : { texto: "Sin probar", variante: "alerta" };
}

const ETIQUETAS_DE_CUENTA: Record<string, string> = {
  cuentaId: "ID de cuenta", cuenta: "Cuenta", alias: "Alias", organizacion: "Organización", nombre: "Usuario",
  dataset: "Dataset", datasetId: "ID del dataset",
};

/** Los datos de la cuenta conectada que se muestran; una llave de `config` sin etiqueta no sale. */
export function datosDeCuenta(config: ConfigIntegracion): { dato: string; valor: string }[] {
  return Object.entries(config).flatMap(([clave, valor]) =>
    valor && clave in ETIQUETAS_DE_CUENTA ? [{ dato: ETIQUETAS_DE_CUENTA[clave], valor: String(valor) }] : []);
}
