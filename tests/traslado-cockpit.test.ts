import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { count, eq } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import type { PgTable } from "drizzle-orm/pg-core";
import {
  calificaciones,
  candidatos,
  changeLog,
  colecciones,
  coleccionesVideos,
  creadores,
  descartes,
  guionesLimpios,
  referentes,
  referentesSugeridos,
  referentesSugeridosTematicas,
  referentesTematicas,
  tandas,
  tematicas,
  transcripciones,
  trasladoCockpit,
  users,
  videosGrabados,
  videosReferentes,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { deshacerCockpit } from "@/lib/migracion/cockpit/deshacer";
import { extraerDelCockpit } from "@/lib/migracion/cockpit/extraer";
import { importarCockpit, slugDeCreador } from "@/lib/migracion/cockpit/importar";
import type { ExtraccionCockpit } from "@/lib/migracion/cockpit/tipos";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";

/**
 * Ticket 322 (ADR 0111): el traslado unico del cockpit. Lo que un bug aqui hace no es fallar:
 * es perder o duplicar calificaciones, o colgarlas del creador equivocado, sin ningun error.
 */

const NUEVAS = [
  "calificaciones", "candidatos", "colecciones", "colecciones_videos", "descartes", "guiones_limpios",
  "referentes", "referentes_sugeridos", "referentes_sugeridos_tematicas", "referentes_tematicas", "tandas",
  "tematicas", "transcripciones", "traslado_cockpit", "videos_grabados", "videos_referentes",
];

let db: Db;
let cliente: PGlite;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let actorId: string;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  cliente = (db as Db & { $client: PGlite }).$client;
});
afterAll(async () => {
  await cerrar();
});
beforeEach(async () => {
  await vaciar();
  await cliente.exec(`TRUNCATE ${NUEVAS.map((t) => `"${t}"`).join(", ")} CASCADE`);
  const [u] = await db.insert(users).values({ email: "dev@retia.co", rol: "developer", nombre: "Dev" }).returning();
  actorId = u.id;
});

const V1 = "11111111-1111-4111-8111-111111111111";
const V2 = "22222222-2222-4222-8222-222222222222";
const P1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const P2 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";
const R1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const R2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const S1 = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const T1 = "dddddddd-dddd-4ddd-8ddd-ddddddddddd1";
const C1 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";

