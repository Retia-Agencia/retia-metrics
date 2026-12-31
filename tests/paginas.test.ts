import { beforeEach, describe, expect, it, vi } from "vitest";
import { hoyEnBogota } from "@/lib/format";
import { renderToStaticMarkup } from "react-dom/server";
import { enlaceConVueltaAFragmento } from "@/lib/navegacion/volver";
import { COLUMNAS_CSV_CITAS_PAUTA } from "@/lib/pauta/csv-citas";

function textoDelArbol(nodo: unknown): string {
  if (typeof nodo === "string" || typeof nodo === "number") return String(nodo);
  if (Array.isArray(nodo)) return nodo.map(textoDelArbol).join(" ");
  if (typeof nodo !== "object" || nodo === null) return "";
  return textoDelArbol((nodo as { props?: { children?: unknown } }).props?.children);
}

/** Busca en el árbol que devuelve la página el primer elemento cuyo tipo se llama así. */
function buscarElemento(nodo: unknown, nombre: string): { props: Record<string, unknown> } | null {
  if (Array.isArray(nodo)) {
    for (const hijo of nodo) {
      const hallado = buscarElemento(hijo, nombre);
      if (hallado) return hallado;
    }
    return null;
  }
  if (typeof nodo !== "object" || nodo === null || !("props" in nodo)) return null;
  const elemento = nodo as { type?: { name?: string }; props: Record<string, unknown> };
  if (elemento.type?.name === nombre) return elemento;
  for (const valor of Object.values(elemento.props)) {
    const hallado = buscarElemento(valor, nombre);
    if (hallado) return hallado;
  }
  return null;
}

/**
 * B-10: los route handlers ya tenian cobertura de permisos, pero ninguna PAGINA la
 * tenia, y `paginaConRol` es lo unico que protege las rutas de administracion.
 *
 * Desde ADR 0009 (15 sep 2026), el dashboard de programa dejo de ser exclusivo de
 * gerente: un closer tambien ve ahi caja, pauta y el comparativo entre closers
 * ("todos ven todo"). Lo que sigue siendo exclusivo de gerente es la administracion
 * del sistema: `/ajustes` y `/ajustes/usuarios`.
 *
 * El dashboard vive en una ruta dinamica `/p/[programa]/dashboard` (ADR 0012): un solo
 * componente sirve a todos los programas, que salen de la base. La guarda corre
 * antes de mirar el slug, asi que sin sesion redirige a login sin filtrar que
 * slugs existen; un slug inexistente o inactivo, ya con sesion, es 404.
 *
 * Se invoca el componente de pagina real. Si alguien afloja una guarda, esto falla.
 */

const auth = vi.fn();
vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/oauth/conexiones", () => ({ listarConexionesOauth: async () => [] }));

/**
 * La cookie de vista (ticket 028) la lee `rolDeVista` via `next/headers`, que fuera de
 * un request real lanza. Se mockea con un store controlable: `ponerVista` fija el
 * valor de la cookie para un test; por defecto no hay cookie (vista `todo`).
 */
let cookieDeVista: string | undefined;
function ponerVista(v: string | undefined) {
  cookieDeVista = v;
}
vi.mock("next/headers", () => ({
  headers: async () => ({ get: () => null }),
  cookies: async () => ({
    get: (nombre: string) =>
      nombre === "vista" && cookieDeVista !== undefined
        ? { name: nombre, value: cookieDeVista }
        : undefined,
  }),
}));

// `after` solo existe dentro de una solicitud de Next: el Hub de Pauta lo usa para refrescar el día en curso de Meta.
vi.mock("next/server", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/server")>(),
  after: vi.fn(),
}));

const redirect = vi.fn();
const permanentRedirect = vi.fn();
const notFound = vi.fn();
// `useRouter` lo pide el campo de cédula de la ficha del lead (ticket 517), un componente cliente.
vi.mock("next/navigation", () => ({
  redirect,
  permanentRedirect,
  notFound,
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}));

// La pagina dinamica de programa lee la base; en los tests no hay base, asi que se
// mockea la query.
const programasActivos = vi.fn();
const programasGestionablesPorUsuario = vi.fn();
vi.mock("@/lib/queries/programas", () => ({
  programasActivos,
  programasGestionablesPorUsuario,
}));

// El dashboard de programa y el layout resuelven el programa y el selector contra la
// funcion de alcance (ADR 0048, ticket 094), no contra `programasActivos`. Se mockea
// para poder simular "este programa esta / no esta dentro del alcance de la sesion".
const programaVisiblePorSlug = vi.fn();
const programaDeLaFichaPorSlug = vi.fn();
const programasInactivosParaAdministrar = vi.fn();
const programasVisibles = vi.fn();
const idsDeProgramasVisibles = vi.fn();
vi.mock("@/lib/auth/alcance", () => ({
  programaVisiblePorSlug,
  programaDeLaFichaPorSlug,
  programasInactivosParaAdministrar,
  programasVisibles,
  idsDeProgramasVisibles,
  programaEnAlcance: async () => true,
}));

// Quien entra solo por «Opera como closer» pide su membresía en el programa (ADR 0149,
// `operaEnPrograma`); sin base, se simula la respuesta. Lo demás de dueños sigue real.
const esDuenoPosible = vi.fn();
vi.mock("@/lib/deals/duenos", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/deals/duenos")>()),
  esDuenoPosible,
}));

// La ficha del lead (ticket 073) lee la base; sin
// base en los tests se mockean las queries para que las guardas y el 404 sean lo unico
// bajo prueba.
vi.mock("@/lib/queries/abonos-del-lead", () => ({ abonosDelLead: async () => [] }));
vi.mock("@/lib/queries/anexos-del-lead", () => ({ anexosDelLead: async () => [] }));

const fichaDeLead = vi.fn();
vi.mock("@/lib/queries/ficha-lead", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queries/ficha-lead")>()),
  fichaDeLead,
}));
const otrosProgramasDelCorreo = vi.fn();
vi.mock("@/lib/queries/otros-programas-del-correo", () => ({ otrosProgramasDelCorreo }));

// La pagina de recursos (ticket 023) lee la base; sin base en los tests se mockean
// las lecturas para que las guardas sean lo unico bajo prueba.
const recursosVigentes = vi.fn();
const enlacesDePagoVigentes = vi.fn();
const historialesDeRecursos = vi.fn();
vi.mock("@/lib/queries/recursos", () => ({
  recursosVigentes,
  enlacesDePagoVigentes,
  historialesDeRecursos,
}));

// El dashboard (ticket 005) arma su vista con `armarVistaDelDashboard`; sin base en
// los tests se mockea para poder mirar CON QUE lo llama cada rol.
const armarVistaDelDashboard = vi.fn();
// El Hub resuelve primero el contexto barato (cabecera) y arma las cifras dentro de su <Suspense>; el
// mock del contexto pide la misma vista para que estos tests sigan viendo CON QUE se arma cada rol.
const resolverContextoDeVista = vi.fn(async (entrada: unknown) => {
  const vista = await armarVistaDelDashboard(entrada);
  return { ...vista, closers: async () => vista.closers };
});
vi.mock("@/lib/queries/vista-dashboard", () => ({ armarVistaDelDashboard, resolverContextoDeVista, cohorteDeLaPauta: (c: { filtroDeCohorte: { cohorteId: string | null } }) => c.filtroDeCohorte.cohorteId }));
const filaPorCloser = (clave: string, closerId: string | null, deals: number) => ({
  clave, closerId, agendas: 0, llamadasConShow: 0, cierres: 0, cupos: 0, vendidoUsd: 0, deals, caja: [],
  estadosDeCitas: { porVenir: 0, sinResultado: 0, show: 0, noShow: 0, otro: 0 },
});
const embudoPorCloser = vi.fn(async () => [filaPorCloser("u-9", "Closer A", 3), filaPorCloser("historico:", null, 2)]);
vi.mock("@/lib/queries/dashboard", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/dashboard")>(),
  dineroDelRango: vi.fn(async () => ({ vendido: 0, recaudado: 0, porCobrar: 0, sobrepago: 0, ventas: 0, sinSaldoCalculable: 0, sinValorVendido: 0 })),
  cajaPorOrigen: vi.fn(async () => [{ moneda: "USD", total: 0, deVentasDelPeriodo: 0, completanVentasAnteriores: 0 }]),
  embudoPorCloser,
}));
vi.mock("@/lib/queries/tipo-de-cita", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/tipo-de-cita")>(),
  citasPorTipoDelRango: vi.fn(async () => ({ primera: 0, setting: 0, reagenda: 0, seguimiento: 0, sin_definir: 0 })),
}));
vi.mock("@/lib/queries/tasa-show-por-cita", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/tasa-show-por-cita")>(),
  showPorCitaDelRango: vi.fn(async () => ({ citasDelDia: 0, citasQueYaDebianOcurrir: 0, realizadas: 0, sinMarcar: 0, porcentaje: null })),
  resultadoDeCitasPorDia: vi.fn(async () => [{
    dia: "2026-09-15", realizadas: 1, noAsistio: 1, sinResultado: 1, porVenir: 0, canceladas: 1, reagendadas: 0, citasQueYaDebianOcurrir: 3,
  }]),
  agendasCreadasPorDia: vi.fn(async () => new Map([["2026-09-15", 2]])),
}));
// Gráficas lee los deals del periodo por canal y por etapa, y las opciones del filtro de canal: aquí sin base.
vi.mock("@/lib/queries/hechos/deal", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/hechos/deal")>(),
  agrupar: vi.fn(async (_db: unknown, { agruparPor }: { agruparPor: readonly string[] }) => agruparPor.includes("canal")
    ? [{ dia: "2026-09-15", canal: "Instagram", deals: 2 }]
    : [{ etapa: "agendado", deals: 2 }]),
}));
vi.mock("@/lib/queries/resolver-filtros", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/resolver-filtros")>(),
  opcionesDeCanalDelHub: vi.fn(async () => []),
}));
vi.mock("@/lib/queries/embudo-comercial", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/embudo-comercial")>(),
  cargarEmbudoComercial: vi.fn(async () => []),
}));
// Las páginas del Hub arrancan la carga de su cuerpo sin esperarla (`CuerpoDelHub` la espera dentro de su <Suspense>). Aquí la
// carga arranca al esperarla, no al llamar la página: así cada prueba ve las lecturas del cuerpo solo cuando ejecuta el cuerpo
// (`renderizar`), como cuando eran del render. Pauta lee la base por sus lecturas propias: aquí solo importa con qué props se
// arma su sección, así que se entrega sin ellas.
vi.mock("@/lib/hub-programa/cargar-datos-de-pauta", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/hub-programa/cargar-datos-de-pauta")>();
  return {
    ...real,
    cargarDatosDeLaPantallaDelHub: (...args: Parameters<typeof real.cargarDatosDeLaPantallaDelHub>) => {
      let carga: ReturnType<typeof real.cargarDatosDeLaPantallaDelHub> | undefined;
      const cargar = () => carga ??= args[1].seccion === "pauta"
        ? Promise.resolve({ seccion: "pauta", vista: "resultados" } as never)
        : real.cargarDatosDeLaPantallaDelHub(...args);
      return {
        then: (alExito: never, alFallo: never) => cargar().then(alExito, alFallo),
        catch: () => Promise.resolve(undefined),
      };
    },
  };
});
const cargarDatosDelHubDeTodos = vi.fn(async () => ({}));
const contextosDelHubDeTodos = vi.fn(async (_db: unknown, entrada: { programas: { id: string }[] }) => ({
  elegido: entrada.programas[0]!,
  ventanaRitmo: 10,
  bases: entrada.programas.map((programa) => ({ programa, contexto: { periodo: {} } })),
}));
vi.mock("@/lib/hub-todos/cargar-datos", () => ({ cargarDatosDelHubDeTodos, contextosDelHubDeTodos }));
vi.mock("@/lib/hub-todos/filtros", () => ({
  COHORTE_ACTIVA: "activa",
  cohortesEnFrase: () => "",
  filtrosDeTodos: vi.fn(async (_db: unknown, programas: { id: string }[]) => ({
    cohortes: [], opcionesDeCohorte: [], opcionesDeSku: [],
    cohortePorPrograma: new Map(programas.map((programa) => [programa.id, "todas"])), incluidos: programas, excluidos: [],
  })),
}));
vi.mock("@/lib/queries/origen", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/origen")>(),
  origenDelPrograma: vi.fn(async () => ({})),
}));
const detallesDelDashboard = vi.fn(async () => ({}));
const detalleDeCifra = vi.fn(async () => ({
  resumen: { programId: "p-1", disponible: true, subtotal: { cantidad: 0, caja: [] }, grupos: [] },
  desgloses: { porCloser: [], porEtapa: [], porAntiguedad: [] },
  href: "/p/programa-a/hub/lista?metrica=agendas_creadas",
}));
const vistaDeLista = vi.fn();
const detallesDeOperacion = vi.fn(async () => ({ comparativo: {}, embudo: {}, semanas: [], proximas: [] }));
vi.mock("@/lib/queries/vista-metrica", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/vista-metrica")>(),
  detalleDeCifra,
  detallesDelDashboard,
  detallesDeOperacion,
  vistaDeLista,
}));
// Los cargadores del 447 reciben `db`, pero estas pruebas de página conservan el contrato
// observable anterior de la consulta de dominio (una entrada, sin materializar el Proxy de db).
vi.mock("@/lib/hub-programa/lista/cargar-datos", () => ({
  cargarDatosDeListaDelPrograma: async (_db: unknown, entrada: unknown) => vistaDeLista(entrada),
}));
// Dinero (419 E-3): la página lee las cinco filas de evidencia de sus listas; aquí no hay base.
// 419 E-3 Hoy y Dinero: las cinco filas de evidencia también salen de esta lectura simulada.
const listaDeMetrica = vi.fn(async (...args: unknown[]) => {
  void args;
  return [{ filas: [] }];
});
vi.mock("@/lib/queries/metricas-con-filas", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/metricas-con-filas")>(),
  listaDeMetrica,
}));
vi.mock("@/lib/hub-todos/lista/cargar-datos", () => ({
  cargarDatosDeListaDelHub: async (_db: unknown, entrada: {
    programas: { id: string }[];
    metrica: string;
    periodo: { a: unknown };
    hoy: string;
    moneda?: string;
    pagina: number;
  }) => listaDeMetrica(
    entrada.metrica,
    { programId: entrada.programas.map((programa) => programa.id), rango: entrada.periodo.a, hoy: entrada.hoy, moneda: entrada.moneda },
    entrada.pagina,
  ),
}));
const leerSeriesDeDinero = vi.fn(async () => {
  const porDia = new Map([["2026-09-15", 2]]);
  return {
    a: { cuposPorDia: porDia, usdPorDia: porDia, vendidoPorDia: porDia, ventasConAbonoPorDia: porDia, cajaPorMoneda: new Map([["USD", porDia]]) },
    b: null, meta: { cupos: 10, usd: null, etiqueta: "Meta de septiembre" }, monedas: ["USD"],
  };
});
const leerRitmoEsperado = vi.fn(async () => ({ cupos: { porDia: null, razon: "sin_meta" }, usd: { porDia: null, razon: "sin_meta" } }));
vi.mock("@/lib/queries/series-dinero", () => ({ leerSeriesDeDinero, leerRitmoEsperado }));
// Comisión por closer (527): Dinero la carga solo para quien la audita; aquí sin base, sin líneas.
const comisionesPorCloser = vi.fn(async () => []);
vi.mock("@/lib/queries/comision", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/comision")>(),
  comisionesPorCloser,
}));
// Pauta (355): la tabla única lee la base por `cargarRoasDePauta`; aquí solo importa que la página pase.
const VISTA_ROAS_VACIA = {
  envios: [],
  total: { nivel: "total", id: null, nombre: "Total Paid", padreId: null, registros: 0, agendas: 0, shows: 0,
    noShows: 0, ventas: 0, ventasCompletas: 0, ventasParciales: 0, ventasEnLlamada: 0, ventasDespues: 0,
    ventasSinLlamada: 0, valorVendidoUsd: 0, sinValorVendido: 0, gastoUsd: 0, roas: { valor: null, base: 0, faltan: 0, motivo: null }, desdeDias: null, hastaDias: null },
  propositos: [], campanas: [], conjuntos: [], anuncios: [], anunciosSinIdentificar: [], canales: [],
  sinAnuncio: { nivel: "sin_anuncio", id: null, nombre: "Sin campaña de Meta", padreId: null, registros: 0, agendas: 0,
    shows: 0, noShows: 0, ventas: 0, ventasCompletas: 0, ventasParciales: 0, ventasEnLlamada: 0,
    ventasDespues: 0, ventasSinLlamada: 0, valorVendidoUsd: 0, sinValorVendido: 0, gastoUsd: 0, roas: { valor: null, base: 0, faltan: 0, motivo: null },
    desdeDias: null, hastaDias: null },
  cobertura: { anuncio: 0, soloCampanaOConjunto: 0, sinCampana: 0 },
  reconciliacion: { ventasDelPeriodoPorFecha: 0, atribuidasPorCohorteEnPeriodo: 0, sinEnvioDePautaODeOtroPeriodo: 0, deLaCohorteVendidasDespuesDelPeriodo: 0 },
  agendasPendientes: 0, citasSinMarcar: 0,
  ventanaCierreDias: null, ventasParaMadurez: 0, trmEtiqueta: null, diasSinTrm: [],
  coberturaGasto: { primerDia: null, ultimoDia: null, diasSinFila: [] }, rango: { desde: "2026-09-01", hasta: "2026-09-30" },
};
const cargarRoasDePauta = vi.fn(async () => VISTA_ROAS_VACIA);
vi.mock("@/lib/queries/roas-de-pauta", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/roas-de-pauta")>(),
  cargarRoasDePauta,
}));
// «Ver solo» (420) lee las opciones del selector: aquí sin base, ninguna opción.
vi.mock("@/lib/pauta/opciones-de-corte", () => ({ opcionesDeCorteDePauta: vi.fn(async () => []) }));
vi.mock("@/lib/queries/filtros-de-sku", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queries/filtros-de-sku")>()),
  opcionesDeFiltrosDeSku: vi.fn(async () => ({ nombres: [], skus: [] })),
}));
// La tarjeta de la escalera (320) también lee la base: aquí solo importa con qué acceso se arma.
const vistaDeEscalera = vi.fn(async () => ({
  corteDias: null, sinCorte: true, hayComparacion: false, porCloser: [], porCalidad: [],
  principal: { clave: "", etiqueta: "Todos", total: 0, celdas: {}, grupos: {}, citaSinResultado: { deals: 0 } },
}));
vi.mock("@/lib/queries/vista-escalera", () => ({ vistaDeEscalera }));
// Gráficas (577): las ventas por grupo de cierre, «No cerró», las dos fotos de hoy y el comparativo por closer, sin base.
vi.mock("@/lib/queries/hechos/venta", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/hechos/venta")>(),
  agrupar: vi.fn(async () => [
    { dia: "2026-09-15", grupo_de_cierre: "cerro_en_la_llamada", ventas: 2 },
    { dia: "2026-09-15", grupo_de_cierre: "cerro_con_seguimiento", ventas: 1 },
    { dia: "2026-09-15", grupo_de_cierre: "ventas_sin_llamada", ventas: 3 },
  ]),
}));
vi.mock("@/lib/queries/escalera", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/escalera")>(),
  cargarEscalera: vi.fn(async () => ({ deals: [] })),
}));
vi.mock("@/lib/queries/compromisos-verbales", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/compromisos-verbales")>(),
  compromisosVerbales: vi.fn(async () => []),
}));
vi.mock("@/lib/queries/cartera", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/cartera")>(),
  cartera: vi.fn(async () => ({
    conSaldo: [{ saldo: 100, diasDeAtraso: -2 }, { saldo: 50, diasDeAtraso: 3 }],
    sinSaldoCalculable: 2,
  })),
}));
// Las alertas por persistencia del Pulso (147), igual: sin base, ningún umbral.
const alertasDelPrograma = vi.fn(async () => []);
vi.mock("@/lib/queries/alertas", () => ({ alertasDelPrograma }));
// Objetivos (505) sin base: cifras en cero, sin metas ni cohorte.
const armarDatosDeObjetivos = vi.fn(async ({ hoy }: { programId: string; hoy: string }) => ({
  corte: new Date(`${hoy}T12:00:00-05:00`),
  cupos: { dia: { real: 0, meta: null }, semana: { real: 0, meta: null } },
  semana: { dia: 1, total: 5 },
  leadsDeHoy: 0,
  leadsDeLaSemana: 0,
  objetivoDeLeads: null,
  proyeccion: { cohorte: null, faltan: 0, diasHabilesRestantes: 0, repartoSemanal: [],
    leadsRequeridosDia: { valor: null, razon: "Sin cohorte" },
    supuestos: { agendasPorRegistro: null, agendasVentana: 0, registrosVentana: 0, diasHabilesVentana: 0,
      conversion: { origen: "sin_medicion", muestra: null, objetivoAgendaAVenta: null,
        razonCierre: { valor: null, base: 0, faltan: 0, motivo: "Sin citas" },
        razonShow: { valor: null, base: 0, faltan: 0, motivo: "Sin citas" } } },
  },
}));
vi.mock("@/lib/queries/objetivos", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/objetivos")>(),
  armarDatosDeObjetivos,
}));
// La configuración de Objetivos (378): sin base, sin panel.
vi.mock("@/lib/queries/configuracion-de-hoy", () => ({ leerConfiguracionDeHoy: vi.fn(async () => null) }));
const embudoDelFormulario = vi.fn(async () => ({
  filas: [],
  total: { dejoDatos: 0, completo: 0, llegoCalendly: 0, agendo: 0 },
  sinCalidad: 0,
  noAgendaron: 0,
}));
vi.mock("@/lib/queries/embudo-formulario", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/queries/embudo-formulario")>(),
  embudoDelFormulario,
}));
// El embudo por pregunta (126 B) le pega a Typeform: sin base ni red, ningún formulario.
const embudoPorPregunta = vi.fn(async () => []);
vi.mock("@/lib/queries/embudo-por-pregunta", () => ({ embudoPorPregunta }));
// La pagina de cohortes lee las cohortes del programa; sin base en los tests, se
// mockea la lectura para que la guarda sea lo unico bajo prueba.
const listarCohortes = vi.fn();
vi.mock("@/lib/catalogo/cohortes", () => ({ listarCohortes }));

