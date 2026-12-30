import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { calls, changeLog, creadores as tablaCreadores, dealEtapaHistorial, deals, guiones, leads, piezas, programs, sources, submissions, tiposPieza, usuariosProgramasAlcance, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { creadores, tiposDePieza } from "@/lib/catalogo/creadores";
import { crearTipo } from "@/lib/media/catalogo-de-tipos";
import { crearCreador, editarCreador, MOTIVO_CAMBIO_DE_PROGRAMA } from "@/lib/media/creadores";
import { guardarGuionDePieza } from "@/lib/media/guion-de-pieza";
import { origenDelPrograma } from "@/lib/queries/origen";
import { listaDeMetrica } from "@/lib/queries/metricas-con-filas";
import { cargarResultados } from "@/lib/media/cargar-resultados";
import { CARTAS_POR_PAGINA } from "@/lib/media/pagina-de-cartas";
import {
  crearPieza,
  crearLinkFijoDeCreador,
  anularPieza,
  editarPieza,
  generarCodigoDePieza,
  linksDeLaPieza,
  type ActorDeMedia,
} from "@/lib/media/piezas";
import { marcarPublicada } from "@/lib/media/publicacion-de-pieza";
import { campanaDePieza, linksDePieza } from "@/lib/atribucion/link-de-pieza";
import { resolverCanal, UTM_MEDIUM_CONTENIDO, UTM_SOURCE_CREADOR } from "@/lib/atribucion/canal";
import { emparejar, ARBOL_VACIO, type PiezasDelPrograma } from "@/lib/atribucion/emparejar";
import type { RedDeContenido } from "@/lib/media/redes";
import { redesDeLaPieza } from "@/lib/media/redes-de-pieza";
import { vigente } from "@/lib/queries/vigente";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { crearLeadDePrueba, FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { duenoDePrueba } from "./helpers/dueno-de-prueba";

/**
 * Tickets 316 a 318 (ADR 0107, 0108, 0110): el creador, la pieza minima, su link y el
 * emparejamiento. Lo que un bug aqui hace no es fallar: es atribuir un lead a la pieza
 * equivocada (o perder la que si lo trajo) sin ningun error.
 */

let db: Db;
// Los modulos de lib/media usan la base de la app por defecto: aqui es la de PGlite.
vi.mock("@/lib/db", () => ({
  get db() {
    return db;
  },
}));
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programA: string;
let programB: string;
let media: ActorDeMedia;
let mediaAcotado: ActorDeMedia;
let closer: ActorDeMedia;
let tipoId: string;
let creadorConPrograma: string;
let creadorSinPrograma: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});
afterAll(async () => {
  await cerrar();
});

beforeEach(async () => {
  await vaciar();
  const [a] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "a", nombre: "A" }).returning();
  const [b] = await db.insert(programs).values({ ...PROGRAMA_DE_PRUEBA, slug: "b", nombre: "B" }).returning();
  programA = a.id;
  programB = b.id;
  await db.insert(sources).values([
    { programId: programA, nombre: "TF A", tipo: "webhook", proveedor: "typeform", activo: true, principal: true, urlPublica: "https://form.typeform.com/to/aaa?utm_source=viejo" },
    { programId: programB, nombre: "TF B", tipo: "webhook", proveedor: "typeform", activo: true, principal: true, urlPublica: "https://form.typeform.com/to/bbb" },
  ]);
  const [m, ma, c] = await db
    .insert(users)
    .values([
      { email: "media@retia.co", rol: "media", nombre: "Media" },
      { email: "media-b@retia.co", rol: "media", nombre: "Media B" },
      { email: "closer@retia.co", rol: "closer", nombre: "Closer" },
    ])
    .returning();
  media = { id: m.id, rol: "media" };
  mediaAcotado = { id: ma.id, rol: "media" };
  closer = { id: c.id, rol: "closer" };
  await db.insert(usuariosProgramasAlcance).values({ userId: ma.id, programId: programB });

  const tipo = await tiposDePieza(db).crear(m.id, { nombre: "Reel", parteUtm: "reel", clase: "se_edita" });
  tipoId = tipo.id as string;
  const conPrograma = await creadores(db).crear(m.id, { nombre: "Ana", slug: "ana", programId: programA });
  creadorConPrograma = conPrograma.id as string;
  const sinPrograma = await creadores(db).crear(m.id, { nombre: "Cliente Sin Programa", slug: "sinprog" });
  creadorSinPrograma = sinPrograma.id as string;
}, 60_000);

const entrada = (o: Partial<Parameters<typeof crearPieza>[1]> = {}) => ({
  nombre: "Reel de prueba",
  creadorId: creadorConPrograma,
  tipoId,
  redes: ["instagram" as RedDeContenido],
  fechaPublicacion: "2026-10-30",
  ...o,
});

/** Las redes de cada pieza viva de Ana. */
const redesDeSusPiezas = async () =>
  (await db.select({ redes: redesDeLaPieza }).from(piezas).where(and(eq(piezas.creadorId, creadorConPrograma), vigente(piezas)))).map(({ redes }) => redes);

