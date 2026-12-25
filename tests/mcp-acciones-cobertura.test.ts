import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import {
  changeLog,
  cohorts,
  cierresDeVentasWhatsapp,
  cuentasPublicitarias,
  deals,
  enlacesPago,
  entregasWebhook,
  leads,
  miembrosPrograma,
  motivos,
  planInversion,
  plataformasPago,
  plataformasPrograma,
  programs,
  recursos,
  reportesWhatsapp,
  sobresCrudos,
  sources,
  users,
  usuariosProgramasAlcance,
} from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import { guardarCierreDeVentas } from "@/lib/catalogo/cierres-de-ventas-whatsapp";
import { guardarReporte } from "@/lib/catalogo/reportes-whatsapp";
import { emitirTokenPersonal } from "@/lib/mcp/token";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";

/**
 * No es una prueba pura ni cabe en `mcp-acciones-configuracion`: necesita un mundo propio (cohorte con notas, cuentas de
 * Meta con tramos, un catálogo con valores y recursos con historial, más un gerente con alcance limitado) que esa suite
 * no arma, y compartirlo la obligaría a reiniciar su estado por cada grupo. Usa la base de PGlite y la ruta real del MCP.
 *
 * Las acciones de configuración: notas de cohorte, plan de inversión diario, valores de catálogo, recursos, programa y sus
 * fuentes, el reproceso de un envío, los envíos por WhatsApp y las plataformas y enlaces de pago. Cada grupo prueba lo que ningún otro test ve: que confirmar aplica el cambio con el rastro
 * `mcp` y que quien no tiene la capacidad de su pantalla no la descubre y recibe 403 si la fuerza.
 */

const estado = vi.hoisted(() => ({ db: null as Db | null }));
vi.mock("@/lib/db", () => ({ get db() { return estado.db; } }));

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programId: string;
let otroProgramId: string;
let cohorteId: string;
let cohorteAjenaId: string;
let gerenteId: string;
let pauta: string;
const tokens = {} as Record<"gerente" | "closer" | "paid" | "limitado", string>;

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
    { ...PROGRAMA_DE_PRUEBA, slug: "cobertura-a", nombre: "Cobertura A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "cobertura-b", nombre: "Cobertura B" },
  ]).returning();
  programId = programa.id;
  otroProgramId = otro.id;
  const [gerente, closer, paid, limitado] = await db.insert(users).values([
    { email: "gerente-532@retia.test", nombre: "Gerente", rol: "gerente" },
    { email: "closer-532@retia.test", nombre: "Closer", rol: "closer", closerId: "closer-532" },
    { email: "paid-532@retia.test", nombre: "Paid", rol: "paid_trafficker" },
    { email: "limitado-532@retia.test", nombre: "Gerente limitado", rol: "gerente" },
  ]).returning();
  gerenteId = gerente.id;
  pauta = paid.id;
  await db.insert(miembrosPrograma).values({ userId: closer.id, programId });
  // El paid trafficker no tiene membresías: entra por su alcance. Un gerente con alcance explícito no administra lo global.
  await db.insert(usuariosProgramasAlcance).values([{ userId: paid.id, programId }, { userId: limitado.id, programId }]);
  const emitir = async (usuario: { id: string }, nombre: string) =>
    (await emitirTokenPersonal(db, { userId: usuario.id, actorId: usuario.id, nombre, scope: "escritura" })).valor;
  tokens.gerente = await emitir(gerente, "Gerente");
  tokens.closer = await emitir(closer, "Closer");
  tokens.paid = await emitir(paid, "Paid");
  tokens.limitado = await emitir(limitado, "Limitado");

  cohorteId = (await insertarCiclosDePrueba(db, { programId, codigo: "C1", metaCupos: 10, fechaInicioVentas: "2026-01-01", fechaCierreVentas: "2026-12-31" }))[0].id;
  cohorteAjenaId = (await insertarCiclosDePrueba(db, { programId: otroProgramId, codigo: "C1", metaCupos: 10, fechaInicioVentas: "2026-01-01", fechaCierreVentas: "2026-12-31" }))[0].id;
});

async function post(params: Record<string, unknown>, token: string) {
  const { POST } = await import("@/app/api/mcp/route");
  const respuesta = await POST(new Request("https://crm.retia.test/api/mcp", {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method: "tools/call", params }),
  }));
  const bruto = await respuesta.text();
  const linea = bruto.startsWith("event:") ? bruto.split("\n").find((parte) => parte.startsWith("data: "))?.slice(6) ?? "{}" : bruto;
  return JSON.parse(linea) as Record<string, unknown>;
}
const contenido = (r: Record<string, unknown>) => (r.result as { structuredContent?: Record<string, unknown> } | undefined)?.structuredContent;
const texto = (r: Record<string, unknown>) => ((r.result as { content?: { text: string }[] } | undefined)?.content?.[0]?.text) ?? JSON.stringify(r);
type Fila = {
  se_puede_aplicar: boolean; razon: string | null; estado?: string;
  antes: Record<string, unknown> | null; despues: Record<string, unknown> | null;
  creados: { tipo: string; id: string }[];
  aviso?: string | null; detalle?: { resumen: string; aviso?: string };
};

const preparar = (accion: string, argumentos: Record<string, unknown>, token = tokens.gerente, programa = "cobertura-a") =>
  post({ name: "preparar_accion", arguments: { programa, accion, argumentos } }, token);
