import { z } from "zod";
import { configuraPrograma, trabajaLeads, type Rol } from "@/lib/auth/roles";
import { eventosDeMembresia } from "@/lib/calendly/eventos-de-membresia";
import { probarFuente } from "@/lib/catalogo/fuentes";
import { MARCA_DE_SALUD, type FuenteDeLaFicha } from "@/lib/catalogo/fuentes-de-la-ficha";
import { membresiasConCalendly, membresiasConCalendlyDe } from "@/lib/catalogo/usuarios";
import { ErrorDeApp } from "@/lib/errors";
import { fechaHoraEnBogota } from "@/lib/format";
import { idOpacoSchema } from "@/lib/identificadores";
import { comprobarIntegracionGuardada, estadoDeIntegraciones, type EstadoIntegracion } from "@/lib/integraciones";
import { datosDeCuenta, insigniaDeIntegracion } from "@/lib/integraciones/estado-visible";
import { pruebaRealDe } from "@/lib/integraciones/registro";
import { enlaceDeInfoPropia, enlaceDeTab } from "@/lib/mcp/enlaces";
import { salidaDeEstadoDeIntegraciones } from "@/lib/mcp/salidas/integraciones";
import { fuentesDelProgramaParaAdmin } from "@/lib/queries/ficha-programa";
import { campoPrograma, programaDeLaFichaMcp, programaOperativoMcp } from "./programa";
import { abreOperacionMcp, type ContextoMcp, type Herramienta } from "./tipos";

const entradaEstadoDeIntegraciones = z.object({
  programa: campoPrograma,
  probar: z.boolean().default(false).describe("true consulta ahora a cada proveedor y lee los encabezados de cada hoja; tarda unos segundos. Solo para quien administra. No cambia la fecha de prueba de la pantalla ni le manda nada a nadie."),
  eventos_de: idOpacoSchema.optional().describe("Id de una de las cuentas_de_calendly de esta respuesta, para traer también sus tipos de evento."),
}).strict();

type Prueba = { resultado: "funciona" | "falla" | "sin_prueba"; detalle: string };

/** Por debajo de los 60 s de la ruta: un proveedor colgado ocupa su fila, no la respuesta entera. */
const TOPE_DE_PRUEBA_MS = 20_000;

/** Una prueba que falla, o que no contesta a tiempo, es el dato de su fila, no una falla de la herramienta. */
async function resultadoDe(probar: () => Promise<string>): Promise<Prueba> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const vencimiento = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new ErrorDeApp("El servicio no respondió a tiempo. Vuelve a intentarlo.", 504)), TOPE_DE_PRUEBA_MS);
  });
  try {
    return { resultado: "funciona", detalle: await Promise.race([probar(), vencimiento]) };
  } catch (error) {
    if (error instanceof ErrorDeApp) return { resultado: "falla", detalle: error.message };
    console.error("[mcp: una prueba de conexión falló sin explicación]", error);
    return { resultado: "falla", detalle: "No se pudo completar la prueba. Vuelve a intentarlo." };
  } finally {
    clearTimeout(reloj);
  }
}

async function probarUnaIntegracion(contexto: ContextoMcp, programId: string, { tipo, nombre, configurada }: EstadoIntegracion): Promise<Prueba> {
  const pruebaReal = configurada ? pruebaRealDe(tipo) : `${nombre} no está conectada.`;
  if (pruebaReal) return { resultado: "sin_prueba", detalle: pruebaReal };
  return resultadoDe(async () => {
    await comprobarIntegracionGuardada(contexto.db, programId, tipo);
    return `${nombre} aceptó la conexión.`;
  });
}

async function probarUnaFuente(contexto: ContextoMcp, rol: Rol, fuente: FuenteDeLaFicha): Promise<Prueba> {
  if (fuente.tipo === "webhook") return { resultado: "sin_prueba", detalle: "Los envíos llegan en vivo: mira su salud." };
  return resultadoDe(async () => {
    const { columnas } = await probarFuente(contexto.db, { id: contexto.session.user.id, rol }, fuente.id);
    return `Columnas encontradas: ${columnas.map((columna) => `${columna.campo} en «${columna.encabezado}»`).join(", ")}.`;
  });
}

async function configuracionDelPrograma(contexto: ContextoMcp, rol: Rol, programId: string, probar: boolean) {
  const [estados, ficha] = await Promise.all([
    estadoDeIntegraciones(contexto.db, programId),
    fuentesDelProgramaParaAdmin(programId, contexto.db),
  ]);
  const [integraciones, fuentes] = await Promise.all([
    Promise.all(estados.map(async (estado) => ({
      nombre: estado.nombre,
      estado: insigniaDeIntegracion({ ...estado, probada: estado.probadaEn !== null }).texto,
      probada_el: estado.probadaEn ? fechaHoraEnBogota(estado.probadaEn) : null,
      cuenta: datosDeCuenta(estado.config),
      avisos_en_vivo: estado.webhookConectado ?? null,
      prueba: probar ? await probarUnaIntegracion(contexto, programId, estado) : null,
    }))),
    Promise.all((ficha?.fuentes ?? []).map(async (fuente) => ({
      nombre: fuente.nombre,
      tipo: fuente.tipo === "webhook" ? "formulario" as const : "hoja" as const,
      activa: fuente.activo,
      principal: fuente.principal,
      salud: fuente.salud ? MARCA_DE_SALUD[fuente.salud.estado].texto(fuente.salud.ultimoHace) : null,
      envios_sin_procesar: fuente.salud?.sobresPendientes ?? null,
      envios_sin_calidad: fuente.salud?.sinCalidad ?? null,
      prueba: probar ? await probarUnaFuente(contexto, rol, fuente) : null,
    }))),
  ]);
  return { integraciones, fuentes };
}

