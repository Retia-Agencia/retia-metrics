"use client";

import { useRef, useState } from "react";
import { Enlace } from "@/components/enlace";
import { usePathname } from "next/navigation";
import {
  Activity,
  Clapperboard,
  Contact,
  GraduationCap,
  Inbox,
  KanbanSquare,
  Layers,
  Library,
  LineChart,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Scissors,
  Settings,
  UserCircle,
  Video,
  X,
} from "lucide-react";
import { navParaRol, programaDeRuta, type ItemNav } from "@/lib/nav";
import { veTableroDelPrograma, type Rol } from "@/lib/auth/roles";
import type { Vista } from "@/lib/auth/vista";
import type { UsuarioSuplantable } from "@/lib/catalogo/usuarios";
import { cn } from "@/lib/utils";
import { AvisoMenuColapsable } from "@/components/aviso-menu-colapsable";
import { Marca } from "@/components/marca";
import { NumeroSinVer } from "@/components/mi-espacio/numero-sin-ver";
import { ProgramSwitcher } from "@/components/program-switcher";
import { ThemeToggle } from "@/components/theme-toggle";
import { Tooltip } from "@/components/ui/tooltip";
import { UserMenu } from "@/components/user-menu";
import { recordarMenuColapsado } from "@/lib/navegacion/menu-colapsado";
import { elegirPrograma } from "@/lib/programa-preferido";

const ICONOS: Record<ItemNav["icono"], typeof LineChart> = {
  hub: LineChart,
  deals: KanbanSquare,
  inbox: Inbox,
  calls: Phone,
  recursos: Library,
  ajustes: Settings,
  miespacio: UserCircle,
  nerdstats: Activity,
  students: GraduationCap,
  leads: Contact,
  programa: Layers,
  media: Clapperboard,
  edicion: Scissors,
  grabaciones: Video,
};

/** Una fila del menú: las pestañas y el botón de colapsar. */
const FILA =
  "group relative flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-sm transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring";
const FILA_INACTIVA = "text-foreground hover:bg-muted";

type Props = {
  /** El rol DE VISTA (ya proyectado): la nav se estrecha con el (ticket 028). */
  rol: Rol | null;
  operaComoCloser: boolean;
  alcanceLimitado: boolean;
  nombre: string;
  email: string;
  imagen?: string | null;
  /** Los programas que ESTA sesion ve (ADR 0048), ya acotados en el servidor. */
  programas: readonly { slug: string; nombre: string }[];
  /** Los slugs de los programas que la persona OPERA (ADR 0149): solo en ellos se ofrecen las tabs de trabajar leads. */
  operativos: readonly string[];
  preferido: string | null;
  /** Como lo dejó la persona, leído de la cookie: el servidor ya lo pinta así. `null` si nunca lo ha tocado. */
  menuColapsado: boolean | null;
  inactivos: readonly { slug: string; nombre: string }[];
  puedeCrear: boolean;
  /** Si el usuario REAL es developer: solo el ve el selector de "ver como". */
  puedeCambiarVista: boolean;
  /** La vista marcada hoy en la cookie. */
  vista: Vista;
  /** Las vistas del radio: llegan por props porque `lib/auth/vista` carga la base. */
  vistas: readonly Vista[];
  /** Las personas activas que el developer puede suplantar (ticket 172). */
  personas: readonly UsuarioSuplantable[];
  /** El id de la persona que se está viendo ahora, o `null`. */
  suplantadoId: string | null;
};

/**
 * El MARCO de la app (sistema "Tinta", docs/structure.md §9). Sigue el tema con los tokens de
 * siempre; solo el fondo (`sidebar`) es suyo.
 *
 * Arriba, el selector de programa; abajo, una tab por objeto (ADR 0050, ticket 097). El
 * programa elegido sale de la URL (`/p/<programa>/...`), nunca de la sesion (ADR 0023);
 * fuera de una ruta de programa, las tabs abren el ultimo visible recordado o el primero.
 *
 * En celular el marco es un cajon: una barra arriba con el boton que lo abre. Queda
 * abierto solo en la ruta donde se abrio, asi que navegar lo cierra sin un efecto.
 *
 * Desde `md` se puede colapsar a solo iconos. Los nombres pasan a `sr-only`, no desaparecen: siguen
 * siendo el nombre accesible. Todo lo de colapsado lleva `md:`, porque el cajon va siempre completo.
 */
