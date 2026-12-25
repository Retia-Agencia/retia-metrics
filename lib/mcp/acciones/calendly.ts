import { z } from "zod";
import { administraUsuarios, configuraPrograma } from "@/lib/auth/roles";
import type { CuentaDeCalendly } from "@/lib/calendly/cuentas";
import { eventosDeCuenta, type TipoDeEventoCalendly } from "@/lib/calendly/escritura";
import { eventosDeMembresia, exigirMembresiaConfigurable, exigirMembresiaParaCuenta } from "@/lib/calendly/eventos-de-membresia";
import type { LoQuePasaAlHost } from "@/lib/calendly/rellenar-closer";
import { eventoDelRoundRobin, guardarRoundRobin, repartoDeTurnos, roundRobinDelPrograma } from "@/lib/calendly/round-robin";
import { anfitrionesConPersona, cuentasLibresParaAccion, huellaDeCalendly, membresiaParaAccion } from "@/lib/catalogo/calendly-para-accion";
import { exigirAdministraElPrograma } from "@/lib/catalogo/meta";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import {
  asignarCalendlyDeMembresia, asignarEventoDeMembresia, autoAsignarEventoPersonal, candidatoDeEventoPersonal, cuentasParaVincular,
  gestionarCalendlyExtra, type MembresiaConCalendly,
} from "@/lib/catalogo/usuarios";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { trabajaLeadsEnMcp } from "./capacidad";
import { sinCreados } from "./creados";
import { ensayar, intentar } from "./ensayo";
import { programaDelPedido } from "./programa-del-pedido";
import type { AccionMcp, AplicacionAccionMcp, ObjetivoAccionMcp, RevisionAccionMcp } from "./tipos";
import { MARCA_DE_EJEMPLO, SIN_LOTE_POR_PROGRAMA, SIN_LOTE_POR_VALOR, llaveDelObjetivo } from "./tipos";

/**
 * Calendly por dentro del CRM: de quién es cada cuenta, cuál es su evento personal y qué evento reparte los turnos del programa.
 * Llaman las MISMAS funciones que la app: permiso, alcance, reglas y rastro viven allá. El token no entra ni sale.
 *
 * Todas le preguntan algo a Calendly y ninguna cambia nada allá. La pregunta va siempre sin transacción: al preparar, antes de
 * ensayar; al confirmar, en `leerAfuera`. La escritura recibe la respuesta y no usa la red.
 */

const ORIGEN = { origen: "mcp" } as const;
const NO_TOCA_CALENDLY = "En Calendly no cambia nada: las citas ya agendadas siguen con quien están y a la misma hora.";

const persona = z.string().trim().min(1, "Di de quién es la cuenta.").max(200, "Máximo 200 caracteres.").optional()
  .describe("La persona del equipo: su nombre, su correo de ingreso o el id de cuentas_de_calendly en estado_de_integraciones. Sin esto, quien está conectado. Solo quien administra puede nombrar a otra.");
const cuentaDeCalendly = z.string().trim().toLowerCase().min(1, "Di el correo de la cuenta.").max(200, "Máximo 200 caracteres.");

async function ubicarPrograma(db: Db, objetivo: ObjetivoAccionMcp) {
  const programa = await leerProgramaParaAccion(db, objetivo.id);
  return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
}

const comunes = {
  objetivoAusente: "No existe ese programa.",
  ubicar: ubicarPrograma,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  creados: sinCreados,
  efectoExterno: true,
} satisfies Partial<AccionMcp>;

const noSePuede = (razon: string, resumen: string, antes: Record<string, unknown> | null = null): RevisionAccionMcp =>
  ({ antes, despues: null, sePuedeAplicar: false, razon, detalle: { resumen } });

const unirAvisos = (...avisos: (string | false | null)[]) => avisos.filter(Boolean).join(" ");
const cuantos = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** El nombre del evento personal guardado: el CRM solo guarda su id. Si Calendly no lo muestra, se dice. */
async function eventoPorNombre(db: Db, membresia: MembresiaConCalendly): Promise<string | null> {
  const { calendlyEventType: evento, calendlyEmail: cuenta, programId } = membresia;
  if (!evento) return null;
  const eventos = cuenta ? await intentar(() => eventosDeCuenta(db, programId, cuenta)) : null;
  return (eventos?.ok && eventos.resultado.find((tipo) => tipo.uri === evento)?.nombre) || "un evento que Calendly no muestra ahora";
}

