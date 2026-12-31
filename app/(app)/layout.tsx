import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { AppSidebar } from "@/components/app-sidebar";
import { AvisoSoloLectura } from "@/components/aviso-solo-lectura";
import { BarraSuplantacion } from "@/components/barra-suplantacion";
import { AvisoVersionNueva } from "@/components/aviso-version-nueva";
import { paginaConSesion } from "@/lib/auth/page-guards";
import { requireSesionReal } from "@/lib/auth/guards";
import { administraGlobal, esAccesoTotal, esDeSoloLectura } from "@/lib/auth/roles";
import { VISTAS, rolDeVista, vistaActual } from "@/lib/auth/vista";
import { db } from "@/lib/db";
import { cargarDatosDelMarco } from "@/lib/navegacion/cargar-datos-del-marco";
import { COOKIE_MENU_COLAPSADO, leerMenuColapsado } from "@/lib/navegacion/menu-colapsado";
import { programaPreferidoDeCookie } from "@/lib/programa-preferido-servidor";

export default async function AppLayout({ children }: { children: ReactNode }) {
  // La sesión EFECTIVA (ya suplantada si el developer está "viendo como"): con ella se
  // proyecta la nav y el alcance de los programas. La sesión REAL decide quién ve el
  // selector de vista y carga las personas que puede suplantar.
  const session = await paginaConSesion();
  const real = await requireSesionReal();

  // El nav y la etiqueta del menu se pintan con el ROL DE VISTA (ticket 028): un
  // developer en vista `closer` ve la nav de un closer. El selector de "ver como", en
  // cambio, se decide por el rol REAL de la sesion (`esAccesoTotal`): solo el developer
  // lo ve, y siempre —es la unica salida de la vista `closer`—.
  const rolVista = await rolDeVista(session);
  const puedeCrear = administraGlobal({ rol: rolVista, alcanceLimitado: session.user.alcanceLimitado });
  const puedeCambiarVista = esAccesoTotal(real.user.rol);
  // Programas de la nav, inactivos, tabs de operación y personas suplantables: un cargador que el guardián de consultas
  // mide junto a la página (lib/navegacion/cargar-datos-del-marco.ts).
  const { programas, inactivos, operativos, personas } = await cargarDatosDelMarco(db, {
    userId: session.user.id,
    rol: rolVista,
    operaComoCloser: session.user.operaComoCloser,
    puedeCambiarVista,
  });
  const vista = await vistaActual();
  const preferido = await programaPreferidoDeCookie();
  const menuColapsado = leerMenuColapsado((await cookies()).get(COOKIE_MENU_COLAPSADO)?.value);

  return (
    <div className="flex min-h-full flex-1 flex-col md:flex-row">
      <AppSidebar
        rol={rolVista}
        operaComoCloser={session.user.operaComoCloser}
        alcanceLimitado={session.user.alcanceLimitado}
        nombre={session.user.name ?? session.user.email ?? "Usuario"}
        email={session.user.email ?? ""}
        imagen={session.user.image}
        programas={programas}
        operativos={operativos}
        preferido={preferido}
        menuColapsado={menuColapsado}
        inactivos={inactivos}
        puedeCrear={puedeCrear}
        puedeCambiarVista={puedeCambiarVista}
        vista={vista}
        vistas={VISTAS}
        personas={personas}
        suplantadoId={session.user.suplantadoPor ? session.user.id : null}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        {session.user.suplantadoPor ? (
          <BarraSuplantacion nombre={session.user.name ?? session.user.email ?? "este closer"} />
        ) : esDeSoloLectura({ rol: rolVista, soloLectura: session.user.soloLectura }) ? (
          <AvisoSoloLectura />
        ) : null}
        {children}
        <AvisoVersionNueva versionCargada={process.env.VERCEL_DEPLOYMENT_ID ?? null} />
      </div>
    </div>
  );
}
