import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Session } from "next-auth";
import { abrirSolicitud } from "./helpers/memoria-por-solicitud";
import type { ProgramaVisible } from "@/lib/auth/alcance";
import {
  calls,
  changeLog,
  colecciones,
  coleccionesVideos,
  creadores,
  crudos,
  cuentasPublicitarias,
  dealEtapaHistorial,
  deals,
  gastoPauta,
  grabaciones,
  guiones,
  leads,
  miembrosPrograma,
  oauthClientes,
  pautaObjetos,
  programs,
  sources,
  submissions,
  tiposPieza,
  users,
} from "@/lib/db/schema";
import { UTM_MEDIUM_CONTENIDO } from "@/lib/atribucion/canal";
import { medir, type ResumenDeCosto } from "@/lib/db/medidor";
import { claveDe, unaVezPorSolicitud } from "@/lib/db/por-solicitud";
import type { Db } from "@/lib/db/tipos";
import { cargarDatosDeMiEspacio } from "@/lib/mi-espacio/cargar-datos";
import { cargarDatosDelMarco } from "@/lib/navegacion/cargar-datos-del-marco";
import { SECCIONES } from "@/lib/mi-espacio/secciones";
import { cargarDatosDelHubDeTodos } from "@/lib/hub-todos/cargar-datos";
import { cargarDatosDeCatalogos } from "@/lib/ajustes/catalogos/cargar-datos";
import { cargarDatosDeMigracion } from "@/lib/ajustes/migracion/cargar-datos";
import { cargarDatosDeSalud } from "@/lib/ajustes/salud/cargar-datos";
import { cargarDatosDeUsuarios } from "@/lib/ajustes/usuarios/cargar-datos";
import { cargarDatosDeListaDelHub } from "@/lib/hub-todos/lista/cargar-datos";
import { cargarColeccion, cargarColecciones } from "@/lib/media/cargar-colecciones";
import { cargarAjustes } from "@/lib/media/cargar-ajustes";
import { cargarDatosDeMedia } from "@/lib/media/cargar-datos";
import { cargarEdicion, cargarMiCola } from "@/lib/media/cargar-edicion";
import { cargarGrabacion, cargarGrabaciones, cargarMisGrabaciones } from "@/lib/media/cargar-grabaciones";
import { cargarInicio } from "@/lib/media/cargar-inicio";
import { cargarPieza } from "@/lib/media/cargar-pieza";
import { cargarTablero } from "@/lib/media/cargar-tablero";
import { cargarSemana } from "@/lib/media/cargar-parrilla";
import { cargarResultados } from "@/lib/media/cargar-resultados";
import { cargarTranscripciones } from "@/lib/media/cargar-transcripciones";
import { cargarPorGrabar } from "@/lib/media/guiones-por-grabar";
import { cargarDatosDeBitacora } from "@/lib/nerd-stats/bitacora/cargar-datos";
import { cargarDatosDeNerdStats } from "@/lib/nerd-stats/cargar-datos";
import { cargarDatosDeCalls } from "@/lib/calls/cargar-datos";
import { cargarDatosDeDeals } from "@/lib/deals/cargar-datos";
import { cargarDatosDeFichaDeDeal } from "@/lib/deals/ficha/cargar-datos";
import { marcarDealVisto } from "@/lib/deals/cambiar-dueno";
import { cargarDatosDeInbox } from "@/lib/inbox/cargar-datos";
import { cargarDatosDeLeads } from "@/lib/leads/cargar-datos";
import { cargarDatosDeFichaDeLead } from "@/lib/leads/ficha/cargar-datos";
import { cargarDatosDeRecursos } from "@/lib/recursos/cargar-datos";
import { cargarDatosDeRedireccionARecursos } from "@/lib/recursos/redireccion/cargar-datos";
import { cargarDatosDeStudents } from "@/lib/students/cargar-datos";
import { cargarDatosDeAutorizacion } from "@/lib/oauth/cargar-datos-de-autorizacion";
import { cargarDatosDePrograma } from "@/lib/programa/cargar-datos";
import { cargarDatosDeListaDelPrograma } from "@/lib/hub-programa/lista/cargar-datos";
import { cargarDatosDelHubDelPrograma } from "@/lib/hub-programa/cargar-datos";
import { resolverPeriodo } from "@/lib/periodo";
import { resolverContextoDeVista, type EntradaDeVista } from "@/lib/queries/vista-dashboard";
import { armarDatosDeObjetivos } from "@/lib/queries/objetivos";
import { ventanaRitmoDeUrl } from "@/lib/queries/proyeccion";
import { rutaDePrograma, type SeccionDelHub, type SeccionDelHubDelPrograma } from "@/lib/nav";
import { origenDeLaPagina } from "@/lib/navegacion/volver";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { piezaEnRedes } from "./helpers/pieza-en-redes";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

// La memoria por solicitud ACTIVA sobre PGlite (en producción la decide `cache` de React).
vi.mock("@/lib/db/por-solicitud", async (importActual) =>
  (await import("./helpers/memoria-por-solicitud")).moduloConMemoria(importActual));

const HOY = "2026-11-15";

interface Sembrado {
  programas: ProgramaVisible[];
  closerId: string;
  leadId: string;
  dealId: string;
}

function sesionCloser(sembrado: Sembrado): Session {
  return { user: { id: sembrado.closerId, email: "closer-paginas@retia.test", name: "Closer paginas", rol: "closer", operaComoCloser: true, closerId: "Closer paginas", alcanceLimitado: true } } as Session;
}

interface Pagina {
  pagina: string;
  tope: number;
  escalaConProgramas: boolean;
  cargar: (db: Db, sembrado: Sembrado) => Promise<unknown>;
}

function datosDelHub(seccion: SeccionDelHub) {
  return (db: Db, sembrado: Sembrado) => cargarDatosDelHubDeTodos(db, {
    programas: sembrado.programas,
    rol: "developer",
    hoy: HOY,
    busqueda: { seccion, periodo: "este_mes" },
    origen: "/hub",
    seccion,
  });
}

