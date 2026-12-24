import { eq } from "drizzle-orm";
import { sources } from "@/lib/db/schema";
import { huellaDeEstado } from "@/lib/db/huella";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { listarFuentes, type FuenteVista } from "./fuentes";

/**
 * Lecturas de las fuentes de un programa para las acciones del MCP: el estado que se muestra antes de confirmar y la
 * huella que detecta un cambio entre la vista previa y el sí. Parten de `listarFuentes`, que nunca trae el secreto.
 */

/** La fuente del programa que alguien nombró, por su id o por su nombre: el nombre no es único. */
export async function resolverFuenteParaAccion(db: Db, programId: string, pedida: string): Promise<FuenteVista> {
  const fuentes = await listarFuentes(db, programId);
  const buscada = pedida.trim().toLowerCase();
  const porId = fuentes.find((fuente) => fuente.id === buscada);
  if (porId) return porId;
  const porNombre = fuentes.filter((fuente) => fuente.nombre.trim().toLowerCase() === buscada);
  if (porNombre.length === 1) return porNombre[0];
  if (porNombre.length > 1) {
    const opciones = porNombre.map((fuente) => `${fuente.id} (${fuente.activo ? "activa" : "inactiva"})`).join(", ");
    throw new ErrorDeApp(`Hay más de una fuente «${pedida}» en este programa. Pídela por su id: ${opciones}.`, 409);
  }
  const nombres = fuentes.map((fuente) => `«${fuente.nombre}»`).join(", ");
  throw new ErrorDeApp(
    `No existe esa fuente en este programa. ${nombres ? `Fuentes del programa: ${nombres}.` : "El programa no tiene fuentes."}`,
    404,
  );
}

/** Cómo se lee una fuente antes de confirmar: del secreto, solo si ya lo tiene. */
export function resumenDeFuente(fuente: FuenteVista) {
  const esFormulario = fuente.tipo === "webhook";
  return {
    nombre: fuente.nombre,
    tipo: esFormulario ? "formulario" : "hoja",
    ...(esFormulario
      ? { proveedor: fuente.proveedor, secreto: fuente.tieneSecreto ? "configurado" : "sin configurar" }
      : { hoja_id: fuente.sheetId, pestana: fuente.tab, rango: fuente.rango }),
    activa: fuente.activo,
    principal: fuente.principal,
    url_publica: fuente.urlPublica,
    umbral_sin_respuesta_horas: fuente.umbralSinRespuestaHoras,
    umbral_muerta_horas: fuente.umbralMuertaHoras,
    mapeo_columnas: fuente.mapeoColumnas,
  };
}

/**
 * La huella de TODAS las fuentes del programa: marcar la principal cambia dos, y un nombre se resuelve entre todas.
 * `ultimaSync` queda afuera: la mueve la llegada de datos, no una persona.
 */
export async function huellaDeFuentes(db: Db, programId: string, bloquear?: true): Promise<string> {
  if (bloquear) {
    await db.select({ id: sources.id }).from(sources).where(eq(sources.programId, programId)).orderBy(sources.id).for("update");
  }
  const fuentes = await listarFuentes(db, programId);
  return huellaDeEstado(fuentes.map((fuente) => ({ ...fuente, ultimaSync: null })).sort((a, b) => a.id.localeCompare(b.id)));
}
