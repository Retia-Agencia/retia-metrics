import { ETIQUETA_DE_RESULTADO } from "@/lib/deals/estado-de-llamada";
import type { EntradaPush } from "./reglas";

/** Lo que comparten el formulario, el servidor y Meta. No carga la base: el navegador lo importa. */

/** Los datos que el texto puede llevar, escritos `{{nombre}}`: el formato con nombre de las plantillas de Meta. */
export const VARIABLES_DE_PUSH = ["nombre", "closer", "fecha", "hora", "link", "programa"] as const;
export type VariableDePush = (typeof VARIABLES_DE_PUSH)[number];

/** Meta exige un ejemplo de cada dato para revisar el mensaje, y la vista previa muestra los mismos. */
export const EJEMPLO_DE_VARIABLE: Record<VariableDePush, string> = {
  nombre: "Laura", closer: "Andrés", fecha: "lunes 12 de enero", hora: "3:00 p. m.",
  link: "https://zoom.us/j/1234567890", programa: "Programa de ejemplo",
};

export const conEjemplos = (cuerpo: string): string =>
  VARIABLES_DE_PUSH.reduce((texto, nombre) => texto.replaceAll(`{{${nombre}}}`, EJEMPLO_DE_VARIABLE[nombre]), cuerpo);

export const DIAS_MAXIMOS = 30;
export const LARGO_MAXIMO_CUERPO = 1024;
export const LARGO_MAXIMO_BOTON = 40;
export const LINKS_MAXIMOS = 2;

export const MOMENTOS: Record<EntradaPush["momento"], string> = {
  al_agendar: "Al agendar", al_reagendar: "Al reagendar", antes: "Antes de la cita", despues: "Después de la cita",
};
export const saleAlInstante = (momento: EntradaPush["momento"]) => momento === "al_agendar" || momento === "al_reagendar";

/** De lunes a domingo; el número es el de `diaDeLaSemana` (0 es domingo). */
export const DIAS_DE_LA_CITA = [
  { valor: 1, nombre: "lunes" }, { valor: 2, nombre: "martes" }, { valor: 3, nombre: "miércoles" }, { valor: 4, nombre: "jueves" },
  { valor: 5, nombre: "viernes" }, { valor: 6, nombre: "sábado" }, { valor: 0, nombre: "domingo" },
];

/** De mayor a menor. */
export const UNIDADES = [
  { unidad: "dias", minutos: 1440, uno: "día", varios: "días" },
  { unidad: "horas", minutos: 60, uno: "hora", varios: "horas" },
  { unidad: "minutos", minutos: 1, uno: "minuto", varios: "minutos" },
] as const;
export type Unidad = (typeof UNIDADES)[number]["unidad"];

/** 120 es «2 horas»: la unidad más grande que da un número entero. */
export function enUnidades(minutos: number) {
  const medida = UNIDADES.find((opcion) => minutos % opcion.minutos === 0) ?? UNIDADES[2];
  return { ...medida, cantidad: minutos / medida.minutos };
}

export type EnvioDePush = Omit<EntradaPush, "programId" | "nombre">;

/** «1 día antes, a las 19:00». */
export function cuandoSale({ momento, minutos, dias, hora }: Pick<EnvioDePush, "momento" | "minutos" | "dias" | "hora">): string {
  if (momento === "al_agendar") return "Apenas agenda";
  if (momento === "al_reagendar") return "Apenas reagenda";
  const sentido = momento === "antes" ? "antes" : "después";
  if (minutos !== null) {
    const { cantidad, unidad, uno, varios } = enUnidades(minutos);
    return `${cantidad} ${cantidad === 1 ? uno : varios} ${sentido} de la cita${unidad === "dias" ? ", a la misma hora" : ""}`;
  }
  if (dias === 0) return `El día de la cita, a las ${hora}${momento === "despues" ? ", después de la llamada" : ""}`;
  return `${dias} ${dias === 1 ? "día" : "días"} ${sentido}, a las ${hora}`;
}

const listaCon = (type: "conjunction" | "disjunction", palabras: string[]) => new Intl.ListFormat("es", { type }).format(palabras);

export function aQuienSale({ diasSemanaCita, confirmacion, resultados, frenoHoras }: EnvioDePush): string {
  const dias = DIAS_DE_LA_CITA.filter(({ valor }) => diasSemanaCita?.includes(valor)).map(({ nombre }) => nombre);
  const filtros = [
    dias.length > 0 ? `con cita el ${listaCon("disjunction", dias)}` : null,
    confirmacion === "confirmada" ? "que ya confirmaron" : confirmacion === "sin_confirmar" ? "que no han confirmado" : null,
    resultados ? `con la cita en ${listaCon("disjunction", resultados.map((resultado) => `«${ETIQUETA_DE_RESULTADO[resultado]}»`))}` : null,
  ].filter((filtro) => filtro !== null);
  const quienes = filtros.length > 0 ? `Solo a personas ${filtros.join(", ")}` : "A todos";
  return frenoHoras === null ? quienes
    : `${quienes}, salvo que haya recibido otro push en ${frenoHoras === 1 ? "la última hora" : `las últimas ${frenoHoras} horas`}`;
}