const confirmar = (id: string, token = tokens.gerente) => post({ name: "confirmar_cambio", arguments: { id } }, token);
async function filaDePrevia(accion: string, argumentos: Record<string, unknown>, token = tokens.gerente) {
  return (contenido(await preparar(accion, argumentos, token))!.filas as Fila[])[0];
}
async function aplicar(accion: string, argumentos: Record<string, unknown>, token = tokens.gerente) {
  const previa = contenido(await preparar(accion, argumentos, token))!;
  expect((previa.filas as Fila[])[0], accion).toMatchObject({ se_puede_aplicar: true });
  const hecha = (contenido(await confirmar(previa.id as string, token))!.filas as Fila[])[0];
  expect(hecha, accion).toMatchObject({ estado: "aplicada" });
  return hecha;
}
const rastroDe = (tabla: string) => db.select().from(changeLog).where(eq(changeLog.tabla, tabla));
async function claves(token: string) {
  const capacidades = contenido(await post({ name: "capacidades", arguments: {} }, token))!;
  return (capacidades.acciones as { clave: string }[]).map((accion) => accion.clave);
}

describe("notas de cohorte", () => {
  // Falla si la acción deja de pasar por `editarCohorte` (sin rastro mcp) o si una cohorte de otro programa se puede tocar.
  it("administración cambia las notas con rastro mcp, el programa es frontera y el closer no la ve", async () => {
    expect(await claves(tokens.closer)).not.toContain("editar_notas_de_cohorte");
    expect(texto(await preparar("editar_notas_de_cohorte", { cohorte_id: cohorteId, notas: "x" }, tokens.closer))).toContain("No puedes usar esa acción");

    const previa = await filaDePrevia("editar_notas_de_cohorte", { cohorte_id: cohorteId, notas: "Priorizar seguimiento" });
    expect(previa).toMatchObject({ se_puede_aplicar: true, antes: { notas: null }, despues: { notas: "Priorizar seguimiento" } });
    await aplicar("editar_notas_de_cohorte", { cohorte_id: cohorteId, notas: "Priorizar seguimiento" });
    expect((await db.select().from(cohorts).where(eq(cohorts.id, cohorteId)))[0].notas).toBe("Priorizar seguimiento");
    expect(await filaDePrevia("editar_notas_de_cohorte", { cohorte_id: cohorteId, notas: "Priorizar seguimiento" }))
      .toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("no cambia nada") });
    const rastro = await rastroDe("cohorts");
    expect(rastro.length).toBeGreaterThan(0);
    expect(rastro.every((c) => c.origen === "mcp" && c.userId === gerenteId)).toBe(true);

    expect(await filaDePrevia("editar_notas_de_cohorte", { cohorte_id: cohorteAjenaId, notas: "x" }))
      .toMatchObject({ se_puede_aplicar: false, razon: "No existe esa cohorte en este programa." });
    expect(texto(await preparar("editar_notas_de_cohorte", { cohorte_id: cohorteId, notas: "a".repeat(501) }))).toContain("Máximo 500 caracteres");
  });
});

describe("plan de inversión diario", () => {
  let cuentaId: string;
  beforeEach(async () => {
    cuentaId = (await db.insert(cuentasPublicitarias).values([
      { programId, idMeta: "act-532", nombre: "Cuenta Principal", moneda: "COP", zonaHoraria: "America/Bogota" },
      { programId: otroProgramId, idMeta: "act-532-ajena", nombre: "Cuenta Ajena", moneda: "COP", zonaHoraria: "America/Bogota" },
    ]).returning())[0].id;
  });

  const tramo = (extra: Record<string, unknown> = {}) =>
    ({ programa_id: programId, cuenta: "cuenta principal", desde: "2026-12-01", hasta: "2026-12-15", monto_diario: 100000, ...extra });

  // Falla si el paid trafficker, que no es closer ni tiene membresía, no puede ajustar su plan, si la moneda deja de salir de la
  // cuenta, si un tramo se cruza con otro o si el rastro no dice mcp.
  it("el paid trafficker crea, edita por un día que cubre y desactiva un tramo, con rastro mcp", async () => {
    expect(await claves(tokens.paid)).toEqual(expect.arrayContaining(["guardar_tramo_de_plan", "desactivar_tramo_de_plan"]));
    expect(await claves(tokens.closer)).not.toContain("guardar_tramo_de_plan");

    expect(await filaDePrevia("guardar_tramo_de_plan", tramo(), tokens.paid))
      .toMatchObject({ se_puede_aplicar: true, antes: null, despues: { monto_diario: "COP 100.000" } });
    expect(await db.select().from(planInversion)).toHaveLength(0);
    await aplicar("guardar_tramo_de_plan", tramo(), tokens.paid);
    expect(await db.select().from(planInversion)).toMatchObject([{ cuentaId, moneda: "COP", montoDiario: "100000.00", activo: true }]);

    expect(await filaDePrevia("guardar_tramo_de_plan", tramo({ desde: "2026-12-10", hasta: "2026-12-20" }), tokens.paid))
      .toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("se cruza con otro tramo") });

    const cambio = await filaDePrevia("guardar_tramo_de_plan", tramo({ monto_diario: 80000, tramo_del_dia: "2026-12-05" }), tokens.paid);
    expect(cambio).toMatchObject({ se_puede_aplicar: true, antes: { monto_diario: "COP 100.000" }, despues: { monto_diario: "COP 80.000" } });
    await aplicar("guardar_tramo_de_plan", tramo({ monto_diario: 80000, tramo_del_dia: "2026-12-05" }), tokens.paid);
    expect(await db.select().from(planInversion)).toMatchObject([{ montoDiario: "80000.00" }]);

    expect(await filaDePrevia("desactivar_tramo_de_plan", { programa_id: programId, cuenta: "Cuenta Principal", tramo_del_dia: "2027-01-01" }, tokens.paid))
      .toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("No hay un tramo activo de esa cuenta que cubra ese día.") });
    await aplicar("desactivar_tramo_de_plan", { programa_id: programId, cuenta: "Cuenta Principal", tramo_del_dia: "2026-12-05" }, tokens.paid);
    expect(await db.select().from(planInversion)).toMatchObject([{ activo: false }]);

    const rastro = await rastroDe("plan_inversion");
    expect(rastro.length).toBeGreaterThan(2);
    expect(rastro.every((c) => c.origen === "mcp" && c.userId === pauta)).toBe(true);
  });

  // Falla si una cuenta de otro programa se puede usar: el programa es frontera y el error solo ofrece las del propio.
  it("una cuenta de otro programa responde como una que no existe", async () => {
    const previa = await filaDePrevia("guardar_tramo_de_plan", tramo({ cuenta: "Cuenta Ajena" }), tokens.gerente);
    expect(previa).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("No existe esa cuenta de Meta en el programa.") });
    expect(previa.razon).not.toContain("Cuenta Ajena.");
    expect(await db.select().from(planInversion)).toHaveLength(0);
  });

  // Falla si un tramo rechazado vuelve a resumirse sin la moneda de la cuenta.
  it("un tramo rechazado dice su monto con la moneda de la cuenta", async () => {
    const fila = (await filaDePrevia("guardar_tramo_de_plan", { programa_id: programId, cuenta: "cuenta principal", desde: "2026-12-01", hasta: "2026-12-15", monto_diario: 100000, tramo_del_dia: "2030-01-01" }, tokens.paid)) as unknown as { se_puede_aplicar: boolean; detalle: { resumen: string } };
    expect(fila.se_puede_aplicar).toBe(false);
    expect(fila.detalle.resumen).toMatch(/COP.*100\.000/);
  });
});

