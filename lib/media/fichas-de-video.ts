import { and, asc, desc, eq, inArray, isNull, lt, max, min, or, sql } from "drizzle-orm";
import { almacenDeMiniaturas, type AlmacenDeMiniaturas } from "@/lib/archivos/miniaturas";
import { coleccionesVideos, comprasDeFicha, videosReferentes } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { Fetcher } from "@/lib/grain/leer";
import { comprarFichas, cupoLibreUsd, hayLlaveDeFichas, VIDEOS_POR_COMPRA, type FichaComprada } from "./fichas-de-instagram";
import { bajarMiniatura, sabeAchicar } from "./imagen-de-meta";
import { DOMINIOS_DE_META } from "./miniatura";

/** Compra la ficha de los videos de Instagram de las colecciones que no tienen una miniatura que se vea. Cada pasada hace una sola compra. */

export const MAX_INTENTOS = 3;
/** Un fallo general (Apify, el almacén, Instagram) dura horas: sin esta espera gastaría los intentos de toda la cola en una tarde. */
const ENTRE_INTENTOS_MS = 24 * 60 * 60_000;
/** El cupo del mes es el mismo de otro sistema: esto se le deja. */
const RESERVA_USD = 2.5;
const RED = "instagram";
const IMAGENES_A_LA_VEZ = 8;
/** Después de esto no empieza otro grupo de imágenes: ya no cabría antes de que corten la función. */
const EMPEZANDO_IMAGENES_MS = 225_000;

type Pendiente = { externalId: string; url: string };
type Pasada = { compradas: number; conImagen: number; detenido?: string };

const NADA: Pasada = { compradas: 0, conImagen: 0 };
function detener(motivo: string): Pasada {
  console.warn("[ficha] no se compró:", motivo);
  return { ...NADA, detenido: motivo };
}

const mensajeDe = (error: unknown) => (error instanceof Error ? error.message : String(error));

const sinMiniaturaQueSeVea = or(
  isNull(videosReferentes.miniaturaUrl),
  sql`${videosReferentes.miniaturaUrl} ~* ${`^https?://([^/?#]*\\.)?${DOMINIOS_DE_META}([:/?#]|$)`}`,
);
/** Un intento devuelto queda sin fecha y no espera. */
const sePuedeComprar = (ahora: Date) => and(
  lt(comprasDeFicha.intentos, MAX_INTENTOS),
  or(isNull(comprasDeFicha.reclamadaEn), lt(comprasDeFicha.reclamadaEn, new Date(ahora.getTime() - ENTRE_INTENTOS_MS))),
);

/** Los recién agregados van primero: son los que alguien está mirando. */
async function leerPendientes(db: Db): Promise<Pendiente[]> {
  return db
    .select({ externalId: coleccionesVideos.externalId, url: sql<string>`${min(coleccionesVideos.url)}` })
    .from(coleccionesVideos)
    .leftJoin(videosReferentes, and(eq(videosReferentes.red, coleccionesVideos.red), eq(videosReferentes.externalId, coleccionesVideos.externalId)))
    .leftJoin(comprasDeFicha, and(eq(comprasDeFicha.red, coleccionesVideos.red), eq(comprasDeFicha.externalId, coleccionesVideos.externalId)))
    .where(and(eq(coleccionesVideos.red, RED), sinMiniaturaQueSeVea, or(isNull(comprasDeFicha.id), sePuedeComprar(new Date()))))
    .groupBy(coleccionesVideos.externalId)
    .orderBy(desc(max(coleccionesVideos.agregadoEn)), asc(coleccionesVideos.externalId))
    .limit(VIDEOS_POR_COMPRA);
}

/**
 * Los que quedaron para esta pasada, con el intento ya contado: uno que tumba la función también se gasta. El reclamo no se suelta al
 * terminar: quien leyó la lista antes de que la ficha llegara no alcanza a comprarla otra vez.
 */
async function reclamar(db: Db, pendientes: readonly Pendiente[]): Promise<Pendiente[]> {
  const ahora = new Date();
  // En el mismo orden siempre: dos pasadas con videos en común se esperan en vez de bloquearse entre sí.
  const enOrden = pendientes.map(({ externalId }) => externalId).sort();
  const reclamadas = await db
    .insert(comprasDeFicha)
    .values(enOrden.map((externalId) => ({ red: RED, externalId, reclamadaEn: ahora, intentos: 1 })))
    .onConflictDoUpdate({
      target: [comprasDeFicha.red, comprasDeFicha.externalId],
      set: { reclamadaEn: ahora, intentos: sql`${comprasDeFicha.intentos} + 1` },
      setWhere: sePuedeComprar(ahora),
    })
    .returning();
  const mios = new Set(reclamadas.map((fila) => fila.externalId));
  return pendientes.filter(({ externalId }) => mios.has(externalId));
}

