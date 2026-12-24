import { describe, expect, it } from "vitest";
import { esquemaMensajeDePush, esquemaPush, type EntradaMensajeDePush, type EntradaPush } from "@/lib/pushes/reglas";

const push: EntradaPush = {
  programId: "11111111-1111-4111-8111-111111111111", nombre: "Víspera", momento: "antes", minutos: null, dias: 1, hora: "19:00",
  diasSemanaCita: null, confirmacion: null, resultados: null, frenoHoras: null,
};
const mensaje: EntradaMensajeDePush = { cuerpo: "Hola {{nombre}}, te esperamos a las {{hora}}.", archivoId: null, botones: [] };
const confirmar = { accion: "confirmar", texto: "Confirmar" } as const;
const reagendar = { accion: "reagendar", texto: "Reagendar" } as const;
const link = { accion: "link", texto: "Ver video", url: "https://ejemplo.test/video" } as const;

const errores = (resultado: { success: boolean; error?: { issues: { message: string }[] } }) =>
  resultado.error?.issues.map((issue) => issue.message).join(" ") ?? "";

describe("cuándo sale un push y a quién", () => {
  // Falla si se guarda un momento que el motor no podría calcular o un filtro que nunca se cumple: el push quedaría mudo sin avisar.
  it.each<[string, Partial<EntradaPush>, RegExp]>([
    ["resultado antes de la cita", { resultados: ["no_show"] }, /después de la cita/],
    ["minutos junto con día y hora", { minutos: 60 }, /una de las dos/],
    ["minutos junto con la hora sola", { minutos: 60, dias: null }, /una de las dos/],
    ["día sin hora", { hora: null }, /una de las dos/],
    ["antes, sin decir cuánto", { dias: null, hora: null }, /una de las dos/],
    ["al agendar con tiempo", { momento: "al_agendar" }, /de inmediato/],
    ["al agendar, solo confirmadas", { momento: "al_agendar", dias: null, hora: null, confirmacion: "confirmada" }, /nadie ha confirmado/],
    ["hora imposible", { hora: "24:00" }, /19:00/],
    ["cero minutos", { minutos: 0, dias: null, hora: null }, /de 1 a/],
    ["ningún día de la semana", { diasSemanaCita: [] }, /al menos un día/],
  ])("rechaza %s", (_, cambio, texto) => {
    expect(errores(esquemaPush.safeParse({ ...push, ...cambio }))).toMatch(texto);
  });

  it.each<[string, Partial<EntradaPush>]>([
    ["la víspera a una hora", {}],
    ["una hora antes", { minutos: 60, dias: null, hora: null }],
    ["el mismo día de la cita", { dias: 0, hora: "06:30" }],
    ["al agendar", { momento: "al_agendar", dias: null, hora: null }],
    ["después, a quien no asistió", { momento: "despues", resultados: ["no_show"] }],
  ])("acepta %s", (_, cambio) => {
    expect(errores(esquemaPush.safeParse({ ...push, ...cambio }))).toBe("");
  });

  // Falla si elegir los mismos días en otro orden queda como un cambio en el rastro.
  it("guarda los días de la semana en orden y sin repetir", () => {
    expect(esquemaPush.parse({ ...push, diasSemanaCita: [5, 1, 5] }).diasSemanaCita).toEqual([1, 5]);
  });
});

describe("lo que dice un push", () => {
  // Falla si pasa un mensaje que Meta rechaza, o un botón que la persona no vería en WhatsApp de escritorio.
  it.each<[string, Partial<EntradaMensajeDePush>, RegExp]>([
    ["una variable desconocida", { cuerpo: "Hola {{apellido}}, te esperamos." }, /«apellido» no es un dato/],
    ["una variable con espacios", { cuerpo: "Hola {{ nombre }}, te esperamos." }, /no es un dato/],
    ["una llave suelta", { cuerpo: "Hola {nombre}, te esperamos." }, /llave suelta/],
    ["un texto que empieza en variable", { cuerpo: "{{nombre}}, te esperamos." }, /empieza o termina/],
    ["un texto que termina en variable y espacio", { cuerpo: "Entra por {{link}} \n" }, /empieza o termina/],
    ["un texto vacío", { cuerpo: "  " }, /Escribe el mensaje/],
    ["un texto demasiado largo", { cuerpo: "a".repeat(1025) }, /1024/],
    ["Confirmar junto a un link", { botones: [confirmar, link] }, /escritorio/],
    ["Reagendar junto a un link", { botones: [link, reagendar] }, /escritorio/],
    ["dos botones Confirmar", { botones: [confirmar, confirmar] }, /una sola vez/],
    ["tres links", { botones: [link, link, link] }, /máximo 2/],
    ["un link sin https", { botones: [{ ...link, url: "http://ejemplo.test" }] }, /https/],
    ["un link con variable", { botones: [{ ...link, url: "https://ejemplo.test/{{link}}" }] }, /variables/],
  ])("rechaza %s", (_, cambio, texto) => {
    expect(errores(esquemaMensajeDePush.safeParse({ ...mensaje, ...cambio }))).toMatch(texto);
  });

  it.each<[string, EntradaMensajeDePush["botones"]]>([
    ["sin botones", []], ["Confirmar y Reagendar", [confirmar, reagendar]], ["dos links", [link, link]],
  ])("acepta %s", (_, botones) => {
    expect(errores(esquemaMensajeDePush.safeParse({ ...mensaje, botones }))).toBe("");
  });
});