describe("valores de catálogo", () => {
  const motivo = (extra: Record<string, unknown>) => ({ programa_id: programId, catalogo: "motivos", ...extra });

  // Falla si algún verbo del catálogo deja de pasar por el molde con origen mcp, si el borrado dice «borrado» habiendo uso, o si
  // un nombre repetido en dos listas elige uno sin avisar.
  it("administración agrega, renombra, cambia una propiedad, desactiva, reactiva y borra un motivo, con rastro mcp", async () => {
    expect(await claves(tokens.closer)).not.toContain("agregar_valor_de_catalogo");
    const propios = (nombre: string) => db.select().from(motivos).where(eq(motivos.nombre, nombre));
    // Falla si la vista previa presenta el valor nuevo como del programa desde el que se pide: es de todos (554, hallazgo 16).
    expect(texto(await preparar("agregar_valor_de_catalogo", motivo({ nombre: "Prueba presupuesto" })))).not.toContain("Cobertura A");
    const alta = await aplicar("agregar_valor_de_catalogo", motivo({ nombre: "Prueba presupuesto", propiedades: { "Pide texto": true, tipo: "reagenda" } }));
    const [fila] = await propios("Prueba presupuesto");
    expect(fila).toMatchObject({ tipo: "reagenda", pideTexto: true, activo: true });
    expect(alta.creados).toEqual([{ tipo: "valor_de_catalogo", id: fila.id }]);

    await aplicar("renombrar_valor_de_catalogo", motivo({ valor: "prueba PRESUPUESTO", nombre_nuevo: "Prueba sin dinero" }));
    await aplicar("cambiar_propiedad_de_valor_de_catalogo", motivo({ valor: fila.id, propiedad: "pideTexto", nuevo_valor: false }));
    expect((await propios("Prueba sin dinero"))[0]).toMatchObject({ id: fila.id, pideTexto: false });
    // Otro de su lista: sin él, retirarlo dejaría «Reagendar» sin motivo y la regla lo rechaza.
    await db.insert(motivos).values({ nombre: "Prueba hermano", tipo: "reagenda" });
    await aplicar("desactivar_valor_de_catalogo", motivo({ valor: "Prueba sin dinero" }));
    expect((await propios("Prueba sin dinero"))[0].activo).toBe(false);
    await aplicar("reactivar_valor_de_catalogo", motivo({ valor: "Prueba sin dinero" }));
    expect((await propios("Prueba sin dinero"))[0].activo).toBe(true);
    // Falla si reactivar un valor que ya está activo se ofrece como aplicable.
    expect(await filaDePrevia("reactivar_valor_de_catalogo", motivo({ valor: "Prueba sin dinero" })))
      .toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("ya está activo") });

    // El mismo nombre en otra lista: no se elige uno por el usuario, el error trae las opciones con su id.
    await db.insert(motivos).values({ nombre: "Prueba sin dinero", tipo: "perdida" });
    const ambiguo = await filaDePrevia("renombrar_valor_de_catalogo", motivo({ valor: "Prueba sin dinero", nombre_nuevo: "Otro" }));
    expect(ambiguo).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining(`id ${fila.id}`) });
    await db.delete(motivos).where(and(eq(motivos.nombre, "Prueba sin dinero"), eq(motivos.tipo, "perdida")));

    const lead = (await db.insert(leads).values({ programId, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, emailNormalizado: "motivo@retia.test" }).returning())[0];
    const deal = (await db.insert(deals).values({ programId, leadId: lead.id, etapa: "contactado", motivoId: fila.id }).returning())[0];
    expect(await filaDePrevia("borrar_valor_de_catalogo", motivo({ valor: "Prueba sin dinero" })))
      .toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("ya se usó") });
    await db.delete(deals).where(eq(deals.id, deal.id));
    await aplicar("borrar_valor_de_catalogo", motivo({ valor: "Prueba sin dinero" }));
    expect(await propios("Prueba sin dinero")).toHaveLength(0);

    const rastro = await db.select().from(changeLog).where(and(eq(changeLog.tabla, "motivos"), eq(changeLog.registroId, fila.id)));
    expect(rastro.length).toBeGreaterThan(5);
    expect(rastro.every((c) => c.origen === "mcp" && c.userId === gerenteId)).toBe(true);
  });

  // Falla si el ejemplo del esquema, copiado tal cual, se ofrece como un alta aplicable (crearía un valor basura).
  it("el ejemplo del esquema de agregar_valor_de_catalogo no se acepta como datos", async () => {
    const capacidades = contenido(await post({ name: "capacidades", arguments: { accion: "agregar_valor_de_catalogo", detalle: "esquema" } }, tokens.gerente))!;
    const ejemplo = (capacidades.acciones as { clave: string; ejemplo: Record<string, unknown> }[]).find((accion) => accion.clave === "agregar_valor_de_catalogo")!.ejemplo;
    expect(texto(await preparar("agregar_valor_de_catalogo", { programa_id: programId, ...ejemplo }))).toContain("de ejemplo");
    expect(await db.select().from(motivos).where(eq(motivos.nombre, "(ejemplo) Nombre del valor"))).toHaveLength(0);
  });

  // Falla si una propiedad inventada se descarta en silencio, o si una plataforma de pago (tiene sus propias acciones) entra por el catálogo genérico.
  it("rechaza propiedades que el catálogo no tiene y no acepta el catálogo de plataformas", async () => {
    expect(await filaDePrevia("agregar_valor_de_catalogo", motivo({ nombre: "X", propiedades: { inventada: true } })))
      .toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("Propiedades:") });
    const antes = await db.select().from(plataformasPago);
    const rechazo = texto(await preparar("agregar_valor_de_catalogo", motivo({ catalogo: "plataformas", nombre: "PayPal" })));
    expect(rechazo).toContain("catalogo");
    expect(rechazo).toContain("motivos");
    expect(rechazo).not.toContain("plataformas\"");
    expect(await db.select().from(plataformasPago)).toHaveLength(antes.length);
    expect(await db.select().from(motivos).where(eq(motivos.nombre, "X"))).toHaveLength(0);
  });

  // Falla si quien administra con alcance limitado a un programa descubre o puede tocar lo global: la server action lo rechaza con `administraGlobal` y el MCP lo oculta con el alcance real de la sesión.
  it("un gerente con alcance limitado no ve la acción global y, si la fuerza, se rechaza", async () => {
    expect(await claves(tokens.limitado)).not.toContain("agregar_valor_de_catalogo");
    expect(texto(await preparar("agregar_valor_de_catalogo", motivo({ nombre: "No debe entrar" }), tokens.limitado))).toMatch(/permiso|rol|disponible/i);
    expect(await db.select().from(motivos).where(eq(motivos.nombre, "No debe entrar"))).toHaveLength(0);
  });
});

