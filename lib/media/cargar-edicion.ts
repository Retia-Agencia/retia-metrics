import { and, asc, eq, gte, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { Rol } from "@/lib/auth/roles";
import { capacidadesDeEdicion, creadores, guiones, piezas, tiposPieza, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { fechaDeInstanteEnBogota, medianocheDeBogota } from "@/lib/format";
import { vigente } from "@/lib/queries/vigente";
import { capacidadesVigentes, loQueTocaHoy, porCreador, videosDelDia } from "./capacidad-de-edicion";
import { editoresActivos } from "./editores";
import { condicionDeEstado, estadoDePieza } from "./estado-de-pieza";
import { creadoresVisibles } from "./piezas";
import type { CapacidadVista, EdicionVista, MiColaVista, PiezaEnEdicion, PiezaParaEditar } from "./tipos-de-edicion";

/** Lo que leen Media › Edición y la cola del editor (ticket 580). */

/** Todo lo que se lee para la cola de un editor: ni fecha, ni copy, ni CTA. */
const COLUMNAS_PARA_EDITAR = {
  id: piezas.id,
  nombre: piezas.nombre,
  creadorId: piezas.creadorId,
  creador: creadores.nombre,
  guion: guiones.texto,
  crudoUrl: piezas.crudoUrl,
  crudoDesdeSeg: piezas.crudoDesdeSeg,
  crudoHastaSeg: piezas.crudoHastaSeg,
  editadoUrl: piezas.editadoUrl,
  notaDeCorreccion: piezas.notaDeCorreccion,
  enviadaEn: piezas.enviadaEn,
  editadaEn: piezas.editadaEn,
  aprobadaEn: piezas.aprobadaEn,
  publicadaEn: piezas.publicadaEn,
};

/** Lo que todavía espera a un editor. Quien la use deja por fuera las permanentes y las anuladas, y une `tiposPieza`. */
export const POR_EDITAR = or(and(condicionDeEstado("grabado"), eq(tiposPieza.clase, "se_edita")), condicionDeEstado("enviado"));

/** Lo entregado hoy cuenta para el cupo del día aunque ya esté aprobado o publicado. */
export const entregadaDesde = (dia: string) => gte(piezas.editadaEn, medianocheDeBogota(dia));

const ORDEN_DE_LA_COLA = [asc(piezas.ordenEnCola), asc(piezas.enviadaEn), asc(piezas.id)];

type FilaParaEditar = Omit<PiezaParaEditar, "crudo"> & { crudoUrl: string | null; crudoDesdeSeg: number | null; crudoHastaSeg: number | null };

function aPiezaParaEditar(fila: FilaParaEditar): PiezaParaEditar {
  return {
    id: fila.id,
    nombre: fila.nombre,
    creador: fila.creador,
    guion: fila.guion,
    crudo: fila.crudoUrl ? { url: fila.crudoUrl, desdeSeg: fila.crudoDesdeSeg, hastaSeg: fila.crudoHastaSeg } : null,
    editadoUrl: fila.editadoUrl,
    notaDeCorreccion: fila.notaDeCorreccion,
  };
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

export async function cargarMiCola(db: Db, { userId, hoy }: { userId: string; hoy: string }): Promise<MiColaVista> {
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
  const { tocanHoy, siguen } = loQueTocaHoy({
    cola: filas.filter((fila) => estadoDePieza(fila) === "enviado"),
    capacidades,
    entregadasHoy: filas.filter((fila) => fila.editadaEn !== null && fechaDeInstanteEnBogota(fila.editadaEn) === hoy),
    hoy,
  });
  return {
    tocanHoy: tocanHoy.map(aPiezaParaEditar),
    siguen: siguen.map(aPiezaParaEditar),
    enRevision: filas.filter((fila) => estadoDePieza(fila) === "editado").map(aPiezaParaEditar),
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

export async function cargarEdicion(
  db: Db,
  { userId, rol, pedido, hoy }: { userId: string; rol: Rol; pedido: Record<string, string | undefined>; hoy: string },
): Promise<EdicionVista> {
  const visibles = await creadoresVisibles({ id: userId, rol }, db);
  const activos = visibles.filter((creador) => creador.activo).map(({ id, nombre }) => ({ id, nombre }));
  const creadorId = activos.find((creador) => creador.id === pedido.creador)?.id ?? null;
  const mirados = creadorId ? visibles.filter((creador) => creador.id === creadorId) : visibles;
  const ids = mirados.map((creador) => creador.id);

  const [editores, filas, filasDeCapacidad] = await Promise.all([
    editoresActivos(db),
    db
      .select({
        ...COLUMNAS_PARA_EDITAR,
        tipo: tiposPieza.nombre,
        fecha: piezas.fechaPublicacion,
        editorId: piezas.editorId,
        editorNombre: users.nombre,
        editorEmail: users.email,
      })
      .from(piezas)
      .innerJoin(creadores, eq(creadores.id, piezas.creadorId))
      .innerJoin(tiposPieza, eq(tiposPieza.id, piezas.tipoId))
      .leftJoin(guiones, eq(guiones.id, piezas.guionId))
      .leftJoin(users, eq(users.id, piezas.editorId))
      .where(and(
        inArray(piezas.creadorId, ids),
        eq(piezas.permanente, false),
        vigente(piezas),
        or(POR_EDITAR, condicionDeEstado("editado")),
      ))
      .orderBy(...ORDEN_DE_LA_COLA),
    leerCapacidades(db, inArray(capacidadesDeEdicion.creadorId, ids)),
  ]);

  const colas = new Map<string, EdicionVista["colas"][number]>();
  const porEnviar: PiezaEnEdicion[] = [];
  const porAprobar: { editadaEn: Date | null; pieza: EdicionVista["porAprobar"][number] }[] = [];
  for (const fila of filas) {
    const pieza: PiezaEnEdicion = { ...aPiezaParaEditar(fila), tipo: fila.tipo, fecha: fila.fecha };
    const editor = fila.editorNombre ?? fila.editorEmail ?? "Sin editor";
    const estado = estadoDePieza(fila);
    if (estado === "editado") {
      porAprobar.push({ editadaEn: fila.editadaEn, pieza: { ...pieza, editor } });
    } else if (estado === "enviado" && fila.editorId) {
      const cola = colas.get(fila.editorId) ?? { editorId: fila.editorId, editor, piezas: [] };
      cola.piezas.push(pieza);
      colas.set(fila.editorId, cola);
    } else {
      porEnviar.push(pieza);
    }
  }

  return {
    // Primero lo que se publica antes; sin fecha, al final.
    porEnviar: porEnviar.sort((a, b) => (a.fecha ?? "9999").localeCompare(b.fecha ?? "9999") || a.nombre.localeCompare(b.nombre, "es")),
    colas: [...colas.values()].sort((a, b) => a.editor.localeCompare(b.editor, "es")),
    // Primero la que lleva más tiempo esperando.
    porAprobar: porAprobar.sort((a, b) => Number(a.editadaEn) - Number(b.editadaEn)).map(({ pieza }) => pieza),
    capacidades: capacidadesDeLaVista(filasDeCapacidad, editores, mirados, hoy),
    editores,
    creadores: activos,
    creadorId,
  };
}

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