const edicion = (o: Partial<Parameters<typeof editarPieza>[2]> = {}) => ({
  nombre: "Reel de prueba",
  tipoId,
  redes: ["instagram" as RedDeContenido],
  cta: null,
  copy: null,
  fechaPublicacion: "2026-10-30",
  crudoUrl: null,
  crudoDesdeSeg: null,
  crudoHastaSeg: null,
  ...o,
});

describe("316: crear y editar piezas", () => {
  it("el programa sale del creador (nunca del input), el codigo del servidor, y deja rastro", async () => {
    const id = await crearPieza(media, { ...entrada(), programId: programB } as never);
    const [p] = await db.select().from(piezas).where(eq(piezas.id, id));
    expect(p.programId).toBe(programA);
    expect(p.codigo).toMatch(/^[2-9bcdfghjkmnpqrstvwxyz]{8}$/);
    expect(p.creadaPor).toBe(media.id);
    const log = await db.select().from(changeLog).where(and(eq(changeLog.tabla, "piezas"), eq(changeLog.registroId, id)));
    expect(log.map((l) => l.campo)).toEqual(expect.arrayContaining(["codigo", "creadorId"]));
    expect(log.every((l) => l.userId === media.id && l.origen === "app")).toBe(true);
  });

  it("la pieza lleva el nombre que le pone media: obligatorio al crear y editable", async () => {
    await expect(crearPieza(media, entrada({ nombre: "   " }))).rejects.toMatchObject({ status: 400 });
    const id = await crearPieza(media, entrada({ nombre: "  Reel objeción del precio " }));
    const [p] = await db.select().from(piezas).where(eq(piezas.id, id));
    expect(p.nombre).toBe("Reel objeción del precio");
    expect(await editarPieza(media, id, edicion({ nombre: "Otro nombre" }))).toBe(true);
    const [q] = await db.select().from(piezas).where(eq(piezas.id, id));
    expect(q.nombre).toBe("Otro nombre");
  });

  it("una pieza normal puede nacer sin fecha; con permanente=true se rechaza", async () => {
    await expect(crearPieza(media, entrada({ fechaPublicacion: null }))).resolves.toBeTruthy();
    await expect(crearPieza(media, entrada({ permanente: true }))).rejects.toMatchObject({ status: 400 });
    await expect(
      db.insert(piezas).values({ nombre: "Reel", creadorId: creadorConPrograma, tipoId, codigo: "zzzzzzzz", permanente: true, fechaPublicacion: "2026-10-30" }),
    ).rejects.toThrow();
  });

  it("acepta un link fijo por red y uno sin red; la segunda de cada uno es 409", async () => {
    const conRed = { creadorId: creadorConPrograma, tipoId, red: "instagram" as const };
    const sinRed = { creadorId: creadorConPrograma, tipoId, red: null };
    const conRedId = await crearLinkFijoDeCreador(media, conRed);
    await expect(crearLinkFijoDeCreador(media, conRed)).rejects.toMatchObject({ status: 409 });
    const sinRedId = await crearLinkFijoDeCreador(media, sinRed);
    await expect(crearLinkFijoDeCreador(media, sinRed)).rejects.toMatchObject({ status: 409 });
    const fijos = await db.select().from(piezas).where(eq(piezas.creadorId, creadorConPrograma));
    expect(fijos.find((p) => p.id === conRedId)?.nombre).toBe("Link fijo de Ana · instagram");
    expect(fijos.find((p) => p.id === sinRedId)?.nombre).toBe("Link fijo de Ana · sin red");
    await expect(editarPieza(media, conRedId, edicion())).rejects.toMatchObject({ status: 422 });
  });

  // Falla si repetir la acción deja otro rastro, o si editar otra cosa de una pieza publicada se rechaza o le borra el link.
  it("marcar publicada es idempotente y editar no cambia creador ni programa", async () => {
    const id = await crearPieza(media, entrada());
    expect(await marcarPublicada(media, id, {})).toBe(true);
    expect(await marcarPublicada(media, id, {})).toBe(false);
    expect(await marcarPublicada(media, id, { links: [{ red: "instagram", url: "https://example.com/video" }] })).toBe(true);
    expect(await marcarPublicada(media, id, { links: [{ red: "instagram", url: "https://example.com/video" }] })).toBe(false);
    await expect(marcarPublicada(media, id, { links: [{ red: "instagram", url: "javascript:alert(1)" }] })).rejects.toMatchObject({ status: 400 });
    expect(await editarPieza(media, id, edicion({ fechaPublicacion: "2026-10-31" }))).toBe(true);
    expect(await editarPieza(media, id, edicion({ fechaPublicacion: "2026-10-31" }))).toBe(false);
    const [p] = await db.select().from(piezas).where(eq(piezas.id, id));
    expect(p.programId).toBe(programA);
    expect(p.creadorId).toBe(creadorConPrograma);
    expect(p.fechaPublicacion).toBe("2026-10-31");
    expect(await redesDeSusPiezas()).toEqual([[{ red: "instagram", publicadaUrl: "https://example.com/video" }]]);
  });

  // Falla si una pieza queda sin redes (la base no lo impide), si quitar una red se lleva su link publicado, si un link equivocado no se puede borrar, o si cambiarlas no deja rastro.
  it("las redes: al menos una, se agregan y se quitan con rastro, y la que ya tiene video no se quita", async () => {
    await expect(crearPieza(media, entrada({ redes: [] }))).rejects.toMatchObject({ status: 400 });
    const id = await crearPieza(media, entrada({ redes: ["tiktok", "instagram", "tiktok"] }));
    expect(await redesDeSusPiezas()).toEqual([[{ red: "instagram", publicadaUrl: null }, { red: "tiktok", publicadaUrl: null }]]);
    await expect(editarPieza(media, id, edicion({ redes: [] }))).rejects.toMatchObject({ status: 400 });
    expect(await editarPieza(media, id, edicion({ redes: ["linkedin", "tiktok"] }))).toBe(true);
    expect(await editarPieza(media, id, edicion({ redes: ["tiktok", "linkedin"] }))).toBe(false);
    const url = "https://example.com/video";
    await expect(marcarPublicada(media, id, { links: [{ red: "instagram", url }] })).rejects.toMatchObject({ status: 422 });
    await marcarPublicada(media, id, { links: [{ red: "tiktok", url }] });
    await expect(editarPieza(media, id, edicion({ redes: ["linkedin"] }))).rejects.toMatchObject({ status: 422 });
    expect(await redesDeSusPiezas()).toEqual([[{ red: "tiktok", publicadaUrl: url }, { red: "linkedin", publicadaUrl: null }]]);
    await marcarPublicada(media, id, { links: [{ red: "tiktok", url: "" }] });
    expect((await redesDeSusPiezas())[0][0]).toEqual({ red: "tiktok", publicadaUrl: null });
    const borradas = await db.select().from(changeLog).where(and(eq(changeLog.tabla, "pieza_redes"), eq(changeLog.campo, "borrado")));
    expect(borradas).toMatchObject([{ valorAnterior: "instagram", userId: media.id }]);
  });

  it("anular deja quien y por que, no borra, y la pieza deja de editarse", async () => {
    const id = await crearPieza(media, entrada());
    await expect(anularPieza(media, id, "  ")).rejects.toMatchObject({ status: 400 });
    expect(await anularPieza(media, id, "mala toma")).toBe(true);
    expect(await anularPieza(media, id, "mala toma")).toBe(false);
    const [p] = await db.select().from(piezas).where(eq(piezas.id, id));
    expect(p.anuladoPor).toBe(media.id);
    expect(p.motivoAnulacion).toBe("mala toma");
    await expect(editarPieza(media, id, edicion())).rejects.toMatchObject({ status: 422 });
  });

  // Falla si un tramo sin carpeta llega a la base: el CHECK sale como error interno en vez de decir qué falta.
  it("el crudo: sin carpeta no hay minutos, el final va después del inicio y quitar la carpeta se lleva los minutos", async () => {
    const id = await crearPieza(media, entrada());
    const crudoUrl = "https://example.com/crudo";
    await expect(editarPieza(media, id, edicion({ crudoDesdeSeg: 5 }))).rejects.toMatchObject({ status: 400 });
    await expect(editarPieza(media, id, edicion({ crudoUrl, crudoHastaSeg: 5 }))).rejects.toMatchObject({ status: 400 });
    await expect(editarPieza(media, id, edicion({ crudoUrl, crudoDesdeSeg: 9, crudoHastaSeg: 9 }))).rejects.toMatchObject({ status: 400 });
    await editarPieza(media, id, edicion({ crudoUrl, crudoDesdeSeg: 5, crudoHastaSeg: 9 }));
    await editarPieza(media, id, edicion({ crudoDesdeSeg: 5, crudoHastaSeg: 9 }));
    const [p] = await db.select().from(piezas).where(eq(piezas.id, id));
    expect([p.crudoUrl, p.crudoDesdeSeg, p.crudoHastaSeg]).toEqual([null, null, null]);
  });

  // Falla si con otra carpeta la pieza sigue abriendo el video de la anterior, o si corregir solo los minutos lo pierde.
  it("el video del crudo se queda al cambiar los minutos y se va con su carpeta", async () => {
    const id = await crearPieza(media, entrada());
    const crudoUrl = "https://example.com/crudo";
    const video = async () => (await db.select({ id: piezas.crudoVideoId, nombre: piezas.crudoVideoNombre }).from(piezas).where(eq(piezas.id, id)))[0];
    await editarPieza(media, id, edicion({ crudoUrl }));
    await db.update(piezas).set({ crudoVideoId: "video-de-mentira", crudoVideoNombre: "C0001.MP4" }).where(eq(piezas.id, id));
    await editarPieza(media, id, edicion({ crudoUrl, crudoDesdeSeg: 5, crudoHastaSeg: 9 }));
    expect(await video()).toEqual({ id: "video-de-mentira", nombre: "C0001.MP4" });
    await editarPieza(media, id, edicion({ crudoUrl: "https://example.com/otra", crudoDesdeSeg: 5, crudoHastaSeg: 9 }));
    expect(await video()).toEqual({ id: null, nombre: null });
  });

  // Falla si guardar el guion crea uno nuevo cada vez, o separa al que dos piezas comparten.
  it("el guion: se crea y enlaza la primera vez y después se edita el mismo, también para quien lo comparte", async () => {
    const id = await crearPieza(media, entrada());
    const otra = await crearPieza(media, entrada());
    await expect(guardarGuionDePieza(mediaAcotado, id, { texto: "t", clase: "guion", origen: "cockpit" })).rejects.toMatchObject({ status: 403 });
    await guardarGuionDePieza(media, id, { texto: "uno", clase: "guion", origen: "cockpit" });
    const [{ guionId }] = await db.select().from(piezas).where(eq(piezas.id, id));
    await db.update(piezas).set({ guionId }).where(eq(piezas.id, otra));
    await guardarGuionDePieza(media, otra, { texto: "dos", clase: "guion", origen: "instagram" });
    const todos = await db.select().from(guiones);
    expect(todos).toMatchObject([{ id: guionId, titulo: "Reel de prueba", texto: "dos", origen: "instagram" }]);
    const log = await db.select().from(changeLog).where(and(eq(changeLog.tabla, "guiones"), eq(changeLog.campo, "texto")));
    expect(log).toHaveLength(2);
  });

  it("frontera: quien no trabaja contenido, o tiene el programa fuera de alcance, recibe 403", async () => {
    await expect(crearPieza(closer, entrada())).rejects.toMatchObject({ status: 403 });
    await expect(crearPieza(mediaAcotado, entrada())).rejects.toMatchObject({ status: 403 });
    // Un creador sin programa lo ve solo quien no tiene alcance limitado.
    await expect(crearPieza(mediaAcotado, entrada({ creadorId: creadorSinPrograma }))).rejects.toMatchObject({ status: 403 });
    await expect(crearPieza(media, entrada({ creadorId: creadorSinPrograma }))).resolves.toBeTruthy();
  });

  // Falla si editar mira el programa en que nació la pieza y no el de su creador hoy: quien la ve no la podría corregir, o al revés.
  it("quien ve al creador puede con sus piezas, también con las de antes de cambiar de programa", async () => {
    const id = await crearPieza(media, entrada());
    await editarCreador(media, creadorConPrograma, { nombre: "Ana", programId: programB });
    expect(await editarPieza(mediaAcotado, id, edicion({ nombre: "Corregida" }))).toBe(true);
    await editarCreador(media, creadorConPrograma, { nombre: "Ana", programId: programA });
    await expect(anularPieza(mediaAcotado, id, "x")).rejects.toMatchObject({ status: 403 });
  });

  // Falla si dos personas que anulan a la vez se pisan: quedaría el motivo de la segunda sobre el de la primera.
  it("dos anulan a la vez: vale la primera y la otra no escribe", async () => {
    const id = await crearPieza(media, entrada());
    expect((await Promise.all([anularPieza(media, id, "uno"), anularPieza(media, id, "dos")])).sort()).toEqual([false, true]);
    const motivos = await db.select().from(changeLog).where(and(eq(changeLog.registroId, id), eq(changeLog.campo, "motivoAnulacion")));
    expect(motivos).toHaveLength(1);
  });

  it("un creador o tipo desactivado no recibe piezas nuevas", async () => {
    await creadores(db).desactivar(media.id, creadorConPrograma);
    await expect(crearPieza(media, entrada())).rejects.toMatchObject({ status: 422 });
  });

  it("borrarSiNoSeUso: un creador y un tipo con piezas se desactivan, no se borran", async () => {
    await crearPieza(media, entrada());
    const c = await creadores(db).borrarSiNoSeUso(media.id, creadorConPrograma);
    expect(c).toMatchObject({ borrado: false });
    const t = await tiposDePieza(db).borrarSiNoSeUso(media.id, tipoId);
    expect(t).toMatchObject({ borrado: false });
    expect(await db.select().from(tablaCreadores).where(eq(tablaCreadores.id, creadorConPrograma))).toHaveLength(1);
    expect(await db.select().from(tiposPieza).where(eq(tiposPieza.id, tipoId))).toHaveLength(1);
  });

  it("los codigos son aleatorios y distintos", () => {
    const codigos = new Set(Array.from({ length: 200 }, generarCodigoDePieza));
    expect(codigos.size).toBe(200);
  });
});