const listaDeCuentas = (cuentas: readonly CuentaDeCalendly[]) =>
  cuentas.map((cuenta) => cuenta.nombre ? `${cuenta.nombre} (${cuenta.correo})` : cuenta.correo).join(", ") || "ninguna";

/** La pantalla ofrece las cuentas en una lista; aquí solo así se sabe cuál pedir. */
async function conCuentasLibres(db: Db, membresia: MembresiaConCalendly, cuentas: readonly CuentaDeCalendly[], resumen: string) {
  return cuentas.length === 0 ? resumen
    : `${resumen}. Cuentas de Calendly disponibles: ${listaDeCuentas(await cuentasLibresParaAccion(db, membresia.programId, membresia.id, cuentas))}`;
}

const loQuePasa = ({ citas, deals }: LoQuePasaAlHost, quien: string) => citas === 0
  ? "Ninguna cita registrada cambia de closer."
  : `${cuantos(citas, "cita registrada", "citas registradas")} de esa cuenta ${citas === 1 ? "pasa" : "pasan"} a ${quien}: las que no tenían closer y, si la cuenta era de otra persona, las futuras. ${deals === 0 ? "Ningún deal cambia de dueño." : `Con ellas ${cuantos(deals, "deal cambia", "deals cambian")} de dueño.`}`;

/** Qué pasa con una cuenta que la persona deja de tener. Su correo de ingreso la sigue identificando aunque se desvincule. */
const alSoltar = (cuenta: string, membresia: MembresiaConCalendly) =>
  `Lo que ya se le atribuyó por ${cuenta} se conserva. ${cuenta.toLowerCase() === membresia.emailUsuario.toLowerCase()
    ? "Como es su correo de ingreso, las citas nuevas de esa cuenta le siguen llegando mientras nadie más la vincule."
    : "Las citas nuevas de esa cuenta llegan sin closer hasta que alguien la vincule."}`;

// ───────────────────────────────────────────── cuenta principal

const argumentosCuenta = z.object({
  programa_id: programaDelPedido,
  persona,
  cuenta: cuentaDeCalendly.nullable()
    .describe("Correo de la cuenta de Calendly, o null para desvincularla. Si no lo sabes, prepara con el nombre: la vista previa lista las disponibles."),
}).strict();

interface ObjetivoCuenta extends ObjetivoAccionMcp {
  persona?: string;
  cuenta: string | null;
}

async function escribirCuenta(db: Db, actor: ActorDeMovimiento, { id, persona, cuenta }: ObjetivoCuenta, cuentas: readonly CuentaDeCalendly[]) {
  const membresia = await membresiaParaAccion(db, actor, id, persona);
  await exigirMembresiaParaCuenta(db, actor, membresia.id);
  if ((membresia.calendlyEmail?.toLowerCase() ?? null) === cuenta) {
    throw new ErrorDeApp(cuenta ? "Esa ya es su cuenta de Calendly: no cambia nada." : "No tiene cuenta de Calendly vinculada: no cambia nada.", 409);
  }
  return { membresia, pasa: await asignarCalendlyDeMembresia(db, actor.userId, { membresiaId: membresia.id, calendlyEmail: cuenta }, { ...ORIGEN, cuentas }) };
}

async function cuentasPara(db: Db, actor: ActorDeMovimiento, { id, persona }: { id: string; persona?: string }, opciones?: { soloAdministracion: true }) {
  await exigirMembresiaParaCuenta(db, actor, (await membresiaParaAccion(db, actor, id, persona)).id, opciones);
  return cuentasParaVincular(db, id);
}

