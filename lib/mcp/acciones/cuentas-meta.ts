import { z } from "zod";
import { configuraPrograma } from "@/lib/auth/roles";
import {
  activarCuenta, cuentasDeMetaParaVincular, cuentasSinVincular, desactivarCuenta, leerCuentasDelPrograma, vincularCuenta, type CuentaDelPrograma,
} from "@/lib/catalogo/meta";
import { huellaDeCuentasMeta, resolverCuentaParaAccion } from "@/lib/catalogo/meta-para-accion";
import { leerProgramaParaAccion } from "@/lib/catalogo/skus-para-accion";
import type { Db } from "@/lib/db/tipos";
import type { ActorDeMovimiento } from "@/lib/deals/mover-deal";
import { ErrorDeApp } from "@/lib/errors";
import { tokenMeta } from "@/lib/integraciones";
import type { CuentaVisibleMeta } from "@/lib/pauta/meta-api";
import { sincronizarPautaDelPrograma } from "@/lib/pauta/sincronizar";
import { sinCreados, type CreadoMcp } from "./creados";
import { ensayar, intentar } from "./ensayo";
import { programaDelPedido } from "./programa-del-pedido";
import type { AccionMcp, AplicacionAccionMcp, ObjetivoAccionMcp } from "./tipos";
import { MARCA_DE_EJEMPLO, SIN_LOTE_POR_PROGRAMA, SIN_LOTE_POR_VALOR, llaveDelObjetivo } from "./tipos";

/**
 * Las cuentas publicitarias de Meta de un programa (pestaña Programa). Llaman las MISMAS funciones que la pantalla: permiso,
 * acceso al programa, reglas y rastro viven allá. El token de Meta no entra ni sale: lo lee `lib/` de la integración.
 *
 * Vincular le pregunta a Meta qué cuentas ve el token una vez al preparar y otra al confirmar, siempre sin transacción: la
 * escritura recibe la respuesta y no usa la red. Sincronizar no se ensaya y corre después del commit: trae gasto y lo escribe
 * por su cuenta.
 */

const actorDeLib = (actor: ActorDeMovimiento) => ({ id: actor.userId, rol: actor.rol });

async function ubicarPrograma(db: Db, objetivo: ObjetivoAccionMcp) {
  const programa = await leerProgramaParaAccion(db, objetivo.id);
  return programa ? { programId: programa.id, nombre: programa.nombre, antes: null } : null;
}

const comunes = {
  puede: (contexto) => configuraPrograma(contexto.rol),
  puerta: "ficha",
  objetivoAusente: "No existe ese programa.",
  ubicar: ubicarPrograma,
  seDeshace: false,
  llaveDeRepetido: llaveDelObjetivo("el programa"),
  efectoExterno: false,
} satisfies Partial<AccionMcp>;

const vistaDeCuenta = (cuenta: Pick<CuentaDelPrograma, "nombre" | "idMeta" | "moneda" | "zonaHoraria" | "activo">) => ({
  nombre: cuenta.nombre,
  cuenta_meta: cuenta.idMeta,
  moneda: cuenta.moneda,
  zona_horaria: cuenta.zonaHoraria,
  activa: cuenta.activo,
});

const describirCuenta = (cuenta: ReturnType<typeof vistaDeCuenta>) =>
  `«${cuenta.nombre}» (número ${cuenta.cuenta_meta}, gasta en ${cuenta.moneda}, zona horaria ${cuenta.zona_horaria})`;

// ───────────────────────────────────────────── vincular

const argumentosVincular = z.object({
  programa_id: programaDelPedido,
  cuenta_meta: z.string().trim().min(1, "Di el número de la cuenta en Meta.").max(120, "Máximo 120 caracteres.")
    .transform((id) => id.replace(/^act_/, ""))
    .describe("Número de la cuenta publicitaria en Meta. Si no lo sabes, prepara con su nombre: la vista previa lista las que están sin vincular."),
}).strict();

interface ObjetivoVincular extends ObjetivoAccionMcp {
  cuenta: string;
}

