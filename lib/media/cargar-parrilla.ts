import type { Rol } from "@/lib/auth/roles";
import type { Db } from "@/lib/db/tipos";
import { diasDelRango, diasEntre, lunesDe, sumarDias, ultimoDiaDelMes } from "@/lib/dias-habiles";
import { elegirCreadores, leerAgendas, opcionesDelFiltro, type AgendaLeida } from "./cargar-agenda";
import { espaciosDelDia } from "./espacios-del-dia";
import { MES } from "./lista-de-piezas";
import { creadoresVisibles } from "./piezas";
import type { MesVista, PiezaEnParrilla, SemanaVista } from "./tipos-de-parrilla";

/** Media › Parrilla, semana y mes (ticket 326). */

type Entrada = { userId: string; rol: Rol; pedido: Record<string, string | undefined>; hoy: string };

/** Más allá no hay nada que ver, y una fecha escrita a mano en la URL pondría a la agenda a recorrer siglos. */
const DIAS_QUE_SE_VEN = 366;
const DIA = /^\d{4}-\d{2}-\d{2}$/;

function diaPedido(dia: string | undefined, hoy: string): string {
  return dia && DIA.test(dia) && Math.abs(diasEntre(hoy, dia)) <= DIAS_QUE_SE_VEN ? dia : hoy;
}

/** El mes de la URL ('AAAA-MM'), o el de hoy si no viene o no sirve. */
export function mesPedido(mes: string | undefined, hoy: string): string {
  return diaPedido(MES.test(mes ?? "") ? `${mes}-01` : undefined, hoy).slice(0, 7);
}

async function creadoresPedidos(db: Db, { userId, rol, pedido }: Entrada) {
  const activos = (await creadoresVisibles({ id: userId, rol }, db)).filter((creador) => creador.activo);
  return { activos, ...elegirCreadores(activos, pedido, userId) };
}

export async function cargarSemana(db: Db, entrada: Entrada): Promise<SemanaVista> {
  const { hoy } = entrada;
  const lunes = lunesDe(diaPedido(entrada.pedido.semana, hoy));
  const domingo = sumarDias(lunes, 6);
  const { activos, elegidos, propio } = await creadoresPedidos(db, entrada);
  const [{ agendas, tipos }, filtro] = await Promise.all([
    leerAgendas(db, elegidos, { desde: lunes, hasta: sumarDias(domingo, 7), hoy }),
    opcionesDelFiltro(db, activos, propio),
  ]);
  const tipoDe = new Map(tipos.map((tipo) => [tipo.id, tipo]));
  const enParrilla = (pieza: AgendaLeida["agenda"]["atrasadas"][number]): PiezaEnParrilla => ({
    id: pieza.id, nombre: pieza.nombre, tipoId: pieza.tipoId, tipo: tipoDe.get(pieza.tipoId)!.nombre, aMano: pieza.fechaPublicacion !== null,
  });

  return {
    lunes,
    filas: agendas.map(({ creador, agenda }) => ({
      creadorId: creador.id,
      creador: creador.nombre,
      dias: agenda.dias.slice(0, 7).map(({ dia, espacios, sinEspacio }) => ({
        dia,
        espacios: espacios.map(({ id, nombre, hora, tipoId, estado, listaEl, falta, espera, pieza }) => ({
          id, nombre, hora, tipoId, tipo: tipoDe.get(tipoId)!.nombre, clase: tipoDe.get(tipoId)!.clase, estado, listaEl, falta, espera: espera && { id: espera.id, nombre: espera.nombre },
          pieza: pieza && enParrilla(pieza),
        })),
        sinEspacio: sinEspacio.map((pieza) => ({ ...enParrilla(pieza), clase: tipoDe.get(pieza.tipoId)!.clase, publicada: pieza.publicadaEn !== null })),
      })),
      destinos: agenda.dias.filter(({ dia }) => dia >= hoy).flatMap(({ dia, espacios }) =>
        espacios.filter(({ estado }) => estado !== "publicada").map(({ id, hora, tipoId, pieza }) => ({
          dia, espacioId: id, hora, tipo: tipoDe.get(tipoId)!.nombre, clase: tipoDe.get(tipoId)!.clase, pieza: pieza && { id: pieza.id, nombre: pieza.nombre },
        }))),
    })),
    tipos: tipos.map(({ id, nombre, activo }) => ({ id, nombre, activo })),
    atrasadas: agendas.reduce((suma, { agenda }) => suma + agenda.atrasadas.length, 0),
    filtro,
  };
}

export async function cargarMes(db: Db, entrada: Entrada): Promise<MesVista> {
  const { hoy, pedido } = entrada;
  const mes = mesPedido(pedido.mes, hoy);
  const [desde, hasta] = [`${mes}-01`, ultimoDiaDelMes(mes)];
  const { activos, elegidos, propio } = await creadoresPedidos(db, entrada);
  const [{ agendas, tipos }, filtro] = await Promise.all([leerAgendas(db, elegidos, { desde, hasta, hoy }), opcionesDelFiltro(db, activos, propio)]);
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
    filtro,
  };
}
