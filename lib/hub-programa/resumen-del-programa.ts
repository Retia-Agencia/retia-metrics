import type { Rol } from "@/lib/auth/roles";
import { veEquipoComercial } from "@/lib/auth/roles";
import type { Db } from "@/lib/db/tipos";
import { cifrasDelDia } from "@/lib/hub/cifras-de-comercial";
import { explicacionesDeComercial } from "@/lib/hub/explicaciones-de-comercial";
import { contextoDeCifras } from "@/lib/hub-programa/cifras-del-programa";
import { leerCumplimientoDeCohorte } from "@/lib/metas/cumplimiento-de-cohorte";
import { leerDesglosePorSku } from "@/lib/metas/desglose-por-sku";
import type { CortePauta } from "@/lib/queries/atribucion-de-pauta";
import type { Rango } from "@/lib/queries/dashboard";
import { cargarPautaSemanal } from "@/lib/queries/hechos/pauta-semanal";
import { leerProyeccion, ventanaRitmoDeUrl } from "@/lib/queries/proyeccion";
import { calcularProyeccionDeRoas } from "@/lib/queries/proyeccion-roas";
import { cargarRoasDePauta } from "@/lib/queries/roas-de-pauta";
import { showPorCitaDelRango } from "@/lib/queries/tasa-show-por-cita";
import { citasPorTipoDelRango, ventasPorTipoDeCierreDelRango } from "@/lib/queries/tipo-de-cita";
import {
  armarVistaDelDashboard,
  cohorteDeLaPauta,
  resolverContextoDeVista,
  type EntradaDeVista,
  type VistaDelDashboard,
} from "@/lib/queries/vista-dashboard";
import { vistaDeEscalera } from "@/lib/queries/vista-escalera";
import { proyectarDashboardSegunRol } from "@/lib/queries/vista-metrica";
import type { FiltroDeCohorte } from "@/lib/queries/deal-en-ciclo";

interface ProgramaDelResumen {
  id: string;
  slug: string;
  nombre: string;
}

/**
 * Las tres lecturas comerciales del periodo de una vista ya armada: show por cita y conteos de citas y ventas por tipo,
 * con el mismo alcance (programa, rango A, closer, cohorte, SKU y canal). La pantalla Comercial y el resumen
 * del MCP las piden aquí.
 */
export async function lecturasComercialesDelPeriodo(
  db: Db,
  { programId, vista, ahora }: { programId: string; vista: VistaDelDashboard; ahora: Date },
) {
  const alcance = {
    programId, rango: vista.periodo.a, claveCloser: vista.claveCloser,
    cohorteId: vista.filtroDeCohorte.cohorteId, ...vista.filtrosDeSku, canal: vista.canal,
  };
  const [showPorCita, conteosDeCitas, conteosDeVentas] = await Promise.all([
    showPorCitaDelRango(alcance, ahora, db),
    citasPorTipoDelRango(alcance, db),
    ventasPorTipoDeCierreDelRango(alcance, db),
  ]);
  return { showPorCita, conteosDeCitas, conteosDeVentas };
}

/** La escalera de conversión de la vista: cohortes, closer y periodo salen de ella; el enlace de origen llega de quien llama. */
export function escaleraDeLaVista(
  db: Db,
  { programa, vista, hoy, origen, conEquipo }: {
    programa: { id: string; slug: string };
    vista: VistaDelDashboard;
    hoy: string;
    origen: string;
    conEquipo: boolean;
  },
) {
  return vistaDeEscalera({
    programId: programa.id,
    slug: programa.slug,
    hoy,
    periodo: vista.periodo,
    claveCloser: vista.claveCloser,
    cohorteId: vista.filtroDeCohorte.cohorteId,
    cohorteIdDeB: vista.filtroDeCohorte.cohorteIdDeB,
    ...vista.filtrosDeSku,
    canal: vista.canal,
    origen,
    conEquipo,
  }, db);
}