const vincular = (db: Db, actor: ActorDeMovimiento, { id, cuenta }: ObjetivoVincular, visibles: readonly CuentaVisibleMeta[]) =>
  vincularCuenta(db, actorDeLib(actor), id, cuenta, { origen: "mcp", visibles });

export const vincularCuentaMetaMcp: AccionMcp<typeof argumentosVincular, { id: string }, readonly CuentaVisibleMeta[]> = {
  ...comunes,
  clave: "vincular_cuenta_meta",
  titulo: "Vincular una cuenta de Meta a un programa",
  cuandoUsarla: "Cuando administración suma una cuenta publicitaria de Meta a un programa, para que su gasto entre al CRM. Queda activa. Una cuenta es de un solo programa y no se puede desvincular ni mover después. Necesita Meta conectado en Integraciones (eso va en la app).",
  argumentos: argumentosVincular,
  ejemplo: { cuenta_meta: `${MARCA_DE_EJEMPLO} 000000000000000` },
  lote: SIN_LOTE_POR_VALOR,
  objetivos: (entrada) => [{ id: entrada.programa_id, cuenta: entrada.cuenta_meta }],
  huella: (db, objetivo) => huellaDeCuentasMeta(db, objetivo.id, { idMeta: (objetivo as ObjetivoVincular).cuenta }),
  async revisar(db, actor, base) {
    const objetivo = base as ObjetivoVincular;
    const leido = await intentar(() => cuentasDeMetaParaVincular(db, actorDeLib(actor), objetivo.id));
    const prueba = leido.ok ? await ensayar(db, (tx) => vincular(tx, actor, objetivo, leido.resultado)) : leido;
    if (!prueba.ok) {
      // La pantalla ofrece una lista para escoger; aquí solo así se sabe qué número pedir.
      const lista = (leido.ok ? await cuentasSinVincular(db, leido.resultado) : [])
        .map((cuenta) => `${cuenta.nombre} (${cuenta.idMeta}, ${cuenta.moneda}${cuenta.motivoNoVinculable ? `; no se puede: ${cuenta.motivoNoVinculable}` : ""})`).join(", ");
      return {
        antes: null,
        despues: null,
        sePuedeAplicar: false,
        razon: prueba.razon,
        detalle: { resumen: `vincular la cuenta ${objetivo.cuenta}.${lista ? ` Cuentas sin vincular que ve el token: ${lista}` : ""}` },
      };
    }
    const despues = vistaDeCuenta(prueba.resultado as unknown as CuentaDelPrograma);
    const aviso = [
      "No se puede desvincular ni pasar a otro programa, tampoco desde la app: comprueba que sea la cuenta de este programa.",
      "Vincular no trae gasto todavía: la siguiente sincronización lee los últimos 7 días (sincronizar_meta la pide ya).",
      despues.zona_horaria === "America/Bogota" ? null : "Su zona horaria no es la de Bogotá: el gasto de cada día puede no coincidir con el del CRM.",
    ].filter(Boolean).join(" ");
    return {
      antes: null,
      despues,
      sePuedeAplicar: true,
      razon: null,
      detalle: { resumen: `vincular la cuenta ${describirCuenta(despues)}`, aviso },
    };
  },
  leerAfuera: (db, actor, objetivo) => cuentasDeMetaParaVincular(db, actorDeLib(actor), objetivo.id),
  aplicar: async (db, actor, objetivo, { leido = [] }) => ({ id: (await vincular(db, actor, objetivo as ObjetivoVincular, leido)).id }),
  creados: ({ id }): CreadoMcp[] => [{ tipo: "cuenta_meta", id }],
  efectoExterno: true,
  queHaceAfuera: "Lee en Meta los datos de la cuenta; no cambia nada en Meta.",
  comoRevertir: "No se desvincula: se desactiva con desactivar_cuenta_meta, que deja de leer su gasto. Sigue siendo de este programa.",
};

// ───────────────────────────────────────────── activar y desactivar

const argumentosDeCuenta = z.object({
  programa_id: programaDelPedido,
  cuenta: z.string().trim().min(1, "Di cuál cuenta.").max(200, "Máximo 200 caracteres.")
    .describe("La cuenta del programa: su nombre, o su número en Meta si dos se llaman igual."),
}).strict();

