import { and, asc, count, desc, eq, inArray, isNull } from "drizzle-orm";
import { calls, cohorts, dealLineas, deals, leadContactos, leads, skus, sources, submissions, users } from "@/lib/db/schema";
import type { Db } from "@/lib/db/tipos";
import type { EtapaDeal, PendienteDeal } from "@/lib/deals/etapas";
import { incluyendoAnulados, vigente } from "@/lib/queries/vigente";
import { columnasDelEnvioConRespuestas, utmsDelEnvio } from "@/lib/atribucion/utm-del-envio";
import { resolverCanal } from "@/lib/atribucion/canal";

/**
 * La ficha del Lead (ticket 073): de una persona dentro de un programa, **todo lo que dijo y
 * cuando lo dijo**. Es el historial de la ficha del lead.
 *
 * - **El programa es frontera** (ADR 0043): recibe `programId` Y `leadId`; un lead de otro
 *   programa devuelve `null`, igual que uno inexistente, y la ruta responde 404 sin decir cual.
 * - **Los envios van en el orden en que llegaron, no por fecha** (ADR 0036): por `created_at`,
 *   porque los parciales de Typeform llevan una fecha placeholder.
 * - **El diff entre envios distingue "no habia" de "vacio"**: una columna que el formulario no
 *   tenia cuando se lleno el envio viejo no es una respuesta en blanco. `respuestas` guarda el
 *   encabezado como llave, asi que una llave ausente es justo eso: la pregunta no existia.
 * - **Los deals cerrados y los anulados se ven** (ADR 0037, ADR 0026 punto 4), marcados. Es una
 *   ficha, no una metrica: `incluyendoAnulados(deals)`.
 * - Solo lectura. Lo que viene del formulario lo manda el formulario (ADR 0004).
 */

/** El valor de un campo en UN envio. "no_habia" = la pregunta no existia en ese envio. */
export type ValorDeCampo = { tipo: "no_habia" } | { tipo: "vacio" } | { tipo: "valor"; texto: string };

export interface CampoDelEnvio {
  /** La llave con la que se compara: el encabezado tal como llego, o el nombre del campo promovido. */
  campo: string;
  valor: ValorDeCampo;
}

export interface DiferenciaEntreEnvios {
  campo: string;
  antes: ValorDeCampo;
  despues: ValorDeCampo;
}

export interface EnvioDeLaFicha {
  id: string;
  /** 1 = el primero que hizo. Es el numero con el que la ficha lo nombra. */
  numero: number;
  esParcial: boolean;
  /**
   * Si este completo empezó como parcial: cuándo llegó ese parcial. El parcial y su completo son
   * el MISMO envío para quien mira (mismo token, ADR 0073); se guardan como dos filas hermanas
   * (ADR 0036 punto 4) y aquí se muestran como uno.
   */
  empezoComoParcial: Date | null;
  /** La fecha que trae el formulario (en un parcial puede ser aproximada) o, sin ella, cuando llego. */
  fecha: Date;
  fechaEsDeLlegada: boolean;
  calificacion: string | null;
  fuente: string;
  canal: string;
  /** Todos los campos del envio, promovidos y crudos, en orden. */
  campos: CampoDelEnvio[];
  /** Lo que cambio respecto al envio anterior. `null` en el primero. */
  cambios: DiferenciaEntreEnvios[] | null;
}

interface ContactoDeLaFicha {
  id: string;
  tipo: "correo" | "telefono";
  valor: string;
  esPrincipal: boolean;
  /** Falso = "unido por telefono" y nadie lo confirmo (ADR 0035 punto 4). */
  confirmado: boolean;
  /** El numero del envio con el que llego; `null` si se agrego a mano o el envio no es de este lead. */
  envioNumero: number | null;
  agregadoAMano: boolean;
  creadoEn: Date;
}