vi.mock("@/lib/catalogo/meta", () => ({
  cuentasDelPrograma: vi.fn(async () => []),
  cuentasDisponibles: vi.fn(async () => []),
}));
vi.mock("@/lib/integraciones", () => ({
  estadoDeIntegraciones: vi.fn(async () => []),
}));

vi.mock("@/lib/pauta/sincronizar", () => ({
  ultimaSincronizacionPauta: vi.fn(async () => null),
}));

// La tab Students (ticket 099) lee la base por estos dos modulos; sin base en los tests se
// mockean para que la guarda de rol sea lo unico bajo prueba. `totalesDeStudents` es puro
// (recibe filas), pero se mockea igual para no depender de su forma interna aca.
const studentsDelPrograma = vi.fn(async () => []);
vi.mock("@/lib/queries/estudiantes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queries/estudiantes")>()),
  studentsDelPrograma,
}));
const totalesDeStudents = vi.fn(() => ({ porMoneda: [], sinValorVendido: 0 }));
vi.mock("@/lib/queries/estudiantes-totales", () => ({ totalesDeStudents }));
const opcionesDeSkuYCiclo = vi.fn(async () => []);
vi.mock("@/lib/queries/opciones-de-sku", () => ({ opcionesDeSkuYCiclo }));

// `/mi-dia` (ticket 003) ofrece solo los catalogos ACTIVOS. Sin base en los tests se
// mockea `.listar()` de cada catalogo para que la guarda de rol sea lo unico bajo
// prueba, pero se preservan los demas exports (esquemas zod) que otras paginas
// (`/ajustes/catalogos`) importan del mismo modulo.
const listarVacio = vi.fn(async () => []);
vi.mock("@/lib/catalogo/motivos", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/catalogo/motivos")>()),
  motivos: () => ({ listar: listarVacio }),
}));
vi.mock("@/lib/catalogo/plataformas", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/catalogo/plataformas")>()),
  plataformasDePago: () => ({ listar: listarVacio }),
  vinculosDePlataformas: vi.fn(async () => new Map<string, string[]>()),
}));

// `/nerd-stats` (ticket 025) lee la base por dos modulos; sin base en los tests se
// mockean para que la guarda sea lo unico bajo prueba. `@/lib/queries/fuentes` se
// mockea entero: las paginas de gerente solo se prueban por rechazo, asi que nadie
// mas depende de su implementacion real aca.
vi.mock("@/lib/queries/fuentes", () => ({}));
vi.mock("@/lib/queries/nerd-stats", () => ({
  conteosPorPrograma: vi.fn(async () => []),
  conteosPorOrigen: vi.fn(async () => ({ llamadas: [], ventas: [] })),
  ultimosCambiosDesdeLaApp: vi.fn(async () => []),
  usuariosActivosPorRol: vi.fn(async () => []),
  fuentesConSalud: vi.fn(async () => []),
}));
// La bitacora (076): se mockean SOLO las lecturas, para ver si la pagina llega a ellas.
const paginaDeBitacora = vi.fn(async () => ({ entradas: [], total: 0, pagina: 1, paginas: 1 }));
const opcionesDeBitacora = vi.fn(async () => ({ tablas: [], usuarios: [] }));
vi.mock("@/lib/queries/bitacora", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queries/bitacora")>()),
  paginaDeBitacora,
  opcionesDeBitacora,
}));

// La tab Leads (ticket 170) lee la base; se mockean sus lecturas y se conservan las constantes.
// Las dos del 209 (las preguntas del programa y las respuestas de la página) devuelven vacío.
const leadsDelPrograma = vi.fn();
const posiblesDuplicadosDelPrograma = vi.fn();
vi.mock("@/lib/queries/leads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queries/leads")>()),
  leadsDelPrograma,
  posiblesDuplicadosDelPrograma,
  preguntasDisponiblesDelPrograma: vi.fn(async () => []),
  respuestasDelUltimoEnvio: vi.fn(async () => new Map()),
}));

vi.mock("@/lib/archivos", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/archivos")>()),
  almacenDeArchivos: () => ({}),
  archivoDelPrograma: async () => true,
  urlParaVer: async () => "https://almacen.test/archivo",
}));

// Los cargadores de Deals y Calls leen la base en paralelo: sin mock, sus lecturas fallan después de cerrar el test.
const cargarDatosDeDeals = vi.fn(async () => { throw new Error("sin base"); });
const cargarDatosDeCalls = vi.fn(async () => { throw new Error("sin base"); });
vi.mock("@/lib/deals/cargar-datos", () => ({ cargarDatosDeDeals }));
vi.mock("@/lib/calls/cargar-datos", () => ({ cargarDatosDeCalls }));

/** El `redirect` real interrumpe el render lanzando. El mock imita eso. */
class Redireccion extends Error {
  constructor(readonly destino: string) {
    super(`redirect a ${destino}`);
  }
}

/** `notFound()` tambien interrumpe el render lanzando; se reconoce por su clase. */
class NoEncontrado extends Error {
  constructor() {
    super("notFound");
  }
}

const sesionGerente = { user: { id: "u-1", email: "gerente@retia.co", rol: "gerente", closerId: null } };
const sesionCloser = { user: { id: "u-2", email: "closer@retia.co", rol: "closer", closerId: "andrea" } };
const sesionDeveloper = { user: { id: "u-3", email: "dev@retia.co", rol: "developer", closerId: null } };
const sesionPaidTrafficker = { user: { id: "u-4", email: "pauta@retia.co", rol: "paid_trafficker", closerId: null } };
const sesionGerenteLimitado = { user: { ...sesionGerente.user, alcanceLimitado: true } };
const sesionMedia = { user: { id: "u-6", email: "media@retia.co", rol: "media", closerId: null } };
// Con «Opera como closer» de un rol anterior: la marca no le abre nada (ADR 0164).
const sesionEditor = { user: { id: "u-7", email: "editor@retia.co", rol: "editor", closerId: null, operaComoCloser: true } };
const sesionAudiovisual = { user: { id: "u-8", email: "audiovisual@retia.co", rol: "audiovisual", closerId: null, operaComoCloser: true } };
const sesionConsulta = { user: { id: "u-9", email: "consulta@retia.co", rol: "consulta", closerId: null, operaComoCloser: true } };
const sesionCustomerSuccess = { user: { id: "u-5", email: "cs@retia.co", rol: "customer_success", closerId: null } };

