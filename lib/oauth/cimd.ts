import { isIP } from "node:net";
import { lookup as lookupDns } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { oauthClientes } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esRedireccionPermitida } from "./redireccion";

const MAXIMO_BYTES = 64 * 1024;

export class ErrorCimd extends Error {}
type Lookup = (host: string, opciones: { all: true; verbatim: true }) => Promise<Array<{ address: string; family: number }>>;

type Direccion = { address: string; family: number };

/** Lo único que el CIMD necesita de un fetch: GET de una URL con encabezados y señal. */
type FetchCimd = (url: URL, init: RequestInit) => Promise<Response>;

/**
 * GET que se conecta a las direcciones ya verificadas y no vuelve a resolver el nombre (anti DNS rebinding).
 * El nombre del host se conserva en la URL, en el encabezado Host y en el SNI de TLS; solo cambia a quién se conecta.
 * Solo GET y nunca sigue redirecciones. Fuera de pruebas la URL es siempre https (`obtenerClienteCimd` lo exige);
 * http existe únicamente para probar con un socket local. `agent: false` evita el pool: un socket keep-alive
 * reutilizado (su clave ignora `lookup`) saltaría el anclaje.
 */
export function crearFetchAnclado(direcciones: Direccion[]): FetchCimd {
  return (url, init) => new Promise<Response>((resolve, reject) => {
    const cliente = url.protocol === "http:" ? http : https;
    const solicitud = cliente.request(url, {
      method: "GET",
      agent: false,
      headers: { ...Object.fromEntries(new Headers(init.headers).entries()), host: url.host },
      lookup: (_host, opciones, devolver) => {
        // Node pide la lista completa (`all: true`, para caer de IPv6 a IPv4) o una sola dirección.
        if ((opciones as { all?: boolean }).all) {
          (devolver as unknown as (e: Error | null, d: Direccion[]) => void)(null, direcciones);
        } else devolver(null, direcciones[0].address, direcciones[0].family);
      },
      signal: init.signal ?? undefined,
    }, (respuesta) => {
      try {
        const estado = respuesta.statusCode ?? 502;
        if (estado < 200 || estado > 599) throw new ErrorCimd("Respuesta HTTP inválida.");
        const cabeceras = new Headers();
        for (const [nombre, valor] of Object.entries(respuesta.headers)) {
          if (valor !== undefined) cabeceras.set(nombre, Array.isArray(valor) ? valor.join(", ") : valor);
        }
        const sinCuerpo = estado === 204 || estado === 205 || estado === 304;
        if (sinCuerpo) respuesta.resume();
        resolve(new Response(sinCuerpo ? null : (Readable.toWeb(respuesta) as ReadableStream<Uint8Array>), {
          status: estado, headers: cabeceras,
        }));
      } catch (error) {
        respuesta.destroy();
        reject(error);
      }
    });
    solicitud.on("error", reject);
    solicitud.end();
  });
}

export function esDireccionPrivada(valor: string): boolean {
  const ip = valor.toLowerCase().split("%")[0];
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    // Privadas, loopback, link-local, CGNAT (100.64/10), pruebas (198.18/15) y multicast/reservadas (224+).
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
      || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (isIP(ip) === 6) {
    const mapeada = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapeada) return esDireccionPrivada(mapeada[1]);
    const lados = ip.split("::");
    const izquierda = lados[0] ? lados[0].split(":") : [];
    const derecha = lados[1] ? lados[1].split(":") : [];
    const grupos = lados.length === 2
      ? [...izquierda, ...Array(8 - izquierda.length - derecha.length).fill("0"), ...derecha]
      : izquierda;
    if (grupos.length !== 8) return true;
    const numeros = grupos.map((grupo) => Number.parseInt(grupo || "0", 16));
    if (numeros.slice(0, 7).every((grupo) => grupo === 0) && (numeros[7] === 0 || numeros[7] === 1)) return true;
    if ((numeros[0] & 0xfe00) === 0xfc00) return true; // fc00::/7
    if ((numeros[0] & 0xffc0) === 0xfe80) return true; // fe80::/10
    if (numeros.slice(0, 5).every((grupo) => grupo === 0) && numeros[5] === 0xffff) {
      return esDireccionPrivada(`${numeros[6] >>> 8}.${numeros[6] & 255}.${numeros[7] >>> 8}.${numeros[7] & 255}`);
    }
    return false;
  }
  return true;
}

