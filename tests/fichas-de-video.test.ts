import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { colecciones, coleccionesVideos, comprasDeFicha, videosReferentes } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { completarFichas, MAX_INTENTOS } from "@/lib/media/fichas-de-video";
import { idDeInstagram } from "@/lib/media/links-de-video";
import { VENCE_EL_RECLAMO_MS } from "@/lib/media/reclamo";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";

/** No son puros: quién se queda con un video y qué se conserva de su ficha lo deciden los INSERT y sus condiciones. La red es de mentira. */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;

const CODIGO = "Prueba12345";
const EXTERNAL_ID = idDeInstagram(CODIGO)!;
const EN_META = "https://scontent.cdninstagram.com/v/imagen.jpg?oe=1";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const imagen = () => new Response(new Uint8Array(PNG), { headers: { "content-type": "image/png" } });
const item = { id: EXTERNAL_ID, shortCode: CODIGO, caption: "Un título\ny más texto", ownerUsername: "cuenta.prueba", displayUrl: EN_META, videoPlayCount: 900, likesCount: -1, videoDuration: 31.5 };

/** Apify, Instagram y el almacén: qué contesta cada uno, cuántas compras se pagaron y qué imágenes se pidieron. */
function servicios({ comprar = () => Response.json([item]), bajar = imagen, usadoUsd = 10 }: { comprar?: () => Response | Promise<Response>; bajar?: (url: string) => Response; usadoUsd?: number } = {}) {
  const compras: string[] = [];
  const imagenes: string[] = [];
  const fetcher = async (url: string) => {
    if (url.endsWith("/users/me/limits")) return Response.json({ data: { current: { monthlyUsageUsd: usadoUsd }, limits: { maxMonthlyUsageUsd: 50 } } });
    if (url.startsWith("https://api.apify.com/")) {
      compras.push(url);
      return comprar();
    }
    if (url.startsWith("https://almacen.test/")) return Response.json({ signedURL: "/object/sign/miniaturas/firmada" });
    imagenes.push(url);
    return bajar(url);
  };
  return { fetcher, compras, imagenes };
}

const ficha = async () => (await db.select().from(videosReferentes))[0];
const intentos = async () => (await db.select().from(comprasDeFicha))[0]?.intentos ?? 0;
const vencerElReclamo = () => db.update(comprasDeFicha).set({ reclamadaEn: new Date(Date.now() - VENCE_EL_RECLAMO_MS - 1000) });

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => cerrar());
beforeEach(async () => {
  await vaciar();
  vi.stubEnv("APIFY_TOKEN", "de-prueba");
  vi.stubEnv("SUPABASE_URL", "https://almacen.test");
  vi.stubEnv("SUPABASE_SECRET_KEY", "de-prueba");
  vi.stubEnv("DATABASE_URL", "");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const [{ id }] = await db.insert(colecciones).values({ nombre: "Referentes" }).returning();
  await db.insert(coleccionesVideos).values([
    { coleccionId: id, red: "instagram", externalId: EXTERNAL_ID, url: `https://www.instagram.com/p/${CODIGO}/` },
    { coleccionId: id, red: "tiktok", externalId: "7300000000000000001", url: "https://www.tiktok.com/@cuenta/video/7300000000000000001" },
  ]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// Falla si el mismo video se paga dos veces cuando el cron y quien lo agregó corren a la vez, o cuando ya tiene su miniatura.
it("dos pasadas a la vez compran un video una sola vez", async () => {
  const otra = servicios();
  const una = servicios({
    comprar: async () => {
      await completarFichas(db, { fetcher: otra.fetcher });
      return Response.json([item]);
    },
  });
  await completarFichas(db, { fetcher: una.fetcher });
  await vencerElReclamo();
  await completarFichas(db, { fetcher: otra.fetcher });

  expect([una.compras.length, otra.compras.length]).toEqual([1, 0]);
  expect(await ficha()).toMatchObject({
    externalId: EXTERNAL_ID, titulo: "Un título", referente: "@cuenta.prueba", vistas: 900, meGusta: null,
    miniaturaUrl: "https://almacen.test/storage/v1/object/sign/miniaturas/firmada",
  });
});

// Falla si un video privado o borrado se compra sin fin: cada cinco minutos, contra un cupo compartido.
it("un video que nunca llega se deja de comprar", async () => {
  const { fetcher, compras } = servicios({ comprar: () => Response.json([{ url: "https://www.instagram.com/p/x/", error: "not_found" }]) });
  for (let pasada = 0; pasada < MAX_INTENTOS + 2; pasada += 1) {
    await completarFichas(db, { fetcher });
    await vencerElReclamo();
  }
  expect(compras).toHaveLength(MAX_INTENTOS);
});

// Falla si se gasta lo que se le deja al otro sistema, o si un video pierde sus intentos por algo que no es culpa suya.
it("sin llave, sin cupo o con la cuenta detenida no se gastan intentos", async () => {
  const sinCupo = servicios({ usadoUsd: 47.6 });
  await completarFichas(db, { fetcher: sinCupo.fetcher });
  expect(sinCupo.compras).toHaveLength(0);

  await completarFichas(db, { fetcher: servicios({ comprar: () => Response.json({}, { status: 402 }) }).fetcher });
  expect(await intentos()).toBe(0);

  vi.stubEnv("APIFY_TOKEN", "");
  const sinLlave = servicios();
  await completarFichas(db, { fetcher: sinLlave.fetcher });
  expect(sinLlave.compras).toHaveLength(0);
});

// Falla si una redirección saca al servidor de los dominios de Meta, si se guarda una dirección que vence o si una compra borra datos.
it("si la imagen falla guarda el resto, sin pisar con vacío lo que ya había", async () => {
  await db.insert(videosReferentes).values({ red: "instagram", externalId: EXTERNAL_ID, fuente: "cockpit", meGusta: 40, vistas: 5 });
  const { fetcher, imagenes } = servicios({ bajar: () => new Response(null, { status: 302, headers: { location: "https://otro-sitio.test/imagen.png" } }) });
  await completarFichas(db, { fetcher });
  expect(imagenes).toEqual([EN_META]);
  expect(await ficha()).toMatchObject({ titulo: "Un título", vistas: 900, meGusta: 40, miniaturaUrl: null });
});
