import { ErrorDeApp } from "@/lib/errors";

/**
 * Logica de roles pura — sin base de datos, sin next-auth.
 * Se testea aislada y la usan tanto el servidor como el proxy.
 */

export const ROLES = [
  "gerente",
  "closer",
  "developer",
  "paid_trafficker",
  "customer_success",
  "media",
  "editor",
  "audiovisual",
  "consulta",
] as const;
export type Rol = (typeof ROLES)[number];

/** Los roles que abren la operación por su rol (ticket 348); la capacidad la suma `abreOperacion` (ADR 0149). */
const ROLES_DE_OPERACION = ["gerente", "closer"] as const satisfies readonly Rol[];
const ROLES_DE_FICHA_DE_LEAD = [
  ...ROLES_DE_OPERACION,
  "customer_success",
] as const satisfies readonly Rol[];
export const ROLES_QUE_VEN_STUDENTS = [
  ...ROLES_DE_FICHA_DE_LEAD,
] as const satisfies readonly Rol[];

/**
 * Cómo se nombra cada rol en la interfaz y en los mensajes (ticket 177). UNA sola copia:
 * antes estaba duplicada en `user-menu.tsx` y `perfil-de-mi-espacio.tsx`, y el 403 de
 * `requireRole` mostraba el rol crudo ("gerente, paid_trafficker"). Es un `Record<Rol,
 * string>` a propósito: sumar un rol a `ROLES` obliga a nombrarlo aquí (el typecheck lo
 * exige) en vez de dejar que caiga en silencio. Módulo puro, sin base: lo pueden importar
 * los componentes cliente.
 */
export const ETIQUETA_ROL: Record<Rol, string> = {
  gerente: "Gerencia comercial",
  closer: "Closer",
  developer: "Desarrollo",
  paid_trafficker: "Paid Trafficker",
  customer_success: "Customer Success",
  media: "Media",
  editor: "Editor",
  audiovisual: "Audiovisual",
  consulta: "Consulta comercial",
};

/** La etiqueta de un rol para la interfaz y los mensajes de permiso. */
export function etiquetaDeRol(rol: Rol): string {
  return ETIQUETA_ROL[rol];
}

/** Error de autorizacion. Los route handlers lo traducen a 403. */
export class AuthorizationError extends ErrorDeApp {
  constructor(mensaje = "No tienes permiso para ver esto.") {
    super(mensaje, 403);
  }
}

/** Error de autenticacion. Los route handlers lo traducen a 401. */
export class AuthenticationError extends ErrorDeApp {
  constructor(mensaje = "Necesitas iniciar sesion.") {
    super(mensaje, 401);
  }
}

/**
 * `developer` es la unica excepcion a la disjuncion de roles (ADR 0025): tiene
 * acceso total y entra a toda ruta —exclusiva de gerente, exclusiva de closer o
 * compartida—. Vive aca, en el chequeo central, para no repetir "developer" en cada
 * `requireRole`/`paginaConRol`: quien decide por rol pasa por `puedeAcceder`.
 * `gerente` y `closer` siguen disjuntos entre si (ADR 0003).
 */
export function esAccesoTotal(rol: Rol | undefined | null): boolean {
  return rol === "developer";
}

/** Quien edita los videos (ADR 0164): recibe piezas, tiene su cola y entrega. Nunca `rol === "editor"` fuera de aquí. */
export function editaPiezas(rol: Rol | undefined | null): boolean {
  return rol === "editor";
}

/** Quien graba y pega la carpeta de sus grabaciones (ADR 0164). Nunca `rol === "audiovisual"` fuera de aquí. */
export function subeCrudos(rol: Rol | undefined | null): boolean {
  return rol === "audiovisual";
}

/**
 * El rol que solo abre su propia pantalla: ni leads, ni programas, ni manual, ni IA (ADR 0164). La pregunta todo lo que se
 * abriría por descarte («cualquier rol menos…»), aunque la persona conserve una marca o una membresía de su rol anterior.
 */
export function soloAbreSuPantalla(rol: Rol | undefined | null): boolean {
  return editaPiezas(rol) || subeCrudos(rol);
}

