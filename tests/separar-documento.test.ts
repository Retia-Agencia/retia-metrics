import { describe, expect, it } from "vitest";
import { buscarRepetido, claveDelTexto, type GuionExistente } from "@/lib/media/guiones-repetidos";
import { partirBloque, separarDocumento, unirBloques } from "@/lib/media/separar-documento";

const resumen = (documento: string) => separarDocumento(documento).map(({ titulo, texto, clase, fuera }) => ({ titulo, texto, clase, fuera }));
const SOLO_SEPARADORA = /^\s*(?:[-–—_*=~•·]\s*){3,}$/;
/** El documento sin separadoras, adornos ni espacios: lo que nunca se puede perder. */
const letras = (texto: string) => texto.split("\n").filter((linea) => !SOLO_SEPARADORA.test(linea)).join("").replace(/[\s*_#>•]/g, "");

const DEL_DIA = `Llevar camisa azul

Guion 1: El precio no es el problema
Nadie te dice esto.
1. Hablar rápido
2. No mirar

**Guión 2 - La pausa**
Haz una pausa.
Video 3 veces al día y listo.

Preguntas con respuesta libre:
1. ¿Cuál fue tu peor charla?
2) ¿Qué le dirías a tu yo de 20?

Anuncios
Anuncio 1
Inscríbete hoy.
Ad 2 (para el lunes)
Quedan pocos cupos.
Anuncio 3:`;

describe("separar el documento de guiones", () => {
  // Falla si una lista dentro de un guion lo parte, si una frase con «Video 3» pasa por encabezado, o si cada sección no usa su propia numeración.
  it("reconoce guiones, preguntas y anuncios del mismo documento, y deja a la vista lo que sobra", () => {
    expect(resumen(DEL_DIA)).toEqual([
      { titulo: "Llevar camisa azul", texto: "Llevar camisa azul", clase: "guion", fuera: true },
      { titulo: "El precio no es el problema", texto: "Nadie te dice esto.\n1. Hablar rápido\n2. No mirar", clase: "guion", fuera: false },
      { titulo: "La pausa", texto: "Haz una pausa.\nVideo 3 veces al día y listo.", clase: "guion", fuera: false },
      { titulo: "¿Cuál fue tu peor charla?", texto: "¿Cuál fue tu peor charla?", clase: "pregunta", fuera: false },
      { titulo: "¿Qué le dirías a tu yo de 20?", texto: "¿Qué le dirías a tu yo de 20?", clase: "pregunta", fuera: false },
      { titulo: "Inscríbete hoy", texto: "Inscríbete hoy.", clase: "anuncio", fuera: false },
      { titulo: "Quedan pocos cupos", texto: "Quedan pocos cupos.", clase: "anuncio", fuera: false },
      { titulo: "Anuncio 3", texto: "", clase: "anuncio", fuera: false },
    ]);
  });

  // Falla si una forma habitual de separar deja de reconocerse y todo el día queda como un solo guion.
  it.each([
    ["números", "1. Uno\ncuerpo uno\n2) Dos\ncuerpo dos\n4 - Cuatro\ncuerpo cuatro", ["Uno", "Dos", "Cuatro"]],
    ["números y después anuncios", "1. Uno\ncuerpo uno\n2. Dos\ncuerpo dos\nAnuncio 1: Oferta\nCompra ya.", ["Uno", "Dos", "Oferta"]],
    ["separadoras, con una lista adentro", "Primero de todos.\n---\nTres ideas:\n1. a\n2. b\n3. c\n* * *\nTercero de todos.", ["Primero de todos", "Tres ideas:", "Tercero de todos"]],
    ["números con una separadora suelta en la mitad", "1. Uno\ngancho\n---\ncuerpo\n2. Dos\ncuerpo dos\n3. Tres\ncuerpo tres", ["Uno", "Dos", "Tres"]],
    ["números, con listas numeradas adentro", "1. Uno\nTres ideas:\n1. a\n2. b\n3. c\n2. Dos\nOtras tres:\n1. a\n2. b\n3. c\n3. Tres\ncuerpo tres", ["Uno", "Dos", "Tres"]],
    ["títulos en su propia línea", "El miedo\nTodos lo sentimos alguna vez, y se entrena.\n\nLa mirada\nMirar a los ojos cambia todo lo que dices.", ["El miedo", "La mirada"]],
    ["preguntas sueltas", "¿Por qué callas?\n\n¿Qué te frena?", ["¿Por qué callas?", "¿Qué te frena?"]],
  ])("separa por %s", (_, documento, titulos) => {
    expect(resumen(documento).map(({ titulo }) => titulo)).toEqual(titulos);
  });

  // Falla si se inventa una estructura: guiones partidos por la mitad que nadie pidió separar.
  it.each([
    ["números que se pueden leer de dos formas", "1. Uno\n2. Dos\n1. a\n2. b\n3. c\n4. d"],
    ["dos listas que repiten sus números", "Tema A\n1. x\n2. y\nTema B\n1. z\n2. w"],
    ["renglones cortos sin puntos", "Hola soy Ana\n\nHoy te cuento algo\n\nque cambió mi manera de hablar\n\ny de vivir"],
    ["un texto corrido", "Un texto corrido. Sin nada.\n\nOtro párrafo."],
  ])("con %s deja un solo bloque completo", (_, documento) => {
    expect(separarDocumento(documento)).toMatchObject([{ encabezado: "", texto: documento, fuera: false }]);
  });

  // Falla si algo de lo pegado desaparece al separar o al unir: la persona no se enteraría.
  it("no pierde texto: ni al separar, ni al unir todo de nuevo", () => {
    const bloques = separarDocumento(DEL_DIA);
    expect(letras(bloques.map(({ encabezado, texto }) => `${encabezado}\n${texto}`).join("\n"))).toBe(letras(DEL_DIA));
    expect(letras(bloques.reduce(unirBloques).texto)).toBe(letras(DEL_DIA));
  });

  // Falla si partir a mano pierde la segunda parte o crea un guion vacío.
  it("parte un bloque por el cursor, y no por una orilla", () => {
    const [bloque] = separarDocumento("Primera idea. Segunda idea.");
    expect(partirBloque(bloque, 13)?.map(({ titulo, texto }) => [titulo, texto])).toEqual([["Primera idea", "Primera idea."], ["Segunda idea", "Segunda idea."]]);
    expect(partirBloque(bloque, 0)).toBeNull();
    expect(partirBloque(bloque, bloque.texto.length)).toBeNull();
  });
});

describe("un guion que ya está escrito", () => {
  const existente = (id: string, titulo: string, texto: string, donde: GuionExistente["donde"]): GuionExistente => ({ id, titulo, donde, clave: claveDelTexto(texto) });

  // Falla si un cambio de tildes o signos lo deja pasar como nuevo, o si uno que solo comparte el título se toma por el mismo.
  it("lo reconoce por su texto aunque cambien tildes y signos, y distingue el que solo comparte título", () => {
    const yaEstan = [existente("a", "Otro nombre", "Haz una pausa, y respira.", "libre"), existente("b", "La mirada", "Un texto viejo", "aqui")];
    expect(buscarRepetido({ titulo: "La mirada", texto: "HAZ UNA PAUSA y respirá" }, yaEstan, [])).toMatchObject({ id: "a", donde: "libre", mismoTexto: true });
    expect(buscarRepetido({ titulo: "La Mirada", texto: "Un texto nuevo" }, yaEstan, [])).toMatchObject({ id: "b", mismoTexto: false });
    expect(buscarRepetido({ titulo: "Nuevo", texto: "Nuevo" }, yaEstan, [{ titulo: "Viejo", texto: "¡Nuevo!" }])).toMatchObject({ donde: "documento", mismoTexto: true });
    expect(buscarRepetido({ titulo: "Nuevo", texto: "Nuevo" }, yaEstan, [])).toBeNull();
  });
});