/**
 * El deal de otro closer, en la ficha y en la búsqueda: solo su etapa y el nombre de su dueño, sin id ni detalle
 * (decisión 2 del 561). Es un tipo aparte para que ni la pantalla ni el MCP puedan recibir el resto.
 */
export interface DealDeOtroCloser {
  etapa: EtapaDeal;
  dueno: string | null;
}

export interface DealDeLaFicha {
  id: string;
  etapa: EtapaDeal;
  pendiente: PendienteDeal | null;
  cerrado: boolean;
  /** Dueño del deal: lo necesita la pantalla para proyectar quién puede escribir la cédula. */
  ownerId: string | null;
  ownerNombre: string | null;
  cohorteCodigo: string | null;
  /** El envio que lo abrio, por su numero en la ficha. */
  envioNumero: number | null;
  creadoEn: Date;
  llamadas: number;
  anulado: { en: Date; motivo: string } | null;
}

interface CompraDeLaFicha {
  lineaId: string;
  dealId: string;
  skuId: string;
  skuNombre: string;
  skuCodigo: string;
  ciclo: string;
  precioListaUsd: number;
  valorVendidoUsd: number;
  asignadaEn: Date;
}

export interface FichaDeLead {
  id: string;
  programId: string;
  nombre: string | null;
  email: string;
  telefono: string | null;
  /** Documento de identidad normalizado (ticket 517), o `null` si falta. Ausente para quien no lo ve (`veCedula`). */
  cedula?: string | null;
  entrada: "formulario" | "crm";
  leadQuality: string | null;
  leadValue: string | null;
  numAplicaciones: number;
  fechaPrimeraAplicacion: Date | null;
  fechaUltimaAplicacion: Date | null;
  creadoEn: Date;
  /** Algun contacto entro por un telefono conocido y nadie lo confirmo (ADR 0035). */
  unidoPorTelefono: boolean;
  /** Tiene envios y todos son parciales. */
  soloParciales: boolean;
  /** Del mas reciente al primero: la pantalla se lee de arriba hacia abajo. */
  envios: EnvioDeLaFicha[];
  contactos: ContactoDeLaFicha[];
  /** Abiertos primero; dentro de cada grupo, el mas reciente arriba. */
  deals: DealDeLaFicha[];
  /** Una por línea vigente de los deals vigentes, de la más reciente a la más antigua. */
  compras: CompraDeLaFicha[];
}

/** La respuesta que es un enlace (la cita de Calendly) no se muestra en la vista básica del lead: ni en la ficha ni en la lista. */
export function ocultarEnlace(texto: string): string {
  return /^https?:\/\//i.test(texto.trim()) ? "Enlace oculto" : texto;
}

/** Oculta enlaces guardados como respuestas antes de entregar la ficha a una vista básica. */
export function fichaSinDetalleDeCitas(ficha: FichaDeLead): FichaDeLead {
  const sinEnlace = (valor: ValorDeCampo): ValorDeCampo =>
    valor.tipo === "valor" ? { tipo: "valor", texto: ocultarEnlace(valor.texto) } : valor;

  return {
    ...ficha,
    envios: ficha.envios.map((envio) => ({
      ...envio,
      campos: envio.campos.map((campo) => ({ ...campo, valor: sinEnlace(campo.valor) })),
      cambios: envio.cambios?.map((cambio) => ({
        ...cambio,
        antes: sinEnlace(cambio.antes),
        despues: sinEnlace(cambio.despues),
      })) ?? null,
    })),
  };
}

const ETAPAS_CERRADAS: readonly EtapaDeal[] = ["ganado_completo", "cierre_perdido"];