describe("317: el link de la pieza", () => {
  it("la campana es <tipo>_<creador>_<aaaammdd>, o sin fecha si es permanente", () => {
    expect(campanaDePieza({ parteUtm: "reel", creadorSlug: "ana", fechaPublicacion: "2026-10-30", permanente: false })).toBe("reel_ana_20261030");
    expect(campanaDePieza({ parteUtm: "reel", creadorSlug: "ana", fechaPublicacion: null, permanente: true })).toBe("reel_ana");
  });

  it("🩸 el link cae en Orgánico y el emparejador reconoce la pieza del link que el generador acaba de producir", async () => {
    const id = await crearPieza(media, entrada());
    const [{ url: link }] = await linksDeLaPieza(media, id);
    const url = new URL(link);
    expect(url.origin + url.pathname).toBe("https://form.typeform.com/to/aaa");
    const q = (k: string) => url.searchParams.get(k);
    expect(q("utm_source")).toBe("instagram");
    expect(q("utm_medium")).toBe(UTM_MEDIUM_CONTENIDO);
    expect(q("utm_campaign")).toBe("reel_ana_20261030");
    const [p] = await db.select().from(piezas).where(eq(piezas.id, id));
    expect(q("utm_content")).toBe(p.codigo);
    expect(url.searchParams.getAll("utm_source")).toEqual(["instagram"]);

    const utms = {
      fbclid: null, source: q("utm_source"), medium: q("utm_medium"), campaign: q("utm_campaign"),
      content: q("utm_content"), term: q("utm_term"), id: q("utm_id"), idsMeta: { adId: null, adsetId: null, campaignId: null },
    };
    expect(resolverCanal(utms)).toMatchObject({ area: "organico", regla: "con_utm" });
    const dato: PiezasDelPrograma = {
      programId: programA,
      piezas: [{ id: p.id, codigo: p.codigo, creadorId: p.creadorId, programId: p.programId, anulada: false }],
    };
    const traza = emparejar(utms, ARBOL_VACIO, dato);
    expect(traza.pieza).toEqual({ piezaId: p.id, creadorId: p.creadorId });
    expect(traza.origen.area).toBe("organico");
    expect(traza.avisos).toEqual([]);
  });

  // Falla si dos redes comparten origen, o si cada una lleva su código: el emparejador dejaría de juntarlas en la misma pieza.
  it("una pieza en dos redes tiene un link por red, con el mismo código", async () => {
    const id = await crearPieza(media, entrada({ redes: ["tiktok", "instagram"] }));
    const [{ codigo }] = await db.select().from(piezas).where(eq(piezas.id, id));
    const links = (await linksDeLaPieza(media, id)).map(({ red, url }) => [red, new URL(url).searchParams.get("utm_source"), new URL(url).searchParams.get("utm_content")]);
    expect(links).toEqual([["instagram", "instagram", codigo], ["tiktok", "tiktok", codigo]]);
  });

  // Falla si el link vuelve a armarse con el nombre del tipo: renombrarlo cambiaría links ya publicados.
  it("renombrar el tipo no cambia el link", async () => {
    const id = await crearPieza(media, entrada());
    const antes = await linksDeLaPieza(media, id);
    await db.update(tiposPieza).set({ nombre: "Video corto" }).where(eq(tiposPieza.id, tipoId));
    expect(await linksDeLaPieza(media, id)).toEqual(antes);
  });

  it("el link fijo sin red usa source=creador y su codigo resuelve a la pieza", async () => {
    const id = await crearLinkFijoDeCreador(media, { creadorId: creadorConPrograma, tipoId, red: null });
    const [{ url: link }] = await linksDePieza(db, id);
    const url = new URL(link);
    expect(url.searchParams.get("utm_source")).toBe(UTM_SOURCE_CREADOR);
    expect(url.searchParams.get("utm_medium")).toBe(UTM_MEDIUM_CONTENIDO);
    expect(new URL(link).searchParams.get("utm_campaign")).toBe("reel_ana");
    const [p] = await db.select().from(piezas).where(eq(piezas.id, id));
    const q = (llave: string) => url.searchParams.get(llave);
    const utms = {
      fbclid: null, source: q("utm_source"), medium: q("utm_medium"), campaign: q("utm_campaign"),
      content: q("utm_content"), term: q("utm_term"), id: q("utm_id"), idsMeta: { adId: null, adsetId: null, campaignId: null },
    };
    const traza = emparejar(utms, ARBOL_VACIO, {
      programId: programA,
      piezas: [{ id: p.id, codigo: p.codigo, creadorId: p.creadorId, programId: p.programId, anulada: false }],
    });
    expect(traza.pieza).toEqual({ piezaId: p.id, creadorId: p.creadorId });
    expect(traza.avisos).toEqual([]);
  });

  it("pieza de un creador sin programa: sin link y con el porque (422)", async () => {
    const id = await crearPieza(media, entrada({ creadorId: creadorSinPrograma }));
    await expect(linksDeLaPieza(media, id)).rejects.toMatchObject({ status: 422, message: expect.stringContaining("no tiene programa") });
  });

  it("programa sin fuente principal y pieza anulada: 422", async () => {
    const id = await crearPieza(media, entrada());
    await db.update(sources).set({ principal: false }).where(eq(sources.programId, programA));
    await expect(linksDePieza(db, id)).rejects.toMatchObject({ status: 422 });
    await db.update(sources).set({ principal: true }).where(eq(sources.programId, programA));
    await anularPieza(media, id, "x");
    await expect(linksDePieza(db, id)).rejects.toMatchObject({ status: 422 });
  });
});

