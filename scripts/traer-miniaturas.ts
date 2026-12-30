import "./load-env";
import { createHash } from "node:crypto";
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
// Llega con Next (`node_modules/sharp`): un script de una sola vez no agrega dependencia propia.
import sharp from "sharp";
import { almacenDeMiniaturas, urlDeLaCopiaDelCockpit } from "../lib/archivos/miniaturas";
import { db } from "../lib/db";
import { coleccionesVideos, videosReferentes } from "../lib/db/schema";
import { esImagenDeMeta } from "../lib/media/miniatura";
import { LOCAL_DB_URL, validarUrlLocal } from "./db-local-url";

/**
 * Trae a nuestro almacén las miniaturas de los videos de Colecciones (ticket 588, entrega E). Una sola vez.
 *
 *   npx tsx scripts/traer-miniaturas.ts --origen <https://xxx.supabase.co del cockpit> [--aplicar] [--local]
 *
 * Por qué: la dirección de Instagram vence en unos cinco días y no se deja mostrar desde otro sitio. El cockpit guardó
 * una copia de las que alguien alcanzó a ver, en su bucket público `miniaturas`, con el sha256 de la ruta como nombre.
 *
 * ENSAYO por defecto: no escribe nada. Pregunta cuáles existen y achica unas pocas en memoria para medir cuánto pesan.
 * `--aplicar` crea el bucket privado si falta, sube cada imagen achicada y guarda en `miniatura_url` una dirección firmada.
 * Lo aprueba Mani y mira antes el ref de la conexión. Exige `SUPABASE_URL` y `SUPABASE_SECRET_KEY`.
 * `--local` usa la base de Docker, y entonces el almacén también tiene que ser local.
 *
 * Repetirlo no duplica: el archivo se llama como el video y solo se miran las filas que siguen en Instagram.
 * Solo imprime conteos.
 */

/** El doble de lo que mide una carta: nítida en pantallas densas. */
const ANCHO = 360;
const A_LA_VEZ = 8;
const MUESTRA = 20;
const ESPERA_MS = 15_000;

type Fila = { id: string; red: string; externalId: string; miniaturaUrl: string };

