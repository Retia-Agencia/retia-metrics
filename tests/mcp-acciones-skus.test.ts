import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  abonos, changeLog, cohorts, dealLineas, deals, leads, miembrosPrograma, motivos, plataformasPago, plataformasPrograma,
  programs, reglasComision, skus, users,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { vigente } from "@/lib/queries/vigente";
import { abonoDePrueba } from "./helpers/catalogo-de-prueba";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let cohorteId: string;
let skuBaseId: string;
let skuExtraId: string;
let skuAjenoId: string;
let plataformaId: string;
let closerId: string;
let closerOtroProgramaId: string;
const tokens = {} as Record<"gerente" | "developer" | "closer" | "closerAjeno" | "closerOtroPrograma" | "paid", string>;

beforeAll(async () => {
  ({ db, cerrar, vaciar } = await crearBaseReutilizable());
  estado.db = db;
});
afterAll(async () => {
  estado.db = null;
  await cerrar();
});

beforeEach(async () => {
  await vaciar();
  const [programa, otro] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "skus-a", nombre: "SKUs A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "skus-b", nombre: "SKUs B" },
  ]).returning();
  programId = programa.id;
  otroProgramId = otro.id;
  const usuarios = await db.insert(users).values([
    { email: "gerente-skus@retia.test", nombre: "Gerente", rol: "gerente" },
    { email: "developer-skus@retia.test", nombre: "Developer", rol: "developer" },
    { email: "closer-skus@retia.test", nombre: "Closer dueño", rol: "closer", closerId: "closer-skus" },
    { email: "ajeno-skus@retia.test", nombre: "Closer ajeno", rol: "closer", closerId: "ajeno-skus" },
    { email: "otro-skus@retia.test", nombre: "Closer otro programa", rol: "closer", closerId: "otro-skus" },
    { email: "paid-skus@retia.test", nombre: "Paid", rol: "paid_trafficker" },
  ]).returning();
  const [gerente, developer, closer, ajeno, otroPrograma, paid] = usuarios;
  closerId = closer.id;
  closerOtroProgramaId = otroPrograma.id;
  await db.insert(miembrosPrograma).values([
    { userId: closer.id, programId },
    { userId: ajeno.id, programId },
    { userId: otroPrograma.id, programId: otroProgramId },
    { userId: paid.id, programId },
  ]);
  const emitir = async (usuario: { id: string }, nombre: string) =>
    (await emitirTokenPersonal(db, { userId: usuario.id, actorId: usuario.id, nombre, scope: "escritura" })).valor;
  tokens.gerente = await emitir(gerente, "Gerente");
  tokens.developer = await emitir(developer, "Developer");
  tokens.closer = await emitir(closer, "Closer");
  tokens.closerAjeno = await emitir(ajeno, "Ajeno");
  tokens.closerOtroPrograma = await emitir(otroPrograma, "Otro");
  tokens.paid = await emitir(paid, "Paid");

  cohorteId = (await insertarCiclosDePrueba(db, {
    programId, codigo: "C1", metaCupos: 10,
    fechaInicioVentas: "2026-01-01", fechaCierreVentas: "2026-12-31",
  }))[0].id;
  const otraCohorte = (await insertarCiclosDePrueba(db, {
    programId: otroProgramId, codigo: "C1", metaCupos: 10,
    fechaInicioVentas: "2026-01-01", fechaCierreVentas: "2026-12-31",
  }))[0].id;
  [skuBaseId, skuExtraId, skuAjenoId] = (await db.insert(skus).values([
    {
      programId, nombre: "Base", slug: "base", cohortId: cohorteId, codigo: "skus_a_base_c1", precioListaUsd: "797", cuentaComoCupo: true,
      fechaInicioVentas: "2026-01-01", fechaCierreVentas: "2026-12-31", metaCupos: 10,
    },
    { programId, nombre: "Extra", slug: "extra", cohortId: cohorteId, codigo: "skus_a_extra_c1", precioListaUsd: "100", cuentaComoCupo: false },
    { programId: otroProgramId, nombre: "Ajeno", slug: "ajeno", cohortId: otraCohorte, codigo: "skus_b_ajeno_c1", precioListaUsd: "500", cuentaComoCupo: true, pagaComision: false },
  ]).returning()).map((fila) => fila.id);
  plataformaId = (await db.insert(plataformasPago).values({ nombre: "Wompi skus" }).returning())[0].id;
  await db.insert(plataformasPrograma).values({ programId, plataformaId });
});

