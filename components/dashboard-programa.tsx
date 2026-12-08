import type { ComponentProps, ReactNode } from "react";
import type { CargarResumenDePunto } from "@/components/graficas/resumen-de-punto";
import { Dinero } from "@/components/dashboard/dinero";
import { Operacion } from "@/components/dashboard/operacion";
import type { VistaDelDashboard } from "@/lib/queries/vista-dashboard";
import type { VistaDeEscalera } from "@/lib/queries/vista-escalera";
import type { AreaEmbudoComercial, OrigenEmbudoComercial } from "@/lib/queries/embudo-comercial";
import type { PasoComercialConDetalle } from "@/components/dashboard/operacion";
import type { DetalleDeCifra, DetallesDeOperacion, DetallesDelDashboard } from "@/lib/queries/vista-metrica";
import type { SeriesDeDinero } from "@/lib/queries/series-dinero";

export { textoComisionPrograma } from "@/components/dashboard/operacion";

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
  slug,
  citasSinResultado,
  seriesDinero,
  cargarResumenDePunto,
  origen,
  veEquipo = true,
  hoy,
  embudoComercial,
  origenEmbudo,
  enlacesDeOrigen,
  areaEmbudo,
  enlacesDeArea,
  vistaEscalera,
  comisionPorCloser,
}: {
  seccion: "operacion" | "dinero";
  cifrasComercial?: ComponentProps<typeof Operacion>["cifras"];
  cifrasDinero?: Pick<ComponentProps<typeof Dinero>, "cifras" | "cohortes" | "fraccionRecaudada">;
  vista: VistaDelDashboard;
  detalles?: DetallesDelDashboard;
  detallesOperacion?: DetallesDeOperacion;
  slug: string;
  citasSinResultado?: DetalleDeCifra;
  seriesDinero?: Promise<SeriesDeDinero>;
  /** La server action del resumen de un punto de Dinero (380); la pasa la página. */
  cargarResumenDePunto?: CargarResumenDePunto;
  origen: string;
  /**
   * Si la sesión ve el trabajo del equipo comercial (`veEquipoComercial`, ticket 102). Sin él
   * (paid trafficker) no se pintan el comparativo, la comisión, los abiertos por owner ni los
   * enlaces a Metas, Programa o una lista.
   */
  veEquipo?: boolean;
  /** El día de hoy en Bogotá: el eje de las gráficas de Dinero no pasa de aquí. */
  hoy: string;
  embudoComercial?: PasoComercialConDetalle[];
  origenEmbudo?: "todos" | OrigenEmbudoComercial;
  enlacesDeOrigen?: Record<"todos" | "completo" | "parcial", string>;
  areaEmbudo?: "todas" | AreaEmbudoComercial;
  enlacesDeArea?: Record<"todas" | AreaEmbudoComercial, string>;
  vistaEscalera?: VistaDeEscalera;
  /** Comisión por closer de Dinero (527), ya decidida por rol en el servidor. */
  comisionPorCloser?: ReactNode;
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
  return <Dinero {...cifrasDinero} vista={vista} slug={slug} series={seriesDinero} origen={origen} hoy={hoy} veEquipo={veEquipo} cargarResumenDePunto={cargarResumenDePunto} comisionPorCloser={comisionPorCloser} />;
}
