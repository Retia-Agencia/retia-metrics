import { and, eq, lt } from "drizzle-orm";

import type { Almacen } from "@/lib/archivos/almacen";
import type { Espejo } from "@/lib/archivos/espejo";
import { esArchivoDePush } from "@/lib/archivos";
import { esTipoDeArchivo, extensionDeTipo } from "@/lib/archivos/reglas";
import { abonos, archivos, cohorts, deals, devoluciones, leadAnexos, leads, programs } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { fechaDeInstanteEnBogota, monto } from "@/lib/format";
import { incluyendoAnulados } from "@/lib/queries/vigente";

export type ResumenRespaldo = {
  subidos: number;
  movidos: number;
  sinCambios: number;
  barridos: number;
  errores: string[];
};

/** Lo que el nombre del respaldo necesita de un abono o una devolución. */
type MovimientoConComprobante = {
  tipo: "abono" | "devolucion";
  dealId: string;
  fecha: string;
  monto: string;
  moneda: string;
  anuladoEn: Date | null;
};

const UN_DIA_MS = 24 * 60 * 60 * 1000;
const CARACTERES_INVALIDOS = /[\\/:*?"<>|\u0000-\u001f]/g;

function nombreSeguro(nombre: string): string {
  return nombre.replace(CARACTERES_INVALIDOS, "-");
}

function extensionPara(tipoMime: string): string {
  if (!esTipoDeArchivo(tipoMime)) throw new Error("El tipo MIME del archivo no es válido.");
  return extensionDeTipo(tipoMime);
}

function valorSinMoneda(valor: string | number, moneda: string): string {
  const legible = monto(Number(valor), moneda);
  const prefijo = `${moneda} `;
  return legible.startsWith(prefijo) ? legible.slice(prefijo.length) : legible;
}

/**
 * Reconcilia el espejo derivado y limpia subidas que nunca se confirmaron.
 *
 * ponytail: hoy se hace una llamada `ubicacion` a Drive por archivo y corrida. Si
 * el volumen crece, guardar el ultimo nombre/padre reflejado en `archivos` permite
 * comparar localmente y reservar la consulta remota para reparar divergencias.
 */
export async function respaldarComprobantes(
  db: Db,
  almacen: Almacen,
  espejo: Espejo | null,
  raizId: string | null,
  ahora: Date,
): Promise<ResumenRespaldo> {
  const limitePendientes = new Date(ahora.getTime() - UN_DIA_MS);
  const [filasArchivos, filasAbonos, filasDevoluciones, filasDeals, filasLeads, filasCohortes, filasProgramas, filasAnexos] =
    await Promise.all([
      db.select().from(archivos),
      db.select().from(abonos).where(incluyendoAnulados(abonos)),
      db.select().from(devoluciones).where(incluyendoAnulados(devoluciones)),
      db.select().from(deals).where(incluyendoAnulados(deals)),
      db.select().from(leads),
      db.select().from(cohorts),
      db.select().from(programs),
      db.select().from(leadAnexos).where(incluyendoAnulados(leadAnexos)),
    ]);

  const resumen: ResumenRespaldo = {
    subidos: 0,
    movidos: 0,
    sinCambios: 0,
    barridos: 0,
    errores: [],
  };
  // Los comprobantes de plata del deal: abonos y devoluciones (242) caen en la misma carpeta de la cohorte; el nombre dice
  // cuál es. Un archivo es de un solo movimiento (índice único por tabla y el flujo de subida del 239).
  const movimientoPorArchivo = new Map<string, MovimientoConComprobante>([
    ...filasAbonos.filter((abono) => abono.comprobanteArchivoId)
      .map((abono) => [abono.comprobanteArchivoId as string, { ...abono, tipo: "abono" as const }] as const),
    ...filasDevoluciones.filter((devolucion) => devolucion.comprobanteArchivoId)
      .map((devolucion) => [devolucion.comprobanteArchivoId as string, { ...devolucion, tipo: "devolucion" as const }] as const),
  ]);
  const anexoPorArchivo = new Map(
    filasAnexos
      .filter((anexo) => anexo.archivoId)
      .map((anexo) => [anexo.archivoId as string, anexo]),
  );
  const dealPorId = new Map(filasDeals.map((deal) => [deal.id, deal]));
  const leadPorId = new Map(filasLeads.map((lead) => [lead.id, lead]));
  const cohortePorId = new Map(filasCohortes.map((cohorte) => [cohorte.id, cohorte]));
  const programaPorId = new Map(filasProgramas.map((programa) => [programa.id, programa]));
  const carpetas = new Map<string, string>();

  async function asegurarCarpeta(nombre: string, padreId: string): Promise<string> {
    if (!espejo) throw new Error("El espejo no está configurado.");
    const seguro = nombreSeguro(nombre);
    const clave = `${padreId}\u0000${seguro}`;
    const conocida = carpetas.get(clave);
    if (conocida) return conocida;
    const id = await espejo.asegurarCarpeta(seguro, padreId);
    carpetas.set(clave, id);
    return id;
  }

  if (espejo && raizId) {
    for (const archivo of filasArchivos.filter((fila) => fila.estado === "listo")) {
      try {
        const programa = programaPorId.get(archivo.programId);
        if (!programa) throw new Error("El programa del archivo no existe.");
        const carpetaPrograma = await asegurarCarpeta(programa.nombre, raizId);
        const movimiento = movimientoPorArchivo.get(archivo.id);
        let carpetaFinal: string;
        let nombre: string;

        if (movimiento) {
          const deal = dealPorId.get(movimiento.dealId);
          if (!deal) throw new Error(`El deal del ${movimiento.tipo === "abono" ? "abono" : "la devolución"} no existe.`);
          const lead = leadPorId.get(deal.leadId);
          const cohorte = deal.cohortId ? cohortePorId.get(deal.cohortId) : null;
          carpetaFinal = await asegurarCarpeta(cohorte?.codigo ?? "Sin cohorte", carpetaPrograma);
          const persona = lead?.nombre || "Sin nombre";
          const prefijo = movimiento.tipo === "abono"
            ? (movimiento.anuladoEn ? "ANULADO " : "")
            : (movimiento.anuladoEn ? "ANULADA DEVOLUCIÓN " : "DEVOLUCIÓN ");
          nombre = nombreSeguro(
            `${prefijo}${movimiento.fecha} ${persona} ${movimiento.moneda} ` +
              `${valorSinMoneda(movimiento.monto, movimiento.moneda)} (${archivo.id.slice(0, 6)}).` +
              extensionPara(archivo.tipoMime),
          );
        } else if (anexoPorArchivo.has(archivo.id)) {
          const anexo = anexoPorArchivo.get(archivo.id)!;
          carpetaFinal = await asegurarCarpeta("Archivos de personas", carpetaPrograma);
          const persona = leadPorId.get(anexo.leadId)?.nombre || "Sin nombre";
          const prefijo = anexo.anuladoEn ? "QUITADO " : "";
          const original = (anexo.nombreArchivo ?? "Archivo").replace(/\.[^.]+$/, "");
          nombre = nombreSeguro(
            `${prefijo}${fechaDeInstanteEnBogota(anexo.createdAt)} ${persona} ${original} ` +
              `(${archivo.id.slice(0, 6)}).${extensionPara(archivo.tipoMime)}`,
          );
        } else {
          carpetaFinal = await asegurarCarpeta(esArchivoDePush(archivo.ruta) ? "Pushes" : "Sin abono", carpetaPrograma);
          nombre = nombreSeguro(
            `${fechaDeInstanteEnBogota(archivo.createdAt)} (${archivo.id.slice(0, 6)}).` +
              extensionPara(archivo.tipoMime),
          );
        }

        if (!archivo.driveFileId) {
          const bytes = await almacen.leer(archivo.ruta);
          if (!bytes) throw new Error("El objeto no existe en el almacén.");
          const fileId = await espejo.subir({
            nombre,
            padreId: carpetaFinal,
            tipoMime: archivo.tipoMime,
            bytes,
            archivoId: archivo.id,
          });
          await db.update(archivos).set({ driveFileId: fileId, respaldadoEn: ahora })
            .where(eq(archivos.id, archivo.id));
          resumen.subidos++;
          continue;
        }

        const ubicacion = await espejo.ubicacion(archivo.driveFileId);
        if (!ubicacion) {
          const bytes = await almacen.leer(archivo.ruta);
          if (!bytes) throw new Error("El objeto no existe en el almacén.");
          const fileId = await espejo.subir({
            nombre,
            padreId: carpetaFinal,
            tipoMime: archivo.tipoMime,
            bytes,
            archivoId: archivo.id,
          });
          await db.update(archivos).set({ driveFileId: fileId, respaldadoEn: ahora })
            .where(eq(archivos.id, archivo.id));
          resumen.subidos++;
          continue;
        }

        if (ubicacion.nombre !== nombre || ubicacion.padreId !== carpetaFinal) {
          await espejo.mover(archivo.driveFileId, { nombre, padreId: carpetaFinal });
          resumen.movidos++;
        } else {
          resumen.sinCambios++;
        }
        await db.update(archivos).set({ respaldadoEn: ahora }).where(eq(archivos.id, archivo.id));
      } catch (error) {
        console.error(`[respaldo] archivo ${archivo.id}:`, error instanceof Error ? error.message : error);
        resumen.errores.push(`No se pudo respaldar el archivo ${archivo.id}.`);
      }
    }
  } else {
    resumen.errores.push("El espejo de Drive no está configurado; se omitió el respaldo.");
  }

  const pendientesViejos = await db.select().from(archivos).where(and(
    eq(archivos.estado, "pendiente"),
    lt(archivos.createdAt, limitePendientes),
  ));
  for (const archivo of pendientesViejos) {
    if (movimientoPorArchivo.has(archivo.id)) continue;
    try {
      await almacen.borrar(archivo.ruta);
      await db.delete(archivos).where(and(
        eq(archivos.id, archivo.id),
        eq(archivos.estado, "pendiente"),
      ));
      resumen.barridos++;
    } catch (error) {
      console.error(`[respaldo] barrido ${archivo.id}:`, error instanceof Error ? error.message : error);
      resumen.errores.push(`No se pudo barrer el archivo pendiente ${archivo.id}.`);
    }
  }

  return resumen;
}