/**
 * El rol que solo consulta lo comercial (ADR 0167): Leads, Deals y Calls de todos los dueños, sin escribir y sin las demás
 * pantallas. Nunca `rol === "consulta"` fuera de aquí.
 */
export function soloConsultaLoComercial(rol: Rol | undefined | null): boolean {
  return rol === "consulta";
}

/**
 * **¿Esta cuenta solo lee?** (ADR 0167): por su rol o por la marca «Solo lectura» de `users`. Qué ve lo decide el rol; esto
 * solo quita la escritura, y la reja es `requireSession`. El developer no admite la marca (ADR 0025).
 */
export function esDeSoloLectura({ rol, soloLectura }: { rol: Rol | undefined | null; soloLectura: boolean }): boolean {
  return soloConsultaLoComercial(rol) || (soloLectura && admiteSoloLectura(rol));
}

/**
 * **¿Ve el documento de identidad de una persona?** Todo el que abre su ficha, menos quien solo consulta lo
 * comercial. Quien no lo ve tampoco lo busca: encontrar a alguien por su cédula ya la confirma.
 */
export function veCedula(rol: Rol | undefined | null): boolean {
  return !soloConsultaLoComercial(rol);
}

/**
 * **¿Abre los archivos y las notas de una persona, y los comprobantes de sus pagos?** Un RUT o un pantallazo
 * traen el documento que `veCedula` oculta: quien no ve lo uno no abre lo otro.
 */
export function abreArchivosDelLead(rol: Rol | undefined | null): boolean {
  return veCedula(rol);
}

/** Los roles donde la marca «Solo lectura» cambia algo: `consulta` ya lo es siempre y el developer no la admite. */
export function admiteSoloLectura(rol: Rol | undefined | null): boolean {
  return esRolValido(rol) && !esAccesoTotal(rol) && !soloConsultaLoComercial(rol);
}

/** Quien abre el manual de la app: explica cómo trabajar un lead, así que no es de quien solo abre su pantalla ni de quien solo consulta. */
export function leeManual(rol: Rol | undefined | null): boolean {
  return !soloAbreSuPantalla(rol) && !soloConsultaLoComercial(rol);
}

/** Quien puede conectar su IA y ver y desconectar sus conexiones. */
export function puedeConectarIa(rol: Rol | undefined | null): boolean {
  return esRolValido(rol) && !soloAbreSuPantalla(rol);
}

/** Quien puede emitir manualmente una clave personal, fuera del flujo de consentimiento. */
export function puedeCrearTokenPersonal(rol: Rol | undefined | null): boolean {
  return esAccesoTotal(rol);
}

/** Quien ve nombres de columnas y valores internos en la bitácora del CRM. */
export function veDetalleTecnico(rol: Rol | undefined | null): boolean {
  return esAccesoTotal(rol);
}

/**
 * Quien administra la app. Es OTRA pregunta que `esAccesoTotal`, aunque hoy el
 * developer responda que si a las dos: "pasa toda guarda" lo cumple solo el
 * developer, mientras que "administra" lo cumplen el gerente y el developer. Por eso
 * son dos funciones y no una (AGENTS.md, enmienda al ADR 0024). La usa la
 * salvaguarda del 015 para no dejar que el ultimo administrador se borre a si mismo.
 */
export function esAdministrador(rol: Rol | undefined | null): boolean {
  return rol === "gerente" || rol === "developer";
}

/**
 * Quien audita la comisión de TODOS los closers línea por línea (527): Hub › Dinero › Comisión por closer y la herramienta
 * `comision_por_linea` del MCP. Es OTRA pregunta que `esAdministrador`, aunque hoy respondan igual (gerente y
 * developer): el paid trafficker ve Dinero pero no el trabajo del equipo, y el closer ve solo la suya, en Mi espacio y en esa herramienta.
 */
export function auditaComision(rol: Rol | undefined | null): boolean {
  return esAdministrador(rol);
}

