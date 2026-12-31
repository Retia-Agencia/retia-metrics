import type { Rol, SujetoDeCapacidad } from "@/lib/auth/roles";
import { administraGlobal, administraUsuarios, editaPiezas, esAccesoTotal, esAdministrador, manejaPauta, marcaOnboarding, marcaOnboardingDelPrograma, puedeVerOperacion, soloConsultaLoComercial, subeCrudos, trabajaContenido, trabajaLeads, veStudents, veTableroDelPrograma, leePrograma } from "@/lib/auth/roles";

export type ItemNav = {
  href: string;
  /** Con qué rutas se marca en el menú, si no es solo con `href` y lo que cuelga de ella. */
  raiz?: string;
  etiqueta: string;
  /** Uno por pestaña: con el menú en solo íconos, dos iguales no se distinguen. */
  icono: "hub" | "deals" | "inbox" | "calls" | "recursos" | "ajustes" | "miespacio" | "nerdstats" | "students" | "leads" | "programa" | "media" | "edicion" | "grabaciones";
  roles: readonly Rol[];
};

/**
 * Las tabs que viven DENTRO de un programa: `/p/<programa>/<tab>` (ADR 0050, ticket
 * 097). El programa es un segmento de la ruta y no un parametro: es una frontera (ADR
 * 0043), no un filtro, y el filtro vive en la URL, nunca en la sesion (ADR 0023).
 *
 * Solo entran las tabs que ya tienen pantalla (Alejo, 28-sep): cada ticket que construye
 * una (Leads 072, Deals 069, Calls 098, Students 099...) la agrega aqui y en la nav.
 */
const TABS_DE_PROGRAMA = ["hub", "leads", "deals", "inbox", "calls", "students", "recursos", "programa"] as const;
export type TabDePrograma = (typeof TABS_DE_PROGRAMA)[number];

/** La tab con la que se entra a un programa cuando no se viene de otra. */
const TAB_POR_DEFECTO: TabDePrograma = "hub";

/** Ruta del Hub de todos los programas visibles: solo suma (ADR 0048, ADR 0086). */
export const RUTA_HUB_TODOS = "/hub";

/** Las pestañas del Hub, en el orden del ADR 0086. */
export type SeccionDelHub = "comercial" | "dinero" | "pauta" | "objetivos";
/** El Hub de un programa suma Gráficas, que «todos los programas» no tiene. */
export type SeccionDelHubDelPrograma = SeccionDelHub | "graficas";

/**
 * `?seccion=origen` ya no existe (412): Origen es la vista Canal de Pauta. Devuelve la query de Pauta con
 * todo lo demás intacto, `ver_por=canal` si la URL no traía `ver_por` y `vista=calidad` si no traía vista; `null` si la sección no era Origen.
 */
export function queryDePautaDesdeOrigen(
  busqueda: Record<string, string | string[] | undefined>,
): string | null {
  if (busqueda.seccion !== "origen") return null;
  const q = new URLSearchParams();
  for (const [clave, valor] of Object.entries(busqueda)) {
    for (const v of Array.isArray(valor) ? valor : valor === undefined ? [] : [valor]) {
      q.append(clave, clave === "seccion" ? "pauta" : v);
    }
  }
  if (!q.has("ver_por")) q.set("ver_por", "canal");
  // Origen vive en la vista "Origen y calidad" de Pauta (420).
  if (!q.has("vista")) q.set("vista", "calidad");
  return `?${q.toString()}`;
}

/** `?seccion=hoy` abre Comercial con el periodo Hoy y conserva los demás filtros salvo la fecha del reporte retirado. */
export function queryDeComercialDesdeHoy(
  busqueda: Record<string, string | string[] | undefined>,
): string | null {
  if (busqueda.seccion !== "hoy") return null;
  const q = new URLSearchParams();
  for (const [clave, valor] of Object.entries(busqueda)) {
    if (clave === "fecha") continue;
    for (const v of Array.isArray(valor) ? valor : valor === undefined ? [] : [valor]) {
      q.append(clave, clave === "seccion" ? "comercial" : v);
    }
  }
  if (!["periodo", "a_desde", "a_hasta", "rango"].some((clave) => q.has(clave))) q.set("periodo", "hoy");
  return `?${q.toString()}`;
}