async function nuevoDeal(programa = programId, dueno = closerId) {
  const [lead] = await db.insert(leads).values({
    programId: programa, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA,
    emailNormalizado: `${crypto.randomUUID()}@retia.test`, nombre: "Lead de líneas",
  }).returning();
  return (await db.insert(deals).values({
    programId: programa, leadId: lead.id, ownerUserId: dueno, etapa: "agendado",
  }).returning())[0].id;
}

async function post(metodo: string, params: Record<string, unknown>, token: string) {
  const { POST } = await import("@/app/api/mcp/route");
  const respuesta = await POST(new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: metodo, params }),
  }));
  const bruto = await respuesta.text();
  const linea = bruto.startsWith("event:") ? bruto.split("\n").find((parte) => parte.startsWith("data: "))?.slice(6) ?? "{}" : bruto;
  return JSON.parse(linea) as Record<string, unknown>;
}
const contenido = (r: Record<string, unknown>) => (r.result as { structuredContent?: Record<string, unknown> } | undefined)?.structuredContent;
const texto = (r: Record<string, unknown>) => ((r.result as { content?: { text: string }[] } | undefined)?.content?.[0]?.text) ?? JSON.stringify(r);
type Fila = { se_puede_aplicar: boolean; razon: string | null; estado?: string };

async function preparar(accion: string, argumentos: Record<string, unknown>, token = tokens.gerente, programa = "skus-a") {
  return post("tools/call", { name: "preparar_accion", arguments: { programa, accion, argumentos } }, token);
}
async function confirmar(id: string, token = tokens.gerente) {
  return post("tools/call", { name: "confirmar_cambio", arguments: { id } }, token);
}
async function aplicar(accion: string, argumentos: Record<string, unknown>, token = tokens.gerente, programa = "skus-a") {
  const previa = contenido(await preparar(accion, argumentos, token, programa))!;
  expect((previa.filas as Fila[])[0]).toMatchObject({ se_puede_aplicar: true });
  return contenido(await confirmar(previa.id as string, token))!;
}
async function filaDePrevia(accion: string, argumentos: Record<string, unknown>, token = tokens.gerente, programa = "skus-a") {
  const previa = contenido(await preparar(accion, argumentos, token, programa))!;
  return (previa.filas as Fila[])[0];
}
async function lineasDe(dealId: string) {
  return db.select().from(dealLineas).where(eq(dealLineas.dealId, dealId));
}
async function cambiosDe(tabla: string, registroId: string) {
  return db.select().from(changeLog).where(and(eq(changeLog.tabla, tabla), eq(changeLog.registroId, registroId)));
}
const ACCIONES_DE_SKU = ["crear_sku", "editar_sku", "desactivar_sku", "reactivar_sku"];
const ACCIONES_DE_LINEA = ["asignar_sku", "editar_valor_linea", "quitar_linea", "anular_linea", "cambiar_sku"];

async function clavesDescubiertas(token: string) {
  const capacidades = contenido(await post("tools/call", { name: "capacidades", arguments: {} }, token))!;
  return (capacidades.acciones as { clave: string }[]).map((accion) => accion.clave);
}

describe("fijar_comision_de_closer", () => {
  const regla = () => ({ programa_id: programId, closer: "Closer dueño", desde_mes: "2026-01", porcentaje: 10, fijo_mensual: null, fijo_moneda: null });

  // Falla si un closer se cambia la comisión por el MCP, si la vista previa no dice cuánto cambia lo que gana ni que toca meses
  // cerrados, o si mirarla ya escribe la regla.
  it("solo administración; la vista previa muestra la comisión antes y después, y el sí la escribe con rastro", async () => {
    const argumentos = regla();
    expect(await clavesDescubiertas(tokens.closer)).not.toContain("fijar_comision_de_closer");
    expect(texto(await preparar("fijar_comision_de_closer", argumentos, tokens.closer))).toContain("No puedes usar esa acción");

    await abonoDePrueba(db, { dealId: await nuevoDeal(), programId, fecha: "2026-02-10", monto: "500", comprobanteUrl: "https://drive.google.com/abono" });
    const previa = contenido(await preparar("fijar_comision_de_closer", argumentos))!;
    const fila = (previa.filas as Fila[])[0];
    expect(fila).toMatchObject({ se_puede_aplicar: true, antes: { regla: null }, despues: { closer: "Closer dueño", desde_mes: "2026-01" } });
    expect(JSON.stringify(fila)).toContain("USD 50,00");
    expect(JSON.stringify(fila)).toContain("meses que ya cerraron");
    expect(await db.select().from(reglasComision)).toEqual([]);

    await confirmar(previa.id as string);
    const [guardada] = await db.select().from(reglasComision);
    expect(guardada).toMatchObject({ userId: closerId, vigenteDesde: "2026-01-01", porcentaje: "10.00" });
    expect((await cambiosDe("reglas_comision", guardada.id)).every((cambio) => cambio.origen === "mcp")).toBe(true);
    expect(await filaDePrevia("fijar_comision_de_closer", argumentos)).toMatchObject({ se_puede_aplicar: false });
  });
});

