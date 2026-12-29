import { and, eq, inArray, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { creadores as moldeCreadores } from "@/lib/catalogo/creadores";
import {
  calificaciones,
  candidatos,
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
  videosGrabados,
  videosReferentes,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { esRedDeContenido } from "@/lib/media/redes";
import { HUELLA_DE_REUTILIZADOS, type Bloque, type ExtraccionCockpit, type FilaCockpit } from "./tipos";

/**
 * El traslado del cockpit al CRM (ticket 322, ADR 0111 punto 2b), entero o por bloques.
 *
 * - **Los bloques se pueden repetir:** lo que cambió en el cockpit se actualiza, salvo lo que el CRM
 *   ya trabajó, y lo que ya nació en el CRM se omite sin huella, así el deshacer no lo toca. Lo que
 *   se quita en el cockpit no se quita aquí: se cuenta en `motivos`. Las tablas que no son de un
 *   bloque solo insertan.
 * - **Cada video de una colección tiene huella** (`fila_id` es su colección, porque la fila no tiene
 *   id propio): sin ella, una segunda corrida devolvería los que alguien quitó en el CRM.
 * - **Los creadores salen del molde** (`lib/catalogo/creadores`, ADR 0029): las "voces" del
 *   cockpit son los creadores del CRM. Si ya hay un creador con ese slug o ese nombre se REUTILIZA (no se
 *   duplica). Su huella va aparte (`HUELLA_DE_REUTILIZADOS`): el deshacer no lo borra, y si lo
 *   renombran en el CRM la siguiente corrida lo reconoce. Sin programa: asignarlo
 *   es decision de Mani.
 * - **El resto entra por lotes con huella** (`traslado_cockpit`): una fila por fila trasladada
 *   con su id en el cockpit. La huella es el rastro de este traslado, el reconocedor del
 *   deshacer y lo que vuelve idempotente una segunda corrida. Es una excepcion nombrada al
 *   "todo por el molde": son ~40.000 filas de datos, no de catalogo, y un `change_log` por fila
 *   las ahogaria (el mismo criterio de `ingerirEntradas` y del importador de gestion).
 * - **Lo que el cockpit no tenia no se inventa:** `colecciones.creador_id` nace nulo, y
 *   `tandas.creada_por` no se traslada (sus usuarios no existen en el CRM).
 * - **Una red desconocida falla ruidosamente** (nada se adivina): la lista cerrada es la de
 *   `lib/media/redes.ts`.
 *
 * Corre DENTRO de la transaccion del llamador: el ensayo la deshace al final.
 *
 * Pasa de 600 líneas y es una sola responsabilidad: el mapa del cockpit al CRM. Los bloques comparten la
 * huella, los conteos y los creadores ya resueltos.
 */

export interface ConteoDeTabla {
  origen: number;
  nuevas: number;
  actualizadas: number;
  /** Trasladadas antes y sin reescribir: no cambiaron, o manda la fila del CRM. */
  yaTrasladadas: number;
  /** Filas del cockpit que no se trasladaron, con el motivo en `motivos`. */
  omitidas: number;
}
export interface ReporteCockpit {
  tablas: Record<string, ConteoDeTabla>;
  creadoresReutilizados: number;
  motivos: Record<string, number>;
}

const LOTE = 500;

type Fila = FilaCockpit;
type Refs = Map<string, Map<string, string>>;

const txt = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);
const txtObl = (v: unknown, que: string): string => {
  const t = txt(v);
  if (t === null) throw new Error(`El cockpit trae ${que} vacio.`);
  return t;
};
const num = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const ent = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const fecha = (v: unknown): Date | null => (typeof v === "string" ? new Date(v) : null);
const fechaObl = (v: unknown): Date => fecha(v) ?? new Date();

function red(v: unknown): string {
  if (!esRedDeContenido(v)) throw new Error(`Red desconocida en el cockpit: "${String(v)}".`);
  return v;
}

export function slugDeCreador(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

/** Cómo refrescar en una segunda corrida las filas que ya tienen huella. */
interface Refresco {
  id: PgColumn;
  /** Solo estas columnas se comparan y se reescriben; las que el CRM agregue no se tocan. */
  columnas: Record<string, PgColumn>;
  /** `trasladadaEn`: la última vez que el traslado escribió esa fila. */
  respeta?: (crm: Record<string, unknown>, cockpit: Record<string, unknown>, trasladadaEn: Date) => boolean;
  /** Lee `id` y `columnas` de esas filas. Cada tabla se nombra en su lectura (ADR 0026). */
  leer: (ids: string[]) => PromiseLike<Record<string, unknown>[]>;
  /** La tabla es única por video: lo que ya está en el CRM sin huella se omite. */
  videos?: () => PromiseLike<{ red: string; externalId: string }[]>;
}

const igual = (a: unknown, b: unknown): boolean =>
  a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;

/** El CRM manda si la fila ya está lista, o tiene un guion o un procesado que el cockpit no tiene. */
function elCrmManda(crm: Record<string, unknown>, cockpit: Record<string, unknown>): boolean {
  if (crm.estado === "listo") return true;
  if (crm.guion && !cockpit.guion) return true;
  const [aca, alla] = [crm.procesadaEn as Date | null, cockpit.procesadaEn as Date | null];
  return aca !== null && (alla === null || aca > alla);
}

/** El CRM manda si la fila se tocó en el CRM después del traslado, o si la extracción es más vieja que lo que ya hay. */
const tocadaEnElCrm = (columna: string) => (crm: Record<string, unknown>, cockpit: Record<string, unknown>, trasladadaEn: Date) =>
  (crm[columna] as Date) > trasladadaEn || (crm[columna] as Date) > (cockpit[columna] as Date);

/**
 * Un guion `listo` que no está en español. El cockpit no traduce lo que pide el motor, así que ahí su `idioma`
 * es el del texto. En lo manual `idioma` es el del video, y unas traducciones fallaron sin aviso: esas
 * quedaron en su idioma (casi todas en inglés) y solo se reconocen por el texto.
 */
function sinTraducir(x: Record<string, unknown>): boolean {
  if (x.estado !== "listo") return false;
  if (x.origen !== "manual") return txt(x.idioma) !== null && x.idioma !== "es";
  const cuantas = (parte: RegExp) => (txt(x.script) ?? "").match(parte)?.length ?? 0;
  return cuantas(/\b(the|and|you|is|are|that|of|this|it)\b|[^\p{Script=Latin}\P{L}]+/giu) > cuantas(/\b(que|de|la|el|los|una|es|en|y|para)\b/gi);
}

/** La huella de un video en una colección. `deshacer.ts` arma la misma en SQL. */
const refDeVideoDeColeccion = (coleccionDelCockpit: string, suRed: string, externalId: string) =>
  `${coleccionDelCockpit}:${suRed}:${externalId}`;

export async function importarCockpit(
  tx: Db,
  extraccion: ExtraccionCockpit,
  actorId: string,
  bloque?: Bloque,
): Promise<ReporteCockpit> {
  const t = extraccion.tablas;
  const reporte: ReporteCockpit = { tablas: {}, creadoresReutilizados: 0, motivos: {} };
  const refs: Refs = new Map();
  const trasladadaEn = new Map<string, Date>();
  for (const f of await tx.select().from(trasladoCockpit)) {
    trasladadaEn.set(`${f.tabla}:${f.filaId}`, f.createdAt);
    if (!refs.has(f.tabla)) refs.set(f.tabla, new Map());
    refs.get(f.tabla)!.set(f.refCockpit, f.filaId);
  }
  const conteo = (nombre: string, origen: number): ConteoDeTabla =>
    (reporte.tablas[nombre] ??= { origen, nuevas: 0, actualizadas: 0, yaTrasladadas: 0, omitidas: 0 });
  const anotar = (nombre: string, motivo: string) => {
    reporte.motivos[`${nombre}: ${motivo}`] = (reporte.motivos[`${nombre}: ${motivo}`] ?? 0) + 1;
  };
  const omitir = (nombre: string, motivo: string) => {
    conteo(nombre, 0).omitidas += 1;
    anotar(nombre, motivo);
  };

  /** Inserta por lotes las filas con id propio y deja su huella. Devuelve cockpitId -> crmId. */
  async function colocar(
    tabla: PgTable,
    nombre: string,
    origen: Fila[],
    armar: (f: Fila) => { ref: string; valores: Record<string, unknown> } | null,
    refresco?: Refresco,
  ): Promise<Map<string, string>> {
    const c = conteo(nombre, origen.length);
    c.origen = origen.length;
    const mapa = refs.get(nombre) ?? new Map<string, string>();
    refs.set(nombre, mapa);
    const enElCrm = new Set(((await refresco?.videos?.()) ?? []).map((v) => `${v.red}:${v.externalId}`));
    const nuevas: { ref: string; id: string; valores: Record<string, unknown> }[] = [];
    const conHuella: { id: string; valores: Record<string, unknown> }[] = [];
    for (const f of origen) {
      const a = armar(f);
      if (!a) continue;
      const id = mapa.get(a.ref);
      if (id) conHuella.push({ id, valores: a.valores });
      else if (enElCrm.has(`${a.valores.red}:${a.valores.externalId}`)) omitir(nombre, "el video ya está en el CRM");
      else nuevas.push({ ref: a.ref, id: crypto.randomUUID(), valores: a.valores });
    }
    if (refresco) await refrescar(tabla, nombre, conHuella, refresco);
    else c.yaTrasladadas += conHuella.length;
    for (let i = 0; i < nuevas.length; i += LOTE) {
      const lote = nuevas.slice(i, i + LOTE);
      await tx.insert(tabla as never).values(lote.map((x) => ({ id: x.id, ...x.valores })) as never);
      await tx
        .insert(trasladoCockpit)
        .values(lote.map((x) => ({ tabla: nombre, filaId: x.id, refCockpit: x.ref })));
      for (const x of lote) mapa.set(x.ref, x.id);
    }
    c.nuevas += nuevas.length;
    return mapa;
  }

  /** Reescribe por lotes solo lo que cambió, y renueva la fecha de su huella (la lee el deshacer). */
  async function refrescar(
    tabla: PgTable,
    nombre: string,
    filas: { id: string; valores: Record<string, unknown> }[],
    { id, columnas, respeta, leer }: Refresco,
  ) {
    const c = conteo(nombre, 0);
    const set = Object.fromEntries(
      Object.entries(columnas).map(([k, col]) => [k, sql`excluded.${sql.identifier(col.name)}`]),
    );
    for (let i = 0; i < filas.length; i += LOTE) {
      const lote = filas.slice(i, i + LOTE);
      const actuales = await leer(lote.map((x) => x.id));
      const porId = new Map(actuales.map((a) => [a.id, a]));
      const cambiadas = lote.filter((x) => {
        const crm = porId.get(x.id); // sin fila: se borró en el CRM y no se revive
        if (!crm || Object.keys(columnas).every((k) => igual(crm[k], x.valores[k]))) return false;
        if (!respeta?.(crm, x.valores, trasladadaEn.get(`${nombre}:${x.id}`)!)) return true;
        anotar(nombre, "cambió en el cockpit, se respeta la fila del CRM");
        return false;
      });
      c.actualizadas += cambiadas.length;
      c.yaTrasladadas += lote.length - cambiadas.length;
      if (cambiadas.length === 0) continue;
      await tx
        .insert(tabla as never)
        .values(cambiadas.map((x) => ({ id: x.id, ...x.valores })) as never)
        .onConflictDoUpdate({ target: id, set: set as never });
      await tx
        .update(trasladoCockpit)
        .set({ createdAt: sql`now()` })
        .where(and(eq(trasladoCockpit.tabla, nombre), inArray(trasladoCockpit.filaId, cambiadas.map((x) => x.id))));
    }
  }

  /** Puentes y filas sin id: cuelgan de un padre trasladado, que las arrastra al deshacer (cascade). */
  async function colgar(tabla: PgTable, nombre: string, origen: number, filas: Record<string, unknown>[]) {
    const c = conteo(nombre, origen);
    c.origen = origen;
    c.omitidas += origen - filas.length;
    for (let i = 0; i < filas.length; i += LOTE) {
      const lote = filas.slice(i, i + LOTE);
      const puestas = (await tx
        .insert(tabla as never)
        .values(lote as never)
        .onConflictDoNothing()
        .returning()) as unknown[];
      c.nuevas += puestas.length;
      c.yaTrasladadas += lote.length - puestas.length;
    }
  }

  // ── Bloque `transcribir`: tandas, transcripciones y lo grabado ───────────────────────────────
  // Las lecturas van con `for update`: nadie en el CRM cambia la fila entre leerla y reescribirla.
  async function transcribir() {
    const deTandas = { titulo: tandas.titulo };
    const deTranscripciones = {
      url: transcripciones.url,
      estado: transcripciones.estado,
      guion: transcripciones.guion,
      idioma: transcripciones.idioma,
      sinTraducir: transcripciones.sinTraducir,
      error: transcripciones.error,
      modo: transcripciones.modo,
      coberturaSeg: transcripciones.coberturaSeg,
      duracionSeg: transcripciones.duracionSeg,
      tandaId: transcripciones.tandaId,
      procesadaEn: transcripciones.procesadaEn,
    };
    const deGrabados = { url: videosGrabados.url, grabadoEn: videosGrabados.grabadoEn };
    const tandaPorId = await colocar(tandas, "tandas", t.tandas, (x) => ({
      ref: txtObl(x.id, "una tanda sin id"),
      valores: { titulo: txt(x.titulo), createdAt: fechaObl(x.creado_en) },
    }), {
      id: tandas.id,
      columnas: deTandas,
      leer: (ids) =>
        tx.select({ id: tandas.id, ...deTandas }).from(tandas).where(inArray(tandas.id, ids)).for("update"),
    });
    await colocar(transcripciones, "transcripciones", t.transcripciones, (x) => ({
      ref: txtObl(x.id, "una transcripcion sin id"),
      valores: {
        red: red(x.plataforma),
        externalId: txtObl(x.external_id, "una transcripcion sin external_id"),
        url: String(x.url ?? ""),
        estado: txtObl(x.estado, "una transcripcion sin estado"),
        guion: txt(x.script),
        idioma: txt(x.idioma),
        sinTraducir: sinTraducir(x),
        error: txt(x.error),
        origen: txtObl(x.origen, "una transcripcion sin origen"),
        modo: txt(x.modo),
        coberturaSeg: num(x.cobertura_seg),
        duracionSeg: num(x.duracion_seg),
        tandaId: typeof x.tanda_id === "string" ? (tandaPorId.get(x.tanda_id) ?? null) : null,
        createdAt: fechaObl(x.creado_en),
        // En una pendiente, `procesado_en` del cockpit es cuándo se tomó, no cuándo terminó.
        procesadaEn: x.estado === "pendiente" ? null : fecha(x.procesado_en),
      },
    }), {
      id: transcripciones.id,
      columnas: deTranscripciones,
      leer: (ids) =>
        tx
          .select({ id: transcripciones.id, ...deTranscripciones })
          .from(transcripciones)
          .where(inArray(transcripciones.id, ids))
          .for("update"),
      respeta: elCrmManda,
      videos: () => tx.select({ red: transcripciones.red, externalId: transcripciones.externalId }).from(transcripciones),
    });
    await colocar(videosGrabados, "videos_grabados", t.grabados, (x) => ({
      ref: txtObl(x.id, "un grabado sin id"),
      valores: {
        red: red(x.plataforma),
        externalId: txtObl(x.external_id, "un grabado sin external_id"),
        url: String(x.url ?? ""),
        grabadoEn: fechaObl(x.grabado_en),
      },
    }), {
      id: videosGrabados.id,
      columnas: deGrabados,
      leer: (ids) =>
        tx
          .select({ id: videosGrabados.id, ...deGrabados })
          .from(videosGrabados)
          .where(inArray(videosGrabados.id, ids))
          .for("update"),
      videos: () => tx.select({ red: videosGrabados.red, externalId: videosGrabados.externalId }).from(videosGrabados),
    });
  }

  // ── Creadores: las voces del cockpit, por el molde del catalogo ─────────────────────────────
  const creadorPorVoz = new Map<string, string>();
  const creadorPorNombre = new Map<string, string>();
  const creadorDeVoz = (vozId: unknown): string | null => (typeof vozId === "string" ? (creadorPorVoz.get(vozId) ?? null) : null);

  async function trasladarCreadores() {
    const huella = refs.get("creadores") ?? new Map<string, string>();
    const reutilizados = refs.get(HUELLA_DE_REUTILIZADOS) ?? new Map<string, string>();
    const c = conteo("creadores", t.voces.length);
    const enElCrm = await tx.select({ id: creadores.id, slug: creadores.slug, nombre: creadores.nombre }).from(creadores);
    for (const v of t.voces) {
      const vozId = txtObl(v.id, "una voz sin id");
      const nombre = txtObl(v.nombre, "una voz sin nombre");
      const slug = slugDeCreador(nombre);
      let id = huella.get(vozId) ?? reutilizados.get(vozId);
      if (id) {
        if (huella.has(vozId)) c.yaTrasladadas += 1;
        else reporte.creadoresReutilizados += 1;
        const suyo = enElCrm.find((x) => x.id === id);
        if (!suyo) continue; // se borró en el CRM y no se revive
        if (slugDeCreador(suyo.nombre) !== slug) anotar("creadores", "se llama distinto en el cockpit, se deja el nombre del CRM");
      } else {
        // El slug del CRM puede ser más corto que el nombre: por eso también se compara el nombre.
        const iguales = enElCrm.filter((x) => x.slug.toLowerCase() === slug || slugDeCreador(x.nombre) === slug);
        if (iguales.length > 1) throw new Error(`Hay ${iguales.length} creadores en el CRM que podrían ser la voz "${slug}".`);
        if (iguales.length === 1) {
          id = iguales[0].id;
          await tx.insert(trasladoCockpit).values({ tabla: HUELLA_DE_REUTILIZADOS, filaId: id, refCockpit: vozId });
          reporte.creadoresReutilizados += 1;
        } else {
          const nuevo = await moldeCreadores(tx).crear(actorId, { nombre, slug, cuentas: {}, programId: null });
          id = nuevo.id;
          await tx.insert(trasladoCockpit).values({ tabla: "creadores", filaId: id, refCockpit: vozId });
          enElCrm.push({ id, slug, nombre });
          c.nuevas += 1;
        }
      }
      creadorPorVoz.set(vozId, id);
      creadorPorNombre.set(nombre.toLowerCase(), id);
    }
  }

  // ── Bloque `colecciones`: guiones limpios, colecciones, sus videos y la ficha de cada video ──
  async function trasladarColecciones() {
    const deLimpios = {
      creadorId: guionesLimpios.creadorId,
      texto: guionesLimpios.texto,
      modelo: guionesLimpios.modelo,
      criteriosHash: guionesLimpios.criteriosHash,
      updatedAt: guionesLimpios.updatedAt,
    };
    await colocar(guionesLimpios, "guiones_limpios", t.guiones_limpios, (x) => ({
      ref: `${red(x.plataforma)}:${txtObl(x.external_id, "un guion limpio sin external_id")}`,
      valores: {
        red: red(x.plataforma),
        externalId: String(x.external_id),
        creadorId: creadorDeVoz(x.voz_id),
        texto: String(x.texto ?? ""),
        modelo: txtObl(x.modelo, "un guion limpio sin modelo"),
        criteriosHash: txt(x.criterios_hash),
        updatedAt: fechaObl(x.actualizado_en),
      },
    }), {
      id: guionesLimpios.id,
      columnas: deLimpios,
      leer: (ids) =>
        tx
          .select({ id: guionesLimpios.id, ...deLimpios })
          .from(guionesLimpios)
          .where(inArray(guionesLimpios.id, ids))
          .for("update"),
      respeta: tocadaEnElCrm("updatedAt"),
      videos: () => tx.select({ red: guionesLimpios.red, externalId: guionesLimpios.externalId }).from(guionesLimpios),
    });

    // El nombre es único en el CRM sin distinguir mayúsculas; en el cockpit, sí las distingue.
    const deColecciones = { nombre: colecciones.nombre, updatedAt: colecciones.updatedAt };
    const enElCrm = await tx.select({ id: colecciones.id, nombre: colecciones.nombre }).from(colecciones);
    const nombrePorId = new Map(enElCrm.map((x) => [x.id, x.nombre]));
    const duenaDelNombre = new Map(enElCrm.map((x) => [x.nombre.toLowerCase(), x.id]));
    const coleccionPorId = await colocar(colecciones, "colecciones", t.colecciones, (x) => {
      const ref = txtObl(x.id, "una coleccion sin id");
      const suya = refs.get("colecciones")?.get(ref);
      let nombre = txtObl(x.nombre, "una coleccion sin nombre");
      const duena = duenaDelNombre.get(nombre.toLowerCase());
      if (duena && duena !== suya) {
        if (!suya) {
          if (!nombrePorId.has(duena)) omitir("colecciones", "otra del cockpit se llama igual, salvo mayúsculas");
          else if (trasladadaEn.has(`colecciones:${duena}`)) omitir("colecciones", "otra colección trasladada tiene ese nombre, repite la corrida");
          else omitir("colecciones", "ya hay una con ese nombre en el CRM");
          return null;
        }
        anotar("colecciones", "su nombre nuevo ya está ocupado en el CRM, conserva el anterior");
        nombre = nombrePorId.get(suya) ?? nombre;
      }
      duenaDelNombre.set(nombre.toLowerCase(), suya ?? ref);
      return { ref, valores: { nombre, createdAt: fechaObl(x.creado_en), updatedAt: fechaObl(x.actualizado_en) } };
    }, {
      id: colecciones.id,
      columnas: deColecciones,
      leer: (ids) =>
        tx
          .select({ id: colecciones.id, ...deColecciones })
          .from(colecciones)
          .where(inArray(colecciones.id, ids))
          .for("update"),
      respeta: tocadaEnElCrm("updatedAt"),
    });
    anotarAusentes("colecciones", t.colecciones.map((x) => String(x.id)));
    await trasladarVideosDeColeccion(coleccionPorId);

    const deFichas = {
      titulo: videosReferentes.titulo,
      referente: videosReferentes.referente,
      miniaturaUrl: videosReferentes.miniaturaUrl,
      vistas: videosReferentes.vistas,
      meGusta: videosReferentes.meGusta,
      seguidores: videosReferentes.seguidores,
      duracionSeg: videosReferentes.duracionSeg,
      fuente: videosReferentes.fuente,
      traidoEn: videosReferentes.traidoEn,
    };
    await colocar(videosReferentes, "videos_referentes", t.videos_meta, (x) => ({
      ref: `${red(x.plataforma)}:${txtObl(x.external_id, "un video sin external_id")}`,
      valores: {
        red: red(x.plataforma),
        externalId: String(x.external_id),
        titulo: txt(x.titulo),
        referente: txt(x.referente),
        miniaturaUrl: txt(x.thumbnail_url),
        vistas: ent(x.views),
        meGusta: ent(x.likes),
        seguidores: ent(x.seguidores),
        duracionSeg: num(x.duracion_seg),
        fuente: txtObl(x.fuente, "un video sin fuente"),
        traidoEn: fechaObl(x.traido_en),
      },
    }), {
      id: videosReferentes.id,
      columnas: deFichas,
      leer: (ids) =>
        tx
          .select({ id: videosReferentes.id, ...deFichas })
          .from(videosReferentes)
          .where(inArray(videosReferentes.id, ids))
          .for("update"),
      respeta: tocadaEnElCrm("traidoEn"),
      videos: () => tx.select({ red: videosReferentes.red, externalId: videosReferentes.externalId }).from(videosReferentes),
    });
  }

  async function trasladarVideosDeColeccion(coleccionPorId: Map<string, string>) {
    const nombre = "colecciones_videos";
    const c = conteo(nombre, t.colecciones_videos.length);
    const huella = refs.get(nombre) ?? new Map<string, string>();
    refs.set(nombre, huella);
    const vivas = new Set((await tx.select({ id: colecciones.id }).from(colecciones)).map((x) => x.id));
    const refDe = (x: Fila) => refDeVideoDeColeccion(String(x.coleccion_id), red(x.plataforma), txtObl(x.external_id, "un video sin external_id"));
    const nuevos: { ref: string; valores: typeof coleccionesVideos.$inferInsert }[] = [];
    for (const x of t.colecciones_videos) {
      const ref = refDe(x);
      const coleccionId = coleccionPorId.get(String(x.coleccion_id));
      if (huella.has(ref)) c.yaTrasladadas += 1;
      else if (!coleccionId || !vivas.has(coleccionId)) omitir(nombre, "su colección no está trasladada en el CRM");
      else {
        nuevos.push({
          ref,
          valores: {
            coleccionId,
            red: red(x.plataforma),
            externalId: String(x.external_id),
            url: String(x.url ?? ""),
            agregadoEn: fechaObl(x.agregado_en),
          },
        });
      }
    }
    for (let i = 0; i < nuevos.length; i += LOTE) {
      const lote = nuevos.slice(i, i + LOTE);
      const puestos = await tx.insert(coleccionesVideos).values(lote.map((x) => x.valores)).onConflictDoNothing().returning();
      const clave = (v: { coleccionId: string; red: string; externalId: string }) => `${v.coleccionId}:${v.red}:${v.externalId}`;
      const entraron = new Set(puestos.map(clave));
      const conHuella = lote.filter((x) => entraron.has(clave(x.valores)));
      for (let n = conHuella.length; n < lote.length; n++) omitir(nombre, "alguien ya lo había agregado en el CRM");
      c.nuevas += conHuella.length;
      if (conHuella.length === 0) continue;
      await tx.insert(trasladoCockpit).values(conHuella.map((x) => ({ tabla: nombre, filaId: x.valores.coleccionId, refCockpit: x.ref })));
    }
    anotarAusentes(nombre, t.colecciones_videos.map(refDe));
  }

  /** Lo que se trasladó antes y ya no viene del cockpit: se deja en el CRM y se cuenta. */
  function anotarAusentes(nombre: string, enElCockpit: string[]) {
    const vienen = new Set(enElCockpit);
    for (const ref of refs.get(nombre)?.keys() ?? []) if (!vienen.has(ref)) anotar(nombre, "ya no está en el cockpit, se deja en el CRM");
  }

  /** Cada fila del origen queda contada una sola vez; si no, no se escribe nada. */
  function cuadrar(): ReporteCockpit {
    for (const [nombre, c] of Object.entries(reporte.tablas)) {
      // Un creador que ya existía en el CRM no es nuevo, ni trasladado, ni omitido.
      const reutilizadas = nombre === "creadores" ? reporte.creadoresReutilizados : 0;
      if (c.nuevas + c.actualizadas + c.yaTrasladadas + c.omitidas + reutilizadas !== c.origen) {
        throw new Error(`Los conteos de ${nombre} no cuadran con el origen.`);
      }
    }
    return reporte;
  }

  if (bloque === "transcribir") {
    await transcribir();
    return cuadrar();
  }
  if (bloque === "colecciones") {
    await trasladarCreadores();
    await trasladarColecciones();
    return cuadrar();
  }

  // ── 1. Creadores ────────────────────────────────────────────────────────────────────────────
  await trasladarCreadores();

  // ── 2. Tematicas (los "proyectos") ──────────────────────────────────────────────────────────
  const tematicaPorProyecto = await colocar(tematicas, "tematicas", t.proyectos, (p) => {
    const creadorId = creadorDeVoz(p.voz_id);
    if (!creadorId) {
      omitir("tematicas", "su voz no existe");
      return null;
    }
    return {
      ref: txtObl(p.id, "un proyecto sin id"),
      valores: {
        creadorId,
        nombre: txtObl(p.nombre, "un proyecto sin nombre"),
        descripcion: txt(p.descripcion),
        criteriosRelevancia: String(p.criterios_relevancia ?? ""),
        criteriosAprendidos: txt(p.criterios_aprendidos),
        advertenciaCriterios: txt(p.advertencia_criterios),
        redes: ((p.plataformas as unknown[]) ?? []).map(red),
        metaEntrega: ent(p.n),
        activo: Boolean(p.activo),
        updatedAt: fechaObl(p.actualizado_en),
      },
    };
  });
  const tematicaDe = (id: unknown): string | null => (typeof id === "string" ? (tematicaPorProyecto.get(id) ?? null) : null);
  const tematicaPorClave = new Map<string, string | null>();
  for (const p of t.proyectos) {
    const id = tematicaDe(p.id);
    const creadorId = creadorDeVoz(p.voz_id);
    if (!id || !creadorId) continue;
    tematicaPorClave.set(`${creadorId}|${String(p.nombre).toLowerCase()}`, id);
    const solo = String(p.nombre).toLowerCase();
    tematicaPorClave.set(solo, tematicaPorClave.has(solo) ? null : id); // nulo = ambiguo
  }

  // ── 3. Referentes y su puente a las tematicas ───────────────────────────────────────────────
  const referentePorId = await colocar(referentes, "referentes", t.referentes, (r) => ({
    ref: txtObl(r.id, "un referente sin id"),
    valores: {
      handle: txtObl(r.handle, "un referente sin handle"),
      red: red(r.plataforma),
      notas: txt(r.notas),
      activo: Boolean(r.activo),
      updatedAt: fechaObl(r.actualizado_en),
    },
  }));
  const puente: Record<string, unknown>[] = [];
  for (const x of t.referentes_proyectos) {
    const referenteId = referentePorId.get(String(x.referente_id));
    const tematicaId = tematicaDe(x.proyecto_id);
    if (referenteId && tematicaId) puente.push({ referenteId, tematicaId });
  }
  await colgar(referentesTematicas, "referentes_tematicas", t.referentes_proyectos.length, puente);

  const sugeridoPorId = await colocar(referentesSugeridos, "referentes_sugeridos", t.referentes_propuestos, (r) => ({
    ref: txtObl(r.id, "un referente propuesto sin id"),
    valores: {
      handle: txtObl(r.handle, "un referente propuesto sin handle"),
      red: r.plataforma == null ? null : red(r.plataforma),
      afinidad: num(r.afinidad),
      razon: txt(r.razon),
      seguidores: ent(r.seguidores),
      bio: txt(r.bio),
      url: txt(r.url),
      semillas: txt(r.semillas),
      estado: txtObl(r.estado, "un referente propuesto sin estado"),
      createdAt: fechaObl(r.creado_en),
    },
  }));
  const puenteSugeridos: Record<string, unknown>[] = [];
  for (const x of t.referentes_propuestos_proyectos) {
    const sugeridoId = sugeridoPorId.get(String(x.propuesto_id));
    const tematicaId = tematicaDe(x.proyecto_id);
    if (sugeridoId && tematicaId) puenteSugeridos.push({ sugeridoId, tematicaId });
  }
  await colgar(
    referentesSugeridosTematicas,
    "referentes_sugeridos_tematicas",
    t.referentes_propuestos_proyectos.length,
    puenteSugeridos,
  );

  await transcribir();

  await trasladarColecciones();

  // ── 5. Candidatos, descartes y lo calificado ────────────────────────────────────────────────
  await colocar(candidatos, "candidatos", t.candidatos, (x) => ({
    ref: txtObl(x.id, "un candidato sin id"),
    valores: {
      creadorId: creadorDeVoz(x.voz_id),
      tematicaId: tematicaDe(x.proyecto_id),
      externalId: txt(x.external_id),
      titulo: txtObl(x.titulo, "un candidato sin titulo"),
      guion: txt(x.script),
      idioma: txt(x.idioma),
      miniaturaUrl: txt(x.thumbnail_url),
      referente: txt(x.referente),
      urlReferente: txt(x.url_referente),
      vistas: ent(x.views),
      meGusta: ent(x.likes),
      seguidores: ent(x.seguidores),
      engagement: num(x.engagement),
      heatScore: num(x.heat_score),
      prescoreMetrico: num(x.prescore_metrico),
      relevanciaScore: num(x.relevancia_score),
      relevanciaRazon: txt(x.relevancia_razon),
      viralPorTamano: Boolean(x.viral_por_tamano),
      calificacion: txt(x.calificacion),
      estado: txtObl(x.estado, "un candidato sin estado"),
      calificadoEn: fecha(x.fecha_calificacion),
      notasEquipo: txt(x.notas_equipo),
      huellaGuion: txt(x.huella_guion),
      duracionSeg: num(x.duracion_seg),
      coberturaSeg: num(x.cobertura_seg),
      origen: txtObl(x.origen, "un candidato sin origen"),
      fuenteTranscript: txt(x.fuente_transcript),
      publicadoEn: fecha(x.publicado_en),
      corridaExterna: txt(x.run_id),
      createdAt: fechaObl(x.creado_en),
    },
  }));
  await colocar(descartes, "descartes", t.descartes, (x) => ({
    ref: txtObl(x.id, "un descarte sin id"),
    valores: {
      tematicaId: tematicaDe(x.proyecto_id),
      externalId: txt(x.external_id),
      titulo: txtObl(x.titulo, "un descarte sin titulo"),
      guion: txt(x.script),
      referente: txt(x.referente),
      urlReferente: txt(x.url_referente),
      relevanciaScore: num(x.relevancia_score),
      relevanciaRazon: txt(x.relevancia_razon),
      miniaturaUrl: txt(x.thumbnail_url),
      veredicto: txt(x.veredicto),
      origen: txtObl(x.origen, "un descarte sin origen"),
      createdAt: fechaObl(x.creado_en),
    },
  }));
  await colocar(calificaciones, "calificaciones", t.calificados, (o) => {
    const m = (o.metadata ?? {}) as Fila;
    const creadorId = typeof m.voz === "string" ? (creadorPorNombre.get(m.voz.toLowerCase()) ?? null) : null;
    const nombreTematica = typeof m.proyecto === "string" ? m.proyecto.toLowerCase() : null;
    const tematicaId = nombreTematica
      ? ((creadorId && tematicaPorClave.get(`${creadorId}|${nombreTematica}`)) || tematicaPorClave.get(nombreTematica) || null)
      : null;
    if (!tematicaId) contarSinTematica();
    return {
      ref: txtObl(o.id, "una calificacion sin id"),
      valores: {
        creadorId,
        tematicaId,
        externalId: txt(o.external_id),
        titulo: txtObl(o.titulo, "una calificacion sin titulo"),
        guion: String(o.contenido_o_link ?? ""),
        resultado: txtObl(o.estado, "una calificacion sin estado"),
        calificacion: txt(m.calificacion),
        referente: txt(m.referente),
        urlReferente: txt(m.url_referente),
        idioma: txt(m.idioma),
        vistas: ent(m.views),
        meGusta: ent(m.likes),
        seguidores: ent(m.seguidores),
        engagement: num(m.engagement),
        heatScore: num(m.heat_score),
        relevanciaScore: num(m.relevancia_score),
        relevanciaRazon: txt(m.relevancia_razon),
        viralPorTamano: typeof m.viral_por_tamano === "boolean" ? m.viral_por_tamano : null,
        notasEquipo: txt(m.notas_equipo),
        calificadaEn: fecha(o.calificado_en),
        createdAt: fechaObl(o.creado_en),
      },
    };
  });

  /** Una calificacion sin tematica se traslada igual (lo calificado es historia), pero se cuenta aparte. */
  function contarSinTematica() {
    reporte.motivos["calificaciones: sin tematica resuelta (se traslada con tematica nula)"] =
      (reporte.motivos["calificaciones: sin tematica resuelta (se traslada con tematica nula)"] ?? 0) + 1;
  }

  return cuadrar();
}
