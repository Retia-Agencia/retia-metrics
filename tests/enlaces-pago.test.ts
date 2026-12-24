import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { changeLog, enlacesPago, plataformasPago, programs, skus, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { ErrorDeApp } from "@/lib/errors";
import {
  asignarSkuDeEnlacePago,
  crearEnlacePago,
  desactivarEnlacePago,
  esquemaEnlacePago,
  reemplazarEnlacePago,
} from "@/lib/catalogo/enlaces-pago";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * Ticket 022 — enlaces de pago como links (ADR 0017, ADR 0012).
 *
 * Un enlace de pago tiene monto + moneda (nunca se convierte en silencio), url
 * https://, y las mismas dos marcas que un recurso: `vigente` (version de hoy con
 * historial) y `activo` (borrado suave del molde). La operacion `reemplazar` crea
 * la fila nueva vigente y baja la anterior sin borrarla.
 */

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let gerenteId: string;
let programaA: string;
let plataformaPaypal: string;

/** El actor gerente (id + rol). Los enlaces de pago ahora reciben `{ id, rol }`. */
let actorGerente: { id: string; rol: "gerente" };

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
});

beforeEach(async () => {
  await vaciar();

  gerenteId = crypto.randomUUID();

  const [u] = await db
    .insert(users)
    .values({ email: "gerente@retiagrowth.com", rol: "gerente", nombre: "Gerencia" })
    .returning();
  gerenteId = u.id;
  actorGerente = { id: gerenteId, rol: "gerente" };

  const [a] = await db
    .insert(programs)
    .values({ ...PROGRAMA_DE_PRUEBA, slug: "programa-a", nombre: "Programa A" })
    .returning();
  programaA = a.id;

  const [p] = await db.insert(plataformasPago).values({ nombre: "PayPal Test 022" }).returning();
  plataformaPaypal = p.id;
});

afterAll(async () => {
  await cerrar();
});

async function logDe(registroId: string) {
  return db.select().from(changeLog).where(eq(changeLog.registroId, registroId));
}

const enlaceValido = (over: Partial<Record<string, unknown>> = {}) => ({
  programId: programaA,
  plataformaId: plataformaPaypal,
  nombre: "Pago completo",
  monto: "797.00",
  moneda: "USD" as const,
  url: "https://paypal.com/checkout/797",
  ...over,
});

// ─────────────────────────────────────────────────────────── esquema