interface ObjetivoCuenta extends ObjetivoAccionMcp {
  cuenta: string;
}

function cambioDeEstado(propia: {
  activa: boolean;
  razonSiYaEsta: string;
  aviso: string;
  ejecutar: typeof activarCuenta;
} & Pick<AccionMcp, "clave" | "titulo" | "cuandoUsarla" | "comoRevertir">): AccionMcp<typeof argumentosDeCuenta, void> {
  const { activa, razonSiYaEsta, aviso, ejecutar, ...textos } = propia;
  const escribir = async (db: Db, actor: ActorDeMovimiento, { id, cuenta }: ObjetivoCuenta) => {
    const actual = await resolverCuentaParaAccion(db, id, cuenta);
    if (actual.activo === activa) throw new ErrorDeApp(razonSiYaEsta, 409);
    await ejecutar(db, actorDeLib(actor), id, actual.id, "mcp");
  };
  return {
    ...comunes,
    ...textos,
    argumentos: argumentosDeCuenta,
    ejemplo: { cuenta: `${MARCA_DE_EJEMPLO} Cuenta del programa` },
    lote: SIN_LOTE_POR_VALOR,
    objetivos: (entrada) => [{ id: entrada.programa_id, cuenta: entrada.cuenta }],
    huella: (db, objetivo, opciones) => huellaDeCuentasMeta(db, objetivo.id, { bloquear: opciones?.bloquear }),
    async revisar(db, actor, base) {
      const objetivo = base as ObjetivoCuenta;
      const actual = await ensayar(db, (tx) => resolverCuentaParaAccion(tx, objetivo.id, objetivo.cuenta));
      const prueba = actual.ok ? await ensayar(db, (tx) => escribir(tx, actor, objetivo)) : actual;
      const antes = actual.ok ? vistaDeCuenta(actual.resultado) : null;
      return {
        antes,
        despues: antes && prueba.ok ? { ...antes, activa } : null,
        sePuedeAplicar: prueba.ok,
        razon: prueba.ok ? null : prueba.razon,
        detalle: {
          resumen: `${textos.titulo.toLowerCase()}: ${antes ? describirCuenta(antes) : `«${objetivo.cuenta}»`}`,
          ...(prueba.ok ? { aviso } : {}),
        },
      };
    },
    aplicar: (db, actor, objetivo) => escribir(db, actor, objetivo as ObjetivoCuenta),
    creados: sinCreados,
  };
}

export const activarCuentaMetaMcp = cambioDeEstado({
  clave: "activar_cuenta_meta",
  titulo: "Activar una cuenta de Meta",
  cuandoUsarla: "Cuando una cuenta de Meta desactivada del programa debe volver a leerse.",
  activa: true,
  razonSiYaEsta: "La cuenta ya está activa: no cambia nada.",
  aviso: "La siguiente sincronización lee los últimos 7 días. Lo que gastó antes de eso mientras estuvo desactivada no se recupera solo.",
  ejecutar: activarCuenta,
  comoRevertir: "Se desactiva con desactivar_cuenta_meta.",
});

export const desactivarCuentaMetaMcp = cambioDeEstado({
  clave: "desactivar_cuenta_meta",
  titulo: "Desactivar una cuenta de Meta",
  cuandoUsarla: "Cuando una cuenta de Meta del programa ya no se debe leer. No la desvincula: sigue siendo de este programa.",
  activa: false,
  razonSiYaEsta: "La cuenta ya está inactiva: no cambia nada.",
  aviso: "El gasto ya sincronizado se conserva y sigue contando en las cifras. Desde ahora no se lee su gasto ni se vigila su estado: lo que gaste después no aparece.",
  ejecutar: desactivarCuenta,
  comoRevertir: "Se activa de nuevo con activar_cuenta_meta, que solo recupera los últimos 7 días.",
});

// ───────────────────────────────────────────── sincronizar

const argumentosSincronizar = z.object({ programa_id: programaDelPedido }).strict();

