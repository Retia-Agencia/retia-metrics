import { and, asc, eq, sql } from "drizzle-orm";
import { abonos, enlacesPago, plataformasPago, plataformasPrograma, programs, skus } from "@/lib/db/schema";
import { huellaDeEstado } from "@/lib/db/huella";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import { monto } from "@/lib/format";
import { vigente } from "@/lib/queries/vigente";

/**
 * Cómo cobra un programa, para las acciones del MCP: sus enlaces vigentes, sus plataformas y sus SKUs, leídos juntos. De la
 * misma lectura salen la huella, los nombres que alguien pide y lo que se muestra antes de confirmar.
 */

export type EstadoDePagos = NonNullable<Awaited<ReturnType<typeof leerPagosParaAccion>>>;
export type EnlaceDelEstado = EstadoDePagos["enlaces"][number];
export type PlataformaDelEstado = EstadoDePagos["plataformas"][number];

const enlacesQueCobran = (programId: string) =>
  and(eq(enlacesPago.programId, programId), eq(enlacesPago.vigente, true), eq(enlacesPago.activo, true));

export async function leerPagosParaAccion(db: Db, programId: string) {
  const [programa] = await db.select({ id: programs.id, nombre: programs.nombre, activo: programs.activo })
    .from(programs).where(eq(programs.id, programId));
  if (!programa) return null;
  const plataformas = await db.select({ id: plataformasPago.id, nombre: plataformasPago.nombre, activo: plataformasPago.activo })
    .from(plataformasPago).orderBy(asc(plataformasPago.id));
  const vinculos = await db.select({ plataformaId: plataformasPrograma.plataformaId }).from(plataformasPrograma)
    .where(eq(plataformasPrograma.programId, programId));
  const vinculadas = new Set(vinculos.map((vinculo) => vinculo.plataformaId));
  const delPrograma = await db.select({ id: skus.id, codigo: skus.codigo, nombre: skus.nombre, activo: skus.activo })
    .from(skus).where(eq(skus.programId, programId)).orderBy(asc(skus.id));
  const enlaces = await db.select({
    id: enlacesPago.id, nombre: enlacesPago.nombre, monto: enlacesPago.monto, moneda: enlacesPago.moneda, url: enlacesPago.url,
    plataformaId: enlacesPago.plataformaId, skuId: enlacesPago.skuId,
  }).from(enlacesPago).where(enlacesQueCobran(programId)).orderBy(asc(enlacesPago.id));
  return {
    programa,
    plataformas: plataformas.map((plataforma) => ({ ...plataforma, vinculada: vinculadas.has(plataforma.id) })),
    skus: delPrograma,
    enlaces,
  };
}

/**
 * La huella de todo lo que la vista previa muestra. Al confirmar se toman primero las filas y después se leen: lo que otra
 * persona estaba cambiando queda a la vista, y dos confirmaciones del mismo programa van una detrás de la otra. El bloqueo
 * deja entrar leads y abonos, que solo apuntan a estas filas.
 */
export async function huellaDePagos(db: Db, programId: string, bloquear?: true): Promise<string | null> {
  if (bloquear) {
    await db.select({ id: programs.id }).from(programs).where(eq(programs.id, programId)).for("no key update");
    await db.select({ id: skus.id }).from(skus).where(eq(skus.programId, programId)).orderBy(asc(skus.id)).for("no key update");
    await db.select({ id: plataformasPago.id }).from(plataformasPago).orderBy(asc(plataformasPago.id)).for("no key update");
    await db.select({ id: plataformasPrograma.id }).from(plataformasPrograma)
      .where(eq(plataformasPrograma.programId, programId)).orderBy(asc(plataformasPrograma.id)).for("no key update");
    await db.select({ id: enlacesPago.id }).from(enlacesPago).where(enlacesQueCobran(programId)).orderBy(asc(enlacesPago.id)).for("no key update");
  }
  const estado = await leerPagosParaAccion(db, programId);
  return estado && huellaDeEstado(estado);
}

/** Cuántos abonos vigentes del programa entraron por la plataforma: lo que desvincularla no toca. */
export async function contarAbonosDePlataforma(db: Db, programId: string, plataformaId: string): Promise<number> {
  const [fila] = await db.select({ n: sql<number>`count(*)::int` }).from(abonos)
    .where(and(eq(abonos.programId, programId), eq(abonos.plataformaId, plataformaId), vigente(abonos)));
  return Number(fila.n);
}