export const asignarCuentaDeCalendlyMcp: AccionMcp<typeof argumentosCuenta, AplicacionAccionMcp, readonly CuentaDeCalendly[]> = {
  ...comunes,
  clave: "asignar_cuenta_de_calendly",
  titulo: "Vincular la cuenta de Calendly de una persona",
  cuandoUsarla: "Cuando alguien del equipo comercial vincula, cambia o quita su cuenta de Calendly en un programa: las citas de esa cuenta son suyas, con su deal. Quien trabaja leads cambia solo la suya; quien administra, la de cualquiera del equipo.",
  argumentos: argumentosCuenta,
  ejemplo: { persona: `${MARCA_DE_EJEMPLO} Nombre de la persona`, cuenta: `${MARCA_DE_EJEMPLO} persona@ejemplo.com` },
  puede: (contexto) => administraUsuarios(contexto.rol) || trabajaLeadsEnMcp(contexto),
  puerta: "ficha",
  lote: SIN_LOTE_POR_VALOR,
  objetivos: (entrada) => [{ id: entrada.programa_id, persona: entrada.persona, cuenta: entrada.cuenta }],
  huella: (db, objetivo, opciones) =>
    huellaDeCalendly(db, objetivo.id, { cuenta: (objetivo as ObjetivoCuenta).cuenta ?? undefined, bloquear: opciones?.bloquear }),
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoCuenta;
    const pedido = objetivo.cuenta ? `vincular la cuenta de Calendly ${objetivo.cuenta}` : "desvincular la cuenta de Calendly";
    const leido = await intentar(async () => ({
      membresia: await membresiaParaAccion(db, actor, objetivo.id, objetivo.persona),
      cuentas: objetivo.cuenta ? await cuentasPara(db, actor, objetivo) : [],
    }));
    if (!leido.ok) return noSePuede(leido.razon, pedido);
    const { membresia, cuentas } = leido.resultado;
    const quien = membresia.usuario;
    const prueba = await ensayar(db, (tx) => escribirCuenta(tx, actor, objetivo, cuentas));
    const antes = { persona: quien, cuenta: membresia.calendlyEmail, evento_personal: await eventoPorNombre(db, membresia) };
    if (!prueba.ok) return noSePuede(prueba.razon, await conCuentasLibres(db, membresia, cuentas, `${pedido} de ${quien}`), antes);

    const { cuenta } = objetivo;
    const candidato = cuenta ? await intentar(() => candidatoDeEventoPersonal(db, objetivo.id, cuenta)) : null;
    const evento = candidato?.ok ? candidato.resultado?.nombre ?? null : null;
    return {
      antes,
      despues: { persona: quien, cuenta, evento_personal: evento },
      sePuedeAplicar: true,
      razon: null,
      efectoExterno: cuenta !== null,
      detalle: {
        resumen: `cuenta de Calendly de ${quien}: ${antes.cuenta ?? "ninguna"} → ${cuenta ?? "ninguna"}; evento personal: ${antes.evento_personal ?? "ninguno"} → ${evento ?? "ninguno"}`,
        citas_que_pasan: prueba.resultado.pasa.citas,
        deals_que_cambian_de_dueno: prueba.resultado.pasa.deals,
        aviso: unirAvisos(
          NO_TOCA_CALENDLY,
          cuenta && loQuePasa(prueba.resultado.pasa, quien),
          cuenta && `Desde ahora, las citas nuevas de ${cuenta} entran a nombre de ${quien}, con su deal.`,
          antes.cuenta && alSoltar(antes.cuenta, membresia),
          evento
            ? `«${evento}» queda como su evento personal: es el único individual de la cuenta.`
            : candidato && !candidato.ok ? `Ahora no se pudo ver cuál sería su evento personal (${candidato.razon}); al confirmar se busca otra vez.`
            : "Queda sin evento personal: hasta elegirlo con asignar_evento_de_calendly, el CRM no puede reservar en su agenda.",
        ),
      },
    };
  },
  leerAfuera: async (db, actor, objetivo) => (objetivo as ObjetivoCuenta).cuenta ? cuentasPara(db, actor, objetivo as ObjetivoCuenta) : [],
  async aplicar(db, actor, base, { leido = [] }) {
    const objetivo = base as ObjetivoCuenta;
    const { membresia } = await escribirCuenta(db, actor, objetivo, leido);
    if (!objetivo.cuenta) return {};
    const elegir = "Míralo en estado_de_integraciones y, si falta, elígelo con asignar_evento_de_calendly.";
    return {
      avisos: [`La cuenta quedó vinculada; no se sabe si alcanzó a quedar su evento personal. ${elegir}`],
      diferido: async (fuera) => {
        // La cuenta ya quedó: ninguna falla de aquí, tampoco una interna, puede salir como que no se aplicó.
        const intento = await intentar(() => autoAsignarEventoPersonal(fuera, actor.userId, membresia.id, ORIGEN))
          .catch(() => ({ ok: false as const, razon: "hubo un error." }));
        if (!intento.ok) return { pendiente: true, aviso: `La cuenta quedó vinculada, pero no se pudo buscar su evento personal: ${intento.razon} ${elegir}` };
        return {
          pendiente: false,
          aviso: intento.resultado === "asignado"
            ? "Quedó también su evento personal: el único individual de la cuenta."
            : "Queda sin evento personal: elígelo con asignar_evento_de_calendly.",
        };
      },
    };
  },
  queHaceAfuera: "Lee en Calendly las cuentas de la organización y sus eventos; no cambia nada allá ni le avisa a nadie.",
  comoRevertir: "Se vincula otra vez la cuenta anterior con esta misma acción y se elige de nuevo el evento personal. Si la cuenta era de otra persona, devolvérsela le regresa sus citas futuras. Las citas que no tenían closer se quedan con quien las recibió.",
};