describe("acciones MCP de SKUs", () => {
  it.each(["gerente", "developer"] as const)("%s las descubre y edita un SKU con rastro en change_log", async (rol) => {
    expect(await clavesDescubiertas(tokens[rol])).toEqual(expect.arrayContaining(ACCIONES_DE_SKU));
    const previa = contenido(await preparar("editar_sku", { sku_id: skuBaseId, precio_lista_usd: "897", paga_comision: false }, tokens[rol]))!;
    expect((previa.filas as Fila[])[0]).toMatchObject({
      se_puede_aplicar: true,
      antes: expect.objectContaining({ precio_lista_usd: "797.00" }),
      despues: expect.objectContaining({ precio_lista_usd: "897.00", paga_comision: false }),
    });
    expect((await db.select().from(skus).where(eq(skus.id, skuBaseId)))[0].precioListaUsd).toBe("797.00");
    const confirmada = contenido(await confirmar(previa.id as string, tokens[rol]))!;
    expect((confirmada.filas as Fila[])[0].estado).toBe("aplicada");
    expect((await db.select().from(skus).where(eq(skus.id, skuBaseId)))[0].precioListaUsd).toBe("897.00");
    const rastro = await cambiosDe("skus", skuBaseId);
    expect(rastro.map((c) => c.campo)).toEqual(expect.arrayContaining(["precioListaUsd", "pagaComision"]));
    expect(rastro.every((c) => c.origen === "mcp")).toBe(true);
  });

  it.each(["closer", "paid"] as const)("%s no las descubre y una petición forjada se rechaza sin tocar la base", async (rol) => {
    const claves = await clavesDescubiertas(tokens[rol]);
    for (const clave of ACCIONES_DE_SKU) expect(claves).not.toContain(clave);
    const antes = await db.select().from(skus).orderBy(skus.codigo);
    const forjadas: [string, Record<string, unknown>][] = [
      ["crear_sku", { programa_id: programId, nombre: "Forjado", cohorte: 1, precio_lista_usd: "10" }],
      ["editar_sku", { sku_id: skuBaseId, precio_lista_usd: "1" }],
      ["desactivar_sku", { sku_id: skuBaseId }],
      ["reactivar_sku", { sku_id: skuBaseId }],
    ];
    for (const [accion, argumentos] of forjadas) {
      expect(texto(await preparar(accion, argumentos, tokens[rol]))).toContain("No puedes usar esa acción");
    }
    expect(await db.select().from(skus).orderBy(skus.codigo)).toEqual(antes);
  });

  it("desactiva y reactiva con rastro, y rechaza repetir el estado", async () => {
    await aplicar("desactivar_sku", { sku_id: skuExtraId });
    expect((await db.select().from(skus).where(eq(skus.id, skuExtraId)))[0].activo).toBe(false);
    expect(await filaDePrevia("desactivar_sku", { sku_id: skuExtraId })).toMatchObject({ se_puede_aplicar: false, razon: "Ese SKU ya está inactivo." });
    await aplicar("reactivar_sku", { sku_id: skuExtraId });
    expect((await db.select().from(skus).where(eq(skus.id, skuExtraId)))[0].activo).toBe(true);
    expect((await cambiosDe("skus", skuExtraId)).filter((c) => c.campo === "activo")).toHaveLength(2);
  });

  it("crea un SKU en una cohorte existente y deja el alta en change_log", async () => {
    await aplicar("crear_sku", { programa_id: programId, nombre: "Mentoría", cohorte: 1, precio_lista_usd: "300" });
    const [creado] = await db.select().from(skus).where(and(eq(skus.programId, programId), eq(skus.nombre, "Mentoría")));
    expect(creado).toMatchObject({ cohortId: cohorteId, precioListaUsd: "300.00", cuentaComoCupo: false });
    const rastro = await cambiosDe("skus", creado.id);
    expect(rastro.length).toBeGreaterThan(0);
    expect(rastro.every((c) => c.origen === "mcp")).toBe(true);
  });

  it("un SKU con cupo exige su ventana y, con ella, la cohorte nueva nace con el SKU", async () => {
    const base = { programa_id: programId, nombre: "Nueva", cohorte: 2, precio_lista_usd: "400", cuenta_como_cupo: true };
    expect(await filaDePrevia("crear_sku", base)).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("necesita su inicio de ventas") });
    expect(await db.select().from(cohorts).where(and(eq(cohorts.programId, programId), eq(cohorts.codigo, "C2")))).toHaveLength(0);
    await aplicar("crear_sku", { ...base, ventana: { inicio_ventas: "2027-02-01", cierre_ventas: "2027-03-01", meta_cupos: 50 } });
    expect(await db.select().from(cohorts).where(and(eq(cohorts.programId, programId), eq(cohorts.codigo, "C2")))).toHaveLength(1);
  });

  // Falla si el MCP vuelve a aceptar un día que no existe y deja que la base lo rechace con «Error interno.».
  it("un día que no existe en la ventana se rechaza con su campo en español, sin tocar la base", async () => {
    const base = { programa_id: programId, nombre: "Nueva", cohorte: 2, precio_lista_usd: "400", cuenta_como_cupo: true };
    const respuesta = await preparar("crear_sku", { ...base, ventana: { inicio_ventas: "2027-02-01", cierre_ventas: "2027-02-30", meta_cupos: 50 } });
    const resultado = respuesta.result as { isError: boolean; content: { text: string }[] };
    expect(resultado.isError).toBe(true);
    expect(resultado.content[0].text).toContain("día que exista");
  });

  // Falla si editar un SKU con los valores que ya tiene se ofrece como un cambio aplicable.
  it("editar_sku con lo que el SKU ya tiene dice que no cambia nada", async () => {
    expect(await filaDePrevia("editar_sku", { sku_id: skuBaseId, nombre: "Base" })).toMatchObject({
      se_puede_aplicar: false, razon: expect.stringContaining("no cambia nada"),
    });
  });

  it("el programa es frontera: un SKU o un programa de otro programa se rechaza", async () => {
    const antes = await db.select().from(skus).orderBy(skus.codigo);
    expect(await filaDePrevia("editar_sku", { sku_id: skuAjenoId, precio_lista_usd: "1" })).toMatchObject({
      se_puede_aplicar: false, razon: "No existe ese SKU en este programa.",
    });
    expect(await filaDePrevia("desactivar_sku", { sku_id: skuAjenoId })).toMatchObject({ se_puede_aplicar: false });
    expect(await filaDePrevia("crear_sku", { programa_id: otroProgramId, nombre: "Cruzado", cohorte: 1, precio_lista_usd: "10" }))
      .toMatchObject({ se_puede_aplicar: false, razon: "No existe ese programa." });
    expect(await db.select().from(skus).orderBy(skus.codigo)).toEqual(antes);
  });

  it("confirmar falla si el SKU cambió desde la vista previa", async () => {
    const previa = contenido(await preparar("editar_sku", { sku_id: skuBaseId, nombre: "Base 2" }))!;
    await db.update(skus).set({ precioListaUsd: "1.00" }).where(eq(skus.id, skuBaseId));
    const confirmada = contenido(await confirmar(previa.id as string))!;
    expect((confirmada.filas as { estado: string }[])[0].estado).toBe("rechazada");
    expect((await db.select().from(skus).where(eq(skus.id, skuBaseId)))[0].nombre).toBe("Base");
  });
});

