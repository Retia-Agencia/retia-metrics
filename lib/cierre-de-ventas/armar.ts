import { cierresDeVentasActivos } from "@/lib/catalogo/cierres-de-ventas-whatsapp";
import type { Db } from "@/lib/db/tipos";
import { cifrasDelDia } from "@/lib/hub/cifras-de-comercial";
import { explicacionesDeComercial } from "@/lib/hub/explicaciones-de-comercial";
import { embudoDelRango, embudoPorCloser } from "@/lib/queries/dashboard";
import { showPorCitaDelRango } from "@/lib/queries/tasa-show-por-cita";
import type { RespuestaCierreDeVentas } from "./contrato";
import { diasDelCierre, textoDelCierre, type BloqueDelDia, type LineaDeCloser } from "./texto";

/**
 * El cierre de ventas de la mañana (ticket 509): en día hábil, un envío por programa con configuración activa, aunque
 * no haya actividad, con las cifras de cada closer en cada día revisado (`diasDelCierre`).
 *
 * Definición única: Citas, Llamadas realizadas y Ventas son las de la tarjeta «El día» de Comercial
 * (`cifrasDelDia` sobre `embudoDelRango` y `showPorCitaDelRango`), con el alcance que arma el Hub al filtrar por
 * ese closer y ese día: sin cohorte ni SKU. Nada se recalcula aquí. El CRM no guarda estado de envío: Juanito
 * deduplica por `slug:días`.
 */

const SIN_CLOSER = "Sin closer";

/** Las líneas de un programa en un día, una por closer con citas, realizadas o ventas. */
async function lineasDelDia(
  db: Db,
  e: { programId: string; programa: string; dia: string; hoy: string; ahora: Date },
): Promise<LineaDeCloser[]> {
  const rango = { desde: e.dia, hasta: e.dia };
  // El comparativo solo dice QUIÉN tuvo actividad ese día; las cifras salen abajo de las funciones de la tarjeta.
  const filas = await embudoPorCloser({ programId: e.programId, rango }, db, e.ahora);
  const explicaciones = explicacionesDeComercial();
  const lineas: LineaDeCloser[] = [];
  // En serie: es un envío de madrugada y el pool de la app es de 5 conexiones (convenciones.md).
  for (const fila of filas.filter((f) => f.agendas + f.llamadasConShow + f.cierres > 0)) {
    const closer = fila.closerId ?? SIN_CLOSER;
    const alcance = { programId: e.programId, rango, claveCloser: fila.clave };
    const [embudo, showPorCita] = await Promise.all([
      embudoDelRango(alcance, db, e.ahora),
      showPorCitaDelRango(alcance, e.ahora, db),
    ]);
    const dia = cifrasDelDia({
      embudo,
      showPorCita,
      explicaciones,
      contexto: { programa: e.programa, cohorte: null, rango, hoy: e.hoy, closer },
    });
    const linea = {
      closer,
      citas: dia.citas.valor ?? 0,
      realizadas: dia.realizadas.valor ?? 0,
      sinResultado: showPorCita.sinMarcar,
      ventas: dia.ventas.valor ?? 0,
    };
    if (linea.citas + linea.realizadas + linea.ventas > 0) lineas.push(linea);
  }
  // "Sin closer" va al final: no es nadie a quien pedirle que confirme.
  return lineas.sort((a, b) =>
    Number(a.closer === SIN_CLOSER) - Number(b.closer === SIN_CLOSER) || a.closer.localeCompare(b.closer, "es"));
}

export async function cierreDeVentas(
  db: Db,
  e: { hoy: string; ahora: Date },
): Promise<RespuestaCierreDeVentas> {
  const dias = diasDelCierre(e.hoy);
  const envios: RespuestaCierreDeVentas["envios"] = [];
  if (dias.length === 0) return { envios };
  const revisados = dias.map(({ dia }) => dia);
  for (const configuracion of await cierresDeVentasActivos(db)) {
    const bloques: BloqueDelDia[] = [];
    for (const { dia, siempre } of dias) {
      const closers = await lineasDelDia(db, { ...configuracion, dia, hoy: e.hoy, ahora: e.ahora });
      if (siempre || closers.length > 0) bloques.push({ dia, closers });
    }
    envios.push({
      programa: configuracion.programa,
      slug: configuracion.slug,
      destino: configuracion.destino,
      dias: revisados,
      texto: textoDelCierre(configuracion.programa, revisados, bloques),
    });
  }
  return { envios };
}