function legible(valor: unknown): ValorDeCampo {
  if (valor === null || valor === undefined) return { tipo: "vacio" };
  if (typeof valor === "string") return valor.trim() === "" ? { tipo: "vacio" } : { tipo: "valor", texto: valor };
  if (typeof valor === "number" || typeof valor === "boolean") return { tipo: "valor", texto: String(valor) };
  if (Array.isArray(valor)) {
    const partes = valor.map(legible).flatMap((v) => (v.tipo === "valor" ? [v.texto] : []));
    return partes.length > 0 ? { tipo: "valor", texto: partes.join(", ") } : { tipo: "vacio" };
  }
  return { tipo: "valor", texto: JSON.stringify(valor) };
}

/**
 * Lo que se lee de un envio: las columnas promovidas y las respuestas crudas. Los UTM entran con
 * la forma que pide `utmsDelEnvio` (que es quien los lee, ADR 0062), sin nombrarlos aqui.
 */
export type EnvioParaComparar = Parameters<typeof utmsDelEnvio>[0] & {
  nombre: string | null;
  calificacion: string | null;
  leadQuality: string | null;
  leadValue: string | null;
};

/**
 * Los campos de UN envio, en orden: primero los promovidos (que siempre existen como columna,
 * asi que su ausencia es "vacio"), luego cada llave de `respuestas` tal como llego. Las llaves
 * `utm_*` de `respuestas` se omiten: los UTM ya salen arriba, leidos por `utmsDelEnvio`
 * (que es quien sabe leerlos, ADR 0062), y repetirlos haria un diff doble.
 */
export function camposDelEnvio(envio: EnvioParaComparar): CampoDelEnvio[] {
  const utm = utmsDelEnvio(envio);
  const promovidos: [string, string | null][] = [
    ["Nombre", envio.nombre],
    ["Estado de llegada", envio.calificacion],
    ["Lead quality", envio.leadQuality],
    ["Lead value", envio.leadValue],
    ["UTM Source", utm.source],
    ["UTM Medium", utm.medium],
    ["UTM Campaign", utm.campaign],
    ["UTM Content", utm.content],
    ["UTM Term", utm.term],
    ["UTM ID", utm.id],
  ];
  const campos: CampoDelEnvio[] = promovidos.map(([campo, v]) => ({ campo, valor: legible(v) }));
  const r = envio.respuestas;
  if (r !== null && typeof r === "object" && !Array.isArray(r)) {
    for (const [llave, v] of Object.entries(r as Record<string, unknown>)) {
      if (llave.trim().toLowerCase().startsWith("utm_")) continue;
      campos.push({ campo: llave, valor: legible(v) });
    }
  }
  return campos;
}

function mismoValor(a: ValorDeCampo, b: ValorDeCampo): boolean {
  if (a.tipo === "valor" && b.tipo === "valor") return a.texto.trim() === b.texto.trim();
  // "No habia" contra "vacio" no es un cambio: ninguno de los dos dijo nada.
  return a.tipo !== "valor" && b.tipo !== "valor";
}

/**
 * Lo que cambio de un envio al siguiente. Una llave que el envio viejo no tenia sale como
 * "no habia" (la pregunta no existia), no como vacia; una que el nuevo ya no trae, al reves.
 * Pura: el orden de salida es el del envio nuevo, y despues lo que solo estaba en el viejo.
 */
export function diferenciasEntreEnvios(anterior: CampoDelEnvio[], actual: CampoDelEnvio[]): DiferenciaEntreEnvios[] {
  const NO_HABIA: ValorDeCampo = { tipo: "no_habia" };
  const viejo = new Map(anterior.map((c) => [c.campo, c.valor] as const));
  const nuevo = new Map(actual.map((c) => [c.campo, c.valor] as const));
  const salida: DiferenciaEntreEnvios[] = [];
  for (const { campo, valor } of actual) {
    const antes = viejo.get(campo) ?? NO_HABIA;
    if (!mismoValor(antes, valor)) salida.push({ campo, antes, despues: valor });
  }
  for (const { campo, valor } of anterior) {
    if (nuevo.has(campo)) continue;
    if (!mismoValor(valor, NO_HABIA)) salida.push({ campo, antes: valor, despues: NO_HABIA });
  }
  return salida;
}

