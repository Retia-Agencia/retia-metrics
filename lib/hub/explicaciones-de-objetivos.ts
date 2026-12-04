import type { ExplicacionesDeObjetivos } from "@/lib/hub/cifras-de-objetivos";
import { explicacionDe } from "@/lib/metricas/explicacion";

export function explicacionesDeObjetivos(): ExplicacionesDeObjetivos {
  return {
    cupos_vendidos: explicacionDe("cupos_vendidos", { universo: "todas" }),
    leads: explicacionDe("leads", { universo: "todas" }),
    leads_que_hacen_falta: explicacionDe("leads_que_hacen_falta", { universo: "todas" }),
    llevamos: explicacionDe("llevamos", { universo: "todas" }),
  };
}
