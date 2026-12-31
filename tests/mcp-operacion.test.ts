import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Session } from "next-auth";
import { eq } from "drizzle-orm";
import { abonos, archivos, calls, changeLog, deals, leadAnexos, leads, miembrosPrograma, programs, sources, submissions, users, usuariosProgramasAlcance } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { ContextoMcp } from "@/lib/mcp/herramientas";
import { bandejaMcp, buscarLeadsMcp, buscarMcp, fichaDeDealMcp, fichaDeLeadMcp, opcionesDeFiltrosMcp, tableroDeDealsMcp } from "@/lib/mcp/herramientas/operacion";
import { filtrosDeLeads } from "@/lib/queries/filtros-de-leads";
import { leadsDelPrograma } from "@/lib/queries/leads";
import { bandejaParaActor, fichaDeDealVisible, fichaDeLeadParaActor, tableroDeDealsParaActor } from "@/lib/queries/operacion";
import { crearBaseReutilizable } from "./helpers/base-de-prueba";
import { PROGRAMA_DE_PRUEBA } from "./helpers/programa-de-prueba";
import { FECHA_LEAD_DE_PRUEBA } from "./helpers/crear-lead-de-prueba";
import { abonoDePrueba, skuVirtualDePrueba } from "./helpers/catalogo-de-prueba";
import { sesionDeToken } from "@/lib/mcp/sesion";
import { sumarDias } from "@/lib/dias-habiles";
import { hoyEnBogota } from "@/lib/format";
import { insertarCiclosDePrueba } from "./helpers/ciclo-de-prueba";
import { ejecutarHerramienta } from "@/lib/mcp/herramientas";

let db: Db;
let cerrar: () => Promise<void>;
let vaciar: () => Promise<void>;
let programaA: string;
let closerId: string;
let otroCloserId: string;
let gerenteId: string;
let csId: string;
let paidId: string;
let leadId: string;
let dealId: string;
let dealAjenoId: string;

beforeAll(async () => ({ db, cerrar, vaciar } = await crearBaseReutilizable()));

beforeEach(async () => {
  await vaciar();
  const [a] = await db.insert(programs).values([
    { ...PROGRAMA_DE_PRUEBA, slug: "operacion-a", nombre: "Operación A" },
    { ...PROGRAMA_DE_PRUEBA, slug: "operacion-b", nombre: "Operación B" },
  ]).returning();
  programaA = a.id;
  const [closer, otro, gerente, cs, paid] = await db.insert(users).values([
    { email: "closer-operacion@retia.test", nombre: "Closer", rol: "closer", closerId: "Closer" },
    { email: "otro-operacion@retia.test", nombre: "Otro", rol: "closer", closerId: "Otro" },
    { email: "gerente-operacion@retia.test", nombre: "Gerente", rol: "gerente" },
    { email: "cs-operacion@retia.test", nombre: "CS", rol: "customer_success" },
    { email: "paid-operacion@retia.test", nombre: "Paid", rol: "paid_trafficker" },
  ]).returning();
  closerId = closer.id;
  otroCloserId = otro.id;
  gerenteId = gerente.id;
  csId = cs.id;
  paidId = paid.id;
  await db.insert(miembrosPrograma).values([
    { userId: closerId, programId: programaA },
    { userId: otroCloserId, programId: programaA },
    { userId: csId, programId: programaA },
  ]);
  await db.insert(usuariosProgramasAlcance).values({ userId: paidId, programId: programaA });
  const [cohorte] = await insertarCiclosDePrueba(db, {
    programId: programaA,
    codigo: "A1",
    metaCupos: 10,
    fechaInicioVentas: "2026-10-01",
    // La cohorte A1 tiene que seguir vendiendo el día en que corre el test: con un cierre fijo
    // (era 2026-12-01) "cohorte_activa" quedó en null el 2-dic y el CI de main se puso rojo.
    fechaCierreVentas: sumarDias(hoyEnBogota(), 60),
    fechaInicioClases: sumarDias(hoyEnBogota(), 61),
  });
  await skuVirtualDePrueba(db, cohorte.id);
  const [fuente] = await db.insert(sources).values({ programId: programaA, nombre: "Formulario" }).returning();
  const [lead, leadAjeno] = await db.insert(leads).values([
    { fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "ana@retia.test", nombre: "Ana", telefono: "3001234567" },
    { fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "beto@retia.test", nombre: "Beto" },
  ]).returning();
  leadId = lead.id;
  const [envio] = await db.insert(submissions).values({
    leadId,
    sourceId: fuente.id,
    token: "ana",
    fechaEnvio: new Date("2026-11-01T12:00:00-05:00"),
    respuestas: { Calendly: "https://calendly.test/secreto", Necesidad: "Vender más" },
  }).returning();
  const [propio, ajeno] = await db.insert(deals).values([
    { programId: programaA, leadId, submissionOrigenId: envio.id, cohortId: cohorte.id, ownerUserId: closerId, etapa: "agendado" },
    { programId: programaA, leadId: leadAjeno.id, cohortId: cohorte.id, ownerUserId: otroCloserId, etapa: "agendado" },
  ]).returning();
  dealId = propio.id;
  dealAjenoId = ajeno.id;
  await db.insert(calls).values({
    programId: programaA,
    dealId,
    closerUserId: closerId,
    resultado: "agendada",
    fechaAgenda: new Date("2020-01-01T12:00:00-05:00"),
    emailLead: "ana@retia.test",
    origen: "calendly",
  });
}, 60_000);