describe("recursos del programa", () => {
  const recurso = (extra: Record<string, unknown> = {}) => ({ programa_id: programId, titulo: "Guion de la llamada", url: "https://ejemplo.com/guion", ...extra });

  // Falla si el closer con membresía no puede mantener los recursos de su programa por el MCP, si un http se cuela, si reemplazar
  // pierde el origen mcp (versionar.ts lo escribía fijo como app) o si borrar elimina un recurso con historial.
  it("un closer crea, reemplaza, desactiva y borra recursos de su programa con rastro mcp, y no toca un programa ajeno", async () => {
    const [closer] = await db.select().from(users).where(eq(users.email, "closer-532@retia.test"));
    expect(await claves(tokens.closer)).toEqual(expect.arrayContaining(["crear_recurso", "reemplazar_recurso", "desactivar_recurso", "borrar_recurso"]));
    expect(texto(await preparar("crear_recurso", recurso({ url: "http://ejemplo.com/guion" }), tokens.closer))).toContain("https://");

    await aplicar("crear_recurso", recurso(), tokens.closer);
    expect(await filaDePrevia("crear_recurso", recurso(), tokens.closer)).toMatchObject({ se_puede_aplicar: false });
    await aplicar("reemplazar_recurso", { programa_id: programId, titulo: "guion de la LLAMADA", nueva_url: "https://ejemplo.com/guion-v2" }, tokens.closer);
    const versiones = await db.select().from(recursos).where(eq(recursos.programId, programId));
    expect(versiones).toHaveLength(2);
    expect(versiones.filter((v) => v.vigente).map((v) => v.url)).toEqual(["https://ejemplo.com/guion-v2"]);
    expect((await rastroDe("recursos")).every((c) => c.origen === "mcp" && c.userId === closer.id)).toBe(true);

    expect(await filaDePrevia("borrar_recurso", { programa_id: programId, titulo: "Guion de la llamada" }, tokens.closer))
      .toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("tiene historial") });
    await aplicar("crear_recurso", recurso({ titulo: "Brochure", url: "https://ejemplo.com/brochure" }), tokens.closer);
    await aplicar("borrar_recurso", { programa_id: programId, titulo: "Brochure" }, tokens.closer);
    await aplicar("desactivar_recurso", { programa_id: programId, titulo: "Guion de la llamada" }, tokens.closer);
    expect((await db.select().from(recursos).where(and(eq(recursos.programId, programId), eq(recursos.vigente, true))))[0]).toMatchObject({ activo: false });
    expect(await db.select().from(recursos).where(eq(recursos.titulo, "Brochure"))).toHaveLength(0);

    expect(texto(await preparar("crear_recurso", { ...recurso(), programa_id: otroProgramId }, tokens.closer))).toContain("No existe ese programa");
  });

  // Falla si un closer sin membresía en el programa puede tocar sus recursos (la puerta operativa y `exigirAccesoAlPrograma` deben coincidir).
  it("quien no vende en el programa no lo ve, aunque la acción esté disponible para su rol", async () => {
    await db.delete(miembrosPrograma);
    expect(texto(await preparar("crear_recurso", recurso(), tokens.closer))).toContain("No existe ese programa");
    expect(await db.select().from(recursos)).toHaveLength(0);
  });
});