describe("esquema de enlace de pago", () => {
  it("acepta un enlace valido con https y monto de dos decimales", () => {
    const datos = esquemaEnlacePago.parse(enlaceValido());
    expect(datos.nombre).toBe("Pago completo");
    expect(datos.monto).toBe("797.00");
    expect(datos.moneda).toBe("USD");
  });

  it("recorta el nombre y exige entre 1 y 80 caracteres", () => {
    expect(esquemaEnlacePago.parse(enlaceValido({ nombre: "  Pago parcial  " })).nombre).toBe("Pago parcial");
    expect(esquemaEnlacePago.safeParse(enlaceValido({ nombre: "   " })).success).toBe(false);
    expect(esquemaEnlacePago.safeParse(enlaceValido({ nombre: "x".repeat(81) })).success).toBe(false);
  });

  it("rechaza una URL http://", () => {
    expect(esquemaEnlacePago.safeParse(enlaceValido({ url: "http://paypal.com/x" })).success).toBe(
      false,
    );
  });

  it("rechaza un monto con mas de dos decimales", () => {
    expect(esquemaEnlacePago.safeParse(enlaceValido({ monto: "10.999" })).success).toBe(false);
  });

  it("rechaza un monto de cero o negativo", () => {
    expect(esquemaEnlacePago.safeParse(enlaceValido({ monto: "0" })).success).toBe(false);
    expect(esquemaEnlacePago.safeParse(enlaceValido({ monto: "-5" })).success).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────── crear

describe("crear enlace de pago", () => {
  it("crea un enlace vigente y lo deja en change_log", async () => {
    const creado = await crearEnlacePago(db, actorGerente, enlaceValido());
    expect(creado.vigente).toBe(true);
    expect(creado.activo).toBe(true);
    expect(String(creado.monto)).toBe("797.00");

    const log = await logDe(creado.id);
    expect(log.length).toBeGreaterThan(0);
    expect(log.every((l) => l.origen === "app")).toBe(true);
    expect(log[0].tabla).toBe("enlaces_pago");
  });

  it("una URL http:// al crear es un 400", async () => {
    const error = await crearEnlacePago(db, actorGerente, enlaceValido({ url: "http://x.com/y" })).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(400);
  });

  it("un closer sin membresia recibe 403", async () => {
    const [closer] = await db.insert(users).values({ email: "closer-sin-programa@retiagrowth.com", rol: "closer", closerId: "Sin programa" }).returning();
    const error = await crearEnlacePago(db, { id: closer.id, rol: "closer" }, enlaceValido()).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(403);
    expect(await db.select().from(enlacesPago)).toHaveLength(0);
  });
});

// ─────────────────────────────────────────────────────────── reemplazar

describe("reemplazar enlace de pago", () => {
  it("reemplazar deja UNA sola version vigente y encadena el historial", async () => {
    const v1 = await crearEnlacePago(db, actorGerente, enlaceValido());
    const v2 = await reemplazarEnlacePago(db, actorGerente, v1.id, "https://paypal.com/checkout/v2");
    const v3 = await reemplazarEnlacePago(db, actorGerente, v2.id, "https://paypal.com/checkout/v3");

    const vigentes = await db
      .select()
      .from(enlacesPago)
      .where(and(eq(enlacesPago.programId, programaA), eq(enlacesPago.vigente, true)));
    expect(vigentes.length).toBe(1);
    expect(vigentes[0].id).toBe(v3.id);

    expect(v3.reemplazaA).toBe(v2.id);
    expect(v2.reemplazaA).toBe(v1.id);

    const todas = await db
      .select()
      .from(enlacesPago)
      .where(eq(enlacesPago.programId, programaA));
    expect(todas.length).toBe(3);
    expect(todas.find((r) => r.id === v1.id)!.vigente).toBe(false);
  });

  // Falla si un cambio desde una pestaña vieja responde «listo» sin tocar el enlace que cobra: retirar el ya reemplazado (el
  // nuevo sigue vivo), reemplazarlo otra vez (`enlaces_pago` no tiene indice unico y quedarian dos) o reemplazar uno retirado
  // (la copia nace inactiva).
  it("un enlace ya reemplazado o retirado no se cambia: 409 y el vigente queda igual", async () => {
    const v1 = await crearEnlacePago(db, actorGerente, enlaceValido());
    const v2 = await reemplazarEnlacePago(db, actorGerente, v1.id, "https://paypal.com/checkout/v2");
    const cambios = (id: string) => [
      () => reemplazarEnlacePago(db, actorGerente, id, "https://paypal.com/checkout/v3"),
      () => desactivarEnlacePago(db, actorGerente, id),
      () => asignarSkuDeEnlacePago(db, actorGerente, id, null),
    ];
    for (const cambiar of cambios(v1.id)) await expect(cambiar()).rejects.toMatchObject({ status: 409 });
    expect(await db.select().from(enlacesPago).where(eq(enlacesPago.vigente, true))).toMatchObject([{ id: v2.id, activo: true }]);

    await desactivarEnlacePago(db, actorGerente, v2.id);
    for (const cambiar of cambios(v2.id)) await expect(cambiar()).rejects.toMatchObject({ status: 409 });
    expect(await db.select().from(enlacesPago)).toHaveLength(2);
  });

  it("una URL http:// al reemplazar es un 400", async () => {
    const v1 = await crearEnlacePago(db, actorGerente, enlaceValido());
    const error = await reemplazarEnlacePago(db, actorGerente, v1.id, "http://x.com/y").catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(400);
  });

  it("reemplazar un id inexistente es un 404", async () => {
    const error = await reemplazarEnlacePago(
      db,
      actorGerente,
      crypto.randomUUID(),
      "https://x.com/y",
    ).catch((e) => e);
    expect(error).toBeInstanceOf(ErrorDeApp);
    expect((error as ErrorDeApp).status).toBe(404);
  });
});

// ─────────────────────────────────────────────────────────── oferta de Hotmart

describe("una oferta de Hotmart lleva a un solo SKU", () => {
  // Falla si dos enlaces vivos con el mismo `off=` pueden quedar con distinto SKU (la compra iría a cualquiera), si el que se
  // reemplaza cuenta contra su propia copia, o si no queda camino para cambiar el SKU de dos que comparten oferta.
  it("crear, reemplazar y asignar SKU rechazan la oferta ambigua, y retirar el otro enlace la resuelve", async () => {
    const [hotmart] = await db.select().from(plataformasPago).where(eq(plataformasPago.nombre, "Hotmart"));
    const [ciclo] = await insertarCiclosDePrueba(db, { programId: programaA, codigo: "C1" });
    const [virtual, presencial] = await db.insert(skus).values(["virtual", "presencial"].map((slug) => ({
      programId: programaA, cohortId: ciclo.id, nombre: slug, slug, codigo: `oferta_${slug}`, precioListaUsd: "100",
    }))).returning();
    const conOferta = (off: string, skuId: string | null, nombre = "Completo") =>
      ({ ...enlaceValido({ plataformaId: hotmart.id, nombre, url: `https://pay.hotmart.com/A?off=${off}` }), skuId });
    const ambigua = { status: 409, message: expect.stringContaining("retira «Completo»") };

    const primero = await crearEnlacePago(db, actorGerente, conOferta("aaa", virtual.id));
    for (const skuId of [presencial.id, null]) {
      await expect(crearEnlacePago(db, actorGerente, conOferta("aaa", skuId, "Otro"))).rejects.toMatchObject(ambigua);
    }
    const mismoSku = await crearEnlacePago(db, actorGerente, conOferta("aaa", virtual.id, "Con cupón"));
    await expect(asignarSkuDeEnlacePago(db, actorGerente, mismoSku.id, presencial.id)).rejects.toMatchObject(ambigua);
    const otraOferta = await crearEnlacePago(db, actorGerente, conOferta("bbb", presencial.id, "Presencial"));
    await expect(reemplazarEnlacePago(db, actorGerente, otraOferta.id, "https://pay.hotmart.com/B?off=aaa")).rejects.toMatchObject({ status: 409 });
    await reemplazarEnlacePago(db, actorGerente, otraOferta.id, "https://pay.hotmart.com/B?off=bbb&src=x");

    await desactivarEnlacePago(db, actorGerente, primero.id);
    expect((await asignarSkuDeEnlacePago(db, actorGerente, mismoSku.id, presencial.id)).skuId).toBe(presencial.id);
  });
});

// ─────────────────────────────────────────────────────────── desactivar

describe("desactivar enlace de pago (nunca DELETE)", () => {
  it("desactivar no borra la fila y queda en change_log", async () => {
    const creado = await crearEnlacePago(db, actorGerente, enlaceValido());
    await desactivarEnlacePago(db, actorGerente, creado.id);

    const [fila] = await db.select().from(enlacesPago).where(eq(enlacesPago.id, creado.id));
    expect(fila).toBeDefined();
    expect(fila.activo).toBe(false);

    const log = await logDe(creado.id);
    expect(log.some((l) => l.campo === "activo" && l.valorNuevo === "false")).toBe(true);
  });
});