beforeEach(() => {
  auth.mockReset();
  cookieDeVista = undefined;
  redirect.mockReset();
  permanentRedirect.mockReset();
  notFound.mockReset();
  programasActivos.mockReset();
  programaVisiblePorSlug.mockReset();
  programaDeLaFichaPorSlug.mockReset();
  programaDeLaFichaPorSlug.mockResolvedValue(null);
  programasVisibles.mockReset();
  programasVisibles.mockResolvedValue([]);
  listarCohortes.mockReset();
  listarCohortes.mockResolvedValue([]);
  studentsDelPrograma.mockReset();
  studentsDelPrograma.mockResolvedValue([]);
  totalesDeStudents.mockReset();
  totalesDeStudents.mockReturnValue({ porMoneda: [], sinValorVendido: 0 });
  opcionesDeSkuYCiclo.mockReset();
  opcionesDeSkuYCiclo.mockResolvedValue([]);
  programasGestionablesPorUsuario.mockReset();
  programasGestionablesPorUsuario.mockResolvedValue([]);
  listarVacio.mockClear();
  fichaDeLead.mockReset();
  fichaDeLead.mockResolvedValue(FICHA_VACIA);
  otrosProgramasDelCorreo.mockReset();
  otrosProgramasDelCorreo.mockResolvedValue([]);
  idsDeProgramasVisibles.mockReset();
  idsDeProgramasVisibles.mockResolvedValue(new Set());
  recursosVigentes.mockReset();
  recursosVigentes.mockResolvedValue([]);
  enlacesDePagoVigentes.mockReset();
  enlacesDePagoVigentes.mockResolvedValue([]);
  historialesDeRecursos.mockReset();
  historialesDeRecursos.mockResolvedValue(new Map());
  armarVistaDelDashboard.mockReset();
  armarVistaDelDashboard.mockResolvedValue(VISTA_VACIA);
  cargarRoasDePauta.mockClear();
  cargarRoasDePauta.mockResolvedValue(VISTA_ROAS_VACIA);
  armarDatosDeObjetivos.mockClear();
  detalleDeCifra.mockClear();
  cargarDatosDelHubDeTodos.mockClear();
  // Por defecto, un gerente rechazado de una pagina de closer aterriza en su primer
  // programa activo. `destinoInicial("gerente")` consulta esta lista.
  programasActivos.mockResolvedValue([{ slug: "programa-a", nombre: "Programa A" }]);
  redirect.mockImplementation((destino: string) => {
    throw new Redireccion(destino);
  });
  // `permanentRedirect` corta el render igual que `redirect`; se reconoce por el
  // mismo destino para que `destinoDe` lo reporte (documentos -> recursos).
  permanentRedirect.mockImplementation((destino: string) => {
    throw new Redireccion(destino);
  });
  notFound.mockImplementation(() => {
    throw new NoEncontrado();
  });
});

/** Una vista sin datos, suficiente para que la pagina renderice en los tests. */
const VISTA_VACIA = {
  periodo: { preset: "hoy", a: { desde: "2026-09-15", hasta: "2026-09-15" }, b: { desde: "2026-09-14", hasta: "2026-09-14" } },
  anteriorDisponible: false,
  filtroDeCohorte: { cohorteId: null, cohorteIdDeB: null, codigo: null, elegida: null, opciones: [], ventas: [] },
  filtrosDeSku: {},
  seleccion: { preset: "hoy", rango: { desde: "2026-09-15", hasta: "2026-09-15" } },
  claveCloser: null,
  closers: [],
  embudo: {
    agendas: 0,
    confirmadas: 0,
    reagendadas: 0,
    llamadasConShow: 0,
    razonShow: { valor: null, base: 0, faltan: 0, motivo: "Sin citas en el periodo" },
    cierres: 0,
    ventas: 0,
    razonCierre: { valor: null, base: 0, faltan: 0, motivo: "Sin shows en el periodo" },
    agendaAVenta: null,
    grupo: { deals: 0, conShow: 0, vendidos: 0, sinMarcar: 0, pendientes: 0, cobertura: null, parcial: false,
      agendaAVenta: null,
      razonAgendaAVenta: { valor: null, base: 0, faltan: 0, motivo: "Sin citas en el periodo" },
    },
    canceladas: 0,
  },
  anterior: null,
  contratadoUsd: 0,
  sinValorVendido: 0,
  sinGrain: { shows: 0, sinGrain: 0, pct: null },
  caja: [],
  comision: { variableUsd: 0, fijoUsd: 0, fijoCop: 0, totalUsd: 0, sinReglaUsd: 0, sinDuenoUsd: 0, lineasEnOtraMoneda: 0 },
  descuento: { promedioPct: null, promedioUsd: null, ventas: 0 },
  ventasPorCohorte: [],
  dinero: { vendido: 0, recaudado: 0, porCobrar: 0, sobrepago: 0, ventas: 0, sinSaldoCalculable: 0, sinValorVendido: 0 },
  sinResultado: 0,
  cortesias: 0,
  leads: { leads: 0, diasHabiles: 1, metaLeadsDia: null, metaDelRango: null, cumplimiento: null },
  cohorte: null,
  metasDelMes: {
    metaCupos: 0,
    vendidos: 0,
    avancePct: null,
    deuda: 0,
    deudaPct: null,
  },
  embudoEtapas: {
    conversion: { todas: { entraron: 0, pasos: [] }, porCamino: [] },
    tiempoEnEtapa: [],
    abiertos: [],
    sinDuenoPorAntiguedad: [],
    motivosDePerdida: [],
  },
  comparativo: [],
};

/** Devuelve a donde redirigio la pagina, o null si dejo pasar. */
async function destinoDe(ruta: string): Promise<string | null> {
  const modulo = (await import(/* @vite-ignore */ ruta)) as {
    default: () => Promise<unknown>;
  };
  try {
    await modulo.default();
    return null;
  } catch (e) {
    if (e instanceof Redireccion) return e.destino;
    throw e;
  }
}

const PAGINAS_DE_GERENTE = [
  ["/ajustes/usuarios", "@/app/(app)/ajustes/usuarios/page"],
  ["/ajustes/migracion", "@/app/(app)/ajustes/migracion/page"],
  ["/ajustes/catalogos", "@/app/(app)/ajustes/catalogos/page"],
] as const;

const TODAS_LAS_PAGINAS_DE_AJUSTES = [
  "@/app/(app)/ajustes/page",
  "@/app/(app)/ajustes/salud/page",
  "@/app/(app)/ajustes/catalogos/page",
  "@/app/(app)/ajustes/migracion/page",
] as const;

/**
 * El dashboard de programa vive en una ruta dinamica `/p/[programa]/dashboard`
 * (ticket 097; antes `/programas/[slug]`, que ahora solo redirige). Se
 * invoca el componente real con `params` como Promise (Next 16). La guarda corre
 * ANTES de mirar el slug: sin sesion redirige a login aunque el slug no exista, y
 * nunca filtra que slugs existen.
 */
const RUTA_PROGRAMA = "@/app/(app)/p/[programa]/hub/page";

/** Ejecuta la pagina de programa con un slug y devuelve que hizo. */
async function correrPrograma(
  slug: string,
  busqueda: Record<string, string> = {},
): Promise<"paso" | "login" | "midia" | "notFound"> {
  const modulo = (await import(/* @vite-ignore */ RUTA_PROGRAMA)) as {
    default: (props: {
      params: Promise<{ programa: string }>;
      searchParams: Promise<Record<string, string | string[] | undefined>>;
    }) => Promise<unknown>;
  };
  try {
    await modulo.default({
      params: Promise.resolve({ programa: slug }),
      searchParams: Promise.resolve(busqueda),
    });
    return "paso";
  } catch (e) {
    if (e instanceof NoEncontrado) return "notFound";
    if (e instanceof Redireccion) return e.destino === "/login" ? "login" : "midia";
    throw e;
  }
}

/** Ejecuta el dashboard superior con los programas ya acotados por la sesión. */
async function correrTodos(
  busqueda: Record<string, string> = {},
): Promise<"paso" | "login" | "midia" | "notFound"> {
  const modulo = (await import("@/app/(app)/hub/page")) as {
    default: (props: {
      searchParams: Promise<Record<string, string | string[] | undefined>>;
    }) => Promise<unknown>;
  };
  try {
    await modulo.default({ searchParams: Promise.resolve(busqueda) });
    return "paso";
  } catch (e) {
    if (e instanceof NoEncontrado) return "notFound";
    if (e instanceof Redireccion) return e.destino === "/login" ? "login" : "midia";
    throw e;
  }
}

describe("dashboard de todos los programas (ticket 095)", () => {
  it("redirige la sección Hoy retirada a Comercial con periodo Hoy", async () => {
    auth.mockResolvedValue(sesionGerente);
    programasVisibles.mockResolvedValue([{ id: "p-1", slug: "programa-a", nombre: "Programa A" }]);
    await expect(correrTodos({ seccion: "hoy", fecha: "2026-11-01" })).resolves.toBe("midia");
    expect(redirect).toHaveBeenLastCalledWith("/hub?seccion=comercial&periodo=hoy");
  });

  it("requiere sesión", async () => {
    auth.mockResolvedValue(null);
    expect(await correrTodos()).toBe("login");
  });

  it("un closer recibe 404, como en el Hub de un programa (ADR 0082, HUB-1)", async () => {
    auth.mockResolvedValue(sesionCloser);
    programasVisibles.mockResolvedValue([{ id: "p-1", slug: "programa-a", nombre: "Programa A" }]);

    expect(await correrTodos()).toBe("notFound");
    expect(cargarDatosDelHubDeTodos).not.toHaveBeenCalled();
  });

  it("el paid trafficker abre el Hub de todos sus programas (412 F)", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    const suyo = { id: "p-1", slug: "programa-a", nombre: "Programa A" };
    programasVisibles.mockResolvedValue([suyo]);

    expect(await correrTodos({ seccion: "pauta" })).toBe("paso");
    expect(cargarDatosDelHubDeTodos).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ programas: [suyo], rol: "paid_trafficker" }), expect.anything());
  });

  it("el gerente solo entrega a la vista sus programas visibles", async () => {
    auth.mockResolvedValue(sesionGerente);
    const suyo = { id: "p-1", slug: "programa-a", nombre: "Programa A" };
    programasVisibles.mockResolvedValue([suyo]);

    expect(await correrTodos()).toBe("paso");
    expect(cargarDatosDelHubDeTodos).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ programas: [suyo], rol: "gerente" }), expect.anything());
  });

  it("su lista también responde 404 a un closer (HUB-1)", async () => {
    auth.mockResolvedValue(sesionCloser);
    programasVisibles.mockResolvedValue([{ id: "p-1", slug: "programa-a", nombre: "Programa A" }]);
    const { default: lista } = await import("@/app/(app)/hub/lista/page");
    await expect(lista({ searchParams: Promise.resolve({ metrica: "caja" }) })).rejects.toBeInstanceOf(NoEncontrado);
  });

  it("sin programas visibles responde 404", async () => {
    auth.mockResolvedValue(sesionGerente);
    programasVisibles.mockResolvedValue([]);
    expect(await correrTodos()).toBe("notFound");
  });
});


describe("índice de Ajustes por rol en el servidor (ticket 224, ADR 0082)", () => {
  // Una fila por rol: el closer rebota a su vista, quien administra (gerente, developer) y el paid trafficker
  // (Canales, ADR 0052) entran, y sin sesión va a login.
  it.each([
    ["un closer REBOTA a su vista", sesionCloser, "/mi-espacio"],
    ["el gerente entra, que administra", sesionGerente, null],
    ["el developer entra, que administra (ADR 0025)", sesionDeveloper, null],
    ["el paid trafficker entra (Canales, ADR 0052)", sesionPaidTrafficker, null],
    ["quien no tiene sesion va al login", null, "/login"],
  ])("/ajustes: %s", async (_nombre, sesion, esperado) => {
    auth.mockResolvedValue(sesion);
    programasActivos.mockResolvedValue([]);
    expect(await destinoDe("@/app/(app)/ajustes/page")).toBe(esperado);
  });
});