describe("318: el emparejador reconoce la pieza", () => {
  const base = { fbclid: null, source: "instagram", medium: "contenido", campaign: "reel_ana", term: null, id: null, idsMeta: { adId: null, adsetId: null, campaignId: null } };
  const pieza = (o: Partial<PiezasDelPrograma["piezas"][number]> = {}) => ({ id: "p1", codigo: "abcd2345", creadorId: "c1", programId: "prog-a", anulada: false, ...o });
  const ctx = (...p: PiezasDelPrograma["piezas"][number][]): PiezasDelPrograma => ({ programId: "prog-a", piezas: p });

  it("resuelve la pieza viva del mismo programa, sin importar mayusculas ni el orden de las piezas", () => {
    const a = pieza();
    const b = pieza({ id: "p2", codigo: "zzzz2222" });
    const t1 = emparejar({ ...base, content: "ABCD2345" }, ARBOL_VACIO, ctx(a, b));
    const t2 = emparejar({ ...base, content: "ABCD2345" }, ARBOL_VACIO, ctx(b, a));
    expect(t1.pieza).toEqual({ piezaId: "p1", creadorId: "c1" });
    expect(t2).toEqual({ ...t1 });
    expect(t1.contenido).toEqual({ formato: "pieza", codigo: "ABCD2345" });
  });

  it("codigo desconocido, pieza anulada o de otro programa: aviso, nunca asignacion", () => {
    for (const [content, piezas] of [
      ["nope0000", [pieza()]],
      ["abcd2345", [pieza({ anulada: true })]],
      ["abcd2345", [pieza({ programId: "prog-b" })]],
      ["abcd2345", [pieza({ programId: null })]],
      [null, [pieza()]],
    ] as const) {
      const t = emparejar({ ...base, content }, ARBOL_VACIO, ctx(...piezas));
      expect(t.pieza).toBeNull();
      expect(t.avisos).toContain("pieza_desconocida");
    }
  });

  it("solo con utm_medium=contenido: otro medio ignora el codigo; sin piezas como dato no hay aviso", () => {
    const t = emparejar({ ...base, medium: "referido", content: "abcd2345" }, ARBOL_VACIO, ctx(pieza()));
    expect(t.pieza).toBeNull();
    expect(t.avisos).not.toContain("pieza_desconocida");
    const sin = emparejar({ ...base, content: "abcd2345" }, ARBOL_VACIO);
    expect(sin.pieza).toBeNull();
    expect(sin.avisos).toEqual([]);
  });
});