function datosDelHubDelPrograma(seccion: SeccionDelHubDelPrograma) {
  return async (db: Db, sembrado: Sembrado) => {
    const programa = sembrado.programas[0]!;
    const esVistaFija = seccion === "objetivos";
    const busqueda = { seccion };
    const base = rutaDePrograma(programa.slug, "hub");
    const origen = origenDeLaPagina(base, busqueda);
    const entradaDeVista: EntradaDeVista = esVistaFija
      ? { programId: programa.id, hoy: HOY, periodo: { preset: "hoy" }, preset: "hoy", claveCloser: null }
      : {
          programId: programa.id,
          hoy: HOY,
          periodo: { preset: "este_mes" },
          filtroDeCohorte: { parametro: undefined },
          preset: "hoy",
          claveCloser: null,
        };
    const contextoPendiente = resolverContextoDeVista(entradaDeVista, db);
    const ventanaRitmo = ventanaRitmoDeUrl(undefined);
    const datosDeObjetivos = esVistaFija
      ? armarDatosDeObjetivos({ programId: programa.id, hoy: HOY, ventanaRitmo, contexto: contextoPendiente }, db)
      : null;
    const contexto = await contextoPendiente;
    const datos = await cargarDatosDelHubDelPrograma(db, {
      programa,
      rol: "developer",
      busqueda,
      seccion,
      hoy: HOY,
      ventanaRitmo,
      entradaDeVista,
      contexto,
      datosDeObjetivos,
      origen,
      configurar: { hrefBase: `/p/${programa.slug}/programa?seccion=ventas`, origen },
    });
    if (datos.seccion === "graficas") {
      await Promise.all([datos.dinero, datos.ritmo, datos.citas, datos.agendas, datos.dealsPorCanal, datos.dealsPorEtapa,
        datos.ventasPorGrupo, datos.noCompraron, datos.compromisos, datos.porCobrar, datos.porCloser]);
    }
    return datos;
  };
}