/** No puede ser un slug: los slugs no admiten dos puntos. */
export const VALOR_PROGRAMA_TODOS = ":todos";

/** La ruta de una tab dentro de un programa. */
export function rutaDePrograma(slug: string, tab: TabDePrograma = TAB_POR_DEFECTO): string {
  return `/p/${slug}/${tab}`;
}

/** El enlace absoluto a la ficha de un deal, para los mensajes que salen de la app. */
export function enlaceDeDeal(origen: string, slug: string, dealId: string): string {
  return `${origen}${rutaDePrograma(encodeURIComponent(slug), "deals")}/${dealId}`;
}

/** El slug del programa de una ruta `/p/<slug>/...`, o `null` si la ruta no es de un programa. */
export function programaDeRuta(pathname: string): string | null {
  const [primero, slug] = pathname.split("/").filter(Boolean);
  return primero === "p" && slug ? slug : null;
}

/**
 * A donde lleva el selector al elegir otro programa. Si se esta en una tab de programa,
 * se queda en ESA tab (ticket 097); lo que venga detras (un id, `/p/a/deals/<id>`) y los
 * filtros se sueltan, porque pertenecen al programa anterior y en el nuevo podrían apuntar
 * a nada. `seccion` es la excepción: representa la subpestaña visible, no un filtro, y se
 * conserva (ticket 204). Desde una ruta sin programa (Ajustes, catálogos) se entra por la
 * pestaña por defecto.
 *
 * `ofrecidas` (ADR 0149): las rutas que el menú ofrece en el programa DESTINO (`navParaRol` con su
 * `operaElPrograma`). Si la pestaña que se conservaría no está entre ellas —un paid trafficker con
 * «Opera como closer» que pasa de un programa que opera a uno que solo ve por pauta—, se cae a una
 * pestaña que sí: Hub, luego Programa, y si no hay ninguna, Mi espacio. Sin `ofrecidas` no se filtra.
 */
export function rutaAlCambiarDePrograma(
  pathname: string,
  nuevoSlug: string,
  query?: Pick<URLSearchParams, "get">,
  opciones?: { activo?: boolean; ofrecidas?: readonly string[] },
): string {
  const ruta = rutaSinFiltrar(pathname, nuevoSlug, query, opciones);
  const ofrecidas = opciones?.ofrecidas;
  if (!ofrecidas || nuevoSlug === VALOR_PROGRAMA_TODOS || !ruta.startsWith("/p/")) return ruta;
  if (ofrecidas.includes(ruta.split("?")[0]!)) return ruta;
  const respaldo = (["hub", "programa"] as const).map((tab) => rutaDePrograma(nuevoSlug, tab)).find((r) => ofrecidas.includes(r));
  return respaldo ?? "/mi-espacio";
}

function rutaSinFiltrar(
  pathname: string,
  nuevoSlug: string,
  query?: Pick<URLSearchParams, "get">,
  opciones?: { activo?: boolean },
): string {
  const [primero, slug, tab] = pathname.split("/").filter(Boolean);
  const conSeccion = (ruta: string): string => {
    const seccion = query?.get("seccion");
    if (!seccion) return ruta;
    return `${ruta}?${new URLSearchParams({ seccion }).toString()}`;
  };

  if (opciones?.activo === false) {
    const ficha = rutaDePrograma(nuevoSlug, "programa");
    return primero === "p" && slug && tab === "programa" ? conSeccion(ficha) : ficha;
  }

  if (nuevoSlug === VALOR_PROGRAMA_TODOS) {
    return primero === "p" && slug && tab === "hub"
      ? conSeccion(RUTA_HUB_TODOS)
      : RUTA_HUB_TODOS;
  }
  if (primero === "p" && slug && (TABS_DE_PROGRAMA as readonly string[]).includes(tab ?? "")) {
    return conSeccion(rutaDePrograma(nuevoSlug, tab as TabDePrograma));
  }
  if (pathname === RUTA_HUB_TODOS || pathname.startsWith(`${RUTA_HUB_TODOS}/`)) {
    return conSeccion(rutaDePrograma(nuevoSlug));
  }
  if (pathname === "/mi-espacio") {
    const params = new URLSearchParams({ programa: nuevoSlug });
    for (const clave of ["tab", "rango", "conf", "orden", "dir"] as const) {
      const valor = query?.get(clave);
      if (valor) params.set(clave, valor);
    }
    return `/mi-espacio?${params.toString()}`;
  }
  return rutaDePrograma(nuevoSlug);
}

