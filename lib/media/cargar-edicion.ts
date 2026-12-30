import { createHash } from "node:crypto";
import { and, asc, eq, gte, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { Rol } from "@/lib/auth/roles";
import { capacidadesDeEdicion, creadores, guiones, piezas, tiposPieza, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { fechaDeInstanteEnBogota, medianocheDeBogota } from "@/lib/format";
import { vigente } from "@/lib/queries/vigente";
import { capacidadesVigentes, colaConVecinos, porCreador, quienesEditan, turnosDeLaCola, videosDelDia } from "./capacidad-de-edicion";
import { crudoDePieza } from "./crudo-de-pieza";
import { editoresActivos } from "./editores";
import { condicionDeEstado, estadoDePieza, type HechosDePieza } from "./estado-de-pieza";
import { inicioDelGuion } from "./inicio-del-guion";
import { filtroDeCreador, creadoresVisibles } from "./piezas";
import { POR_APROBAR, POR_ENVIAR } from "./tipos-de-edicion";
import type { CapacidadVista, ColumnaDeEdicion, EdicionVista, MiColaVista, PasoDelEditor, PiezaParaEditar, RenglonDeMiCola, TarjetaDeEdicion } from "./tipos-de-edicion";

/** Lo que leen Media › Edición y la cola del editor (ticket 580). */

/** De una pieza en edición, lo que cabe en una tarjeta y los hechos que dicen en qué va. */
const COLUMNAS_DE_TARJETA = {
  id: piezas.id,
  nombre: piezas.nombre,
  creadorId: piezas.creadorId,
  creador: creadores.nombre,
  inicio: inicioDelGuion,
  crudoUrl: piezas.crudoUrl,
  editadoUrl: piezas.editadoUrl,
  enviadaEn: piezas.enviadaEn,
  editadaEn: piezas.editadaEn,
  aprobadaEn: piezas.aprobadaEn,
  publicadaEn: piezas.publicadaEn,
};

/** Lo que además hace falta para editarla. Ni fecha, ni copy, ni CTA: el editor no ve la parrilla. */
const COLUMNAS_PARA_EDITAR = {
  ...COLUMNAS_DE_TARJETA,
  guion: guiones.texto,
  crudoVideoId: piezas.crudoVideoId,
  crudoVideoNombre: piezas.crudoVideoNombre,
  crudoDesdeSeg: piezas.crudoDesdeSeg,
  crudoHastaSeg: piezas.crudoHastaSeg,
  notaDeCorreccion: piezas.notaDeCorreccion,
};

/** Lo que todavía espera a un editor. Quien la use deja por fuera las permanentes y las anuladas, y une `tiposPieza`. */
export const POR_EDITAR = or(and(condicionDeEstado("grabado"), eq(tiposPieza.clase, "se_edita")), condicionDeEstado("enviado"));
/** De eso, lo que no está en la cola de nadie. */
const SIN_ENVIAR = and(POR_EDITAR, or(condicionDeEstado("grabado"), isNull(piezas.editorId)));

/** Lo entregado hoy cuenta para el cupo del día aunque ya esté aprobado o publicado. */
export const entregadaDesde = (dia: string) => gte(piezas.editadaEn, medianocheDeBogota(dia));
const entregadaEl = (dia: string) => (fila: { editadaEn: Date | null }) => fila.editadaEn !== null && fechaDeInstanteEnBogota(fila.editadaEn) === dia;

const ORDEN_DE_LA_COLA = [asc(piezas.ordenEnCola), asc(piezas.enviadaEn), asc(piezas.id)];

type FilaDeTarjeta = HechosDePieza & Omit<RenglonDeMiCola, "porCorregir"> & { editadoUrl: string | null };
type FilaParaEditar = FilaDeTarjeta & Omit<PiezaParaEditar, "crudo" | "porCorregir"> & Parameters<typeof crudoDePieza>[0];

/** Volvió si está otra vez en la cola y conserva el link de su entrega. No se mira la nota: las correcciones de antes del 30-dic pueden no tenerla. */
const aRenglon = (fila: FilaDeTarjeta): RenglonDeMiCola => ({
  id: fila.id,
  nombre: fila.nombre,
  creador: fila.creador,
  inicio: fila.inicio,
  porCorregir: estadoDePieza(fila) === "enviado" && fila.editadoUrl !== null,
});

function aPiezaParaEditar(fila: FilaParaEditar): PiezaParaEditar {
  return {
    ...aRenglon(fila),
    guion: fila.guion,
    crudo: crudoDePieza(fila),
    editadoUrl: fila.editadoUrl,
    notaDeCorreccion: fila.notaDeCorreccion,
  };
}

function pasoDelEditor(fila: HechosDePieza): PasoDelEditor {
  const estado = estadoDePieza(fila);
  return estado === "enviado" ? "por-editar" : estado === "editado" ? "en-revision" : "aprobado";
}

const columnasDeCapacidad = {
  editorId: capacidadesDeEdicion.editorId,
  creadorId: capacidadesDeEdicion.creadorId,
  videosPorDia: capacidadesDeEdicion.videosPorDia,
  diasQueEdita: capacidadesDeEdicion.diasQueEdita,
  rigeDesde: capacidadesDeEdicion.rigeDesde,
};

export function leerCapacidades(db: Db, donde: SQL | undefined) {
  return db.select(columnasDeCapacidad).from(capacidadesDeEdicion).where(donde).orderBy(asc(capacidadesDeEdicion.rigeDesde));
}

export async function cargarMiCola(db: Db, { userId, hoy, piezaId }: { userId: string; hoy: string; piezaId?: string }): Promise<MiColaVista> {
  const [filas, capacidades] = await Promise.all([
    db
      .select(COLUMNAS_PARA_EDITAR)
      .from(piezas)
      .innerJoin(creadores, eq(creadores.id, piezas.creadorId))
      .leftJoin(guiones, eq(guiones.id, piezas.guionId))
      .where(and(
        eq(piezas.editorId, userId),
        eq(piezas.permanente, false),
        vigente(piezas),
        or(condicionDeEstado("enviado"), condicionDeEstado("editado"), entregadaDesde(hoy)),
      ))
      .orderBy(...ORDEN_DE_LA_COLA),
    leerCapacidades(db, eq(capacidadesDeEdicion.editorId, userId)),
  ]);
  const cola = filas.filter((fila) => estadoDePieza(fila) === "enviado");
  const { ahora, hoy: deHoy, despues, tocanHoy } = turnosDeLaCola({
    cola,
    primera: cola[0]?.id,
    capacidades,
    entregadasHoy: filas.filter(entregadaEl(hoy)),
    hoy,
  });
  const abierta = filas.find((fila) => fila.id === piezaId);
  return {
    ahora: ahora && aPiezaParaEditar(ahora),
    hoy: deHoy.map(aRenglon),
    despues: despues.map(aRenglon),
    entregados: filas.filter((fila) => pasoDelEditor(fila) !== "por-editar").map((fila) => ({ ...aRenglon(fila), paso: pasoDelEditor(fila) })),
    tocanHoy,
    enCola: cola.length,
    abierto: abierta ? { ...aPiezaParaEditar(abierta), paso: pasoDelEditor(abierta) } : null,
  };
}

export function capacidadesDeLaVista(
  filas: Awaited<ReturnType<typeof leerCapacidades>>,
  editores: EdicionVista["editores"],
  creadoresDeLaVista: readonly { id: string; nombre: string }[],
  hoy: string,
): CapacidadVista[] {
  const filasDe = porCreador(filas);
  return editores.flatMap((editor) => creadoresDeLaVista.flatMap((creador) => {
    const suyas = (filasDe.get(creador.id) ?? []).filter((fila) => fila.editorId === editor.id);
    if (suyas.length === 0) return [];
    const regla = ({ videosPorDia, diasQueEdita, rigeDesde }: (typeof suyas)[number]) => ({ videosPorDia, diasQueEdita, rigeDesde });
    const [rige] = capacidadesVigentes(suyas, hoy);
    return [{
      editorId: editor.id,
      editor: editor.nombre,
      creadorId: creador.id,
      creador: creador.nombre,
      hoy: rige ? regla(rige) : null,
      cambios: suyas.filter((fila) => fila.rigeDesde > hoy).map(regla),
    }];
  }));
}

/** Cuántas tarjetas trae cada columna de una vez; las demás, al bajar. */
const TARJETAS_POR_PAGINA = 30;

interface EntradaDeEdicion {
  userId: string;
  rol: Rol;
  pedido: Record<string, string | undefined>;
  hoy: string;
}

export async function cargarEdicion(db: Db, { userId, rol, pedido, hoy }: EntradaDeEdicion): Promise<EdicionVista> {
  const { enFiltro, creadorId, ids } = await queSeVe(db, { userId, rol, pedido });
  const [editores, porEnviar, colas, porAprobar] = await Promise.all([
    editoresActivos(db),
    leerPagina(db, POR_ENVIAR, ids, 0),
    leerColas(db, ids, hoy),
    leerPagina(db, POR_APROBAR, ids, 0),
  ]);
  const personas = new Map([...colas.conCola, ...editores.map(({ id, nombre }) => [id, nombre] as const)]);
  const deEditores = [...personas].sort(([, a], [, b]) => a.localeCompare(b, "es")).map(([clave, titulo]): ColumnaDeEdicion => {
    const { tarjetas, cupo } = colas.de(clave);
    // Un cambio más allá de la primera página también cuenta: por eso la huella es de la cola entera.
    const huella = createHash("sha1").update(JSON.stringify(tarjetas)).digest("hex");
    return { clave, titulo, cupo, huella, cantidad: tarjetas.length, tarjetas: tarjetas.slice(0, TARJETAS_POR_PAGINA) };
  });
  return {
    columnas: [
      { clave: POR_ENVIAR, titulo: "Por enviar", cupo: null, ...porEnviar },
      ...deEditores,
      { clave: POR_APROBAR, titulo: "Por aprobar", cupo: null, ...porAprobar },
    ],
    editores,
    susEditores: colas.susEditores(editores),
    creadores: enFiltro,
    creadorId,
  };
}

/** La página siguiente de una columna. Vacía si la columna ya no está. */
export async function masDeEdicion(db: Db, { clave, offset, hoy, ...entrada }: EntradaDeEdicion & { clave: string; offset: number }) {
  const { ids } = await queSeVe(db, entrada);
  const pagina = async () => {
    if (clave === POR_ENVIAR || clave === POR_APROBAR) return leerPagina(db, clave, ids, offset);
    const { tarjetas } = (await leerColas(db, ids, hoy)).de(clave);
    return { tarjetas: tarjetas.slice(offset, offset + TARJETAS_POR_PAGINA), cantidad: tarjetas.length };
  };
  const { tarjetas, cantidad } = await pagina();
  const siguienteOffset = offset + tarjetas.length;
  return { tarjetas, siguienteOffset, hayMas: siguienteOffset < cantidad };
}

async function queSeVe(db: Db, { userId, rol, pedido }: Omit<EntradaDeEdicion, "hoy">) {
  return filtroDeCreador(await creadoresVisibles({ id: userId, rol }, db), pedido.creador);
}

const COLUMNAS_DE_EDICION = {
  ...COLUMNAS_DE_TARJETA,
  tipo: tiposPieza.nombre,
  fecha: piezas.fechaPublicacion,
  editorId: piezas.editorId,
  editorNombre: users.nombre,
  editorEmail: users.email,
};

/** Por enviar y Por aprobar crecen sin techo: el orden, el corte y la cuenta los resuelve la base. */
const SIN_COLA = {
  [POR_ENVIAR]: { condicion: SIN_ENVIAR, orden: [sql`${piezas.fechaPublicacion} asc nulls last`, asc(piezas.nombre), asc(piezas.id)] },
  [POR_APROBAR]: { condicion: condicionDeEstado("editado"), orden: [asc(piezas.editadaEn), asc(piezas.id)] },
};

async function leerPagina(db: Db, clave: keyof typeof SIN_COLA, ids: string[], offset: number) {
  const { condicion, orden } = SIN_COLA[clave];
  const filas = await db
    .select({
      ...COLUMNAS_DE_EDICION,
      cantidad: sql<number>`(count(*) over ())::int`,
      huella: sql<string>`(sum(hashtext(concat_ws('|', ${piezas.id}, ${piezas.nombre}, ${tiposPieza.nombre}, ${piezas.fechaPublicacion}, ${piezas.editorId}, ${piezas.editadoUrl}, ${piezas.editadaEn}))) over ())::text`,
    })
    .from(piezas)
    .innerJoin(creadores, eq(creadores.id, piezas.creadorId))
    .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
    .leftJoin(users, eq(users.id, piezas.editorId))
    .where(and(inArray(piezas.creadorId, ids), eq(piezas.permanente, false), vigente(piezas), condicion))
    .orderBy(...orden)
    .limit(TARJETAS_POR_PAGINA)
    .offset(offset);
  return { tarjetas: filas.map((fila) => aTarjeta(fila)), cantidad: filas[0]?.cantidad ?? 0, huella: filas[0]?.huella ?? "" };
}

/**
 * La cola de cada editor, entera: Ahora, Hoy y Después dependen de los videos que van antes. Se lee también lo de creadores que no se
 * están viendo, porque sin eso el segundo de alguien saldría como «Ahora»; de aquí no pasa.
 */
async function leerColas(db: Db, ids: string[], hoy: string) {
  const [capacidades, filas] = await Promise.all([
    leerCapacidades(db, inArray(capacidadesDeEdicion.creadorId, ids)),
    db
      .select(COLUMNAS_DE_EDICION)
      .from(piezas)
      .innerJoin(creadores, eq(creadores.id, piezas.creadorId))
      .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
      .innerJoin(users, eq(users.id, piezas.editorId))
      .where(and(
        eq(piezas.permanente, false),
        vigente(piezas),
        or(condicionDeEstado("enviado"), and(inArray(piezas.creadorId, ids), entregadaDesde(hoy))),
      ))
      .orderBy(...ORDEN_DE_LA_COLA),
  ]);
  const seVen = new Set(ids);
  const enCola = filas.filter((fila) => estadoDePieza(fila) === "enviado");
  const visibles = filas.filter((fila) => seVen.has(fila.creadorId));

  return {
    susEditores: (editores: EdicionVista["editores"]) => {
      const capacidadesDe = porCreador(deQuienesEditan(capacidades, editores));
      return Object.fromEntries(ids.map((creadorId) => {
        const porEditor = (suyas: typeof filas) => new Map([...Map.groupBy(suyas.filter((fila) => fila.creadorId === creadorId), (fila) => fila.editorId ?? "")].map(([id, { length }]) => [id, length]));
        return [creadorId, quienesEditan({ capacidades: capacidadesDe.get(creadorId) ?? [], enCola: porEditor(enCola), entregadasHoy: porEditor(filas.filter(entregadaEl(hoy))), hoy })];
      }));
    },
    /** Quién tiene videos a la vista, con su nombre: también quien ya no es editor. */
    conCola: enCola.flatMap((fila) => (fila.editorId && seVen.has(fila.creadorId) ? [[fila.editorId, nombreDelEditor(fila)] as const] : [])),
    de(editorId: string) {
      const suya = enCola.filter((fila) => fila.editorId === editorId);
      const { cupo, ...turnos } = turnosDeLaCola({
        cola: suya.filter((fila) => seVen.has(fila.creadorId)),
        primera: suya[0]?.id,
        capacidades: capacidades.filter((fila) => fila.editorId === editorId),
        entregadasHoy: visibles.filter((fila) => fila.editorId === editorId).filter(entregadaEl(hoy)),
        hoy,
      });
      return { cupo, tarjetas: colaConVecinos(turnos).map(({ pieza, turno, abreTurno, subeCon, bajaCon }) => aTarjeta(pieza, { turno, abre: abreTurno, subeCon, bajaCon })) };
    },
  };
}

type FilaDeEdicion = FilaDeTarjeta & Pick<TarjetaDeEdicion, "creadorId" | "tipo" | "fecha"> & { editorId: string | null; editorNombre: string | null; editorEmail: string | null };

const nombreDelEditor = (fila: FilaDeEdicion) => fila.editorNombre ?? fila.editorEmail ?? "Sin editor";

const aTarjeta = (fila: FilaDeEdicion, puesto: TarjetaDeEdicion["puesto"] = null): TarjetaDeEdicion => ({
  ...aRenglon(fila),
  creadorId: fila.creadorId,
  tipo: fila.tipo,
  fecha: fila.fecha,
  editadoUrl: fila.editadoUrl,
  editor: fila.editorId ? { id: fila.editorId, nombre: nombreDelEditor(fila) } : null,
  puesto,
});

/** Quien ya no es editor conserva sus filas de capacidad, pero no va a editar nada. */
const deQuienesEditan = <F extends { editorId: string }>(filas: readonly F[], editores: EdicionVista["editores"]) => filas.filter((fila) => editores.some(({ id }) => id === fila.editorId));

type CreadorConNombre = { id: string; nombre: string };

const cuenta = (condicion: SQL | undefined) => sql<number>`count(*) filter (where ${condicion})::int`;

/** Cuántas hay en «Por enviar» y en «Por aprobar» de `cargarEdicion`, sin traerlas. */
export async function contarEdicion(db: Db, creadorIds: readonly string[]): Promise<{ porEnviar: number; porAprobar: number }> {
  const [cuentas] = await db
    .select({
      porEnviar: cuenta(SIN_ENVIAR),
      porAprobar: cuenta(condicionDeEstado("editado")),
    })
    .from(piezas)
    .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
    .where(and(inArray(piezas.creadorId, [...creadorIds]), eq(piezas.permanente, false), vigente(piezas)));
  return cuentas;
}

/** Con qué se calcula la salud de edición de cada creador: lo que espera, quién edita y lo que ya entregó hoy. */
export async function leerCuentasDeEdicion<C extends CreadorConNombre>(db: Db, creadores: readonly C[], hoy: string) {
  const ids = creadores.map((creador) => creador.id);

  const [editores, conteos, filasDeCapacidad] = await Promise.all([
    editoresActivos(db),
    db
      .select({ creadorId: piezas.creadorId, editorId: piezas.editorId, porEditar: cuenta(POR_EDITAR), enCola: cuenta(condicionDeEstado("enviado")), entregadasHoy: cuenta(entregadaDesde(hoy)) })
      .from(piezas)
      .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
      .where(and(inArray(piezas.creadorId, ids), eq(piezas.permanente, false), vigente(piezas), or(POR_EDITAR, entregadaDesde(hoy))))
      .groupBy(piezas.creadorId, piezas.editorId),
    leerCapacidades(db, inArray(capacidadesDeEdicion.creadorId, ids)),
  ]);

  const capacidadesDe = porCreador(deQuienesEditan(filasDeCapacidad, editores));
  const conteosDe = porCreador(conteos);

  return creadores.map((creador) => {
    const suyos = conteosDe.get(creador.id) ?? [];
    const capacidades = capacidadesDe.get(creador.id) ?? [];
    const editanHoy = capacidadesVigentes(capacidades, hoy).filter((fila) => videosDelDia(fila, hoy) > 0).map((fila) => fila.editorId);
    const entregadasHoy = new Map(editanHoy.map((id) => [id, suyos.find((fila) => fila.editorId === id)?.entregadasHoy ?? 0]));
    const porEditar = suyos.reduce((suma, fila) => suma + fila.porEditar, 0);
    const enCola = new Map(suyos.map((fila) => [fila.editorId ?? "", fila.enCola]));
    return { creador, cuenta: { porEditar, capacidades, entregadasHoy, hoy }, susEditores: quienesEditan({ capacidades, entregadasHoy, enCola, hoy }) };
  });
}