// Topes del escenario de ESTE test (3 programas sembrados), medidos en el CI. No son comparables con la
// tabla del 437 (dev:local, datos reales). El tope es EXACTO: si una página usa menos, el guardián falla
// con el número nuevo, y se baja en el mismo commit (el trinquete nunca queda holgado).
const PAGINAS = {
  "/hub?seccion=comercial": { pagina: "app/(app)/hub/page.tsx", tope: 160, // +3: las reglas de comisión, una lectura por programa (ADR 0165). 508: tres programas cargan el Hub completo; las ventas del embudo se leen una vez para todos.
    escalaConProgramas: true, cargar: datosDelHub("comercial") },
  "/hub?seccion=pauta": { pagina: "app/(app)/hub/page.tsx", tope: 29, escalaConProgramas: false, cargar: datosDelHub("pauta") }, // 438: la tabla de Pauta de todos, con ROAS y costo por agenda, se lee por conjunto. +1 (417): el plan de inversión de todos los programas, una lectura.
  "/hub?seccion=dinero": { pagina: "app/(app)/hub/page.tsx", tope: 120, escalaConProgramas: true, cargar: datosDelHub("dinero") }, // +3: las reglas de comisión, una lectura por programa.
  "/hub?seccion=objetivos": { pagina: "app/(app)/hub/page.tsx", tope: 93, escalaConProgramas: true, cargar: datosDelHub("objetivos") }, // +3: las reglas de comisión, una lectura por programa.
  "/p/[programa]/hub?seccion=objetivos": { pagina: "app/(app)/p/[programa]/hub/page.tsx", tope: 37, // +1: las reglas de comisión del programa. 506: salen las consultas del reporte que no alimentaban tarjetas de Objetivos.
    escalaConProgramas: false, cargar: datosDelHubDelPrograma("objetivos") },
  "/p/[programa]/hub?seccion=comercial": { pagina: "app/(app)/p/[programa]/hub/page.tsx", tope: 63, // +1: las reglas de comisión del programa. Quedaban 62: El día, tasas, embudo, escalera, motivos y caminos; salen dinero por closer, semanas y deals contra agendas.
    escalaConProgramas: false, cargar: datosDelHubDelPrograma("comercial") },
  "/p/[programa]/hub?seccion=pauta": { pagina: "app/(app)/p/[programa]/hub/page.tsx", tope: 19, escalaConProgramas: false, cargar: datosDelHubDelPrograma("pauta") },
  "/p/[programa]/hub?seccion=dinero": { pagina: "app/(app)/p/[programa]/hub/page.tsx", tope: 49, escalaConProgramas: false, cargar: datosDelHubDelPrograma("dinero") }, // +1: las reglas de comisión del programa. 507: +1, la caja partida por origen (una lectura agrupada).
  "/p/[programa]/hub?seccion=graficas": { pagina: "app/(app)/p/[programa]/hub/page.tsx", tope: 27, escalaConProgramas: false, cargar: datosDelHubDelPrograma("graficas") }, // 577: +10, «Cuándo cierran» (ventas por grupo de cierre, con la escalera que las ubica), «No cerró» (la escalera del periodo), las dos fotos de hoy (compromisos y cartera con sus saldos) y el comparativo por closer con Cupos, Vendido y Deals, sin el grupo de citas de las tasas (`sinTasas`, -2); no crece con deals. 576: +4, deals por canal y por etapa, citas por resultado y agendas por día. Fuera de este cargador queda la lectura de las opciones de canal de la página (+1, memorizada y compartida con resolverCanalDelHub).
  "/mi-espacio (closer)": {
    pagina: "app/(app)/mi-espacio/page.tsx",
    tope: 39, // -1 (534): `opcionesDeFicha` ya no lee las cohortes futuras de destino (Próxima cohorte se retiró). +5 (Mi día, Fase 2a): los pendientes leen el universo del closer una vez (tablero, fechas, abonos, llamadas, Calendly); el costo no crece con deals.
    // +2 (Mi día, Fase 2b): las tasas del mes leen el grupo de citas una vez (citas y días para madurar).
    // +1 (512): el universo del tablero lee los ciclos de las líneas una vez, por lotes; no crece con deals.
    escalaConProgramas: false,
    // Con el marco (layout) en la misma solicitud, como en producción: falla si el layout y la página leen lo mismo por
    // dos caminos (8-dic: los programas visibles, una vez por cada uno).
    cargar: (db, sembrado) => Promise.all([cargarDatosDelMarco(db, {
      userId: sembrado.closerId,
      rol: "closer",
      operaComoCloser: true,
      puedeCambiarVista: false,
    }), cargarDatosDeMiEspacio(db, {
      userId: sembrado.closerId,
      rol: "closer",
      puedeTrabajar: true,
      puedeConectarIa: true,
      puedeCrearToken: true,
      cargarProgramasVisibles: false,
      seccion: SECCIONES.find((seccion) => seccion.id === "mi-dia")!,
      programaPedido: undefined,
      programaPreferido: null,
      busqueda: {},
      hoy: HOY,
      origen: "/mi-espacio",
    })]),
  },
  "/ajustes/catalogos": { pagina: "app/(app)/ajustes/catalogos/page.tsx", tope: 4, escalaConProgramas: false, cargar: (db) => cargarDatosDeCatalogos(db) },
  "/ajustes/migracion": { pagina: "app/(app)/ajustes/migracion/page.tsx", tope: 3, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeMigracion(db, { slugPedido: s.programas[0]!.slug }) },
  "/ajustes/salud": { pagina: "app/(app)/ajustes/salud/page.tsx", tope: 20, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeSalud(db, { slugPedido: s.programas[0]!.slug, hoy: HOY, ahora: new Date(`${HOY}T12:00:00-05:00`), fetchCalendly: async () => new Response("{}") }) },
  "/ajustes/usuarios": { pagina: "app/(app)/ajustes/usuarios/page.tsx", tope: 7, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeUsuarios(db, { userId: s.closerId, rol: "developer" }) },
  "/hub/lista": { pagina: "app/(app)/hub/lista/page.tsx", tope: 6, escalaConProgramas: true, cargar: (db, s) => cargarDatosDeListaDelHub(db, { programas: s.programas, metrica: "leads", periodo: resolverPeriodo({ preset: "este_mes" }, { hoy: HOY }), hoy: HOY, pagina: 1 }) },
  "/media": { pagina: "app/(app)/media/page.tsx", tope: 3, escalaConProgramas: false, cargar: (db, s) => cargarTablero(db, { userId: s.closerId, rol: "developer", pedido: {}, hoy: HOY }) }, // Creadores, tipos y las seis columnas: una sola lectura trae la primera página de cada una y su cuenta. Los números de las pestañas no se miden aquí: son de las diez páginas.
  "/media/ajustes": { pagina: "app/(app)/media/ajustes/page.tsx", tope: 7, escalaConProgramas: false, cargar: (db, s) => cargarAjustes(db, { userId: s.closerId, rol: "developer", hoy: HOY }) }, // Programas, creadores, links fijos, tipos y cuáles se usan, editores, capacidades y tiempos.
  "/media/inicio": { pagina: "app/(app)/media/inicio/page.tsx", tope: 9, escalaConProgramas: false, cargar: (db, s) => cargarInicio(db, { userId: s.closerId, rol: "developer", pedido: {}, hoy: HOY }) }, // +4 (326, 581): piezas de la agenda, tipos, reglas y encargados. Con creadores se suman normas y cambios, dos lecturas para todos. +1 (588): las grabaciones por revisar; en la app es la misma lectura del número de la pestaña, y no suma.
  "/media/edicion": { pagina: "app/(app)/media/edicion/page.tsx", tope: 6, escalaConProgramas: false, cargar: (db, s) => cargarEdicion(db, { userId: s.closerId, rol: "developer", pedido: {}, hoy: HOY }) }, // Creadores, editores, capacidades, las colas, y una página de Por enviar y otra de Por aprobar. +3 (588): el cupo y las dos páginas, que ya no se leen enteras.
  "/edicion": { pagina: "app/(app)/edicion/page.tsx", tope: 2, escalaConProgramas: false, cargar: (db, s) => cargarMiCola(db, { userId: s.closerId, hoy: HOY }) }, // Sus piezas y sus capacidades.
  "/media/grabaciones": { pagina: "app/(app)/media/grabaciones/page.tsx", tope: 5, escalaConProgramas: false, cargar: (db, s) => cargarGrabaciones(db, { userId: s.closerId, rol: "developer", pedido: {}, hoy: HOY }) }, // Creadores, grabaciones y audiovisuales; el escenario no trae ninguna. +2 (588): cuántos guiones sin fecha tiene cada creador, y las confirmadas aparte, que llegan por páginas.
  "/media/parrilla": { pagina: "app/(app)/media/parrilla/page.tsx", tope: 7, escalaConProgramas: false, cargar: (db, s) => cargarSemana(db, { userId: s.closerId, rol: "developer", pedido: {}, hoy: HOY }) }, // La semana, que es la que abre y la más cara (el mes lee lo mismo): lo de Inicio, sin links ni encargados.
  "/media/resultados": { pagina: "app/(app)/media/resultados/page.tsx", tope: 4, escalaConProgramas: false, cargar: (db, s) => cargarResultados(db, { userId: s.closerId, rol: "developer", pedido: {}, hoy: HOY }) }, // Creadores, piezas del mes, encargados y el último mes con piezas. Con piezas, en vez del último mes lee envíos, citas y ventas: una lectura de cada uno.
  "/media/guiones/transcribir": { pagina: "app/(app)/media/guiones/transcribir/page.tsx", tope: 3, escalaConProgramas: false, cargar: (db) => cargarTranscripciones(db, {}) }, // Cuántas tandas, la cola y la página de tandas; con tandas suma su conteo.
  "/media/guiones/colecciones": { pagina: "app/(app)/media/guiones/colecciones/page.tsx", tope: 3, escalaConProgramas: false, cargar: (db, s) => cargarColecciones(db, { userId: s.closerId, rol: "developer", pedido: {} }) }, // Creadores, cuántas colecciones y su página; con colecciones suma sus portadas.
  "/media/guiones/colecciones/[id]": { pagina: "app/(app)/media/guiones/colecciones/[id]/page.tsx", tope: 2, escalaConProgramas: false, cargar: (db, s) => cargarColeccion(db, { userId: s.closerId, rol: "developer", coleccionId: s.dealId, pedido: {} }) }, // Solo mide la que no existe; con filas, abajo en «las fichas de Media».
  "/media/guiones/por-grabar": { pagina: "app/(app)/media/guiones/por-grabar/page.tsx", tope: 5, escalaConProgramas: false, cargar: (db, s) => cargarPorGrabar(db, { userId: s.closerId, rol: "developer", pedido: {}, hoy: HOY }) }, // Creadores, cuántos guiones, su página y las grabaciones a las que se pueden llevar. +1 (588): quién puede grabar, para agendar ahí mismo.
  "/media/grabaciones/[id]": { pagina: "app/(app)/media/grabaciones/[id]/page.tsx", tope: 2, escalaConProgramas: false, cargar: (db, s) => cargarGrabacion(db, { userId: s.closerId, rol: "developer", grabacionId: s.dealId, hoy: HOY }) }, // Solo mide la que no existe: creadores y grabación. Con filas, abajo en «las fichas de Media».
  "/grabaciones": { pagina: "app/(app)/grabaciones/page.tsx", tope: 1, escalaConProgramas: false, cargar: (db, s) => cargarMisGrabaciones(db, { userId: s.closerId, hoy: HOY }) }, // Las suyas.
  "/nerd-stats/bitacora": { pagina: "app/(app)/nerd-stats/bitacora/page.tsx", tope: 6, escalaConProgramas: false, cargar: (db) => cargarDatosDeBitacora(db, { busqueda: {} }) },
  "/nerd-stats": { pagina: "app/(app)/nerd-stats/page.tsx", tope: 16, escalaConProgramas: false, cargar: (db) => cargarDatosDeNerdStats(db) },
  "/recursos": { pagina: "app/(app)/recursos/page.tsx", tope: 1, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeRedireccionARecursos(db, { userId: s.closerId, rol: "closer", operaComoCloser: false }) },
  "/oauth/autorizar": { pagina: "app/oauth/autorizar/page.tsx", tope: 1, escalaConProgramas: false, cargar: (db) => cargarDatosDeAutorizacion(db, { params: { client_id: "https://cliente.paginas.test/cimd", redirect_uri: "https://cliente.paginas.test/callback", response_type: "code", code_challenge_method: "S256", code_challenge: "a".repeat(43) } }) },
  "/p/[programa]/calls": { pagina: "app/(app)/p/[programa]/calls/page.tsx", tope: 8, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeCalls(db, { session: sesionCloser(s), programId: s.programas[0]!.id, busqueda: {} }) }, // -1 (534): `opcionesDeFicha` ya no lee las cohortes futuras de destino (Próxima cohorte se retiró).
  "/p/[programa]/deals": { pagina: "app/(app)/p/[programa]/deals/page.tsx", tope: 23, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeDeals(db, { session: sesionCloser(s), programId: s.programas[0]!.id, busqueda: {}, vistaRecordada: null }) }, // +1 (512): ciclos de las líneas, una lectura por lotes; no crece con deals. -1 (525 2b): el inicio de clases viaja en la tarjeta. +1 (carga por columna, 9-dic): los ids ordenados del tablero en una lectura, de donde salen la primera página de cada columna y sus cifras; los saldos de la columna entera comparten la memoria de la solicitud con las tarjetas. No crece con deals. 534: sin cambio de tope; el contador de Próxima cohorte salió de esa misma lectura, no era una consulta aparte. Mi espacio no cambia: sigue leyendo `tableroKanban` entero.
  "/p/[programa]/deals/[id]": { pagina: "app/(app)/p/[programa]/deals/[id]/page.tsx", tope: 50, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeFichaDeDeal(db, { session: sesionCloser(s), programId: s.programas[0]!.id, dealId: s.dealId, rol: "closer" }) }, // +1 (242): las devoluciones del deal, una lectura (con los nombres por join). +1 (569): las notas y archivos de la persona, una lectura. -1 (534): `opcionesDeFicha` ya no lee las cohortes futuras de destino (Próxima cohorte se retiró).
  "/p/[programa]/inbox": { pagina: "app/(app)/p/[programa]/inbox/page.tsx", tope: 21, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeInbox(db, { session: sesionCloser(s), programId: s.programas[0]!.id, rol: "closer" }) },
  "/p/[programa]/hub/lista": { pagina: "app/(app)/p/[programa]/hub/lista/page.tsx", tope: 3, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeListaDelPrograma(db, { programId: s.programas[0]!.id, metrica: "leads", busqueda: { preset: "este_mes" }, hoy: HOY, pagina: 1, ahora: new Date(`${HOY}T12:00:00-05:00`) }) },
  "/p/[programa]/leads": { pagina: "app/(app)/p/[programa]/leads/page.tsx", tope: 10, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeLeads(db, { programId: s.programas[0]!.id, busqueda: {}, pagina: 0, paginaDuplicados: 0, duenoUserId: s.closerId }) },
  "/p/[programa]/leads/[id]": { pagina: "app/(app)/p/[programa]/leads/[id]/page.tsx", tope: 11, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeFichaDeLead(db, { programId: s.programas[0]!.id, leadId: s.leadId, userId: s.closerId, rol: "closer", operaComoCloser: true }) }, // 11: +1 (569) las notas y archivos de la persona, una lectura. 10: +1 de las Compras (462), una sola lectura por lotes de las líneas de todos los deals de la ficha
  "/p/[programa]/programa": { pagina: "app/(app)/p/[programa]/programa/page.tsx", tope: 30, escalaConProgramas: false, cargar: (db, s) => cargarDatosDePrograma(db, { visibleId: s.programas[0]!.id, userId: s.closerId, rol: "developer", busqueda: {}, hoy: HOY, origen: "https://retia.test", ahora: new Date(`${HOY}T12:00:00-05:00`), cargarCuentasDisponibles: async () => [] }) }, // +1: las reglas de comisión que muestra Equipo.
  "/p/[programa]/recursos": { pagina: "app/(app)/p/[programa]/recursos/page.tsx", tope: 3, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeRecursos(db, { programId: s.programas[0]!.id, userId: s.closerId, consultarGestionables: true }) },
  "/p/[programa]/students": { pagina: "app/(app)/p/[programa]/students/page.tsx", tope: 2, escalaConProgramas: false, cargar: (db, s) => cargarDatosDeStudents(db, { programId: s.programas[0]!.id, busqueda: {} }) },
} satisfies Record<string, Pagina>;

