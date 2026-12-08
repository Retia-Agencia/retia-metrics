/** Fichas de Comercial, resueltas una vez por petición, sin consultas. */
import { explicacionDe } from "@/lib/metricas/explicacion";
import type { ExplicacionesDeComercial } from "@/lib/hub/cifras-de-comercial";

export const ROTULO_PORCENTAJE_DE_SHOW = "% de show";

export function explicacionesDeComercial(): ExplicacionesDeComercial {
  return {
    citas: explicacionDe("citas", { universo: "todas" }),
    citas_confirmadas: explicacionDe("citas_confirmadas", { universo: "todas" }),
    shows: explicacionDe("shows", { universo: "todas", rotulo: "Llamadas realizadas" }),
    ventas: explicacionDe("ventas", { universo: "todas" }),
    show_por_cita: explicacionDe("show_por_cita", { universo: "todas", rotulo: ROTULO_PORCENTAJE_DE_SHOW }),
    ventas_sobre_llamadas: explicacionDe("ventas_sobre_llamadas", { universo: "todas" }),
    ventas_sobre_citas: explicacionDe("ventas_sobre_citas", { universo: "todas" }),
    asistencia: explicacionDe("asistencia", { universo: "todas" }),
    cierre_de_ventas: explicacionDe("cierre_de_ventas", { universo: "todas" }),
    cita_a_venta: explicacionDe("cita_a_venta", { universo: "todas" }),
    citas_sin_marcar: explicacionDe("citas_pendientes", { universo: "todas" }),
    vendido: explicacionDe("vendido", { universo: "todas" }),
    recaudado: explicacionDe("recaudado", { universo: "todas" }),
    por_cobrar: explicacionDe("por_cobrar", { universo: "todas" }),
  };
}