describe("acciones MCP de líneas de un deal", () => {
  it("el closer dueño las descubre, asigna un SKU, edita su valor y la anula con rastro", async () => {
    expect(await clavesDescubiertas(tokens.closer)).toEqual(expect.arrayContaining(ACCIONES_DE_LINEA));
    const dealId = await nuevoDeal();
    await aplicar("asignar_sku", { deal_id: dealId, sku_id: skuExtraId }, tokens.closer);
    const [linea] = await lineasDe(dealId);
    expect(linea).toMatchObject({ skuId: skuExtraId, valorVendidoUsd: "100.00", asignadaPor: closerId });
    expect((await cambiosDe("deal_lineas", linea.id))[0].userId).toBe(closerId);

    await aplicar("editar_valor_linea", { deal_id: dealId, linea_id: linea.id, valor_vendido_usd: 80 }, tokens.closer);
    expect((await lineasDe(dealId))[0].valorVendidoUsd).toBe("80.00");

    // Falla si el párrafo de la cortesía se le lee a quien quita la línea de un deal que no lo es.
    expect(texto(await preparar("quitar_linea", { deal_id: dealId, linea_id: linea.id }, tokens.gerente))).not.toContain("cortesía");
    await db.update(deals).set({ cortesia: true }).where(eq(deals.id, dealId));
    expect(texto(await preparar("quitar_linea", { deal_id: dealId, linea_id: linea.id }, tokens.gerente))).toContain("Es una cortesía");
    await db.update(deals).set({ cortesia: false }).where(eq(deals.id, dealId));

    await aplicar("quitar_linea", { deal_id: dealId, linea_id: linea.id }, tokens.closer);
    expect((await lineasDe(dealId))[0].anuladaEn).not.toBeNull();
    expect((await cambiosDe("deal_lineas", linea.id)).map((c) => c.campo)).toEqual(expect.arrayContaining(["valorVendidoUsd", "anuladaEn"]));
  });

  it("gerente y developer también operan las líneas de cualquier deal", async () => {
    const dealId = await nuevoDeal();
    await aplicar("asignar_sku", { deal_id: dealId, sku_id: skuBaseId, valor_vendido_usd: 700 }, tokens.gerente);
    await aplicar("asignar_sku", { deal_id: dealId, sku_id: skuExtraId }, tokens.developer);
    expect(await lineasDe(dealId)).toHaveLength(2);
  });

  it("un closer ajeno al deal, uno de otro programa y un rol sin capacidad se rechazan y la base no se mueve", async () => {
    const dealId = await nuevoDeal();
    await aplicar("asignar_sku", { deal_id: dealId, sku_id: skuExtraId }, tokens.closer);
    const [linea] = await lineasDe(dealId);
    const pedidos: [string, Record<string, unknown>][] = [
      ["asignar_sku", { deal_id: dealId, sku_id: skuBaseId }],
      ["editar_valor_linea", { deal_id: dealId, linea_id: linea.id, valor_vendido_usd: 1 }],
      ["quitar_linea", { deal_id: dealId, linea_id: linea.id }],
      ["anular_linea", { deal_id: dealId, linea_id: linea.id }],
    ];
    const antes = await lineasDe(dealId);
    for (const [accion, argumentos] of pedidos) {
      expect(await filaDePrevia(accion, argumentos, tokens.closerAjeno)).toMatchObject({
        se_puede_aplicar: false, razon: "No existe el deal.",
      });
      expect(texto(await preparar(accion, argumentos, tokens.closerOtroPrograma))).not.toContain("se puede aplicar");
      expect(texto(await preparar(accion, argumentos, tokens.paid))).toContain("No puedes usar esa acción");
    }
    expect(await lineasDe(dealId)).toEqual(antes);
    // Confirmar una vista previa rechazada tampoco escribe.
    const rechazada = contenido(await preparar("quitar_linea", { deal_id: dealId, linea_id: linea.id }, tokens.closerAjeno))!;
    expect((contenido(await confirmar(rechazada.id as string, tokens.closerAjeno))!.filas as Fila[])[0].estado).toBe("rechazada");
    expect(await lineasDe(dealId)).toEqual(antes);
  });

  it("el programa es frontera: un deal de otro programa o un SKU de otro programa se rechaza", async () => {
    const dealAjeno = await nuevoDeal(otroProgramId, closerOtroProgramaId);
    expect(await filaDePrevia("asignar_sku", { deal_id: dealAjeno, sku_id: skuAjenoId }, tokens.gerente))
      .toMatchObject({ se_puede_aplicar: false, razon: "No existe el deal." });
    const dealId = await nuevoDeal();
    expect(await filaDePrevia("asignar_sku", { deal_id: dealId, sku_id: skuAjenoId }, tokens.closer))
      .toMatchObject({ se_puede_aplicar: false, razon: "El SKU no existe, está inactivo o pertenece a otro programa.", detalle: { resumen: "asignar el SKU elegido al deal al precio de lista" } });
    expect(await lineasDe(dealAjeno)).toHaveLength(0);
    expect(await lineasDe(dealId)).toHaveLength(0);
  });

  it("una línea anulada no se edita ni se quita", async () => {
    const dealId = await nuevoDeal();
    await aplicar("asignar_sku", { deal_id: dealId, sku_id: skuExtraId }, tokens.closer);
    const [linea] = await lineasDe(dealId);
    await aplicar("anular_linea", { deal_id: dealId, linea_id: linea.id }, tokens.closer);
    for (const [accion, argumentos] of [
      ["editar_valor_linea", { deal_id: dealId, linea_id: linea.id, valor_vendido_usd: 5 }],
      ["quitar_linea", { deal_id: dealId, linea_id: linea.id }],
      ["anular_linea", { deal_id: dealId, linea_id: linea.id }],
    ] as const) {
      expect(await filaDePrevia(accion, argumentos, tokens.closer)).toMatchObject({
        se_puede_aplicar: false, razon: "La línea no existe, está anulada o no pertenece a este deal.",
      });
    }
    expect((await lineasDe(dealId))[0].valorVendidoUsd).toBe("100.00");
  });

  // Falla si el evento que devuelve la anulación es el de su abono y no el de la línea: deshacerlo dejaría la línea anulada.
  it("quitar rechaza una línea con abonos; anular sí la anula, y su evento la devuelve con el abono", async () => {
    const dealId = await nuevoDeal();
    await aplicar("asignar_sku", { deal_id: dealId, sku_id: skuBaseId }, tokens.closer);
    const [linea] = await lineasDe(dealId);
    await abonoDePrueba(db, {
      dealId, programId, lineaId: linea.id, fecha: "2026-11-13", monto: "200", moneda: "USD",
      plataformaId, registradoPorUserId: closerId,
    });
    expect(await filaDePrevia("quitar_linea", { deal_id: dealId, linea_id: linea.id }, tokens.closer))
      .toMatchObject({ se_puede_aplicar: false, razon: "Una línea con abonos no se puede quitar; anúlala." });
    expect((await lineasDe(dealId))[0].anuladaEn).toBeNull();
    const confirmada = await aplicar("anular_linea", { deal_id: dealId, linea_id: linea.id }, tokens.closer);
    expect((confirmada.filas as Fila[])[0].estado).toBe("aplicada");
    expect((await lineasDe(dealId))[0].anuladaEn).not.toBeNull();
    const { evento_id } = (confirmada.filas as { evento_id: string }[])[0];
    await aplicar("deshacer_evento", { deal_id: dealId, evento_id }, tokens.closer);
    expect((await lineasDe(dealId))[0].anuladaEn).toBeNull();
    expect(await db.select().from(abonos).where(and(eq(abonos.lineaId, linea.id), vigente(abonos)))).toHaveLength(1);
  });

  // Falla si el MCP duplica un SKU sin confirmar_repetido, o si con él no puede asignar otro cupo ni mover los dos.
  it("asignar_sku y cambiar_sku repiten un SKU solo con confirmar_repetido", async () => {
    const dealId = await nuevoDeal();
    await aplicar("asignar_sku", { deal_id: dealId, sku_id: skuExtraId }, tokens.closer);
    const sinConfirmar = { deal_id: dealId, sku_id: skuExtraId };
    expect(await filaDePrevia("asignar_sku", sinConfirmar, tokens.closer)).toMatchObject({
      se_puede_aplicar: false, razon: expect.stringContaining("otro cupo"),
    });
    expect(await lineasDe(dealId)).toHaveLength(1);

    const previa = await filaDePrevia("asignar_sku", { ...sinConfirmar, confirmar_repetido: true }, tokens.closer);
    expect(previa).toMatchObject({ se_puede_aplicar: true, detalle: { resumen: expect.stringContaining("el deal ya lo tiene") } });
    await aplicar("asignar_sku", { ...sinConfirmar, confirmar_repetido: true }, tokens.closer);
    const [primera, segunda] = await lineasDe(dealId);
    expect([primera.skuId, segunda.skuId]).toEqual([skuExtraId, skuExtraId]);

    // Dos cupos pasan juntos a otro SKU: el segundo es repetir el destino.
    const cambio = { deal_id: dealId, sku_id: skuBaseId, motivo: "Pasan al programa", abonos: "pasar" };
    await aplicar("cambiar_sku", { ...cambio, linea_id: primera.id }, tokens.closer);
    expect(await filaDePrevia("cambiar_sku", { ...cambio, linea_id: segunda.id }, tokens.closer)).toMatchObject({ se_puede_aplicar: false });
    await aplicar("cambiar_sku", { ...cambio, linea_id: segunda.id, confirmar_repetido: true }, tokens.closer);
    expect((await lineasDe(dealId)).filter((linea) => linea.anuladaEn === null).map((linea) => linea.skuId)).toEqual([skuBaseId, skuBaseId]);
  });

  it("la vista previa muestra las líneas antes y después sin escribir", async () => {
    const dealId = await nuevoDeal();
    const previa = contenido(await preparar("asignar_sku", { deal_id: dealId, sku_id: skuExtraId }, tokens.closer))!;
    expect((previa.filas as { antes: { lineas: unknown[] }; despues: { lineas: { sku: string }[] } }[])[0]).toMatchObject({
      antes: { lineas: [] },
      despues: { lineas: [expect.objectContaining({ sku: "skus_a_extra_c1", valor_vendido_usd: "100.00" })] },
    });
    expect(await lineasDe(dealId)).toHaveLength(0);
  });
  it("cambiar_sku pasa los abonos a la línea nueva y anula la anterior", async () => {
    const dealId = await nuevoDeal();
    await aplicar("asignar_sku", { deal_id: dealId, sku_id: skuBaseId }, tokens.closer);
    const [linea] = await lineasDe(dealId);
    await abonoDePrueba(db, {
      dealId, programId, lineaId: linea.id, fecha: "2026-11-13", monto: "200", moneda: "USD",
      plataformaId, registradoPorUserId: closerId,
    });
    // Con abonos el deal ya es estudiante: así lo deja el registro real de un abono.
    await db.update(deals).set({ etapa: "ganado_parcial" }).where(eq(deals.id, dealId));
    expect(await filaDePrevia("cambiar_sku", {
      deal_id: dealId, linea_id: linea.id, sku_id: skuExtraId, motivo: "Pasa a otro SKU.", abonos: "pasar",
    }, tokens.closer)).toMatchObject({ razon: null });
    const confirmada = await aplicar("cambiar_sku", {
      deal_id: dealId, linea_id: linea.id, sku_id: skuExtraId, motivo: "Pasa a otro SKU.", abonos: "pasar",
    }, tokens.closer);
    expect((confirmada.filas as Fila[])[0].estado).toBe("aplicada");
    const lineas = await lineasDe(dealId);
    const nueva = lineas.find((l) => l.anuladaEn === null)!;
    expect(nueva.skuId).toBe(skuExtraId);
    expect(lineas.find((l) => l.id === linea.id)!.anuladaEn).not.toBeNull();
    const pagos = await db.select().from(abonos).where(eq(abonos.dealId, dealId));
    expect(pagos.map((p) => [p.lineaId, p.anuladoEn])).toEqual([[nueva.id, null]]);
  });
});