const SIN_CONSULTAS = [
  "app/page.tsx",
  "app/login/page.tsx",
  "app/(app)/perfil/page.tsx",
  "app/(app)/ajustes/page.tsx",
  "app/(app)/ajustes/canales/page.tsx",
  "app/(app)/p/[programa]/page.tsx",
] as const;

let base: Awaited<ReturnType<typeof crearBaseReutilizable>>;

async function sembrar(db: Db, cantidadDeProgramas: number, dealsExtra = 0, variedad = 0): Promise<Sembrado> {
  const programas = await db.insert(programs).values(Array.from({ length: cantidadDeProgramas }, (_, indice) => ({
    ...PROGRAMA_DE_PRUEBA,
    slug: `pagina-${indice + 1}`,
    nombre: `Pagina ${indice + 1}`,
  }))).returning();
  const [closer] = await db.insert(users).values({
    email: "closer-paginas@retia.test", nombre: "Closer paginas", rol: "closer", closerId: "Closer paginas",
  }).returning();
  await db.insert(miembrosPrograma).values({ userId: closer!.id, programId: programas[0]!.id });
  await db.insert(sources).values(programas.flatMap((programa, programaIndice) =>
    Array.from({ length: 3 }, (_, fuenteIndice) => ({
      programId: programa.id,
      nombre: `Fuente ${programaIndice + 1}-${fuenteIndice + 1}`,
    })),
  ));
  const leadsSembrados = await db.insert(leads).values(programas.flatMap((programa, programaIndice) =>
    Array.from({ length: 2 }, (_, leadIndice) => ({
      programId: programa.id,
      emailNormalizado: `persona-${programaIndice + 1}-${leadIndice + 1}@paginas.test`,
      fechaPrimeraAplicacion: new Date(`2026-11-0${leadIndice + 1}T12:00:00-05:00`),
    })),
  )).returning();
  const [deal] = await db.insert(deals).values({
    programId: programas[0]!.id,
    leadId: leadsSembrados[0]!.id,
    ownerUserId: closer!.id,
    etapa: "contactado",
  }).returning();
  // Filas de más en el programa del closer: el costo de una página no puede crecer con ellas (N+1).
  if (dealsExtra > 0) {
    const leadsExtra = await db.insert(leads).values(Array.from({ length: dealsExtra }, (_, indice) => ({
      programId: programas[0]!.id,
      emailNormalizado: `extra-${indice + 1}@paginas.test`,
      fechaPrimeraAplicacion: new Date(`2026-11-1${indice % 5}T12:00:00-05:00`),
    }))).returning();
    await db.insert(deals).values(leadsExtra.map((lead, indice) => ({
      programId: programas[0]!.id,
      leadId: lead.id,
      ownerUserId: closer!.id,
      etapa: (["contactado", "agendado"] as const)[indice % 2]!,
    })));
  }
  if (variedad > 0) {
    const closersExtra = await db.insert(users).values(Array.from({ length: variedad }, (_, indice) => ({
      email: `closer-variedad-${indice + 1}@retia.test`,
      nombre: `Closer variedad ${indice + 1}`,
      rol: "closer" as const,
      closerId: `Closer variedad ${indice + 1}`,
    }))).returning();
    await db.insert(miembrosPrograma).values(closersExtra.map((closerExtra) => ({
      userId: closerExtra.id,
      programId: programas[0]!.id,
    })));
    const cohortesExtra = await insertarCiclosDePrueba(db, Array.from({ length: variedad }, (_, indice) => ({
      programId: programas[0]!.id,
      codigo: `VAR-${indice + 1}`,
      metaCupos: 10,
      // Ventanas de venta distintas: la base prohíbe que se solapen dentro de un programa (0122).
      fechaInicioVentas: `2026-0${indice + 4}-01`,
      fechaCierreVentas: `2026-0${indice + 4}-20`,
      fechaInicioClases: `2026-0${indice + 4}-25`,
    })));
    const leadsDeVariedad = await db.insert(leads).values(Array.from({ length: variedad }, (_, indice) => ({
      programId: programas[0]!.id,
      emailNormalizado: `variedad-${indice + 1}@paginas.test`,
      fechaPrimeraAplicacion: new Date(`2026-11-${String(indice + 2).padStart(2, "0")}T12:00:00-05:00`),
    }))).returning();
    const dealsDeVariedad = await db.insert(deals).values(leadsDeVariedad.map((lead, indice) => ({
      programId: programas[0]!.id,
      leadId: lead.id,
      ownerUserId: closersExtra[indice]!.id,
      cohortId: cohortesExtra[indice]!.id,
      etapa: "ganado_parcial" as const,
      valorVendidoUsd: "1000.00",
      createdAt: new Date(`2026-11-${String(indice + 2).padStart(2, "0")}T12:00:00-05:00`),
    }))).returning();
    await db.insert(calls).values(dealsDeVariedad.map((dealDeVariedad, indice) => ({
      programId: programas[0]!.id,
      dealId: dealDeVariedad.id,
      closerUserId: closersExtra[indice]!.id,
      fechaAgenda: new Date(`2026-11-${String(indice + 3).padStart(2, "0")}T10:00:00-05:00`),
      fechaLlamada: new Date(`2026-11-${String(indice + 3).padStart(2, "0")}T10:00:00-05:00`),
      resultado: "show" as const,
      origen: "crm",
    })));
    await abonoDePrueba(db, dealsDeVariedad.map((dealDeVariedad, indice) => ({
      programId: programas[0]!.id,
      dealId: dealDeVariedad.id,
      fecha: `2026-11-${String(indice + 3).padStart(2, "0")}`,
      monto: "100.00",
      moneda: "USD",
      registradoPorUserId: closersExtra[indice]!.id,
    })));

    const [cuenta] = await db.insert(cuentasPublicitarias).values({
      programId: programas[0]!.id,
      idMeta: "cuenta-variedad-paginas",
      nombre: "Cuenta variedad paginas",
      moneda: "USD",
      zonaHoraria: "America/Bogota",
    }).returning();
    const objetosDePauta = await db.insert(pautaObjetos).values(Array.from({ length: variedad }, (_, indice) => [
      { cuentaId: cuenta!.id, programId: programas[0]!.id, idMeta: `variedad-campana-${indice + 1}`, nivel: "campana" as const, nombre: `Campaña variedad ${indice + 1}`, estado: "ACTIVE", proposito: "agenda" as const },
      { cuentaId: cuenta!.id, programId: programas[0]!.id, idMeta: `variedad-conjunto-${indice + 1}`, nivel: "conjunto" as const, padreIdMeta: `variedad-campana-${indice + 1}`, nombre: `Conjunto variedad ${indice + 1}`, estado: "ACTIVE" },
      { cuentaId: cuenta!.id, programId: programas[0]!.id, idMeta: `variedad-anuncio-${indice + 1}`, nivel: "anuncio" as const, padreIdMeta: `variedad-conjunto-${indice + 1}`, nombre: `Anuncio variedad ${indice + 1}`, estado: "ACTIVE" },
    ]).flat()).returning();
    const anuncios = objetosDePauta.filter((objeto) => objeto.nivel === "anuncio");
    await db.insert(gastoPauta).values(anuncios.map((anuncio, indice) => ({
      programId: programas[0]!.id,
      fecha: `2026-11-${String(2 + indice * 7).padStart(2, "0")}`,
      monto: "100.00",
      moneda: "USD",
      origen: "meta_api" as const,
      pautaObjetoId: anuncio.id,
      agendasMeta: 1,
    })));
  }
  await db.insert(oauthClientes).values({
    clientId: "https://cliente.paginas.test/cimd",
    nombre: "Cliente paginas",
    redirectUris: ["https://cliente.paginas.test/callback"],
  });
  return {
    programas: programas.map(({ id, slug, nombre }) => ({ id, slug, nombre })),
    closerId: closer!.id,
    leadId: leadsSembrados[0]!.id,
    dealId: deal!.id,
  };
}

