import { and, asc, eq, gte, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { Rol } from "@/lib/auth/roles";
import { capacidadesDeEdicion, creadores, guiones, piezas, tiposPieza, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { fechaDeInstanteEnBogota, medianocheDeBogota } from "@/lib/format";
import { vigente } from "@/lib/queries/vigente";
import { capacidadesVigentes, colaConVecinos, porCreador, turnosDeLaCola, videosDelDia, type CupoDeHoy } from "./capacidad-de-edicion";
import { editoresActivos } from "./editores";
import { condicionDeEstado, estadoDePieza, type HechosDePieza } from "./estado-de-pieza";
import { inicioDelGuion } from "./inicio-del-guion";
import { creadoresVisibles } from "./piezas";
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
  crudoDesdeSeg: piezas.crudoDesdeSeg,
  crudoHastaSeg: piezas.crudoHastaSeg,
  notaDeCorreccion: piezas.notaDeCorreccion,
};

/** Lo que todavía espera a un editor. Quien la use deja por fuera las permanentes y las anuladas, y une `tiposPieza`. */
export const POR_EDITAR = or(and(condicionDeEstado("grabado"), eq(tiposPieza.clase, "se_edita")), condicionDeEstado("enviado"));

/** Lo entregado hoy cuenta para el cupo del día aunque ya esté aprobado o publicado. */
export const entregadaDesde = (dia: string) => gte(piezas.editadaEn, medianocheDeBogota(dia));
const entregadaEl = (dia: string) => (fila: { editadaEn: Date | null }) => fila.editadaEn !== null && fechaDeInstanteEnBogota(fila.editadaEn) === dia;

const ORDEN_DE_LA_COLA = [asc(piezas.ordenEnCola), asc(piezas.enviadaEn), asc(piezas.id)];

type FilaDeTarjeta = HechosDePieza & Omit<RenglonDeMiCola, "porCorregir"> & { editadoUrl: string | null };
type FilaParaEditar = FilaDeTarjeta & Omit<PiezaParaEditar, "crudo" | "porCorregir"> & { crudoDesdeSeg: number | null; crudoHastaSeg: number | null };

/** Volvió si está otra vez en la cola y conserva el link de su entrega: la nota es opcional. */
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
    crudo: fila.crudoUrl ? { url: fila.crudoUrl, desdeSeg: fila.crudoDesdeSeg, hastaSeg: fila.crudoHastaSeg } : null,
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

export async function cargarEdicion(db: Db, entrada: EntradaDeEdicion): Promise<EdicionVista> {
  const { columnas, ...vista } = await leerColumnas(db, entrada);
  return { ...vista, columnas: columnas.map((columna) => ({ ...columna, tarjetas: columna.tarjetas.slice(0, TARJETAS_POR_PAGINA) })) };
}

/** La página siguiente de una columna. Vacía si la columna ya no está. */
export async function masDeEdicion(db: Db, { clave, offset, ...entrada }: EntradaDeEdicion & { clave: string; offset: number }) {
  const todas = (await leerColumnas(db, entrada)).columnas.find((columna) => columna.clave === clave)?.tarjetas ?? [];
  const siguienteOffset = offset + TARJETAS_POR_PAGINA;
  return { tarjetas: todas.slice(offset, siguienteOffset), siguienteOffset, hayMas: siguienteOffset < todas.length };
}

/** Las columnas completas: el puesto de un video depende de los que tiene antes. */
async function leerColumnas(db: Db, { userId, rol, pedido, hoy }: EntradaDeEdicion): Promise<EdicionVista> {
  const visibles = await creadoresVisibles({ id: userId, rol }, db);
  const activos = visibles.filter((creador) => creador.activo).map(({ id, nombre }) => ({ id, nombre }));
  const creadorId = activos.find((creador) => creador.id === pedido.creador)?.id ?? null;
  const ids = creadorId ? [creadorId] : visibles.map((creador) => creador.id);

  const [editores, capacidades, filas] = await Promise.all([
    editoresActivos(db),
    leerCapacidades(db, inArray(capacidadesDeEdicion.creadorId, ids)),
    db
      .select({
        ...COLUMNAS_DE_TARJETA,
        tipo: tiposPieza.nombre,
        fecha: piezas.fechaPublicacion,
        editorId: piezas.editorId,
        editorNombre: users.nombre,
        editorEmail: users.email,
      })
      .from(piezas)
      .innerJoin(creadores, eq(creadores.id, piezas.creadorId))
      .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
      .leftJoin(users, eq(users.id, piezas.editorId))
      .where(and(
        eq(piezas.permanente, false),
        vigente(piezas),
        or(
          and(inArray(piezas.creadorId, ids), or(POR_EDITAR, condicionDeEstado("editado"), entregadaDesde(hoy))),
          // Las colas completas: sin lo que no se está viendo, el segundo de alguien saldría como «Ahora». De aquí no pasa.
          condicionDeEstado("enviado"),
        ),
      ))
      .orderBy(...ORDEN_DE_LA_COLA),
  ]);

  const seVen = new Set(ids);
  const primeras = new Map<string, string>();
  const personas = new Map(editores.map((editor) => [editor.id, editor.nombre]));
  const colas = new Map<string, typeof filas>();
  const porEnviar: TarjetaDeEdicion[] = [];
  const porAprobar: { editadaEn: Date; tarjeta: TarjetaDeEdicion }[] = [];
  for (const fila of filas) {
    const enCola = estadoDePieza(fila) === "enviado" ? fila.editorId : null;
    if (enCola && !primeras.has(enCola)) primeras.set(enCola, fila.id);
    if (!seVen.has(fila.creadorId)) continue;
    if (enCola) {
      if (!personas.has(enCola)) personas.set(enCola, nombreDelEditor(fila));
      const suya = colas.get(enCola);
      if (suya) suya.push(fila);
      else colas.set(enCola, [fila]);
    } else if (fila.editadaEn === null) {
      porEnviar.push(aTarjeta(fila));
    } else if (estadoDePieza(fila) === "editado") {
      porAprobar.push({ editadaEn: fila.editadaEn, tarjeta: aTarjeta(fila) });
    }
  }
  porEnviar.sort((a, b) => (a.fecha ?? "9999").localeCompare(b.fecha ?? "9999") || a.nombre.localeCompare(b.nombre, "es"));
  porAprobar.sort((a, b) => Number(a.editadaEn) - Number(b.editadaEn));

  const columna = (clave: string, titulo: string, tarjetas: TarjetaDeEdicion[], cupo: CupoDeHoy | null = null): ColumnaDeEdicion => ({ clave, titulo, cupo, tarjetas, cantidad: tarjetas.length });
  const deEditores = [...personas].sort(([, a], [, b]) => a.localeCompare(b, "es")).map(([editorId, editor]) => {
    const { cupo, ...turnos } = turnosDeLaCola({
      cola: colas.get(editorId) ?? [],
      primera: primeras.get(editorId),
      capacidades: capacidades.filter((fila) => fila.editorId === editorId),
      entregadasHoy: filas.filter((fila) => fila.editorId === editorId && seVen.has(fila.creadorId)).filter(entregadaEl(hoy)),
      hoy,
    });
    const tarjetas = colaConVecinos(turnos).map(({ pieza, turno, abreTurno, subeCon, bajaCon }) => aTarjeta(pieza, { turno, abre: abreTurno, subeCon, bajaCon }));
    return columna(editorId, editor, tarjetas, cupo);
  });
  return {
    columnas: [columna(POR_ENVIAR, "Por enviar", porEnviar), ...deEditores, columna(POR_APROBAR, "Por aprobar", porAprobar.map(({ tarjeta }) => tarjeta))],
    editores,
    creadores: activos,
    creadorId,
  };
}

type FilaDeEdicion = FilaDeTarjeta & Pick<TarjetaDeEdicion, "tipo" | "fecha"> & { editorId: string | null; editorNombre: string | null; editorEmail: string | null };

const nombreDelEditor = (fila: FilaDeEdicion) => fila.editorNombre ?? fila.editorEmail ?? "Sin editor";

const aTarjeta = (fila: FilaDeEdicion, puesto: TarjetaDeEdicion["puesto"] = null): TarjetaDeEdicion => ({
  ...aRenglon(fila),
  tipo: fila.tipo,
  fecha: fila.fecha,
  editadoUrl: fila.editadoUrl,
  editor: fila.editorId ? { id: fila.editorId, nombre: nombreDelEditor(fila) } : null,
  puesto,
});

type CreadorConNombre = { id: string; nombre: string };

const cuenta = (condicion: SQL | undefined) => sql<number>`count(*) filter (where ${condicion})::int`;

/** Cuántas hay en «Por enviar» y en «Por aprobar» de `cargarEdicion`, sin traerlas. */
export async function contarEdicion(db: Db, creadorIds: readonly string[]): Promise<{ porEnviar: number; porAprobar: number }> {
  const [cuentas] = await db
    .select({
      porEnviar: cuenta(and(POR_EDITAR, or(condicionDeEstado("grabado"), isNull(piezas.editorId)))),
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
      .select({ creadorId: piezas.creadorId, editorId: piezas.editorId, porEditar: cuenta(POR_EDITAR), entregadasHoy: cuenta(entregadaDesde(hoy)) })
      .from(piezas)
      .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
      .where(and(inArray(piezas.creadorId, ids), eq(piezas.permanente, false), vigente(piezas), or(POR_EDITAR, entregadaDesde(hoy))))
      .groupBy(piezas.creadorId, piezas.editorId),
    leerCapacidades(db, inArray(capacidadesDeEdicion.creadorId, ids)),
  ]);

  // Quien ya no es editor conserva sus filas de capacidad, pero no va a editar nada.
  const deEditoresActivos = filasDeCapacidad.filter((fila) => editores.some((editor) => editor.id === fila.editorId));
  const capacidadesDe = porCreador(deEditoresActivos);
  const vistasDe = porCreador(capacidadesDeLaVista(deEditoresActivos, editores, creadores, hoy));
  const conteosDe = porCreador(conteos);

  return creadores.map((creador) => {
    const suyos = conteosDe.get(creador.id) ?? [];
    const capacidades = capacidadesDe.get(creador.id) ?? [];
    const editanHoy = capacidadesVigentes(capacidades, hoy).filter((fila) => videosDelDia(fila, hoy) > 0).map((fila) => fila.editorId);
    const entregadasHoy = new Map(editanHoy.map((id) => [id, suyos.find((fila) => fila.editorId === id)?.entregadasHoy ?? 0]));
    const porEditar = suyos.reduce((suma, fila) => suma + fila.porEditar, 0);
    return { creador, cuenta: { porEditar, capacidades, entregadasHoy, hoy }, vistas: vistasDe.get(creador.id) ?? [] };
  });
}