describe("textos de las vistas previas de SKUs y líneas (ticket 559)", () => {
  const resumenDe = async (accion: string, argumentos: Record<string, unknown>) =>
    ((await filaDePrevia(accion, argumentos, tokens.closer)) as unknown as { detalle: { resumen: string; aviso?: string } }).detalle;

  async function dealConLineaPagada() {
    const dealId = await nuevoDeal();
    await aplicar("asignar_sku", { deal_id: dealId, sku_id: skuBaseId }, tokens.closer);
    const [linea] = await lineasDe(dealId);
    await abonoDePrueba(db, { dealId, programId, lineaId: linea.id, fecha: "2026-11-13", monto: "200", moneda: "USD", plataformaId, registradoPorUserId: closerId });
    await db.update(deals).set({ etapa: "ganado_parcial" }).where(eq(deals.id, dealId));
    return { dealId, linea };
  }

  // Falla si asignar_sku sin valor vuelve a decir «al precio de lista» sin el precio aplicado.
  it("asignar_sku sin valor nombra el precio de lista", async () => {
    const dealId = await nuevoDeal();
    expect((await resumenDe("asignar_sku", { deal_id: dealId, sku_id: skuExtraId })).resumen).toMatch(/al precio de lista \(USD.*100/);
  });

  // Falla si anular_linea de una línea con abonos vuelve a decir «y sus abonos» sin cuántos son ni cuánto suman.
  it("anular_linea nombra la cantidad y la suma de los abonos", async () => {
    const { dealId, linea } = await dealConLineaPagada();
    expect((await resumenDe("anular_linea", { deal_id: dealId, linea_id: linea.id })).resumen).toMatch(/y sus abonos \(1 abono por USD.*200/);
  });

  // Falla si cambiar_sku calla los abonos que pasan o el valor nuevo frente al anterior.
  it("cambiar_sku nombra los abonos y el valor nuevo frente al anterior", async () => {
    const { dealId, linea } = await dealConLineaPagada();
    const { resumen } = await resumenDe("cambiar_sku", { deal_id: dealId, linea_id: linea.id, sku_id: skuExtraId, motivo: "Pasa de SKU.", abonos: "pasar" });
    expect(resumen).toMatch(/abonos \(1 abono por USD.*200.*\): pasan a la línea nueva/);
    expect(resumen).toMatch(/valor vendido de la línea: USD.*797.* → USD.*100.*\(precio de lista\)/);
  });

  // Falla si desactivar un SKU con líneas y cupo no dice cuántas líneas lo llevan ni que cuenta como cupo.
  it("desactivar_sku cuenta las líneas que lo llevan", async () => {
    await dealConLineaPagada();
    const fila = (await filaDePrevia("desactivar_sku", { sku_id: skuBaseId })) as unknown as { detalle: { aviso: string } };
    expect(fila.detalle.aviso).toContain("Cuenta como cupo");
    expect(fila.detalle.aviso).toContain("1 línea de un deal lo lleva");
  });

  // Falla si desactivar_sku cuenta las líneas de un deal anulado.
  it("desactivar_sku no cuenta las líneas de deals anulados", async () => {
    const { dealId } = await dealConLineaPagada();
    await db.update(deals).set({ anuladoEn: new Date(), anuladoPor: closerId }).where(eq(deals.id, dealId));
    const fila = (await filaDePrevia("desactivar_sku", { sku_id: skuBaseId })) as unknown as { detalle: { aviso?: string } };
    expect(fila.detalle.aviso ?? "").not.toContain("línea");
  });

  // Falla si quitar_linea con abonos vuelve a resumir «que no tiene abonos» al rechazarla.
  it("quitar_linea con abonos no afirma que no tiene abonos", async () => {
    const { dealId, linea } = await dealConLineaPagada();
    expect((await resumenDe("quitar_linea", { deal_id: dealId, linea_id: linea.id })).resumen).not.toContain("que no tiene abonos");
  });

  // Falla si perder un deal con abonos no avisa lo cobrado ni que cuenta en «Cierre perdido con pagos».
  it("mover_etapa a Cierre perdido con abonos avisa lo cobrado", async () => {
    const { dealId } = await dealConLineaPagada();
    const [motivo] = await db.insert(motivos).values({ nombre: "Se enfrió 559", tipo: "perdida" }).returning();
    const previa = contenido(await preparar("mover_etapa", { movimientos: [{ deal_id: dealId, a: "cierre_perdido", motivo_id: motivo.id }] }, tokens.closer))!;
    const fila = (previa.filas as unknown as { detalle: { aviso?: string } }[])[0];
    expect(fila.detalle.aviso).toMatch(/1 abono por USD.*200.*Cierre perdido con pagos/);
  });

  // Falla si la vista previa de cambiar la plataforma de un abono vuelve a traer solo el id de la plataforma.
  it("cambiar_plataforma_de_abono trae el nombre de la plataforma antes y después", async () => {
    const { dealId, linea } = await dealConLineaPagada();
    const [abono] = await db.select().from(abonos).where(eq(abonos.lineaId, linea.id));
    const [nueva] = await db.insert(plataformasPago).values({ nombre: "Stripe 559" }).returning();
    await db.insert(plataformasPrograma).values({ programId, plataformaId: nueva.id });
    await db.update(abonos).set({ plataformaId }).where(eq(abonos.id, abono.id));
    const fila = (await filaDePrevia("cambiar_plataforma_de_abono", { deal_id: dealId, abono_id: abono.id, plataforma_id: nueva.id, motivo: "Se registró mal." }, tokens.closer)) as unknown as {
      antes: { plataforma: string | null }; despues: { plataforma: string | null };
    };
    expect(fila.antes.plataforma).toBe("Wompi skus");
    expect(fila.despues.plataforma).toBe("Stripe 559");
  });

  // Falla si corregir la etapa de un deal con venta vuelve a rechazar sin nombrar qué hacer antes.
  it("corregir un deal ganado dice que se anulan primero los abonos", async () => {
    const { dealId } = await dealConLineaPagada();
    const fila = await filaDePrevia("mover_etapa", { movimientos: [{ deal_id: dealId, a: "atendido", correccion: true }] }, tokens.closer);
    expect(fila.razon).toContain("anúlalos primero");
  });

  // Falla si anotar un próximo contacto en una etapa que no lo admite vuelve a rechazar sin decir en cuáles sí.
  it("anotar con próximo contacto en una etapa no permitida nombra las etapas permitidas", async () => {
    const { dealId } = await dealConLineaPagada();
    const fila = await filaDePrevia("anotar", { deal_id: dealId, comentario: "Nota 559", proximo_contacto: "2099-01-01" }, tokens.closer);
    expect(fila.se_puede_aplicar).toBe(false);
    expect(fila.razon).toMatch(/no está permitido desde la etapa actual.*Solo se puede en:/);
  });

  // Falla si anular un abono ya anulado responde «Esto ya se deshizo» en vez de decir que el abono ya está anulado.
  it("anular_abono de un abono ya anulado lo dice con esas palabras", async () => {
    const { dealId, linea } = await dealConLineaPagada();
    const [abono] = await db.select().from(abonos).where(eq(abonos.lineaId, linea.id));
    await aplicar("anular_abono", { deal_id: dealId, abono_id: abono.id, motivo: "Error de captura." }, tokens.closer);
    const fila = await filaDePrevia("anular_abono", { deal_id: dealId, abono_id: abono.id, motivo: "Otra vez." }, tokens.closer);
    expect(fila.razon).toContain("ya está anulado");
  });

  // Falla si el conteo de abonos de la vista previa mira la línea pedida sin mirar que sea del deal: un closer vería los abonos de otro deal.
  it("anular_linea con una línea de otro deal no muestra sus abonos", async () => {
    const { linea } = await dealConLineaPagada();
    const propio = await nuevoDeal();
    const { resumen } = await resumenDe("anular_linea", { deal_id: propio, linea_id: linea.id });
    expect(resumen).not.toContain("abono por");
  });
});