function fallasDelGuardian(costo: ResumenDeCosto, tope: number): string[] {
  return [
    ...(costo.identicas === 0 ? [] : [`consultas identicas: ${costo.identicas}`]),
    ...(costo.consultas <= tope ? [] : [`tope excedido: ${costo.consultas} > ${tope}`]),
    // El tope solo baja: si la página ya usa menos, el trinquete se aprieta en el mismo commit.
    ...(costo.consultas >= tope ? [] : [`tope holgado: baja el tope de ${tope} a ${costo.consultas}`]),
  ];
}

type Medida = Awaited<ReturnType<typeof medirPagina>>;

// Las páginas solo LEEN, así que un escenario se siembra una vez y todas miden sobre él. Las medidas quedan
// aquí para que los escenarios posteriores comparen contra el de 3 programas sin volver a sembrarlo.
const medidas = new Map<string, Medida>();

async function prepararEscenario(cantidad: number, dealsExtra = 0, variedad = 0): Promise<Sembrado> {
  await base.vaciar();
  return sembrar(base.db, cantidad, dealsExtra, variedad);
}

async function medirPagina(nombre: string, pagina: Pagina, sembrado: Sembrado) {
  abrirSolicitud();
  const { costo, identicas, porSentencia } = await medir(nombre, () => pagina.cargar(base.db, sembrado));
  // Una falla dice CUÁL consulta se repitió, para encontrar su dueño sin medir a mano.
  const cuales = identicas.slice(0, 5).map(({ sentencia, veces }) => `  ×${veces + 1} ${sentencia.slice(0, 160)}`);
  return { costo, porSentencia, cuales, fallas: [...fallasDelGuardian(costo, pagina.tope), ...cuales] };
}

async function medirYGuardar(escenario: string, nombre: string, pagina: Pagina, sembrado: Sembrado) {
  const medida = await medirPagina(nombre, pagina, sembrado);
  medidas.set(`${escenario}|${nombre}`, medida);
  return medida;
}