/**
 * Navegacion por rol. Es pura y declarativa a proposito: es la misma fuente que usa el
 * sidebar y que se puede testear. Los programas NO viven aqui (ADR 0012): la nav recibe
 * el programa ELEGIDO como dato, y sus tabs apuntan a el. Sin programa visible, las tabs
 * de programa no aparecen. Si esta inactivo, solo se ofrece su ficha a quien puede leerla.
 * Ojo: esconder un item NO es seguridad — cada ruta valida su rol en el servidor.
 */
export function navParaRol(
  sujeto: SujetoDeCapacidad,
  programa: { slug: string; activo: boolean } | null,
  alcanceLimitado = false,
  /**
   * ¿La persona opera el programa elegido? (ADR 0149, `operativosEntre` en el servidor). Quien opera
   * por su rol opera todo lo que ve; quien opera solo por «Opera como closer» necesita membresía, y
   * sin ella no se le ofrecen las tabs de trabajar leads aunque vea el programa por su alcance de pauta.
   */
  operaElPrograma: boolean = puedeVerOperacion(sujeto.rol),
): ItemNav[] {
  const { rol } = sujeto;
  if (!rol) return [];

  if (editaPiezas(rol)) return [{ href: "/edicion", etiqueta: "Mi cola", icono: "edicion", roles: ["editor"] }];
  if (subeCrudos(rol)) return [{ href: "/grabaciones", etiqueta: "Mis grabaciones", icono: "grabaciones", roles: ["audiovisual"] }];

  // Quien solo consulta lo comercial (ADR 0167): las tres pantallas que lee y Mi espacio, para sus conexiones de IA.
  if (soloConsultaLoComercial(rol)) {
    const tabs = [["leads", "Leads"], ["deals", "Deals"], ["calls", "Calls"]] as const;
    return [
      { href: "/mi-espacio", etiqueta: "Mi espacio", icono: "miespacio", roles: ["consulta"] },
      ...(programa?.activo ? tabs.map(([tab, etiqueta]): ItemNav => ({ href: rutaDePrograma(programa.slug, tab), etiqueta, icono: tab, roles: ["consulta"] })) : []),
    ];
  }

  // El paid trafficker (ADR 0052) entra a Ajustes —adentro solo ve Canales (lo proyecta
  // el índice)— y, desde el ticket 179, a Mi espacio, su propia sección Canales (pares sin
  // clasificar y conteo por canal). Ve el Hub y, desde el ticket 266, la ficha del Programa
  // elegido, sin el trabajo del equipo comercial. No administra la app ni trabaja leads, así que no
  // tiene las demás tabs operativas ni Recursos. Se pregunta por capacidad —`manejaPauta` sin
  // administrar ni trabajar leads—, nunca por el literal del rol (ADR 0025).
  if (manejaPauta(rol) && !esAdministrador(rol) && !trabajaLeads(sujeto)) {
    return [
      { href: "/mi-espacio", etiqueta: "Mi espacio", icono: "miespacio", roles: ["paid_trafficker"] },
      ...(programa?.activo
        ? [
            { href: rutaDePrograma(programa.slug, "hub"), etiqueta: "Hub", icono: "hub", roles: ["paid_trafficker"] } satisfies ItemNav,
            { href: rutaDePrograma(programa.slug, "programa"), etiqueta: "Programa", icono: "programa", roles: ["paid_trafficker"] } satisfies ItemNav,
          ]
        : programa && leePrograma(rol)
          ? [{ href: rutaDePrograma(programa.slug, "programa"), etiqueta: "Programa", icono: "programa", roles: ["paid_trafficker"] } satisfies ItemNav]
        : []),
      // Sin Ajustes: su único ajuste era Canales, que pasó a Hub › Origen (248).
    ];
  }

  // El customer success (ticket 145) ve Students, Leads (la lista de las fichas que ya abre) y su Mi espacio
  // para administrar conexiones. No ve otras tabs, Recursos ni Ajustes. Con «Opera como closer» (ADR 0149) cae a la rama
  // general: las tabs de trabajar leads (Inbox, Leads, Deals, Calls, Recursos) más Students y Mi
  // espacio; sin Hub, Programa ni Ajustes, que piden otras capacidades. Se
  // pregunta por capacidad —`marcaOnboarding` sin administrar ni trabajar leads ni manejar
  // pauta—, nunca por el literal del rol (ADR 0025). Sin programa visible no tiene ninguna tab.
  if (marcaOnboarding(rol) && !esAdministrador(rol) && !trabajaLeads(sujeto) && !manejaPauta(rol)) {
    return [
      { href: "/mi-espacio", etiqueta: "Mi espacio", icono: "miespacio", roles: ["customer_success"] },
      ...(programa?.activo ? [{ href: rutaDePrograma(programa.slug, "students"), etiqueta: "Students", icono: "students", roles: ["customer_success"] } satisfies ItemNav,
        { href: rutaDePrograma(programa.slug, "leads"), etiqueta: "Leads", icono: "leads", roles: ["customer_success"] } satisfies ItemNav] : []),
    ];
  }

  // Media (ADR 0107): mientras no exista su vista completa (321), solo su pagina minima. Por
  // capacidad —`trabajaContenido` sin administrar, trabajar leads ni manejar pauta—, no por el literal.
  if (trabajaContenido(rol) && !esAdministrador(rol) && !trabajaLeads(sujeto) && !manejaPauta(rol)) {
    return [
      { href: "/mi-espacio", etiqueta: "Mi espacio", icono: "miespacio", roles: ["media"] },
      { href: "/media/inicio", raiz: "/media", etiqueta: "Media", icono: "media", roles: ["media"] },
    ];
  }

  const items: ItemNav[] = [];

  // Mi espacio: todo lo del usuario en una ruta (perfil + sus secciones por rol, ticket
  // 179). Lo ven quien trabaja leads (closer y developer), quien administra (gerente) y el
  // developer por `esAccesoTotal`. El paid trafficker lo tiene por su rama de arriba. Es por
  // CAPACIDAD, nunca por el literal del rol (ADR 0025).
  if (trabajaLeads(sujeto) || esAdministrador(rol)) {
    const roles: Rol[] = trabajaLeads(sujeto) ? ["closer"] : ["gerente"];
    items.push({ href: "/mi-espacio", etiqueta: "Mi espacio", icono: "miespacio", roles });
  }

  // Hub del programa elegido (ADR 0086, ticket 250; antes Dashboard, y Metas vive ahora en su
  // pestaña Hoy). Lo ve quien ve el tablero (gerente, developer y el paid trafficker por su
  // rama de arriba); el closer NO (ticket 224, ADR 0082): la ruta le responde 404. El selector
  // solo ofrece los programas visibles y cada ruta valida su rol en el servidor. Se pregunta
  // por capacidad (`veTableroDelPrograma`), nunca por el literal del rol.
  if (programa?.activo) {
    if (veTableroDelPrograma(rol)) {
      items.push({
        href: rutaDePrograma(programa.slug, "hub"),
        etiqueta: "Hub",
        icono: "hub",
        roles: ["gerente"],
      });
    }
    // Leads: la base del programa, lo que todavia no es oportunidad (ticket 072). Mismo
    // alcance que Deals; Personas se queda como buscador entre programas. Leads, Deals, Inbox,
    // Calls y Recursos solo si opera ESTE programa (ADR 0149).
    if (operaElPrograma) items.push({
      href: rutaDePrograma(programa.slug, "leads"),
      etiqueta: "Leads",
      icono: "leads",
      roles: ["gerente", "closer"],
    });
    // Deals: el Kanban del programa (ADR 0050, ticket 069). Lo ven gerente y closer (y el
    // developer por `esAccesoTotal`); un closer solo en sus programas.
    if (operaElPrograma) items.push({
      href: rutaDePrograma(programa.slug, "deals"),
      etiqueta: "Deals",
      icono: "deals",
      roles: ["gerente", "closer"],
    });
    // Inbox: las dos listas por las que un deal consigue dueño —Por settear y
    // Agendados sin dueño— (ADR 0050, ticket 070). Junto a Deals, del mismo programa; un
    // closer solo en sus programas. El boton de reclamar lo ve quien trabaja leads, pero
    // la reja de verdad es el servidor.
    if (operaElPrograma) {
      items.push({
        href: rutaDePrograma(programa.slug, "inbox"),
        etiqueta: "Inbox",
        icono: "inbox",
        roles: ["gerente", "closer"],
      });
      items.push({
        href: rutaDePrograma(programa.slug, "calls"),
        etiqueta: "Calls",
        icono: "calls",
        roles: ["gerente", "closer"],
      });
    }
    // Students: los deals en Ganado Pago Parcial o Ganado Pagado Completo por cohorte (ticket 099). Reemplaza las
    // pestañas `Estudiantes <cohorte>` de las hojas; mismo alcance que Deals. Por capacidad
    // (`veStudents`): el paid trafficker con «Opera como closer» no la abre, así que no se le ofrece.
    if (veStudents(rol)) items.push({
      href: rutaDePrograma(programa.slug, "students"),
      etiqueta: "Students",
      icono: "students",
      roles: ["gerente", "closer"],
    });
    // Programa: la ficha del programa elegido (ticket 100, la tab Programs del ADR 0050):
    // cohortes, destinos, Calendly, fuentes, comision y equipo. La LEE quien administra y
    // el paid trafficker (ticket 266, ADR 0082 enmendado el 15-oct); el closer no entra.
    // Por capacidad, nunca por el literal del rol.
    if (leePrograma(rol)) {
      items.push({
        href: rutaDePrograma(programa.slug, "programa"),
        etiqueta: "Programa",
        icono: "programa",
        roles: ["gerente", "paid_trafficker"],
      });
    }
  }

  // Personas: la puerta al historial de un lead. Busca en todos los programas visibles;
  // pasa a ser la tab Leads, de un programa, con el ticket 072.

  // Recursos: ambos roles leen (brochures y links de pago vigentes) del programa elegido.
  // Solo quien ADMINISTRA ve los controles de edicion (`esAdministrador`, ADR 0025 punto 5),
  // y eso se decide en el servidor (ticket 023).
  if (programa?.activo) {
    if (operaElPrograma) items.push({ href: rutaDePrograma(programa.slug, "recursos"), etiqueta: "Recursos", icono: "recursos", roles: ["gerente", "closer"] });
  } else if (programa && leePrograma(rol)) {
    items.push({ href: rutaDePrograma(programa.slug, "programa"), etiqueta: "Programa", icono: "programa", roles: ["gerente", "paid_trafficker"] });
  }

  // Media (ADR 0107): gerente y developer tambien trabajan el contenido. Por capacidad.
  if (trabajaContenido(rol)) items.push({ href: "/media/inicio", raiz: "/media", etiqueta: "Media", icono: "media", roles: ["gerente"] });

  // Ajustes: solo quien ADMINISTRA la app (gerente y developer, `esAdministrador`). El closer
  // dejo de verlo (ticket 224, ADR 0082): ya no administra plataformas de pago desde aqui y la
  // ficha del Programa, donde lo hacia, es ahora de administradores. El paid trafficker lo ve
  // por su rama de arriba (entra a Canales). El INDICE proyecta por rol y cada subpagina
  // conserva su propia guarda, que es donde vive la seguridad.
  if (administraGlobal({ rol, alcanceLimitado })) {
    items.push({ href: "/ajustes", etiqueta: "Ajustes", icono: "ajustes", roles: ["gerente"] });
  } else if (administraUsuarios(rol)) {
    // Gerente con alcance limitado (ADR 0118): el indice de Ajustes es global y le rebota,
    // pero Usuarios es suyo, dentro de su alcance. Va directo a esa pantalla.
    items.push({ href: "/ajustes/usuarios", etiqueta: "Usuarios", icono: "ajustes", roles: ["gerente"] });
  }

  // Nerd Stats: SOLO el developer. Es la unica ruta exclusiva suya (ticket 025), y
  // por eso es la unica que pregunta por `esAccesoTotal` sin un rol al lado.
  if (esAccesoTotal(rol)) {
    items.push({ href: "/nerd-stats", etiqueta: "Nerd Stats", icono: "nerdstats", roles: ["developer"] });
  }

  return items;
}