describe("textos de las vistas previas de configuración y catálogos (559)", () => {
  const detalle = (fila: Fila) => (fila as unknown as { detalle: { resumen: string; aviso?: string } }).detalle;
  const motivo = (extra: Record<string, unknown>) => ({ programa_id: programId, catalogo: "motivos", ...extra });

  // Falla si agregar un motivo sin lista no avisa que queda en Pérdida, o si desactivar uno en uso no cuenta los registros.
  it("agregar un motivo avisa del tipo por defecto y desactivar cuenta los registros que lo usan", async () => {
    expect(detalle(await filaDePrevia("agregar_valor_de_catalogo", motivo({ nombre: "Motivo 559" }))).aviso).toContain("«Pérdida»");
    await aplicar("agregar_valor_de_catalogo", motivo({ nombre: "Motivo 559" }));
    const [fila] = await db.select().from(motivos).where(eq(motivos.nombre, "Motivo 559"));
    const lead = (await db.insert(leads).values({ programId, fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, emailNormalizado: "motivo559@retia.test" }).returning())[0];
    await db.insert(deals).values({ programId, leadId: lead.id, etapa: "contactado", motivoId: fila.id });
    expect(((await filaDePrevia("desactivar_valor_de_catalogo", motivo({ valor: "Motivo 559" }))) as unknown as { aviso: string }).aviso).toContain("Lo usa 1 registro");
  });

  // Falla si dar la lista por su etiqueta («Lista») sigue avisando que queda en Pérdida.
  it("agregar un motivo con la lista elegida por su etiqueta no avisa del tipo por defecto", async () => {
    const fila = await filaDePrevia("agregar_valor_de_catalogo", motivo({ nombre: "Motivo 559b", propiedades: { Lista: "reagenda" } }));
    expect(detalle(fila).aviso ?? "").not.toContain("«Pérdida»");
  });

  // Falla si pedir la métrica retirada cupos pierde la guía de que la meta es del SKU.
  it("guardar_objetivo con la métrica cupos dice que la meta es de cada SKU", async () => {
    const respuesta = texto(await preparar("guardar_objetivo", { cohorte_id: crypto.randomUUID(), metrica: "cupos", meta: 5 }));
    expect(respuesta).toContain("La meta de cupos es de cada SKU");
  });

  // Falla si un título de recurso inexistente vuelve a responder sin los títulos que sí existen.
  it("un recurso inexistente lista los títulos activos del programa", async () => {
    await aplicar("crear_recurso", { programa_id: programId, titulo: "Guion 559", url: "https://ejemplo.com/g" }, tokens.closer);
    const fila = await filaDePrevia("desactivar_recurso", { programa_id: programId, titulo: "No existe" }, tokens.closer);
    expect(fila.razon).toContain("«Guion 559»");
  });

  // Falla si el índice de capacidades pierde cómo volver atrás en una acción que no se deshace con un evento.
  it("capacidades publica como_revertir de una acción de configuración", async () => {
    const respuesta = contenido(await post({ name: "capacidades", arguments: { accion: "guardar_umbral" } }, tokens.gerente))!;
    expect((respuesta.acciones as { como_revertir?: string }[])[0].como_revertir).toContain("vuelve a guardar");
  });
});