/** ADR 0133: Customer Success se decide aparte; hoy solo administración asigna pagos. */
export function asignaPagosDePasarela(rol: Rol | undefined | null): boolean { return esAdministrador(rol); }

/** Quien administra usuarios, incluso cuando su gestión está limitada por programa. */
export function administraUsuarios(rol: Rol | undefined | null): boolean {
  return esAccesoTotal(rol) || esAdministrador(rol);
}

/** Quien puede quedar limitado por filas de alcance (ADR 0094). */
export function tieneAlcanceConfigurable(rol: Rol | undefined | null): boolean {
  return rol === "gerente" || rol === "paid_trafficker" || rol === "media" || soloConsultaLoComercial(rol);
}

/**
 * Quien administra decisiones globales. Un alcance explícito conserva la administración
 * dentro de sus programas, pero cierra Ajustes y cualquier otro dato transversal.
 */
export function administraGlobal({
  rol,
  alcanceLimitado,
}: {
  rol: Rol | undefined | null;
  alcanceLimitado: boolean;
}): boolean {
  return esAccesoTotal(rol) || (esAdministrador(rol) && !alcanceLimitado);
}

/** Quien administra la configuración global de pauta (Canales y Meta, ADR 0094). */
export function manejaPautaGlobal({
  rol,
  alcanceLimitado,
}: {
  rol: Rol | undefined | null;
  alcanceLimitado: boolean;
}): boolean {
  return esAccesoTotal(rol) || ((esAdministrador(rol) || manejaPauta(rol)) && !alcanceLimitado);
}

/** El dueño de la membresía o quien administra puede cambiarla (ADR 0074). */
export function puedeTocarMembresia(
  rol: Rol | null | undefined,
  actorId: string,
  duenoId: string,
): boolean {
  return esAdministrador(rol) || actorId === duenoId;
}

/**
 * Quien trabaja leads: tiene `closerId` propio, membresias de programa, puede ser
 * responsable de una persona y registrar llamadas y abonos.
 *
 * Es la TERCERA pregunta de esta familia, distinta de las otras dos. Desde el ticket
 * 236 / ADR 0084, un usuario puede sumar esta capacidad con `operaComoCloser` sin
 * perder ni cambiar los permisos de su rol. El developer responde `true` por acceso
 * total, y su excepcion sigue viviendo en UN solo lugar por pregunta (ADR 0025).
 *
 * Nacio de un hallazgo del recorrido del 18-sep: `/ajustes/usuarios` preguntaba
 * `rol === "closer"` a mano para mostrar el campo `closer_id` y las membresias, asi
 * que **a un developer no se le podian cargar desde la app** y `/mi-dia` lo rechazaba
 * sin salida dentro del producto. Es el criterio del ticket 028, que da por hecho que
 * esta pantalla ya lo permite.
 */
export interface SujetoDeCapacidad {
  rol: Rol | null | undefined;
  operaComoCloser: boolean;
}

/** Media nunca (ADR 0107 punto 4), ni quien solo abre su pantalla o solo consulta: aunque `operaComoCloser` llegue en true, no trabajan leads. */
function admiteOperarComoCloser(rol: Rol | null | undefined): boolean {
  return rol != null && rol !== "media" && !soloAbreSuPantalla(rol) && !soloConsultaLoComercial(rol);
}

/** Ticket 236 / ADR 0084: la capacidad puede ampliarse por usuario sin cambiar su rol. */
export function trabajaLeads(sujeto: SujetoDeCapacidad): boolean {
  const { rol, operaComoCloser } = sujeto;
  return rol === "closer" || esAccesoTotal(rol) || (operaComoCloser && admiteOperarComoCloser(rol));
}