function muestra(): ExtraccionCockpit {
  return {
    cliente: "x",
    extraidoEn: "2026-10-29T00:00:00Z",
    tablas: {
      voces: [
        { id: V1, nombre: "María José Sánchez", client_id: "x" },
        { id: V2, nombre: "Francisco", client_id: "x" },
      ],
      proyectos: [
        { id: P1, nombre: "Liderazgo", voz_id: V1, criterios_relevancia: "c1", criterios_aprendidos: "a1", plataformas: ["instagram", "tiktok"], n: 3, activo: true, actualizado_en: "2026-09-01T00:00:00Z" },
        { id: P2, nombre: "Liderazgo", voz_id: V2, criterios_relevancia: "c2", plataformas: ["instagram"], n: null, activo: false, actualizado_en: "2026-09-02T00:00:00Z" },
      ],
      referentes: [
        { id: R1, handle: "@uno", plataforma: "instagram", activo: true, actualizado_en: "2026-09-01T00:00:00Z" },
        { id: R2, handle: "dos", plataforma: "tiktok", activo: false, notas: "n", actualizado_en: "2026-09-01T00:00:00Z" },
      ],
      referentes_proyectos: [
        { referente_id: R1, proyecto_id: P1 },
        { referente_id: R1, proyecto_id: P2 },
        { referente_id: R2, proyecto_id: P1 },
      ],
      referentes_propuestos: [{ id: S1, handle: "nuevo", plataforma: "instagram", afinidad: 0.8, estado: "pendiente", creado_en: "2026-10-01T00:00:00Z" }],
      referentes_propuestos_proyectos: [{ propuesto_id: S1, proyecto_id: P1 }],
      candidatos: [
        { id: "f1000000-0000-4000-8000-000000000001", titulo: "c", voz_id: V1, proyecto_id: P1, external_id: "x1", estado: "nuevo", origen: "motor", run_id: "run-9", viral_por_tamano: false, creado_en: "2026-10-02T00:00:00Z" },
      ],
      calificados: [
        { id: "f2000000-0000-4000-8000-000000000001", titulo: "ok", contenido_o_link: "guion", estado: "aprobado", external_id: "recA", calificado_en: "2026-09-03T00:00:00Z", creado_en: "2026-09-02T00:00:00Z", metadata: { voz: "María José Sánchez", proyecto: "Liderazgo", views: 1000, likes: 10, viral_por_tamano: true } },
        { id: "f2000000-0000-4000-8000-000000000002", titulo: "no", contenido_o_link: "g2", estado: "descartado", creado_en: "2026-09-02T00:00:00Z", metadata: { voz: "Francisco", proyecto: "Liderazgo", notas_equipo: "flojo" } },
        { id: "f2000000-0000-4000-8000-000000000003", titulo: "huerfano", contenido_o_link: "g3", estado: "aprobado", creado_en: "2026-09-02T00:00:00Z", metadata: { voz: "Nadie", proyecto: "Inexistente" } },
      ],
      descartes: [{ id: "f3000000-0000-4000-8000-000000000001", titulo: "d", proyecto_id: P1, origen: "gate", creado_en: "2026-09-04T00:00:00Z" }],
      tandas: [{ id: T1, titulo: "lote", creado_en: "2026-09-05T00:00:00Z", creada_por: "u-del-cockpit" }],
      transcripciones: [
        { id: "f4000000-0000-4000-8000-000000000001", plataforma: "instagram", external_id: "v1", url: "https://i/v1", estado: "listo", script: "texto", origen: "manual", tanda_id: T1, creado_en: "2026-09-05T00:00:00Z" },
        { id: "f4000000-0000-4000-8000-000000000002", plataforma: "tiktok", external_id: "v2", url: "https://t/v2", estado: "sin_transcript", origen: "motor", creado_en: "2026-09-05T00:00:00Z" },
      ],
      guiones_limpios: [{ plataforma: "instagram", external_id: "v1", texto: "limpio", voz_id: V1, modelo: "m", actualizado_en: "2026-09-06T00:00:00Z" }],
      colecciones: [{ id: C1, nombre: "Top", creado_en: "2026-09-07T00:00:00Z", actualizado_en: "2026-09-07T00:00:00Z" }],
      colecciones_videos: [
        { coleccion_id: C1, plataforma: "instagram", external_id: "v1", url: "https://i/v1", agregado_en: "2026-09-07T00:00:00Z" },
        { coleccion_id: C1, plataforma: "tiktok", external_id: "v2", url: "https://t/v2", agregado_en: "2026-09-07T00:00:00Z" },
      ],
      videos_meta: [{ plataforma: "instagram", external_id: "v1", titulo: "t", views: 5, fuente: "apify", traido_en: "2026-09-07T00:00:00Z" }],
      grabados: [{ id: "f5000000-0000-4000-8000-000000000001", plataforma: "instagram", external_id: "v1", url: "https://i/v1", grabado_en: "2026-09-08T00:00:00Z" }],
    },
  };
}

async function conteos() {
  const n = async (t: PgTable): Promise<number> => {
    const [f] = (await db.select({ n: count() }).from(t)) as { n: number }[];
    return f.n;
  };
  return {
    creadores: await n(creadores),
    tematicas: await n(tematicas),
    referentes: await n(referentes),
    referentesTematicas: await n(referentesTematicas),
    sugeridos: await n(referentesSugeridos),
    sugeridosTematicas: await n(referentesSugeridosTematicas),
    candidatos: await n(candidatos),
    calificaciones: await n(calificaciones),
    descartes: await n(descartes),
    tandas: await n(tandas),
    transcripciones: await n(transcripciones),
    guiones: await n(guionesLimpios),
    colecciones: await n(colecciones),
    coleccionesVideos: await n(coleccionesVideos),
    videos: await n(videosReferentes),
    grabados: await n(videosGrabados),
  };
}