function medidaDe(escenario: string, nombre: string): Medida {
  const medida = medidas.get(`${escenario}|${nombre}`);
  if (!medida) throw new Error(`Falta la medida ${escenario} de ${nombre}: los escenarios corren en orden dentro del archivo.`);
  return medida;
}

function paginasEn(directorio: string): string[] {
  return readdirSync(directorio, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(directorio, entrada.name);
    return entrada.isDirectory() ? paginasEn(ruta) : entrada.name === "page.tsx" ? [relative(process.cwd(), ruta)] : [];
  });
}

beforeAll(async () => {
  base = await crearBaseReutilizable();
});

afterAll(async () => {
  await base.cerrar();
});

const PAGINAS_DEL_PROGRAMA = Object.entries(PAGINAS).filter(([nombre, pagina]) =>
  nombre.startsWith("/p/[programa]/hub") && pagina.pagina === "app/(app)/p/[programa]/hub/page.tsx");

describe("consultas por pagina: 3 programas", () => {
  let sembrado: Sembrado;
  beforeAll(async () => { sembrado = await prepararEscenario(3); });

  it.each(Object.entries(PAGINAS))("%s respeta su presupuesto", async (nombre, pagina) => {
    const conTres = await medirYGuardar("tres", nombre, pagina, sembrado);
    expect(conTres.fallas).toEqual([]);
  });
});

describe("consultas por pagina: 6 programas", () => {
  let sembrado: Sembrado;
  beforeAll(async () => { sembrado = await prepararEscenario(6); });

  it.each(Object.entries(PAGINAS))("%s no crece con los programas que no son suyos", async (nombre, pagina) => {
    const conTres = medidaDe("tres", nombre);
    const conSeis = await medirPagina(nombre, pagina, sembrado);
    expect(conSeis.costo.identicas).toBe(0);
    if (pagina.escalaConProgramas) {
      expect(conSeis.costo.consultas).toBeGreaterThan(conTres.costo.consultas);
    } else {
      expect(conSeis.costo.consultas).toBeLessThanOrEqual(pagina.tope);
      expect(conSeis.costo.consultas).toBe(conTres.costo.consultas);
    }
  });
});

// N+1 por filas: con 4 deals de más en el programa, ninguna página pide una consulta más por cada uno.
describe("consultas por pagina: filas de más", () => {
  let sembrado: Sembrado;
  beforeAll(async () => { sembrado = await prepararEscenario(3, 4); });

  it.each(Object.entries(PAGINAS))("%s no crece con las filas del programa", async (nombre, pagina) => {
    const base3 = medidaDe("tres", nombre);
    const conFilas = await medirPagina(nombre, pagina, sembrado);
    expect(conFilas.costo.consultas, `${nombre}: ${base3.costo.consultas} sin filas extra, ${conFilas.costo.consultas} con 4 deals más`)
      .toBe(base3.costo.consultas);
    expect(conFilas.costo.identicas).toBe(0);
  });
});

// Con 1 contra 4: una página vacía salta ramas enteras (listas sin filas no consultan), y eso no es N+1.
describe("consultas por pagina: variedad de closers, cohortes y campañas", () => {
  let conUno: Sembrado;
  let conCuatro: Sembrado;
  beforeAll(async () => {
    conUno = await prepararEscenario(3, 0, 1);
    for (const [nombre, pagina] of PAGINAS_DEL_PROGRAMA) await medirYGuardar("variedad1", nombre, pagina, conUno);
    conCuatro = await prepararEscenario(3, 0, 4);
  });

  it.each(PAGINAS_DEL_PROGRAMA)("%s no crece con closers, cohortes ni campañas", async (nombre, pagina) => {
    const base3 = medidaDe("variedad1", nombre);
    const conVariedad = await medirPagina(nombre, pagina, conCuatro);
    // Dice QUÉ sentencias crecieron: es el dueño del N+1 que hay que quitar.
    const crecieron = [...conVariedad.porSentencia]
      .map(([sentencia, veces]) => ({ sentencia, mas: veces - (base3.porSentencia.get(sentencia) ?? 0) }))
      .filter(({ mas }) => mas > 0)
      .sort((a, b) => b.mas - a.mas)
      .slice(0, 8)
      .map(({ sentencia, mas }) => `  +${mas} ${sentencia.slice(0, 170)}`);
    expect(conVariedad.costo.consultas, `${nombre}: ${base3.costo.consultas} con variedad 1, ${conVariedad.costo.consultas} con variedad 4\n${crecieron.join("\n")}`)
      .toBe(base3.costo.consultas);
    expect(conVariedad.costo.identicas, `${nombre}: consultas idénticas con variedad 4\n${conVariedad.cuales.join("\n")}`).toBe(0);
  });
});

describe("consultas por pagina: cobertura", () => {
  it("mantiene todas las paginas en un grupo del trinquete", () => {
    const cubiertas = new Set(Object.values(PAGINAS).map((pagina) => pagina.pagina));
    const clasificadas = new Set([...cubiertas, ...SIN_CONSULTAS]);
    const actuales = paginasEn(join(process.cwd(), "app"));
    expect(actuales.filter((pagina) => !clasificadas.has(pagina))).toEqual([]);
    expect([...clasificadas].filter((pagina) => !actuales.includes(pagina))).toEqual([]);
  });
});

describe("el guardian muerde", () => {
  let sembrado: Sembrado;
  beforeAll(async () => { sembrado = await prepararEscenario(3); });

  async function costoDe(loader: (db: Db, sembrado: Sembrado) => Promise<unknown>) {
    const pagina: Pagina = { pagina: "sintetica", tope: 99, escalaConProgramas: false, cargar: loader };
    return medirPagina("/sintetica", pagina, sembrado);
  }

  // Una lectura sin memoria propia (programasVisibles ya se recuerda por solicitud y escondería la repetición).
  const lecturaReal = (db: Db) => db.select({ id: programs.id }).from(programs);

  it.each([
    ["dos valores de ahora", async (db: Db) => Promise.all([
      unaVezPorSolicitud(db, claveDe("mala-ahora", new Date("2026-11-15T12:00:00-05:00")), () => lecturaReal(db)),
      unaVezPorSolicitud(db, claveDe("mala-ahora", new Date("2026-11-15T12:00:01-05:00")), () => lecturaReal(db)),
    ])],
    ["un campo que no decide", async (db: Db, s: Sembrado) => Promise.all([
      unaVezPorSolicitud(db, claveDe("mala-slug", s.programas[0]!.id, "uno"), () => lecturaReal(db)),
      unaVezPorSolicitud(db, claveDe("mala-slug", s.programas[0]!.id, "dos"), () => lecturaReal(db)),
    ])],
    ["dos formas de un vacio", async (db: Db) => Promise.all([
      unaVezPorSolicitud(db, claveDe("mal-vacio", ""), () => lecturaReal(db)),
      unaVezPorSolicitud(db, claveDe("mal-vacio", undefined), () => lecturaReal(db)),
    ])],
    ["una lectura global por programa", async (db: Db, s: Sembrado) => Promise.all(s.programas.map((programa) =>
      unaVezPorSolicitud(db, claveDe("mal-global", programa.id), () => lecturaReal(db)),
    ))],
  ] as const)("detecta %s", async (_nombre, loader) => {
    const resultado = await costoDe(loader);
    expect(resultado.fallas.some((falla) => falla.startsWith("consultas identicas:"))).toBe(true);
    expect(resultado.costo.identicas).toBeGreaterThan(0);
  });

  it("acepta las claves que solo contienen lo que decide la lectura", async () => {
    const resultado = await costoDe(async (db, sembrado) => Promise.all([
      unaVezPorSolicitud(db, claveDe("bien", sembrado.closerId), () => lecturaReal(db)),
      unaVezPorSolicitud(db, claveDe("bien", sembrado.closerId), () => lecturaReal(db)),
    ]));
    // La sintética no tiene tope propio: aquí solo importa que no repita.
    expect(resultado.fallas.filter((falla) => !falla.startsWith("tope holgado"))).toEqual([]);
    expect(resultado.costo.identicas).toBe(0);
  });
});

