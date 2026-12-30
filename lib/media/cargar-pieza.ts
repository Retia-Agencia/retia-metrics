import type { Rol } from "@/lib/auth/roles";
import type { Db } from "@/lib/db/tipos";
import { sumarDias } from "@/lib/dias-habiles";
import { resultadosDePiezas } from "@/lib/queries/resultados-de-pieza";
import { puedeEsperarEnLaFila } from "./agenda-de-creador";
import { destinosDe, leerAgendas } from "./cargar-agenda";
import { aPiezaVista, leerBaseDeMedia, opcionesDeMedia } from "./cargar-datos";
import { DIAS_DE_PUBLICACION } from "./cargar-inicio";
import { editoresActivos } from "./editores";
import type { HechosDePieza } from "./estado-de-pieza";
import { filtroDePiezasDesdeUrl, piezasDeMedia } from "./lista-de-piezas";
import { programasQueLimitan } from "./piezas";
import type { ClaseDeContenido } from "./semana";
import type { LugarDePieza, PiezaAbierta } from "./tipos-de-vista";

const DIAS_PARA_MOVER = 14;

/** El panel de una pieza (ticket 588). Nulo si no existe, se anuló o es de un creador que no ve. */
export async function cargarPieza(db: Db, { userId, rol, piezaId, hoy }: { userId: string; rol: Rol; piezaId: string; hoy: string }) {
  const filtro = filtroDePiezasDesdeUrl({ pieza: piezaId });
  // Un id que no es un id no filtraría nada: abriría cualquier pieza.
  if (!filtro.piezaId) return null;
  const actor = { id: userId, rol };
  const base = await leerBaseDeMedia(db, actor);
  const { filas: [fila] } = await piezasDeMedia(db, base.creadores.map(({ id }) => id), filtro, hoy, 1, 1);
  if (!fila) return null;
  const creador = base.creadorDe.get(fila.creadorId)!;
  const { clase } = base.tipoDe.get(fila.tipoId)!;

  const publicada = fila.publicadaEn !== null;
  const [editores, agenda, trajo] = await Promise.all([
    editoresActivos(db),
    publicada ? null : leerAgendas(db, [creador], { desde: hoy, hasta: sumarDias(hoy, DIAS_DE_PUBLICACION), hoy }).then(({ agendas }) => agendas[0].agenda),
    publicada ? loQueTrajo() : null,
  ]);
  // La pieza conserva el programa en que nació: sus cifras son de ese, y quien no lo ve no las ve.
  async function loQueTrajo() {
    const alcance = await programasQueLimitan(actor, db);
    if (alcance && !(fila.programId && alcance.has(fila.programId))) return null;
    return (await resultadosDePiezas(db, [fila])).get(fila.id) ?? null;
  }

  const lugar = agenda && suLugar(agenda.dias, fila, clase);
  const pieza: PiezaAbierta = {
    // Con el día de hoy si le toca hoy: es el link que queda al publicarla.
    ...await aPiezaVista(base, fila, hoy, publicada ? undefined : lugar?.dia === hoy ? hoy : undefined),
    creadorId: creador.id,
    clase,
    editor: editores.find(({ id }) => id === fila.editorId) ?? null,
    notaDeCorreccion: fila.editadaEn === null && !publicada ? fila.notaDeCorreccion : null,
    lugar,
    destinos: agenda ? destinosDe({ dias: agenda.dias.slice(0, DIAS_PARA_MOVER) }, base.tipoDe, hoy).filter((destino) => destino.clase === clase && destino.pieza?.id !== fila.id) : [],
    trajo,
  };
  return { pieza, editores, tipos: opcionesDeMedia(base).tipos };
}

type Dias = Awaited<ReturnType<typeof leerAgendas>>["agendas"][number]["agenda"]["dias"];

function suLugar(dias: Dias, { id, fechaPublicacion, ...hechos }: HechosDePieza & { id: string; fechaPublicacion: string | null }, clase: ClaseDeContenido): LugarDePieza | null {
  const vuelveALaFila = fechaPublicacion !== null && puedeEsperarEnLaFila(hechos, clase);
  for (const { dia, espacios } of dias) {
    const espacio = espacios.find(({ pieza }) => pieza?.id === id);
    if (espacio) return { dia, hora: espacio.hora, espacioId: espacio.id, vuelveALaFila };
  }
  return fechaPublicacion ? { dia: fechaPublicacion, hora: null, espacioId: null, vuelveALaFila } : null;
}