/** El orden real de los envios (ADR 0036): el orden en que llegaron al CRM. */
export function ordenarEnvios<T extends { createdAt: Date; id: string }>(envios: T[]): T[] {
  return [...envios].sort((a, b) => {
    const t = a.createdAt.getTime() - b.createdAt.getTime();
    return t !== 0 ? t : a.id.localeCompare(b.id);
  });
}

/** El envío para quien mira: misma fuente y mismo token (el parcial y su completo). */
const llaveDeToken = (e: { sourceId: string; token: string }) => `${e.sourceId}\u0000${e.token}`;

/**
 * Un envío por token: el completo absorbe a su parcial hermano (mismo `sourceId` y `token`), y el
 * parcial solo queda solo si nunca se completó (abandonó). Devuelve cada fila con la llegada del
 * parcial que absorbió, si hubo. Pura, para poder probarla sin base.
 */
export function unirParcialesConSuCompleto<
  T extends { sourceId: string; token: string; esParcial: boolean; fechaEnvio: Date | null; createdAt: Date },
>(envios: T[]): (T & { empezoComoParcial: Date | null })[] {
  const completos = new Set(envios.filter((e) => !e.esParcial).map(llaveDeToken));
  const parcialDe = new Map(envios.filter((e) => e.esParcial).map((e) => [llaveDeToken(e), e.fechaEnvio ?? e.createdAt] as const));
  return envios
    .filter((e) => !e.esParcial || !completos.has(llaveDeToken(e)))
    .map((e) => ({ ...e, empezoComoParcial: e.esParcial ? null : (parcialDe.get(llaveDeToken(e)) ?? null) }));
}