describe("Ajustes completo respeta administraGlobal (ADR 0094)", () => {
  it.each(TODAS_LAS_PAGINAS_DE_AJUSTES)("%s rebota a un gerente limitado", async (ruta) => {
    auth.mockResolvedValue(sesionGerenteLimitado);
    programasVisibles.mockResolvedValue([{ id: "p-1", slug: "programa-a", nombre: "Programa A" }]);
    const modulo = (await import(/* @vite-ignore */ ruta)) as {
      default: (props?: { searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
    };
    await expect(modulo.default({ searchParams: Promise.resolve({}) })).rejects.toMatchObject({
      destino: "/p/programa-a/hub",
    });
  });
});

describe("/ajustes/canales redirige a Hub › Origen del primer programa visible (361)", () => {
  const PROGRAMA = [{ id: "p-1", slug: "programa-a", nombre: "Programa A" }];
  const correrCanales = () => destinoDe("@/app/(app)/ajustes/canales/page");

  it("un paid trafficker llega al Origen de su programa, no al Hub de todos (que le daria 404)", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    programasVisibles.mockResolvedValue(PROGRAMA);
    expect(await correrCanales()).toBe("/p/programa-a/hub?seccion=pauta&vista=calidad&ver_por=canal");
  });

  it("un gerente limitado tambien, solo a un programa que ve", async () => {
    auth.mockResolvedValue(sesionGerenteLimitado);
    programasVisibles.mockResolvedValue(PROGRAMA);
    expect(await correrCanales()).toBe("/p/programa-a/hub?seccion=pauta&vista=calidad&ver_por=canal");
  });

  it("un closer recibe 404 y sin programas visibles tambien", async () => {
    auth.mockResolvedValue(sesionCloser);
    programasVisibles.mockResolvedValue(PROGRAMA);
    await expect(correrCanales()).rejects.toBeInstanceOf(NoEncontrado);
    auth.mockResolvedValue(sesionPaidTrafficker);
    programasVisibles.mockResolvedValue([]);
    await expect(correrCanales()).rejects.toBeInstanceOf(NoEncontrado);
  });
});

describe("usuarios tiene su propia guarda", () => {
  it("un gerente limitado pasa la guarda de la página de usuarios", async () => {
    auth.mockResolvedValue(sesionGerenteLimitado);
    const { paginaConAdministracionDeUsuarios } = await import("@/lib/auth/page-guards");
    await expect(paginaConAdministracionDeUsuarios()).resolves.toMatchObject({ user: { rol: "gerente" } });
  });

  it("el resto de Ajustes sigue cerrado al limitado, y un closer no pasa la guarda de usuarios", async () => {
    const { paginaConAdministracionGlobal, paginaConAdministracionDeUsuarios } = await import("@/lib/auth/page-guards");
    auth.mockResolvedValue(sesionGerenteLimitado);
    await expect(paginaConAdministracionGlobal()).rejects.toThrow(/redirect a/);
    auth.mockResolvedValue(sesionCloser);
    await expect(paginaConAdministracionDeUsuarios()).rejects.toThrow(/redirect a/);
    auth.mockResolvedValue(sesionDeveloper);
    await expect(paginaConAdministracionGlobal()).resolves.toMatchObject({ user: { rol: "developer" } });
  });
});

describe("paginas de gerente", () => {
  // Misma guarda que /ajustes (arriba): el closer rebota a su vista y sin sesión va a login, en cada página de gerente.
  it.each(PAGINAS_DE_GERENTE)("%s rechaza a un closer y manda al login a quien no tiene sesion", async (_nombre, ruta) => {
    auth.mockResolvedValue(sesionCloser);
    expect(await destinoDe(ruta)).toBe("/mi-espacio");
    auth.mockResolvedValue(null);
    expect(await destinoDe(ruta)).toBe("/login");
  });
});

/**
 * Visibilidad del índice de Ajustes por rol (ticket 173). El índice proyecta tarjetas
 * según la capacidad del rol —`esAdministrador` para casi todo, `manejaPauta` para
 * Canales y Meta—, nunca por el literal del rol. Se renderiza la página real y se recogen los
 * `href` de las tarjetas del árbol de React.
 */
async function hrefsDeAjustes(): Promise<string[]> {
  const modulo = (await import("@/app/(app)/ajustes/page")) as { default: () => Promise<unknown> };
  const arbol = await modulo.default();
  const hrefs: string[] = [];
  const visitar = (nodo: unknown): void => {
    if (!nodo || typeof nodo !== "object") return;
    if (Array.isArray(nodo)) {
      for (const hijo of nodo) visitar(hijo);
      return;
    }
    const props = (nodo as { props?: Record<string, unknown> }).props;
    if (props) {
      if (typeof props.href === "string") hrefs.push(props.href);
      if ("children" in props) visitar(props.children);
    }
  };
  visitar(arbol);
  return hrefs.sort();
}

describe("índice de Ajustes por rol (ticket 173)", () => {
  it("el administrador (gerente) ve sus secciones y las rarezas de migración; Canales se retiró a Hub › Origen (248)", async () => {
    auth.mockResolvedValue(sesionGerente);
    const hrefs = await hrefsDeAjustes();
    expect(hrefs).toContain("/ajustes/usuarios");
    expect(hrefs).not.toContain("/ajustes/canales");
    expect(hrefs).toContain("/ajustes/salud");
    expect(hrefs).toContain("/ajustes/catalogos");
    expect(hrefs).not.toContain("/ajustes/areas");
    expect(hrefs).toContain("/ajustes/migracion");
    // Lo que se fue (A-81): programas y fuentes ya no están en el índice.
    expect(hrefs.filter((h) => /^\/ajustes\/(programas|fuentes)/.test(h))).toEqual([]);
  });

  it("el developer ve lo mismo que el administrador (ADR 0025)", async () => {
    auth.mockResolvedValue(sesionDeveloper);
    const hrefs = await hrefsDeAjustes();
    expect(hrefs).toContain("/ajustes/usuarios");
    expect(hrefs).not.toContain("/ajustes/canales");
    expect(hrefs).not.toContain("/ajustes/areas");
  });

  it("el paid trafficker no tiene ajustes desde que Canales pasó a Hub › Origen (248; ADR 0094: nunca administra lo global)", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    const hrefs = await hrefsDeAjustes();
    expect(hrefs).toEqual([]);
  });

  it("un closer ni siquiera entra al índice (ticket 224, ADR 0082): la raíz lo rebota", async () => {
    auth.mockResolvedValue(sesionCloser);
    const modulo = (await import("@/app/(app)/ajustes/page")) as { default: () => Promise<unknown> };
    await expect(modulo.default()).rejects.toBeInstanceOf(Redireccion);
  });
});

/**
 * `/perfil` se fusionó en Mi espacio (ticket 172): solo redirige.
 */
describe("perfil redirige a Mi espacio (ticket 172)", () => {
  it("/perfil manda a /mi-espacio a cualquiera con sesion", async () => {
    auth.mockResolvedValue(sesionCloser);
    expect(await destinoDe("@/app/(app)/perfil/page")).toBe("/mi-espacio");
  });

  it("/perfil manda al login a quien no tiene sesion", async () => {
    auth.mockResolvedValue(null);
    expect(await destinoDe("@/app/(app)/perfil/page")).toBe("/login");
  });
});
describe("developer pasa toda guarda de pagina (ADR 0025)", () => {
  it.each(["gerente", "closer"] as const)("no lo redirige una guarda exclusiva de %s", async (rol) => {
    auth.mockResolvedValue(sesionDeveloper);
    const { paginaConRol } = await import("@/lib/auth/page-guards");
    const session = await paginaConRol(rol);
    expect(session.user.rol).toBe("developer");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("a un gerente SI lo redirige una guarda exclusiva de closer (disjuncion, ADR 0003)", async () => {
    auth.mockResolvedValue(sesionGerente);
    const { paginaConRol } = await import("@/lib/auth/page-guards");
    // Aterriza en su primer programa VISIBLE (destinoInicial -> programasVisibles, ticket 071).
    programasVisibles.mockResolvedValue([{ id: "p-1", slug: "programa-a", nombre: "Programa A" }]);
    await expect(paginaConRol("closer")).rejects.toMatchObject({ destino: "/p/programa-a/hub" });
  });

  it("una guarda de closer rechaza a un developer en vista 'gerente' y lo deja pasar en vista 'closer' (ticket 028)", async () => {
    auth.mockResolvedValue(sesionDeveloper);
    programasVisibles.mockResolvedValue([{ id: "p-1", slug: "programa-a", nombre: "Programa A" }]);
    const { paginaConRol } = await import("@/lib/auth/page-guards");
    ponerVista("gerente");
    await expect(paginaConRol("closer")).rejects.toMatchObject({ destino: "/p/programa-a/hub" });
    ponerVista("closer");
    await expect(paginaConRol("closer")).resolves.toBeTruthy();
  });
});

describe("tabs de un programa inactivo (ticket 431)", () => {
  const SLUG = "programa-inactivo";

  async function abrirDeals(): Promise<string> {
    const { default: pagina } = await import("@/app/(app)/p/[programa]/deals/page");
    try {
      await pagina({ params: Promise.resolve({ programa: SLUG }), searchParams: Promise.resolve({}) });
      return "paso";
    } catch (error) {
      if (error instanceof Redireccion) return error.destino;
      if (error instanceof NoEncontrado) return "notFound";
      throw error;
    }
  }

  it("redirige al gerente a la ficha del programa", async () => {
    auth.mockResolvedValue(sesionGerente);
    programaVisiblePorSlug.mockResolvedValue(null);
    programaDeLaFichaPorSlug.mockResolvedValue({ id: "p-inactivo", slug: SLUG, nombre: "Inactivo", activo: false });
    expect(await abrirDeals()).toBe(`/p/${SLUG}/programa`);
  });

  it("responde 404 al closer", async () => {
    auth.mockResolvedValue(sesionCloser);
    programaVisiblePorSlug.mockResolvedValue(null);
    programaDeLaFichaPorSlug.mockResolvedValue(null);
    expect(await abrirDeals()).toBe("notFound");
  });
});

/**
 * El menú del closer: solo lo que puede abrir (ticket 224, ADR 0082). El Dashboard, su lista,
 * Metas y la ficha del Programa se CIERRAN al closer en el SERVIDOR con 404, no solo se
 * esconden del menú. Se forja la sesión de un closer contra cada ruta real y se exige
 * `notFound()`. El developer en vista `closer` ve lo del closer, así que recibe los mismos
 * 404. Gerente y developer (vista `todo`) conservan todo; el paid trafficker ve el tablero,
 * pero NO la lista comercial. Desde el ticket 266 sí lee la ficha del Programa.
 *
 * Para las rutas que SÍ debe ver cada rol se afirma que la guarda no lanza `NoEncontrado`:
 * leer la base falla en los tests (no hay base), y ese fallo —cualquiera menos `NoEncontrado`—
 * prueba que la guarda dejó pasar antes de consultar.
 */
describe("el menú del closer: 4 rutas cerradas en el servidor (ticket 224, ADR 0082)", () => {
  const SLUG = "programa-a";

  async function correr(ruta: string): Promise<"paso-la-guarda" | "notFound" | "login"> {
    const modulo = (await import(/* @vite-ignore */ ruta)) as {
      default: (props: {
        params: Promise<{ programa: string }>;
        searchParams: Promise<Record<string, string | string[] | undefined>>;
      }) => Promise<unknown>;
    };
    try {
      await modulo.default({
        params: Promise.resolve({ programa: SLUG }),
        searchParams: Promise.resolve({ metrica: "agendas" }),
      });
      return "paso-la-guarda";
    } catch (e) {
      if (e instanceof NoEncontrado) return "notFound";
      if (e instanceof Redireccion) return e.destino === "/login" ? "login" : "notFound";
      // Cualquier otro error (p. ej. leer la base sin base) ocurre DESPUÉS de la guarda:
      // la guarda ya dejó pasar.
      return "paso-la-guarda";
    }
  }

  const RUTAS = [
    ["hub", "@/app/(app)/p/[programa]/hub/page"],
    ["hub/lista", "@/app/(app)/p/[programa]/hub/lista/page"],
    ["programa", "@/app/(app)/p/[programa]/programa/page"],
  ] as const;

  beforeEach(() => {
    // Dentro del alcance: si la guarda deja pasar, la ruta llega a resolver el programa.
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: SLUG, nombre: "Programa A" });
    programaDeLaFichaPorSlug.mockResolvedValue({ id: "p-1", slug: SLUG, nombre: "Programa A" });
    // La lista llega a `vistaDeLista` solo si la guarda dejó pasar: con un valor la página
    // renderiza en vez de caer en el `notFound()` de "sin datos", que confundiría con la guarda.
    vistaDeLista.mockResolvedValue({
      lista: { filas: [], grupos: [], disponible: true, subtotal: { cantidad: 0, caja: [] } },
      periodo: VISTA_VACIA.periodo,
      claveCloser: null,
    });
  });

  for (const [nombre, ruta] of RUTAS) {
    it(`${nombre} responde 404 a un closer, aunque el programa esté en su alcance`, async () => {
      auth.mockResolvedValue(sesionCloser);
      expect(await correr(ruta)).toBe("notFound");
    });

    it(`${nombre} responde 404 a un developer en vista closer (la vista estrecha, ADR 0028)`, async () => {
      auth.mockResolvedValue(sesionDeveloper);
      ponerVista("closer");
      expect(await correr(ruta)).toBe("notFound");
    });

    it(`${nombre} manda al login a quien no tiene sesión`, async () => {
      auth.mockResolvedValue(null);
      expect(await correr(ruta)).toBe("login");
    });
  }

  it.each([
    ["el gerente", sesionGerente],
    ["el developer (vista todo, ADR 0025)", sesionDeveloper],
  ])("%s pasa la guarda de las tres rutas", async (_nombre, sesion) => {
    auth.mockResolvedValue(sesion);
    for (const [, ruta] of RUTAS) {
      expect(await correr(ruta)).toBe("paso-la-guarda");
    }
  });

  it.each([
    ["media (ADR 0107)", sesionMedia, []],
    ["el editor (ADR 0164)", sesionEditor, ["@/app/(app)/p/[programa]/recursos/page", "@/app/(app)/mi-espacio/page", "@/app/(app)/media/page", "@/app/(app)/media/inicio/page", "@/app/(app)/media/ajustes/page", "@/app/(app)/media/edicion/page", "@/app/(app)/media/parrilla/page", "@/app/(app)/media/resultados/page", "@/app/(app)/media/guiones/transcribir/page", "@/app/(app)/media/guiones/por-grabar/page", "@/app/(app)/media/guiones/colecciones/page", "@/app/(app)/media/guiones/colecciones/[id]/page", "@/app/(app)/media/grabaciones/page", "@/app/(app)/grabaciones/page"]],
    ["audiovisual (ADR 0164)", sesionAudiovisual, ["@/app/(app)/p/[programa]/recursos/page", "@/app/(app)/mi-espacio/page", "@/app/(app)/media/page", "@/app/(app)/media/inicio/page", "@/app/(app)/media/ajustes/page", "@/app/(app)/media/edicion/page", "@/app/(app)/media/parrilla/page", "@/app/(app)/media/resultados/page", "@/app/(app)/media/guiones/transcribir/page", "@/app/(app)/media/guiones/por-grabar/page", "@/app/(app)/media/guiones/colecciones/page", "@/app/(app)/media/guiones/colecciones/[id]/page", "@/app/(app)/media/grabaciones/page", "@/app/(app)/media/grabaciones/[id]/page", "@/app/(app)/edicion/page"]],
  ])("%s no abre Leads, Deals, Calls, Inbox, Students, Hub, Programa ni Ajustes, aunque fuerce la URL", async (_nombre, sesion, ademas) => {
    auth.mockResolvedValue(sesion);
    const rutas = [
      "@/app/(app)/p/[programa]/leads/page",
      "@/app/(app)/p/[programa]/deals/page",
      "@/app/(app)/p/[programa]/calls/page",
      "@/app/(app)/p/[programa]/inbox/page",
      "@/app/(app)/p/[programa]/students/page",
      "@/app/(app)/p/[programa]/hub/page",
      "@/app/(app)/p/[programa]/hub/lista/page",
      "@/app/(app)/p/[programa]/programa/page",
      "@/app/(app)/ajustes/page",
      "@/app/(app)/ajustes/usuarios/page",
      ...ademas,
    ];
    for (const ruta of rutas) {
      expect(await correr(ruta), ruta).toBe("notFound");
    }
  });

  // Falla si `consulta` (ADR 0167) pierde una de sus tres pantallas, si abre otra forzando la URL, o si recibe una redirección
  // en vez del 404.
  it("consulta abre Leads, Deals y Calls; todo lo demás le responde 404", async () => {
    auth.mockResolvedValue(sesionConsulta);
    for (const ruta of ["leads", "deals", "calls"]) {
      expect(await correr(`@/app/(app)/p/[programa]/${ruta}/page`), ruta).toBe("paso-la-guarda");
    }
    expect(cargarDatosDeDeals).toHaveBeenCalledOnce();
    expect(cargarDatosDeCalls).toHaveBeenCalledOnce();
    for (const ruta of [
      "p/[programa]/inbox", "p/[programa]/students", "p/[programa]/recursos", "p/[programa]/hub", "p/[programa]/hub/lista", "p/[programa]/programa",
      "media", "media/inicio", "ajustes", "ajustes/usuarios",
    ]) {
      expect(await correr(`@/app/(app)/${ruta}/page`), ruta).toBe("notFound");
    }
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([
    ["la cola del editor", "@/app/(app)/edicion/page", sesionEditor],
    ["las grabaciones de audiovisual", "@/app/(app)/grabaciones/page", sesionAudiovisual],
  ])("%s: las abre su dueño; media y un closer van a su propia pantalla", async (_nombre, ruta, dueno) => {
    auth.mockResolvedValue(dueno);
    expect(await correr(ruta)).toBe("paso-la-guarda");
    for (const sesion of [sesionMedia, sesionCloser]) {
      auth.mockResolvedValue(sesion);
      expect(await correr(ruta)).toBe("notFound");
    }
  });

  it.each([
    "@/app/(app)/media/page",
    "@/app/(app)/media/inicio/page",
    "@/app/(app)/media/ajustes/page",
    "@/app/(app)/media/parrilla/page",
    "@/app/(app)/media/resultados/page",
    "@/app/(app)/media/guiones/transcribir/page",
    "@/app/(app)/media/guiones/por-grabar/page",
    "@/app/(app)/media/guiones/colecciones/page",
  ])("%s: pasa media, gerente y developer; un closer o un paid trafficker reciben 404", async (ruta) => {
    const probar = async (sesion: unknown) => {
      auth.mockResolvedValue(sesion);
      try {
        await ((await import(/* @vite-ignore */ ruta)) as {
          default: (p: { searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
        }).default({ searchParams: Promise.resolve({}) });
        return "paso-la-guarda";
      } catch (e) {
        if (e instanceof NoEncontrado) return "notFound";
        if (e instanceof Redireccion) return "redireccion";
        return "paso-la-guarda"; // fallo posterior a la guarda (sin base)
      }
    };
    expect(await probar(sesionMedia)).toBe("paso-la-guarda");
    expect(await probar(sesionGerente)).toBe("paso-la-guarda");
    expect(await probar(sesionDeveloper)).toBe("paso-la-guarda");
    expect(await probar(sesionCloser)).not.toBe("paso-la-guarda");
    expect(await probar(sesionPaidTrafficker)).not.toBe("paso-la-guarda");
  });

  it("el paid trafficker ve el Hub y la ficha del Programa, pero no una lista comercial genérica", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    // Hub: ve el tablero (`veTableroDelPrograma`).
    expect(await correr("@/app/(app)/p/[programa]/hub/page")).toBe("paso-la-guarda");
    // Una lista comercial sin origen sigue siendo de quien administra.
    expect(await correr("@/app/(app)/p/[programa]/hub/lista/page")).toBe("notFound");
    // Ficha del Programa: Programa y Ventas son de lectura, salvo los objetivos de pauta.
    expect(await correr("@/app/(app)/p/[programa]/programa/page")).toBe("paso-la-guarda");
  });

  it("en Programa el paid trafficker solo ve Programa y Ventas, sin comisión", async () => {
    const { presentacionDeLaFicha } = await import("@/app/(app)/p/[programa]/programa/page");
    expect(presentacionDeLaFicha("paid_trafficker")).toEqual({
      configura: false,
      secciones: ["programa", "ventas"],
      muestraComision: false,
    });
    expect(presentacionDeLaFicha("gerente")).toEqual({
      configura: true,
      secciones: ["programa", "ventas", "integraciones", "pushes"],
      muestraComision: true,
    });
  });
});

describe("dashboard de programa /p/[programa]/dashboard (ADR 0048 + 0012)", () => {
  const SLUG_EXISTE = "programa-a";
  const SLUG_NO_EXISTE = "no-existe";

  it("CIERRA con 404 a un closer, aun con un slug dentro de su alcance (ticket 224, ADR 0082)", async () => {
    auth.mockResolvedValue(sesionCloser);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: SLUG_EXISTE, nombre: "Programa A" });
    expect(await correrPrograma(SLUG_EXISTE)).toBe("notFound");
  });

  it.each([
    ["gerente", sesionGerente],
    ["paid trafficker (ADR 0052, ticket 102)", sesionPaidTrafficker],
    ["developer (ADR 0025)", sesionDeveloper],
  ])("deja pasar a un %s con un slug existente", async (_nombre, sesion) => {
    auth.mockResolvedValue(sesion);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: SLUG_EXISTE, nombre: "Programa A" });
    expect(await correrPrograma(SLUG_EXISTE)).toBe("paso");
  });

  it("manda al login a quien no tiene sesion, tambien con un slug inexistente", async () => {
    // La guarda corre primero: no se filtra que slugs existen a quien no entro.
    auth.mockResolvedValue(null);
    programaVisiblePorSlug.mockResolvedValue(null);
    expect(await correrPrograma(SLUG_NO_EXISTE)).toBe("login");
  });

  it("un closer con el slug de un programa FUERA de su alcance recibe 404, no 403 (ADR 0048, ticket 094)", async () => {
    // `programaVisiblePorSlug` devuelve null cuando el programa existe pero es de otro
    // programa que esta sesion no ve: la pagina no lo distingue de un slug inexistente,
    // asi que no se filtra que slugs existen. Es 404, jamas 403.
    auth.mockResolvedValue(sesionCloser);
    programaVisiblePorSlug.mockResolvedValue(null);
    expect(await correrPrograma("programa-ajeno")).toBe("notFound");
  });
});