describe("316: crear y editar creadores con la reja de media", () => {
  it("solo quien trabaja contenido; el programa y el alcance se verifican en el servidor", async () => {
    await expect(crearCreador(closer, { nombre: "X", slug: "x" })).rejects.toMatchObject({ status: 403 });
    await expect(crearTipo(closer, { nombre: "Reel 2", clase: "se_edita" })).rejects.toMatchObject({ status: 403 });
    // media acotado a B: ni un creador de A ni uno sin programa.
    await expect(crearCreador(mediaAcotado, { nombre: "X", slug: "x", programId: programA })).rejects.toMatchObject({ status: 403 });
    await expect(crearCreador(mediaAcotado, { nombre: "X", slug: "x" })).rejects.toMatchObject({ status: 403 });
    await expect(crearCreador(mediaAcotado, { nombre: "Bea", slug: "bea", programId: programB })).resolves.toBeTruthy();
    await expect(crearCreador(media, { nombre: "Y", slug: "y", programId: programA })).resolves.toBeTruthy();
    // Editar: un creador de A le es ajeno al acotado a B, y no puede mudarlo a su programa.
    await expect(editarCreador(mediaAcotado, creadorConPrograma, { nombre: "Ana", slug: "ana", programId: programB })).rejects.toMatchObject({ status: 403 });
    await expect(editarCreador(closer, creadorConPrograma, { nombre: "Ana", slug: "ana", programId: programA })).rejects.toMatchObject({ status: 403 });
  });

  it("al asignarle programa a un creador sin programa, su permanente se relevo en la misma operacion y con rastro", async () => {
    const vieja = await crearLinkFijoDeCreador(media, { creadorId: creadorSinPrograma, tipoId, red: "instagram" });
    const [v0] = await db.select().from(piezas).where(eq(piezas.id, vieja));
    expect(v0.programId).toBeNull();
    await expect(linksDePieza(db, vieja)).rejects.toMatchObject({ status: 422 });

    await editarCreador(media, creadorSinPrograma, { nombre: "Cliente Sin Programa", slug: "sinprog", programId: programA });

    const filas = await db.select().from(piezas).where(eq(piezas.creadorId, creadorSinPrograma));
    const anulada = filas.find((p) => p.id === vieja)!;
    const nueva = filas.find((p) => p.id !== vieja && p.permanente)!;
    expect(anulada.anuladoEn).not.toBeNull();
    expect(anulada.motivoAnulacion).toBe(MOTIVO_CAMBIO_DE_PROGRAMA);
    expect(nueva.programId).toBe(programA);
    expect(nueva.codigo).not.toBe(anulada.codigo);
    expect(nueva.anuladoEn).toBeNull();
    // El link fijo existe desde ese dia y lleva el codigo nuevo.
    const [{ url: link }] = await linksDePieza(db, nueva.id);
    expect(new URL(link).searchParams.get("utm_content")).toBe(nueva.codigo);
    const log = await db.select().from(changeLog).where(and(eq(changeLog.tabla, "piezas"), eq(changeLog.registroId, vieja)));
    expect(log.some((l) => l.campo === "motivoAnulacion" && l.valorNuevo === MOTIVO_CAMBIO_DE_PROGRAMA)).toBe(true);
  });

  it("al cambiar de programa la permanente se muda; al quedar sin programa se anula y no se recrea", async () => {
    await crearLinkFijoDeCreador(media, { creadorId: creadorConPrograma, tipoId, red: "instagram" });
    await editarCreador(media, creadorConPrograma, { nombre: "Ana", slug: "ana", programId: programB });
    let vivas = (await db.select().from(piezas).where(eq(piezas.creadorId, creadorConPrograma))).filter((p) => p.permanente && !p.anuladoEn);
    expect(vivas).toHaveLength(1);
    expect(vivas[0].programId).toBe(programB);
    await editarCreador(media, creadorConPrograma, { nombre: "Ana", slug: "ana", programId: null });
    vivas = (await db.select().from(piezas).where(eq(piezas.creadorId, creadorConPrograma))).filter((p) => p.permanente && !p.anuladoEn);
    expect(vivas).toHaveLength(0);
  });

  // Falla si el programa de antes se lee fuera de la transacción: la segunda anularía el link recién creado y haría otro.
  it("dos personas lo pasan al mismo programa a la vez: el link fijo se muda una sola vez", async () => {
    await crearLinkFijoDeCreador(media, { creadorId: creadorConPrograma, tipoId, red: "instagram" });
    const mudar = () => editarCreador(media, creadorConPrograma, { nombre: "Ana", programId: programB });
    await Promise.all([mudar(), mudar()]);
    expect(await db.select().from(piezas).where(eq(piezas.creadorId, creadorConPrograma))).toHaveLength(2);
  });

  it("editar sin cambiar de programa no toca las piezas", async () => {
    const id = await crearLinkFijoDeCreador(media, { creadorId: creadorConPrograma, tipoId, red: "instagram" });
    await editarCreador(media, creadorConPrograma, { nombre: "Ana Maria", slug: "ana", programId: programA });
    const [p] = await db.select().from(piezas).where(eq(piezas.id, id));
    expect(p.anuladoEn).toBeNull();
  });
});