/**
 * **¿Este usuario trabaja leads en ESTE programa?** (ADR 0148, enmienda el 0084 punto 4). LA regla,
 * pura: quien `trabajaLeads` y además (a) es el developer (ADR 0025 punto 5); (b) administra
 * (`esAdministrador`: el gerente con `operaComoCloser`) y el programa está en su alcance (ADR 0094),
 * donde la membresía NO cuenta: manda el alcance aunque la tenga; o (c) no administra y tiene
 * membresía activa en el programa. La membresía sigue significando "está en la rotación del
 * equipo de ese programa" (Calendly, setter por defecto, captación): eso NO pasa por aquí.
 *
 * `alcance` son las filas explícitas del usuario, el mismo contrato de `programasDelAlcance`
 * (`lib/auth/alcance.ts`): un Set vacío significa sin límite. Quien lee la base es
 * `duenosPosibles` (`lib/deals/duenos.ts`); aquí solo se decide.
 */
export function trabajaLeadsEnPrograma(
  sujeto: SujetoDeCapacidad,
  programa: { programId: string; membresiaActiva: boolean; alcance: ReadonlySet<string> },
): boolean {
  if (!trabajaLeads(sujeto)) return false;
  if (esAccesoTotal(sujeto.rol)) return true;
  // Para un administrador manda el alcance, también si tiene membresía: una membresía heredada
  // fuera de su alcance lo haría dueño de deals de un programa que `programasVisibles` no le muestra.
  if (esAdministrador(sujeto.rol)) return programa.alcance.size === 0 || programa.alcance.has(programa.programId);
  return programa.membresiaActiva;
}

/**
 * La capacidad solo se configura donde agrega algo: fuera de closer y developer (ADR 0084), y en un rol que la admita.
 */
export function puedeConfigurarOperaComoCloser(rol: Rol | null | undefined): boolean {
  return admiteOperarComoCloser(rol) && !trabajaLeads({ rol, operaComoCloser: false });
}

/**
 * Unica fuente de verdad de "puede o no puede".
 * No hay herencia entre gerente y closer: gerente no es "closer + extras", son
 * conjuntos distintos. Si un endpoint es de gerente, un closer NO entra, punto.
 * La sola excepcion es `developer`, que pasa siempre (ADR 0025, `esAccesoTotal`).
 */
export function puedeAcceder(rol: Rol | undefined | null, permitidos: readonly Rol[]): boolean {
  if (!rol) return false;
  if (esAccesoTotal(rol)) return true;
  return permitidos.includes(rol);
}

export function puedeVerOperacion(rol: Rol | undefined | null): boolean {
  return puedeAcceder(rol, ROLES_DE_OPERACION);
}

/**
 * **¿Abre las pantallas y acciones de trabajar leads?** (ADR 0149): Inbox, Leads, Deals, Calls,
 * Recursos y sus adaptadores MCP. Entra quien las abre por su rol (`puedeVerOperacion`: gerente,
 * closer y developer) o quien trabaja leads por la capacidad «Opera como closer» en cualquier rol
 * que la admita (`trabajaLeads`; media nunca, ADR 0107). La capacidad SUMA la operación sin quitar
 * nada del rol. No decide el programa: quien entra solo por la capacidad necesita además trabajar
 * leads en ESE programa (`trabajaLeadsEnPrograma`, leído en `lib/auth/operacion.ts`), y lo que ve
 * adentro sigue el alcance de quien no administra (sus deals, ADR 0075).
 */
export function abreOperacion(sujeto: SujetoDeCapacidad): boolean {
  return puedeVerOperacion(sujeto.rol) || trabajaLeads(sujeto);
}

/**
 * **¿Lee Leads, Deals y Calls?** (ADR 0167): quien abre la operación y quien solo consulta lo comercial. Es solo para
 * LEER esas tres pantallas y sus adaptadores: Inbox, Recursos y toda escritura siguen en `abreOperacion`.
 */
export function leeOperacion(sujeto: SujetoDeCapacidad): boolean {
  return abreOperacion(sujeto) || soloConsultaLoComercial(sujeto.rol);
}

/** Quien ve los deals y las llamadas de todos los dueños: quien administra y quien solo consulta lo comercial. */
export function veTodosLosDuenos(rol: Rol | undefined | null): boolean {
  return esAdministrador(rol) || soloConsultaLoComercial(rol);
}

export function puedeVerFichaDeLead(rol: Rol | undefined | null): boolean {
  return puedeAcceder(rol, ROLES_DE_FICHA_DE_LEAD);
}