describe("el dashboard no depende del rol dentro del alcance (ADR 0048, ticket 005)", () => {
  const SLUG = "programa-a";
  const BUSQUEDA = { rango: "semana", closer: "Ana" };

  beforeEach(() => {
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: SLUG, nombre: "Programa A" });
  });

  it("un developer y un gerente piden exactamente la misma vista", async () => {
    auth.mockResolvedValue(sesionGerente);
    expect(await correrPrograma(SLUG, BUSQUEDA)).toBe("paso");
    const comoGerente = armarVistaDelDashboard.mock.calls.at(-1);

    auth.mockResolvedValue(sesionDeveloper);
    expect(await correrPrograma(SLUG, BUSQUEDA)).toBe("paso");
    const comoDeveloper = armarVistaDelDashboard.mock.calls.at(-1);

    // Sin esto, una pagina que no arme ninguna vista pasaria el test con dos
    // `undefined` iguales.
    expect(comoGerente).toBeDefined();
    expect(comoDeveloper).toBeDefined();

    // Mismos argumentos = mismos numeros. La vista no recibe rol ni sesion, asi que
    // no hay donde esconder una diferencia.
    expect(comoDeveloper).toEqual(comoGerente);
  });

  it("el filtro de closer sale de la URL, no de la sesión: sin filtro, el programa entero", async () => {
    // Un gerente que abre el dashboard sin filtro ve el programa entero (ADR 0023).
    auth.mockResolvedValue(sesionGerente);
    expect(await correrPrograma(SLUG)).toBe("paso");
    expect(armarVistaDelDashboard.mock.calls.at(-1)![0]).toMatchObject({
      programId: "p-1",
      claveCloser: null,
    });
  });

  it("el periodo nuevo se valida en el borde de la página", async () => {
    auth.mockResolvedValue(sesionGerente);
    expect(await correrPrograma(SLUG, { seccion: "comercial", periodo: "este_mes", b_desde: "2026-08-01", b_hasta: "2026-08-07" })).toBe("paso");
    expect(armarVistaDelDashboard.mock.calls.at(-1)![0]).toMatchObject({
      periodo: { preset: "este_mes", b: { desde: "2026-08-01", hasta: "2026-08-07" } },
    });
  });

  it("el filtro de la URL llega a la vista", async () => {
    auth.mockResolvedValue(sesionGerente);
    const beto = "6f1c2a9e-3b4d-4c5e-8f70-1a2b3c4d5e6f";
    expect(await correrPrograma(SLUG, { seccion: "comercial", rango: "custom", desde: "2026-09-01", hasta: "2026-09-10", closer: beto })).toBe("paso");
    expect(armarVistaDelDashboard.mock.calls.at(-1)![0]).toMatchObject({
      preset: "custom",
      desde: "2026-09-01",
      hasta: "2026-09-10",
      claveCloser: beto,
    });
    // El closer va por su users.id (167): un texto como "Beto" no es una clave y se ignora.
    expect(await correrPrograma(SLUG, { seccion: "comercial", closer: "Beto" })).toBe("paso");
    expect(armarVistaDelDashboard.mock.calls.at(-1)![0]).toMatchObject({ claveCloser: null });
  });


  it("Objetivos ignora los filtros de la URL y arma programa + hoy", async () => {
    auth.mockResolvedValue(sesionGerente);
    const hoy = hoyEnBogota();
    await correrPrograma(SLUG, {
      seccion: "objetivos", rango: "custom", desde: "2026-09-01", hasta: "2026-09-10",
      closer: "6f1c2a9e-3b4d-4c5e-8f70-1a2b3c4d5e6f", cohorte: "otra", fecha: "2026-09-05",
    });
    expect(resolverContextoDeVista.mock.calls.at(-1)![0]).toMatchObject({
      programId: "p-1", hoy, periodo: { preset: "hoy" }, preset: "hoy", claveCloser: null,
    });
    expect(armarDatosDeObjetivos.mock.calls.at(-1)![0]).toMatchObject({ programId: "p-1", hoy });
  });
});

/**
 * Las rutas viejas y la raiz de un programa solo redirigen (ticket 097): el filtro de la
 * URL viaja intacto, y es la ruta nueva la que valida el programa.
 */
describe("redirecciones al programa como segmento (ticket 097)", () => {
  async function destinoConParams(
    ruta: string,
    params: Record<string, string>,
    busqueda: Record<string, string | string[]> = {},
  ): Promise<string | null> {
    const modulo = (await import(/* @vite-ignore */ ruta)) as {
      default: (props: {
        params: Promise<Record<string, string>>;
        searchParams: Promise<Record<string, string | string[]>>;
      }) => Promise<unknown>;
    };
    try {
      await modulo.default({ params: Promise.resolve(params), searchParams: Promise.resolve(busqueda) });
      return null;
    } catch (e) {
      if (e instanceof Redireccion) return e.destino;
      throw e;
    }
  }

  it("/p/[programa] a secas entra por la tab por defecto", async () => {
    expect(await destinoConParams("@/app/(app)/p/[programa]/page", { programa: "programa-a" })).toBe(
      "/p/programa-a/hub",
    );
  });
});

describe("pagina de recursos /p/[programa]/recursos (ticket 023)", () => {
  const RUTA = "@/app/(app)/p/[programa]/recursos/page";
  const PROGRAMA = { id: "p-1", slug: "comunicarte", nombre: "Comunicarte" };
  const params = Promise.resolve({ programa: PROGRAMA.slug });

  beforeEach(() => {
    programaVisiblePorSlug.mockResolvedValue(PROGRAMA);
  });

  /** La pagina de recursos recibe `searchParams` (filtro por URL, ADR 0023). */
  async function correrRecursos(
    busqueda: Record<string, string> = {},
  ): Promise<string | null> {
    const modulo = (await import(/* @vite-ignore */ RUTA)) as {
      default: (props: {
        params: Promise<{ programa: string }>;
        searchParams: Promise<Record<string, string | string[] | undefined>>;
      }) => Promise<unknown>;
    };
    try {
      await modulo.default({ params, searchParams: Promise.resolve(busqueda) });
      return null;
    } catch (e) {
      if (e instanceof Redireccion) return e.destino;
      throw e;
    }
  }

  /**
   * La prop `esAdmin` que la pagina le pasa a `<RecursosPantalla>` (ticket 028): decide
   * si se ven los controles de edicion de TODO (globales + cualquier programa). La
   * pagina devuelve `<PageShell><RecursosPantalla esAdmin=.../></PageShell>`, asi que se
   * lee del hijo del elemento devuelto. No se renderiza: se inspecciona el arbol.
   */
  async function puedeEditarDeRecursos(
    busqueda: Record<string, string> = {},
  ): Promise<boolean | undefined> {
    const modulo = (await import(/* @vite-ignore */ RUTA)) as {
      default: (props: {
        params: Promise<{ programa: string }>;
        searchParams: Promise<Record<string, string | string[] | undefined>>;
      }) => Promise<{ props: { children: { props: { esAdmin: boolean } } } }>;
    };
    const elemento = await modulo.default({ params, searchParams: Promise.resolve(busqueda) });
    return elemento.props.children.props.esAdmin;
  }

  it.each([
    ["gerente (lee y administra)", sesionGerente],
    ["closer (ambos roles leen, ADR 0009)", sesionCloser],
  ])("deja pasar a un %s", async (_nombre, sesion) => {
    auth.mockResolvedValue(sesion);
    expect(await correrRecursos()).toBeNull();
  });

  it("manda al login a quien no tiene sesion", async () => {
    auth.mockResolvedValue(null);
    expect(await correrRecursos()).toBe("/login");
  });

  it("el programa de la ruta y el titulo de la URL llegan a las consultas", async () => {
    auth.mockResolvedValue(sesionGerente);
    expect(await correrRecursos({ q: "brochure" })).toBeNull();
    expect(recursosVigentes.mock.calls.at(-1)![0]).toEqual({ programId: "p-1", q: "brochure" });
    expect(enlacesDePagoVigentes.mock.calls.at(-1)![0]).toEqual({ programId: "p-1" });
  });

  it("un programa fuera del alcance de la sesion es 404", async () => {
    auth.mockResolvedValue(sesionCloser);
    programaVisiblePorSlug.mockResolvedValue(null);
    await expect(correrRecursos()).rejects.toBeInstanceOf(NoEncontrado);
    expect(recursosVigentes).not.toHaveBeenCalled();
  });

  it("la URL vieja /recursos abre la tab del programa recordado", async () => {
    auth.mockResolvedValue(sesionGerente);
    programasVisibles.mockResolvedValue([PROGRAMA]);
    const { default: pagina } = await import("@/app/(app)/recursos/page");
    await expect(pagina()).rejects.toMatchObject({ destino: "/p/comunicarte/recursos" });
  });

  /**
   * El criterio central del ticket 028 sobre `/recursos`: un developer VE los
   * controles de edicion segun su VISTA, no segun su rol de sesion. En vista `todo` o
   * `gerente` los ve (`puedeEditar` true); en vista `closer` NO (un closer no
   * administra). Se captura la prop `puedeEditar` que la pagina le pasa a la pantalla.
   */
  // Estrechar nunca otorga (ticket 028): la vista solo estrecha a un developer; a un closer real o a un gerente
  // la cookie no los ensancha ni los estrecha.
  it.each([
    ["developer en vista 'gerente'", sesionDeveloper, "gerente", true],
    ["developer en vista 'todo' (por defecto)", sesionDeveloper, "todo", true],
    ["developer en vista 'closer'", sesionDeveloper, "closer", false],
    ["closer real con cookie 'gerente' a mano", sesionCloser, "gerente", false],
    ["gerente con cookie 'closer'", sesionGerente, "closer", true],
  ])("controles de edicion: %s", async (_nombre, sesion, vista, ve) => {
    auth.mockResolvedValue(sesion);
    ponerVista(vista);
    expect(await puedeEditarDeRecursos()).toBe(ve);
  });
});