export function AppSidebar({
  rol,
  operaComoCloser,
  alcanceLimitado,
  nombre,
  email,
  imagen,
  programas,
  operativos,
  preferido,
  menuColapsado,
  inactivos,
  puedeCrear,
  puedeCambiarVista,
  vista,
  vistas,
  personas,
  suplantadoId,
}: Props) {
  const pathname = usePathname();
  const [abiertoEn, setAbiertoEn] = useState<string | null>(null);
  const abierto = abiertoEn === pathname;
  const cerrar = () => setAbiertoEn(null);
  const [eleccion, setEleccion] = useState(menuColapsado);
  const colapsado = eleccion === true;
  const elegir = (nuevo: boolean) => {
    setEleccion(nuevo);
    recordarMenuColapsado(nuevo);
  };
  const botonColapsar = useRef<HTMLButtonElement>(null);
  const textoAlternar = colapsado ? "Expandir menú" : "Colapsar menú";
  const IconoAlternar = colapsado ? PanelLeftOpen : PanelLeftClose;

  // Un slug en la URL que no esta en la lista (inexistente o ajeno) no se elige: la
  // pagina ya responde 404 y el selector no tiene por que nombrarlo.
  const deLaRuta = programaDeRuta(pathname);
  // El layout NO se vuelve a renderizar en una navegacion del cliente, asi que `preferido`
  // (la cookie) se queda con el valor de la primera carga. El ultimo programa visto en la
  // ruta se recuerda aqui, para que ir a Ajustes no salte de vuelta al primero.
  const [recordado, setRecordado] = useState(preferido);
  if (deLaRuta && deLaRuta !== recordado && programas.some((p) => p.slug === deLaRuta)) {
    setRecordado(deLaRuta);
  }
  const respaldo = elegirPrograma(programas, recordado)?.slug ?? null;
  const elegido: { slug: string; activo: boolean } | null = programas.some((p) => p.slug === deLaRuta)
    ? { slug: deLaRuta!, activo: true }
    : inactivos.some((p) => p.slug === deLaRuta)
      ? { slug: deLaRuta!, activo: false }
      : respaldo
        ? { slug: respaldo, activo: true }
        : null;

  // La lista viene filtrada por el ROL DE VISTA. Esconder no es seguridad: cada ruta
  // valida en servidor, tambien contra el rol de vista (ticket 028).
  const items = navParaRol({ rol, operaComoCloser }, elegido, alcanceLimitado, elegido != null && operativos.includes(elegido.slug));

  return (
    <>
      <div
        className="sticky top-0 z-30 flex items-center justify-between border-b bg-sidebar px-4 py-3 md:hidden"
      >
        <Enlace precarga="navegacion" href="/" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Marca />
        </Enlace>
        <button
          type="button"
          onClick={() => setAbiertoEn(pathname)}
          aria-label="Abrir menú"
          aria-expanded={abierto}
          className="grid size-9 place-items-center rounded-lg transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Menu className="size-5" />
        </button>
      </div>

      {abierto ? (
        <div aria-hidden className="fixed inset-0 z-30 bg-velo md:hidden" onClick={cerrar} />
      ) : null}

      <aside
        onKeyDown={(e) => {
          if (e.key === "Escape") cerrar();
        }}
        className={cn(
          "top-0 h-dvh w-60 shrink-0 flex-col border-r bg-sidebar md:sticky md:flex",
          colapsado && "md:w-16",
          // Por debajo de los popups (z-50): el selector y el menu abren en un portal ENCIMA del cajon.
          abierto ? "fixed inset-y-0 left-0 z-40 flex shadow-flotante" : "hidden",
        )}
      >
        <div className={cn("flex items-center justify-between px-4 pt-4 pb-3", colapsado && "md:flex-col md:gap-2 md:px-2")}>
          <Enlace precarga="navegacion" href="/" className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Marca subtitulo="Gerencia comercial" colapsada={colapsado} />
          </Enlace>
          <div className="flex items-center">
            <ThemeToggle />
            {abierto ? (
              <button
                type="button"
                onClick={cerrar}
                aria-label="Cerrar menú"
                className="grid size-8 place-items-center rounded-lg transition-colors duration-150 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring md:hidden"
              >
                <X className="size-4" />
              </button>
            ) : null}
          </div>
        </div>

        {elegido || puedeCrear ? (
          <div className={cn("px-4 pb-2", colapsado && "md:px-3")}>
            <p className={cn("pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase", colapsado && "md:hidden")}>
              Programa
            </p>
            <ProgramSwitcher
              programas={programas}
              inactivos={inactivos}
              puedeCrear={puedeCrear}
              actual={elegido?.slug ?? null}
              colapsado={colapsado}
              ofreceTodos={veTableroDelPrograma(rol)}
              rutasOfrecidas={(slug, activo) =>
                navParaRol({ rol, operaComoCloser }, { slug, activo }, alcanceLimitado, operativos.includes(slug)).map((item) => item.href)
              }
            />
          </div>
        ) : null}

        <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="Principal">
          <div className="grid gap-0.5">
            {items.map((item) => {
              const Icono = ICONOS[item.icono];
              const raiz = item.raiz ?? item.href;
              const activo = pathname === raiz || pathname.startsWith(`${raiz}/`);
              return (
                <Tooltip key={item.href} texto={item.etiqueta} disabled={!colapsado}>
                  <Enlace
                    precarga="navegacion"
                    href={item.href}
                    aria-current={activo ? "page" : undefined}
                    className={cn(
                      FILA,
                      colapsado && "md:justify-center",
                      activo ? "bg-marca-suave font-medium text-marca-texto" : FILA_INACTIVA,
                    )}
                  >
                    {/* El fondo y la raya morada marcan DONDE estas. */}
                    <span
                      aria-hidden
                      className={cn(
                        "absolute top-1/2 left-0 h-4 w-0.5 -translate-y-1/2 rounded-full bg-marca transition-opacity",
                        activo ? "opacity-100" : "opacity-0",
                      )}
                    />
                    <Icono
                      className={cn(
                        "size-4 shrink-0",
                        !activo && "text-muted-foreground group-hover:text-foreground",
                      )}
                    />
                    <span className={cn("truncate", colapsado && "md:sr-only")}>{item.etiqueta}</span>
                    {/* El circulito "sin ver" (223): solo en Mi espacio. El programa de
                        respaldo es el que el menú ya eligió cuando la ruta no trae uno. */}
                    {item.icono === "miespacio" ? (
                      <NumeroSinVer programaDeRespaldo={respaldo} className={cn(colapsado && "md:absolute md:-top-1 md:right-0 md:h-4 md:px-1 md:text-[10px]")} />
                    ) : null}
                  </Enlace>
                </Tooltip>
              );
            })}
          </div>
        </nav>

        <div className="grid gap-0.5 border-t p-2">
          <Tooltip texto={textoAlternar} disabled={!colapsado}>
            <button
              ref={botonColapsar}
              type="button"
              onClick={() => elegir(!colapsado)}
              className={cn(FILA, FILA_INACTIVA, "hidden md:flex", colapsado && "md:justify-center")}
            >
              <IconoAlternar className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" />
              <span className={cn(colapsado && "md:sr-only")}>{textoAlternar}</span>
            </button>
          </Tooltip>
          {eleccion === null ? <AvisoMenuColapsable boton={botonColapsar} alCerrar={() => elegir(false)} /> : null}
          <UserMenu
            nombre={nombre}
            email={email}
            imagen={imagen}
            rol={rol}
            puedeCambiarVista={puedeCambiarVista}
            vista={vista}
            vistas={vistas}
            personas={personas}
            suplantadoId={suplantadoId}
            colapsado={colapsado}
          />
        </div>
      </aside>
    </>
  );
}