describe("318: Hub › Origen cuenta aparte el contenido con codigo desconocido", () => {
  let fuenteA: string;

  async function envioDeContenido(content: string | null, medium = "contenido") {
    const [lead] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programA, emailNormalizado: `${crypto.randomUUID()}@correo.co` }).returning();
    await db.insert(submissions).values({
      leadId: lead.id, sourceId: fuenteA, token: crypto.randomUUID(), esParcial: false,
      fechaEnvio: new Date("2026-10-20T12:00:00-05:00"), utmSource: "instagram", utmMedium: medium, utmContent: content,
    });
  }

  it("🩸 la cifra, su lista y el cargador cuadran: desconocido, anulado, de otro programa y sin codigo", async () => {
    [{ id: fuenteA }] = await db.select({ id: sources.id }).from(sources).where(eq(sources.programId, programA));
    const viva = await crearPieza(media, entrada());
    const anulada = await crearPieza(media, entrada({ fechaPublicacion: "2026-10-29" }));
    await anularPieza(media, anulada, "mala toma");
    const deB = await crearCreadorB();
    const [pViva] = await db.select().from(piezas).where(eq(piezas.id, viva));
    const [pAnulada] = await db.select().from(piezas).where(eq(piezas.id, anulada));
    const [pDeB] = await db.select().from(piezas).where(eq(piezas.id, deB));

    await envioDeContenido(pViva.codigo.toUpperCase()); // reconocido (mayusculas no importan)
    await envioDeContenido(pAnulada.codigo); // anulada
    await envioDeContenido(pDeB.codigo); // pieza de OTRO programa
    await envioDeContenido("zzzzzzzz"); // no existe
    await envioDeContenido(null); // sin codigo
    await envioDeContenido("zzzzzzzz", "organico"); // otro medio: no cuenta

    const vista = await origenDelPrograma(db, { programId: programA, rango: { desde: "2026-10-01", hasta: "2026-10-31" }, hoy: "2026-10-31" });
    expect(vista.piezasDesconocidas.envios).toBe(4);
    expect(vista.piezasDesconocidas.lista.map((f) => f.codigo).sort()).toEqual(
      [pAnulada.codigo, pDeB.codigo, "zzzzzzzz", null].sort(),
    );
    const [lista] = await listaDeMetrica(
      "registros",
      { programId: programA, rango: { desde: "2026-10-01", hasta: "2026-10-31" }, hoy: "2026-10-31", categoria: "pieza_desconocida" },
      1,
      db,
    );
    expect(lista.subtotal.cantidad).toBe(4);
    expect(lista.filas).toHaveLength(4);
  });

  async function crearCreadorB() {
    const c = await creadores(db).crear(media.id, { nombre: "Bea", slug: "bea", programId: programB });
    return crearPieza(media, entrada({ creadorId: c.id as string }));
  }
});