/**
 * `/nerd-stats` es la PRIMERA ruta exclusiva del developer (ticket 025, ADR 0025).
 * Hasta aqui la excepcion solo se habia probado por el lado permisivo (el developer
 * entra donde entran otros); esto prueba el lado restrictivo: gerente y closer, que
 * entre ellos son disjuntos, quedan los DOS afuera de la misma ruta.
 */
describe("pagina de developer /nerd-stats (ticket 025)", () => {
  const RUTA = "@/app/(app)/nerd-stats/page";

  it.each([
    ["deja pasar a un developer", sesionDeveloper, null],
    ["rechaza a un gerente y lo manda a su primer programa", sesionGerente, "/p/programa-a/hub"],
    ["rechaza a un closer y lo manda a su vista", sesionCloser, "/mi-espacio"],
    ["manda al login a quien no tiene sesion", null, "/login"],
  ])("%s", async (_nombre, sesion, esperado) => {
    auth.mockResolvedValue(sesion);
    programasVisibles.mockResolvedValue([{ id: "p-1", slug: "programa-a", nombre: "Programa A" }]);
    expect(await destinoDe(RUTA)).toBe(esperado);
  });
});

/**
 * La bitacora (ticket 076) es exclusiva del developer, y se prueba FORJANDO la peticion: se
 * invoca la pagina real con filtros en la URL, como lo haria alguien que adivina la ruta,
 * desde cada sesion que no deberia entrar. La guarda corre antes de leer un filtro: la
 * consulta ni se llama.
 */
describe("bitacora /nerd-stats/bitacora (ticket 076)", () => {
  const FILTROS = { usuario: "sistema", tabla: "deals", desde: "2026-09-01", hasta: "2026-09-30", pagina: "2" };

  async function correr(sesion: unknown, vista?: string): Promise<string | null> {
    auth.mockResolvedValue(sesion);
    ponerVista(vista);
    paginaDeBitacora.mockClear();
    opcionesDeBitacora.mockClear();
    const modulo = (await import("@/app/(app)/nerd-stats/bitacora/page")) as {
      default: (props: { searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
    };
    try {
      await modulo.default({ searchParams: Promise.resolve(FILTROS) });
      return null;
    } catch (e) {
      if (e instanceof Redireccion) return e.destino;
      throw e;
    }
  }

  it("un gerente con filtros forjados es rebotado y la consulta no corre", async () => {
    programasVisibles.mockResolvedValue([{ id: "p-1", slug: "programa-a", nombre: "Programa A" }]);
    expect(await correr(sesionGerente)).toBe("/p/programa-a/hub");
    expect(paginaDeBitacora).not.toHaveBeenCalled();
    expect(opcionesDeBitacora).not.toHaveBeenCalled();
  });

  it("un closer con filtros forjados es rebotado y la consulta no corre", async () => {
    expect(await correr(sesionCloser)).toBe("/mi-espacio");
    expect(paginaDeBitacora).not.toHaveBeenCalled();
  });

  it("un developer en vista gerente tampoco entra: la vista estrecha la guarda (ticket 028)", async () => {
    programasVisibles.mockResolvedValue([{ id: "p-1", slug: "programa-a", nombre: "Programa A" }]);
    expect(await correr(sesionDeveloper, "gerente")).not.toBeNull();
    expect(paginaDeBitacora).not.toHaveBeenCalled();
  });

  it("sin sesion va al login", async () => {
    expect(await correr(null)).toBe("/login");
    expect(paginaDeBitacora).not.toHaveBeenCalled();
  });

  it("el developer entra y la consulta recibe los filtros validados de la URL", async () => {
    expect(await correr(sesionDeveloper)).toBeNull();
    expect(paginaDeBitacora).toHaveBeenCalledTimes(1);
    expect((paginaDeBitacora.mock.calls[0] as unknown[])[0]).toEqual({
      usuario: "sistema",
      tabla: "deals",
      desde: "2026-09-01",
      hasta: "2026-09-30",
      pagina: 2,
    });
  });
});

describe("token vaciado", () => {
  it("una sesion sin id no entra a una pagina de gerente", async () => {
    // Es lo que deja el callback jwt cuando el usuario fue desactivado (S-02/S-03).
    auth.mockResolvedValue({ user: { id: "", email: "x@y.co", rol: null, closerId: null } });
    expect(await destinoDe("@/app/(app)/ajustes/page")).toBe("/login");
  });
});

/** Una ficha minima, suficiente para que la pagina renderice en los tests. */
const FICHA_VACIA = {
  id: "3f8a1c2e-0000-4000-8000-000000000001",
  programId: "p-1",
  nombre: "Lead de Prueba",
  email: "lead@correo.co",
  telefono: null,
  entrada: "formulario",
  calificacion: null,
  leadQuality: null,
  leadValue: null,
  numAplicaciones: 1,
  fechaPrimeraAplicacion: null,
  fechaUltimaAplicacion: null,
  creadoEn: new Date("2026-09-01T12:00:00Z"),
  unidoPorTelefono: false,
  soloParciales: false,
  envios: [],
  contactos: [],
  deals: [],
  compras: [],
};

describe("la ficha del lead /p/[programa]/leads/[id] (ticket 073)", () => {
  const ID = "3f8a1c2e-0000-4000-8000-000000000001";
  async function abrir(id = ID) {
    const { default: pagina } = await import("@/app/(app)/p/[programa]/leads/[id]/page");
    return pagina({ params: Promise.resolve({ programa: "programa-a", id }) });
  }

  it("sin sesión no consulta ni revela el programa", async () => {
    auth.mockResolvedValue(null);
    await expect(abrir()).rejects.toBeInstanceOf(Redireccion);
    expect(programaVisiblePorSlug).not.toHaveBeenCalled();
    expect(fichaDeLead).not.toHaveBeenCalled();
  });

  it("un programa fuera del alcance es 404 antes de leer el lead", async () => {
    auth.mockResolvedValue(sesionCloser);
    programaVisiblePorSlug.mockResolvedValue(null);
    await expect(abrir()).rejects.toBeInstanceOf(NoEncontrado);
    expect(fichaDeLead).not.toHaveBeenCalled();
  });

  it.each([sesionGerente, sesionCloser, sesionDeveloper, sesionCustomerSuccess])("cada rol abre la ficha de su programa", async (sesion) => {
    auth.mockResolvedValue(sesion);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
    await expect(abrir()).resolves.toBeTruthy();
    // La consulta recibe el programa de la URL ya validado: un lead de otro programa sale null.
    expect(fichaDeLead).toHaveBeenCalledWith(expect.anything(), "p-1", ID);
  });

  // Falla si la ficha del lead vuelve a abrirse por la lista de roles (el paid trafficker con «Opera
  // como closer» rebotaba aunque trabajara al lead) o si la abre en un programa donde no tiene membresía.
  it("el paid trafficker con «Opera como closer» la abre donde tiene membresía; sin ella es 404 (ADR 0149)", async () => {
    const sesion = { user: { ...sesionPaidTrafficker.user, operaComoCloser: true } };
    auth.mockResolvedValue(sesion);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
    esDuenoPosible.mockResolvedValue(true);
    await expect(abrir()).resolves.toBeTruthy();
    expect(esDuenoPosible).toHaveBeenCalledWith(expect.anything(), "p-1", sesion.user.id);

    esDuenoPosible.mockResolvedValue(false);
    fichaDeLead.mockClear();
    await expect(abrir()).rejects.toBeInstanceOf(NoEncontrado);
    expect(fichaDeLead).not.toHaveBeenCalled();
  });

  it("para customer success oculta los enlaces crudos de los envíos", async () => {
    auth.mockResolvedValue(sesionCustomerSuccess);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
    fichaDeLead.mockResolvedValue({
      ...FICHA_VACIA,
      envios: [{
        id: "envio-1",
        numero: 1,
        esParcial: false,
        empezoComoParcial: null,
        fecha: new Date("2026-09-01T12:00:00Z"),
        fechaEsDeLlegada: false,
        calificacion: null,
        fuente: "Typeform",
        canal: "Sin UTM",
        campos: [{ campo: "Agenda aquí tu entrevista", valor: { tipo: "valor", texto: "https://calendly.com/reunion/invitees/abc" } }],
        cambios: null,
      }],
    });

    const html = renderToStaticMarkup(await abrir());
    expect(html).not.toContain("https://calendly.com/reunion/invitees/abc");
  });

  it("un lead de otro programa o inexistente es 404", async () => {
    auth.mockResolvedValue(sesionGerente);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
    fichaDeLead.mockResolvedValue(null);
    await expect(abrir()).rejects.toBeInstanceOf(NoEncontrado);
  });

  it("un id que no es uuid es 404 y nunca llega a la base", async () => {
    auth.mockResolvedValue(sesionGerente);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
    await expect(abrir("lead@correo.co")).rejects.toBeInstanceOf(NoEncontrado);
    expect(fichaDeLead).not.toHaveBeenCalled();
  });
});

describe("la tab Leads /p/[programa]/leads (ticket 170)", () => {
  async function abrir(busqueda: Record<string, string> = {}) {
    const { default: pagina } = await import("@/app/(app)/p/[programa]/leads/page");
    return pagina({ params: Promise.resolve({ programa: "programa-a" }), searchParams: Promise.resolve(busqueda) });
  }

  beforeEach(() => {
    leadsDelPrograma.mockReset();
    leadsDelPrograma.mockResolvedValue({ total: 1, filas: [{
  id: "3f8a1c2e-0000-4000-8000-000000000001",
  nombre: "Ana",
  email: "ana@correo.co",
  telefono: "3001234567",
  calificacion: null,
  leadQuality: "High",
  leadValue: null,
  fechaUltimaAplicacion: new Date("2026-10-01T15:00:00Z"),
  numAplicaciones: 1,
  tieneDeal: true,
  soloParciales: false,
  correosSinConfirmar: 0,
  etapa: "calificado",
  canal: "facebook / paid_social",
}] });
    posiblesDuplicadosDelPrograma.mockReset();
    posiblesDuplicadosDelPrograma.mockResolvedValue({ total: 0, filas: [] });
  });

  it("un programa fuera del alcance es 404 antes de leer los leads", async () => {
    auth.mockResolvedValue(sesionCloser);
    programaVisiblePorSlug.mockResolvedValue(null);
    await expect(abrir()).rejects.toBeInstanceOf(NoEncontrado);
    expect(leadsDelPrograma).not.toHaveBeenCalled();
  });

  // Falla si la lista vuelve a pedir la operación (customer success rebotaba), si le ofrece decidir duplicados, aun con la URL
  // forjada, o si le muestra el enlace de la cita que su ficha ya le oculta.
  it("customer success la abre sin duplicados ni enlaces de citas, y sin membresía es 404", async () => {
    auth.mockResolvedValue(sesionCustomerSuccess);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
    const enlace = "https://calendly.com/reunion/invitees/abc";
    const { respuestasDelUltimoEnvio } = await import("@/lib/queries/leads");
    const listaPara = async (sesion: unknown) => {
      auth.mockResolvedValue(sesion);
      vi.mocked(respuestasDelUltimoEnvio).mockResolvedValueOnce(new Map([["3f8a1c2e-0000-4000-8000-000000000001", { "Tu cita": enlace }]]));
      const arbol = await abrir();
      return { lista: JSON.stringify(buscarElemento(arbol, "ListaLeads")?.props), pestanas: JSON.stringify(buscarElemento(arbol, "Pestanas")?.props) };
    };
    const gerente = await listaPara(sesionGerente);
    expect(gerente.lista).toContain(enlace);
    expect(gerente.pestanas).toContain("Posibles duplicados");
    const cs = await listaPara(sesionCustomerSuccess);
    expect(cs.lista).toContain("ana@correo.co");
    expect(cs.lista).not.toContain(enlace);
    expect(cs.pestanas).not.toContain("Posibles duplicados");
    expect(buscarElemento(await abrir({ seccion: "duplicados" }), "ListaLeads")).not.toBeNull();

    programaVisiblePorSlug.mockResolvedValue(null);
    leadsDelPrograma.mockClear();
    await expect(abrir()).rejects.toBeInstanceOf(NoEncontrado);
    expect(leadsDelPrograma).not.toHaveBeenCalled();
  });

  it.each<Record<string, string>>([{}, { vista: "tabla" }, { vista: "inventada" }])("pinta tarjetas o tabla sin romperse (%o)", async (busqueda) => {
    auth.mockResolvedValue(sesionGerente);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
    await expect(abrir(busqueda)).resolves.toBeTruthy();
    // La vista no es un filtro: la consulta no la recibe.
    expect(leadsDelPrograma).toHaveBeenCalledWith(expect.anything(), "p-1", expect.not.objectContaining({ vista: expect.anything() }));
  });
});

describe("la lista de una cifra respeta la frontera del dashboard (137)", () => {
  async function abrir(busqueda: Record<string, string | string[]> = { metrica: "agendas" }) {
    const { default: pagina } = await import("@/app/(app)/p/[programa]/hub/lista/page");
    return pagina({ params: Promise.resolve({ programa: "programa-a" }), searchParams: Promise.resolve(busqueda) });
  }

  beforeEach(() => {
    vistaDeLista.mockReset();
    vistaDeLista.mockResolvedValue({
      lista: { filas: [], grupos: [], disponible: true, subtotal: { cantidad: 0, caja: [] } },
      periodo: VISTA_VACIA.periodo,
      claveCloser: null,
    });
  });

  it("sin sesión no consulta ni revela el programa", async () => {
    auth.mockResolvedValue(null);
    await expect(abrir()).rejects.toBeInstanceOf(Redireccion);
    expect(programaVisiblePorSlug).not.toHaveBeenCalled();
    expect(vistaDeLista).not.toHaveBeenCalled();
  });

  it("un programa ajeno devuelve 404 antes de consultar filas", async () => {
    auth.mockResolvedValue(sesionGerente);
    programaVisiblePorSlug.mockResolvedValue(null);
    await expect(abrir()).rejects.toBeInstanceOf(NoEncontrado);
    expect(vistaDeLista).not.toHaveBeenCalled();
  });

  it("CIERRA la lista con 404 a un closer (cae con el Dashboard, ticket 224, ADR 0082)", async () => {
    auth.mockResolvedValue(sesionCloser);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", nombre: "Programa A" });
    await expect(abrir()).rejects.toBeInstanceOf(NoEncontrado);
    expect(vistaDeLista).not.toHaveBeenCalled();
  });

  it("CIERRA una lista comercial genérica con 404 a un paid trafficker", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", nombre: "Programa A" });
    await expect(abrir()).rejects.toBeInstanceOf(NoEncontrado);
    expect(vistaDeLista).not.toHaveBeenCalled();
  });

  it("Pauta ve el nombre y etapa en pauta_meta como texto plano, sin Closer ni Deal", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
    vistaDeLista.mockResolvedValue({
      lista: {
        filas: [{ id: "envio-1", dealId: "deal-1", fecha: "2026-10-01", closer: "Andrea", claveCloser: "u-2",
          etapa: "agendado", antiguedad: 1, bucket: "0-7", moneda: "USD", monto: 500, concepto: null, nota: null,
          cantidad: 1, persona: { nombre: "Lead de Pauta", leadId: "lead-1" }, ultimaActividad: "2026-10-02" }],
        grupos: [], disponible: true, subtotal: { cantidad: 1, caja: [] }, pagina: 1, programId: "p-1",
      },
      periodo: VISTA_VACIA.periodo,
      claveCloser: null,
    });
    const html = renderToStaticMarkup(await abrir({ metrica: "pauta_meta", nivel: "total", paso: "registro" }));
    expect(html).toContain("Lead de Pauta");
    expect(html).not.toMatch(/<a[^>]*>Lead de Pauta<\/a>/);
    expect(html).not.toContain(">Closer<");
    expect(html).not.toContain(">Deal<");
    expect(html).not.toContain("Andrea");
    expect(html).not.toContain("USD 500");
  });

  it("Pauta no abre la escalera sin filtros de origen", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
    await expect(abrir({ metrica: "escalera" })).rejects.toBeInstanceOf(NoEncontrado);
    expect(vistaDeLista).not.toHaveBeenCalled();
  });

  it("No agendaron da 404 al closer fuera de su alcance y a Pauta", async () => {
    auth.mockResolvedValue(sesionCloser);
    programaVisiblePorSlug.mockResolvedValue(null);
    await expect(abrir({ metrica: "no_agendaron" })).rejects.toBeInstanceOf(NoEncontrado);
    expect(vistaDeLista).not.toHaveBeenCalled();

    auth.mockResolvedValue(sesionPaidTrafficker);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", nombre: "Programa A" });
    await expect(abrir({ metrica: "no_agendaron" })).rejects.toBeInstanceOf(NoEncontrado);
    expect(vistaDeLista).not.toHaveBeenCalled();
  });

  it("No agendaron muestra nombres al closer con membresía activa", async () => {
    auth.mockResolvedValue(sesionCloser);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
    vistaDeLista.mockResolvedValue({
      lista: {
        filas: [{ id: "registro", dealId: "deal-1", fecha: "2026-09-10", ultimaActividad: "2026-09-11", closer: "Andrea", claveCloser: "u-2", etapa: "calificado", antiguedad: 1, bucket: "0-7", moneda: null, monto: null, cantidad: 1, persona: { nombre: "Persona visible", leadId: "lead-1" } }],
        grupos: [], disponible: true, subtotal: { cantidad: 1, caja: [] },
      },
      periodo: VISTA_VACIA.periodo,
      claveCloser: null,
    });
    const pagina = await abrir({ metrica: "no_agendaron" });
    expect(textoDelArbol(pagina)).toContain("Persona visible");
    expect(vistaDeLista).toHaveBeenCalledWith(expect.objectContaining({ programId: "p-1", metrica: "no_agendaron" }));
  });

  it.each(["registros", "agendas_creadas"])("permite al paid trafficker abrir %s desde Origen", async (metrica) => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", nombre: "Programa A" });
    await expect(abrir({ metrica })).resolves.toBeTruthy();
    expect(vistaDeLista).toHaveBeenCalledWith(expect.objectContaining({ programId: "p-1", metrica }));
  });

  it("rechaza a un closer y el filtro de closer forjado por pauta en registros", async () => {
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", nombre: "Programa A" });
    auth.mockResolvedValue(sesionCloser);
    await expect(abrir({ metrica: "registros" })).rejects.toBeInstanceOf(NoEncontrado);
    auth.mockResolvedValue(sesionPaidTrafficker);
    await expect(abrir({ metrica: "registros", closer: "a".repeat(64) })).rejects.toBeInstanceOf(NoEncontrado);
    expect(vistaDeLista).not.toHaveBeenCalled();
  });

  it.each([sesionGerente, sesionDeveloper])("permite a quien administra dentro de su alcance", async (sesion) => {
    auth.mockResolvedValue(sesion);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", nombre: "Programa A" });
    await expect(abrir({ metrica: "shows", periodo: "ayer", pagina: "2" })).resolves.toBeTruthy();
    expect(vistaDeLista).toHaveBeenCalledWith(expect.objectContaining({ programId: "p-1", metrica: "shows", pagina: 2 }));
  });

  it.each<Record<string, string | string[]>>([{ metrica: "inventada" }, { metrica: "caja", pagina: "0" }, { metrica: "caja", closer: "un-nombre" }, { metrica: ["caja", "leads"] }])("rechaza filtros inválidos sin consultar", async (busqueda) => {
    auth.mockResolvedValue(sesionGerente);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", nombre: "Programa A" });
    await expect(abrir(busqueda)).rejects.toBeInstanceOf(NoEncontrado);
    expect(vistaDeLista).not.toHaveBeenCalled();
  });

  it("un código de closer desconocido no ensancha la lista", async () => {
    auth.mockResolvedValue(sesionGerente);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", nombre: "Programa A" });
    vistaDeLista.mockResolvedValue(null);
    await expect(abrir({ metrica: "caja", closer: "a".repeat(64) })).rejects.toBeInstanceOf(NoEncontrado);
  });
});