describe("traslado del cockpit (322)", () => {
  it("cuadra en conteos, tabla por tabla, y cuelga cada cosa de su creador", async () => {
    const reporte = await importarCockpit(db, muestra(), actorId);
    expect(await conteos()).toEqual({
      creadores: 2, tematicas: 2, referentes: 2, referentesTematicas: 3, sugeridos: 1, sugeridosTematicas: 1,
      candidatos: 1, calificaciones: 3, descartes: 1, tandas: 1, transcripciones: 2, guiones: 1,
      colecciones: 1, coleccionesVideos: 2, videos: 1, grabados: 1,
    });
    for (const [tabla, c] of Object.entries(reporte.tablas)) expect(c.nuevas + c.yaTrasladadas, tabla).toBe(c.origen - c.omitidas);

    // La misma tematica "Liderazgo" de dos creadores: la calificacion va a la de SU voz.
    const filas = await db
      .select({ titulo: calificaciones.titulo, creador: creadores.nombre, tematicaCreador: tematicas.creadorId, creadorId: calificaciones.creadorId })
      .from(calificaciones)
      .leftJoin(creadores, eq(creadores.id, calificaciones.creadorId))
      .leftJoin(tematicas, eq(tematicas.id, calificaciones.tematicaId));
    const ok = filas.find((f) => f.titulo === "ok")!;
    const no = filas.find((f) => f.titulo === "no")!;
    expect(ok.creador).toBe("María José Sánchez");
    expect(ok.tematicaCreador).toBe(ok.creadorId);
    expect(no.creador).toBe("Francisco");
    expect(no.tematicaCreador).toBe(no.creadorId);
    expect(filas.find((f) => f.titulo === "huerfano")!.creadorId).toBeNull();

    const [creadoMJ] = await db.select().from(creadores).where(eq(creadores.slug, "maria-jose-sanchez"));
    expect(creadoMJ.programId).toBeNull();
    // Sin programa y sin colecciones atadas: lo que el cockpit no sabia no se inventa.
    expect((await db.select().from(colecciones))[0].creadorId).toBeNull();
    // El numero de la corrida de n8n se guarda como texto; los usuarios del cockpit no pasan.
    expect((await db.select().from(candidatos))[0].corridaExterna).toBe("run-9");
  });

  it("los creadores salen del molde: dejan change_log con el actor", async () => {
    await importarCockpit(db, muestra(), actorId);
    const log = await db.select().from(changeLog).where(eq(changeLog.tabla, "creadores"));
    expect(log.length).toBeGreaterThan(0);
    expect(new Set(log.map((l) => l.userId))).toEqual(new Set([actorId]));
  });

  it("es idempotente: una segunda corrida no duplica nada", async () => {
    await importarCockpit(db, muestra(), actorId);
    const antes = await conteos();
    const [{ n: huellas }] = await db.select({ n: count() }).from(trasladoCockpit);
    const segunda = await importarCockpit(db, muestra(), actorId);
    expect(await conteos()).toEqual(antes);
    expect((await db.select({ n: count() }).from(trasladoCockpit))[0].n).toBe(huellas);
    expect(Object.values(segunda.tablas).every((c) => c.nuevas === 0)).toBe(true);
  });

  it("reutiliza un creador que ya existe con ese slug y el deshacer no lo toca", async () => {
    await db.insert(creadores).values({ nombre: "Francisco", slug: "francisco" });
    const r = await importarCockpit(db, muestra(), actorId);
    expect(r.creadoresReutilizados).toBe(1);
    expect((await conteos()).creadores).toBe(2);
    const res = await deshacerCockpit(db, actorId);
    expect(res.estado).toBe("deshecho");
    expect((await db.select().from(creadores)).map((c) => c.slug)).toEqual(["francisco"]);
  });

  it("se deshace limpio: todo vuelve a cero", async () => {
    await importarCockpit(db, muestra(), actorId);
    const res = await deshacerCockpit(db, actorId);
    expect(res.estado).toBe("deshecho");
    expect(Object.values(await conteos()).every((n) => n === 0)).toBe(true);
    expect((await db.select({ n: count() }).from(trasladoCockpit))[0].n).toBe(0);
  });

  it("se niega, sin borrar nada, si alguien ya trabajo encima", async () => {
    await importarCockpit(db, muestra(), actorId);
    const [t] = await db.select().from(tematicas).limit(1);
    // Algo creado DESPUES del traslado que cuelga de lo trasladado.
    await db.insert(candidatos).values({ titulo: "nuevo", estado: "nuevo", origen: "motor", tematicaId: t.id });
    const antes = await conteos();
    const res = await db.transaction((tx) => deshacerCockpit(tx as unknown as Db, actorId).then(async (r) => {
      if (r.estado === "negado") throw Object.assign(new Error("negado"), { r });
      return r;
    })).catch((e) => (e as { r?: unknown }).r);
    expect(res).toMatchObject({ estado: "negado" });
    expect(await conteos()).toEqual(antes);
  });

  it("el bloque transcribir escribe y quita solo sus tres tablas", async () => {
    await importarCockpit(db, muestra(), actorId, "transcribir");
    const soloElBloque = await conteos();
    expect(soloElBloque).toMatchObject({ tandas: 1, transcripciones: 2, grabados: 1 });
    expect(Object.values(soloElBloque).reduce((a, b) => a + b, 0)).toBe(4);

    await importarCockpit(db, muestra(), actorId);
    const todo = await conteos();
    expect((await deshacerCockpit(db, actorId, "transcribir")).estado).toBe("deshecho");
    expect(await conteos()).toEqual({ ...todo, tandas: 0, transcripciones: 0, grabados: 0 });
  });

  it("un video que el CRM ya tenía no tumba el traslado ni se borra al deshacer", async () => {
    await db.insert(transcripciones).values({ red: "instagram", externalId: "v1", url: "u", estado: "listo", origen: "manual" });
    await db.insert(videosGrabados).values({ red: "instagram", externalId: "v1", url: "u" });
    const r = await importarCockpit(db, muestra(), actorId, "transcribir");
    expect(r.tablas.transcripciones).toMatchObject({ origen: 2, nuevas: 1, omitidas: 1 });
    expect(r.tablas.videos_grabados).toMatchObject({ origen: 1, nuevas: 0, omitidas: 1 });
    await deshacerCockpit(db, actorId, "transcribir");
    expect(await conteos()).toMatchObject({ transcripciones: 1, grabados: 1, tandas: 0 });
  });

  it("una segunda corrida trae lo que cambió, sin duplicar ni pisar lo que ya está listo", async () => {
    const m = muestra();
    Object.assign(m.tablas.transcripciones[1], { estado: "pendiente", procesado_en: "2026-09-05T01:00:00Z" });
    await importarCockpit(db, m, actorId, "transcribir");
    const [pendiente] = await db.select().from(transcripciones).where(eq(transcripciones.externalId, "v2"));
    expect(pendiente.procesadaEn).toBeNull(); // era la hora en que se tomó
    m.tablas.tandas[0].titulo = "renombrada";
    m.tablas.transcripciones[0].script = "otro texto";
    Object.assign(m.tablas.transcripciones[1], { estado: "listo", script: "llegó", procesado_en: "2026-09-09T00:00:00Z" });

    const r = await importarCockpit(db, m, actorId, "transcribir");
    expect(r.tablas.tandas).toMatchObject({ nuevas: 0, actualizadas: 1 });
    expect(r.tablas.transcripciones).toMatchObject({ nuevas: 0, actualizadas: 1, yaTrasladadas: 1 });
    const filas = await db.select().from(transcripciones);
    expect(filas.map((f) => f.guion).sort()).toEqual(["llegó", "texto"]);
    expect((await db.select().from(tandas))[0].titulo).toBe("renombrada");
    expect((await importarCockpit(db, m, actorId, "transcribir")).tablas.transcripciones.actualizadas).toBe(0);
  });

  it("un guion que el cockpit dejó en otro idioma no entra como si ya estuviera en español", async () => {
    const m = muestra();
    const casos = [
      { origen: "motor", idioma: "pt", script: "O que ela faz para vender" },
      { origen: "motor", idioma: "es", script: "Lo que ella hace" },
      { origen: "manual", idioma: "en", script: "This is the worst way to start a meeting" },
      { origen: "manual", idioma: "en", script: "Esta es la peor manera de empezar una reunión" },
    ];
    m.tablas.transcripciones = casos.map((c, i) => ({
      ...m.tablas.transcripciones[0], ...c, id: `f4000000-0000-4000-8000-00000000001${i}`, external_id: `v1${i}`,
    }));
    await importarCockpit(db, m, actorId, "transcribir");
    const filas = await db.select().from(transcripciones).orderBy(transcripciones.externalId);
    expect(filas.map((f) => f.sinTraducir)).toEqual([true, false, true, false]);
  });

  it("no deshace si el CRM ya trabajó sobre lo trasladado", async () => {
    await importarCockpit(db, muestra(), actorId, "transcribir");
    const [t] = await db.select().from(tandas);
    const [nacida] = await db
      .insert(transcripciones)
      .values({ red: "tiktok", externalId: "nuevo", url: "u", estado: "pendiente", origen: "manual", tandaId: t.id })
      .returning();
    expect((await deshacerCockpit(db, actorId, "transcribir")).estado).toBe("negado");

    await db.delete(transcripciones).where(eq(transcripciones.id, nacida.id));
    await db
      .update(transcripciones)
      .set({ procesadaEn: new Date(Date.now() + 60_000) })
      .where(eq(transcripciones.externalId, "v2"));
    expect((await deshacerCockpit(db, actorId, "transcribir")).estado).toBe("negado");
    expect(await conteos()).toMatchObject({ tandas: 1, transcripciones: 2, grabados: 1 });
  });

  it("el bloque colecciones escribe y quita solo lo suyo, y reutiliza al creador que en el CRM tiene un slug corto", async () => {
    await importarCockpit(db, muestra(), actorId, "transcribir");
    // Trabajo del CRM en el otro bloque: no debe frenar la reversa de este.
    await db.update(transcripciones).set({ procesadaEn: new Date(Date.now() + 60_000) }).where(eq(transcripciones.externalId, "v2"));
    const [majo] = await db.insert(creadores).values({ nombre: "Maria Jose Sanchez", slug: "majo" }).returning();
    const antes = await conteos();

    const r = await importarCockpit(db, muestra(), actorId, "colecciones");
    expect(r.creadoresReutilizados).toBe(1);
    expect(await conteos()).toEqual({ ...antes, creadores: 2, guiones: 1, colecciones: 1, coleccionesVideos: 2, videos: 1 });
    expect((await db.select().from(guionesLimpios))[0].creadorId).toBe(majo.id);

    // Renombrado en el CRM entre dos corridas: sigue siendo el mismo, no nace otro.
    await db.update(creadores).set({ nombre: "Majo" }).where(eq(creadores.id, majo.id));
    await importarCockpit(db, muestra(), actorId, "colecciones");
    expect((await conteos()).creadores).toBe(2);
    expect((await db.select().from(guionesLimpios))[0].creadorId).toBe(majo.id);

    expect((await deshacerCockpit(db, actorId, "colecciones")).estado).toBe("deshecho");
    expect(await conteos()).toEqual(antes);
  });

  it("al repetir colecciones llega lo nuevo del cockpit sin pisar ni revivir lo que se cambió en el CRM", async () => {
    const m = muestra();
    const C2 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2";
    m.tablas.colecciones.push({ ...m.tablas.colecciones[0], id: C2, nombre: "Otra" });
    await importarCockpit(db, m, actorId, "colecciones");
    const despues = new Date(Date.now() + 60_000);
    const [creador] = await db.select().from(creadores).limit(1);
    await db.update(colecciones).set({ nombre: "Del CRM", creadorId: creador.id, updatedAt: despues }).where(eq(colecciones.nombre, "Top"));
    await db.delete(coleccionesVideos).where(eq(coleccionesVideos.externalId, "v2")); // alguien lo quitó

    m.tablas.colecciones[0].nombre = "Del cockpit";
    m.tablas.colecciones[1].nombre = "Otra renombrada";
    Object.assign(m.tablas.guiones_limpios[0], { texto: "más limpio", actualizado_en: "2026-09-10T00:00:00Z" });
    m.tablas.videos_meta[0].views = 9;
    m.tablas.colecciones_videos.push({ ...m.tablas.colecciones_videos[0], external_id: "v3" });
    await importarCockpit(db, m, actorId, "colecciones");

    const filas = await db.select().from(colecciones).orderBy(colecciones.nombre);
    expect(filas.map((f) => [f.nombre, f.creadorId])).toEqual([["Del CRM", creador.id], ["Otra renombrada", null]]);
    expect((await db.select().from(coleccionesVideos)).map((v) => v.externalId).sort()).toEqual(["v1", "v3"]);
    expect((await db.select().from(guionesLimpios))[0].texto).toBe("más limpio");
    expect((await db.select().from(videosReferentes))[0].vistas).toBe(9);

    // Un archivo de extracción viejo no devuelve el guion a su versión anterior.
    await importarCockpit(db, muestra(), actorId, "colecciones");
    expect((await db.select().from(guionesLimpios))[0].texto).toBe("más limpio");
  });

  it("lo que ya nació en el CRM con el mismo nombre o el mismo video no tumba colecciones ni se borra al deshacer", async () => {
    await db.insert(colecciones).values({ nombre: "top" });
    await db.insert(guionesLimpios).values({ red: "instagram", externalId: "v1", texto: "del CRM", modelo: "m" });
    await db.insert(videosReferentes).values({ red: "instagram", externalId: "v1", fuente: "crm" });
    const r = await importarCockpit(db, muestra(), actorId, "colecciones");
    expect(r.tablas.colecciones).toMatchObject({ nuevas: 0, omitidas: 1 });
    expect(r.tablas.colecciones_videos).toMatchObject({ nuevas: 0, omitidas: 2 });
    expect((await deshacerCockpit(db, actorId, "colecciones")).estado).toBe("deshecho");
    expect(await conteos()).toMatchObject({ creadores: 0, colecciones: 1, guiones: 1, videos: 1 });
    expect((await db.select().from(guionesLimpios))[0].texto).toBe("del CRM");
  });

  it("no deshace colecciones si el CRM ya trabajó sobre ellas", async () => {
    await importarCockpit(db, muestra(), actorId, "colecciones");
    const negado = async () => (await deshacerCockpit(db, actorId, "colecciones")).estado === "negado";
    const [c] = await db.select().from(colecciones);
    const despues = new Date(Date.now() + 60_000);

    await db.insert(coleccionesVideos).values({ coleccionId: c.id, red: "tiktok", externalId: "nuevo", url: "u" });
    expect(await negado()).toBe(true);
    await db.delete(coleccionesVideos).where(eq(coleccionesVideos.externalId, "nuevo"));

    await db.update(colecciones).set({ updatedAt: despues });
    expect(await negado()).toBe(true);
    await db.update(colecciones).set({ updatedAt: c.updatedAt });

    const [creador] = await db.select().from(creadores).limit(1);
    const [propio] = await db.insert(guionesLimpios).values({ red: "tiktok", externalId: "x", texto: "t", modelo: "m", creadorId: creador.id }).returning();
    expect(await negado()).toBe(true);
    await db.delete(guionesLimpios).where(eq(guionesLimpios.id, propio.id));

    const [edicion] = await db.insert(changeLog).values({ tabla: "creadores", registroId: creador.id, campo: "programId", detectadoEn: despues }).returning();
    expect(await negado()).toBe(true);
    await db.delete(changeLog).where(eq(changeLog.id, edicion.id));

    // Lo que solo frena la llave foránea también se niega, en vez de lanzar un error.
    await db.insert(tematicas).values({ creadorId: creador.id, nombre: "t", criteriosRelevancia: "c" });
    let estado = "";
    await db.transaction(async (tx) => {
      estado = (await deshacerCockpit(tx as unknown as Db, actorId, "colecciones")).estado;
      throw new Error("revertir");
    }).catch(() => {});
    expect(estado).toBe("negado");
    expect(await conteos()).toMatchObject({ creadores: 2, guiones: 1, colecciones: 1, coleccionesVideos: 2, videos: 1 });
  });

  it("una red desconocida falla ruidosamente y no escribe nada", async () => {
    const m = muestra();
    m.tablas.referentes[0].plataforma = "myspace";
    await expect(db.transaction((tx) => importarCockpit(tx as unknown as Db, m, actorId))).rejects.toThrow(/Red desconocida/);
    expect((await conteos()).referentes).toBe(0);
  });

  it("slugDeCreador: sin acentos, minusculas, guiones", () => {
    expect(slugDeCreador("María José Sánchez")).toBe("maria-jose-sanchez");
    expect(slugDeCreador("  Nicolás  Martínez ")).toBe("nicolas-martinez");
  });
});