function argumento(nombre: string): string | undefined {
  const i = process.argv.indexOf(nombre);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const pedir = (url: string, opciones: RequestInit = {}) => fetch(url, { ...opciones, signal: AbortSignal.timeout(ESPERA_MS) });

/** La copia del cockpit y, si no la hay, la original: las más nuevas pueden no haber vencido. */
function direccionesDe(fila: Fila, origen: string) {
  const nombre = createHash("sha256").update(new URL(fila.miniaturaUrl).pathname).digest("hex");
  return { copia: urlDeLaCopiaDelCockpit(origen, nombre), original: fila.miniaturaUrl };
}

async function dondeEsta(fila: Fila, origen: string): Promise<{ de: "copia" | "original"; url: string } | null> {
  const direcciones = direccionesDe(fila, origen);
  for (const de of ["copia", "original"] as const) {
    const pregunta = pedir(direcciones[de], { method: "HEAD" });
    // Al vencer, a veces el servidor de Instagram ya ni responde: esa sí está perdida. El del cockpit tiene que contestar.
    const { ok, status } = de === "copia" ? await pregunta : await pregunta.catch(() => ({ ok: false, status: 404 }));
    if (ok) return { de, url: direcciones[de] };
    // Una caída o un freno no es una imagen perdida: se cuenta como error y se repite.
    if (status === 429 || status >= 500) throw new Error(`preguntar por la imagen: respondió ${status}`);
  }
  return null;
}

async function achicada(url: string): Promise<{ antes: number; imagen: Buffer }> {
  const respuesta = await pedir(url);
  if (!respuesta.ok) throw new Error(`la imagen respondió ${respuesta.status}`);
  const bytes = Buffer.from(await respuesta.arrayBuffer());
  return { antes: bytes.length, imagen: await sharp(bytes).resize({ width: ANCHO, withoutEnlargement: true }).webp({ quality: 72 }).toBuffer() };
}

async function porLotes<T>(filas: T[], hacer: (fila: T) => Promise<void>) {
  for (let i = 0; i < filas.length; i += A_LA_VEZ) await Promise.all(filas.slice(i, i + A_LA_VEZ).map(hacer));
}

const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;

async function main() {
  const aplicar = process.argv.includes("--aplicar");
  const local = process.argv.includes("--local");
  const origen = argumento("--origen")?.replace(/\/$/, "");
  if (!origen || !URL.canParse(origen)) throw new Error("Falta --origen con la dirección del Supabase del cockpit.");
  const urlDeLaBase = local ? LOCAL_DB_URL : process.env.DATABASE_URL;
  if (!urlDeLaBase) throw new Error("Falta DATABASE_URL.");
  if (local) {
    validarUrlLocal(urlDeLaBase);
    // `db` es perezoso: abre la conexión en la primera consulta.
    process.env.DATABASE_URL = urlDeLaBase;
  }
  const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const clave = process.env.SUPABASE_SECRET_KEY;
  if (aplicar && (!base || !clave)) throw new Error("Faltan SUPABASE_URL y SUPABASE_SECRET_KEY.");
  if (aplicar && local && !["127.0.0.1", "localhost"].includes(new URL(base!).hostname)) throw new Error("Con --local el almacén también tiene que ser local.");

  const enColeccion = sql`exists (select 1 from ${coleccionesVideos} where ${coleccionesVideos.red} = ${videosReferentes.red} and ${coleccionesVideos.externalId} = ${videosReferentes.externalId})`;
  const todas = await db
    .select({ id: videosReferentes.id, red: videosReferentes.red, externalId: videosReferentes.externalId, miniaturaUrl: videosReferentes.miniaturaUrl })
    .from(videosReferentes)
    .where(and(isNotNull(videosReferentes.miniaturaUrl), enColeccion))
    .orderBy(asc(videosReferentes.id));
  const filas = todas.filter((fila): fila is Fila => esImagenDeMeta(fila.miniaturaUrl));
  console.log(`${aplicar ? "APLICAR" : "ENSAYO"} contra ${new URL(urlDeLaBase).host}`);
  console.log(`Con miniatura: ${todas.length}. En Instagram, por traer: ${filas.length}.`);

  const donde = { copia: 0, original: 0, ninguna: 0 };
  const pesos = { cuantas: 0, antes: 0, despues: 0 };
  let guardadas = 0;
  let fallidas = 0;
  const destino = aplicar ? almacenDeMiniaturas(base!, clave!) : null;
  await destino?.crearSiFalta();
  await porLotes(filas, async (fila) => {
    try {
      const encontrada = await dondeEsta(fila, origen);
      donde[encontrada?.de ?? "ninguna"] += 1;
      if (!encontrada || (!destino && pesos.cuantas >= MUESTRA)) return;
      const { antes, imagen } = await achicada(encontrada.url);
      pesos.cuantas += 1;
      pesos.antes += antes;
      pesos.despues += imagen.length;
      if (!destino) return;
      const ruta = `${fila.red}/${encodeURIComponent(fila.externalId)}.webp`;
      await destino.subir(ruta, new Uint8Array(imagen));
      // `traido_en`: así repetir el traslado del cockpit respeta esta dirección. Si otra persona la cambió mientras tanto, gana la suya.
      const cambiadas = await db
        .update(videosReferentes)
        .set({ miniaturaUrl: await destino.firmarPorDiezAnios(ruta), traidoEn: new Date() })
        .where(and(eq(videosReferentes.id, fila.id), eq(videosReferentes.miniaturaUrl, fila.miniaturaUrl)))
        .returning({ id: videosReferentes.id });
      guardadas += cambiadas.length;
    } catch (error) {
      fallidas += 1;
      console.error("No se pudo una:", error instanceof Error ? error.message.split("params:")[0] : "error desconocido");
    }
  });

  const hay = donde.copia + donde.original;
  console.log(`Con copia del cockpit: ${donde.copia}. Sin copia, pero la original responde: ${donde.original}. Perdidas: ${donde.ninguna}.`);
  if (pesos.cuantas > 0) {
    const promedio = pesos.despues / pesos.cuantas;
    console.log(`Peso medido en ${pesos.cuantas}: ${kb(pesos.antes / pesos.cuantas)} antes, ${kb(promedio)} achicada. Las ${hay}: ${(promedio * hay / 1024 / 1024).toFixed(1)} MB.`);
  }
  if (aplicar) console.log(`Guardadas: ${guardadas}.`);
  else console.log("No se escribió nada. Para hacerlo: --aplicar.");
  if (fallidas > 0) {
    console.log(`Con error: ${fallidas}. Repite el comando: sigue con las que faltan.`);
    process.exitCode = 1;
  }
}

main().then(() => process.exit(process.exitCode ?? 0), (error) => {
  console.error(error instanceof Error ? error.message : "Error desconocido");
  process.exit(1);
});