describe("programa, fuentes y envíos", () => {
  const DEL_PROGRAMA = [
    "activar_programa", "desactivar_programa", "editar_plantilla_del_lead", "crear_fuente", "editar_fuente", "activar_fuente",
    "desactivar_fuente", "marcar_fuente_principal",
  ];
  const GLOBALES = ["crear_programa", "reprocesar_envio"];
  const formulario = (extra: Partial<typeof sources.$inferInsert> = {}) =>
    ({ programId, nombre: "Formulario", tipo: "webhook" as const, proveedor: "typeform" as const, activo: false, ...extra });
  const fuentePorNombre = async (nombre: string) => (await db.select().from(sources).where(eq(sources.nombre, nombre)))[0];
  const programaPorSlug = async (slug: string) => (await db.select().from(programs).where(eq(programs.slug, slug)))[0];

  // Falla si un gerente limitado crea programas, reprocesa envíos o toca un programa ajeno, o si un rol sin permiso ve estas acciones.
  it("cada una pide el permiso de su pantalla", async () => {
    for (const token of [tokens.closer, tokens.paid]) {
      expect((await claves(token)).filter((clave) => [...DEL_PROGRAMA, ...GLOBALES].includes(clave))).toEqual([]);
      expect(texto(await preparar("desactivar_programa", {}, token))).toContain("No puedes usar esa acción");
    }
    const delLimitado = await claves(tokens.limitado);
    expect(delLimitado).toEqual(expect.arrayContaining(DEL_PROGRAMA));
    for (const clave of GLOBALES) expect(delLimitado).not.toContain(clave);
    expect(texto(await preparar("crear_programa", { nombre: "Nuevo", slug: "nuevo" }, tokens.limitado))).toContain("No puedes usar esa acción");
    expect(texto(await preparar("desactivar_programa", {}, tokens.limitado, "cobertura-b"))).toContain("No existe ese programa");
  });

  // Falla si el permiso solo se mira al preparar: a quien le quitan el programa antes del sí, el cambio se le aplicaría.
  it("el alcance se vuelve a mirar al confirmar", async () => {
    const previa = contenido(await preparar("desactivar_programa", {}))!;
    await db.insert(usuariosProgramasAlcance).values({ userId: gerenteId, programId: otroProgramId });
    expect(texto(await confirmar(previa.id as string))).toContain("No existe ese programa");
    expect((await programaPorSlug("cobertura-a")).activo).toBe(true);
  });

  // Falla si un programa creado por aquí nace activo, sin rastro mcp, o si repetir el nombre o la dirección pasa la vista previa.
  it("crear un programa lo deja inactivo y no repite nombre ni dirección", async () => {
    const hecha = await aplicar("crear_programa", { nombre: "Programa nuevo", slug: "programa-nuevo-547" });
    const creado = await programaPorSlug("programa-nuevo-547");
    expect(creado.activo).toBe(false);
    expect(hecha.creados).toEqual([{ tipo: "programa", id: creado.id }]);
    const rastro = (await rastroDe("programs")).filter((cambio) => cambio.registroId === creado.id);
    expect(rastro.length).toBeGreaterThan(0);
    expect(rastro.every((cambio) => cambio.origen === "mcp" && cambio.userId === gerenteId)).toBe(true);

    for (const repetido of [{ nombre: "programa NUEVO", slug: "otra-direccion" }, { nombre: "Otro nombre", slug: "programa-nuevo-547" }]) {
      expect(await filaDePrevia("crear_programa", repetido)).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("Ya existe") });
    }
  });

  // Falla si un programa inactivo no se puede abrir para activarlo, o si activarlo se salta los pasos de configuración que exige la app.
  it("desactivar y activar un programa siguen las reglas de la app", async () => {
    await aplicar("desactivar_programa", {});
    expect((await programaPorSlug("cobertura-a")).activo).toBe(false);
    expect(await filaDePrevia("desactivar_programa", {})).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("no cambia nada") });
    const sinConfigurar = await filaDePrevia("activar_programa", {});
    expect(sinConfigurar).toMatchObject({ antes: { activo: false }, despues: null, se_puede_aplicar: false });
    expect(sinConfigurar.razon).toBeTruthy();
    expect((await programaPorSlug("cobertura-a")).activo).toBe(false);
  });

  // Falla si la vista previa de la plantilla no nombra los campos que se pierden: reemplaza la plantilla entera.
  it("la plantilla del lead dice qué campo se quita y cuál cambia", async () => {
    await db.update(programs).set({ plantillaLead: { correo: "Tu correo", telefono: "Tu teléfono" } }).where(eq(programs.id, programId));
    const plantilla = { correo: ["Correo", "Email"] };
    const previa = await filaDePrevia("editar_plantilla_del_lead", { plantilla });
    expect(previa.detalle?.resumen).toContain("correo: «Tu correo» → «Correo» o «Email»");
    expect(previa.detalle?.resumen).toContain("telefono: «Tu teléfono» → sin ajuste");
    await aplicar("editar_plantilla_del_lead", { plantilla });
    expect((await programaPorSlug("cobertura-a")).plantillaLead).toEqual(plantilla);
    expect(await filaDePrevia("editar_plantilla_del_lead", { plantilla })).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("no cambia nada") });
  });

  // Falla si un campo que la ingesta no conoce pasa la vista previa: se guardaría y nadie lo leería.
  it("el mapeo solo acepta los campos que la ingesta lee y dice cuáles son", async () => {
    for (const [accion, argumentos] of [
      ["editar_plantilla_del_lead", { plantilla: { inventado: "x" } }],
      ["editar_fuente", { fuente: "Formulario", mapeo_columnas: { inventado: "x" } }],
    ] as const) {
      const respuesta = texto(await preparar(accion, argumentos));
      expect(respuesta).toContain("«inventado»");
      expect(respuesta).toMatch(/Campos válidos: .*emailNormalizado.*leadValue/);
    }
  });

  // Falla si un formulario creado por aquí nace activo o no dice que su secreto se maneja en la app, o si se activa sin él.
  it("un formulario nace inactivo y sin secreto no se activa", async () => {
    const hecha = await aplicar("crear_fuente", { nombre: "Página", tipo: "formulario", proveedor: "typeform", url_publica: "https://ejemplo.com/f" });
    const fuente = await fuentePorNombre("Página");
    expect(fuente).toMatchObject({ activo: false, principal: false, tipo: "webhook", programId, urlPublica: "https://ejemplo.com/f" });
    expect(hecha.creados).toEqual([{ tipo: "fuente", id: fuente.id }]);
    expect(hecha.aviso).toMatch(/secreto.*en la app.*\/p\/cobertura-a\/programa/);
    expect(await filaDePrevia("activar_fuente", { fuente: "página" })).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("secreto") });
    await db.update(sources).set({ secretoWebhook: "secreto-de-prueba-0001" }).where(eq(sources.id, fuente.id));
    await aplicar("activar_fuente", { fuente: "página" });
    expect((await fuentePorNombre("Página")).activo).toBe(true);
    expect((await rastroDe("sources")).every((cambio) => cambio.origen === "mcp" && cambio.userId === gerenteId)).toBe(true);
  });

  // Falla si se puede dejar al programa sin fuente principal o con una inactiva, o si la anterior conserva la marca.
  it("la principal es una fuente activa y no se desactiva", async () => {
    await db.insert(sources).values([
      formulario({ nombre: "Principal", activo: true, principal: true, urlPublica: "https://ejemplo.com/1", secretoWebhook: "secreto-de-prueba-0001" }),
      formulario({ nombre: "Otra", urlPublica: "https://ejemplo.com/2", secretoWebhook: "secreto-de-prueba-0002" }),
    ]);
    expect(await filaDePrevia("desactivar_fuente", { fuente: "Principal" })).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("marca otra como principal") });
    expect(await filaDePrevia("marcar_fuente_principal", { fuente: "Otra" })).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("Solo una fuente activa") });
    await aplicar("activar_fuente", { fuente: "Otra" });
    await aplicar("marcar_fuente_principal", { fuente: "Otra" });
    await aplicar("desactivar_fuente", { fuente: "Principal" });
    expect(await fuentePorNombre("Principal")).toMatchObject({ activo: false, principal: false });
    expect(await fuentePorNombre("Otra")).toMatchObject({ activo: true, principal: true });
  });

  // Falla si editar un dato borra los que no se mandaron, si acepta en silencio un dato del otro tipo de fuente, si elige una de dos
  // con el mismo nombre, o si aplica sobre una fuente que alguien cambió después de la vista previa.
  it("editar una fuente cambia solo lo pedido y nada si la fuente ya es otra", async () => {
    const mapeo = { correo: "Tu correo" };
    await db.insert(sources).values([
      formulario({ nombre: "Editable", mapeoColumnas: mapeo, urlPublica: "https://ejemplo.com/1" }),
      formulario({ nombre: "Repetida" }), formulario({ nombre: "Repetida" }), formulario({ nombre: "Ajena", programId: otroProgramId }),
    ]);
    await aplicar("editar_fuente", { fuente: "Editable", umbral_muerta_horas: 200 });
    expect(await fuentePorNombre("Editable")).toMatchObject({ umbralMuertaHoras: 200, mapeoColumnas: mapeo, urlPublica: "https://ejemplo.com/1", proveedor: "typeform" });

    const rechazos: [Record<string, unknown>, string][] = [
      [{ fuente: "Editable", umbral_muerta_horas: 200 }, "no cambia nada"],
      [{ fuente: "Editable", pestana: "Hoja 1" }, "Un formulario no tiene hoja"],
      [{ fuente: "Repetida", nombre: "Única" }, "Pídela por su id"],
      [{ fuente: "Ajena", nombre: "Mía" }, "No existe esa fuente en este programa"],
    ];
    for (const [argumentos, razon] of rechazos) {
      expect(await filaDePrevia("editar_fuente", argumentos)).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining(razon) });
    }

    const previa = contenido(await preparar("editar_fuente", { fuente: "Editable", umbral_muerta_horas: 300 }))!;
    await db.update(sources).set({ urlPublica: "https://ejemplo.com/nueva" }).where(eq(sources.nombre, "Editable"));
    expect((contenido(await confirmar(previa.id as string))!.filas as Fila[])[0]).toMatchObject({ estado: "rechazada", razon: expect.stringContaining("cambió desde la vista previa") });
    expect((await fuentePorNombre("Editable")).umbralMuertaHoras).toBe(200);
  });

  // Falla si repetir la confirmación reprocesa otra vez, si la vista previa muestra lo que la persona respondió, o si se ofrece
  // reprocesar un envío que Salud no ofrece.
  it("un envío se reprocesa una sola vez y la respuesta dice cómo terminó", async () => {
    const [fuente] = await db.insert(sources).values(formulario({ activo: true, secretoWebhook: "secreto-de-prueba-0001" })).returning();
    const [conError, sinError, deCalendly, ajeno] = await db.insert(sobresCrudos).values([
      { programId, sourceId: fuente.id, cuerpo: "respuesta-privada sin formato", error: "fallo anterior" },
      { programId, sourceId: fuente.id, cuerpo: "{}" },
      { programId, origen: "calendly" as const, cuerpo: "{}", error: "fallo de Calendly" },
      { programId: otroProgramId, origen: "calendly" as const, cuerpo: "{}", error: "fallo ajeno" },
    ]).returning();
    const previa = contenido(await preparar("reprocesar_envio", { sobre_id: conError.id }))!;
    expect((previa.filas as Fila[])[0]).toMatchObject({ se_puede_aplicar: true, nombre: "Formulario", efecto_externo: true });
    expect(JSON.stringify(previa)).toContain("fallo anterior");
    expect(JSON.stringify(previa)).not.toContain("respuesta-privada");

    const primera = (contenido(await confirmar(previa.id as string))!.filas as Fila[])[0];
    expect(primera).toMatchObject({ estado: "aplicada", aviso: expect.stringContaining("falló otra vez") });
    expect((contenido(await confirmar(previa.id as string))!.filas as Fila[])[0]).toEqual(primera);
    expect(await db.select().from(entregasWebhook)).toHaveLength(1);

    for (const [sobre, razon] of [
      [conError, "ya se reprocesó"], [sinError, "no tiene error"], [deCalendly, "de un formulario"], [ajeno, "No existe ese envío"],
    ] as const) {
      expect(await filaDePrevia("reprocesar_envio", { sobre_id: sobre.id })).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining(razon) });
    }
  });
});