const DONDE_MIRAR = "Antes de pedirla otra vez, mira en el Hub cuándo fue la última sincronización; si se cortó a la mitad, el CRM no deja pedir otra durante 15 minutos.";
const TOPE_DEL_ERROR = 300;

async function sincronizar(db: Db, actor: ActorDeMovimiento, programId: string): Promise<{ pendiente: boolean; aviso: string }> {
  try {
    const r = await sincronizarPautaDelPrograma(db, actorDeLib(actor), programId);
    return r.estado === "ok"
      ? { pendiente: false, aviso: `Sincronizó ${r.cuentasLeidas} cuenta(s): ${r.filas} fila(s) de gasto por anuncio y día${r.omitidas ? `, ${r.omitidas} sin anuncio conocido quedaron por fuera` : ""}.` }
      : { pendiente: true, aviso: `La sincronización ${r.cuentasLeidas ? "quedó incompleta" : "falló"}: ${(r.error ?? "").slice(0, TOPE_DEL_ERROR)}` };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { pendiente: true, aviso: `No se sincronizó: ${error.message}` };
    console.error("[mcp] no se pudo sincronizar la pauta", error);
    return { pendiente: true, aviso: `No se pudo terminar de sincronizar. ${DONDE_MIRAR}` };
  }
}

/** Solo lecturas de la base: qué se va a leer, y que haya con qué. */
async function cuentasPorSincronizar(db: Db, programId: string): Promise<CuentaDelPrograma[]> {
  const activas = (await leerCuentasDelPrograma(db, programId)).filter((cuenta) => cuenta.activo);
  if (activas.length === 0) throw new ErrorDeApp("El programa no tiene cuentas de Meta activas: no hay nada que sincronizar.", 409);
  await tokenMeta(db, programId);
  return activas;
}

export const sincronizarMetaMcp: AccionMcp<typeof argumentosSincronizar, AplicacionAccionMcp> = {
  ...comunes,
  clave: "sincronizar_meta",
  titulo: "Sincronizar el gasto de Meta de un programa",
  cuandoUsarla: "Cuando administración necesita ya el gasto y los anuncios de Meta de un programa, sin esperar la sincronización automática. Lee los últimos 7 días de sus cuentas activas y puede tardar.",
  argumentos: argumentosSincronizar,
  ejemplo: {},
  lote: SIN_LOTE_POR_PROGRAMA,
  objetivos: (entrada) => [{ id: entrada.programa_id }],
  huella: (db, objetivo, opciones) => huellaDeCuentasMeta(db, objetivo.id, { bloquear: opciones?.bloquear }),
  async revisar(db, _actor, objetivo) {
    const prueba = await ensayar(db, (tx) => cuentasPorSincronizar(tx, objetivo.id));
    const cuentas = prueba.ok ? prueba.resultado.map(vistaDeCuenta) : [];
    return {
      antes: null,
      despues: null,
      sePuedeAplicar: prueba.ok,
      razon: prueba.ok ? null : prueba.razon,
      detalle: {
        resumen: prueba.ok
          ? `sincronizar el gasto de los últimos 7 días de ${cuentas.map(describirCuenta).join(", ")}`
          : "sincronizar el gasto de Meta del programa",
        ...(prueba.ok ? { aviso: "Reemplaza el gasto guardado de esos días por lo que Meta reporte ahora. Puede tardar cerca de un minuto; si la respuesta no llega, repite la misma confirmación: no sincroniza dos veces." } : {}),
      },
    };
  },
  aplicar: async (_db, actor, { id }) => ({
    avisos: [`La sincronización arrancó y aún no se sabe cómo terminó. ${DONDE_MIRAR}`],
    diferido: (db) => sincronizar(db, actor, id),
  }),
  creados: sinCreados,
  efectoExterno: true,
  queHaceAfuera: "Lee en Meta el gasto y los anuncios de las cuentas activas; no cambia nada en Meta.",
  comoRevertir: "No se deshace: volver a sincronizar reescribe esos días con lo que Meta reporte entonces.",
};