describe("la ruta que abre un archivo", () => {
  // Falla si `consulta` abre un RUT o un comprobante con el enlace directo, aunque la ficha no se lo muestre (589).
  it.each([
    ["gerente", 307, sesionGerente],
    ["consulta", 404, sesionConsulta],
  ] as const)("a %s le responde %i", async (_nombre, estado, sesion) => {
    auth.mockResolvedValue(sesion);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
    const { GET } = await import("@/app/(app)/p/[programa]/archivos/[id]/route");
    const id = "3f8a1c2e-0000-4000-8000-000000000001";
    const respuesta = await GET(new Request(`https://crm.test/p/programa-a/archivos/${id}`), { params: Promise.resolve({ programa: "programa-a", id }) });
    expect(respuesta.status).toBe(estado);
  });
});

describe("CSV anonimizado de citas de Pauta (350)", () => {
  async function pedir(sesion: typeof sesionGerente | typeof sesionPaidTrafficker | typeof sesionCloser) {
    auth.mockResolvedValue(sesion);
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: "programa-a", nombre: "Programa A" });
    const { GET } = await import("@/app/(app)/p/[programa]/hub/pauta-citas.csv/route");
    return GET(new Request("https://crm.test/p/programa-a/hub/pauta-citas.csv?a_desde=2026-10-01&a_hasta=2026-10-31"), {
      params: Promise.resolve({ programa: "programa-a" }),
    });
  }

  it.each([
    ["paid trafficker", sesionPaidTrafficker],
    ["gerente", sesionGerente],
  ])("responde 200 a %s con la cabecera anónima", async (_nombre, sesion) => {
    const respuesta = await pedir(sesion);
    expect(respuesta.status).toBe(200);
    const cabecera = (await respuesta.text()).replace(/^\uFEFF/, "").split("\r\n")[0];
    expect(cabecera).toBe(COLUMNAS_CSV_CITAS_PAUTA.join(","));
  });

  it("responde 403 a un closer", async () => {
    expect((await pedir(sesionCloser)).status).toBe(403);
  });
});

/**
 * Ticket 102: el paid trafficker entra al Dashboard de sus programas (todos, ADR 0052 enmendado
 * el 5-oct) sin el trabajo del equipo comercial. Se decide en el servidor: el closer de la URL se
 * ignora, las cifras llegan sin lista y la sección se arma con `veEquipo` en falso. Las listas de
 * deals, llamadas y abonos y "todos los programas" lo rechazan aunque forje la URL.
 */
