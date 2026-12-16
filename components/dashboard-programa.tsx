import type { ComponentProps, ReactNode } from "react";
import { Dinero } from "@/components/dashboard/dinero";
import { Operacion } from "@/components/dashboard/operacion";
import type { VistaDelDashboard } from "@/lib/queries/vista-dashboard";
import type { VistaDeEscalera } from "@/lib/queries/vista-escalera";
import type { AreaEmbudoComercial, OrigenEmbudoComercial } from "@/lib/queries/embudo-comercial";
import type { PasoComercialConDetalle } from "@/components/dashboard/operacion";
import type { DetalleDeCifra, DetallesDeOperacion, DetallesDelDashboard } from "@/lib/queries/vista-metrica";

/**
 * Pinta UNA sección comercial del dashboard (ticket 197): el dashboard es una pantalla fija
 * con cada sección en su pestaña (`?seccion=`), así que `seccion` decide cuál se arma. No
 * calcula cifras.
 *
 * Hoy (252) y Pauta viven en sus propios componentes, así que acá solo caben Comercial
 * (`operacion`) y `dinero`.
 *
 * Dos reglas de dominio se ven en cada sección:
 *  - La moneda va al lado del monto y nunca se convierte ni se suma con otra.
 *  - Lo que no se sabe se dice: una tasa sin base sale como "—", nunca como cero.
 */
export function DashboardPrograma({
  cifrasDinero,
  cifrasComercial,
  seccion,
  vista,
  detalles,
  detallesOperacion,
  citasSinResultado,
  veEquipo = true,
  embudoComercial,
  origenEmbudo,
  enlacesDeOrigen,
  areaEmbudo,
  enlacesDeArea,
  vistaEscalera,
  comisionPorCloser,
  hrefDeGraficas,
}: {
  seccion: "operacion" | "dinero";
  cifrasComercial?: ComponentProps<typeof Operacion>["cifras"];
  cifrasDinero?: Pick<ComponentProps<typeof Dinero>, "cifras" | "cohortes" | "fraccionRecaudada">;
  vista: VistaDelDashboard;
  detalles?: DetallesDelDashboard;
  detallesOperacion?: DetallesDeOperacion;
  citasSinResultado?: DetalleDeCifra;
  /**
   * Si la sesión ve el trabajo del equipo comercial (`veEquipoComercial`, ticket 102). Sin él
   * (paid trafficker) no se pintan el comparativo, la comisión, los abiertos por owner ni los
   * enlaces a Metas, Programa o una lista.
   */
  veEquipo?: boolean;
  embudoComercial?: PasoComercialConDetalle[];
  origenEmbudo?: "todos" | OrigenEmbudoComercial;
  enlacesDeOrigen?: Record<"todos" | "completo" | "parcial", string>;
  areaEmbudo?: "todas" | AreaEmbudoComercial;
  enlacesDeArea?: Record<"todas" | AreaEmbudoComercial, string>;
  vistaEscalera?: VistaDeEscalera;
  /** Comisión por closer de Dinero (527), ya decidida por rol en el servidor. */
  comisionPorCloser?: ReactNode;
  /** Dinero enlaza a Gráficas con los mismos filtros. */
  hrefDeGraficas?: string;
}) {
  if (seccion === "operacion") {
    return (
      <Operacion
        cifras={cifrasComercial}
        vista={vista}
        detalles={detalles}
        detallesOperacion={detallesOperacion}
        citasSinResultado={citasSinResultado}
        veEquipo={veEquipo}
        embudoComercial={embudoComercial}
        origenEmbudo={origenEmbudo}
        enlacesDeOrigen={enlacesDeOrigen}
        areaEmbudo={areaEmbudo}
        enlacesDeArea={enlacesDeArea}
        vistaEscalera={vistaEscalera}
      />
    );
  }
  if (!cifrasDinero) throw new Error("Dinero necesita sus cifras preparadas en el servidor");
  return <Dinero {...cifrasDinero} vista={vista} hrefDeGraficas={hrefDeGraficas} comisionPorCloser={comisionPorCloser} />;
}
