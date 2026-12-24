import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Rol } from "@/lib/auth/roles";
import { capacidadesDeEdicion, piezas, tiposPieza } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { vigente } from "@/lib/queries/vigente";
import { capacidadesVigentes, porCreador, videosDelDia } from "./capacidad-de-edicion";
import { POR_EDITAR, capacidadesDeLaVista, entregadaDesde, leerCapacidades } from "./cargar-edicion";
import { editoresActivos } from "./editores";
import { creadoresVisibles } from "./piezas";
import { saludDeEdicion, type SaludDeEdicion } from "./salud-de-edicion";
import type { CapacidadVista } from "./tipos-de-edicion";

export interface SaludDeCreador {
  creadorId: string;
  creador: string;
  porEditar: number;
  /** Solo lo de quienes hoy editan para el creador: es lo que gasta el cupo del día. */
  entregadasHoy: number;
  capacidades: CapacidadVista[];
  salud: SaludDeEdicion | null;
}

type CreadorConNombre = { id: string; nombre: string };

const cuenta = (condicion: SQL | undefined) => sql<number>`count(*) filter (where ${condicion})::int`;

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

/** Media › Inicio: cada creador activo, primero con quien hay que grabar antes; los que no se pueden calcular, al final. */
export async function cargarInicio(db: Db, { userId, rol, hoy }: { userId: string; rol: Rol; hoy: string }): Promise<SaludDeCreador[]> {
  const activos = (await creadoresVisibles({ id: userId, rol }, db)).filter((creador) => creador.activo);
  return (await leerCuentasDeEdicion(db, activos, hoy))
    .map(({ creador, cuenta: suya, vistas }) => ({
      creadorId: creador.id,
      creador: creador.nombre,
      porEditar: suya.porEditar,
      entregadasHoy: [...suya.entregadasHoy.values()].reduce((suma, entregadas) => suma + entregadas, 0),
      capacidades: vistas,
      salud: saludDeEdicion(suya),
    }))
    .sort((a, b) =>
      (a.salud?.grabarAMasTardar ?? "9999").localeCompare(b.salud?.grabarAMasTardar ?? "9999") ||
      (a.salud?.primerDiaSinMaterial ?? "9999").localeCompare(b.salud?.primerDiaSinMaterial ?? "9999") ||
      a.creador.localeCompare(b.creador, "es"));
}