afterAll(async () => cerrar());

function contexto(userId: string, rol: ContextoMcp["rol"]): ContextoMcp {
  const session = {
    user: {
      id: userId,
      email: `${rol}@retia.test`,
      name: rol,
      rol,
      operaComoCloser: false,
      closerId: rol === "closer" ? "Closer" : null,
      alcanceLimitado: rol === "closer" || rol === "customer_success",
    },
  } as Session;
  return { db, session, rol, tokenId: crypto.randomUUID(), escritura: false };
}

describe("herramientas MCP de operación", () => {
  it("buscar_leads conserva filtros y paginación de la función de la página", async () => {
    const entrada = { programa: "operacion-a", tamano_de_pagina: 50, q: "ana", deal: "con" as const, pagina: 1 };
    const directo = await leadsDelPrograma(db, programaA, { ...filtrosDeLeads(entrada, 0).filtro, porPagina: 50 });
    const salida = await ejecutarHerramienta(buscarLeadsMcp, contexto(gerenteId, "gerente"), entrada);
    const filas = salida.estructurado.filas as { id_de_la_persona: string; enlace_de_la_persona: string }[];
    expect(filas.map((fila) => fila.id_de_la_persona)).toEqual(directo.filas.map((fila) => fila.id));
    expect(filas[0]?.enlace_de_la_persona).toMatch(`/p/operacion-a/leads/${leadId}`);
    expect(buscarLeadsMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    // Falla si buscar_leads vuelve a responder sin declarar los filtros que recortan su total.
    expect(salida.estructurado.filtros_aplicados).toEqual([
      { campo: "q", id: "ana", nombre: "ana", origen: "pedido" },
      { campo: "deal", id: "con", nombre: "con", origen: "pedido" },
    ]);
    expect(JSON.stringify(salida.estructurado)).not.toMatch(/"(?:leadQuality|leadValue|fechaUltimaAplicacion|numAplicaciones|tieneDeal|soloParciales|correosSinConfirmar|haySiguiente|canal)"\s*:/);
  });

  // Atrapa: `q` era obligatorio y el MCP no podía listar la base como la pantalla Leads (551).
  it("buscar_leads sin texto lista la base del programa con los demás filtros, también a un closer", async () => {
    const entrada = { programa: "operacion-a", deal: "con" as const, pagina: 1 };
    const directo = await leadsDelPrograma(db, programaA, { ...filtrosDeLeads(entrada, 0).filtro, porPagina: 50 });
    const salida = await ejecutarHerramienta(buscarLeadsMcp, contexto(closerId, "closer"), buscarLeadsMcp.entrada.parse(entrada));
    const filas = salida.estructurado.filas as { id_de_la_persona: string }[];
    expect(filas.length).toBeGreaterThan(0);
    expect(filas.map((fila) => fila.id_de_la_persona)).toEqual(directo.filas.map((fila) => fila.id));
    expect(salida.texto).toContain("leads encontrados");
  });

  // Falla si una lista resuelve «Desde el inicio» sin la cohorte: caía a Hoy y buscar_leads respondía 0 personas.
  it("buscar_leads y tablero_de_deals resuelven desde_el_inicio con la cohorte activa, como el Hub", async () => {
    const hoy = hoyEnBogota();
    const fecha = { campo: "fecha", nombre: expect.stringMatching(new RegExp(`, 2026-10-01 a ${hoy}$`)) };
    const leadsSalida = await ejecutarHerramienta(buscarLeadsMcp, contexto(gerenteId, "gerente"), buscarLeadsMcp.entrada.parse({ programa: "operacion-a", periodo: "desde_el_inicio" }));
    expect(leadsSalida.estructurado.filtros_aplicados).toContainEqual(expect.objectContaining(fecha));
    const tablero = await ejecutarHerramienta(tableroDeDealsMcp, contexto(gerenteId, "gerente"), tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", periodo: "desde_el_inicio" }));
    expect(tablero.estructurado.filtros_aplicados).toContainEqual(expect.objectContaining(fecha));
  });

  it("un closer no puede forjar un programa fuera de sus membresías", async () => {
    await expect(ejecutarHerramienta(buscarLeadsMcp, contexto(closerId, "closer"), {
      programa: "operacion-b", tamano_de_pagina: 50, q: "ana", pagina: 1,
    })).rejects.toThrow("No existe ese programa");
  });

  it("ficha_de_lead enlaza solo los deals que la persona puede abrir (ADR 0154)", async () => {
    const enlaceDelDeal = async (userId: string) => {
      const salida = await ejecutarHerramienta(fichaDeLeadMcp, contexto(userId, "closer"), fichaDeLeadMcp.entrada.parse({ programa: "operacion-a", id: leadId }));
      expect(fichaDeLeadMcp.salida.safeParse(salida.estructurado).success).toBe(true);
      const ficha = salida.estructurado.ficha as { deals: { enlace: string | null }[]; deals_de_otros: Record<string, unknown>[] };
      return { enlaces: ficha.deals.map((d) => d.enlace), deOtros: ficha.deals_de_otros };
    };
    expect(await enlaceDelDeal(closerId)).toEqual({ enlaces: [expect.stringContaining(dealId)], deOtros: [] });
    // Falla si el deal de otro closer vuelve a salir entre los deals (con enlace o sin él) en vez de en deals_de_otros, sin enlace.
    const delOtro = await enlaceDelDeal(otroCloserId);
    expect(delOtro.enlaces).toEqual([]);
    expect(delOtro.deOtros).toEqual([expect.not.objectContaining({ enlace: expect.anything() })]);
  });

  // Falla si la cédula, un anexo o un comprobante salen del servidor hacia el rol `consulta` por una ficha, o si buscar unos
  // dígitos de la cédula le confirma de quién es. La ficha del MCP y la de la app leen la misma función.
  it("consulta no recibe la cédula ni los archivos en ninguna ficha, ni encuentra a nadie por su cédula; gerencia sí", async () => {
    const enlace = "https://comprobantes.retia.test/recibo";
    await db.update(leads).set({ cedula: "1020304050" }).where(eq(leads.id, leadId));
    await db.insert(leadAnexos).values({ leadId, programId: programaA, nota: "Nota con el RUT", creadoPor: gerenteId });
    await abonoDePrueba(db, [{ dealId, programId: programaA, fecha: "2026-10-01", monto: "100", moneda: "USD", comprobanteUrl: enlace }]);
    const [abono] = await db.select().from(abonos).where(eq(abonos.dealId, dealId));
    await db.insert(changeLog).values({ tabla: "abonos", registroId: abono.id, campo: "comprobanteUrl", valorNuevo: enlace, userId: gerenteId });
    const [externo] = await db.insert(users).values({ email: "consulta-operacion@retia.test", nombre: "Consulta", rol: "consulta" }).returning();
    const recibe = async (ctx: ContextoMcp) => {
      const programa = "operacion-a";
      const actor = { userId: ctx.session.user.id, rol: ctx.rol, operaComoCloser: false };
      const fichas = JSON.stringify([
        await ejecutarHerramienta(fichaDeLeadMcp, ctx, fichaDeLeadMcp.entrada.parse({ programa, id: leadId })),
        await ejecutarHerramienta(fichaDeDealMcp, ctx, fichaDeDealMcp.entrada.parse({ programa, id: dealId })),
        await fichaDeLeadParaActor(db, programaA, leadId, actor),
        await fichaDeDealVisible(db, programaA, dealId, ctx.session, ctx.rol),
      ]);
      const busquedas = JSON.stringify([
        (await ejecutarHerramienta(buscarMcp, ctx, buscarMcp.entrada.parse({ programa, texto: "020304" }))).estructurado,
        (await ejecutarHerramienta(buscarLeadsMcp, ctx, buscarLeadsMcp.entrada.parse({ programa, q: "020304" }))).estructurado,
        (await ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa, q: "020304" }))).estructurado,
      ]);
      return ["1020304050", "Nota con el RUT", enlace].map((dato) => fichas.includes(dato)).concat(busquedas.includes(leadId));
    };
    expect(await recibe(contexto(gerenteId, "gerente"))).toEqual([true, true, true, true]);
    expect(await recibe(contexto(externo.id, "consulta"))).toEqual([false, false, false, false]);
  });

  // Falla si un closer vuelve a recibir el detalle del deal de otro closer (llamadas, compras) o deja de saber de quién es,
  // o si buscar, buscar_leads y ficha_de_lead lo nombran distinto (decisión 2 del 561).
  it("el deal de otro closer se nombra con su dueño, sin enlace ni detalle, igual en buscar, buscar_leads y ficha_de_lead", async () => {
    const ctx = contexto(otroCloserId, "closer");
    const ficha = (await ejecutarHerramienta(fichaDeLeadMcp, ctx, fichaDeLeadMcp.entrada.parse({ programa: "operacion-a", id: leadId }))).estructurado.ficha as { deals: unknown[]; deals_de_otros: Record<string, unknown>[]; compras: unknown[] };
    expect(ficha.deals).toEqual([]);
    // Falla si al deal de otro closer se le cuela cualquier campo además de etapa y dueño (id, pendiente, cohorte, envío, fechas, anulación).
    expect(ficha.deals_de_otros).toEqual([{ etapa: { clave: "agendado", nombre: expect.any(String) }, dueno: "Closer" }]);
    expect(ficha.compras).toEqual([]);
    const directo = await fichaDeLeadParaActor(db, programaA, leadId, { userId: otroCloserId, rol: "closer", operaComoCloser: false });
    expect(directo!.dealsDeOtros.map((deal) => Object.keys(deal).sort())).toEqual([["dueno", "etapa"]]);
    expect(JSON.stringify(ficha)).not.toContain(dealId);
    const busqueda = await ejecutarHerramienta(buscarMcp, ctx, buscarMcp.entrada.parse({ texto: "ana", programa: "operacion-a" }));
    const persona = (busqueda.estructurado.programas as { filas: Record<string, unknown>[] }[])[0]!.filas[0]!;
    expect(persona.deals).toEqual([]);
    expect(persona.deals_de_otros).toEqual([{ etapa: { clave: "agendado", nombre: expect.any(String) }, dueno: "Closer" }]);
    expect(JSON.stringify(persona)).not.toContain(dealId);
    // Falla si pedir campos de deal esconde el deal de otro closer y la persona parece libre.
    const conCampos = await ejecutarHerramienta(buscarMcp, ctx, buscarMcp.entrada.parse({ texto: "ana", programa: "operacion-a", campos: ["nombre", "etapa"] }));
    expect((conCampos.estructurado.programas as { filas: Record<string, unknown>[] }[])[0]!.filas[0]!.deals_de_otros).toEqual(persona.deals_de_otros);
    const leadsDelCloser = await ejecutarHerramienta(buscarLeadsMcp, ctx, buscarLeadsMcp.entrada.parse({ programa: "operacion-a", q: "ana" }));
    expect((leadsDelCloser.estructurado.filas as unknown[])[0]).toMatchObject({ estado_del_deal: { clave: "agendado" }, dueno_del_deal: "Closer" });
  });

  // Falla si «Opera como closer» le quita a Customer Success las llamadas, compras o abonos del deal de un closer (ADR 0154: la marca suma).
  it("Customer Success con «Opera como closer» conserva el detalle del deal de otro closer", async () => {
    const directo = await fichaDeLeadParaActor(db, programaA, leadId, { userId: csId, rol: "customer_success", operaComoCloser: true });
    expect(directo!.dealsAjenos.size).toBe(0);
    expect(directo!.dealsDeOtros).toEqual([]);
    expect(directo!.ficha.deals.map((deal) => deal.id)).toContain(dealId);
    expect(directo!.ficha.deals.find((deal) => deal.id === dealId)!.llamadas).toEqual(expect.any(Number));
  });

  // Falla si customer success abre la lista Leads en la app y Claude se la niega, o si sus opciones de filtros no son las de Leads.
  it("customer success lista los leads de su programa y recibe los filtros de Leads", async () => {
    const ctx = contexto(csId, "customer_success");
    expect(buscarLeadsMcp.puede(ctx)).toBe(true);
    const salida = await ejecutarHerramienta(buscarLeadsMcp, ctx, buscarLeadsMcp.entrada.parse({ programa: "operacion-a" }));
    expect((salida.estructurado.filas as { id_de_la_persona: string }[]).map((fila) => fila.id_de_la_persona)).toContain(leadId);
    const opciones = await ejecutarHerramienta(opcionesDeFiltrosMcp, ctx, opcionesDeFiltrosMcp.entrada.parse({ programa: "operacion-a" }));
    expect(opciones.estructurado.de).toBe("leads");
  });

  it("ficha_de_lead aplica la misma proyección básica de Customer Success", async () => {
    const ctx = contexto(csId, "customer_success");
    const directo = await fichaDeLeadParaActor(db, programaA, leadId, { userId: csId, rol: "customer_success", operaComoCloser: false });
    const salida = await ejecutarHerramienta(fichaDeLeadMcp, ctx, fichaDeLeadMcp.entrada.parse({ programa: "operacion-a", id: leadId, detalle: "completa" }));
    const ficha = salida.estructurado.ficha as { envios: Record<string, unknown>[]; deals: Record<string, unknown>[]; enlace: string };
    expect(salida.estructurado.basico).toBe(true);
    // Falla si pedir detalle completa a un rol básico devuelve la compacta sin avisarlo.
    expect(salida.estructurado.detalle_solicitado_no_disponible).toBe(true);
    expect(ficha.envios).toHaveLength(directo!.ficha.envios.length);
    expect(JSON.stringify(ficha)).not.toContain("calendly.test/secreto");
    expect(ficha.envios.every((envio) => !("campos" in envio) && !("cambios" in envio))).toBe(true);
    expect(ficha.deals.every((deal) => "dueno" in deal)).toBe(true);
    expect(JSON.stringify(ficha)).not.toMatch(/"closer"\s*:/);
    expect(fichaDeLeadMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    expect(JSON.stringify(salida.estructurado)).not.toMatch(/"(?:dealId|leadId|programId|leadQuality|leadValue|ownerNombre|enlaceLead)"\s*:/);
    const compacta = await ejecutarHerramienta(fichaDeLeadMcp, ctx, fichaDeLeadMcp.entrada.parse({ programa: "operacion-a", id: leadId }));
    expect(JSON.stringify((compacta.estructurado.ficha as { envios: unknown[] }).envios)).not.toMatch(/"(?:campos|cambios)"\s*:/);
    const gerencia = await ejecutarHerramienta(fichaDeLeadMcp, contexto(gerenteId, "gerente"), fichaDeLeadMcp.entrada.parse({ programa: "operacion-a", id: leadId, detalle: "completa" }));
    expect((gerencia.estructurado.ficha as { deals: Record<string, unknown>[] }).deals[0]).toHaveProperty("dueno", "Closer");
  });

  it("ficha_de_deal conserva la ficha visible y oculta como 404 el deal de otro dueño", async () => {
    const ctx = contexto(closerId, "closer");
    const directo = await fichaDeDealVisible(db, programaA, dealId, ctx.session, "closer");
    const salida = await ejecutarHerramienta(fichaDeDealMcp, ctx, fichaDeDealMcp.entrada.parse({ programa: "operacion-a", id: dealId }));
    expect((salida.estructurado.ficha as { id_del_deal: string }).id_del_deal).toBe(directo!.ficha.dealId);
    expect(fichaDeDealMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    expect(JSON.stringify(salida.estructurado)).not.toMatch(/"(?:dealId|leadId|programId|leadQuality|leadValue|ownerNombre|enlaceLead)"\s*:/);
    await expect(ejecutarHerramienta(fichaDeDealMcp, ctx, fichaDeDealMcp.entrada.parse({ programa: "operacion-a", id: dealAjenoId })))
      .rejects.toThrow("No existe el deal.");
  });

  // Falla si la bitácora no es la del Historial que esa persona ve en la app, o si recorta sin decir que hay más.
  it("ficha_de_deal trae los 30 eventos más recientes del Historial y dice que hay más", async () => {
    const ctx = contexto(closerId, "closer");
    await db.insert(changeLog).values(Array.from({ length: 31 }, (_, i) => ({
      tabla: "deals", registroId: dealId, campo: "acuerdoPago", valorAnterior: `Acuerdo ${i}`, valorNuevo: `Acuerdo ${i + 1}`,
      origen: "app" as const, userId: closerId, detectadoEn: new Date(Date.UTC(2026, 10, 1, 12, i)),
    })));
    const historial = (await fichaDeDealVisible(db, programaA, dealId, ctx.session, "closer"))!.ficha.log;
    const salida = await ejecutarHerramienta(fichaDeDealMcp, ctx, fichaDeDealMcp.entrada.parse({ programa: "operacion-a", id: dealId }));
    const { bitacora } = salida.estructurado.ficha as { bitacora: { eventos: { evento_id: string }[] } };
    expect(bitacora).toMatchObject({ total: historial.length, hay_mas: true });
    expect(bitacora.eventos.map((evento) => evento.evento_id)).toEqual(historial.slice(0, 30).map((evento) => evento.id));
  });

  it("tablero_de_deals conserva el resultado paginado y declara filtros sin mezclar opciones", async () => {
    const ctx = contexto(closerId, "closer");
    const directo = await tableroDeDealsParaActor(db, programaA, ctx.session, { q: "ana", vista: "todo" });
    const salida = await ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", q: "ana", vista: "todo" }));
    const tablero = salida.estructurado.tablero as { total: number; columnas: { tarjetas: { id_del_deal: string; enlace: string }[] }[] };
    expect(tablero.total).toBe(directo.tablero.total);
    expect(salida.estructurado).toMatchObject({ pagina: 1, hay_otra_pagina: false });
    expect(salida.estructurado).not.toHaveProperty("opciones");
    // Falla si un filtro que recorta el total (búsqueda, vista) vuelve a faltar en filtros_aplicados.
    expect(salida.estructurado.filtros_aplicados).toEqual([
      { campo: "q", id: "ana", nombre: "ana", origen: "pedido" },
      { campo: "vista", id: "todo", nombre: "todo", origen: "pedido" },
    ]);
    expect(tablero.columnas.flatMap((c) => c.tarjetas).map((t) => t.id_del_deal)).toEqual([dealId]);
    // Falla si el dueño de otro closer se declara «pedido» cuando el alcance del closer lo reemplaza por sus propios deals.
    const ajeno = await ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", dueno: otroCloserId }));
    expect(ajeno.estructurado.filtros_aplicados).toContainEqual(expect.objectContaining({ campo: "dueno", id: closerId, origen: "acotado_al_alcance" }));
    expect(ajeno.estructurado.filtros).toMatchObject({ dueno: closerId });
    expect(tableroDeDealsMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    expect(JSON.stringify(salida.estructurado)).not.toMatch(/"(?:dealId|leadId|ownerUserId|leadQuality|leadValue|enlaceLead)"\s*:/);
  });

  it("un developer con vista de closer ve solo lo de su alcance en buscar, tablero_de_deals y ficha_de_deal (404 en el deal ajeno), sin leer cookies", async () => {
    // Bug del 474: con sesión real de developer, `alcanceDeDeals(session)` llamaba a cookies() y, fuera de una request de Next,
    // reventaba ("cookies was called outside a request scope"). El alcance sale ahora de contexto.rol.
    const [dev] = await db.insert(users).values({ email: "dev-operacion@retia.test", nombre: "Dev", rol: "developer" }).returning();
    await db.insert(miembrosPrograma).values({ userId: dev.id, programId: programaA });
    const como = async (vista?: string) => {
      const { session, rol } = await sesionDeToken(db, { userId: dev.id, scope: "lectura", vista });
      return { db, session, rol, tokenId: crypto.randomUUID(), escritura: false } satisfies ContextoMcp;
    };
    const idsDeBuscar = async (ctx: ContextoMcp) => {
      const salida = await ejecutarHerramienta(buscarMcp, ctx, buscarMcp.entrada.parse({ texto: "ana", programa: "operacion-a" }));
      return JSON.stringify(salida.estructurado.programas);
    };
    const idsDeTablero = async (ctx: ContextoMcp) => {
      const salida = await ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", vista: "todo" }));
      return (salida.estructurado.tablero as { columnas: { tarjetas: { id_del_deal: string }[] }[] }).columnas.flatMap((c) => c.tarjetas).map((t) => t.id_del_deal);
    };
    const comoCloser = await como("closer");
    expect(comoCloser.rol).toBe("closer");
    await expect(ejecutarHerramienta(fichaDeDealMcp, comoCloser, fichaDeDealMcp.entrada.parse({ programa: "operacion-a", id: dealId }))).rejects.toThrow("No existe el deal.");
    expect(await idsDeBuscar(comoCloser)).not.toContain(dealId);
    expect(await idsDeTablero(comoCloser)).toEqual([]);
    const completo = await como();
    await expect(ejecutarHerramienta(fichaDeDealMcp, completo, fichaDeDealMcp.entrada.parse({ programa: "operacion-a", id: dealId }))).resolves.toBeTruthy();
    expect(await idsDeBuscar(completo)).toContain(dealId);
    expect((await idsDeTablero(completo)).sort()).toEqual([dealId, dealAjenoId].sort());
  });

  it("resuelve dueño por nombre o id, falla de forma accionable y separa las opciones", async () => {
    const ctx = contexto(gerenteId, "gerente");
    const porNombre = await ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", dueno: "Closer" }));
    const porId = await ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", dueno: closerId }));
    expect((porNombre.estructurado.tablero as { total: number }).total).toBe((porId.estructurado.tablero as { total: number }).total);
    await expect(ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", dueno: "Nadie" }))).rejects.toThrow(/Opciones:/);
    const opciones = await ejecutarHerramienta(opcionesDeFiltrosMcp, ctx, opcionesDeFiltrosMcp.entrada.parse({ programa: "operacion-a" }));
    expect(opciones.estructurado.opciones).toMatchObject({ duenos: expect.arrayContaining([expect.objectContaining({ id: closerId, nombre: "Closer" })]), cohorte_activa: expect.objectContaining({ codigo: "A1" }) });
    expect(opciones.estructurado.opciones).not.toHaveProperty("owners");
    // Falla si el inicio de clases vuelve suelto y en camelCase, donde se leía como inicio de la venta (557, H-MET-25).
    expect(opciones.estructurado.opciones).not.toHaveProperty("inicioDeLaCohorteActiva");
    expect(opciones.estructurado.opciones).toMatchObject({ cohorte_activa: expect.objectContaining({ inicio_de_clases: expect.anything() }) });
    expect(opcionesDeFiltrosMcp.salida.safeParse(opciones.estructurado).success).toBe(true);
  });

  // Atrapa: un canal, SKU o valor que no existe vaciaba el tablero sin aviso (554, hallazgo 9).
  it("tablero_de_deals rechaza un canal, SKU o valor que no existe con las opciones de su selector", async () => {
    const ctx = contexto(gerenteId, "gerente");
    for (const campo of ["canal", "sku", "nombre_sku", "valor"] as const) {
      await expect(ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", [campo]: "no-existe" })))
        .rejects.toMatchObject({ status: 422, message: expect.stringContaining("Opciones:") });
    }
    // Falla si una etapa fuera de la vista devuelve un tablero vacío en vez de decir qué columnas tiene la vista.
    await expect(ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", vista: "llamada", etapa: "contactado" })))
      .rejects.toMatchObject({ status: 422, message: expect.stringContaining("Sus columnas: agendado") });
  });

  it("opciones de filtros proyecta dimensiones comerciales por rol", async () => {
    const pedir = (userId: string, rol: ContextoMcp["rol"], de: "tablero" | "hechos") =>
      ejecutarHerramienta(opcionesDeFiltrosMcp, contexto(userId, rol), opcionesDeFiltrosMcp.entrada.parse({ programa: "operacion-a", de }));
    // Falla si pauta vuelve a recibir las opciones del tablero, una herramienta que su rol no tiene, o si pedirlas sin `de`
    // le falla en vez de darle hechos.
    await expect(pedir(paidId, "paid_trafficker", "tablero")).rejects.toMatchObject({ status: 403, causa: "opciones_por_rol" });
    const sinFamilia = await ejecutarHerramienta(opcionesDeFiltrosMcp, contexto(paidId, "paid_trafficker"), opcionesDeFiltrosMcp.entrada.parse({ programa: "operacion-a" }));
    expect(sinFamilia.estructurado.de).toBe("hechos");
    expect((await pedir(gerenteId, "gerente", "tablero")).estructurado.opciones).toHaveProperty("duenos");
    const paid = (await pedir(paidId, "paid_trafficker", "hechos")).estructurado.opciones as Record<string, unknown>;
    expect(paid).not.toHaveProperty("duenos");
    const gerente = (await pedir(gerenteId, "gerente", "hechos")).estructurado.opciones as Record<string, unknown>;
    expect(gerente).toHaveProperty("duenos");
    for (const hecho of Object.values(paid.hechos as Record<string, { dimensiones: string[] }>)) {
      expect(hecho.dimensiones).not.toContain("dueno");
      expect(hecho.dimensiones).not.toContain("registrado_por");
    }
    expect((gerente.hechos as Record<string, { dimensiones: string[] }>).abono.dimensiones).toEqual(expect.arrayContaining(["dueno", "registrado_por"]));
  });

  it("un dueño ambiguo falla con ambos ids y declara el dueño pedido", async () => {
    const [duplicado] = await db.insert(users).values({ email: "closer-duplicado@retia.test", nombre: "Closer", rol: "closer", closerId: "Closer duplicado" }).returning();
    const [persona] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "duplicado@retia.test", nombre: "Duplicado" }).returning();
    await db.insert(deals).values({ programId: programaA, leadId: persona.id, ownerUserId: duplicado.id, etapa: "contactado" });
    const ctx = contexto(gerenteId, "gerente");
    await expect(ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", dueno: "Closer" })))
      .rejects.toThrow(new RegExp(`${closerId}.*${duplicado.id}|${duplicado.id}.*${closerId}`));
    const pedido = await ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", dueno: closerId }));
    expect(pedido.estructurado.filtros_aplicados).toEqual(expect.arrayContaining([
      expect.objectContaining({ campo: "dueno", id: closerId, origen: "pedido" }),
    ]));
  });

  it("omitir cohorte equivale a pedir todas y un ciclo explícito sigue filtrando", async () => {
    const [otra] = await insertarCiclosDePrueba(db, {
      programId: programaA, codigo: "A0", metaCupos: 10,
      fechaInicioVentas: "2026-07-01", fechaCierreVentas: "2026-08-01", fechaInicioClases: "2026-08-02", });
    const [persona] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "otra-cohorte@retia.test", nombre: "Otra cohorte" }).returning();
    await db.insert(deals).values({ programId: programaA, leadId: persona.id, cohortId: otra.id, ownerUserId: closerId, etapa: "contactado" });
    const ctx = contexto(gerenteId, "gerente");
    const predeterminado = await ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a" }));
    const todas = await ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", cohorte: "todas" }));
    const ciclo = await ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", cohorte: otra.id }));
    expect(predeterminado.estructurado.tablero).toEqual(todas.estructurado.tablero);
    expect(ciclo.estructurado.tablero).toMatchObject({ total: 1 });
    // Falla si la tarjeta vuelve a decir la cohorte con su uuid en vez del código que muestra la ficha (554, hallazgo 16).
    const tarjetas = (ciclo.estructurado.tablero as { columnas: { tarjetas: { cohorte?: string | null }[] }[] }).columnas.flatMap((columna) => columna.tarjetas);
    expect(tarjetas.map((tarjeta) => tarjeta.cohorte)).toEqual(["A0"]);
    expect((predeterminado.estructurado.tablero as { total: number }).total).toBeGreaterThan(1);
  });

  it("bandeja conserva el alcance y las secciones de la composición de página", async () => {
    const ctx = contexto(closerId, "closer");
    const directo = await bandejaParaActor(db, programaA, ctx.session, "closer");
    const salida = await ejecutarHerramienta(bandejaMcp, ctx, bandejaMcp.entrada.parse({ programa: "operacion-a" }));
    const llamadas = salida.estructurado.llamadas_por_registrar as { id_del_deal: string; enlace: string }[];
    expect(llamadas.map((fila) => fila.id_del_deal)).toEqual(directo!.inbox.llamadasDeHoy.map((fila) => fila.dealId));
    expect(llamadas[0]?.enlace).toMatch(`/p/operacion-a/deals/${dealId}`);
    expect(bandejaMcp.salida.safeParse(salida.estructurado).success).toBe(true);
    expect(JSON.stringify(salida.estructurado)).not.toMatch(/"(?:dealId|leadId|unclaimed|pendienteSetteo|llamadasSueltas|llamadasDeHoy|llamadasSinCloser|saldoLegible|enlaceLead)"\s*:/);
  });

  // Falla si los filtros de atención se aplican después de paginar o no recortan el total (H-OPE-11, H-CLO-5).
  it("bandeja filtra atención por motivo y por antigüedad máxima antes de contar", async () => {
    const ctx = contexto(gerenteId, "gerente");
    const directo = (await bandejaParaActor(db, programaA, ctx.session, "gerente"))!.inbox.atencion;
    const pedir = async (filtro: Record<string, unknown>) => (await ejecutarHerramienta(bandejaMcp, ctx, bandejaMcp.entrada.parse({ programa: "operacion-a", seccion: "atencion", tamano_de_pagina: 200, ...filtro }))).estructurado as { atencion: { id_del_deal: string; motivo: string }[]; paginacion: { totales: { atencion: number } } };
    const estancados = await pedir({ motivo: ["estancado"] });
    expect(estancados.atencion.map((fila) => fila.id_del_deal)).toEqual(directo.filter((fila) => fila.motivo === "estancado").map((fila) => fila.dealId));
    expect(estancados.paginacion.totales.atencion).toBe(estancados.atencion.length);
    const recientes = await pedir({ antiguedad_maxima: 1 });
    expect(recientes.atencion.map((fila) => fila.id_del_deal)).toEqual(directo.filter((fila) => fila.diasSinActividad === null || fila.diasSinActividad <= 1).map((fila) => fila.dealId));
  });

  // Falla si la ficha vuelve a decir que un abono no tiene comprobante cuando el comprobante es un archivo subido (H-ACM-11).
  it("ficha_de_deal dice si cada abono tiene comprobante, también cuando es un archivo subido", async () => {
    const [persona] = await db.insert(leads).values({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: "comprobante@retia.test", nombre: "Comprobante" }).returning();
    const [conAbonos] = await db.insert(deals).values({ programId: programaA, leadId: persona.id, ownerUserId: closerId, etapa: "atendido" }).returning();
    const [archivo] = await db.insert(archivos).values({ programId: programaA, ruta: "comprobantes/560.png", tipoMime: "image/png", bytes: 8, subidoPorUserId: closerId }).returning();
    await abonoDePrueba(db, [
      { dealId: conAbonos.id, programId: programaA, fecha: "2026-10-01", monto: "100", moneda: "USD", comprobanteArchivoId: archivo.id },
      { dealId: conAbonos.id, programId: programaA, fecha: "2026-10-02", monto: "50", moneda: "USD" },
    ]);
    const salida = await ejecutarHerramienta(fichaDeDealMcp, contexto(closerId, "closer"), fichaDeDealMcp.entrada.parse({ programa: "operacion-a", id: conAbonos.id }));
    const abonos = (salida.estructurado.ficha as { abonos: { fecha: string; comprobante: string | null; tiene_comprobante: boolean }[] }).abonos;
    expect(abonos.map((abono) => [abono.fecha, abono.comprobante, abono.tiene_comprobante]).sort()).toEqual([["2026-10-01", null, true], ["2026-10-02", null, false]]);
  });

  // Falla si opciones_de_filtros vuelve a repetir calidades o valores, o a listar dueños distintos de los que acepta el filtro
  // de dueño y nombra su error (H-OPE-9, H-OPE-10, H-HEC-10).
  it("opciones_de_filtros da calidades sin repetir y los mismos dueños que el error del filtro", async () => {
    const [miembro] = await db.insert(users).values({ email: "sin-deals-operacion@retia.test", nombre: "Miembro sin deals", rol: "closer", closerId: "Miembro sin deals" }).returning();
    await db.insert(miembrosPrograma).values({ userId: miembro.id, programId: programaA });
    const personas = await db.insert(leads).values([1, 2].map((n) => ({ fechaPrimeraAplicacion: FECHA_LEAD_DE_PRUEBA, programId: programaA, emailNormalizado: `calidad-${n}@retia.test`, leadQuality: "High", leadValue: `V${n}` }))).returning();
    await db.insert(deals).values(personas.map((persona) => ({ programId: programaA, leadId: persona.id, etapa: "contactado" as const })));
    const ctx = contexto(gerenteId, "gerente");
    for (const de of ["tablero", "hechos"] as const) {
      const opciones = (await ejecutarHerramienta(opcionesDeFiltrosMcp, ctx, opcionesDeFiltrosMcp.entrada.parse({ programa: "operacion-a", de }))).estructurado.opciones as { duenos: { nombre: string }[]; leadQualities?: string[] };
      expect(opciones.duenos.map((d) => d.nombre)).toContain("Miembro sin deals");
      if (de === "tablero") expect(opciones.leadQualities!.filter((v) => v === "High")).toEqual(["High"]);
    }
    await expect(ejecutarHerramienta(tableroDeDealsMcp, ctx, tableroDeDealsMcp.entrada.parse({ programa: "operacion-a", dueno: "Nadie" }))).rejects.toThrow(/Miembro sin deals/);
  });
});