describe("el paid trafficker en el Dashboard (ticket 102)", () => {
  const SLUG = "programa-a";
  const BETO = "6f1c2a9e-3b4d-4c5e-8f70-1a2b3c4d5e6f";

  async function renderizar(busqueda: Record<string, string>) {
    const { default: pagina } = await import(/* @vite-ignore */ RUTA_PROGRAMA) as {
      default: (props: { params: Promise<{ programa: string }>; searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
    };
    const arbol = await pagina({ params: Promise.resolve({ programa: SLUG }), searchParams: Promise.resolve(busqueda) });
    // El cuerpo del Hub llega por streaming (detrás de <Suspense>): aquí se ejecuta como lo haría React.
    const cuerpo = buscarElemento(arbol, "CuerpoDelHub") as { type: (props: unknown) => Promise<unknown>; props: unknown } | null;
    return cuerpo ? [arbol, await cuerpo.type(cuerpo.props)] : arbol;
  }

  beforeEach(() => {
    programaVisiblePorSlug.mockResolvedValue({ id: "p-1", slug: SLUG, nombre: "Programa A" });
  });

  it("entra al dashboard de su programa y el closer de la URL no lo acota", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    expect(await correrPrograma(SLUG, { closer: BETO })).toBe("paso");
    expect(armarVistaDelDashboard.mock.calls.at(-1)![0]).toMatchObject({ programId: "p-1", claveCloser: null });
  });


  /** Un detalle de cifra con lista, desglose por closer y enlace: lo que `sinListas` tiene que vaciar. */
  const detalleConLista = () => ({
    resumen: { programId: "p-1", disponible: true, subtotal: { cantidad: 3, caja: [] }, grupos: [{ closer: "Ana" }] },
    desgloses: { porCloser: [{ etiqueta: "Ana", cantidad: 3, caja: [] }], porEtapa: [], porAntiguedad: [] },
    href: "/p/programa-a/hub/lista?metrica=cierres",
  });
  type ConComparativo = { comparativo: Record<string, Record<string, ReturnType<typeof detalleConLista>>> };

  it("en Comercial el comparativo llega sin lista ni closer", async () => {
    detallesDeOperacion.mockResolvedValueOnce({ comparativo: { "u-ana": { cierres: detalleConLista() } }, embudo: {} } as never);
    auth.mockResolvedValue(sesionPaidTrafficker);
    const arbol = await renderizar({ seccion: "comercial" });
    const seccion = buscarElemento(arbol, "DashboardPrograma");
    expect(seccion?.props).toMatchObject({ seccion: "operacion", veEquipo: false });
    const cierres = (seccion?.props.detallesOperacion as ConComparativo).comparativo["u-ana"].cierres;
    expect(cierres.href).toBe("");
    expect(cierres.resumen).toMatchObject({ disponible: false, grupos: [] });
    expect(JSON.stringify(seccion?.props.detallesOperacion)).not.toContain("Ana");
  });

  it("en Dinero se arma sin equipo (sin comisión ni enlaces a las cohortes)", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    comisionesPorCloser.mockClear();
    const arbol = await renderizar({ seccion: "dinero" });
    expect(buscarElemento(arbol, "DashboardPrograma")?.props).toMatchObject({ seccion: "dinero" });
    // Falla si la comisión por línea (527) se lee para pauta: esconder la tarjeta no basta, el dato no sale del servidor.
    expect(comisionesPorCloser).not.toHaveBeenCalled();
    expect(buscarElemento(arbol, "ComisionPorCloser")).toBeNull();
  });

  it.each(["comercial", "dinero"])("al gerente, %s le llega con equipo y con sus listas", async (pestana) => {
    detallesDeOperacion.mockResolvedValueOnce({ comparativo: { "u-ana": { cierres: detalleConLista() } }, embudo: {}, semanas: [], proximas: [] } as never);
    auth.mockResolvedValue(sesionGerente);
    const seccion = buscarElemento(await renderizar({ seccion: pestana }), "DashboardPrograma");
    if (pestana === "comercial") {
      expect(seccion?.props.veEquipo).toBe(true);
      expect((seccion?.props.detallesOperacion as ConComparativo).comparativo["u-ana"].cierres.href).toBe(detalleConLista().href);
    } else {
      expect(seccion?.props.comisionPorCloser).toBeTruthy();
    }
  });

  it("cada productor de listas recibe el origen exacto de Comercial", async () => {
    auth.mockResolvedValue(sesionGerente);
    const { urlDeLista } = await vi.importActual<typeof import("@/lib/queries/vista-metrica")>("@/lib/queries/vista-metrica");
    const origen = `/p/${SLUG}/hub?seccion=comercial&rango=semana`;
    detallesDelDashboard.mockResolvedValueOnce(({
      cierres: {
        ...detalleConLista(),
        href: urlDeLista({
          slug: SLUG,
          metrica: "cierres",
          periodo: { preset: "custom", a: { desde: "2026-10-20", hasta: "2026-10-24" }, b: null },
          origen,
        }),
      },
    } as never));

    const comercial = await renderizar({ seccion: "comercial", rango: "semana" });
    const props = buscarElemento(comercial, "DashboardPrograma")?.props;
    const hrefs = Object.values(props?.detalles as Record<string, { href: string }>).map((detalle) => detalle.href);
    expect(hrefs).not.toHaveLength(0);
    for (const href of hrefs.filter((href) => href.includes("/hub/lista"))) {
      expect(href).toContain(`desde=${encodeURIComponent(origen)}`);
    }

    const seccionPauta = buscarElemento(await renderizar({ seccion: "pauta", rango: "semana" }), "SeccionPauta");
    expect(seccionPauta?.props.origen).toBe(`/p/${SLUG}/hub?seccion=pauta&rango=semana`);
  });

  it("?seccion=origen redirige a Pauta conservando la URL y cae en la vista Canal (412)", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    const destino = async (busqueda: Record<string, string>) => {
      try { await renderizar(busqueda); return null; } catch (e) { return e instanceof Redireccion ? e.destino : Promise.reject(e); }
    };
    expect(await destino({ seccion: "origen", rango: "semana" })).toBe(`/p/${SLUG}/hub?seccion=pauta&rango=semana&ver_por=canal&vista=calidad`);
    expect(await destino({ seccion: "origen", ver_por: "campana" })).toBe(`/p/${SLUG}/hub?seccion=pauta&ver_por=campana&vista=calidad`);
  });

  it("?seccion=hoy redirige a Comercial con periodo Hoy y sin fecha", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    const destino = async (busqueda: Record<string, string>) => {
      try { await renderizar(busqueda); return null; } catch (e) { return e instanceof Redireccion ? e.destino : Promise.reject(e); }
    };
    expect(await destino({ seccion: "hoy", fecha: "2026-11-01" })).toBe(`/p/${SLUG}/hub?seccion=comercial&periodo=hoy`);
    expect(await destino({ seccion: "hoy", rango: "semana" })).toBe(`/p/${SLUG}/hub?seccion=comercial&rango=semana`);
  });

  /** Lo que cada tarjeta de Gráficas le entrega al navegador. */
  async function tarjetasDeGraficas(nombres = ["CuposVendidos", "Vendido", "EntroACaja"], busqueda: Record<string, string> = { seccion: "graficas" }) {
    type Componente = { type: (props: unknown) => unknown; props: Record<string, unknown> };
    const bloque = buscarElemento(await renderizar(busqueda), "GraficasDelHub") as Componente;
    const arbol = bloque.type(bloque.props);
    return Promise.all(nombres.map(async (nombre) => {
      const tarjeta = buscarElemento(arbol, nombre) as Componente;
      return (await tarjeta.type(tarjeta.props) as Componente).props as {
        punto?: unknown; nota?: string;
        grupos?: { clave: string; etiqueta: string; cantidad: number; detalle?: string; enlace: string | null; resumen: { claveCloser: string | null } | null }[];
        series: { clave: string; valores: (number | null)[]; resumenes?: ({ metrica: string; soloCupo: boolean; moneda: string | null } | null)[] }[];
      };
    }));
  }

  // Falla si los enlaces, los registros o la acción del punto viajan al navegador de pauta y solo se esconden.
  // Y si recibe los datos por closer de «¿Quién?»: el servidor no los lee, no basta con no dibujarlos.
  it("en Gráficas pauta recibe las cifras sin enlaces ni registros, y sin pagar las tarjetas del Hub", async () => {
    detallesDelDashboard.mockClear();
    embudoPorCloser.mockClear();
    auth.mockResolvedValue(sesionPaidTrafficker);
    const tarjetas = await tarjetasDeGraficas(["CuposVendidos", "Vendido", "EntroACaja", "DealsPorCanal", "AgendasYRealizadas", "ResultadoDeLasCitas", "DealsPorEtapa",
      "CuandoCierran", "CompromisosPorVencimiento", "PorCobrarHoy"]);
    expect(tarjetas).toHaveLength(10);
    expect(embudoPorCloser).not.toHaveBeenCalled();
    expect(buscarElemento(await renderizar({ seccion: "graficas" }), "GraficasDelHub")?.props.porCloser).toBeNull();
    for (const tarjeta of tarjetas) {
      expect(tarjeta.punto).toBeUndefined();
      expect(JSON.stringify(tarjeta.series ?? tarjeta.grupos)).not.toMatch(/enlaces|resumenes|"resumen":\{|hub\/lista/);
    }
    expect(detallesDelDashboard).not.toHaveBeenCalled();
    auth.mockResolvedValue(sesionCloser);
    expect(await correrPrograma(SLUG, { seccion: "graficas" })).toBe("notFound");
  });

  // Falla si el clic en Vendido abre la lista filtrada por cupo, o la de SKUs, que no trae el dinero del punto.
  it("en Gráficas cada punto del gerente dice qué registros abre", async () => {
    auth.mockResolvedValue(sesionGerente);
    const puntos = (await tarjetasDeGraficas()).map((tarjeta) => tarjeta.series[0].resumenes?.[0]);
    expect(puntos).toMatchObject([
      { metrica: "skus_vendidos", soloCupo: true, moneda: null },
      { metrica: "contratado", soloCupo: false, moneda: null },
      { metrica: "caja", soloCupo: false, moneda: "USD" },
    ]);
  });

  // Falla si «Cuándo cierran» pierde un grupo de cierre: sus tramos dejarían de sumar Ventas (y «sin llamada» desaparecería).
  it("en Gráficas los grupos de «Cuándo cierran» suman las ventas del periodo", async () => {
    auth.mockResolvedValue(sesionGerente);
    const [cuandoCierran] = await tarjetasDeGraficas(["CuandoCierran"]);
    const ultimos = cuandoCierran.series.map((serie) => serie.valores.findLast((valor) => valor !== null) ?? 0);
    expect(cuandoCierran.series.map((serie) => serie.clave)).toContain("Ventas sin llamada registrada");
    expect(ultimos.reduce((suma, valor) => suma + valor, 0)).toBe(6);
  });

  // Falla si un deal sin saldo calculable entra a un tramo como cero: el tramo contaría un deal que no se puede medir.
  it("en Gráficas «Por cobrar hoy» deja aparte los saldos no calculables", async () => {
    auth.mockResolvedValue(sesionGerente);
    const [porCobrar] = await tarjetasDeGraficas(["PorCobrarHoy"]);
    expect(porCobrar.grupos!.reduce((suma, grupo) => suma + grupo.cantidad, 0)).toBe(150);
    expect(porCobrar.grupos!.map((grupo) => grupo.detalle)).toEqual(["1 deal", "1 deal", "0 deals", "0 deals", "0 deals"]);
    expect(JSON.stringify(porCobrar.nota)).toContain("no tienen saldo calculable");
  });

  // Falla si «Deals» por closer pierde a los que no tienen dueño, o si su barra no abre la lista para repartirlos.
  it("en Gráficas «Deals» por closer conserva «Sin dueño» con su lista", async () => {
    auth.mockResolvedValue(sesionGerente);
    const [porCloser] = await tarjetasDeGraficas(["PorCloser"], { seccion: "graficas", por_closer: "deals" });
    const sinDueno = porCloser.grupos!.find((grupo) => grupo.etiqueta === "Sin dueño");
    expect(porCloser.grupos!.reduce((suma, grupo) => suma + grupo.cantidad, 0)).toBe(5);
    expect(sinDueno).toMatchObject({ cantidad: 2, resumen: { claveCloser: "historico:" } });
    expect(sinDueno!.enlace).toContain("metrica=deals_por_dueno");
  });

  // Falla si un error del ritmo tumba Cupos y Vendido, o si se traga sin dejar rastro en el servidor.
  it("sin el ritmo, las gráficas se dibujan y dicen que no se pudo cargar", async () => {
    auth.mockResolvedValue(sesionGerente);
    const error = new Error("ritmo caído");
    leerRitmoEsperado.mockRejectedValueOnce(error);
    const registro = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const [cupos, vendido] = await tarjetasDeGraficas();
    for (const tarjeta of [cupos, vendido]) {
      expect(tarjeta.series).toHaveLength(1);
      expect(tarjeta.nota).toBe("Sin ritmo esperado: no se pudo cargar.");
    }
    expect(registro).toHaveBeenCalledWith(expect.any(String), error);
    registro.mockRestore();
  });

  it("el paid trafficker abre Pauta y el closer recibe 404 (412)", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    expect(await correrPrograma(SLUG, { seccion: "pauta" })).toBe("paso");
    auth.mockResolvedValue(sesionCloser);
    expect(await correrPrograma(SLUG, { seccion: "pauta" })).toBe("notFound");
  });


  it("solo un administrador recibe el atajo a Ventas, con el origen completo y el fragmento al final", async () => {
    const busqueda = { seccion: "objetivos", mes: "2026-10" };
    auth.mockResolvedValue(sesionGerente);
    // El atajo vive en el bloque «¿Vamos a llegar?» que Hoy trae en las secciones 4 y 5 (373).
    const configurarDe = async () => (buscarElemento(await renderizar(busqueda), "Objetivos")?.props.norte as { props: { children: { props: { configurar: unknown } } } }).props.children.props.configurar;
    const delGerente = await configurarDe() as {
      hrefBase: string;
      origen: string;
    };
    expect(enlaceConVueltaAFragmento(delGerente.hrefBase, delGerente.origen, "cohortes")).toBe(
      `/p/${SLUG}/programa?seccion=ventas&desde=${encodeURIComponent(`/p/${SLUG}/hub?seccion=objetivos&mes=2026-10`)}#cohortes`,
    );

    auth.mockResolvedValue(sesionPaidTrafficker);
    expect(await configurarDe()).toBeNull();

    // El closer no puede abrir el Hub desde el 224; por tanto tampoco puede recibir el enlace.
    auth.mockResolvedValue(sesionCloser);
    expect(await correrPrograma(SLUG, busqueda)).toBe("notFound");
  });

  it("la lista detrás de una cifra lo rechaza aunque forje la URL, sin consultar filas", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    vistaDeLista.mockReset();
    const { default: pagina } = await import("@/app/(app)/p/[programa]/hub/lista/page");
    // Desde el ticket 224 la lista se cierra con 404 (antes redirigía): sigue sin ser suya,
    // ahora porque la guarda es `esAdministrador` (ni closer ni paid trafficker la ven).
    await expect(
      pagina({ params: Promise.resolve({ programa: SLUG }), searchParams: Promise.resolve({ metrica: "agendas" }) }),
    ).rejects.toBeInstanceOf(NoEncontrado);
    expect(vistaDeLista).not.toHaveBeenCalled();
  });

  it("'todos los programas' no es suyo: 404 sin armar la vista (la misma guarda que el Hub, HUB-1)", async () => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    cargarDatosDelHubDeTodos.mockClear();
    expect(await correrTodos()).toBe("notFound");
    expect(cargarDatosDelHubDeTodos).not.toHaveBeenCalled();
  });

  it.each([
    "@/app/(app)/p/[programa]/deals/page",
    "@/app/(app)/p/[programa]/leads/page",
    "@/app/(app)/p/[programa]/calls/page",
  ])("una tab de deals, leads o llamadas forjada lo redirige: %s", async (ruta) => {
    auth.mockResolvedValue(sesionPaidTrafficker);
    const modulo = (await import(/* @vite-ignore */ ruta)) as {
      default: (props: { params: Promise<{ programa: string }>; searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
    };
    await expect(
      modulo.default({ params: Promise.resolve({ programa: SLUG }), searchParams: Promise.resolve({}) }),
    ).rejects.toBeInstanceOf(Redireccion);
  });
});

/**
 * El customer success (ticket 145) ve los Students y los Leads de los programas donde tiene
 * membresía, y en Students su única acción es el onboarding. Aquí se prueba por el componente real: entra
 * a Students y las demás tabs/páginas lo rechazan aunque forje la URL. La reja de verdad del
 * onboarding (quién marca) vive en `lib/deals/estudiante.ts` y se prueba en
 * `tests/estudiante-del-deal.test.ts`.
 */
describe("el customer success entra a Students y Leads, y a nada más de la operación (ticket 145)", () => {
  const SLUG = "programa-a";
  const PROGRAMA = { id: "p-1", slug: SLUG, nombre: "Programa A" };

  beforeEach(() => {
    // Tiene un programa visible: así una página rechazada lo manda a SUS Students (no al login)
    // y Students renderiza.
    programaVisiblePorSlug.mockResolvedValue(PROGRAMA);
    programasVisibles.mockResolvedValue([PROGRAMA]);
  });

  async function correrStudents(): Promise<"paso" | "notFound" | "login" | "midia"> {
    const modulo = (await import("@/app/(app)/p/[programa]/students/page")) as {
      default: (props: { params: Promise<{ programa: string }>; searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
    };
    try {
      await modulo.default({ params: Promise.resolve({ programa: SLUG }), searchParams: Promise.resolve({}) });
      return "paso";
    } catch (e) {
      if (e instanceof NoEncontrado) return "notFound";
      if (e instanceof Redireccion) return e.destino === "/login" ? "login" : "midia";
      throw e;
    }
  }

  it("entra a Students de un programa donde tiene membresía", async () => {
    auth.mockResolvedValue(sesionCustomerSuccess);
    expect(await correrStudents()).toBe("paso");
    expect(studentsDelPrograma).toHaveBeenCalledWith(expect.anything(), "p-1", expect.anything());
  });

  it("un programa que no ve (sin membresía) es 404, no una pista de que existe", async () => {
    auth.mockResolvedValue(sesionCustomerSuccess);
    programaVisiblePorSlug.mockResolvedValueOnce(null);
    expect(await correrStudents()).toBe("notFound");
  });

  it.each([
    ["Deals", "@/app/(app)/p/[programa]/deals/page"],
    ["Calls", "@/app/(app)/p/[programa]/calls/page"],
    ["Inbox", "@/app/(app)/p/[programa]/inbox/page"],
  ])("una tab %s forjada lo redirige fuera (no la ve)", async (_nombre, ruta) => {
    auth.mockResolvedValue(sesionCustomerSuccess);
    const modulo = (await import(/* @vite-ignore */ ruta)) as {
      default: (props: { params: Promise<{ programa: string }>; searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
    };
    await expect(
      modulo.default({ params: Promise.resolve({ programa: SLUG }), searchParams: Promise.resolve({}) }),
    ).rejects.toBeInstanceOf(Redireccion);
  });

  it("la tab Dashboard forjada le responde 404 (ticket 224, ADR 0082): no ve el tablero", async () => {
    auth.mockResolvedValue(sesionCustomerSuccess);
    const modulo = (await import("@/app/(app)/p/[programa]/hub/page")) as {
      default: (props: { params: Promise<{ programa: string }>; searchParams: Promise<Record<string, string>> }) => Promise<unknown>;
    };
    await expect(
      modulo.default({ params: Promise.resolve({ programa: SLUG }), searchParams: Promise.resolve({}) }),
    ).rejects.toBeInstanceOf(NoEncontrado);
  });

  it("Ajustes (administración) lo rechaza", async () => {
    auth.mockResolvedValue(sesionCustomerSuccess);
    const destino = await destinoDe("@/app/(app)/ajustes/page");
    expect(destino).not.toBeNull();
    expect(destino).not.toBe("/ajustes");
  });
});