// 526: lo que el escenario base no siembra y en producción sí. Va aparte para no mover los topes de las demás páginas:
// aquí solo importa que ninguna pregunta se repita.
describe("consultas por pagina: casos que el escenario base no siembra", () => {
  let sembrado: Sembrado;
  let gerenteId: string;

  beforeAll(async () => {
    sembrado = await prepararEscenario(3);
    const programaId = sembrado.programas[0]!.id;

    // Un deal editado varias veces y una llamada corregida varias veces: la ficha clasifica cada grupo de cambios y cada
    // clasificación leía el registro otra vez (deal con 6 grupos: 5 idénticas).
    const [llamada] = await base.db.insert(calls).values({
      programId: programaId,
      dealId: sembrado.dealId,
      closerUserId: sembrado.closerId,
      fechaAgenda: new Date("2026-11-03T10:00:00-05:00"),
      resultado: "agendada",
      origen: "crm",
    }).returning();
    await base.db.insert(changeLog).values([1, 2, 3].flatMap((n) => [
      { tabla: "deals", registroId: sembrado.dealId, campo: "owner_user_id", valorAnterior: `antes-${n}`, valorNuevo: sembrado.closerId, userId: sembrado.closerId, detectadoEn: new Date(`2026-11-0${n}T10:00:00Z`), origen: "app" as const },
      ...(n < 3 ? [{ tabla: "calls", registroId: llamada!.id, campo: "resultado", valorAnterior: "agendada", valorNuevo: "show", userId: sembrado.closerId, detectadoEn: new Date(`2026-11-0${n}T11:00:00Z`), origen: "app" as const }] : []),
    ]));

    // Un deal con novedad sin ver: al abrirlo, su dueño lo marca visto y `editarConRastro` volvía a leer la fila que la
    // ficha ya había leído para lo que se puede deshacer (1 idéntica en cada primera visita de producción).
    await base.db.update(deals).set({ ownerNovedadEn: new Date("2026-11-04T10:00:00Z") }).where(eq(deals.id, sembrado.dealId));

    // Media con gerente: varias piezas del mismo programa y un link fijo, que sale en la lista y en la pestaña de links.
    const [gerente] = await base.db.insert(users).values({ email: "gerente-paginas@retia.test", rol: "gerente", nombre: "Gerente paginas" }).returning();
    gerenteId = gerente!.id;
    await base.db.insert(sources).values({
      programId: programaId, nombre: "Principal paginas", tipo: "webhook", proveedor: "typeform", activo: true, principal: true, urlPublica: "https://form.typeform.com/to/paginas",
    });
    const [tipo] = await base.db.insert(tiposPieza).values({ nombre: "Reel paginas", parteUtm: "reel_paginas", clase: "se_edita" }).returning();
    const [creador] = await base.db.insert(creadores).values({ nombre: "Creadora paginas", slug: "creadora-paginas", programId: programaId }).returning();
    const deMedia = { tipoId: tipo!.id, creadorId: creador!.id };
    await piezaEnRedes(base.db, { ...deMedia, nombre: "Pieza 1", codigo: "pgn00001", fechaPublicacion: "2026-11-05" }, ["instagram", "tiktok"]);
    await piezaEnRedes(base.db, { ...deMedia, nombre: "Pieza 2", codigo: "pgn00002", fechaPublicacion: "2026-11-06" });
    await piezaEnRedes(base.db, { ...deMedia, nombre: "Fija", red: "tiktok", codigo: "pgn00003", permanente: true });
  });

  it.each([
    ["/p/[programa]/deals/[id] con deal y llamada de varios cambios", (db: Db, s: Sembrado) =>
      cargarDatosDeFichaDeDeal(db, { session: sesionCloser(s), programId: s.programas[0]!.id, dealId: s.dealId, rol: "closer" })],
    ["/media (gerente) con piezas", (db: Db) => cargarTablero(db, { userId: gerenteId, rol: "gerente", pedido: {}, hoy: HOY })],
    ["/media/ajustes (gerente) con un creador y su link fijo", (db: Db) => cargarAjustes(db, { userId: gerenteId, rol: "gerente", hoy: HOY })],
    ["las piezas del MCP (gerente) con link fijo", (db: Db) =>
      cargarDatosDeMedia(db, { userId: gerenteId, rol: "gerente", pedido: { red: "instagram" }, hoy: HOY })],
    ["/media/inicio (gerente) con un creador", (db: Db) => cargarInicio(db, { userId: gerenteId, rol: "gerente", pedido: {}, hoy: HOY })],
    ["/media/parrilla (gerente) con un creador", (db: Db) => cargarSemana(db, { userId: gerenteId, rol: "gerente", pedido: {}, hoy: HOY })],
    // Va al final: marcarlo visto apaga la novedad que las anteriores también ven.
    ["/p/[programa]/deals/[id] abierta por su dueño con novedad sin ver", async (db: Db, s: Sembrado) => {
      const datos = await cargarDatosDeFichaDeDeal(db, { session: sesionCloser(s), programId: s.programas[0]!.id, dealId: s.dealId, rol: "closer" });
      expect(await marcarDealVisto(db, { dealId: s.dealId, programId: s.programas[0]!.id, userId: s.closerId, etiqueta: "Abrió el deal" })).toBe(true);
      return datos;
    }],
  ] as const)("%s no repite ninguna pregunta", async (nombre, cargar) => {
    const pagina: Pagina = { pagina: "sembrada-aparte", tope: 999, escalaConProgramas: false, cargar };
    const medida = await medirPagina(nombre, pagina, sembrado);
    expect(medida.cuales, nombre).toEqual([]);
    expect(medida.costo.identicas).toBe(0);
  });
});