/** Las fichas de los leads que existen en ESTE programa, leídas por lotes. */
export async function fichasDeLeads(
  db: Db,
  programId: string,
  leadIds: readonly string[],
): Promise<Map<string, FichaDeLead>> {
  const ids = [...new Set(leadIds)];
  if (ids.length === 0) return new Map();
  const leadsFilas = await db
    .select()
    .from(leads)
    .where(and(inArray(leads.id, ids), eq(leads.programId, programId)));
  if (leadsFilas.length === 0) return new Map();
  const idsPresentes = leadsFilas.map((lead) => lead.id);

  // Cada cosa aparte y unida en memoria (AGENTS.md: nada de subconsultas correlacionadas).
  const enviosFilas = await db
    .select({
      id: submissions.id,
      leadId: submissions.leadId,
      sourceId: submissions.sourceId,
      token: submissions.token,
      esParcial: submissions.esParcial,
      fechaEnvio: submissions.fechaEnvio,
      createdAt: submissions.createdAt,
      nombre: submissions.nombre,
      calificacion: submissions.calificacion,
      leadQuality: submissions.leadQuality,
      leadValue: submissions.leadValue,
      ...columnasDelEnvioConRespuestas,
    })
    .from(submissions)
    .where(inArray(submissions.leadId, idsPresentes));
  const contactosFilas = await db
    .select()
    .from(leadContactos)
    .where(and(inArray(leadContactos.leadId, idsPresentes), eq(leadContactos.programId, programId)))
    .orderBy(asc(leadContactos.createdAt));
  const fuentesFilas = enviosFilas.length > 0
    ? await db.select({ id: sources.id, nombre: sources.nombre }).from(sources).where(inArray(sources.id, [...new Set(enviosFilas.map((e) => e.sourceId))]))
    : [];
  const dealsFilas = await db
    .select()
    .from(deals)
    .where(and(inArray(deals.leadId, idsPresentes), eq(deals.programId, programId), incluyendoAnulados(deals)));

  const comprasFilas = await db
    .select({
      leadId: deals.leadId,
      lineaId: dealLineas.id,
      dealId: deals.id,
      skuId: skus.id,
      skuNombre: skus.nombre,
      skuCodigo: skus.codigo,
      ciclo: cohorts.codigo,
      precioListaUsd: dealLineas.precioListaUsd,
      valorVendidoUsd: dealLineas.valorVendidoUsd,
      asignadaEn: dealLineas.asignadaEn,
    })
    .from(dealLineas)
    .innerJoin(
      deals,
      and(
        eq(dealLineas.dealId, deals.id),
        eq(dealLineas.programId, deals.programId),
        eq(deals.programId, programId),
        vigente(deals),
      ),
    )
    .innerJoin(
      skus,
      and(
        eq(dealLineas.skuId, skus.id),
        eq(dealLineas.programId, skus.programId),
        eq(skus.programId, programId),
      ),
    )
    .innerJoin(
      cohorts,
      and(
        eq(skus.cohortId, cohorts.id),
        eq(skus.programId, cohorts.programId),
        eq(cohorts.programId, programId),
      ),
    )
    .where(and(inArray(deals.leadId, idsPresentes), eq(dealLineas.programId, programId), isNull(dealLineas.anuladaEn)))
    .orderBy(desc(dealLineas.asignadaEn), desc(dealLineas.id));

  const idsDeDeals = dealsFilas.map((d) => d.id);
  const llamadasFilas = idsDeDeals.length > 0
    ? await db
        .select({ dealId: calls.dealId, llamadas: count() })
        .from(calls)
        .where(and(inArray(calls.dealId, idsDeDeals), vigente(calls)))
        .groupBy(calls.dealId)
    : [];
  const llamadasPorDeal = new Map(llamadasFilas.map((fila) => [fila.dealId, fila.llamadas]));

  const idsDeOwners = [...new Set(dealsFilas.map((d) => d.ownerUserId).filter((x): x is string => x !== null))];
  const owners =
    idsDeOwners.length > 0
      ? await db.select({ id: users.id, nombre: users.nombre, email: users.email }).from(users).where(inArray(users.id, idsDeOwners))
      : [];
  const idsDeCohortes = [...new Set(dealsFilas.map((d) => d.cohortId).filter((x): x is string => x !== null))];
  const cohortes =
    idsDeCohortes.length > 0
      ? await db.select({ id: cohorts.id, codigo: cohorts.codigo }).from(cohorts).where(inArray(cohorts.id, idsDeCohortes))
      : [];

  const nombreDeFuente = new Map(fuentesFilas.map((f) => [f.id, String(f.nombre)] as const));
  const salida = new Map<string, FichaDeLead>();
  for (const lead of leadsFilas) {
    const enviosDelLead = enviosFilas.filter((envio) => envio.leadId === lead.id);
    const dealsDelLead = dealsFilas.filter((deal) => deal.leadId === lead.id);
    const contactosDelLead = contactosFilas.filter((contacto) => contacto.leadId === lead.id);
    const ordenados = ordenarEnvios(unirParcialesConSuCompleto(enviosDelLead));
    const numeroDe = new Map(ordenados.map((e, i) => [e.id, i + 1] as const));
    // Un parcial absorbido por su completo lleva el número de ese completo: un contacto o un deal
    // que nació del parcial nació del MISMO envío.
    const numeroPorToken = new Map(ordenados.map((e) => [llaveDeToken(e), numeroDe.get(e.id)!] as const));
    for (const e of enviosDelLead) {
      if (!numeroDe.has(e.id)) numeroDe.set(e.id, numeroPorToken.get(llaveDeToken(e))!);
    }
    let previos: CampoDelEnvio[] | null = null;
    const envios: EnvioDeLaFicha[] = [];
    for (const [i, e] of ordenados.entries()) {
      const campos = camposDelEnvio(e);
      const canal = resolverCanal(utmsDelEnvio(e));
      envios.push({
        id: e.id,
        numero: i + 1,
        esParcial: e.esParcial,
        empezoComoParcial: e.empezoComoParcial,
        fecha: e.fechaEnvio ?? e.createdAt,
        fechaEsDeLlegada: e.fechaEnvio === null,
        calificacion: e.calificacion,
        fuente: nombreDeFuente.get(e.sourceId) ?? "Fuente desconocida",
        canal: canal.regla === "sin_utm" ? "Sin UTM" : canal.canal?.nombre ?? "(sin utm_source)",
        campos,
        cambios: previos === null ? null : diferenciasEntreEnvios(previos, campos),
      });
      previos = campos;
    }

    const dealsDeLaFicha: DealDeLaFicha[] = dealsDelLead
    .map((d) => {
      const owner = owners.find((o) => o.id === d.ownerUserId);
      return {
        id: d.id,
        etapa: d.etapa,
        pendiente: d.pendiente,
        cerrado: ETAPAS_CERRADAS.includes(d.etapa),
        ownerId: d.ownerUserId,
        ownerNombre: owner ? (owner.nombre ?? owner.email) : null,
        cohorteCodigo: cohortes.find((c) => c.id === d.cohortId)?.codigo ?? null,
        envioNumero: d.submissionOrigenId ? (numeroDe.get(d.submissionOrigenId) ?? null) : null,
        creadoEn: d.createdAt,
        llamadas: llamadasPorDeal.get(d.id) ?? 0,
        anulado: d.anuladoEn ? { en: d.anuladoEn, motivo: d.motivoAnulacion ?? "" } : null,
      };
    })
    // Abiertos y vigentes arriba; cerrados despues; anulados al final. El mas reciente primero.
    .sort((a, b) => {
      const peso = (x: DealDeLaFicha) => (x.anulado ? 2 : x.cerrado ? 1 : 0);
      return peso(a) - peso(b) || b.creadoEn.getTime() - a.creadoEn.getTime();
    });

    const contactos: ContactoDeLaFicha[] = contactosDelLead
    .map((c) => ({
      id: c.id,
      tipo: c.tipo,
      valor: c.valor,
      esPrincipal: c.esPrincipal,
      confirmado: c.confirmado,
      envioNumero: c.submissionId ? (numeroDe.get(c.submissionId) ?? null) : null,
      agregadoAMano: c.submissionId === null,
      creadoEn: c.createdAt,
    }))
    .sort((a, b) => Number(b.esPrincipal) - Number(a.esPrincipal) || a.creadoEn.getTime() - b.creadoEn.getTime());

    salida.set(lead.id, {
      id: lead.id,
      programId: lead.programId,
      nombre: lead.nombre,
      email: lead.emailNormalizado,
      telefono: lead.telefono,
      cedula: lead.cedula,
      entrada: lead.entrada,
      leadQuality: lead.leadQuality,
      leadValue: lead.leadValue,
      numAplicaciones: lead.numAplicaciones,
      fechaPrimeraAplicacion: lead.fechaPrimeraAplicacion,
      fechaUltimaAplicacion: lead.fechaUltimaAplicacion,
      creadoEn: lead.createdAt,
      unidoPorTelefono: contactos.some((c) => !c.confirmado),
      soloParciales: envios.length > 0 && envios.every((e) => e.esParcial),
      envios: envios.reverse(),
      contactos,
      deals: dealsDeLaFicha,
      compras: comprasFilas
        .filter((compra) => compra.leadId === lead.id)
        .map(({ leadId: _leadId, ...compra }) => ({
          ...compra,
          precioListaUsd: Number(compra.precioListaUsd),
          valorVendidoUsd: Number(compra.valorVendidoUsd),
        })),
    });
  }
  return salida;
}

/** La ficha de un lead de ESTE programa, o `null` si no existe o es de otro. */
export async function fichaDeLead(db: Db, programId: string, leadId: string): Promise<FichaDeLead | null> {
  return (await fichasDeLeads(db, programId, [leadId])).get(leadId) ?? null;
}
