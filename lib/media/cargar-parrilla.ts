import type { Rol } from "@/lib/auth/roles";
import type { Db } from "@/lib/db/tipos";
import { diasDelRango, diasEntre, lunesDe, sumarDias, ultimoDiaDelMes } from "@/lib/dias-habiles";
import { comoVaSinEspacio, puedeEsperarEnLaFila } from "./agenda-de-creador";
import { elegirCreadores, leerAgendas, type AgendaLeida } from "./cargar-agenda";
import { espaciosDelDia } from "./espacios-del-dia";
import { estadoDePieza } from "./estado-de-pieza";
import { miniaturaQueSeVe } from "./miniatura";
import { MES } from "./lista-de-piezas";
import { creadoresVisibles } from "./piezas";
import type { MesVista, PiezaEnParrilla, QuienesSeVen, SemanaVista } from "./tipos-de-parrilla";

/** Media › Parrilla, semana y mes (ticket 326). */

type Entrada = { userId: string; rol: Rol; pedido: Record<string, string | undefined>; hoy: string };

/** Más allá no hay nada que ver, y una fecha escrita a mano en la URL pondría a la agenda a recorrer siglos. */
const DIAS_QUE_SE_VEN = 366;
const DIA = /^\d{4}-\d{2}-\d{2}$/;

function diaPedido(dia: string | undefined, hoy: string): string {
  return dia && DIA.test(dia) && Math.abs(diasEntre(hoy, dia)) <= DIAS_QUE_SE_VEN ? dia : hoy;
}

async function creadoresPedidos(db: Db, { userId, rol, pedido }: Entrada): Promise<{ elegidos: Awaited<ReturnType<typeof creadoresVisibles>>; quienes: QuienesSeVen }> {
  // El panel también abre los videos de uno desactivado: para mover uno hay que ver su semana.
  const activos = (await creadoresVisibles({ id: userId, rol }, db)).filter((creador) => creador.activo || (pedido.mover && creador.id === pedido.creador));
  const { elegidos, propio } = elegirCreadores(activos, pedido, userId);
  const esMio = ({ encargadoId }: (typeof activos)[number]) => encargadoId === userId;
  const uno = elegidos.find(({ id }) => id === pedido.creador);
  return {
    elegidos,
    quienes: {
      creadores: activos.map(({ id, nombre }) => ({ id, nombre })),
      viendo: uno?.id ?? (elegidos.length === activos.length ? "todos" : elegidos.every(esMio) ? "mios" : "otros"),
      primero: elegidos[0]?.id ?? null,
      hayMios: propio !== null && !activos.every(esMio),
    },
  };
}

export async function cargarSemana(db: Db, entrada: Entrada): Promise<SemanaVista> {
  const { hoy, pedido } = entrada;
  const lunes = lunesDe(diaPedido(pedido.semana, hoy));
  const { elegidos, quienes } = await creadoresPedidos(db, entrada);
  const { agendas, tipos } = await leerAgendas(db, elegidos, { desde: lunes, hasta: sumarDias(lunes, 6), hoy });
  const tipoDe = new Map(tipos.map((tipo) => [tipo.id, tipo]));
  const enParrilla = (pieza: AgendaLeida["piezas"][number]): PiezaEnParrilla => {
    const { clase } = tipoDe.get(pieza.tipoId)!;
    return { id: pieza.id, nombre: pieza.nombre, miniaturaUrl: miniaturaQueSeVe(pieza.miniaturaUrl), clase, paso: estadoDePieza(pieza), vuelveALaFila: puedeEsperarEnLaFila(pieza, clase) };
  };
  const movida = agendas.flatMap(({ piezas }) => piezas).find(({ id, publicadaEn }) => id === pedido.mover && publicadaEn === null);

  return {
    lunes,
    quienes,
    filas: agendas.filter(({ creador }) => !movida || creador.id === movida.creadorId).map(({ creador, agenda, parrilla }) => ({
      creadorId: creador.id,
      creador: creador.nombre,
      conHorario: parrilla.normas.some(({ hasta, espacios }) => espacios.length > 0 && (hasta === null || hasta >= hoy)),
      dias: agenda.dias.map(({ dia, espacios, sinEspacio }) => ({
        dia,
        espacios: espacios.map(({ id, hora, tipoId, estado, falta, espera, pieza }) => ({
          id, hora, tipo: tipoDe.get(tipoId)!.nombre, clase: tipoDe.get(tipoId)!.clase, estado, falta,
          espera: espera && enParrilla(espera), pieza: pieza && enParrilla(pieza),
        })),
        sinEspacio: sinEspacio.map((pieza) => ({ ...enParrilla(pieza), ...comoVaSinEspacio(pieza, tipoDe.get(pieza.tipoId)!.clase) })),
      })),
    })),
    moviendo: movida ? { ...enParrilla(movida), conDia: movida.fechaPublicacion !== null } : null,
  };
}

export async function cargarMes(db: Db, entrada: Entrada): Promise<MesVista> {
  const { hoy, pedido } = entrada;
  const mes = diaPedido(MES.test(pedido.mes ?? "") ? `${pedido.mes}-01` : undefined, hoy).slice(0, 7);
  const [desde, hasta] = [`${mes}-01`, ultimoDiaDelMes(mes)];
  const { elegidos, quienes } = await creadoresPedidos(db, entrada);
  const { agendas, tipos } = await leerAgendas(db, elegidos, { desde, hasta, hoy });
  const claseDe = new Map(tipos.map((tipo) => [tipo.id, tipo.clase]));
  const dias = diasDelRango(desde, hasta);

  return {
    mes,
    creadores: elegidos.map(({ id, nombre }) => ({ id, nombre })),
    dias: dias.map((dia, i) => ({
      dia,
      estados: agendas.map(({ agenda }) => {
        const { espacios, sinEspacio } = agenda.dias[i];
        return [...espacios.map(({ estado }) => estado), ...sinEspacio.filter((pieza) => pieza.publicadaEn).map(() => "publicada" as const)];
      }),
    })),
    cierre: agendas.map(({ creador, agenda, parrilla }) => {
      const espacios = agenda.dias.flatMap((dia) => dia.espacios);
      const publicadas = [...espacios.map(({ pieza }) => pieza), ...agenda.dias.flatMap((dia) => dia.sinEspacio)].filter((pieza) => pieza?.publicadaEn);
      return {
        creadorId: creador.id,
        creador: creador.nombre,
        publicadas: publicadas.length,
        espacios: dias.flatMap((dia) => espaciosDelDia(dia, parrilla)).filter(({ tipoId }) => claseDe.get(tipoId) !== "la_sube_el_creador").length,
        noSalieron: espacios.filter(({ estado }) => estado === "no_salio").length,
      };
    }),
    quienes,
  };
}