/**
 * **¿Abre la ficha del lead?** (ADR 0149): quien lee la operación (`leeOperacion`) o quien la ve por su rol (`puedeVerFichaDeLead`: el customer success, en su vista
 * básica). Es también la puerta de la lista Leads y de `buscar_leads`. Qué ve adentro lo decide `veSoloLoBasicoDelLead`; en qué programa, `programaDeFichaDeLead`.
 */
export function abreFichaDeLead(sujeto: SujetoDeCapacidad): boolean {
  return leeOperacion(sujeto) || puedeVerFichaDeLead(sujeto.rol);
}

/** Quien abre Students y, por tanto, ve su cartera vencida. */
export function veStudents(rol: Rol | undefined | null): boolean {
  return puedeAcceder(rol, ROLES_QUE_VEN_STUDENTS);
}

/**
 * Quien maneja la pauta: ve y configura los Canales y lo de tráfico pagado de sus
 * programas (ADR 0052). Es la CUARTA pregunta de esta familia, distinta de las otras
 * tres: no administra la app (`esAdministrador` responde `false`) y no trabaja leads
 * (`trabajaLeads` responde `false`), porque un paid trafficker no registra llamadas ni
 * abonos ni es dueño de un deal. La cumplen el paid trafficker, el gerente y el
 * developer; el developer responde `true` por ser la excepción de acceso total (ADR
 * 0025), y por eso su excepción sigue viviendo en UN solo lugar por pregunta y nunca
 * escrita a mano. Nunca se compara `rol === "paid_trafficker"` fuera de aquí: la ruta
 * que alguien agregue el mes que viene se olvidaría del gerente y del developer.
 */
export function manejaPauta(rol: Rol | undefined | null): boolean {
  return rol === "paid_trafficker" || rol === "gerente" || rol === "developer";
}

/**
 * Quien ve el trabajo del equipo comercial en el Dashboard: el comparativo entre closers, la
 * comisión, los abiertos por owner, el filtro de closer y las listas de deals, llamadas y abonos
 * detrás de cada cifra. Es la QUINTA pregunta: la cumplen quien administra y quien trabaja leads
 * (gerente, closer y developer). El paid trafficker entra al Dashboard (ADR 0052 enmendado el
 * 29-sep, ticket 102) y ve las cifras, pero no el trabajo de cada closer ni un deal suelto.
 */
export function veEquipoComercial(rol: Rol | undefined | null): boolean {
  return esAdministrador(rol) || trabajaLeads({ rol, operaComoCloser: false });
}

/**
 * Quien ve el TABLERO de un programa: el Dashboard, su lista detras de cada cifra y las
 * Metas (ticket 224, ADR 0082, enmienda del ADR 0048). La cumplen el gerente, el developer
 * y el paid trafficker —que ya entra al Dashboard por `manejaPauta` (ADR 0052, ticket 102)—;
 * el closer y el customer success no.
 *
 * Es su propia pregunta, distinta de `veEquipoComercial` (que es QUE ve dentro del tablero:
 * el trabajo de los closers): un closer `veEquipoComercial` pero ya NO ve el tablero, y un
 * paid trafficker ve el tablero pero no el equipo comercial. El developer la cumple por ser
 * la excepcion de acceso total (`esAccesoTotal`, ADR 0025): su excepcion sigue viviendo en UN
 * solo lugar y nunca escrita a mano. Nunca se compara `rol === "..."` fuera de aqui.
 */
export function veTableroDelPrograma(rol: Rol | undefined | null): boolean {
  return manejaPauta(rol);
}

/** Quien puede identificar el lead detrás de una cifra de Pauta (ticket 350). */
export function veLeadsDePauta(rol: Rol | undefined | null): boolean {
  return veTableroDelPrograma(rol);
}

/**
 * Quien puede leer los datos con SQL de solo lectura por el MCP (`consultar_datos`, ADR 0135): quien conecta su IA. Qué filas y
 * columnas ve cada uno lo impone la base con `capacidadesDeLectura` (`lib/auth/lectura.ts`).
 */
