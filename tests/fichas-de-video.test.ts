import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { colecciones, coleccionesVideos, comprasDeFicha, videosReferentes } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { completarFichas, MAX_INTENTOS } from "@/lib/media/fichas-de-video";
import { idDeInstagram } from "@/lib/media/links-de-video";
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
function servicios({ items = [item], inicio = 201, estado = "SUCCEEDED", bajar = imagen, usadoUsd = 10, alVerElCupo = async () => {} }: {
  items?: object[]; inicio?: number; estado?: string; bajar?: (url: string) => Response; usadoUsd?: number; alVerElCupo?: () => Promise<unknown>;
} = {}) {
  const compras: string[] = [];
  const imagenes: string[] = [];
  const fetcher = async (url: string) => {
    if (url.endsWith("/users/me/limits")) {
      await alVerElCupo();
      return Response.json({ data: { current: { monthlyUsageUsd: usadoUsd }, limits: { maxMonthlyUsageUsd: 50 } } });
    }
    if (url.includes("/actors/")) {
      compras.push(url);
      return Response.json({ data: { id: "corrida", status: "READY" } }, { status: inicio });
    }
    if (url.endsWith("/actor-runs/corrida/dataset/items")) return Response.json(items);
    if (url.includes("/actor-runs/corrida?")) return Response.json({ data: { id: "corrida", status: estado } });
    if (url.startsWith("https://almacen.test/")) return Response.json({ signedURL: "/object/sign/miniaturas/firmada" });
    imagenes.push(url);
    return bajar(url);
  };
  return { fetcher, compras, imagenes };
}

const ficha = async () => (await db.select().from(videosReferentes))[0];
const intentos = async () => (await db.select().from(comprasDeFicha))[0]?.intentos ?? 0;
const compradaHace = (horas: number) => db.update(comprasDeFicha).set({ reclamadaEn: new Date(Date.now() - horas * 3_600_000) });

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
  // La primera ya leyó su lista cuando la otra compra el mismo video.
  const una = servicios({ alVerElCupo: () => completarFichas(db, { fetcher: otra.fetcher }) });
  await completarFichas(db, { fetcher: una.fetcher });
  await compradaHace(25);
  await completarFichas(db, { fetcher: otra.fetcher });

  expect([una.compras.length, otra.compras.length]).toEqual([0, 1]);
  expect(await ficha()).toMatchObject({
    externalId: EXTERNAL_ID, titulo: "Un título", referente: "@cuenta.prueba", vistas: 900, meGusta: null,
    miniaturaUrl: "https://almacen.test/storage/v1/object/sign/miniaturas/firmada",
  });
});

// Falla si un video privado o borrado se compra sin fin, o si un fallo de unas horas gasta todos sus intentos.
it("un video que nunca llega se compra una vez al día y luego se deja", async () => {
  const { fetcher, compras } = servicios({ items: [{ url: "https://www.instagram.com/p/x/", error: "not_found" }] });
  for (let pasada = 0; pasada < MAX_INTENTOS + 2; pasada += 1) {
    await completarFichas(db, { fetcher });
    await compradaHace(23);
    await completarFichas(db, { fetcher });
    expect(compras).toHaveLength(Math.min(pasada + 1, MAX_INTENTOS));
    await compradaHace(25);
  }
});

// Falla si se gasta lo que se le deja al otro sistema, o si un video pierde sus intentos por algo que no es culpa suya.
it("sin llave, sin cupo o con la cuenta detenida no se gastan intentos", async () => {
  const sinCupo = servicios({ usadoUsd: 47.6 });
  await completarFichas(db, { fetcher: sinCupo.fetcher });
  expect(sinCupo.compras).toHaveLength(0);

  await completarFichas(db, { fetcher: servicios({ inicio: 402 }).fetcher });
  expect(await intentos()).toBe(0);

  vi.stubEnv("APIFY_TOKEN", "");
  const sinLlave = servicios();
  await completarFichas(db, { fetcher: sinLlave.fetcher });
  expect(sinLlave.compras).toHaveLength(0);
});

// Falla si se bota lo que Apify ya cobró porque la corrida no alcanzó a terminar.
it("una corrida cortada entrega lo que alcanzó a traer", async () => {
  await completarFichas(db, { fetcher: servicios({ estado: "TIMED-OUT" }).fetcher });
  expect(await ficha()).toMatchObject({ externalId: EXTERNAL_ID, titulo: "Un título" });
});

// Falla si una redirección saca al servidor de los dominios de Meta, si se guarda una dirección que vence o si una compra borra datos.
it("si la imagen falla guarda el resto, sin pisar con vacío lo que ya había", async () => {
  await db.insert(videosReferentes).values({ red: "instagram", externalId: EXTERNAL_ID, fuente: "cockpit", meGusta: 40, vistas: 5 });
  const { fetcher, imagenes } = servicios({ bajar: () => new Response(null, { status: 302, headers: { location: "https://otro-sitio.test/imagen.png" } }) });
  await completarFichas(db, { fetcher });
  expect(imagenes).toEqual([EN_META]);
  expect(await ficha()).toMatchObject({ titulo: "Un título", vistas: 900, meGusta: 40, miniaturaUrl: null });
});