describe("extraccion (solo lectura)", () => {
  it("solo hace GET, pagina de a 1000 y acota los puentes a sus padres", async () => {
    const metodos: string[] = [];
    const pedidas: string[] = [];
    const falso = (async (url: string, init?: RequestInit) => {
      metodos.push(init?.method ?? "GET");
      pedidas.push(url);
      const tabla = url.split("/rest/v1/")[1].split("?")[0];
      const offset = Number(/offset=(\d+)/.exec(url)![1]);
      if (tabla === "transcripciones") {
        const n = offset === 0 ? 1000 : 3;
        return new Response(JSON.stringify(Array.from({ length: n }, (_, i) => ({ id: `${offset + i}` }))), { status: 200 });
      }
      if (tabla === "proyectos") return new Response(JSON.stringify([{ id: "p1" }]), { status: 200 });
      if (tabla === "referentes") return new Response(JSON.stringify([{ id: "r1" }]), { status: 200 });
      if (tabla === "referentes_proyectos") {
        return new Response(JSON.stringify([{ referente_id: "r1", proyecto_id: "p1" }, { referente_id: "ajeno", proyecto_id: "p1" }]), { status: 200 });
      }
      return new Response("[]", { status: 200 });
    }) as unknown as typeof fetch;
    const e = await extraerDelCockpit({ url: "https://x.test", llave: "k", fetch: falso }, { cliente: "c", instanceId: "i" });
    expect(new Set(metodos)).toEqual(new Set(["GET"]));
    expect(e.tablas.transcripciones).toHaveLength(1003);
    expect(e.tablas.referentes_proyectos).toHaveLength(1);
    expect(pedidas.find((u) => u.includes("/proyectos?"))).toContain("client_id=eq.c");
    expect(pedidas.find((u) => u.includes("/candidatos?"))).toContain("instance_id=eq.i");
    expect(pedidas.find((u) => u.includes("/outputs?"))).toContain("tipo=eq.guion_reel");

    pedidas.length = 0;
    await extraerDelCockpit({ url: "https://x.test", llave: "k", fetch: falso }, { cliente: "c", instanceId: "i", bloque: "transcribir" });
    expect(new Set(pedidas.map((u) => u.split("/rest/v1/")[1].split("?")[0]))).toEqual(new Set(["tandas", "transcripciones", "grabados"]));
  });
});