describe("envíos por WhatsApp", () => {
  const GRUPO = "120363000000000000@g.us";

  // Falla si cambiar un dato borra los demás (la función de la pantalla reemplaza la ficha entera), si la vista previa recorta el
  // grupo o calla a cuál cae por defecto, o si se aplica sobre una configuración que alguien cambió después de la vista previa.
  it("el reporte cambia solo lo pedido, con el grupo completo a la vista", async () => {
    await db.insert(reportesWhatsapp).values({ programId, activo: false, destino: GRUPO, horas: [8], horaCierre: 20 });
    const fila = async () => (await db.select().from(reportesWhatsapp))[0];

    expect((await filaDePrevia("guardar_reporte", { horas: [9, 14] })).detalle?.resumen).toContain(`queda APAGADO; grupo: ${GRUPO}`);
    await aplicar("guardar_reporte", { horas: [9, 14] });
    expect(await fila()).toMatchObject({ activo: false, destino: GRUPO, horas: [9, 14], horaCierre: 20 });
    expect((await rastroDe("reportes_whatsapp")).every((c) => c.origen === "mcp" && c.userId === gerenteId)).toBe(true);
    expect(await filaDePrevia("guardar_reporte", { horas: [14, 9] })).toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("no cambia nada") });
    expect((await filaDePrevia("guardar_reporte", { grupo: null })).detalle?.resumen).toContain("grupo de alertas de Retia");

    const previa = contenido(await preparar("guardar_reporte", { hora_cierre: null }))!;
    await db.update(reportesWhatsapp).set({ destino: null });
    expect((contenido(await confirmar(previa.id as string))!.filas as Fila[])[0]).toMatchObject({ estado: "rechazada", razon: expect.stringContaining("cambió desde la vista previa") });
    expect((await fila()).horaCierre).toBe(20);
  });

  // Falla si el cierre acepta nacer sin grupo, o si apagarlo lo borra.
  it("el cierre de ventas pide grupo la primera vez y lo conserva al apagarlo", async () => {
    expect((await filaDePrevia("guardar_cierre_de_ventas", { activo: true })).se_puede_aplicar).toBe(false);
    await aplicar("guardar_cierre_de_ventas", { activo: true, grupo: GRUPO });
    await aplicar("guardar_cierre_de_ventas", { activo: false });
    expect(await db.select().from(cierresDeVentasWhatsapp)).toMatchObject([{ activo: false, destino: GRUPO }]);
  });

  // Falla si el alcance vuelve a preguntarse solo en la server action: un gerente limitado mandaría cifras de un programa ajeno.
  it("un gerente limitado no configura los envíos de un programa ajeno", async () => {
    const [limitado] = await db.select().from(users).where(eq(users.email, "limitado-532@retia.test"));
    const actor = { id: limitado.id, rol: "gerente" as const };
    await expect(guardarReporte(db, actor, otroProgramId, { activo: false, destino: GRUPO, horas: [], horaCierre: null, metricas: [] })).rejects.toMatchObject({ status: 403 });
    await expect(guardarCierreDeVentas(db, actor, otroProgramId, { activo: false, destino: GRUPO })).rejects.toMatchObject({ status: 403 });
    expect(await claves(tokens.closer)).not.toContain("guardar_reporte");
  });
});