const igual = (texto: string, pedido: string) => texto.trim().toLowerCase() === pedido.trim().toLowerCase();

/** Una plataforma del catálogo, por nombre (único en la base) o por id. `opciones` son las que ofrece el error. */
export function plataformaPedida(estado: EstadoDePagos, pedida: string, opciones: readonly PlataformaDelEstado[]): PlataformaDelEstado {
  const encontrada = estado.plataformas.find((plataforma) => igual(plataforma.id, pedida) || igual(plataforma.nombre, pedida));
  if (encontrada) return encontrada;
  const nombres = opciones.map((plataforma) => `«${plataforma.nombre}»`).join(", ");
  throw new ErrorDeApp(`No existe la plataforma «${pedida}». ${nombres ? `Puedes elegir: ${nombres}.` : "No hay ninguna para elegir."}`, 404);
}

/** El SKU del programa, por código o por id. Que esté activo lo decide la función que escribe. */
export function skuPedido(estado: EstadoDePagos, pedido: string) {
  const sku = estado.skus.find((opcion) => igual(opcion.id, pedido) || igual(opcion.codigo, pedido));
  if (sku) return sku;
  const activos = estado.skus.filter((opcion) => opcion.activo).map((opcion) => `${opcion.codigo} (${opcion.nombre})`).join(", ");
  throw new ErrorDeApp(`No existe el SKU «${pedido}» en este programa. ${activos ? `SKUs activos: ${activos}.` : "El programa no tiene SKUs activos."}`, 404);
}

/** Un enlace que hoy cobra, por nombre o por id: el nombre se puede repetir, y ante la duda no se escoge. */
export function enlacePedido(estado: EstadoDePagos, pedido: string): EnlaceDelEstado {
  const porId = estado.enlaces.find((enlace) => igual(enlace.id, pedido));
  if (porId) return porId;
  const porNombre = estado.enlaces.filter((enlace) => igual(enlace.nombre, pedido));
  if (porNombre.length === 1) return porNombre[0];
  if (porNombre.length > 1) {
    const opciones = porNombre.map((enlace) => `${enlace.id} (${montoDeEnlace(enlace)}, ${nombreDePlataforma(estado, enlace.plataformaId)}, ${enlace.url})`);
    throw new ErrorDeApp(`Hay más de un enlace «${pedido}» en este programa. Pídelo por su id: ${opciones.join("; ")}.`, 409);
  }
  const nombres = estado.enlaces.map((enlace) => `«${enlace.nombre}» (${montoDeEnlace(enlace)})`).join(", ");
  throw new ErrorDeApp(`No existe el enlace de pago «${pedido}» en este programa. ${nombres ? `Enlaces vigentes: ${nombres}.` : "El programa no tiene enlaces vigentes."}`, 404);
}

export const montoDeEnlace = (enlace: Pick<EnlaceDelEstado, "monto" | "moneda">) => monto(Number(enlace.monto), enlace.moneda);
export const dominioDe = (url: string) => new URL(url).host;

export const nombreDePlataforma = (estado: EstadoDePagos, id: string) =>
  estado.plataformas.find((plataforma) => plataforma.id === id)!.nombre;

/** «SKU-X (Nombre)», o null si el enlace no tiene. */
export function nombreDeSku(estado: EstadoDePagos, id: string | null): string | null {
  const sku = estado.skus.find((opcion) => opcion.id === id);
  return sku ? `${sku.codigo} (${sku.nombre})` : null;
}

/** Un enlace como se lee antes de confirmar: el destino completo, el dominio aparte y el monto tal como quedó guardado. */
export function resumenDeEnlace(estado: EstadoDePagos, enlace: EnlaceDelEstado) {
  return {
    nombre: enlace.nombre,
    url: enlace.url,
    dominio: dominioDe(enlace.url),
    monto: enlace.monto,
    moneda: enlace.moneda,
    plataforma: nombreDePlataforma(estado, enlace.plataformaId),
    sku: nombreDeSku(estado, enlace.skuId),
    lo_ven_los_closers: estado.programa.activo,
  };
}