/** No se cobró nada: los videos vuelven a la cola sin perder el intento. */
async function devolver(db: Db, reclamados: readonly Pendiente[]): Promise<void> {
  await db
    .update(comprasDeFicha)
    .set({ reclamadaEn: null, intentos: sql`${comprasDeFicha.intentos} - 1` })
    .where(and(eq(comprasDeFicha.red, RED), inArray(comprasDeFicha.externalId, reclamados.map(({ externalId }) => externalId))));
}

/** Lo que no vino no borra lo que ya había. La imagen no se guarda aquí: todavía es la dirección de Meta. */
async function guardar(db: Db, fichas: readonly FichaComprada[]): Promise<void> {
  const loNuevoOLoQueHabia = (columna: "titulo" | "referente" | "vistas" | "meGusta" | "duracionSeg") =>
    sql`coalesce(excluded.${sql.identifier(videosReferentes[columna].name)}, ${videosReferentes[columna]})`;
  const traidoEn = new Date();
  const escribir = async () => {
    await db
      .insert(videosReferentes)
      .values(fichas.map(({ externalId, titulo, referente, vistas, meGusta, duracionSeg }) => ({
        red: RED, externalId, titulo, referente, vistas, meGusta, duracionSeg, fuente: "apify", traidoEn,
      })))
      .onConflictDoUpdate({
        target: [videosReferentes.red, videosReferentes.externalId],
        set: {
          titulo: loNuevoOLoQueHabia("titulo"),
          referente: loNuevoOLoQueHabia("referente"),
          vistas: loNuevoOLoQueHabia("vistas"),
          meGusta: loNuevoOLoQueHabia("meGusta"),
          duracionSeg: loNuevoOLoQueHabia("duracionSeg"),
          fuente: "apify",
          traidoEn,
        },
      });
  };
  // Insiste una vez: ya está pagado.
  await escribir().catch(escribir);
}

async function ponerImagen(db: Db, { externalId, imagen }: FichaComprada, almacen: AlmacenDeMiniaturas, fetcher: Fetcher): Promise<boolean> {
  if (!imagen) return false;
  try {
    const miniaturaUrl = await almacen.guardar(`${RED}/${encodeURIComponent(externalId)}.webp`, await bajarMiniatura(imagen, fetcher));
    await db.update(videosReferentes).set({ miniaturaUrl }).where(and(eq(videosReferentes.red, RED), eq(videosReferentes.externalId, externalId)));
    return true;
  } catch (error) {
    console.error("[ficha] un video quedó sin imagen", externalId, mensajeDe(error));
    return false;
  }
}

/** Sin `APIFY_TOKEN` no consulta ni la base. Con todo al día hace una sola consulta. */
export async function completarFichas(db: Db, { fetcher = fetch }: { fetcher?: Fetcher } = {}): Promise<Pasada> {
  const inicio = Date.now();
  const almacen = almacenDeMiniaturas(fetcher);
  if (!hayLlaveDeFichas() || !almacen) return NADA;
  const pendientes = await leerPendientes(db);
  if (pendientes.length === 0) return NADA;

  const [libre, hayDonde, hayConQue] = await Promise.all([cupoLibreUsd(fetcher), almacen.responde(), sabeAchicar()]);
  if (libre === null) return detener("Apify no dijo cuánto cupo queda");
  if (libre < RESERVA_USD) return detener("queda muy poco cupo de Apify este mes");
  if (!hayDonde) return detener("el almacén de miniaturas no responde");
  if (!hayConQue) return detener("este servidor no convierte imágenes");

  const reclamados = await reclamar(db, pendientes);
  if (reclamados.length === 0) return NADA;
  const compra = await comprarFichas(reclamados.map(({ url }) => url), fetcher);
  if (compra.tipo !== "fichas") {
    if (compra.tipo === "detenido") await devolver(db, reclamados);
    return detener(compra.motivo);
  }

  const pedidos = new Set(reclamados.map(({ externalId }) => externalId));
  const fichas = [...new Map(compra.fichas.filter(({ externalId }) => pedidos.has(externalId)).map((ficha) => [ficha.externalId, ficha])).values()]
    .sort((a, b) => (a.externalId < b.externalId ? -1 : 1));
  if (fichas.length === 0) {
    console.error("[ficha] la compra volvió sin fichas; videos pedidos:", reclamados.length);
    return NADA;
  }
  await guardar(db, fichas);

  let conImagen = 0;
  for (let i = 0; i < fichas.length && Date.now() - inicio < EMPEZANDO_IMAGENES_MS; i += IMAGENES_A_LA_VEZ) {
    const puestas = await Promise.all(fichas.slice(i, i + IMAGENES_A_LA_VEZ).map((ficha) => ponerImagen(db, ficha, almacen, fetcher)));
    conImagen += puestas.filter(Boolean).length;
  }
  return { compradas: fichas.length, conImagen };
}