/**
 * El ROAS de Pauta y su proyección, con la cohorte que filtra la vista (la misma de la tabla, ADR 0155). Con corte («Ver
 * solo») las tasas de la proyección son las del programa.
 */
export async function roasConProyeccion(
  db: Db,
  { programId, rango, hoy, ahora, cohorteId, corte }: {
    programId: string;
    rango: Rango;
    hoy: string;
    ahora: Date;
    cohorteId: FiltroDeCohorte;
    corte: CortePauta | null;
  },
) {
  const roas = await cargarRoasDePauta(db, programId, rango, hoy, ahora, cohorteId, corte);
  const proyeccion = await calcularProyeccionDeRoas(db, { programId, rango, hoy, ahora, vista: roas, tasasDelPrograma: corte !== null });
  return { roas, proyeccion };
}

/**
 * Todo lo que responde «cómo va el programa en este periodo»: la vista del Hub proyectada por rol, las cifras del día y
 * las lecturas de Pauta, escalera, Planeación, Cumplimiento, ROAS y desglose por SKU. Lo consume la herramienta
 * `resumen_del_hub`; el enlace de origen llega por parámetro porque `lib/hub-programa` no importa de `lib/mcp`.
 */
export async function resumenDelPrograma(
  db: Db,
  { programa, rol, hoy, entradaDeVista, origen }: {
    programa: ProgramaDelResumen;
    rol: Rol | null;
    hoy: string;
    entradaDeVista: EntradaDeVista;
    origen: string;
  },
) {
  const ahora = entradaDeVista.ahora ?? new Date();
  const contextoDeVista = await resolverContextoDeVista(entradaDeVista, db);
  const vista = proyectarDashboardSegunRol(await armarVistaDelDashboard(entradaDeVista, db, contextoDeVista), rol);
  const [pauta, escalera, planeacion, cumplimiento, { proyeccion: roasProyectado }, comercial, desglose] = await Promise.all([
    cargarPautaSemanal(db, {
      programId: programa.id,
      rango: vista.periodo.a,
      hoy,
      // La misma cohorte que filtra el resto de la vista (D-13): sin filtro de cohorte, «Todas», como la pantalla.
      cohorteId: cohorteDeLaPauta(contextoDeVista),
      paso: "semana",
      porCuenta: false,
    }),
    escaleraDeLaVista(db, { programa, vista, hoy, origen, conEquipo: veEquipoComercial(rol) }),
    leerProyeccion({ programId: programa.id, hoy, ahora, ventanaDiasHabiles: ventanaRitmoDeUrl(undefined) }, db),
    // Anclado a la cohorte activa, como Planeación (557, H-MET-3): mezclar la pedida con la activa daba un bloque incoherente.
    leerCumplimientoDeCohorte(programa.id, null, hoy, db),
    roasConProyeccion(db, { programId: programa.id, rango: vista.periodo.a, hoy, ahora, cohorteId: cohorteDeLaPauta(contextoDeVista), corte: null }),
    lecturasComercialesDelPeriodo(db, { programId: programa.id, vista, ahora }),
    // El desglose de la cohorte activa de `norte.cohorte`, de la misma lectura que la tarjeta del Hub.
    vista.cohorte ? leerDesglosePorSku(vista.cohorte.cohorteId, hoy, db) : Promise.resolve(null),
  ]);
  const elDia = cifrasDelDia({
    embudo: vista.embudo,
    showPorCita: comercial.showPorCita,
    explicaciones: explicacionesDeComercial(),
    contexto: contextoDeCifras(vista, programa.nombre, hoy),
  });
  return {
    vista,
    elDia,
    hoy,
    pauta: pauta.filas,
    escalera,
    planeacion,
    cumplimiento,
    roasProyectado,
    conteosDeCitas: comercial.conteosDeCitas,
    conteosDeVentas: comercial.conteosDeVentas,
    desglose,
  };
}