// Falla si una ficha de Media lee dos veces lo mismo, o pregunta una vez por guion, por video o por venta. En `PAGINAS` las fichas se
// miden con un id que no existe y paran en la primera lectura: aquí van con filas. El tope es exacto, como allá.
describe("consultas por pagina: las fichas de Media con filas", () => {
  async function sembrarFichas(cuantos: number) {
    const sembrado = await prepararEscenario(1);
    const { db } = base;
    const programId = sembrado.programas[0]!.id;
    const deA = Array.from({ length: cuantos }, (_, n) => n);
    const [tipo] = await db.insert(tiposPieza).values({ nombre: "Reel fichas", parteUtm: "reel_fichas", clase: "se_edita" }).returning();
    const [creador] = await db.insert(creadores).values({ nombre: "Creadora fichas", slug: "creadora-fichas", programId }).returning();
    const creadorId = creador!.id;
    const dePieza = { tipoId: tipo!.id, creadorId, programId };

    const [grabacion] = await db.insert(grabaciones).values({ creadorId, fecha: "2026-11-10" }).returning();
    const [crudo] = await db.insert(crudos).values({ grabacionId: grabacion!.id, url: "https://example.com/crudo", subidoPor: sembrado.closerId }).returning();
    const llevados = await db.insert(guiones).values(deA.map((n) => ({ creadorId, grabacionId: grabacion!.id, titulo: `Guion ${n}`, texto: "Texto", origen: "instagram" as const }))).returning();
    for (const [n, guion] of llevados.entries()) await piezaEnRedes(db, { ...dePieza, nombre: `Grabada ${n}`, codigo: `fch0000${n}`, guionId: guion.id, crudoUrl: crudo!.url });

    const [coleccion] = await db.insert(colecciones).values({ nombre: "Colección fichas", creadorId }).returning();
    await db.insert(coleccionesVideos).values(deA.map((n) => ({ coleccionId: coleccion!.id, red: "instagram", externalId: `video-${n}`, url: `https://example.com/video-${n}` })));

    const publicada = await piezaEnRedes(db, { ...dePieza, nombre: "Publicada", codigo: "fchpub01", fechaPublicacion: "2026-11-05", publicadaEn: new Date("2026-11-05T12:00:00-05:00") });
    const [fuente] = await db.select({ id: sources.id }).from(sources).where(eq(sources.programId, programId)).limit(1);
    const personas = await db.insert(leads).values(deA.map((n) => ({ programId, emailNormalizado: `ficha-${n}@paginas.test`, fechaPrimeraAplicacion: new Date("2026-11-06T12:00:00-05:00") }))).returning();
    for (const persona of personas) {
      const [envio] = await db.insert(submissions).values({
        leadId: persona.id, sourceId: fuente!.id, token: `ficha-${persona.id}`, fechaEnvio: new Date("2026-11-06T12:00:00-05:00"),
        utmSource: "instagram", utmMedium: UTM_MEDIUM_CONTENIDO, utmContent: publicada.codigo,
      }).returning();
      const [vendido] = await db.insert(deals).values({ programId, leadId: persona.id, submissionOrigenId: envio!.id, ownerUserId: sembrado.closerId, etapa: "ganado_parcial" }).returning();
      await db.insert(dealEtapaHistorial).values({ dealId: vendido!.id, de: "atendido", a: "ganado_parcial", fecha: new Date("2026-11-07T12:00:00-05:00") });
    }
    return { ...sembrado, grabacionId: grabacion!.id, coleccionId: coleccion!.id, piezaId: publicada.id };
  }
  type Fichas = Awaited<ReturnType<typeof sembrarFichas>>;
  const quien = (s: Fichas) => ({ userId: s.closerId, rol: "developer" as const });

  const FICHAS = [
    ["la grabación", 12, async (db: Db, s: Fichas, n: number) => expect((await cargarGrabacion(db, { ...quien(s), grabacionId: s.grabacionId, hoy: HOY }))?.guiones).toHaveLength(n)],
    ["la colección", 4, async (db: Db, s: Fichas, n: number) => expect((await cargarColeccion(db, { ...quien(s), coleccionId: s.coleccionId, pedido: {} }))?.videos).toHaveLength(n)],
    ["el panel de una pieza publicada", 9, async (db: Db, s: Fichas, n: number) => expect((await cargarPieza(db, { ...quien(s), piezaId: s.piezaId, hoy: HOY }))?.pieza.trajo).toEqual({ leads: n, citas: 0, ventas: n })],
  ] as const;

  it.each([1, 4])("con %i de cada cosa, cada ficha cuesta lo mismo y no repite nada", async (n) => {
    const sembrado = await sembrarFichas(n);
    const fallas = [];
    for (const [nombre, tope, cargar] of FICHAS) {
      const medida = await medirPagina(nombre, { pagina: "ficha", tope, escalaConProgramas: false, cargar: (db) => cargar(db, sembrado, n) }, sembrado);
      fallas.push(...medida.fallas.map((falla) => `${nombre}: ${falla}`));
    }
    expect(fallas).toEqual([]);
  });
});

// Falla si la bandeja vuelve a preguntar por cada llamada suelta (552: tres consultas por llamada para decir por qué sigue suelta).
// El escenario base no siembra sueltas y la bandeja salta toda su rama sin ellas, así que el tope de la página no las ve.
describe("consultas por pagina: llamadas sueltas en la bandeja", () => {
  it("el costo de la bandeja no crece con las llamadas sueltas", async () => {
    const sembrado = await prepararEscenario(1);
    let sembradas = 0;
    const sembrarSueltas = async (cantidad: number) => {
      await base.db.insert(calls).values(Array.from({ length: cantidad }, () => {
        sembradas += 1;
        return {
          programId: sembrado.programas[0]!.id,
          dealId: null,
          fechaAgenda: new Date(`2026-11-0${(sembradas % 9) + 1}T10:00:00-05:00`),
          resultado: "agendada" as const,
          origen: "calendly",
          emailLead: `suelta-${sembradas}@paginas.test`,
        };
      }));
    };
    const medirBandeja = async () => {
      abrirSolicitud();
      const medida = await medir("bandeja-con-sueltas", () => cargarDatosDeInbox(base.db, { session: sesionCloser(sembrado), programId: sembrado.programas[0]!.id, rol: "closer" }));
      return { sueltas: medida.valor.bandeja?.inbox.llamadasSueltas.length, consultas: medida.costo.consultas, identicas: medida.costo.identicas };
    };

    await sembrarSueltas(1);
    const conUna = await medirBandeja();
    await sembrarSueltas(3);
    const conCuatro = await medirBandeja();

    expect([conUna.sueltas, conCuatro.sueltas]).toEqual([1, 4]);
    expect(conCuatro.consultas, `${conUna.consultas} con 1 suelta, ${conCuatro.consultas} con 4`).toBe(conUna.consultas);
    expect(conCuatro.identicas).toBe(0);
  });
});