// ───────────────────────────────────────────── evento personal

const argumentosEvento = z.object({
  programa_id: programaDelPedido,
  persona,
  evento: z.string().trim().min(1, "Di cuál evento.").max(300, "Máximo 300 caracteres.").nullable()
    .describe("Id del evento individual (el campo evento de estado_de_integraciones con eventos_de), o null para quitarlo. Si no lo sabes, prepara con su nombre: la vista previa lista los de la cuenta con su id."),
}).strict();

interface ObjetivoEvento extends ObjetivoAccionMcp {
  persona?: string;
  evento: string | null;
}

async function escribirEvento(db: Db, actor: ActorDeMovimiento, { id, persona, evento }: ObjetivoEvento, eventos: readonly TipoDeEventoCalendly[]) {
  const membresia = await membresiaParaAccion(db, actor, id, persona);
  await exigirMembresiaConfigurable(db, actor, membresia.id);
  if (membresia.calendlyEventType === evento) {
    throw new ErrorDeApp(evento ? "Ese ya es su evento personal: no cambia nada." : "No tiene evento personal: no cambia nada.", 409);
  }
  await asignarEventoDeMembresia(db, actor.userId, { membresiaId: membresia.id, calendlyEventType: evento }, { ...ORIGEN, eventos });
}

export const asignarEventoDeCalendlyMcp: AccionMcp<typeof argumentosEvento, void, readonly TipoDeEventoCalendly[]> = {
  ...comunes,
  clave: "asignar_evento_de_calendly",
  titulo: "Elegir el evento personal de Calendly de una persona",
  cuandoUsarla: "Cuando alguien del equipo comercial elige, cambia o quita el evento de Calendly donde el CRM reserva sus citas. Necesita antes su cuenta vinculada. Quien trabaja leads cambia solo el suyo; quien administra, el de cualquiera del equipo.",
  argumentos: argumentosEvento,
  ejemplo: { persona: `${MARCA_DE_EJEMPLO} Nombre de la persona`, evento: `${MARCA_DE_EJEMPLO} https://api.calendly.com/event_types/EVENTO` },
  puede: (contexto) => administraUsuarios(contexto.rol) || trabajaLeadsEnMcp(contexto),
  lote: SIN_LOTE_POR_VALOR,
  objetivos: (entrada) => [{ id: entrada.programa_id, persona: entrada.persona, evento: entrada.evento }],
  huella: (db, objetivo, opciones) => huellaDeCalendly(db, objetivo.id, { bloquear: opciones?.bloquear }),
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoEvento;
    const pedido = objetivo.evento ? `elegir el evento personal «${objetivo.evento}»` : "quitar el evento personal";
    const leido = await intentar(async () => {
      const membresia = await membresiaParaAccion(db, actor, objetivo.id, objetivo.persona);
      return { membresia, eventos: objetivo.evento ? await eventosDeMembresia(db, actor, membresia.id) : [] };
    });
    if (!leido.ok) return noSePuede(leido.razon, pedido);
    const { membresia, eventos } = leido.resultado;
    const quien = membresia.usuario;
    const prueba = await ensayar(db, (tx) => escribirEvento(tx, actor, objetivo, eventos));
    const antes = { persona: quien, cuenta: membresia.calendlyEmail, evento_personal: await eventoPorNombre(db, membresia) };
    if (!prueba.ok) {
      const lista = eventos.map((evento) => `${evento.nombre} (${evento.uri})`).join(", ");
      return noSePuede(prueba.razon, `${pedido} de ${quien}${lista ? `. Eventos individuales de la cuenta: ${lista}` : ""}`, antes);
    }
    const nuevo = eventos.find((evento) => evento.uri === objetivo.evento) ?? null;
    const compartida = (await roundRobinDelPrograma(db, objetivo.id))?.orgCompartida;
    return {
      antes,
      despues: { ...antes, evento_personal: nuevo?.nombre ?? null },
      sePuedeAplicar: true,
      razon: null,
      detalle: {
        resumen: `evento personal de ${quien}: ${antes.evento_personal ?? "ninguno"} → ${nuevo ? `${nuevo.nombre}${nuevo.schedulingUrl ? ` (${nuevo.schedulingUrl})` : ""}` : "ninguno"}`,
        aviso: unirAvisos(
          NO_TOCA_CALENDLY,
          nuevo
            ? `Desde ahora, las citas que el CRM reserve en la agenda de ${quien} (reagendas y seguimientos de sus deals) van a este evento. Los leads nuevos siguen entrando por el reparto de turnos del programa.`
            : `Sin evento personal, el CRM no puede reservar en la agenda de ${quien}. Los leads nuevos siguen entrando por el reparto de turnos del programa.`,
          !!compartida && antes.evento_personal !== null && "La organización de Calendly la comparten varios programas: las citas nuevas del evento anterior dejan de entrar a este.",
        ),
      },
    };
  },
  leerAfuera: async (db, actor, base) => {
    const { id, persona, evento } = base as ObjetivoEvento;
    return evento ? eventosDeMembresia(db, actor, (await membresiaParaAccion(db, actor, id, persona)).id) : [];
  },
  aplicar: (db, actor, objetivo, { leido = [] }) => escribirEvento(db, actor, objetivo as ObjetivoEvento, leido),
  queHaceAfuera: "Lee en Calendly los eventos de la cuenta; no cambia nada allá.",
  comoRevertir: "Se elige otra vez el evento anterior con esta misma acción. Las citas que se hayan reservado mientras tanto se quedan en el evento donde se reservaron.",
};