describe("plataformas y enlaces de pago", () => {
  const enlace = (extra: Record<string, unknown> = {}) =>
    ({ plataforma: "Pasarela", nombre: "Pago completo", monto: "1200.50", moneda: "USD", url: "https://pasarela.ejemplo.com/pago/abc?t=codigo-largo", ...extra });
  const vigentes = () => db.select().from(enlacesPago).where(and(eq(enlacesPago.vigente, true), eq(enlacesPago.activo, true)));
  const rechazadaPorCambio = { estado: "rechazada", razon: expect.stringContaining("cambió desde la vista previa") };
  const alConfirmar = async (previa: Record<string, unknown>) => (contenido(await confirmar(previa.id as string))!.filas as Fila[])[0];

  beforeEach(async () => {
    const [plataforma] = await db.insert(plataformasPago).values({ nombre: "Pasarela" }).returning();
    await db.insert(plataformasPrograma).values({ plataformaId: plataforma.id, programId });
  });

  // Falla si la moneda ausente cae al USD por defecto del esquema de la app, o si un separador de miles se lee como decimal.
  it("ni la moneda ni el monto se adivinan", async () => {
    expect(texto(await preparar("crear_enlace_de_pago", enlace({ moneda: undefined })))).toContain("Opciones: USD");
    for (const monto of ["1.200.000", "1.200", "1,200", "1200,50"]) {
      expect(texto(await preparar("crear_enlace_de_pago", enlace({ monto }))), monto).toContain("sin separador de miles");
    }
    expect((await filaDePrevia("crear_enlace_de_pago", enlace())).despues).toMatchObject({ monto: "1200.50", moneda: "USD" });
  });

  // Falla si la vista previa recorta o enmascara la URL, si dos vistas previas iguales crean dos enlaces, o si se reemplaza uno que
  // otra persona ya cambió.
  it("el destino va completo y un cambio después de la vista previa rechaza la confirmación", async () => {
    const [una, otra] = [contenido(await preparar("crear_enlace_de_pago", enlace()))!, contenido(await preparar("crear_enlace_de_pago", enlace()))!];
    expect(una.texto_para_la_persona).toContain("https://pasarela.ejemplo.com/pago/abc?t=codigo-largo (dominio: pasarela.ejemplo.com)");
    expect(await alConfirmar(una)).toMatchObject({ estado: "aplicada", creados: [{ tipo: "enlace_de_pago" }] });
    expect(await alConfirmar(otra)).toMatchObject(rechazadaPorCambio);
    expect(await vigentes()).toHaveLength(1);

    const reemplazo = { enlace: "pago COMPLETO", nueva_url: "https://otro.ejemplo.com/pago" };
    const [primero, segundo] = [contenido(await preparar("reemplazar_enlace_de_pago", reemplazo))!, contenido(await preparar("reemplazar_enlace_de_pago", { ...reemplazo, nueva_url: "https://otro.ejemplo.com/b" }))!];
    expect(await alConfirmar(primero)).toMatchObject({ estado: "aplicada" });
    expect(await alConfirmar(segundo)).toMatchObject(rechazadaPorCambio);
    expect((await vigentes()).map((fila) => fila.url)).toEqual([reemplazo.nueva_url]);
    expect((await rastroDe("enlaces_pago")).every((fila) => fila.origen === "mcp" && fila.userId === gerenteId)).toBe(true);
  });

  // Falla si desvincular calla que los enlaces de la plataforma siguen cobrando, o si con dos enlaces del mismo nombre escoge uno.
  it("desvincular nombra los enlaces que siguen vivos y un nombre repetido pide el id", async () => {
    await aplicar("crear_enlace_de_pago", enlace());
    await aplicar("crear_enlace_de_pago", enlace({ monto: "300", url: "https://pasarela.ejemplo.com/pago/dos" }));
    expect((await filaDePrevia("desvincular_plataforma", { plataforma: "pasarela" })).detalle?.aviso).toContain("https://pasarela.ejemplo.com/pago/dos");
    expect(await filaDePrevia("desactivar_enlace_de_pago", { enlace: "Pago completo" }))
      .toMatchObject({ se_puede_aplicar: false, razon: expect.stringContaining("Pídelo por su id") });
    expect(await vigentes()).toHaveLength(2);
  });
});