export function puedeConsultarDatos(rol: Rol | undefined | null): boolean {
  return puedeConectarIa(rol);
}

/**
 * Quien CONFIGURA un programa: la ficha del programa (`/p/<programa>/programa`), con cohortes,
 * destinos, Calendly, fuentes, comision y equipo (ticket 224, ADR 0082). Es exactamente quien
 * administra la app (`esAdministrador`: gerente y developer); el closer, que antes la LEIA,
 * ya no entra. Es su propia funcion y no `esAdministrador` a secas en los llamadores para que
 * la pregunta tenga nombre y un solo lugar donde cambiarla (ADR 0025).
 */
export function configuraPrograma(rol: Rol | undefined | null): boolean {
  return esAdministrador(rol);
}

/**
 * Quien LEE la ficha de un programa: quien lo configura y quien maneja pauta. El paid
 * trafficker entra para consultar General y Ventas, aunque solo configura sus objetivos
 * de pauta (ticket 266, enmienda del 15-oct al ADR 0082).
 */
export function leePrograma(rol: Rol | undefined | null): boolean {
  return configuraPrograma(rol) || manejaPauta(rol);
}

/**
 * Quien edita un objetivo: quien administra puede editar cualquiera; quien maneja pauta,
 * solo una metrica declarada como de pauta. Recibe el dato ya resuelto para mantener este
 * modulo puro y apto para clientes.
 */
export function editaObjetivo(rol: Rol | undefined | null, dePauta: boolean): boolean {
  return esAdministrador(rol) || (manejaPauta(rol) && dePauta);
}

/**
 * Quien marca y desmarca el onboarding de un estudiante (ticket 145). Es la SEXTA
 * pregunta de esta familia, para el rol `customer_success`: ve los Students de sus
 * programas y su UNICA acción es el onboarding. La cumplen el customer success, el
 * closer, el gerente y el developer.
 *
 * No se confunde con `trabajaLeads`: un customer success no registra llamadas ni
 * abonos ni es dueño de un deal, así que `trabajaLeads` responde `false` y `esAdministrador`
 * también. El closer y el gerente la cumplen porque ya marcaban el onboarding desde la
 * ficha del deal (`puedeTrabajarDeal`), y el developer por ser la excepción de acceso
 * total (ADR 0025): su excepción sigue viviendo en UN solo lugar por pregunta y nunca
 * escrita a mano. Nunca se compara `rol === "customer_success"` fuera de aquí.
 */
export function marcaOnboarding(rol: Rol | undefined | null): boolean {
  return rol === "customer_success" || trabajaLeads({ rol, operaComoCloser: false }) || esAdministrador(rol);
}

/**
* **¿Su ROL marca el onboarding de todo student del programa, no solo de sus deals?** (ADR 0149).
 * Es la rama del customer success expresada por capacidades: marca onboarding sin administrar y sin
 * que su rol trabaje leads. Se pregunta con la capacidad apagada a propósito: «Opera como closer»
 * suma la operación de closer, nunca le quita al customer success el onboarding de los students de
 * otros dueños (`puedeMarcarOnboarding`). El developer y el gerente marcan por administrar; el closer,
 * solo en sus deals.
 */
export function marcaOnboardingDelPrograma(rol: Rol | undefined | null): boolean {
  return marcaOnboarding(rol) && !esAdministrador(rol) && !trabajaLeads({ rol, operaComoCloser: false });
}

/**
 * Quien puede escribir en una persona (su cédula, sus notas y archivos): quien administra (gerente y developer), quien
 * trabaja un deal del lead (el closer dueño, o quien opera como closer) y quien marca el onboarding de
 * todo el programa (el customer success, aunque además opere como closer, ADR 0149) con membresía activa.
 * Recibe los hechos ya resueltos para seguir puro: `puedeTrabajarDeal` vive en `lib/deals/permiso.ts` y
 * la membresía la lee el llamador. Nunca `rol === "..."` a mano.
 */