/**
 * A donde mandar a alguien que entra a "/" segun su rol.
 * Sin rol no hay destino valido dentro de la app: va al login.
 * El gerente y el developer (ADR 0025) aterrizan en el Hub del primer programa
 * (ADR 0050); si no hay ninguno, en ajustes. El closer y el paid trafficker aterrizan en
 * **Mi espacio** (tickets 172 y 179): el closer ve su perfil y, por programa, sus
 * pendientes, deals, llamadas y students; el paid trafficker ve su sección Canales. El
 * primer programa se resuelve fuera (contra la base, segun el alcance del rol) y entra como
 * dato; para el closer y el paid trafficker ya no hace falta, pero se conserva la firma
 * porque el gerente y el developer sí lo usan.
 */
export function rutaInicial(sujeto: SujetoDeCapacidad, primerPrograma: string | null): string {
  if (!sujeto.rol) return "/login";
  const { rol } = sujeto;
  if (editaPiezas(rol)) return "/edicion";
  if (subeCrudos(rol)) return "/grabaciones";
  if (soloConsultaLoComercial(rol)) return primerPrograma ? rutaDePrograma(primerPrograma, "leads") : "/mi-espacio";
  // La entrada es la del ROL: «Opera como closer» suma pestañas, no cambia a dónde llega (ADR 0154).
  const porRol = { rol, operaComoCloser: false };
  if (trabajaLeads(porRol) && !esAdministrador(rol)) return "/mi-espacio";
  // El paid trafficker aterriza en Mi espacio (ticket 179): su sección Canales (pares sin
  // clasificar y conteo por canal) es ahora su punto de entrada, no `/ajustes/canales`.
  // Por capacidad, nunca por el literal del rol (ADR 0025).
  if (manejaPauta(rol) && !esAdministrador(rol)) return "/mi-espacio";
  // El customer success (ticket 145) aterriza en los Students de su primer programa visible:
  // es su pantalla de trabajo. Por capacidad —`marcaOnboarding` sin administrar, trabajar
  // leads ni manejar pauta—, nunca por el literal del rol (ADR 0025). Sin un programa visible
  // va a Mi espacio, que para ese rol muestra el mensaje de "pídele a gerencia que te agregue
  // a un programa" (A-04 del customer success): un destino dentro de la app, no el login.
  if (marcaOnboardingDelPrograma(rol)) {
    return primerPrograma ? rutaDePrograma(primerPrograma, "students") : "/mi-espacio";
  }
  // Media aterriza en su pagina (ADR 0107): ni el Hub ni Ajustes le abren.
  if (trabajaContenido(rol) && !esAdministrador(rol) && !manejaPauta(rol)) return "/media/inicio";
  return primerPrograma ? rutaDePrograma(primerPrograma, "hub") : "/ajustes";
}