const conPrueba = (linea: string, prueba: Prueba | null) =>
  prueba ? `${linea}. Prueba: ${{ funciona: "funciona", falla: "falla", sin_prueba: "no aplica" }[prueba.resultado]}. ${prueba.detalle}` : linea;

export const estadoDeIntegracionesMcp: Herramienta<typeof entradaEstadoDeIntegraciones, typeof salidaDeEstadoDeIntegraciones> = {
  nombre: "estado_de_integraciones",
  titulo: "Estado de integraciones",
  descripcion:
    "Úsala cuando necesites saber si las conexiones de un programa (Typeform, Calendly, Meta, Hotmart, Dapta) y sus fuentes de leads están bien, o qué cuenta y eventos de Calendly tiene una persona. " +
    "Con probar las comprueba en el momento. Quien administra ve todo el programa; quien trabaja leads, solo su propia cuenta de Calendly. Nunca devuelve tokens ni claves, y no cambia nada.",
  entrada: entradaEstadoDeIntegraciones,
  salida: salidaDeEstadoDeIntegraciones,
  puede: abreOperacionMcp,
  soloLectura: true,
  async ejecutar(contexto, entrada) {
    const { rol, db } = contexto;
    const { id: userId, operaComoCloser } = contexto.session.user;
    const administra = rol !== null && configuraPrograma(rol);
    const programa = administra ? await programaDeLaFichaMcp(contexto, entrada.programa) : await programaOperativoMcp(contexto, entrada.programa);
    if (entrada.probar && !administra) {
      throw new ErrorDeApp("Solo quien administra el programa puede probar sus conexiones. Quita probar para ver tu cuenta de Calendly.", 403, "probar_por_rol");
    }

    const membresias = administra
      ? (await membresiasConCalendly(db, programa.id)).filter(trabajaLeads)
      : (await membresiasConCalendlyDe(db, userId)).filter((membresia) => membresia.programId === programa.id);
    const pedida = membresias.find((membresia) => membresia.id === entrada.eventos_de);
    if (entrada.eventos_de && !pedida) throw new ErrorDeApp("No existe esa cuenta de Calendly en este programa.", 404, "cuenta_de_calendly");

    const [configuracion, tipos] = await Promise.all([
      administra ? configuracionDelPrograma(contexto, rol, programa.id, entrada.probar) : { integraciones: null, fuentes: null },
      pedida ? eventosDeMembresia(db, { userId, rol, operaComoCloser }, pedida.id) : null,
    ]);
    const estructurado = {
      programa: programa.nombre,
      ...configuracion,
      cuentas_de_calendly: membresias.map((membresia) => ({
        id: membresia.id,
        persona: membresia.usuario,
        cuenta: membresia.calendlyEmail,
        tiene_evento: membresia.calendlyEventType !== null,
      })),
      eventos: tipos?.map((tipo) => ({
        nombre: tipo.nombre, evento: tipo.uri, enlace: tipo.schedulingUrl, asignado: tipo.uri === pedida?.calendlyEventType,
      })) ?? null,
      enlace: administra ? enlaceDeTab(programa.slug, "programa") : enlaceDeInfoPropia(),
    };
    return {
      texto: [
        `Conexiones de ${programa.nombre}.`,
        ...(estructurado.integraciones ?? []).map((i) => conPrueba(`- ${i.nombre}: ${i.estado}${i.avisos_en_vivo === false ? ", avisos en vivo sin conectar" : ""}`, i.prueba)),
        ...(estructurado.fuentes ?? []).map((f) => conPrueba(`- Fuente ${f.nombre}: ${f.salud ?? "inactiva"}${f.envios_sin_procesar ? `, ${f.envios_sin_procesar} envíos sin procesar` : ""}${f.envios_sin_calidad ? `, ${f.envios_sin_calidad} envíos sin calidad` : ""}`, f.prueba)),
        ...estructurado.cuentas_de_calendly.map((c) => `- Calendly de ${c.persona}: ${c.cuenta ?? "sin vincular"}${c.tiene_evento ? "" : ", sin evento personal"}`),
        ...(estructurado.eventos ? [`Eventos de ${pedida?.usuario}: ${estructurado.eventos.map((e) => `${e.nombre}${e.asignado ? " (el que usa el CRM)" : ""}`).join(", ") || "ninguno individual activo"}.`] : []),
        `Se configura en: ${estructurado.enlace}`,
      ].join("\n"),
      estructurado,
    };
  },
};