// Con la extraccion REAL (solo en la maquina de quien corrio `cockpit:extraer`; `.migracion/` no se sube).
describe.skipIf(!existsSync(".migracion/cockpit.json"))("con la extraccion real", () => {
  it("cuadra en conteos contra el cockpit, se repite sin duplicar y se deshace limpio", async () => {
    const real = JSON.parse(readFileSync(".migracion/cockpit.json", "utf8")) as ExtraccionCockpit;
    const reporte = await importarCockpit(db, real, actorId);
    const c = await conteos();
    const t = real.tablas;
    expect(c).toMatchObject({
      creadores: t.voces.length, tematicas: t.proyectos.length, referentes: t.referentes.length,
      referentesTematicas: t.referentes_proyectos.length, sugeridos: t.referentes_propuestos.length,
      sugeridosTematicas: t.referentes_propuestos_proyectos.length, candidatos: t.candidatos.length,
      calificaciones: t.calificados.length, descartes: t.descartes.length, tandas: t.tandas.length,
      transcripciones: t.transcripciones.length, guiones: t.guiones_limpios.length, colecciones: t.colecciones.length,
      coleccionesVideos: t.colecciones_videos.length, videos: t.videos_meta.length, grabados: t.grabados.length,
    });
    console.log("motivos del traslado real:", JSON.stringify(reporte.motivos));
    await importarCockpit(db, real, actorId);
    expect(await conteos()).toEqual(c);
    expect((await deshacerCockpit(db, actorId)).estado).toBe("deshecho");
    expect(Object.values(await conteos()).every((n) => n === 0)).toBe(true);
  }, 120_000);
});