// ───────────────────────────────────────────── cuentas adicionales

const argumentosAdicional = z.object({
  programa_id: programaDelPedido,
  persona,
  cambio: z.enum(["agregar", "quitar"]).describe("Si la cuenta se agrega o se quita."),
  cuenta: cuentaDeCalendly.describe("Correo de la cuenta de Calendly adicional. Al agregar, si no lo sabes, prepara con el nombre: la vista previa lista las disponibles."),
}).strict();

interface ObjetivoAdicional extends ObjetivoAccionMcp {
  persona?: string;
  cambio: "agregar" | "quitar";
  cuenta: string;
}

const SOLO_ADMINISTRACION = { soloAdministracion: true } as const;

async function escribirAdicional(db: Db, actor: ActorDeMovimiento, { id, persona, cambio, cuenta }: ObjetivoAdicional, cuentas: readonly CuentaDeCalendly[]) {
  const membresia = await membresiaParaAccion(db, actor, id, persona);
  await exigirMembresiaParaCuenta(db, actor, membresia.id, SOLO_ADMINISTRACION);
  const laTiene = membresia.calendlyExtras.some((extra) => extra.toLowerCase() === cuenta);
  if (laTiene === (cambio === "agregar")) {
    throw new ErrorDeApp(laTiene
      ? "Ya tiene esa cuenta adicional: no cambia nada."
      : `No tiene esa cuenta adicional: no cambia nada. Sus cuentas adicionales: ${membresia.calendlyExtras.join(", ") || "ninguna"}.`, 409);
  }
  return gestionarCalendlyExtra(db, actor.userId, { membresiaId: membresia.id, calendlyEmail: cuenta, accion: cambio }, { ...ORIGEN, cuentas });
}