describe("333: Media › Resultados", () => {
  const fuenteDe = async (programId: string) => (await db.select({ id: sources.id }).from(sources).where(eq(sources.programId, programId)))[0].id;
  const resultados = (pedido: Record<string, string> = {}) => cargarResultados(db, { userId: media.id, rol: "media", pedido: { mes: "2026-10", ...pedido }, hoy: "2026-11-15" });

  async function publicar(o: Parameters<typeof entrada>[0] = {}) {
    const id = await crearPieza(media, entrada(o));
    await marcarPublicada(media, id, {});
    return (await db.select().from(piezas).where(eq(piezas.id, id)))[0];
  }

  async function envio(programId: string, codigo: string, leadId: string, red = "instagram") {
    const [fila] = await db.insert(submissions).values({
      leadId, sourceId: await fuenteDe(programId), token: crypto.randomUUID(), fechaEnvio: new Date("2026-11-02T12:00:00-05:00"),
      utmSource: red, utmMedium: UTM_MEDIUM_CONTENIDO, utmContent: codigo,
    }).returning();
    return fila.id;
  }

  async function dealVendido(submissionOrigenId: string, leadId: string, anuladoEn: Date | null = null) {
    const [deal] = await db.insert(deals).values({
      programId: programA, leadId, submissionOrigenId, ownerUserId: await duenoDePrueba(db, programA), etapa: "ganado_parcial",
      ...(anuladoEn ? { anuladoEn, anuladoPor: media.id, motivoAnulacion: "prueba" } : {}),
    }).returning();
    await db.insert(dealEtapaHistorial).values({ dealId: deal.id, de: "atendido", a: "ganado_parcial", fecha: new Date("2026-11-05T12:00:00-05:00") });
    await db.insert(calls).values((["show", "cancelada"] as const).map((resultado) => ({
      programId: programA, dealId: deal.id, resultado, fechaAgenda: new Date("2026-11-04T12:00:00-05:00"),
    })));
  }

  // Falla si la persona que llena dos veces vale dos, si el código de una pieza suma lo que entró a otro programa, si cuentan
  // la cita cancelada o el deal anulado, o si una pieza en dos redes sale dos veces.
  it("cada pieza cuenta sus personas, citas y ventas, solo de su programa y sin lo anulado", async () => {
    const pieza = await publicar({ redes: ["instagram", "tiktok"] });
    const ana = await crearLeadDePrueba(db, { programId: programA });
    const luis = await crearLeadDePrueba(db, { programId: programA });
    const deOtroPrograma = await crearLeadDePrueba(db, { programId: programB });
    await dealVendido(await envio(programA, pieza.codigo, ana.id), ana.id);
    await envio(programA, pieza.codigo.toUpperCase(), ana.id, "tiktok");
    await dealVendido(await envio(programA, pieza.codigo, luis.id), luis.id, new Date());
    await envio(programB, pieza.codigo, deOtroPrograma.id);

    const { piezas: filas } = await resultados();
    expect(filas.map(({ id, trajo }) => ({ id, trajo }))).toEqual([{ id: pieza.id, trajo: { leads: 2, citas: 1, ventas: 1 } }]);
  });

  // Falla si una pieza que no se puede medir sale en cero, o si gana puesto sobre una que sí se midió.
  it("sin programa no hay resultado, y va después de una que no trajo a nadie", async () => {
    const sinPrograma = await publicar({ creadorId: creadorSinPrograma, fechaPublicacion: "2026-10-31" });
    const enCero = await publicar();
    const { piezas: filas } = await resultados();
    expect(filas.map(({ id, trajo }) => [id, trajo])).toEqual([[enCero.id, { leads: 0, citas: 0, ventas: 0 }], [sinPrograma.id, null]]);
  });

  // Falla si se ordena dentro de la página y no en el mes entero: la que más trajo, que es la más vieja, quedaría en la última.
  it("la página corta el mes ya ordenado", async () => {
    const vieja = await publicar({ fechaPublicacion: "2026-10-01" });
    for (let i = 0; i < CARTAS_POR_PAGINA; i++) await publicar({ fechaPublicacion: "2026-10-20" });
    await envio(programA, vieja.codigo, (await crearLeadDePrueba(db, { programId: programA })).id);
    const primera = await resultados();
    const segunda = await resultados({ pagina: "2" });
    expect(primera.piezas[0].id).toBe(vieja.id);
    expect([primera.piezas.length, segunda.piezas.length, segunda.paginas]).toEqual([CARTAS_POR_PAGINA, 1, 2]);
  });

  // Falla si el alcance se mira en el programa de hoy del creador: al mudarse, quien está limitado al nuevo vería cifras del viejo.
  it("quien está limitado a un programa no ve lo que el creador publicó para otro", async () => {
    await publicar();
    await editarCreador(media, creadorConPrograma, { nombre: "Ana", slug: "ana", programId: programB });
    const vista = await cargarResultados(db, { userId: mediaAcotado.id, rol: "media", pedido: { mes: "2026-10" }, hoy: "2026-11-15" });
    expect(vista.piezas).toEqual([]);
    expect(vista.ultimoMes).toBeNull();
    expect((await resultados()).piezas).toHaveLength(1);
  });

  // Falla si una sin publicar entra al mes, o si un mes vacío no dice dónde está lo último.
  it("el mes es el de publicación y uno vacío señala el último con piezas", async () => {
    await crearPieza(media, entrada({ fechaPublicacion: "2026-11-10" }));
    expect((await resultados({ mes: "2026-11" })).ultimoMes).toBeNull();
    await publicar();
    expect(await resultados({ mes: "2026-11" })).toMatchObject({ piezas: [], ultimoMes: "2026-10" });
  });
});
