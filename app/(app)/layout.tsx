import type { ReactNode } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { BarraSuplantacion } from "@/components/barra-suplantacion";
import { AvisoVersionNueva } from "@/components/aviso-version-nueva";
import { paginaConSesion } from "@/lib/auth/page-guards";
import { requireSesionReal } from "@/lib/auth/guards";
import { administraGlobal, esAccesoTotal } from "@/lib/auth/roles";
import { VISTAS, rolDeVista, vistaActual } from "@/lib/auth/vista";
import { programasInactivosParaAdministrar, programasVisibles } from "@/lib/auth/alcance";
import { operativosEntre } from "@/lib/auth/operacion";
import { db } from "@/lib/db";
import { usuariosSuplantables } from "@/lib/catalogo/usuarios";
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
  // La nav lista SOLO los programas que esta sesion ve (ADR 0048, ticket 094): un
  // closer no ve el link del otro programa en el sidebar. La misma funcion de alcance
  // que el dashboard y el selector, no `programasActivos`.
  const programas = await programasVisibles(session.user.id, rolVista);
  const inactivos = await programasInactivosParaAdministrar(session.user.id, rolVista);
  // Los programas donde se le ofrecen las tabs de trabajar leads (ADR 0149): gerente, closer y
  // developer, todos los visibles sin consultar nada; quien opera solo por la capacidad, los de su
  // membresía. Esconder no es seguridad: las guardas responden 404 igual.
  const operativos = (await operativosEntre(db, { userId: session.user.id, rol: rolVista, operaComoCloser: session.user.operaComoCloser }, programas)).map((p) => p.slug);
  const puedeCrear = administraGlobal({ rol: rolVista, alcanceLimitado: session.user.alcanceLimitado });
  const puedeCambiarVista = esAccesoTotal(real.user.rol);
  const vista = await vistaActual();
  // Las personas que el developer puede suplantar (ticket 172). Solo se cargan si de
  // verdad puede cambiar de vista; para los demás, lista vacía.
  const personas = puedeCambiarVista ? await usuariosSuplantables() : [];
  const preferido = await programaPreferidoDeCookie();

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
        ) : null}
        {children}
        <AvisoVersionNueva versionCargada={process.env.VERCEL_DEPLOYMENT_ID ?? null} />
      </div>
    </div>
  );
}