export const cambiarCuentaAdicionalDeCalendlyMcp: AccionMcp<typeof argumentosAdicional, LoQuePasaAlHost, readonly CuentaDeCalendly[]> = {
  ...comunes,
  clave: "cambiar_cuenta_adicional_de_calendly",
  titulo: "Agregar o quitar una cuenta de Calendly adicional",
  cuandoUsarla: "Cuando administración le agrega o le quita a alguien del equipo otra cuenta de Calendly en el programa, porque toma citas con más de un correo. No cambia su cuenta principal ni su evento personal.",
  argumentos: argumentosAdicional,
  ejemplo: { persona: `${MARCA_DE_EJEMPLO} Nombre de la persona`, cambio: "agregar", cuenta: `${MARCA_DE_EJEMPLO} persona@ejemplo.com` },
  puede: (contexto) => administraUsuarios(contexto.rol),
  puerta: "ficha",
  lote: SIN_LOTE_POR_VALOR,
  objetivos: (entrada) => [{ id: entrada.programa_id, persona: entrada.persona, cambio: entrada.cambio, cuenta: entrada.cuenta }],
  huella: (db, objetivo, opciones) => huellaDeCalendly(db, objetivo.id, { cuenta: (objetivo as ObjetivoAdicional).cuenta, bloquear: opciones?.bloquear }),
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoAdicional;
    const { cambio, cuenta } = objetivo;
    const agrega = cambio === "agregar";
    const pedido = `${cambio} la cuenta de Calendly adicional ${cuenta}`;
    const leido = await intentar(async () => ({
      membresia: await membresiaParaAccion(db, actor, objetivo.id, objetivo.persona),
      cuentas: agrega ? await cuentasPara(db, actor, objetivo, SOLO_ADMINISTRACION) : [],
    }));
    if (!leido.ok) return noSePuede(leido.razon, pedido);
    const { membresia, cuentas } = leido.resultado;
    const quien = membresia.usuario;
    const prueba = await ensayar(db, (tx) => escribirAdicional(tx, actor, objetivo, cuentas));
    const antes = { persona: quien, cuenta: membresia.calendlyEmail, cuentas_adicionales: membresia.calendlyExtras };
    const resumen = `${pedido} ${agrega ? "a" : "de"} ${quien}`;
    if (!prueba.ok) return noSePuede(prueba.razon, await conCuentasLibres(db, membresia, cuentas, resumen), antes);
    const quedan = agrega ? [...membresia.calendlyExtras, cuenta].sort() : membresia.calendlyExtras.filter((extra) => extra.toLowerCase() !== cuenta);
    return {
      antes,
      despues: { ...antes, cuentas_adicionales: quedan },
      sePuedeAplicar: true,
      razon: null,
      efectoExterno: agrega,
      detalle: {
        resumen: `${resumen}; cuentas adicionales: ${antes.cuentas_adicionales.join(", ") || "ninguna"} → ${quedan.join(", ") || "ninguna"}`,
        citas_que_pasan: prueba.resultado.citas,
        deals_que_cambian_de_dueno: prueba.resultado.deals,
        aviso: agrega
          ? unirAvisos(NO_TOCA_CALENDLY, loQuePasa(prueba.resultado, quien), `Desde ahora, las citas nuevas de ${cuenta} entran a nombre de ${quien}, con su deal.`)
          : unirAvisos(NO_TOCA_CALENDLY, alSoltar(cuenta, membresia)),
      },
    };
  },
  leerAfuera: async (db, actor, base) => (base as ObjetivoAdicional).cambio === "agregar" ? cuentasPara(db, actor, base as ObjetivoAdicional, SOLO_ADMINISTRACION) : [],
  aplicar: (db, actor, objetivo, { leido = [] }) => escribirAdicional(db, actor, objetivo as ObjetivoAdicional, leido),
  queHaceAfuera: "Lee en Calendly las cuentas de la organización; no cambia nada allá.",
  comoRevertir: "Se hace el cambio contrario con esta misma acción. Quitarla no devuelve las citas ni los deals que ya pasaron a la persona.",
};