export function escribeEnLaPersona(
  sujeto: SujetoDeCapacidad,
  hechos: { trabajaUnDealDelLead: boolean; membresiaActiva: boolean },
): boolean {
  if (esAdministrador(sujeto.rol)) return true;
  if (hechos.trabajaUnDealDelLead) return true;
  return marcaOnboardingDelPrograma(sujeto.rol) && hechos.membresiaActiva;
}

/**
 * Quien puede corregir la IDENTIDAD de una persona (nombre, correo, teléfono y cédula a la vez, ticket 546): quien
 * administra, o quien trabaja un deal vigente del lead (`puedeTrabajarDeal`: trabaja leads y es su dueño). Es más
 * estrecha que `escribeEnLaPersona`: el customer success escribe notas y la cédula de sus students, pero no cambia con
 * quién se habla. `trabajaUnDealDelLead` lo resuelve el llamador, como en `escribeEnLaPersona`.
 */
export function corrigeLaPersona(sujeto: SujetoDeCapacidad, hechos: { trabajaUnDealDelLead: boolean }): boolean {
  return esAdministrador(sujeto.rol) || hechos.trabajaUnDealDelLead;
}

/** A nivel de lista (sin una persona concreta), si el rol puede llegar a corregir alguna: la puerta de la acción del MCP. */
export function puedeCorregirPersonas(sujeto: SujetoDeCapacidad): boolean {
  return esAdministrador(sujeto.rol) || trabajaLeads(sujeto);
}

/** Recibe por WhatsApp los avisos de estudiantes nuevos de sus membresias activas. */
export function recibeAvisosDeEstudianteNuevo(rol: Rol | undefined | null): boolean {
  return rol === "customer_success";
}

/**
 * Quien ve únicamente los datos básicos de la ficha del lead: persona, contactos, envíos y
 * cuántas llamadas tuvo cada deal, sin abrir el deal ni el detalle de sus citas. Es la rama de
 * customer success expresada por capacidades: marca onboarding, pero no administra, no trabaja
 * leads ni maneja pauta. Así el literal del rol sigue encerrado en este módulo (ADR 0025).
 */
export function veSoloLoBasicoDelLead(sujeto: SujetoDeCapacidad): boolean {
  return marcaOnboarding(sujeto.rol) && !esAdministrador(sujeto.rol) && !trabajaLeads(sujeto) && !manejaPauta(sujeto.rol);
}

/**
 * Quién puede ser MIEMBRO de un programa (`miembros_programa`): quien trabaja leads (closer y
 * developer) y el customer success (ticket 145), que ve los Students de los programas donde
 * tiene membresía. Es una pregunta de CONFIGURACIÓN —quién admite una membresía en
 * `/ajustes/usuarios`—, distinta de `trabajaLeads` (ser dueño de un deal, registrar, vincular
 * Calendly), que el customer success NO cumple. Por eso es su propia función y no se mezcla con
 * `trabajaLeads`. El developer la cumple por `trabajaLeads`; el gerente no (administra, no
 * pertenece a un programa, ADR 0003), salvo que opere como closer (ticket 236, ADR 0084): sin
 * membresía no podría ser dueño de un deal. Nunca `rol === "..."` a mano fuera de aquí (ADR 0025).
 */
export function puedeSerMiembro(sujeto: SujetoDeCapacidad): boolean {
  return trabajaLeads(sujeto) || sujeto.rol === "customer_success";
}

/**
 * Quien trabaja el contenido: la vista de media, el banco, las piezas y los insights (ADR 0107).
 * La cumplen media, el gerente y el developer (por `esAccesoTotal`, nunca escrito a mano). Es
 * una pregunta propia: media NO cumple `trabajaLeads`, `manejaPauta`, `veEquipoComercial` ni
 * `esAdministrador`. Nunca `rol === "media"` fuera de aqui.
 */
export function trabajaContenido(rol: Rol | undefined | null): boolean {
  return rol === "media" || rol === "gerente" || esAccesoTotal(rol);
}

export function esRolValido(valor: unknown): valor is Rol {
  return typeof valor === "string" && (ROLES as readonly string[]).includes(valor);
}
