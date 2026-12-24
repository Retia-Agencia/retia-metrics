import { z } from "zod";
import { confirmacionDePushEnum, momentoDePushEnum, resultadoLlamadaEnum } from "@/lib/db/schema";
import { esquemaUrlHttps } from "@/lib/enlaces/guardados";

/** Los datos que el texto puede llevar, escritos `{{nombre}}`: el formato con nombre de las plantillas de Meta. */
export const VARIABLES_DE_PUSH = ["nombre", "closer", "fecha", "hora", "link", "programa"] as const;

const DIAS_MAXIMOS = 30;
const LARGO_MAXIMO_CUERPO = 1024;
const LARGO_MAXIMO_BOTON = 40;
const LINKS_MAXIMOS = 2;

const enteroOpcional = (nombre: string, minimo: number, maximo: number) => {
  const mensaje = `${nombre} va de ${minimo} a ${maximo}.`;
  return z.number({ error: mensaje }).int(mensaje).min(minimo, mensaje).max(maximo, mensaje).nullable();
};

/** Ordenados y sin repetir: elegir lo mismo en otro orden no es un cambio en el rastro. */
const listaOpcional = <T extends string | number>(opcion: z.ZodType<T, T>, mensajeVacia: string) =>
  z.array(opcion).min(1, mensajeVacia).transform((valores) => [...new Set(valores)].sort()).nullable();

export const esquemaPush = z
  .object({
    programId: z.uuid("Programa inválido."),
    nombre: z.string().trim().min(1, "Ponle un nombre al push.").max(80, "El nombre tiene máximo 80 caracteres."),
    momento: z.enum(momentoDePushEnum.enumValues, "Elige cuándo sale el push."),
    minutos: enteroOpcional("El tiempo en minutos", 1, DIAS_MAXIMOS * 24 * 60),
    dias: enteroOpcional("El número de días", 0, DIAS_MAXIMOS),
    hora: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, "La hora va como 19:00.").nullable(),
    diasSemanaCita: listaOpcional(z.number().int().min(0).max(6), "Elige al menos un día de la semana, o todos."),
    confirmacion: z.enum(confirmacionDePushEnum.enumValues).nullable(),
    resultados: listaOpcional(z.enum(resultadoLlamadaEnum.enumValues), "Elige al menos un resultado, o todos."),
    frenoHoras: enteroOpcional("El freno en horas", 1, DIAS_MAXIMOS * 24),
  })
  .superRefine((push, ctx) => {
    const error = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const alInstante = push.momento === "al_agendar" || push.momento === "al_reagendar";
    const conMinutos = push.minutos !== null;
    const conDiaYHora = push.dias !== null && push.hora !== null;

    if (alInstante) {
      if (conMinutos || push.dias !== null || push.hora !== null) {
        error("momento", "Un push al agendar o al reagendar sale de inmediato: no lleva tiempo.");
      }
      if (push.confirmacion !== null) {
        error("confirmacion", "Al agendar o reagendar nadie ha confirmado todavía: quita ese filtro.");
      }
    } else if (conMinutos ? push.dias !== null || push.hora !== null : !conDiaYHora) {
      error("momento", "Elige minutos antes o después de la cita, o un número de días con su hora: una de las dos.");
    }
    if (push.resultados !== null && push.momento !== "despues") {
      error("resultados", "El resultado solo se conoce después de la cita: quita ese filtro o cambia el momento.");
    }
  });
export type EntradaPush = z.input<typeof esquemaPush>;

const textoDeBoton = z.string().trim()
  .min(1, "Cada botón lleva un texto.")
  .max(LARGO_MAXIMO_BOTON, `El texto de un botón tiene máximo ${LARGO_MAXIMO_BOTON} caracteres.`)
  .regex(/^[^{}\n\r]*$/, "El texto de un botón va en una línea y sin datos variables.");

const esquemaBoton = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("confirmar"), texto: textoDeBoton }),
  z.object({ accion: z.literal("reagendar"), texto: textoDeBoton }),
  z.object({
    accion: z.literal("link"),
    texto: textoDeBoton,
    url: esquemaUrlHttps().refine((url) => !/[{}]/.test(url), "El link de un botón no lleva datos variables."),
  }),
]);
export type BotonDePush = z.infer<typeof esquemaBoton>;

const esquemaBotones = z.array(esquemaBoton).superRefine((botones, ctx) => {
  const cuantos = (accion: BotonDePush["accion"]) => botones.filter((boton) => boton.accion === accion).length;
  const error = (message: string) => ctx.addIssue({ code: "custom", message });
  if (cuantos("confirmar") > 1 || cuantos("reagendar") > 1) error("Confirmar y Reagendar van una sola vez.");
  if (cuantos("link") > LINKS_MAXIMOS) error(`WhatsApp admite máximo ${LINKS_MAXIMOS} botones de link.`);
  if (cuantos("link") > 0 && cuantos("link") < botones.length) {
    error("Confirmar o Reagendar junto a un botón de link no se ve en WhatsApp de escritorio. Pon el link en el texto.");
  }
});

const esquemaCuerpo = z.string().trim()
  .min(1, "Escribe el mensaje.")
  .max(LARGO_MAXIMO_CUERPO, `El mensaje tiene máximo ${LARGO_MAXIMO_CUERPO} caracteres.`)
  .superRefine((cuerpo, ctx) => {
    const error = (message: string) => ctx.addIssue({ code: "custom", message });
    const variables = [...cuerpo.matchAll(/\{\{([^{}]*)\}\}/g)].map(([, nombre]) => nombre);
    const desconocida = variables.find((nombre) => !(VARIABLES_DE_PUSH as readonly string[]).includes(nombre));
    if (desconocida !== undefined) {
      error(`«${desconocida}» no es un dato disponible. Usa: ${VARIABLES_DE_PUSH.join(", ")}.`);
    }
    if (/[{}]/.test(cuerpo.replace(/\{\{[^{}]*\}\}/g, ""))) {
      error("Hay una llave suelta: un dato se escribe {{nombre}}.");
    }
    if (cuerpo.startsWith("{{") || cuerpo.endsWith("}}")) {
      error("Meta rechaza un mensaje que empieza o termina con un dato: agrega texto antes o después.");
    }
  });

/** Lo que una persona escribe de un mensaje; la versión, la cuenta y el nombre en Meta los pone el servidor. */
export const esquemaMensajeDePush = z.object({
  cuerpo: esquemaCuerpo,
  archivoId: z.uuid("Archivo inválido.").nullable(),
  botones: esquemaBotones,
});
export type EntradaMensajeDePush = z.input<typeof esquemaMensajeDePush>;