// ───────────────────────────────────────────── reparto de turnos

const argumentosReparto = z.object({
  programa_id: programaDelPedido,
  enlace: z.string().trim().min(1, "Di el enlace, o null para quitarlo.").max(500, "Máximo 500 caracteres.").nullable().optional()
    .describe("Enlace de agenda (https://calendly.com/…) del evento que reparte los turnos entre el equipo, o null para dejar el programa sin reparto. Sin esto se conserva el actual."),
  organizacion_compartida: z.boolean().optional()
    .describe("true si varios programas usan la misma organización de Calendly: solo entran las citas del reparto y de los eventos personales de este. Sin esto se conserva lo actual."),
}).strict();

interface ObjetivoReparto extends ObjetivoAccionMcp {
  enlace?: string | null;
  compartida?: boolean;
}

/** Lo que no viene conserva lo guardado: la función de la app reemplaza las dos cosas a la vez. */
async function repartoPedido(db: Db, actor: ActorDeMovimiento, { id, enlace, compartida }: ObjetivoReparto) {
  await exigirAdministraElPrograma(db, { id: actor.userId, rol: actor.rol }, id);
  const actual = await roundRobinDelPrograma(db, id);
  if (!actual) throw new ErrorDeApp("No existe ese programa.", 404);
  return { actual, enlace: enlace === undefined ? actual.calendlyUrl : enlace, compartida: compartida ?? actual.orgCompartida };
}

async function eventoPedido(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoReparto): Promise<string | undefined> {
  const { enlace } = await repartoPedido(db, actor, objetivo);
  return enlace ? eventoDelRoundRobin(db, objetivo.id, enlace) : undefined;
}

async function escribirReparto(db: Db, actor: ActorDeMovimiento, objetivo: ObjetivoReparto, evento: string | undefined): Promise<void> {
  const { enlace, compartida } = await repartoPedido(db, actor, objetivo);
  const { cambio } = await guardarRoundRobin(db, actor.userId, objetivo.id, { calendlyUrl: enlace ?? "", orgCompartida: compartida }, { ...ORIGEN, evento });
  if (!cambio) throw new ErrorDeApp("El reparto de turnos ya está así: no cambia nada.", 409);
}

type Anfitriones = Awaited<ReturnType<typeof anfitrionesConPersona>>;

/** El evento y a quiénes les toca. `reparte_entre` nulo: Calendly no respondió, que no es lo mismo que nadie. */
async function vistaDeReparto(db: Db, programId: string, enlace: string | null, evento: string | null, compartida: boolean) {
  const leido = evento ? await intentar(() => repartoDeTurnos(db, programId, evento)) : null;
  return {
    enlace,
    evento: leido?.ok ? leido.resultado.nombre : null,
    reparte_entre: !leido ? [] : leido.ok ? await anfitrionesConPersona(db, programId, leido.resultado.anfitriones) : null,
    organizacion_compartida: compartida,
  };
}

const nombrarAnfitriones = (anfitriones: Anfitriones | null) => anfitriones === null
  ? "no se pudo leer en Calendly"
  : anfitriones.map((a) => a.persona_en_el_crm ?? a.nombre_en_calendly ?? a.cuenta).join(", ") || "nadie";