async function leerConTope(response: Response): Promise<string> {
  if (!response.body) throw new ErrorCimd("El documento CIMD no tiene cuerpo.");
  const lector = response.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAXIMO_BYTES) {
      await lector.cancel();
      throw new ErrorCimd("El documento CIMD supera 64 KB.");
    }
    partes.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(partes));
}

export async function obtenerClienteCimd(
  db: Db,
  clientId: string,
  dependencias: { fetch?: typeof fetch; anclar?: (direcciones: Direccion[]) => FetchCimd; lookup?: Lookup; ahora?: Date } = {},
): Promise<{ clientId: string; nombre: string; redirectUris: string[] }> {
  let url: URL;
  try { url = new URL(clientId); } catch { throw new ErrorCimd("client_id debe ser una URL https."); }
  if (url.protocol !== "https:" || url.username || url.password || url.hash) throw new ErrorCimd("client_id debe ser una URL https.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || isIP(host) !== 0 || host.toLowerCase() === "metadata.google.internal") {
    throw new ErrorCimd("El host de client_id no es público.");
  }

  const ahora = dependencias.ahora ?? new Date();
  const [existente] = await db.select().from(oauthClientes).where(eq(oauthClientes.clientId, clientId)).limit(1);
  if (existente?.bloqueadoEn) throw new ErrorCimd("El cliente OAuth está bloqueado.");
  if (existente && existente.obtenidoEn >= new Date(ahora.getTime() - 3_600_000)) {
    return { clientId, nombre: existente.nombre, redirectUris: existente.redirectUris };
  }

  const lookup = dependencias.lookup ?? (lookupDns as Lookup);
  const direcciones = await lookup(host, { all: true, verbatim: true });
  if (direcciones.length === 0 || direcciones.some(({ address }) => esDireccionPrivada(address))) {
    throw new ErrorCimd("El host de client_id resuelve a una dirección no pública.");
  }
  // La conexión va a la dirección ya verificada: un segundo DNS (rebinding) no puede apuntarla a una red privada.
  const descargar = dependencias.fetch ?? (dependencias.anclar ?? crearFetchAnclado)(direcciones);
  const response = await descargar(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(5_000),
    headers: { accept: "application/json" },
  });
  if (response.status >= 300 && response.status < 400) throw new ErrorCimd("El documento CIMD no puede redirigir.");
  if (!response.ok) throw new ErrorCimd("No se pudo descargar el documento CIMD.");
  const tipo = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (tipo !== "application/json") throw new ErrorCimd("El documento CIMD debe ser JSON.");
  let documento: unknown;
  try { documento = JSON.parse(await leerConTope(response)); } catch (error) {
    if (error instanceof ErrorCimd) throw error;
    throw new ErrorCimd("El documento CIMD no contiene JSON válido.");
  }
  const objeto = documento as Record<string, unknown>;
  if (objeto.client_id !== clientId || typeof objeto.client_name !== "string" || !objeto.client_name.trim()) {
    throw new ErrorCimd("El documento CIMD no identifica al cliente.");
  }
  if (!Array.isArray(objeto.redirect_uris) || objeto.redirect_uris.length === 0 || objeto.redirect_uris.length > 20
    || objeto.redirect_uris.some((uri) => typeof uri !== "string" || !esRedireccionPermitida(uri))) {
    throw new ErrorCimd("Las redirect_uris del documento CIMD no son válidas.");
  }
  const redirectUris = objeto.redirect_uris as string[];
  const [guardado] = await db.insert(oauthClientes).values({ clientId, nombre: objeto.client_name, redirectUris, obtenidoEn: ahora })
    .onConflictDoUpdate({ target: oauthClientes.clientId, set: { nombre: objeto.client_name, redirectUris, obtenidoEn: ahora } })
    .returning();
  if (guardado.bloqueadoEn) throw new ErrorCimd("El cliente OAuth está bloqueado.");
  return { clientId, nombre: guardado.nombre, redirectUris: guardado.redirectUris };
}