export const configurarRepartoDeTurnosMcp: AccionMcp<typeof argumentosReparto, void, string | undefined> = {
  ...comunes,
  clave: "configurar_reparto_de_turnos",
  titulo: "Configurar el reparto de turnos de Calendly",
  cuandoUsarla: "Cuando administración cambia el evento de Calendly que reparte las citas nuevas del programa entre los closers (round robin), o dice si la organización de Calendly la comparten varios programas. Quiénes entran en el reparto se decide en Calendly.",
  argumentos: argumentosReparto,
  ejemplo: { enlace: `${MARCA_DE_EJEMPLO} https://calendly.com/equipo/llamada`, organizacion_compartida: false },
  puede: (contexto) => configuraPrograma(contexto.rol),
  puerta: "ficha",
  lote: SIN_LOTE_POR_PROGRAMA,
  objetivos: (entrada) => [{ id: entrada.programa_id, enlace: entrada.enlace, compartida: entrada.organizacion_compartida }],
  huella: (db, objetivo, opciones) => huellaDeCalendly(db, objetivo.id, { bloquear: opciones?.bloquear }),
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoReparto;
    const pedido = `configurar el reparto de turnos${objetivo.enlace === undefined ? "" : ` con el enlace ${objetivo.enlace ?? "vacío"}`}${objetivo.compartida === undefined ? "" : `; organización compartida: ${objetivo.compartida ? "sí" : "no"}`}`;
    const leido = await intentar(async () => ({ ...await repartoPedido(db, actor, objetivo), evento: await eventoPedido(db, actor, objetivo) }));
    if (!leido.ok) return noSePuede(leido.razon, pedido);
    const { actual, enlace, compartida, evento } = leido.resultado;
    const prueba = await ensayar(db, (tx) => escribirReparto(tx, actor, objetivo, evento));
    if (!prueba.ok) return noSePuede(prueba.razon, pedido);
    const antes = await vistaDeReparto(db, objetivo.id, actual.calendlyUrl, actual.calendlyEventType, actual.orgCompartida);
    const despues = actual.calendlyEventType === (evento ?? null)
      ? { ...antes, enlace, organizacion_compartida: compartida }
      : await vistaDeReparto(db, objetivo.id, enlace, evento ?? null, compartida);
    const sinPersona = (despues.reparte_entre ?? []).filter((a) => a.persona_en_el_crm === null).map((a) => a.cuenta);
    return {
      antes,
      despues,
      sePuedeAplicar: true,
      razon: null,
      efectoExterno: enlace !== null || actual.calendlyEventType !== null,
      detalle: {
        resumen: [
          `reparto de turnos: ${antes.evento ? `«${antes.evento}» ` : ""}${antes.enlace ?? "sin enlace"} → ${despues.evento ? `«${despues.evento}» ` : ""}${despues.enlace ?? "sin enlace"}`,
          `les toca a: ${nombrarAnfitriones(antes.reparte_entre)} → ${nombrarAnfitriones(despues.reparte_entre)}`,
          `organización compartida: ${antes.organizacion_compartida ? "sí" : "no"} → ${compartida ? "sí" : "no"}`,
        ].join("; "),
        aviso: unirAvisos(
          NO_TOCA_CALENDLY,
          enlace
            ? "Desde ahora, los leads que se agenden desde el CRM antes de tener closer asignado por una cita, y el link de agenda de su ficha, usan este evento: Calendly escoge a quién le toca. El formulario y la página del programa no cambian: si llevan a otro evento, se corrigen allá."
            : "Sin enlace, el CRM no puede agendar a un lead nuevo: solo se agenda en la agenda del closer cuando el deal ya llegó a Agendado.",
          sinPersona.length > 0 && `Sin persona en el CRM: ${sinPersona.join(", ")}. Sus citas llegan sin closer hasta vincular esas cuentas.`,
          compartida
            ? "Con la organización compartida solo entran al CRM las citas nuevas de este reparto y de los eventos personales del equipo; las que ya están se siguen actualizando."
            : actual.orgCompartida && "Sin la organización compartida entran al CRM todas las citas nuevas de esa organización de Calendly, también las de otros programas.",
        ),
      },
    };
  },
  leerAfuera: (db, actor, objetivo) => eventoPedido(db, actor, objetivo as ObjetivoReparto),
  aplicar: (db, actor, objetivo, { leido }) => escribirReparto(db, actor, objetivo as ObjetivoReparto, leido),
  queHaceAfuera: "Lee en Calendly el evento y entre quiénes se reparte; no cambia nada allá.",
  comoRevertir: "Se guarda otra vez el enlace anterior con esta misma acción; la vista previa lo muestra en «antes». Las citas que entraron mientras tanto se quedan como quedaron.",
};
